import {chromium} from 'playwright';
import {createApp} from '../server.js';
import assert from 'node:assert/strict';
const app=createApp({api:{trending:async()=>[],quotes:async()=>[]}});
await new Promise(r=>app.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+app.address().port;
const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
try{
 const page=await browser.newPage({reducedMotion:'reduce'});
 const baseline=new Map(),failures=[];
 for(const route of ['/','/scanner','/research','/weekly','/method','/status']){
  await page.goto(base+route);
  await page.evaluate(()=>document.fonts.ready);
  for(const width of [320,360,375,390,391,440,600,760,761,900,980,1100,1220,1251,1366,1440,1600,1920]){
   await page.setViewportSize({width,height:820});
   const geometry=await page.evaluate(()=>{
    const round=n=>Math.round(n*10)/10;
    const items=[...document.querySelectorAll('.masthead .brand,.masthead nav a,.masthead nav button,.masthead #profile-open')];
    return items.map(el=>{
      const r=el.getBoundingClientRect(),icon=el.querySelector('svg')?.getBoundingClientRect();
      return [round(r.x),round(r.y),round(r.width),round(r.height),round(icon.x),round(icon.y),round(icon.width),round(icon.height)];
    });
   });
   if(!baseline.has(width))baseline.set(width,geometry);
   assert.equal(geometry.length,11,route);
   for(const [i,row] of geometry.entries()){
     const [x,y,w,h,ix,iy,iw,ih]=row;
     if(w<30||x<0||x+w>width+0.1||iw<15||ih<15||ix<x-1||iy<y-1||ix+iw>x+w+1||iy+ih>y+h+1||row.some((v,k)=>Math.abs(v-baseline.get(width)[i][k])>0.5))failures.push({route,width,i,row,expected:baseline.get(width)[i]});
     for(const [a,b,c,d] of geometry.slice(0,i))if(x<a+c-.2&&a<x+w-.2&&y<b+d-.2&&b<y+h-.2)failures.push({route,width,i,overlap:true});
   }
   if(process.env.NAV_SHOTS&&[320,390,761,1100,1251,1600].includes(width))await page.locator('.masthead').screenshot({path:process.env.NAV_SHOTS+'/nav-'+(route.slice(1)||'home')+'-'+width+'.png'});
  }
 }
 if(failures.length)console.log(failures.slice(0,6),[...new Set(failures.map(x=>x.route+':'+x.width))]);
 assert.equal(failures.length,0);
 for(const [selector,target] of [['[title="Guide"]','#guide[open]'],['[title="Tour"]','#tour-step'],['#profile-open','#profile[open]'],['[title="Trades"]','#tape-title']]){
  await page.goto(base+'/research');
  await page.locator('.masthead '+selector).click();
  await page.locator(target).waitFor({state:'visible',timeout:4500});
  if(target==='#tape-title')assert.ok(await page.locator(target).evaluate(el=>el.getBoundingClientRect().top<innerHeight));
 }
 await page.goto(base+'/embed/weekly');
 assert.equal(await page.locator('.masthead').count(),0);
 console.log('Header aligned across six pages and '+baseline.size+' viewport widths.');
}finally{await browser.close();app.close();}
