export const MINUTE = 60;
export const DEFAULT_BAND = 5;

export function choosePeak(candles) {
  return candles.reduce((peak, candle) => candle[2] > peak[2] ? candle : peak, candles[0]);
}

export function summarize(candle, trades, band, complete) {
  const high = candle[2];
  const floor = high * (1 - band / 100);
  const sales = trades.filter(trade => trade.side === 'sell');
  const near = sales.filter(trade => trade.price >= floor);
  const total = sales.reduce((sum, trade) => sum + trade.usd, 0);
  const sold = near.reduce((sum, trade) => sum + trade.usd, 0);
  return {
    high, floor, sold, total, complete,
    count: near.length,
    swapCount: trades.length,
    share: complete && total > 0 ? sold / total : null,
    largest: near.reduce((max, trade) => Math.max(max, trade.usd), 0),
    near: new Set(near.map(trade => trade.id)),
  };
}

export function tradeCoverage(rows, truncated = false) {
  return { trades: rows.trades, complete: !truncated && rows.skipped === 0, skipped: rows.skipped };
}
