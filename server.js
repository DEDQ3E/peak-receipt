import {masthead} from './public/navigation.js';
import {dailyPool} from './public/metrics.js';
import {evidence,spike,rise,aftermath} from './public/evidence.js';
import { DAY, buildWeekly } from './weekly.js';
import { profileRoutes } from './profile.js';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ApiError, isPool, makeCoinGecko } from './coingecko.js';
import { MINUTE, summarize } from './public/analysis.js';

const publicFile = filename => new URL('./public/' + filename, import.meta.url);
const assets = new Map([
  ...['evidence','desk','radar','identity','catalog','metrics','brief','buttons'].map(name=>['/'+name+'.js',[name+'.js','text/javascript; charset=utf-8']]),
  ['/terminal.css',['terminal.css','text/css; charset=utf-8']],
  ['/desk.css',['desk.css','text/css; charset=utf-8']],
  ['/study.json',['study.json','application/json; charset=utf-8']],
  ['/scanner',['radar.html','text/html; charset=utf-8']],
  ['/research',['radar.html','text/html; charset=utf-8']],
  ['/release.css',['release.css','text/css; charset=utf-8']],
  ['/method',['method.html','text/html; charset=utf-8']],
  ['/status',['status.html','text/html; charset=utf-8']],
  ['/tools.js',['tools.js','text/javascript; charset=utf-8']],
  ['/status.js',['status.js','text/javascript; charset=utf-8']],
  ['/weekly', ['weekly.html','text/html; charset=utf-8']],
  ['/embed/weekly', ['weekly.html','text/html; charset=utf-8']],
  ['/weekly.js', ['weekly.js','text/javascript; charset=utf-8']],
  ['/weekly.css', ['weekly.css','text/css; charset=utf-8']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/wallet-standard.js', ['wallet-standard.js','text/javascript; charset=utf-8']],
  ['/wallets.js', ['wallets.js','text/javascript; charset=utf-8']],
  ['/watchlist.js', ['watchlist.js', 'text/javascript; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/analysis.js', ['analysis.js', 'text/javascript; charset=utf-8']],
  ['/charts.js', ['charts.js', 'text/javascript; charset=utf-8']],
  ['/cases.json', ['cases.json', 'application/json; charset=utf-8']],
]);
const headers = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https://assets.geckoterminal.com https://coin-images.coingecko.com https://assets.coingecko.com; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
};
const earliest = Date.UTC(2021, 8, 1) / 1000;

export async function serverKey(env = process.env) {
  if (env.COINGECKO_API_KEY?.trim()) return env.COINGECKO_API_KEY.trim();
  if (!env.COINGECKO_KEY_FILE) return '';
  const content = await readFile(env.COINGECKO_KEY_FILE, 'utf8');
  const matches = content.match(/\bCG-[A-Za-z0-9_-]+\b/g) ?? [];
  if (matches.length !== 1) throw new Error('Expected one CoinGecko key in COINGECKO_KEY_FILE.');
  return matches[0];
}

function validMinute(raw, now) {
  const value = Number(raw);
  if (!raw || !Number.isSafeInteger(value) || value % MINUTE || value < earliest || value > now) {
    throw new ApiError(400, 'Choose a completed UTC minute on or after September 2021.');
  }
  return value;
}

function cacheRequests() {
  const cache = new Map();
  return async (key, load) => {
    const now = Date.now();
    const seen = cache.get(key);
    if (seen && seen.until > now) return seen.result;
    if (cache.size >= 96) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }
    const result = load();
    cache.set(key, { result, until: now + 60_000 });
    try {
      return await result;
    } catch (error) {
      if (cache.get(key)?.result === result) cache.delete(key);
      throw error;
    }
  };
}

