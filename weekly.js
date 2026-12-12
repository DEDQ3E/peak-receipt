import { ApiError } from './coingecko.js';

export const DAY = 86400000;
export const basket = [
  ['DeFi','jupiter-exchange-solana','JUP'], ['DeFi','raydium','RAY'],
  ['Infrastructure','pyth-network','PYTH'], ['Infrastructure','jito-governance-token','JTO'],
  ['Memes','bonk','BONK'], ['Memes','dogwifcoin','WIF'],
];

export async function buildWeekly(end, load) {
  const members = [];
  for (const [sector,id,symbol] of basket) {
    const body = await load(id, end);
    const values = new Map(body.market_caps || []);
    const caps = Array.from({length:8}, (_,i) => values.get(end - (7-i)*DAY));
    if (!caps.every(n => Number.isFinite(n) && n > 0)) throw new ApiError(502,'A daily market cap is missing. Try the previous edition.');
    members.push({sector,id,symbol,caps});
  }
  const totals = members[0].caps.map((_,i) => members.reduce((sum,m) => sum + m.caps[i],0));
  const groups = [...new Set(members.map(m => m.sector))].map(name => {
    const tokens = members.filter(m => m.sector === name).map(m => ({
      id:m.id,symbol:m.symbol,start:m.caps[0],end:m.caps[7],
      contribution:100*(m.caps[7]/totals[7] - m.caps[0]/totals[0])
    })).sort((a,b) => Math.abs(b.contribution)-Math.abs(a.contribution));
    const shares = totals.map((total,i) => 100*members.filter(m => m.sector === name).reduce((sum,m) => sum+m.caps[i],0)/total);
    return {name,tokens,shares,delta:shares[7]-shares[0]};
  }).sort((a,b) => b.delta-a.delta);
  return {end,start:end-7*DAY,groups};
}
