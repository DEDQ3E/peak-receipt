import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { isPool, makeCoinGecko, readCandles, readTrades } from '../coingecko.js';
import { choosePeak, summarize } from '../public/analysis.js';
import { createApp } from '../server.js';
import { drawReceiptCard } from '../public/charts.js';

const pool = 'EA5GiXPja9dvzdkWZTSFqsLj1aEBwvJPYP84pRRgJss2';
const base = 'HakRyniC7psYKvAzrN5DM5rGjVgJ838a6UEpNpCspump';
const quote = 'So11111111111111111111111111111111111111112';
const signature = '1'.repeat(64);
const start = 1796721540;
const end = start + 60;
const candle = [start, 10, 15, 9, 14, 99];

function trade(id, time, sell, price = 15, usd = 20) {
  return {
    id,
    attributes: {
      tx_hash: signature, block_timestamp: new Date(time * 1000).toISOString(),
      from_token_address: sell ? base : quote, to_token_address: sell ? quote : base,
      price_from_in_usd: sell ? price : 1, price_to_in_usd: sell ? 1 : price,
      volume_in_usd: usd,
    },
  };
}

test('validates Solana addresses and keeps sorted nonempty minute candles inside the window', () => {
  assert.ok(isPool(pool));
  assert.ok(isPool('1'.repeat(32)));
  assert.equal(isPool('0'.repeat(44)), false);
  assert.equal(isPool('2'.repeat(32)), false);
  const later = [start + 60, 10, 17, 9, 14, 99];
  const rows = [later, [start - 60, 10, 15, 9, 14, 99], candle, [start + 120, 10, 10, 10, 10, 0]];
  assert.deepEqual(readCandles({ data: { attributes: { ohlcv_list: rows } } }, start, start + 180), [candle, later]);
  assert.equal(choosePeak([candle, later]), later);
});

test('counts sell legs at the lower bound and excludes buys, duplicate legs and the next minute', () => {
  const cutoff = trade('a', start, true, 14.25);
  const next = trade('d', end, true, 15, 1000);
  const second = trade('e', start, true, 15, 40);
  second.attributes.is_anomalous = true;
  const { trades, skipped } = readTrades([
    cutoff, trade('b', start + 1, false), cutoff,
    trade('c', start + 59.9, true, 14, 100), next, second,
  ], base, start, end);
  assert.equal(skipped, 0);
  assert.equal(trades.length, 4);
  assert.ok(trades.find(row => row.id === 'e').flagged);
  const result = summarize(candle, trades, 5, true);
  assert.equal(result.count, 2);
  assert.equal(result.sold, 60);
  assert.equal(result.total, 160);
  assert.equal(result.share, 0.375);
  assert.equal(result.largest, 40);
  assert.equal(summarize(candle, trades, 10, true).sold, 160);
  assert.equal(summarize(candle, trades, 5, false).share, null);
  assert.equal(summarize(candle, [], 5, true).share, null);
});

test('paginates through the official range endpoint and marks truncated or invalid data as partial', async () => {
  const calls = [];
  const fake = async (url, options) => {
    calls.push(url);
    assert.equal(url.host, 'pro-api.coingecko.com');
    assert.equal(options.headers['x-cg-pro-api-key'], 'testing-key');
    assert.equal(url.searchParams.get('include_anomalous'), 'true');
    assert.equal(url.searchParams.get('from'), String(start));
    assert.equal(url.searchParams.get('to'), String(end));
    return new Response(JSON.stringify(url.searchParams.get('cursor')
      ? { data: [trade('b', start + 1, false)], meta: { next_cursor: null } }
      : { data: [trade('a', start, true)], meta: { next_cursor: 'next' } }));
  };
  const api = makeCoinGecko('testing-key', fake);
  const full = await api.range(pool, base, start, end);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].searchParams.get('cursor'), 'next');
  assert.equal(full.complete, true);
  assert.equal(full.trades.length, 2);
  assert.equal((await api.range(pool, base, start, end, 1)).complete, false);
  const broken = makeCoinGecko('testing-key', async () => Response.json({
    data: [trade('broken', start, true, null)], meta: { next_cursor: null },
  }));
  assert.equal((await broken.range(pool, base, start, end)).complete, false);
});

