export const MINUTE = 60;
export const DEFAULT_BAND = 5;

// The hourly window includes the current five minutes. Compare against
// the other eleven five-minute intervals, never against a missing baseline.
export function marketEvents(rows) {
  const events=[];
  for(const market of rows){
    const {move5,volume5,volume60}=market;
    const move=Number.isFinite(move5) && Math.abs(move5)>=3 ? move5 : null;
    const ratio=Number.isFinite(volume5) && Number.isFinite(volume60) &&
      volume5>=1000 && volume60>volume5 ? volume5*11/(volume60-volume5) : 0;
    const burst=Number.isFinite(ratio) && ratio>=3 ? ratio : null;
    if(move!==null || burst!==null)events.push({market,move,burst});
  }
  return events.sort((a,b)=>Math.max(Math.abs(b.move??0),b.burst??0)-Math.max(Math.abs(a.move??0),a.burst??0));
}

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
