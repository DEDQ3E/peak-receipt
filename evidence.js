import {summarize} from './analysis.js';
export const horizons=[1,5,15,60];
export const rise=bar=>100*(bar[2]/bar[1]-1);
export function spike(bars){
  return bars.reduce((best,row)=>!best || rise(row)>rise(best)?row:best,null);
}
export function aftermath(bar,bars){
  const close=new Map(bars.map(r=>[r[0],r[4]]));
  return horizons.map(m=>{
    const value=close.get(bar[0]+m*60);
    return value===undefined?null:100*(value/bar[2]-1);
  });
}
export function evidence(bar,coverage,band=5){
  const trades=coverage.trades.filter(t=>t.time>=bar[0]&&t.time<bar[0]+60);
  const full=summarize(bar,trades,band,coverage.complete);
  const clean=summarize(bar,trades.filter(t=>!t.flagged),band,coverage.complete);
  const tx=new Map(), seconds=new Set();
  for(const t of trades) if(full.near.has(t.id)){
    tx.set(t.tx,(tx.get(t.tx)||0)+t.usd);
    seconds.add(Math.floor(t.time-bar[0]));
  }
  return {sold:trades.length?full.sold:null,total:trades.length?full.total:null,share:full.share,
    tx:trades.length?tx.size:null,seconds:trades.length?seconds.size:null,
    concentration:full.sold>0?Math.max(...tx.values())/full.sold:null,
    flagged:trades.filter(t=>t.flagged).length,clean:clean.swapCount?clean.sold:null,
    cleanShare:clean.share,complete:coverage.complete,legs:trades.length};
}
export function median(values){
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  const n=sorted.length;
  return n?(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2:null;
}
