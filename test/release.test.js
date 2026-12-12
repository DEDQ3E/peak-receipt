import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.js';
import {makeCoinGecko} from '../coingecko.js';
import {summarize} from '../public/analysis.js';
test('manual threshold: $15 of $60 at 5%, $60 at 10%, buys excluded',()=>{
  const rows=[{id:'a',price:95,side:'sell',usd:15},{id:'b',price:91,side:'sell',usd:45},{id:'c',price:99,side:'buy',usd:12}];
  const bar=[0,80,100,80,95,72];
  assert.equal(summarize(bar,rows,5,true).share,.25);
  assert.equal(summarize(bar,rows,10,true).sold,60);
  assert.equal(summarize(bar,rows,5,false).share,null);
  assert.equal(summarize(bar,[],5,true).share,null);
});
test('HTTP proxy rejects invalid addresses, retries a 429 once and permits an empty feed',async t=>{
  let count=0;
  const api=makeCoinGecko('test',async()=>++count===1?new Response('',{status:429}):Response.json({data:[]}));
  const server=createApp({api});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(base+'/api/balances?address=wrong')).status,400);
  const started=Date.now();
  assert.deepEqual((await (await fetch(base+'/api/trending')).json()).rows,[]);
  assert.ok(Date.now()-started>=980);
  assert.equal(count,2);
  assert.equal((await fetch(base+'/api/unknown')).status,404);
  assert.equal((await fetch(base+'/og.png?case=sad')).headers.get('content-type'),'image/png');
});

