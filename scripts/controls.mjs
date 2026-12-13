// All transactions, sign-in identities and quotes in this test are isolated fixtures.
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {createApp} from '../server.js';
const samples=JSON.parse(readFileSync('public/cases.json','utf8')),sample=samples[0];
const markets=JSON.parse(readFileSync('public/study.json','utf8')).pools.slice(0,6);
const baseTime=sample.minute,day=Math.floor(baseTime/86400)*86400;
const unit=sample.series.candles.find(row=>row[0]===baseTime);
let q=0;
const api={
 trending:async()=>markets.map((m,i)=>({...m,price:i+5,change:i-2})),
 dailyBars:async(pool,end)=>[[end-1500,1,2,1,1,3],[end-600,1,1,1,1,2]],
 search:async()=>markets,
 quotes:async pools=>pools.map(pool=>({pool,price:++q,change:10})),
 context:async()=>({at:Date.now(),holders:1,reserve:100,volume:2,created:'2026-01-02T00:00:00Z'}),
 balances:async(addr,page)=>({count:2,rows:[{symbol:'S'+page,value:page,reserve:10}]}),
 fx:async()=>({eur:.9}),
 lifetime:async()=>({bars:[[day-86400,1,1,1,1,1],[day,1,2,1,2,1]]}),
 venues:async()=>[{pool:sample.series.pool,name:'Test pool',dex:'Fixture',reserve:1}],
 series:async(pool,end,minutes)=>({...sample.series,pool,start:end-60*minutes,end,minutes,candles:Array.from({length:minutes},(_,i)=>[end-60*(minutes-i),unit[1],unit[2],unit[3],unit[4],unit[5]])}),
 range:async(pool,mint,start)=>({complete:true,trades:Array.from({length:50},(_,i)=>({...sample.coverage.trades[0],id:'t'+i,time:start+i,side:'sell',price:unit[2]*(.99-.1*(i%10)),usd:1+i}))}),
 marketHistory:async()=>{throw Error('offline test');}
};
const out=process.env.QA_OUT||'dist/ui-checks';
mkdirSync(out,{recursive:true});
const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
let app=createApp({api});
await new Promise(ok=>app.listen(0,'127.0.0.1',ok));
let host='http://127.0.0.1:'+app.address().port;
const page=await browser.newPage({viewport:{width:1366,height:900},permissions:['clipboard-read','clipboard-write'],reducedMotion:'reduce'});
page.setDefaultTimeout(4500);
let phase='';
const errors=[],inventory=new Map(),reports=[];
page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url().split('?')[0]);});
page.on('pageerror',err=>errors.push(err.message));
const record=(entry,hit=false)=>{
 const id=entry.route+' '+entry.key;
 if(!inventory.has(id))inventory.set(id,{...entry,hits:0});
 if(hit)inventory.get(id).hits++;
};
await page.exposeFunction('onHit',entry=>record(entry,true));
await page.addInitScript(()=>{
 window.describeControl=el=>{
  const parent=el.closest('details,[id]:not(button,select,input,summary),dialog');
  let key=el.id?'#'+el.id:el.getAttribute('aria-label')||el.dataset.jump||el.dataset.case||'';
  if(!key)key=(parent?.id||parent?.className||'main')+' '+(el.type==='radio'?el.value:el.textContent.trim().slice(0,42));
  if(el.closest('.plot-sizing'))key=el.closest('.plot-sizing').dataset.target+' '+(el.dataset.dimension||el.tagName);
  if(el.matches('summary'))key=(parent?.id||parent?.className||parent?.tagName)+' disclosure';
  if(el.closest('#presets'))key='cutoff '+el.querySelector('strong')?.textContent;
  if(el.closest('#sell-bars'))key='sell bin '+[...el.parentElement.children].indexOf(el);
  if(el.closest('#markets,#feed-rows,#wire-quotes'))key=el.parentElement.id+' '+[...el.parentElement.children].indexOf(el);
  if(el.closest('.watch-row'))key='watch '+(el.nextElementSibling?'open':'remove');
  if(el.closest('#alerts'))key='dismiss alert';
  if(el.matches('.row-toggle'))key='row details';
  if(el.closest('.sector'))key='sector '+el.querySelector('strong').textContent;
  return {route:location.pathname,key,kind:el.tagName};
 };
 for(const name of ['click','change','input'])document.addEventListener(name,e=>{
  const el=e.target.closest('button,input,select,summary');
  if(!el||!e.isTrusted)return;
  if((el.matches('button,summary')&&name==='click')||(el.matches('input,select')&&name!=='click'))window.onHit(window.describeControl(el));
 },true);
});
const collect=async()=>{for(const entry of await page.evaluate(()=>[...document.querySelectorAll('button,input,select,summary')].map(window.describeControl)))record(entry);};
async function cleanServer(){
  await page.goto('about:blank');app.close();
  app=createApp({api});await new Promise(ok=>app.listen(0,'127.0.0.1',ok));
  host='http://127.0.0.1:'+app.address().port;
}
const stage=async(name,fn)=>{
 phase=name;
 await fn();
 await collect();
 reports.push(name);console.log('PASSED',name);
};
const loc=q=>page.locator(q).first();
const click=async q=>{await loc(q).click();};
const check=async(q,flag=true)=>assert.equal(await loc(q).isVisible(),flag,q);
const wait=async q=>loc(q).waitFor({state:'visible'});
const gone=async q=>loc(q).waitFor({state:'hidden'});
const press=async(q,key)=>loc(q).press(key);
const pick=async(q,v)=>{
 const control=loc(q);
 await control.click();
 await page.keyboard.press('Escape');
 const values=await control.selectOption(v);
 assert.equal(values.length,1,q);
 assert.equal(await control.inputValue(),values[0],q);
 record(await control.evaluate(el=>window.describeControl(el)),true);
};
const go=async path=>{await page.goto(host+path,{waitUntil:'networkidle'});};
const archived=()=>go('/?case=sad');
const download=async q=>{
 const [file]=await Promise.all([page.waitForEvent('download'),click(q)]);
 assert.equal(await file.failure(),null);assert.ok(readFileSync(await file.path()).length>0);
};
const proof=async q=>{await click(q);assert.ok((await page.evaluate(()=>navigator.clipboard.readText())).length>3);};
const see=async(q,t)=>assert.match(await loc(q).innerText(),t);
const toggle=async(q)=>{await click(q+' > summary');await check(q+'[open]');await click(q+' > summary');await check(q+'[open]',false);};
const size=async width=>page.setViewportSize({width,height:860});
const timeReady=async()=>{await wait('#studio:enabled');await wait('#latest:enabled');};
try{
 await archived();await wait('#wire-quotes button');await collect();
 await stage('Navigation, guide, tour, close and cancel',async()=>{
   await click('#verify-claim');await click('#back-receipt');
   await click('#inspect-sales');await click('#back-receipt');
   await toggle('#pulse');
   await click('#help-open');await click('#guide button[aria-label]');await gone('#guide');
   await click('#help-open');await click('#guide button.primary');await gone('#guide');
   await click('#tour');await click('#end-tour');await gone('#tour-step');
   await click('#tour');for(let i=1;i<=5;i++){await see('#tour-step',new RegExp(i+'/5'));await click('#advance');}await gone('#tour-step');
   await toggle('#method');
   await click('#daily-brief summary');await wait('.brief-row');
   await proof('#daily-brief button:first-child');await download('#daily-brief button:nth-child(2)');
   await click('#daily-brief summary');
   await click('#nav-markets');await click('#market-browser button[aria-label]');await gone('#market-browser');
   await size(360);await click('#wire-next');await page.waitForFunction(()=>document.querySelector('#wire-quotes').scrollLeft>0);
   await click('#wire-all');await wait('#market-browser');await page.keyboard.press('Escape');await size(1366);
 });
 await stage('Address, disclosures, candles, layout and selection',async()=>{
   await click('#pair-detail summary');await proof('#copy-mint');await page.keyboard.press('Escape');await gone('#pair-detail[open]');
   for(const selector of ['.gesture-guide','#score-panel','.proof','#venues'])await toggle(selector);
   for(const q of ['#candles','#five','#fifteen','#hourly','#executions']){
     await click(q);assert.equal(await loc(q).getAttribute('aria-pressed'),'true');
   }
   for(const panel of ['price-chart','terrain','tape-chart']){
     const parent='.plot-sizing[data-target="'+panel+'"]';
     await click(parent+' summary');
     for(const dimension of ['width','height']){
       const q=parent+' [data-dimension="'+dimension+'"]';
       await press(q,dimension==='width'?'ArrowLeft':'ArrowRight');assert.notEqual(await loc(q).inputValue(),'100');
     }
     await click(parent+' button');assert.equal(await loc(parent+' input').inputValue(),'100');
     await click(parent+' summary');
   }
   await click('#full-view');await wait('.expanded');await click('#full-view');await gone('.expanded');
   await page.locator('#price-chart').hover();await page.mouse.wheel(0,-120);await click('#fit-price');
   await click('#next-minute');await click('#prev-minute');await pick('#minute',{index:1});await click('#peak');
   assert.equal(await loc('#minute').inputValue(),String(baseTime));
 });
 await stage('Band, replay, sort, exports, share studio and comparison',async()=>{
   for(const [i,b]of [1,5,10,20].entries()){
    await click('#presets button:nth-child('+(i+1)+')');assert.equal(await loc('#band').inputValue(),String(b));
   }
   await press('#band','ArrowLeft');await click('#presets button:nth-child(2)');
   await click('#chart-play');await click('#chart-play');await press('#chart-time','ArrowRight');
   await press('#second','End');for(const v of ['1','10','30','5'])await pick('#speed',v);
   await click('#play');await click('#play');await press('#second','End');
   await click('#near-only');await click('#more');assert.ok(await page.locator('#trade-rows tr').count()>14);
   for(const i of [2,3,1])await click('#sort label:nth-of-type('+i+')');
   for(const q of ['#download-trades','#export'])await download(q);
   for(const q of ['#brief-copy','#share-link'])await proof(q);
   await click('#studio');await pick('#card-format','square');await proof('#card-copy');await download('#card-png');await pick('#card-format','wide');await download('#card-png');await click('#share-studio form button');
   await click('#pin');await click('#compare-market');await click('[data-case=pistacio]');await see('#pair',/Pistacio/i);await wait('#difference:not(:empty)');await click('#unpin');
   await click('#choose-market');await click('[data-case=sad]');await see('#pair',/SAD/);
 });
 await cleanServer();await archived();
 await stage('Calendar, keyboard search, error handling and all returned market selectors',async()=>{
   await click('#choose-market');await click('.history-window summary');
   await page.fill('#end','2026-02-31 13:15');await page.fill('#pool','BONK');await click('#pool-form button[type=submit]');await wait('#status.error');
   await click('#clear-date');assert.equal(await loc('#end').inputValue(),'');
   await page.route('**/api/search?*',r=>r.fulfill({status:429,json:{error:'Slow down'}}),{times:1});
   await click('#pool-form button[type=submit]');await click('#retry-market');await wait('#markets button');await press('#pool','ArrowDown');
   assert.ok(await loc('#markets button').evaluate(el=>el===document.activeElement));await collect();
   for(const parent of ['markets','feed-rows','wire-quotes']){
     const n=await page.locator('#'+parent+' button').count();assert.ok(n>0);
     for(let i=0;i<n;i++){
       if(parent!=='wire-quotes'&&!await loc('#market-browser').isVisible())await click('#choose-market');
       if(parent==='markets'&&!await loc('#markets button').isVisible()){
         await page.fill('#pool','BONK');await click('#pool-form button[type=submit]');await wait('#markets button');
       }
       await page.locator('#'+parent+' button').nth(i).click();
       await gone('#market-browser');
       await page.waitForURL(url=>url.searchParams.get('pool')===markets[i].pool,{timeout:4500});
       await timeReady();
       assert.equal(new URL(page.url()).searchParams.get('pool'),markets[i].pool);
     }
   }
 });
 await cleanServer();await archived();
 await stage('Time windows, histories, quick launch, retry, volume bins',async()=>{
   await archived();
   await click('[data-period="60"]');await timeReady();
   for(const t of ['360','720','60']){await click('[data-period="'+t+'"]');await page.waitForURL(new RegExp('minutes='+t+'(&|$)'));await timeReady();}
   await click('#later');await timeReady();await click('#earlier');await timeReady();
   await click('#return-case');await gone('#latest');
   await click('#life summary');await wait('#life-chart');await pick('#day',{index:0});await pick('#half','24');await click('#session');await timeReady();
   await click('#life summary');await wait('#launch:enabled');await click('#launch');await timeReady();
   await click('#latest');await timeReady();
   await page.route('**/api/trades?*',r=>r.fulfill({status:503,json:{error:'Temporary fixture outage'}}),{times:1});
   await click('#prev-minute');await wait('#retry-trades');await click('#retry-trades');await gone('#retry-trades');await timeReady();
   await click('#today');await wait('#today:enabled');await timeReady();
   assert.equal(await page.locator('#sell-bars button:enabled').count(),10);
   for(let i=0;i<10;i++){
    const bin=page.locator('#sell-bars button').nth(i);assert.ok(await bin.isEnabled());
    await bin.click();await wait('#clear-sale-range');await click('#clear-sale-range');await gone('#clear-sale-range');
   }
 });


 await cleanServer();await archived();
 await stage('Profile, preferences, saved pools, alerts and portfolio pagination',async()=>{
   await archived();await click('#watch');await wait('#watch[aria-pressed=true]');
   await click('#save-report');await wait('#library a');
   for(const tab of ['lib-title','assets-title','pref-title','watch-title']){
     await click('[data-jump="'+tab+'"]');assert.equal(await page.evaluate(()=>document.activeElement.id),tab);
     assert.equal(await page.getAttribute('.profile-index [aria-current]','data-jump'),tab);
   }
   await page.locator('#profile').evaluate(el=>el.scrollTop=0);
   await page.waitForSelector('.profile-index [aria-current]',{state:'detached'});
   await click('#login');await see('#profile-status',/wallet/i);
   await page.fill('#watch-filter','unknown');await see('#watch-list',/No watched/);await page.fill('#watch-filter','');
   await pick('#alert-level','2');await click('#profile form[method=dialog] button');await gone('#profile');
   // The server normally caches prices. Simulate a fresh quote exactly 3% higher.
   await page.route('**/api/quotes?*',async req=>{
     const response=await req.fetch();
     const data=await response.json();
     for(const row of data.rows)row.price*=1.03;
     await req.fulfill({response,json:data});
   },{times:1});
   await click('#profile-open');
   await wait('#alerts button');await see('#alerts',/\+3\.00%/);await click('#profile form[method=dialog] button');
   await click('#alerts button');await gone('#alerts');
   await click('#profile-open');await click('.watch-row button:first-child');await gone('#profile');await timeReady();
   await click('#profile-open');await click('.watch-row button:last-child');await gone('.watch-row');
   await click('#browse-markets');await wait('#market-browser');await page.keyboard.press('Escape');
   await click('#profile-open');await page.fill('#address',sample.series.base);await click('#lookup button:first-of-type');await wait('#assets p');
   await click('#more-assets');await wait('#assets p:nth-child(2)');await click('#example-wallet');await wait('#assets p');
   await pick('#currency','EUR');await page.waitForFunction(()=>document.querySelector('#assets').textContent.includes('€'));
   await pick('#timezone','Local');await pick('#theme','Light');await check('html.light');await pick('#theme','Dark');
   await download('#my-export');await click('#erase');await click('#clear-data button[value=cancel]');await gone('#clear-data');await wait('#library a');
   await click('#erase');await click('#confirm-clear');await page.waitForLoadState('networkidle');await wait('#choose-market');
   await click('#profile-open');await see('#library',/Save report/);await page.keyboard.press('Escape');
 });
 await cleanServer();await archived();
 await stage('Simulated wallet, rejection, signed session, import and sign out',async()=>{
   await archived();await click('#watch');await wait('#watch[aria-pressed=true]');
   const {publicKey,privateKey}=generateKeyPairSync('ed25519');
   const bytes=publicKey.export({format:'der',type:'spki'}).subarray(-32);
   let n=BigInt('0x'+bytes.toString('hex')),address='';
   while(n){address='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n%58n)]+address;n/=58n;}
   for(const b of bytes){if(b!==0)break;address='1'+address;}
   await page.exposeFunction('fixtureSign',message=>Array.from(sign(null,Buffer.from(message),privateKey)));
   await page.evaluate(address=>{
     const fake={connect:async()=>({publicKey:address}),signMessage:async m=>({signature:Uint8Array.from(await window.fixtureSign(Array.from(m)))})};
     window.phantom={solana:{...fake,connect:async()=>{throw Error('Rejected');}}};
     window.solflare=fake;
   },address);
   await click('#profile-open');await wait('#login:enabled');
   await click('#login');await see('#profile-status',/cancelled/);
   await pick('#wallet-choice','Solflare');await click('#login');await wait('#logout');
   await proof('#copy-wallet');assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),address);
   await click('#import-device');await wait('.watch-row');await gone('#import-device');await click('#logout');await wait('#login');await gone('#logout');
 });
 for(const route of ['/scanner','/research']){
  await stage(route+' filters, ranking, rows, export and reports',async()=>{
   await size(360);await go(route);await wait('#results tr');await collect();
   await click('#daily-brief summary');await wait('.brief-row');await collect();
   await proof('#daily-brief button:first-child');await download('#daily-brief button:nth-child(2)');
   await toggle('#selection');await toggle('#intelligence details');
   await pick('#exchange',{index:1});await pick('#threshold','5');
   for(const rank of ['sold','drop','score','minute','gain'])await pick('#rank',rank);
   await page.fill('#filter','zzzzz_none');assert.equal(await page.locator('#results tr').count(),0);
   await click('#reset-filters');await wait('#results tr');
   await proof('#copy-view');await see('#radar-feedback',/copied/);await download('#csv');
   if(route==='/research'){await click('#next');await see('#page',/2 \/ /);await click('#back');await see('#page',/1 \/ /);}
   else{
     for(const id of ['#back','#next']){
       assert.ok(await loc(id).isDisabled());assert.ok(await loc(id).isHidden());

     }
   }
   const buttons=page.locator('.row-toggle');
   for(let i=0;i<await buttons.count();i++){
    const button=buttons.nth(i);await button.click();assert.equal(await button.getAttribute('aria-expanded'),'true');await button.click();
   }
   if(route==='/scanner'){
     // Check the shared paginator at the first page boundary beyond today's 12-pool feed.
     const sampleRows=JSON.parse(readFileSync('public/study.json','utf8')).rows.slice(0,21);
     await page.route('**/api/scanner',async req=>{
       const response=await req.fetch();
       const original=await response.json();
       await req.fulfill({response,json:{...original,rows:sampleRows}});
     },{times:1});
     await click('#reload');await wait('#next:enabled');
     assert.equal(await page.locator('#results tr').count(),20);
     await click('#next');await see('#page',/2 \/ 2/);
     assert.equal(await page.locator('#results tr').count(),1);
     await click('#back');await see('#page',/1 \/ 2/);
     assert.equal(await page.locator('#results tr').count(),20);
   }
   await click('#reload');await wait('#reload:enabled');
   if(route==='/scanner')await gone('#next');
  });
 }
 await stage('Weekly publication, dark and light, all sectors, export and embed',async()=>{
   await size(1280);await go('/weekly');await wait('#report');await collect();
   await click('#theme');await check('html.light');await click('#theme');
   for(const item of await page.locator('.sector summary').all()){await item.click();await item.click();}
   for(const id of ['copy','thread','link','embed'])await proof('#'+id);
   await download('#image');await toggle('.method');
 });
 await stage('Source health and retry',async()=>{await go('/status');await click('#check');await wait('#check:enabled');await see('#health',/markets|pool|trending|response|source|API/i);});
 assert.deepEqual(errors,[]);
}finally{
 await page.waitForTimeout(100);
 const rows=[...inventory.values()];
 const missing=rows.filter(x=>!x.hits);
 writeFileSync(out+'/controls.json',JSON.stringify({phase,reports,errors,rows,missing},null,2));
 console.log('Registered',rows.length,'Activated',rows.filter(r=>r.hits).length,'Pending',missing.map(m=>m.route+' '+m.key));
 await browser.close();app.close();
 if(reports.length===11)assert.deepEqual(missing,[]);
}
