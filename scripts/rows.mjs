import {chromium} from 'playwright';
import {strict as assert} from 'node:assert';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createApp} from '../server.js';
const live=createApp();
const archive=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
 if(!/^(?:(?:fonts|marks)\/)?[a-zA-Z0-9._-]+$/.test(path)){res.writeHead(404);res.end();return;}
 if(path==='favicon.ico'){res.writeHead(204);res.end();return;}
 try{
 const contents=await readFile('pages-dist/'+path);
 const type={html:'text/html',js:'text/javascript',json:'application/json',css:'text/css',jpg:'image/jpeg',webp:'image/webp',png:'image/png',woff2:'font/woff2'}[path.split('.').at(-1)];
 res.writeHead(200,{'Content-Type':type});res.end(contents);
 }catch{res.writeHead(404);res.end();}
});
for(const server of [live,archive])await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
const out=process.env.QA_OUT||'dist/ui-checks';
await mkdir(out,{recursive:true});
try{
 await Promise.all([live,archive].map(async server=>{
  const frozen=server===archive;
  const page=await browser.newPage({viewport:{width:360,height:800},reducedMotion:'reduce'});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const tests=[];
  await page.goto('http://127.0.0.1:'+server.address().port+(frozen?'/':'/research'));
  await page.waitForSelector('#results tr');
  const pages=Number((await page.innerText('#page')).split('/')[1].trim());
  for(let n=0;n<pages;n++){
    const amount=await page.locator('#results tr').count();
    for(let i=0;i<amount;i++){
      const row=page.locator('#results tr').nth(i);
      const button=row.locator('.row-toggle');
      const href=await row.locator('a').getAttribute('href');
      await button.click();
      assert.equal(await button.getAttribute('aria-expanded'),'true');
      assert.equal(await row.locator('td:visible').count(),7);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
      await button.click();
      assert.equal(await button.getAttribute('aria-expanded'),'false');
      assert.equal(await row.locator('td:visible').count(),4);
      if(frozen){
        await row.locator('a').click();
        const target=await page.locator('#detail a').first().getAttribute('href');
        const url=new URL(target);
        assert.equal(url.searchParams.get('pool'),href.split('/').at(-1));
        await page.locator('#detail button').click();
        assert.equal(await page.locator('#detail').isVisible(),false);
        tests.push([n+1,i+1,target]);
      }else tests.push([n+1,i+1,href]);
    }
    if(n===pages-1)assert.equal(await page.locator('#next').isDisabled(),true);
    else await page.locator('#next').click();
    if(n%5===0)console.log(frozen?'archive':'research',tests.length);
  }
  assert.deepEqual(errors,[]);
  assert.equal(new Set(tests.map(t=>t[2])).size,750);
  await page.locator('#back').click();
  assert.ok((await page.innerText('#page')).startsWith(String(pages-1)+' /'));
  await writeFile(out+'/'+(frozen?'archive':'research')+'-rows.json',JSON.stringify(tests));
  console.log('PASSED',frozen?'archive':'research',tests.length);
 }));
}finally{await browser.close();live.close();archive.close();}
