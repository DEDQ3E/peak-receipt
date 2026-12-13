import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
const base=process.env.QA_ORIGIN||'http://127.0.0.1:4202';
try{
 for(const width of [360,1440])for(const reducedMotion of ['no-preference','reduce']){
  const motion=reducedMotion==='no-preference';
  const page=await browser.newPage({viewport:{width,height:860},reducedMotion,hasTouch:width===360});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    window.effects=[];
    for(const name of ['animationstart','transitionrun'])document.addEventListener(name,event=>{
      window.effects.push([event.animationName||event.propertyName,event.pseudoElement,event.target.id]);
    },true);
    document.addEventListener('click',event=>{
      const target=event.target.closest('button');
      if(target?.getAnimations().some(a=>a.effect.getKeyframes().some(k=>k.scale)))window.pressed=true;
    });
  });
  const click=q=>width===360?page.tap(q):page.click(q);
  const settle=()=>page.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished));
  });
  const alignment=async selector=>{
    const distance=await page.locator(selector).evaluate(group=>{
      const tab=group.querySelector('[aria-pressed=true],[data-current],label:has(input:checked)');
      const box=tab.getBoundingClientRect(),area=group.getBoundingClientRect();
      const line=getComputedStyle(group,'::after'),matrix=new DOMMatrix(line.transform);
      return Math.max(Math.abs(box.left-area.left-matrix.e),Math.abs(box.bottom-area.top-matrix.f-2),Math.abs(box.width-parseFloat(line.width)));
    });
    assert.ok(distance<2,selector+' underline offset '+distance);
  };
  await page.goto(base+'/?case=sad',{waitUntil:'networkidle'});
  await page.waitForSelector('#studio:enabled');
  await page.evaluate(()=>document.fonts.ready);
  await settle();
  await alignment('.view-switch');
  await click('#candles');
  await settle();
  await alignment('.view-switch');
  assert.equal(await page.evaluate(()=>!!window.pressed),motion);
  assert.equal(await page.evaluate(()=>window.effects.some(([name,pseudo])=>name==='transform'&&pseudo==='::after')),motion,JSON.stringify(await page.evaluate(()=>window.effects.slice(-12))));
  for(const id of ['#five','#fifteen','#hourly','#executions'])await click(id);
  await settle();await alignment('.view-switch');
  await click('#sort label:last-child span');await settle();await alignment('#sort');
  await click('#profile-open');await settle();
  for(const name of ['lib-title','assets-title','watch-title']){
    await click('[data-jump="'+name+'"]');await settle();await alignment('.profile-index');
  }
  assert.equal(await page.evaluate(()=>window.effects.some(([name])=>name==='drawer')),motion);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#profile',{state:'hidden'});
  assert.equal(await page.evaluate(()=>window.effects.some(([name,,id])=>name==='overlay'&&id==='profile')),motion);
  await click('#choose-market');await settle();
  await page.keyboard.press('Escape');await page.waitForSelector('#market-browser',{state:'hidden'});
  await page.evaluate(()=>{for(let i=0;i<5;i++){document.getElementById('profile-open').click();document.getElementById('profile').close();}});
  await settle();
  assert.equal(await page.locator('dialog:visible').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click('nav a[href="/scanner"]');
  await page.waitForURL('**/scanner');
  if(motion)await page.waitForFunction(()=>window.effects.some(([name])=>name==='section-arrive'),null,{timeout:2000});
  else {
    await settle();
    assert.equal(await page.evaluate(()=>window.effects.some(([name])=>name==='section-arrive')),false);
  }
  assert.deepEqual(errors,[]);
  console.log('PASSED',width,reducedMotion,'press, tab alignment, sorting, drawer, Escape, repeated closes and navigation');
  await page.close();
 }
}finally{await browser.close();}
