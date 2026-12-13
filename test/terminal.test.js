import test from 'node:test';
import assert from 'node:assert/strict';
import {peakScore,summarizeMarkets,dailyPool} from '../public/metrics.js';
import {createApp} from '../server.js';
import {readFile} from 'node:fs/promises';
import {catalog,marks} from '../public/catalog.js';
const single={complete:true,share:.02,concentration:1,tx:1,total:100,sold:2};
test('Peak Score excludes partial coverage, missing observations and no sale minutes',()=>{
  assert.equal(peakScore(null),null);
  for(const field of [{complete:false},{share:null},{total:0},{concentration:null},{tx:0}])assert.equal(peakScore({...single,...field}),null);
  assert.equal(peakScore({...single,share:0,sold:0,tx:0,concentration:null}).value,0);
});
test('Peak Score honors volume, transaction diversity and the 100-point cap',()=>{
  assert.equal(peakScore(single).value,1);
  assert.equal(peakScore({...single,share:1,tx:30,concentration:.05}).value,100);
  assert.equal(peakScore({...single,share:1}).value,50);
  assert.equal(peakScore({...single,share:.5,tx:10,concentration:.1}).value,75);
});
test('Market summary uses independent coverage denominators for sales and later prices',()=>{
  const row={...single,dex:'DEX',pool:'one',after:[null,null,-5]};
  const a=summarizeMarkets([row,{...row,complete:false,after:[null,null,-23]},{...row,after:[null,null,null]}]);
  assert.deepEqual([a.priced,a.valid,a.held,a.worst.after[2]],[2,2,1,-23]);
  assert.deepEqual(a.venues,[{dex:'DEX',n:2,pools:1,median:-14}]);
  assert.equal(summarizeMarkets([]).worst,null);
});
test('Daily aggregation ignores out-of-day bars, missing closes and unmatched intervals',()=>{
  const bars=[[0,10,20,10,18,3],[300,9,10,7,9,1],[900,10,11,8,10,7],[86400,1,100,1,100,10]];
  const r=dailyPool(bars,0,86400);
  assert.deepEqual([r.bars,r.gain,r.volume,r.after],[3,100,11,-50]);
  assert.equal(dailyPool(bars.slice(0,2),0,86400).after,null);
  assert.equal(dailyPool([],0,86400),null);
});
test('Daily report is shared across concurrent requests, lists omissions and rolls over at UTC midnight',async()=>{
  let t=Date.UTC(2026,11,12,23,59),calls=0;
  const api={trending:async()=>[{pool:'a'},{pool:'b',name:'missing'}],dailyBars:async(pool,end)=>{
    calls++;return pool==='b'?[]:[[end-300,1,2,1,1,9]];
  }};
  const server=createApp({api,now:()=>t});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const read=async()=>await (await fetch('http://127.0.0.1:'+server.address().port+'/api/daily')).json();
    const [a,b]=await Promise.all([read(),read()]);
    assert.deepEqual(a,b);assert.equal(calls,2);assert.equal(a.end-a.start,86400);assert.deepEqual(a.missing,['missing']);
    t+=60000;assert.equal((await read()).end,a.end+86400);assert.equal(calls,4);
  }finally{server.close();}
});
test('Both saved pairs have a local logo matched by pool and mint',async()=>{
  const cases=JSON.parse(await readFile('public/cases.json','utf8'));
  for(const {series}of cases){
    assert.equal(catalog[series.pool].mint,series.base);
    assert.ok((await readFile('public/marks/'+marks[series.base].file)).length>0);
  }
});
