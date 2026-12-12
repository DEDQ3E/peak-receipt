import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evidence,aftermath,median,spike} from '../public/evidence.js';
import {createApp} from '../server.js';
const bar=[60,80,100,75,92,50];
test('autopsy groups transaction legs, keeps active seconds and tests flagged swaps at fixed high',()=>{
  const trades=[[60,'a',5,95],[60,'a',15,100],[64,'b',10,98,true],[65,'c',20,90],[120,'d',50,100]].map(([time,tx,usd,price,flagged],id)=>({time,tx,usd,price,flagged,side:'sell',id}));
  const r=evidence(bar,{trades,complete:true});
  assert.equal(r.share,.6);assert.equal(r.sold,30);assert.equal(r.tx,2);assert.equal(r.seconds,2);
  assert.equal(r.concentration,2/3);assert.equal(r.clean,20);assert.equal(r.cleanShare,.5);
  assert.equal(evidence(bar,{trades,complete:false}).share,null);
  assert.equal(evidence(bar,{trades:[],complete:true}).sold,null);
});
test('close horizons use exact later minutes, never substitute prior closes',()=>{
  assert.deepEqual(aftermath(bar,[[120,0,0,0,75],[960,0,0,0,125]]),[-25,null,25,null]);
  assert.equal(spike([[0,140,150],bar]),bar);
  assert.equal(median([null,-25,0,3,-4]),-2);
  assert.equal(median([]),null);
});
test('study counts reconcile and each observation has a unique pool-hour',()=>{
  const study=JSON.parse(readFileSync('public/study.json'));
  assert.equal(study.rows.length+study.errors.filter(e=>e.minute).length,study.selected);
  assert.equal(new Set(study.rows.map(r=>r.pool+':'+Math.floor(r.minute/3600))).size,study.rows.length);
  for(const r of study.rows){
    assert.ok(r.gain>=2&&r.minute>=study.start&&r.minute<study.end-3600);
    if(r.share!==null)assert.ok(r.complete&&r.total>0&&r.share===r.sold/r.total);
  }
});
test('scanner caches a scan and venue and daily routes reject malformed addresses',async t=>{
  let hits=0;
  const api={trending:async()=>{hits++;return [{pool:'p'}];},series:async()=>({candles:[bar]}),range:async()=>({complete:true,trades:[]})};
  const server=createApp({api});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port+'/api/';
  for(const path of ['venues','lifetime'])assert.equal((await fetch(base+path+'?address=bad')).status,400);
  const responses=await Promise.all([fetch(base+'scanner'),fetch(base+'scanner')]);
  for(const res of responses)assert.equal((await res.json()).rows[0].gain,25);
  assert.equal(hits,1);
});

test('the 121st direct request in one minute returns 429',async t=>{
  const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
  const path='http://127.0.0.1:'+server.address().port+'/api/status';
  for(let i=0;i<120;i++){const res=await fetch(path);assert.equal(res.status,200);await res.json();}
  assert.equal((await fetch(path)).status,429);
});