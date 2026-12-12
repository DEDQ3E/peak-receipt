import {createApp,serverKey} from '../server.js';
import {makeCoinGecko} from '../coingecko.js';
import {choosePeak} from '../public/analysis.js';
import assert from 'node:assert/strict';
async function check(origin){
  const read=async path=>{
    const r=await fetch(origin+path,{signal:AbortSignal.timeout(60000)});
    assert.equal(r.status,200,path.split('?')[0]+' HTTP '+r.status);
    return r;
  };
  const get=async path=>(await read(path)).json();
  assert.match(await (await read('/')).text(),/Peak Receipt/i);
  const {rows}=await get('/api/trending');
  assert.ok(rows.length);
  const pool=rows[0].pool;
  const data=await get('/api/series?minutes=60&pool='+pool);
  const minute=choosePeak(data.candles)[0];
  const query='?minutes=60&pool='+pool+'&end='+data.end+'&minute='+minute;
  const receipt=await get('/api/trades'+query);
  assert.ok(receipt.trades.length);
  console.log(origin,rows.length,'markets',data.candles.length,'candles',receipt.trades.length,'swaps',new Date(minute*1000).toISOString());
  assert.equal((await read('/og.png'+query)).headers.get('content-type'),'image/png');
  const context=await get('/api/context?address='+pool);
  assert.ok(context.mint);
  const study=await get('/study.json');
  assert.ok(study.rows.length>0);
  const scanner=await get('/api/scanner');
  assert.ok(scanner.rows.length);
  const daily=await get('/api/lifetime?address='+pool);
  assert.ok(Array.isArray(daily.bars));
  const other=await get('/api/venues?address='+context.mint);
  assert.ok(Array.isArray(other.rows));
  console.log('Research, scanner, daily candles, venues:',study.rows.length,scanner.rows.length,daily.bars.length,other.rows.length);
  for(const term of ['BONK','Solana','So11111111111111111111111111111111111111112']){
    assert.ok((await get('/api/search?q='+term)).length,term);
  }
  const wallet=await get('/api/balances?address=JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4');
  assert.ok(wallet.rows.length);
  const week=await get('/api/weekly');
  assert.equal(Boolean(week.archived),false,'Weekly archive fallback');
  console.log('Search, context, PNG, portfolio and weekly PASSED',wallet.count,'holdings',new Date(week.end).toISOString(),await get('/api/status'));
}
const server=createApp({api:makeCoinGecko(await serverKey())});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{await check('http://127.0.0.1:'+server.address().port);}
finally{server.close();}
if(!process.env.PUBLIC_URL){console.error('BLOCKED: PUBLIC_URL missing for deployment test');process.exitCode=2;}
else{const url=new URL(process.env.PUBLIC_URL);assert.equal(url.protocol,'https:');await check(url.origin);}
