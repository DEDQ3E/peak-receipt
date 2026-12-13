import { MINUTE, tradeCoverage } from './public/analysis.js';

const API = 'https://pro-api.coingecko.com/api/v3/onchain/networks/solana/';
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function hasBase58Bytes(value, bytes) {
  if (typeof value !== 'string' || value.length < bytes || value.length > Math.ceil(bytes * 1.37)) return false;
  let number = 0n;
  for (const digit of value) {
    const index = BASE58.indexOf(digit);
    if (index < 0) return false;
    number = number * 58n + BigInt(index);
  }
  const leading = value.match(/^1*/)[0].length;
  return leading + (number === 0n ? 0 : Math.ceil(number.toString(16).length / 2)) === bytes;
}

export const isPool = value => hasBase58Bytes(value, 32);
function numeric(raw) {
  if(typeof raw!=='number' && (typeof raw!=='string'||!raw.trim())) return null;
  return Number.isFinite(Number(raw)) ? Number(raw) : null;
}

function identity(row,body){
  const id=row.relationships?.base_token?.data?.id;
  const mint=id?.replace(/^solana_/,'');
  if(!isPool(mint))return {};
  const image=body.included?.find(t=>t.id===id)?.attributes?.image_url;
  return {mint,image:/^https:\/\/(assets\.geckoterminal\.com|coin-images\.coingecko\.com|assets\.coingecko\.com)\//.test(image)?image:null};
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function readCandles(body, start, end) {
  const list = body?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) throw new ApiError(502, 'CoinGecko returned an invalid candle series.');
  return list.filter(row => Array.isArray(row) && row.length === 6 && row.every(Number.isFinite)
    && row[0] % MINUTE === 0 && row[0] >= start && row[0] < end
    && row.slice(1, 5).every(value => value > 0) && row[5] > 0
    && row[2] >= Math.max(row[1], row[4]) && row[3] <= Math.min(row[1], row[4]))
    .sort((a, b) => a[0] - b[0]);
}

export function readTrades(records, base, start, end) {
  const trades = [];
  let skipped = 0;
  const seen = new Set();
  for (const record of records) {
    const trade = record?.attributes;
    const milliseconds = Date.parse(trade?.block_timestamp);
    const time = milliseconds / 1000;
    if (Number.isFinite(time) && (time < start || time >= end)) continue;
    if (seen.has(record?.id)) continue;
    const sell = trade?.from_token_address === base;
    const buy = trade?.to_token_address === base;
    const price = Number(sell ? trade?.price_from_in_usd : trade?.price_to_in_usd);
    const usd = Number(trade?.volume_in_usd);
    if (typeof record?.id !== 'string' || !record.id || !Number.isFinite(time)
      || sell === buy || !Number.isFinite(price) || price <= 0
      || !Number.isFinite(usd) || usd <= 0 || !hasBase58Bytes(trade?.tx_hash, 64)) {
      skipped++;
      continue;
    }
    seen.add(record.id);
    trades.push({
      id: record.id, time, side: sell ? 'sell' : 'buy', price, usd,
      tx: trade.tx_hash, flagged: trade.is_anomalous === true,
    });
  }
  return { trades: trades.sort((a, b) => a.time - b.time), skipped };
}

export function makeCoinGecko(key, fetcher = fetch) {
  const calls = [];
  let totalCalls = 0;
  let lastSuccess = null;
  let lastFailure = null;
  async function get(path, parameters, retry = true) {
    if (!key) throw new ApiError(503, 'Live data needs an Analyst key configured on the server. Try a saved case.');
    const now = Date.now();
    while (calls.length && calls[0] <= now - 60_000) calls.shift();
    if (calls.length >= 420) throw new ApiError(429,'Local API budget reached. Try in a minute.');
    calls.push(now);
    totalCalls++;
    let response;
    const url = new URL(path, API);
    url.search = new URLSearchParams(parameters).toString();
    try {
      response = await fetcher(url, {
        headers: { 'x-cg-pro-api-key': key, accept: 'application/json' },
        signal: AbortSignal.timeout(8000), redirect: 'error',
      });
    } catch {
      throw new ApiError(502, 'CoinGecko could not be reached. Try again shortly.');
    }
    if (!response.ok) lastFailure = {at: Date.now(), status: response.status};
    if (response.status === 429 && retry) {
      const seconds = Number(response.headers?.get('retry-after') || 1);
      if (seconds <= 5) {
        await new Promise(resolve => setTimeout(resolve, Math.max(1,seconds)*1000));
        return get(path,parameters,false);
      }
    }
    if (response.status === 404) throw new ApiError(404, 'CoinGecko could not find this Solana pool.');
    if (response.status === 429) throw new ApiError(429, 'CoinGecko is rate limiting requests. Try again shortly.');
    if ([401, 403].includes(response.status)) throw new ApiError(503, 'CoinGecko rejected the server key or this endpoint needs Analyst access.');
    if (!response.ok) throw new ApiError(502, 'CoinGecko could not return data for this request (HTTP ' + response.status + ').');
    try {
      const result = await response.json();
      lastSuccess = Date.now();
      return result;
    } catch {
      throw new ApiError(502, 'CoinGecko returned unreadable data.');
    }
  }

  return {
    usage() { return { totalCalls,lastSuccess,lastFailure,minuteCalls:calls.filter(t=>t>Date.now()-60000).length }; },
    async context(pool) {
      const body=await get('pools/'+pool,{include:'base_token'});
      const row=body.data;
      const mint = row?.relationships?.base_token?.data?.id?.replace(/^solana_/,'');
      if (!isPool(mint)) throw new ApiError(502,'Missing base token.');
      const a = row.attributes;
      let holders=null;
      try { holders=(await get('tokens/'+mint+'/info',{})).data?.attributes?.holders; }
      catch (error) { if(!(error instanceof ApiError)) throw error; }
      return {...identity(row,body),mint,created:a.pool_created_at,reserve:a.reserve_in_usd ?? null,volume:a.volume_usd?.h24 ?? null,
        holders:holders?.count ?? null,holderTime:holders?.last_updated ?? null,at:Date.now()};
    },
    async balances(address,page) {
      const body=await get('/api/v3/onchain/wallets/'+address+'/balances',{networks:'solana',page:String(page),per_page:'20'});
      const a=body.data?.attributes;
      if (!Array.isArray(a?.balances)) throw new ApiError(502,'Invalid balance response.');
      return {count:a.total_holdings,at:a.networks?.[0]?.last_updated_at,rows:a.balances.map(t=>({
        symbol:t.symbol,address:t.address,value:t.value_usd,reserve:t.total_reserve_in_usd,balance:t.balance
      }))};
    },
    async fx() {
      const data=await get('/api/v3/simple/price',{ids:'solana',vs_currencies:'usd,eur'});
      if (!(data.solana?.usd>0 && data.solana?.eur>0)) throw new ApiError(502,'Exchange rate unavailable.');
      return {eur:data.solana.eur/data.solana.usd};
    },
    marketHistory(id, end) {
      return get('/api/v3/coins/' + id + '/market_chart/range', {
        vs_currency:'usd', interval:'daily', from:String(end/1000 - 8*86400), to:String(end/1000 + 1)
      });
    },
    async venues(mint) {
      const body=await get('tokens/'+mint+'/pools',{page:'1'});
      if(!Array.isArray(body?.data)) throw new ApiError(502,'Invalid venue response.');
      return body.data.filter(row=>isPool(row.attributes?.address) && row.relationships?.base_token?.data?.id==='solana_'+mint)
        .map(row=>({pool:row.attributes.address,name:row.attributes.name,dex:row.relationships?.dex?.data?.id || 'Unknown',
          reserve:row.attributes.reserve_in_usd ?? null,volume:row.attributes.volume_usd?.h24 ?? null}));
    },
    async trending(page=1,limit=6) {
      const body = await get('trending_pools', {include:'base_token',duration: '24h', page: String(page)});
      if (!Array.isArray(body?.data)) throw new ApiError(502, 'CoinGecko returned an invalid market feed.');
      return body.data.filter(row => isPool(row?.attributes?.address) && row.attributes.name).slice(0, limit).map(row => {
        const a = row.attributes;
        return { ...identity(row,body), pool: a.address, name: a.name, dex: row.relationships?.dex?.data?.id || 'Solana',
          price: Number(a.base_token_price_usd) > 0 ? Number(a.base_token_price_usd) : null,
          change:numeric(a.price_change_percentage?.h24), move5:numeric(a.price_change_percentage?.m5),
          volume5:numeric(a.volume_usd?.m5), volume60:numeric(a.volume_usd?.h1) };
      });
    },
    async quotes(pools) {
      const body = await get('pools/multi/' + pools.join(','), {include:'base_token'});
      if (!Array.isArray(body.data)) throw new ApiError(502,'Invalid quote response.');
      return body.data.map(row => ({...identity(row,body),pool:row.attributes.address,price:numeric(row.attributes.base_token_price_usd),change:numeric(row.attributes.price_change_percentage?.h24)}));
    },
    async search(query) {
      const body = await get('/api/v3/onchain/search/pools', { query, network: 'solana', include:'base_token' });
      if (!Array.isArray(body.data)) throw new ApiError(502, 'CoinGecko returned invalid search results.');
      return body.data.filter(row => row?.id?.startsWith('solana_') && isPool(row.attributes?.address)).slice(0, 6).map(row => {
        const a = row.attributes;
        const usd = Number(a.base_token_price_usd);
        return { ...identity(row,body), pool: a.address, name: a.name, dex: row.relationships?.dex?.data?.id,
          price: Number.isFinite(usd) && usd > 0 ? usd : null };
      });
    },
    async dailyBars(pool,end) {
      const body=await get('pools/'+pool+'/ohlcv/minute',{currency:'usd',aggregate:'5',limit:'288',before_timestamp:String(end-1)});
      return readCandles(body,end-86400,end);
    },
    async lifetime(pool,end) {
      const data=await get('pools/'+pool+'/ohlcv/day',{currency:'usd',limit:'1000',before_timestamp:String(end-1)});
      return {bars:readCandles(data,0,end),at:Date.now()};
    },
    async series(pool, end, length = 36) {
      const start = end - length * MINUTE;
      const body = await get('pools/' + pool + '/ohlcv/minute', {
        currency: 'usd', limit: String(length), before_timestamp: String(end - 1),
      });
      const candles = readCandles(body, start, end);
      if (!candles.length) throw new ApiError(404, 'No swaps were recorded in this window. Try a different end time.');
      const { base, quote } = body.meta ?? {};
      if (!isPool(base?.address)) throw new ApiError(502, 'CoinGecko did not identify this pool’s base token.');
      return {
        pool, start, end, candles, base: base.address,
        symbol: String(base.symbol || 'Base token').slice(0, 40),
        quote: String(quote?.symbol || '?').slice(0, 40),
      };
    },
    async range(pool, base, start, end, maxPages = 8) {
      const records = [];
      const cursors = new Set();
      let cursor;
      do {
        const params = {
          from: String(start), to: String(end), token: base,
          per_page: '300', include_anomalous: 'true',
        };
        if (cursor) params.cursor = cursor;
        const body = await get('pools/' + pool + '/trades/range', params);
        if (!Array.isArray(body?.data) || !('next_cursor' in (body.meta ?? {}))) {
          throw new ApiError(502, 'CoinGecko returned an invalid trade page.');
        }
        records.push(...body.data);
        cursor = body.meta.next_cursor;
        if (!cursor) break;
        if (cursors.has(cursor)) break;
        cursors.add(cursor);
      } while (cursors.size < maxPages);
      return tradeCoverage(readTrades(records, base, start, end), Boolean(cursor));
    },
  };
}
