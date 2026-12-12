import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {basket,buildWeekly,DAY} from '../weekly.js';
import {createApp} from '../server.js';
test('weekly calculation reconciles all eight daily shares and token contributions',async()=>{
  const end=Date.UTC(2026,11,8);
  const load=async id=>({market_caps:Array.from({length:8},(_,i)=>[end-(7-i)*DAY,100+i*(1+basket.findIndex(m=>m[1]===id))])});
  const result=await buildWeekly(end,load);
  for(let i=0;i<8;i++) assert.ok(Math.abs(100-result.groups.reduce((sum,g)=>sum+g.shares[i],0))<1e-8);
  for(const g of result.groups) assert.ok(Math.abs(g.delta-g.tokens.reduce((sum,t)=>sum+t.contribution,0))<1e-8);
  await assert.rejects(buildWeekly(end,async()=>({market_caps:[]})),/missing/);
});
test('offline edition is labeled, dated links never silently change dates, only the weekly embed is frameable',async t=>{
  const saved=JSON.parse(await readFile(new URL('../public/weekly-snapshot.json',import.meta.url)));
  const app=createApp({now:()=>saved.end+DAY});await new Promise(r=>app.listen(0,'127.0.0.1',r));t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.address().port;
  const report=await (await fetch(base+'/api/weekly')).json();
  assert.equal(report.end,saved.end);assert.equal(report.archived,true);
  assert.equal((await fetch(base+'/api/weekly?end=2026-12-01')).status,503);
  assert.match((await fetch(base+'/embed/weekly')).headers.get('content-security-policy'),/frame-ancestors https:/);
  assert.match((await fetch(base+'/weekly')).headers.get('content-security-policy'),/frame-ancestors 'none'/);
});
