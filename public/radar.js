import './buttons.js';
import {intelligence} from './brief.js';
import {peakScore} from './metrics.js';
import {identify,exchange,trace} from './identity.js';
import {median,horizons} from './evidence.js';
import {money,utcMinute} from './charts.js';
const $=id=>document.getElementById(id);
const archive=document.documentElement.dataset.edition==='archive';
const study=archive||location.pathname==='/research',query=new URLSearchParams(location.search);
const pct=x=>x==null?'N/A':(x>0?'+':'')+x.toFixed(1)+'%';
const make=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
const filters=['filter','exchange','threshold','rank'];
let data,rows=[],page=0,busy=false;
if(!archive)document.querySelector('nav a[href="'+location.pathname+'"]').setAttribute('aria-current','page');
if(!study)$('question').textContent='Live spike scanner';
function cohorts(){
  const valid=rows.filter(r=>r.complete&&r.share!=null);
  const groups=[valid.filter(r=>r.share<.1),valid.filter(r=>r.share>=.1&&r.share<.5),valid.filter(r=>r.share>=.5)];
  const labels=['Under 10%','10% to <50%','50% or more'];
  const maxChange=Math.max(1,...groups.flatMap(g=>horizons.map((_,k)=>Math.abs(median(g.map(r=>r.after[k]))||0))));
  const grid=$('strata');grid.replaceChildren();
  for(const name of ['Sell share',...horizons.map(m=>'+'+m+'m')])grid.append(make('strong',name));
  const results=groups.map((g,i)=>{
    grid.append(make('strong',labels[i]));
    return horizons.map((_,k)=>{
      const values=g.map(r=>r.after[k]).filter(Number.isFinite),m=median(values);
      const cell=make('div',pct(m));
      cell.append(make('small','n='+values.length));
      if(m!=null){
        const line=make('i','');line.style.width=Math.abs(m)/maxChange*100+'%';line.className=m>=0?'positive':'negative';cell.append(line);
      }
      grid.append(cell);
      return m;
    });
  });
  $('study-plot').hidden=false;
  $('interpret').textContent='Groups use the share of minute sell dollars within 5% of the high. '+valid.length+' of '+rows.length+' observations have complete coverage and positive sell volume.';
  const a=results[0][2],b=results[2][2],mid=results[1][2];
  $('lead').textContent=a==null||b==null?'Too few priced observations to compare both groups at +15 minutes.':
    'Fifteen minutes later, the median close was '+pct(a)+' from the high for spikes with under 10% of sell volume near the top, versus '+pct(b)+' for those with at least 50%.'+(mid!=null?' The middle group returned '+pct(mid)+'.':'')+' These are sample medians, not forecasts.';
}
function draw(){
  if(!data)return;
  $('radar-feedback').hidden=true;
  const term=$('filter').value.trim().toLowerCase(),dex=$('exchange').value,rank=$('rank').value;
  if(archive)$('detail').hidden=true;
  const key=r=>rank==='score'?(peakScore(r)?.value??-Infinity):rank==='sold'&&!r.complete?-Infinity:rank==='drop'?(r.after[2]==null?-Infinity:-r.after[2]):r[rank]??-Infinity;
  rows=data.rows.filter(r=>(r.name+' '+r.pool).toLowerCase().includes(term)&&(!dex||r.dex===dex)&&r.gain>=Number($('threshold').value)).sort((a,b)=>key(b)-key(a));
  const qs=new URLSearchParams();
  for(const id of filters)if($(id).value)qs.set(id,$(id).value);
  if(study&&rows.length)cohorts();
  if(study&&!rows.length){$('study-plot').hidden=true;$('lead').textContent='No matching pools. Clear the filters to see all observations.';}
  $('reset-filters').hidden=!filters.some(id=>$(id).value!==({rank:'gain',threshold:'0'}[id]||''));
  intelligence(rows);
  if($('daily-brief')?.open)qs.set('brief','1');
  const pages=Math.max(1,Math.ceil(rows.length/20));
  page=Math.min(page,pages-1);if(page)qs.set('page',page+1);
  history.replaceState(null,'','?'+qs);
  $('results').replaceChildren();$('back').disabled=!page;$('next').disabled=page>=pages-1;
  $('page').textContent=(page+1)+' / '+pages;
  for(const id of ['back','page','next'])$(id).hidden=pages===1;
  $('csv').disabled=!rows.length;
  $('summary').textContent=rows.length?rows.length+' observations across '+new Set(rows.map(r=>r.pool)).size+' pools':'No matching observations. Check filters or refresh.';
  const partial=rows.filter(r=>!r.complete).length;
  if(partial)$('summary').textContent+=' · '+partial+' with incomplete trades. Open the pair for observed sales.';
  for(const r of rows.slice(page*20,page*20+20)){
    const row=make('tr',''),a=make('a',r.name),first=make('td','');
    const end=study?r.minute+60*16:data.end;
    a.href='/?'+new URLSearchParams({pool:r.pool,end,minute:r.minute,minutes:60,chart:'1m',band:5});
    if(archive){
      const live=new URL(a.getAttribute('href'),'https://peak-receipt.onrender.com').href;
      a.href='https://www.geckoterminal.com/solana/pools/'+r.pool;
      a.onclick=event=>{
        event.preventDefault();
        const box=$('detail');
        const inspect=make('a','Inspect minute trades ↗');inspect.href=live;
        const src=make('a','View pool on GeckoTerminal ↗');src.href=a.href;
        const close=make('button','Close observation');close.onclick=()=>{box.hidden=true;a.focus();};
        box.hidden=false;
        box.replaceChildren(make('h2',r.name+' · '+utcMinute(r.minute)),
          make('p',pct(r.gain)+' from open to high. '+(!r.complete?'Partial trade history. The study checks up to two pages per event. Inspect minute trades to check up to eight.':r.sold==null?'No priced swaps.':money(r.sold)+' sold near the high across '+r.tx+' observed transactions in '+r.seconds+' active seconds.')),
          make('p',horizons.map((m,i)=>'+'+m+' min '+pct(r.after[i])).join('   /   ')),
          make('p',!r.complete?'Excluded from sell-share groups. Follow-up prices come from independent candles.':r.flagged+' flagged legs. Excluding them at the same high: '+(r.clean==null?'N/A':money(r.clean))+'.'),
          inspect,document.createTextNode('  ·  '),src,make('p',''),close);
        box.focus();box.scrollIntoView({block:'center'});
      };
    }
    identify(a,r);
    const dex=make('small',r.dex);exchange(dex,r.dex);
    const score=peakScore(r);
    const scoreText=make('span','Score '+(score?score.value:'N/A'));
    scoreText.title='Peak Score out of 100 at a 5% band. Open the market for the breakdown.';
    dex.append(scoreText);first.append(a,dex);
    if(r.trend?.length){const mini=trace(r.trend,'Observed one-minute closes in the scanner window');if(mini)first.append(mini);}
    row.append(first);
    for(const text of [utcMinute(r.minute).slice(5,16),pct(r.gain),!r.complete?'Partial':r.sold==null?'N/A':money(r.sold),r.share==null?'N/A':(100*r.share).toFixed(1)+'%',!r.complete||r.tx==null?'N/A':r.tx,pct(r.after[2])])row.append(make('td',text));
    const labels=$('results').closest('table').querySelectorAll('thead th');
    Array.from(row.cells).forEach((cell,i)=>{cell.dataset.label=labels[i]?.textContent.trim() || '';});
    const detail=make('button','Details');
    detail.type='button';
    detail.className='row-toggle';
    detail.setAttribute('aria-label','Details for '+r.name+' at '+utcMinute(r.minute)+' UTC');
    detail.setAttribute('aria-expanded','false');
    detail.onclick=()=>{
      const open=row.classList.toggle('is-open');
      detail.setAttribute('aria-expanded',String(open));
      detail.textContent=open?'Hide':'Details';
      detail.setAttribute('aria-label',detail.textContent+' for '+r.name+' at '+utcMinute(r.minute)+' UTC');
    };
    first.append(detail);
    $('results').append(row);
  }
}
async function load(){
  if(busy)return;
  busy=true;$('reload').disabled=true;
  const old=Boolean(data);
  try{
    const response=await fetch(study?'./study.json':'/api/scanner');
    const next=await response.json();if(!response.ok)throw Error(next.error);
    const prev=$('exchange').value;
    $('exchange').replaceChildren(new Option('All DEXs',''));
    for(const dex of [...new Set(next.rows.map(r=>r.dex))].sort())$('exchange').add(new Option(dex,dex));
    if(!old){
      for(const id of filters)if(query.has(id))$(id).value=query.get(id);
      if(!$('rank').value)$('rank').value='gain';
      page=Math.max(0,parseInt(query.get('page'),10)-1||0);
    }else $('exchange').value=prev;
    data=next;
    $('stamp').textContent=study?'SOLANA / FIELD STUDY · '+utcMinute(data.start)+' to '+utcMinute(data.end-3600):'SOLANA / LAST HOUR · '+utcMinute(data.end)+' · 5 MIN REFRESH';
    $('rules').textContent=study?
      'First four pages of 24h trending pools at collection ('+data.pools.length+' pools). One maximum high/open rise of at least 2% per pool per UTC hour. '+data.candidates+' eligible events. Selected '+data.selected+' by sorting SHA-256(pool:minute) ascending, capped at 750. The final hour supplies follow-up prices. Two trade pages per event. The trending list introduces selection bias. Repeated pools are correlated. No prediction or causal claim.':
      'For each of up to 12 trending pools, inspect the minute with the greatest percentage rise from open to high in the last closed hour of minutes. Updated on demand every five minutes. A small or flat move can lead a quiet pool.';
    $('missing').textContent=study?data.errors.length+' failed requests or skipped pools. Captured '+utcMinute(data.at/1000):data.missing.length+' unavailable pools. '+data.missing.map(m=>m.name+' · '+m.reason).join(' ');
    if(!study){
      const top=data.rows[0];
      $('lead').textContent=top?top.name+' had the largest one-minute rise ('+pct(top.gain)+'). '+(!top.complete?'Trade coverage is partial. Open the pair to inspect observed sales.':top.sold==null?'No reported swaps.':(top.complete?'':'At least ')+money(top.sold)+' sold within 5% of its high.'):'No active markets returned. Check coverage below.';
    }
    draw();
  }catch(e){$('stamp').textContent=(old?'STALE / showing earlier data · ':'Unavailable · ')+e.message;}
  finally{busy=false;$('reload').disabled=false;}
}
$('reset-filters').onclick=()=>{
  $('filter').value='';$('exchange').value='';$('threshold').value='0';$('rank').value='gain';page=0;draw();$('filter').focus();
};
for(const id of filters)$(id).oninput=()=>{page=0;draw();};
$('back').onclick=()=>{page--;draw();};$('next').onclick=()=>{page++;draw();};
$('reload').onclick=load;
$('copy-view').onclick=async()=>{
  const feedback=$('radar-feedback');
  try{await navigator.clipboard.writeText(location.href);feedback.textContent='View link copied.';}
  catch{feedback.textContent=location.href;}
  feedback.hidden=false;
};
$('csv').onclick=()=>{
  const keys=['name','pool','dex','minute','gain','sold','total','share','tx','seconds','concentration','flagged','clean','cleanShare','complete','legs'];
  const cell=x=>'"'+(typeof x==='string'&&/^[\s=+@-]/.test(x)?"'":'')+String(x??'').replaceAll('"','""')+'"';
  const sensitiveToGaps=new Set(['sold','total','share','tx','seconds','concentration','flagged','clean','cleanShare']);
  const lines=[[...keys,"peak_score_5pct",...horizons.map(m=>'after_'+m+'m_pct'),'source'].join(','),...rows.map(r=>[...keys.map(k=>!r.complete&&sensitiveToGaps.has(k)?null:r[k]),peakScore(r)?.value??null,...r.after,'https://www.geckoterminal.com/solana/pools/'+r.pool].map(cell).join(','))];
  const a=make('a','');a.href=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv'}));a.download='peak-receipt-'+data.end+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
};
$('csv').disabled=true;$('back').disabled=true;$('next').disabled=true;
load();
if(!study)setInterval(()=>{if(!document.hidden)load();},300000);