export function createApp({ api = makeCoinGecko(''), now = () => Date.now(), database = ':memory:', origin } = {}) {
  const profile = profileRoutes(database, origin);
  const cached = cacheRequests();
  let scan,daily;
  async function buildDaily(end){
    const queue=await api.trending(1,12),rows=[],start=end-86400,missing=[];
    async function worker(){
      while(queue.length){
        const {pool,name,dex,mint,image}=queue.shift();
        try{
          const values=dailyPool(await api.dailyBars(pool,end),start,end);
          if(values)rows.push({pool,name,dex,mint,image,...values});
          else missing.push(name);
        }catch(e){if(!(e instanceof ApiError))throw e;missing.push(name);}
      }
    }
    await Promise.all([worker(),worker()]);
    if(!rows.length)throw new ApiError(503,'No daily candles returned. Try again shortly.');
    return {start,end,rows:rows.sort((a,b)=>b.gain-a.gain),missing,at:now()};
  }
  async function scanPools(){
    const at=now(),end=Math.floor(at/60000)*60;
    const markets=(await api.trending(1,12)).slice(0,12);
    const rows=[],missing=[];
    const queue=markets.slice();
    async function worker(){
      while(queue.length){
        const {pool,name,dex,mint,image}=queue.shift();
        try{
          const data=await getSeries(pool,end,60);
          const bar=spike(data.candles);
          if(!bar)throw new ApiError(404,'No candles');
          const trades=await getTrades(pool,data,bar[0]);
          rows.push({pool,name,dex,mint,image,trend:data.candles.map(c=>[c[0],c[4]]),minute:bar[0],gain:rise(bar),after:aftermath(bar,data.candles),...evidence(bar,trades)});
        }catch(e){
          if(!(e instanceof ApiError))throw e;
          missing.push({pool,name,reason:e.message});
        }
      }
    }
    await Promise.all([worker(),worker(),worker()]);
    return {at,end,rows:rows.sort((a,b)=>b.gain-a.gain),missing};
  }
  const editions = new Map();
  let activeRequests = 0;
  const clients=new Map();
  function limit(ip) {
    const time=Date.now();
    for(const [key,value] of clients) if(value.reset<=time) clients.delete(key);
    const entry=clients.get(ip) || {reset:time+60000,count:0};
    clients.set(ip,entry);
    if (++entry.count>120) throw new ApiError(429,'Too many requests. Wait one minute.');
  }
  async function getSeries(pool,end,length) {
    return cached(pool + ':' + end + ':' + length, async () => {
      if (activeRequests >= 8) throw new ApiError(429,'Server busy.');
      activeRequests++;
      try { return await api.series(pool,end,length); } finally { activeRequests--; }
    });
  }
  async function getTrades(pool,series,minute) {
    if (!series.candles.some(candle=>candle[0]===minute)) throw new ApiError(400,'Choose an active minute.');
    return cached(pool+':minute:'+minute, async()=>{
      if(activeRequests>=8) throw new ApiError(429,'Server busy.');
      activeRequests++;
      try { return await api.range(pool,series.base,minute,minute+MINUTE); } finally { activeRequests--; }
    });
  }
  const send = (res, status, type, body) => {
    res.writeHead(status, { ...headers, 'Cache-Control': 'no-store', 'Content-Type': type });
    res.end(body);
  };
  const json = (res, status, value) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(value));

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if(url.pathname.startsWith('/api/') || url.pathname==='/og.png') limit(req.socket.remoteAddress);
      if (['/api/profile','/api/profile/challenge','/api/profile/verify','/api/profile/logout','/api/profile/favorite'].includes(url.pathname)) {
        return json(res,200,await profile(req,res,url.pathname));
      }
      if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
      const q=url.searchParams;
      if(url.pathname==='/healthz')return json(res,200,{status:'ok'});
      if(url.pathname==='/favicon.ico') return send(res,204,'image/x-icon','');
      if(url.pathname==='/api/daily'){
        const end=Math.floor(now()/86400000)*86400;
        if(!daily||daily.end!==end||daily.until<=now()){
          daily={end,until:Infinity,result:buildDaily(end)};
        }
        const edition=daily;
        try{return json(res,200,await edition.result);}
        catch(error){edition.until=now()+60000;throw error;}
      }
      if(url.pathname==='/api/scanner'){
        if(!scan || scan.until<=now()){
          scan={until:now()+300000,result:scanPools()};
        }
        try{return json(res,200,await scan.result);}
        catch(error){scan.until=Math.min(scan.until,now()+30000);throw error;}
      }
      if(['/api/lifetime','/api/venues'].includes(url.pathname)){
        const address=q.get('address');
        if(!isPool(address))throw new ApiError(400,'Invalid address.');
        const end=Math.floor(now()/DAY)*86400;
        const result=await cached(url.pathname+address,async()=>{
          if(activeRequests>=8)throw new ApiError(429,'Server busy.');
          activeRequests++;
          try{return url.pathname==='/api/lifetime'?await api.lifetime(address,end):{at:now(),rows:await api.venues(address)};}
          finally{activeRequests--;}
        });
        return json(res,200,result);
      }
      if(url.pathname==='/api/status') return json(res,200,{at:now(),...api.usage?.()});
      if(url.pathname==='/api/fx') return json(res,200,await cached('fx',()=>api.fx()));
      if(url.pathname==='/api/context' || url.pathname==='/api/balances') {
        const address=q.get('address'),page=Number(q.get('page') || 1);
        if(!isPool(address) || !Number.isSafeInteger(page) || page<1 || page>500) throw new ApiError(400,'Check the Solana address and page.');
        const key=url.pathname+address+':'+page;
        return json(res,200,await cached(key,()=>url.pathname==='/api/context'?api.context(address):api.balances(address,page)));
      }
      if(url.pathname.startsWith('/fonts/')) {
        const file=url.pathname.slice(7);
        const match=/^ibm-plex-(sans|mono)-latin-(400|600)-normal[.]woff2$/.exec(file);
        if(!match) throw new ApiError(404,'Unknown font');
        return send(res,200,'font/woff2',await readFile(new URL(import.meta.resolve('@fontsource/ibm-plex-'+match[1]+'/files/'+file))));
      }
      if(url.pathname==='/') {
        const html=await readFile(publicFile('index.html'),'utf8');
        const originUrl=origin || 'http://127.0.0.1:4173';
        const image=new URL('/og.png',originUrl);
        for(const key of ['pool','minute','band','case','end','minutes']) if(q.has(key)) image.searchParams.set(key,q.get(key));
        return send(res,200,'text/html; charset=utf-8',html.replace('<!--masthead-->',masthead('/')).replace('OG_IMAGE',image.href.replaceAll('&','&amp;')));
      }
      if(url.pathname==='/og.png') {
        const band=Number(q.get('band')||5);
        if(!Number.isInteger(band)||band<1||band>25) throw new ApiError(400,'Bad band.');
        let sample;
        if(q.has('pool')){
          const pool=q.get('pool'), length=Number(q.get('minutes')||36);
          const end=validMinute(q.get('end'),Math.floor(now()/60000)*60);
          const minute=validMinute(q.get('minute'),end-MINUTE);
          if(!isPool(pool)||![36,60,360,720].includes(length)) throw new ApiError(400,'Invalid chart.');
          const series=await getSeries(pool,end,length);
          sample={series,minute,coverage:await getTrades(pool,series,minute)};
        } else {
          const cases=JSON.parse(await readFile(publicFile('cases.json'),'utf8'));
          sample=cases.find(x=>x.id===(q.get('case')||'sad'));
          if(!sample) throw new ApiError(404,'Unknown example.');
        }
        const minute=Number(q.get('minute')||sample.minute);
        const bar=sample.series.candles.find(row=>row[0]===minute);
        if(!bar) throw new ApiError(400,'No candle.');
        const trades=sample.coverage.trades.filter(t=>t.time>=minute&&t.time<minute+60);
        const result=summarize(bar,trades,band,sample.coverage.complete);
        const {renderCard}=await import('./social.js');
        return send(res,200,'image/png',renderCard(sample.series,minute,result,band));
      }
      const mark=/^\/marks\/([a-zA-Z0-9]{3,48}\.(png|webp|jpg))$/.exec(url.pathname);
      if(mark){
        const bytes=await readFile(publicFile('marks/'+mark[1])).catch(()=>null);
        if(!bytes)return send(res,404,'text/plain','Unknown asset');
        res.writeHead(200,{...headers,'Cache-Control':'public, max-age=86400','Content-Type':'image/'+(mark[2]==='jpg'?'jpeg':mark[2])});
        return res.end(bytes);
      }
      const asset = assets.get(url.pathname);
      if (url.pathname === '/embed/weekly') {
        res.setHeader('Content-Security-Policy', headers['Content-Security-Policy'].replace("frame-ancestors 'none'",'frame-ancestors https: http:'));
        res.setHeader('Content-Type',asset[1]);
        res.setHeader('X-Content-Type-Options','nosniff');
        return res.end(await readFile(publicFile(asset[0])));
      }
      if (url.pathname === '/api/weekly') {
        const today = Math.floor(now()/DAY)*DAY;
        const raw = url.searchParams.get('end');
        const end = raw === null ? today-DAY : Date.parse(raw+'T00:00:00Z');
        if (!Number.isFinite(end) || (raw !== null && new Date(end).toISOString().slice(0,10) !== raw) || end > today || end < Date.UTC(2026,11,1)) throw new ApiError(400,'Choose an edition date from December 1, 2026 through today (UTC).');
        if (editions.has(end)) return json(res,200,editions.get(end));
        try {
          const report = await cached('weekly:'+end, async () => {
            if (activeRequests >= 8) throw new ApiError(429,'Try again shortly.');
            activeRequests++;
            try { return await buildWeekly(end,(id,date) => api.marketHistory(id,date)); }
            finally { activeRequests--; }
          });
          if (editions.size >= 90) editions.delete(editions.keys().next().value);
          editions.set(end,report);
          return json(res,200,report);
        } catch (error) {
          const archive = await readFile(publicFile('weekly-snapshot.json'),'utf8').then(JSON.parse).catch(()=>null);
          if (archive && (raw === null || archive.end === end)) return json(res,200,{...archive,archived:true});
          throw error;
        }
      }
      if(asset && asset[0].endsWith('.html')){
        const html=await readFile(publicFile(asset[0]),'utf8');
        return send(res,200,asset[1],html.replace('<!--masthead-->',masthead(url.pathname)));
      }
      if (asset) return send(res, 200, asset[1], await readFile(publicFile(asset[0])));
      if (url.pathname === '/api/trending') {
        return json(res, 200, await cached('trending', async () => ({rows: await api.trending(), at: now()})));
      }
      if (url.pathname === '/api/quotes') {
        const pools = [...new Set((url.searchParams.get('pools') || '').split(','))].sort();
        if (pools.length > 20 || !pools.every(isPool)) throw new ApiError(400,'Choose 1–20 valid pools.');
        return json(res,200,await cached('quotes:'+pools.join(','),async () => {
          if (activeRequests >= 8) throw new ApiError(429,'Try again shortly.');
          activeRequests++;
          try { return {at:now(),rows:await api.quotes(pools)}; } finally { activeRequests--; }
        }));
      }
      if (url.pathname === '/api/search') {
        const q = (url.searchParams.get('q') || '').trim();
        if (q.length < 2 || q.length > 80) throw new ApiError(400, 'Enter 2–80 characters.');
        const results = await cached('search:' + q, async () => {
          if (activeRequests >= 8) throw new ApiError(429, 'The server is busy. Try again shortly.');
          activeRequests++;
          try { return await api.search(q); } finally { activeRequests--; }
        });
        return json(res, 200, results);
      }
      if (!['/api/series', '/api/trades'].includes(url.pathname)) {
        return json(res, 404, { error: 'Page not found.' });
      }
      const pool = url.searchParams.get('pool');
      if (!isPool(pool)) throw new ApiError(400, 'Enter a Solana pool address in base58 format.');
      const latestEnd = Math.floor(now() / 60_000) * MINUTE;
      const endRaw = url.searchParams.get('end');
      const end = endRaw === null ? latestEnd : validMinute(endRaw, latestEnd);
      const length = Number(url.searchParams.get('minutes') ?? 36);
      if (![36, 60, 360, 720].includes(length)) throw new ApiError(400, 'Unsupported chart window.');
      const series = await getSeries(pool,end,length);
      if (url.pathname === '/api/series') return json(res,200,series);
      const minute=validMinute(url.searchParams.get('minute'),end-MINUTE);
      const receipt=await getTrades(pool,series,minute);
      return json(res, 200, receipt);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 500;
      return json(res, status, { error: status === 500 ? 'The server could not complete this request.' : error.message });
    }
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const api = makeCoinGecko(await serverKey());
    const host = process.env.HOST || '127.0.0.1';
    const port = Number(process.env.PORT || 4173);
    const server = createApp({ api, database:process.env.PROFILE_DB || 'profiles.sqlite', origin:process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL });
    server.on('error', () => { console.error('Could not start the server. Check HOST and PORT.'); process.exitCode = 1; });
    server.listen(port, host, () => console.log('Peak Receipt: http://' + host + ':' + server.address().port));
  } catch {
    console.error('Could not load the CoinGecko key file.');
    process.exitCode = 1;
  }
}
