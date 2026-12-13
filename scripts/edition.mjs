import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const mime={png:'image/png',webp:'image/webp',jpg:'image/jpeg',html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',woff2:'font/woff2'};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/favicon.ico'){res.writeHead(204);return res.end();}
  if(!/^\/peak-receipt\/(fonts\/)?[a-z0-9.-]*$/.test(path)&&!/^\/peak-receipt\/marks\/[a-zA-Z0-9]{3,48}\.(?:webp|png|jpg)$/.test(path)){res.writeHead(404);return res.end();}
  try{
    const file=path.slice('/peak-receipt/'.length)||'index.html';
    const bytes=await readFile('pages-dist/'+file);
    res.setHeader('content-type',mime[file.split('.').at(-1)]);res.end(bytes);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=process.argv[2]||'http://127.0.0.1:'+server.address().port+'/peak-receipt/';
const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
try{
  const errors=[];
  for(const width of [360,1440]){
    const p=await browser.newPage({viewport:{width,height:900}});
    p.on('pageerror',err=>errors.push(err.message));
    p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    await p.goto(base,{waitUntil:'networkidle'});
    await p.waitForSelector('#results a',{timeout:9000});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.waitForSelector('#results a .token-mark img');
    console.log(width,await p.innerText('#summary'));
    const partialRows=p.locator('#results tr').filter({hasText:'Partial'});
    assert.ok(await partialRows.count()>0,'Archive must label truncated observations');
    await partialRows.first().locator('a').click();
    assert.match(await p.innerText('#detail'),/Partial trade history/);
    assert.doesNotMatch(await p.innerText('#detail'),/at least .0[.]00/i);
    await p.click('#detail button');
    await p.locator('#results a').first().click();await p.waitForSelector('#detail a');
    const detail=new URL(await p.locator('#detail a').first().getAttribute('href'));
    assert.equal(detail.origin,'https://peak-receipt.onrender.com');
    assert.ok(detail.searchParams.get('pool') && detail.searchParams.get('minute'));
    assert.equal(detail.searchParams.get('band'),'5');
    await p.click('#detail button');await p.click('#next');
    await p.click('nav a[href="./method.html"]');await p.waitForSelector('h2');
    await p.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Archive navigation, detail and method PASSED');
}finally{await browser.close();server.close();}
