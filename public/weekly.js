import './buttons.js';
const el = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const embedded = location.pathname === '/embed/weekly';
document.body.classList.toggle('embedded',embedded);
const date = ms => new Date(ms).toISOString().slice(0,10);
const pct = n => n.toFixed(2)+'%';
const pp = n => (n>0?'+':'')+n.toFixed(2)+' pp';
const usd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2});
function element(tag,text,cls) {
  const item=document.createElement(tag);
  item.textContent=text;
  if(cls) item.className=cls;
  return item;
}
el('theme').onclick=()=>document.documentElement.classList.toggle('light');
function editionUrl(report, embed=false) {
  const url = new URL(embed?'/embed/weekly':'/weekly',location.origin);
  if (!embed) url.searchParams.set('end',date(report.end));
  const sector=document.querySelector('.sector[open]');
  if(sector) url.searchParams.set('sector',sector.dataset.name);
  return url.href;
}
async function copy(text) {
  el('manual').hidden=true;
  try { await navigator.clipboard.writeText(text); el('notice').textContent='Copied to clipboard.'; }
  catch { el('manual').value=text; el('manual').hidden=false; el('manual').select(); el('notice').textContent='Select and copy the text below.'; }
}
function sectorRow(g) {
  const details=element('details','','sector');
  details.dataset.name=g.name; details.name='sector';
  details.open=query.get('sector')===g.name;
  const summary=element('summary','');
  summary.append(element('strong',g.name),element('span',pct(g.shares[0])+' → '+pct(g.shares[7]),'weight'),element('b',pp(g.delta),'delta'));
  const series=document.createElementNS('http://www.w3.org/2000/svg','svg');
  series.setAttribute('class','trend'); series.setAttribute('viewBox','0 0 300 60');series.setAttribute('preserveAspectRatio','none');
  const label=g.shares.map(pct).join(', ');
  series.setAttribute('role','img');series.setAttribute('aria-label','Daily share: '+label);
  const line=document.createElementNS(series.namespaceURI,'polyline');
  const min=Math.min(...g.shares), span=Math.max(...g.shares)-min || 1;
  line.setAttribute('points',g.shares.map((n,i)=>(3+42*i)+','+(52-44*(n-min)/span)).join(' '));
  line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('vector-effect','non-scaling-stroke');line.setAttribute('stroke-width','2');
  series.append(line);details.append(summary,series);
  for(const t of g.tokens){
    const row=element('div','','driver');
    const link=element('a',t.symbol);link.href='https://www.coingecko.com/en/coins/'+encodeURIComponent(t.id);link.target='_blank';link.rel='noopener';
    row.append(link,element('span',usd.format(t.start)+' → '+usd.format(t.end)),element('b',pp(t.contribution)));details.append(row);
  }
  return details;
}
async function load() {
  const url=new URL('/api/weekly',location.origin);
  if(query.has('end')) url.searchParams.set('end',query.get('end'));
  const response=await fetch(url);
  const r=await response.json();
  if(!response.ok) throw Error(r.error);
  const first=r.groups[0],last=r.groups.at(-1),driver=first.tokens[0];
  const headline=first.name+' gained '+first.delta.toFixed(2)+' points of basket share.';
  const dates=date(r.start)+' to '+date(r.end);
  const brief=dates+' UTC. '+headline+' '+last.name+' moved '+pp(last.delta)+'. Within '+first.name+', '+driver.symbol+' contributed '+pp(driver.contribution)+' to the change. The comparison covers six Solana ecosystem tokens.';
  el('headline').textContent=headline; el('edition').textContent=(r.archived?'Saved edition · ':'Edition · ')+dates+' UTC';
  el('brief').textContent=brief;el('groups').replaceChildren(...r.groups.map(sectorRow));el('report').hidden=false;
  el('copy').onclick=()=>copy(brief+' Data by CoinGecko API. '+editionUrl(r));
  el('thread').onclick=()=>copy(['1/4 '+headline+' '+dates+' UTC.','2/4 '+r.groups.map(g=>g.name+' '+pp(g.delta)).join(' · ')+'.','3/4 '+driver.symbol+' contributed '+pp(driver.contribution)+' within '+first.name+'. These are changes in share of a fixed six-token basket.','4/4 Data by CoinGecko API. Sources and calculation: '+editionUrl(r)].join('\n\n'));
  el('link').onclick=()=>copy(editionUrl(r));el('embed').onclick=()=>copy('<iframe src="'+editionUrl(r,true).replaceAll('&','&amp;')+'" title="Peak Receipt weekly sector shares" width="100%" height="650" loading="lazy"></iframe>');
  el('image').onclick=()=>{
    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=600;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#090d12';ctx.fillRect(0,0,1080,600);
    ctx.fillStyle='#56e4c1';ctx.font='24px Consolas';ctx.fillText('PEAK RECEIPT / WEEKLY ROTATION',54,72);
    ctx.fillStyle='#f4ead7';ctx.font='bold 48px sans-serif';ctx.fillText(headline,54,164,970);
    ctx.font='25px Segoe UI';ctx.fillText(dates+' UTC · Six-token Solana ecosystem basket',54,225);
    r.groups.forEach((g,i)=>{ctx.fillText(g.name,54,307+i*65);ctx.fillText(pct(g.shares[0])+' → '+pct(g.shares[7]),390,307+i*65);ctx.fillText(pp(g.delta),810,307+i*65);});
    ctx.fillStyle='#56e4c1';ctx.fillRect(54,492,970,2);ctx.font='23px Segoe UI';ctx.fillText('Data by CoinGecko API',54,554);
    const a=element('a','');a.href=canvas.toDataURL();a.download='peak-receipt-week-'+date(r.end)+'.png';a.click();
  };
  el('full').hidden=!embedded;el('full').href=editionUrl(r);
}
load().catch(error=>{el('edition').textContent=error.message+' Reload to retry.';});

if (embedded && !query.has('end')) {
  let day = date(Date.now());
  const checkDate = () => {
    const currentDay=date(Date.now());
    if (!document.hidden && day !== currentDay) {
      day=currentDay;
      load().catch(()=>{day='';});
    }
  };
  setInterval(checkDate,60000);
  document.addEventListener('visibilitychange',checkDate);
}
