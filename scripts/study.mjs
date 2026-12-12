import {writeFile,rename,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {makeCoinGecko} from '../coingecko.js';
import {serverKey} from '../server.js';
import {aftermath,evidence,rise,spike} from '../public/evidence.js';
const api=makeCoinGecko(await serverKey());
const previous=process.argv.includes('--resume')?JSON.parse(await readFile('public/study.json','utf8')):null;
const end=previous?.end??Math.floor(Date.now()/3600000)*3600;
const start=end-48*3600;
const bases=new Map();
const pools=new Map(), candidates=[], rows=[], errors=[];
async function run(items,fn){
  const queue=items.slice();
  await Promise.all(Array.from({length:4},async()=>{
    while(queue.length){
      const item=queue.shift(),t=Date.now();
      if(api.usage().totalCalls>2100)throw Error('Study request budget reached');
      try{await fn(item);}catch(e){errors.push({pool:item.pool,minute:item.minute,reason:e.message});}
      await new Promise(r=>setTimeout(r,Math.max(0,1750-Date.now()+t)));
    }
  }));
}
if(previous){
  for(const market of previous.pools)pools.set(market.pool,market);
  rows.push(...previous.rows);
}else for(let p=1;p<=4;p++) for(const row of await api.trending(p,20))pools.set(row.pool,row);
console.log('Universe',pools.size);
await run([...pools.values()].filter(m=>!previous||previous.errors.some(e=>e.pool===m.pool)),async market=>{
  const bars=[];
  for(let i=0;i<4;i++){
    try{const data=await api.series(market.pool,end-i*43200,720);bars.push(...data.candles);bases.set(market.pool,data.base);}
    catch(e){if(e.status!==404)throw e;}
  }
  for(let hour=start;hour<end-3600;hour+=3600){
    const bar=spike(bars.filter(b=>b[0]>=hour&&b[0]<hour+3600));
    if(!bar||rise(bar)<2)continue;
    const hash=createHash('sha256').update(market.pool+':'+bar[0]).digest('hex');
    candidates.push({pool:market.pool,dex:market.dex,name:market.name,minute:bar[0],bar,after:aftermath(bar,bars),hash});
  }
});
console.log('Candidates',candidates.length,'errors',errors.length);
const selected=previous?candidates.filter(c=>previous.errors.some(e=>e.pool===c.pool&&e.minute===c.minute)):candidates.sort((a,b)=>a.hash.localeCompare(b.hash)).slice(0,750);
await run(selected,async item=>{
  const {pool,dex,name,bar,after,minute}=item;

  const trades=await api.range(pool,await bases.get(pool),minute,minute+60,2);
  rows.push({pool,dex,name,minute,gain:rise(bar),after,...evidence(bar,trades)});
  if(rows.length%100===0) console.log('Analyzed',rows.length);
});
if(!rows.length || rows.length<selected.length*.8) throw Error('Insufficient coverage: '+JSON.stringify(errors.slice(0,2)));
if(previous && rows.length+errors.length!==previous.selected)throw Error('Historical source changed. Keep original edition.');
const report={start,end,at:Date.now(),pools:[...pools.values()].map(({pool,name,dex})=>({pool,name,dex})),errors,candidates:previous?.candidates??candidates.length,selected:previous?.selected??selected.length,rows:rows.sort((a,b)=>b.minute-a.minute||a.pool.localeCompare(b.pool))};
await writeFile('study.tmp',JSON.stringify(report));
await rename('study.tmp','public/study.json');
console.log(rows.length,'rows',errors.length,'errors',api.usage());
