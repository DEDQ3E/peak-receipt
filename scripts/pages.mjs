import {mkdir,cp,readFile,writeFile} from 'node:fs/promises';
const out='pages-dist/';
await mkdir(out+'fonts',{recursive:true});
await cp('public/marks',out+'marks',{recursive:true});
for(const f of ['terminal.css','metrics.js','brief.js','buttons.js','identity.js','catalog.js','style.css','desk.css','charts.js','analysis.js','evidence.js','radar.js','study.json'])await cp('public/'+f,out+f);
for(const [family,weight] of [['sans',400],['sans',600],['mono',400]]){
  const name='ibm-plex-'+family+'-latin-'+weight+'-normal.woff2';
  await cp('node_modules/@fontsource/ibm-plex-'+family+'/files/'+name,out+'fonts/'+name);
  await cp('node_modules/@fontsource/ibm-plex-'+family+'/LICENSE',out+'fonts/LICENSE-'+family+'.txt');
}
const read=file=>readFile('public/'+file,'utf8');
await writeFile(out+'release.css',(await read('release.css')).replaceAll('/fonts/','./fonts/'));
const repo='https://github.com/DEDQ3E/peak-receipt';
const html=(await read('radar.html')).replace('<html lang="en">','<html lang="en" data-edition="archive">')
 .replaceAll('href="/','href="./').replace('src="/radar.js','src="./radar.js')
 .replace(/<nav .*?<\/nav>/,'<nav aria-label="Sections"><a href="https://peak-receipt.onrender.com/">Live app ↗</a><a href="./">Research</a><a href="./method.html">Method</a><a href="'+repo+'">GitHub ↗</a></nav>')
 .replace('href="./method"','href="./method.html"')
 .replace('Open a pair to inspect the exact minute and Solana transactions.','Select a pair to inspect the recorded minute and its follow-up prices.')
 .replace('Refresh data','Reload snapshot')
 .replace('<div class="table-wrap">','<section id="detail" class="audit-panel" hidden tabindex="-1"></section><div class="table-wrap">')
 .replace('<p class="eyebrow"','<p class="credit">Interactive archive · 750 Solana spikes · Fixed December 2026 edition · <a href="https://peak-receipt.onrender.com/scanner">Open live scanner ↗</a></p><p class="eyebrow"');
await writeFile(out+'index.html',html);
await writeFile(out+'method.html',(await read('method.html')).replaceAll('href="/','href="./').replaceAll('href="./?case=sad&amp;band=5"','href="'+repo+'#reproduce-the-lead-finding"').replaceAll('href="./?case=pistacio&amp;band=5"','href="'+repo+'#reproduce-the-lead-finding"').replace('href="./method"','href="./method.html"').replace('<a href="./status">API status</a>','<a href="'+repo+'">Full app</a>'));
await writeFile(out+'.nojekyll','');
console.log('Public research edition staged in pages-dist');
