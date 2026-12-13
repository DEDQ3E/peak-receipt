import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createApp} from '../dist/server.js';
import {readFileSync} from 'node:fs';
const samples=JSON.parse(readFileSync('public/cases.json','utf8'));
const sample=samples[0];
const api={
  trending:async()=>samples.map((s,i)=>({pool:s.series.pool,name:s.series.symbol,dex:'fixture',change:1,price:1,move5:i?-4:1,volume5:2000,volume60:6400})),
  search:async()=>[{pool:sample.series.pool,name:'Test pair',price:1}],
  context:async()=>({at:Date.now(),holders:1,reserve:0,volume:null}),
  balances:async()=>({count:1,rows:[{symbol:'TEST',value:1,reserve:3}]}),
  lifetime:async()=>({bars:sample.series.candles}),venues:async()=>[{pool:sample.series.pool,name:'Other market',dex:'Demo',reserve:0}],
  fx:async()=>({eur:.9}),quotes:async()=>[],series:async(pool,end,length)=>({...sample.series,pool,end,minutes:length,candles:sample.series.candles.map(row=>[end-60+row[0]-sample.minute,...row.slice(1)]).filter(row=>row[0]<end)}),range:async()=>sample.coverage,
  marketHistory:async()=>{throw Error('offline test');}
};
let server;
const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
const failures=new Set();
try{
  for(const width of [360,768,1440]){
    server?.close();
    server=createApp({api});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
    const page=await browser.newPage({viewport:{width,height:900},permissions:['clipboard-read','clipboard-write']});
    page.setDefaultTimeout(5000);
    page.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url());});
    page.on('pageerror',e=>failures.add(e.message));
    page.on('console',e=>{if(e.type()==='error') failures.add(e.text());});
    const click=selector=>page.locator(selector).first().click();
    const audit=async label=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' overflow');
      await page.evaluate(readFileSync('node_modules/axe-core/axe.min.js','utf8'));
      const issues=await page.evaluate(async()=> (await window.axe.run()).violations.map(v=>v.id+' '+v.nodes.map(n=>n.target.join(' ')).join(',')));
      for(const issue of issues)failures.add(label+' '+issue);
      for(const href of await page.locator('a[href]').evaluateAll(links=>links.map(a=>a.getAttribute('href')))){
        if(href.startsWith('#')) assert.ok(await page.locator(href).count(),href);
        else if(href.startsWith('/'))assert.ok((await page.request.get(base+href)).ok(),href);
      }
    };
    await page.goto(base,{waitUntil:'networkidle'});
    await audit('home');
    await click('#pulse summary');
    assert.equal(await page.locator('#pulse-events button').count(),2);
    await audit('market pulse');
    await click('#pulse-events button');
    await page.waitForURL(/pool=/);
    await page.waitForSelector('#pulse:not([open])');
    await page.goto(base+'/?case=sad',{waitUntil:'networkidle'});
    await click('#verify-claim');
    await click('#back-receipt');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'verify-claim');
    await page.keyboard.press('/');await audit('search');
    await page.fill('#pool','BONK');await click('#pool-form button[type=submit]');await click('#markets button');
    await page.waitForURL(/pool=/);
    await page.goto(base+'/?case=sad',{waitUntil:'networkidle'});
    await click('#near-only');
    await page.locator('#second').evaluate(el=>{el.value='1';el.dispatchEvent(new Event('input'));});
    await click('#inspect-sales');
    assert.equal(await page.inputValue('#second'),'60');
    assert.ok(await page.isChecked('#near-only'));
    assert.equal(await page.locator('#trade-rows a').count(),1);
    assert.match(await page.innerText('#trade-rows'),/1\.01/);
    assert.match(await page.innerText('#trade-scope'),/within 5%/);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'trade-context');
    await click('#back-receipt');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'inspect-sales');
    await click('#next-minute');
    assert.match(await page.innerText('#trade-rows'),/No recorded sales/);
    assert.equal(await page.innerText('#inspect-label'),'View all swaps');
    await click('#inspect-sales');
    assert.equal(await page.isChecked('#near-only'),false);
    assert.equal(await page.locator('#trade-rows a').count(),13);
    await click('#back-receipt');
    await click('#peak');
    await click('#near-only');
    await click('#help-open');await audit('guide');await page.keyboard.press('Escape');
    await click('#save-report');await audit('profile');await click('#example-wallet');
    await page.waitForSelector('#assets p');
    await page.selectOption('#currency','EUR');
    await page.waitForFunction(()=>document.querySelector('#assets').textContent.includes('€'));
    await page.selectOption('#timezone','Local');
    await page.selectOption('#theme','Light');
    await audit('light profile');
    await page.keyboard.press('Escape');
    // Wait for the drawer to actually leave the top layer before scanning the home surface.
    await page.waitForSelector('#profile',{state:'hidden',timeout:1200});
    await audit('light home');
    await click('#profile-open');
    await page.selectOption('#theme','Dark');
    const [backup]=await Promise.all([page.waitForEvent('download'),click('#my-export')]);
    assert.equal(await backup.failure(),null);
    await page.keyboard.press('Escape');
    await page.locator('#price-chart').hover();
    await page.waitForSelector('[data-plot="price-chart"] .plot-tip');
    await page.mouse.wheel(0,-120);
    await page.waitForFunction(()=>document.querySelector('#price-chart').dataset.zoomed==='true');
    await page.locator('#price-chart').press('0');
    await page.waitForFunction(()=>document.querySelector('#price-chart').dataset.zoomed==='false');
    const canvas=page.locator('#price-chart');
    await canvas.scrollIntoViewIfNeeded();
    const box=await canvas.boundingBox();
    const cdp=await page.context().newCDPSession(page);
    const fingers=async(type,positions)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:positions.map((r,i)=>
      ({x:box.x+box.width*r,y:box.y+box.height/2,id:i+1}))});
    await fingers('touchStart',[.4,.6]);
    await fingers('touchMove',[.24,.76]);
    await fingers('touchEnd',[]);
    await page.waitForSelector('#price-chart[data-zoomed=true]');
    await canvas.press('0');
    await cdp.detach();
    await page.locator('#price-chart').press('ArrowRight');
    await click('.plot-sizing summary');
    await page.locator('[data-dimension="height"]').first().press('ArrowRight');
    await click('.plot-sizing button');await click('.plot-sizing summary');
    for(const id of ['#candles','#five','#executions','#fit-price','#next-minute','#prev-minute','#peak','#pin','#compare-market'])await click(id);
    await page.locator('.case-button').last().click();
    await page.waitForSelector('#difference:not(:empty)');
    await click('#unpin');await click('#presets button');await click('#brief-copy');
    await click('#watch');await click('#profile-open');await page.waitForSelector('.watch-row');await page.keyboard.press('Escape');
    await click('#sell-bars button:enabled');await click('#clear-sale-range');
    await click('#sort label:last-child');await click('#share-link');
    for(const id of ['#download-trades','#export']){
      const [download]=await Promise.all([page.waitForEvent('download'),click(id)]);
      assert.equal(await download.failure(),null);
    }
    await page.selectOption('#speed','10');
    await click('#play');await click('#play');
    await click('#fifteen');await click('#hourly');await click('#executions');
    await click('#life summary');await page.waitForSelector('#life-chart:visible');await click('#life summary');
    await click('#venues summary');await page.waitForSelector('#venue-rows a');
    await click('#studio');await page.selectOption('#card-format','square');await click('#card-copy');
    const [image]=await Promise.all([page.waitForEvent('download'),click('#card-png')]);
    assert.equal(await image.failure(),null);await audit('share studio');await page.keyboard.press('Escape');
    await click('#tour');await page.waitForSelector('#tour-step');for(let i=0;i<5;i++)await click('#advance');
    for(const route of ['/weekly','/embed/weekly','/method','/status','/scanner','/research']){
      await page.goto(base+route,{waitUntil:'networkidle'});await audit(route);
      if(route==='/weekly')for(const id of ['.sector summary','#copy','#thread','#link','#embed','#theme','#image']) await click(id);
      if(route==='/status') await click('#check');
      if(route==='/research'||route==='/scanner'){
        await page.waitForSelector('#results a');
        await page.selectOption('#rank','sold');
        await page.fill('#filter','zzzzzznone');assert.equal(await page.locator('#results tr').count(),0);
        await page.fill('#filter','');await click('#copy-view');
        if(route==='/research'){await click('#next');await click('#back');}
        const [csv]=await Promise.all([page.waitForEvent('download'),click('#csv')]);assert.equal(await csv.failure(),null);
      }
    }
    console.log(width+'px browser scenarios executed with test fixtures');await page.close();
  }
}finally{await browser.close();server.close();}
assert.deepEqual([...failures],[]);
console.log('Playwright, internal links, console and axe PASSED');