test('serves the real entry point, exposes no secret files, validates minute and coalesces API calls', async t => {
  let seriesCalls = 0;
  let tradeCalls = 0;
  const server = createApp({
    now: () => end * 1000,
    api: {
      series: async () => { seriesCalls++; return { pool, base, candles: [candle] }; },
      range: async () => { tradeCalls++; return { complete: true, trades: [], skipped: 0 }; },
    },
  });
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await ready;
  const root = 'http://127.0.0.1:' + server.address().port;
  const page = await fetch(root);
  assert.match(await page.text(), /How much sold/);
  assert.ok(page.headers.get('content-security-policy'));
  assert.equal((await fetch(root + '/.env')).status, 404);
  assert.equal((await fetch(root + '/api/series?pool=bad')).status, 400);
  const url = root + '/api/trades?pool=' + pool + '&end=' + end + '&minute=' + start;
  const replies = await Promise.all([fetch(url), fetch(url), fetch(url)]);
  assert.deepEqual(replies.map(response => response.status), [200, 200, 200]);
  assert.equal(seriesCalls, 1);
  assert.equal(tradeCalls, 1);
  assert.equal((await fetch(url.replace('minute=' + start, 'minute=' + end))).status, 400);
});

test('both saved cases have CoinGecko trade signatures and a clear same-scale contrast', async () => {
  const cases = JSON.parse(await readFile(new URL('../public/cases.json', import.meta.url), 'utf8'));
  assert.equal(cases.length, 2);
  const results = cases.map(({ series, minute, coverage }) => {
    assert.ok(isPool(series.pool));
    assert.equal(coverage.complete, true);
    assert.ok(coverage.trades.every(row => /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(row.tx)));
    const selected = series.candles.find(row => row[0] === minute);
    assert.ok(selected);
    const trades = coverage.trades.filter(row => row.time >= minute && row.time < minute + 60);
    return { multiple: selected[2] / selected[1], sold: summarize(selected, trades, 5, true).sold };
  });
  assert.ok(Math.abs(results[0].multiple - results[1].multiple) < 0.1);
  assert.ok(results[0].sold > 0);
  assert.ok(results[1].sold > 100 * results[0].sold);
});

test('renders a share card with the observed value, threshold and full provenance', () => {
  const commands = [];
  const ctx = Object.fromEntries(['fillRect', 'fillText', 'save', 'restore', 'translate', 'clearRect',
    'beginPath', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill'].map(method =>
    [method, (...values) => commands.push([method, ...values])]));
  const coverage = { trades: readTrades([trade('a', start, true)], base, start, end).trades };
  const result = summarize(candle, coverage.trades, 5, true);
  const sourceUrl = 'http://127.0.0.1:4173/?case=sad&band=5';
  drawReceiptCard(ctx, { series: { symbol: 'Test', quote: 'SOL', pool }, candle, coverage, result, band: 5, sourceUrl });
  const labels = commands.filter(entry => entry[0] === 'fillText').map(entry => entry[1]);
  assert.ok(labels.includes('$20.00 sold'));
  assert.ok(labels.some(label => label.includes('$14.25')));
  assert.ok(labels.some(label => label.includes(pool)));
  assert.ok(labels.some(label => label.includes('Data by CoinGecko API')));
  assert.ok(labels.includes(sourceUrl));
});

test('micro-dollar ticks remain distinct and cover both ends of a sparse candle window', async () => {
  const { priceAxis } = await import('../public/charts.js');
  const axis = priceAxis(6.9835e-8, 2.1025e-6);
  assert.equal(axis.unit, 'µUSD');
  assert.ok(axis.min * axis.scale <= 6.9835e-8);
  assert.ok(axis.max * axis.scale >= 2.1025e-6);
  assert.equal(new Set(axis.ticks.map(axis.label)).size, axis.ticks.length);
  assert.ok(priceAxis(1,1).ticks.length >= 2);
});

test('same-second trades retain the count, median, extremes and both side totals', async () => {
  const { secondBins } = await import('../public/charts.js');
  const trades = [{time:11,side:'buy',usd:100,price:8}, {time:11,side:'sell',usd:1,price:2,id:'near'}];
  const bins = secondBins(trades, 0, new Set(['near']));
  assert.equal(bins.length,60);
  assert.equal(bins[10].median,null);
  assert.deepEqual(bins[11], {second:11,buy:100,sell:1,buys:1,sells:1,near:1,prices:[2,8],median:5});
});

test('replay keeps volume colors stable and hides cells beyond the playhead', async () => {
  const { drawTape } = await import('../public/charts.js');
  const trades = [{time:11,side:'buy',usd:100,price:4}, {time:10,side:'sell',usd:1,price:2}];
  function cells(elapsed) {
    const painted = [];
    const ctx = new Proxy({fillRect(x,y,w,h) {
      if (this.fillStyle.startsWith('rgba')) painted.push([x,y,w,h,this.fillStyle]);
    }}, {get: (obj,key) => obj[key] ?? (()=>{})});
    drawTape(ctx,600,145,0,trades,new Set(),true,elapsed);
    return painted;
  }
  assert.equal(cells(10).length,0);
  assert.deepEqual(cells(11),[cells(60)[1]]);
});
