import { writeFile } from 'node:fs/promises';
import { isPool, makeCoinGecko } from '../coingecko.js';
import { serverKey } from '../server.js';
import { MINUTE, summarize } from '../public/analysis.js';

const seeds = [
  { id: 'sad', createdAt: '2026-12-08T09:19:21Z', pool: 'EA5GiXPja9dvzdkWZTSFqsLj1aEBwvJPYP84pRRgJss2', minute: 1796721540 },
  { id: 'pistacio', createdAt: '2026-08-25T19:22:21Z', pool: '22CfmLna8Bsh7xrbyvGSs6NdD31iFj1UFVnwB7EberWU', minute: 1796715300 },
];

try {
  const api = makeCoinGecko(await serverKey());
  const cases = [];
  for (const { id, pool, minute, createdAt } of seeds) {
    if (!isPool(pool)) throw new Error('Invalid pool in capture specification.');
    const series = await api.series(pool, minute + 4 * MINUTE, 12);
    const candle = series.candles.find(row => row[0] === minute);
    if (!candle) throw new Error('The saved minute has no candle.');
    const coverage = await api.range(pool, series.base, series.start, series.end, 24);
    if (!coverage.complete) throw new Error('Capture is incomplete for ' + id + '.');
    const capturedAt = new Date().toISOString();
    cases.push({ id, minute, series, coverage, capturedAt, createdAt });
    const trades = coverage.trades.filter(trade => trade.time >= minute && trade.time < minute + MINUTE);
    const receipt = summarize(candle, trades, 5, true);
    console.log(JSON.stringify({ id, minute, spike: candle[2] / candle[1], sales: receipt.count, sold: receipt.sold, archived: coverage.trades.length }));
  }
  await writeFile(new URL('../public/cases.json', import.meta.url), JSON.stringify(cases) + '\n');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
