import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createApp} from '../server.js';

test('signed wallet session can save, reload and remove a private market, then sign out',async t=>{
  const server=createApp(); await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const call=(route,data,cookie='')=>fetch(origin+'/api/profile'+route,data===undefined?{headers:{cookie}}:{
    method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(data)
  });
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const bytes=publicKey.export({format:'der',type:'spki'}).subarray(-32);
  let n=BigInt('0x'+bytes.toString('hex')),wallet='';
  while(n){wallet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n%58n)]+wallet;n/=58n;}
  wallet='1'.repeat(bytes.findIndex(b=>b!==0))+wallet;
  const pool='11111111111111111111111111111111';
  assert.equal((await call('/favorite',{pool,saved:true})).status,401);
  const challenge=await call('/challenge',{wallet});
  const challengeCookie=challenge.headers.getSetCookie()[0].split(';')[0];
  const {message}=await challenge.json();
  const signature=sign(null,Buffer.from(message),privateKey).toString('hex');
  const verified=await call('/verify',{signature},challengeCookie);
  assert.equal(verified.status,200);
  const session=verified.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await call('/verify',{signature},challengeCookie)).status,401);
  for(let i=0;i<2;i++)assert.equal((await call('/favorite',{pool,label:'Test',saved:true},session)).status,200);
  assert.deepEqual(await (await call('',undefined,session)).json(),{wallet,favorites:[{pool,label:'Test'}]});
  assert.deepEqual(await (await call('')).json(),{wallet:null,favorites:[]});
  assert.deepEqual((await (await call('/favorite',{pool,saved:false},session)).json()).favorites,[]);
  for (const suffix of '23456789ABCDEFGHJKLMNPQRS') {
    const saved = await call('/favorite',{pool:'1'.repeat(31)+suffix,saved:true},session);
    assert.equal(saved.status,200);
  }
  assert.equal((await (await call('',undefined,session)).json()).favorites.length,25);
  await call('/logout',{},session);
  assert.equal((await (await call('',undefined,session)).json()).wallet,null);
});

test('Wallet Standard registry discovers a compatible late wallet and signs using its selected Solana account', async t=>{
  globalThis.window = new EventTarget();
  t.after(()=>delete globalThis.window);
  const {availableWallets,registry} = await import('../public/wallets.js');
  const account = {address:'sample',chains:['solana:mainnet'],features:['solana:signMessage']};
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const wallet = {name:'Test Solana wallet',chains:account.chains,features:{
    'standard:connect':{connect:async()=>({accounts:[account]})},
    'solana:signMessage':{signMessage:async input=>{
      assert.equal(input.account,account);
      return [{signature:sign(null,input.message,privateKey)}];
    }}
  }};
  let registered=false;
  registry.on('register',()=>{ registered=true; });
  const unregister=registry.register(wallet);
  assert.ok(registered);
  const connected=await availableWallets()[0].connect();
  const message=new TextEncoder().encode('test login');
  const {verify}=await import('node:crypto');
  assert.ok(verify(null,message,publicKey,await connected.sign(message)));
  unregister();assert.equal(availableWallets().length,0);
});
