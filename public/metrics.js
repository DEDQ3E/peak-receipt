// Descriptive coverage of trades close to a given high. No prediction, no future input.
export function peakScore(row){
  if(!row?.complete||!(row.total>0)||!Number.isFinite(row.share)||row.share<0||row.share>1)return null;
  if(row.share===0)return {value:0,volume:0,breadth:0,spread:0};
  if(!Number.isInteger(row.tx)||row.tx<1||!(row.concentration>0&&row.concentration<=1))return null;
  const volume=50*row.share;
  const breadth=25*Math.min(1,(row.tx-1)/9);
  const spread=25*Math.min(1,(1-row.concentration)/.9);
  return {value:Math.round(volume+breadth+spread),volume,breadth,spread};
}
export function summarizeMarkets(rows){
  const valid=rows.filter(r=>peakScore(r)!==null);
  const priced=rows.filter(r=>Number.isFinite(r.after?.[2]));
  const byDex=new Map();
  for(const row of priced){
    if(!byDex.has(row.dex))byDex.set(row.dex,[]);
    byDex.get(row.dex).push(row);
  }
  const median=values=>{
    const a=values.sort((x,y)=>x-y),i=Math.floor(a.length/2);
    return a.length?(a[i]+a[(a.length-1)-i])/2:null;
  };
  return {valid:valid.length,zero:valid.filter(r=>r.sold===0).length,
    priced:priced.length,held:priced.filter(r=>r.after[2]>=-5).length,
    worst:priced.reduce((a,b)=>!a||a.after[2]>b.after[2]?b:a,null),
    venues:[...byDex].map(([dex,group])=>({dex,n:group.length,pools:new Set(group.map(r=>r.pool)).size,median:median(group.map(r=>r.after[2]))})).sort((a,b)=>b.n-a.n)};
}
export function dailyPool(candles,start,end){
  const bars=candles.filter(r=>r[0]>=start&&r[0]+300<=end).sort((a,b)=>a[0]-b[0]);
  if(!bars.length)return null;
  const top=bars.reduce((best,row)=>row[2]/row[1]>best[2]/best[1]?row:best);
  const later=bars.find(c=>c[0]===top[0]+900);
  return {minute:top[0],gain:100*(top[2]/top[1]-1),after:later?100*(later[4]/top[2]-1):null,
    volume:bars.reduce((n,r)=>n+r[5],0),bars:bars.length,trend:bars.map(r=>[r[0],r[4]])};
}
