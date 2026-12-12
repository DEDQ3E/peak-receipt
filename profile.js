import { randomBytes, verify, createPublicKey } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ApiError, isPool } from './coingecko.js';

const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const minutes = 60_000;
const token = () => randomBytes(32).toString('hex');
function publicKey(address) {
  let n = 0n;
  for (const char of address) n = n * 58n + BigInt(alphabet.indexOf(char));
  const bytes = Buffer.alloc(32);
  for (let i = 31; i >= 0; i--) { bytes[i] = Number(n & 255n); n >>= 8n; }
  return createPublicKey({ format: 'der', type: 'spki', key: Buffer.concat([Buffer.from('302a300506032b6570032100','hex'), bytes]) });
}

export function profileRoutes(database, originOverride) {
  const db = new DatabaseSync(database);
  db.exec('CREATE TABLE IF NOT EXISTS favorites (wallet TEXT, pool TEXT, label TEXT, PRIMARY KEY(wallet,pool))');
  const pending = new Map(), sessions = new Map();
  function prune(map, now) {
    for (const [k,v] of map) if (v.until <= now) map.delete(k);
  }
  return async function handle(req,res,path) {
    const now = Date.now();
    const origin = originOverride || ('http://' + req.headers.host);
    const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map(x => x.trim().split('=')));
    prune(pending,now); prune(sessions,now);
    const wallet = sessions.get(cookies.pr_session)?.wallet;
    const favorites = () => db.prepare('SELECT pool,label FROM favorites WHERE wallet=? ORDER BY rowid DESC').all(wallet);
    const cookie = (k,v,age) => k+'='+v+'; HttpOnly; SameSite=Strict; Path=/api/profile; Max-Age='+age+(origin.startsWith('https://') ? '; Secure' : '');
    if (path === '/api/profile' && req.method === 'GET') return {wallet:wallet || null,favorites:wallet ? favorites() : []};
    if (req.method !== 'POST') throw new ApiError(405,'Use POST.');
    if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) throw new ApiError(403,'Open your profile from this site.');
    let body = '', bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 4096) throw new ApiError(413,'Request too large.');
      body += chunk;
    }
    let data;
    try { data = JSON.parse(body); } catch { throw new ApiError(400,'Invalid request.'); }
    if (!data || typeof data !== 'object') throw new ApiError(400,'Invalid request.');
    if (path.endsWith('/challenge')) {
      if (!isPool(data.wallet)) throw new ApiError(400,'Invalid wallet address.');
      if (pending.size >= 1000) throw new ApiError(429,'Try again in five minutes.');
      const id = token(), until = now + 5*minutes;
      const message = ['Sign in to Peak Receipt',origin,'Wallet: '+data.wallet,'Purpose: manage your market watchlist.',
        'Nonce: '+id,'Expires: '+new Date(until).toISOString()].join('\n');
      pending.delete(cookies.pr_challenge);
      pending.set(id,{wallet:data.wallet,message,until});
      res.setHeader('Set-Cookie',cookie('pr_challenge',id,300));
      return {message};
    }
    if (path.endsWith('/verify')) {
      const entry = pending.get(cookies.pr_challenge);
      pending.delete(cookies.pr_challenge);
      if (!entry || typeof data.signature !== 'string' || !/^[0-9a-f]{128}$/i.test(data.signature) ||
          !verify(null,Buffer.from(entry.message),publicKey(entry.wallet),Buffer.from(data.signature,'hex'))) {
        throw new ApiError(401,'Signature expired or invalid. Sign in again.');
      }
      const id = token();
      sessions.delete(cookies.pr_session);
      sessions.set(id,{wallet:entry.wallet,until:now+24*60*minutes});
      res.setHeader('Set-Cookie',[cookie('pr_session',id,86400),cookie('pr_challenge','',0)]);
      return {wallet:entry.wallet};
    }
    if (path.endsWith('/logout')) {
      sessions.delete(cookies.pr_session); pending.delete(cookies.pr_challenge);
      res.setHeader('Set-Cookie',[cookie('pr_session','',0),cookie('pr_challenge','',0)]);
      return {ok:true};
    }
    if (!wallet) throw new ApiError(401,'Sign in to manage your watchlist.');
    if (path !== '/api/profile/favorite' || !isPool(data.pool) || typeof data.saved !== 'boolean') throw new ApiError(400,'Invalid market.');
    if (data.saved) {
      db.prepare('INSERT OR IGNORE INTO favorites VALUES (?,?,?)').run(wallet,data.pool,String(data.label || data.pool).slice(0,90));
    } else db.prepare('DELETE FROM favorites WHERE wallet=? AND pool=?').run(wallet,data.pool);
    return {wallet,favorites:favorites()};
  };
}
