import {identify,trace} from './identity.js';
import {money,utcMinute} from './charts.js';
import {summarizeMarkets} from './metrics.js';
const $=id=>document.getElementById(id);
const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
const pct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(1)+'%':'N/A';
export function intelligence(rows){
  const report=summarizeMarkets(rows);
  $('intelligence').hidden=!rows.length;
  $('intel-summary').textContent=(report.priced?report.held+' of '+report.priced+' closed at or above 95% of the high after 15 min. Lowest relative close was '+report.worst.name+' ('+pct(report.worst.after[2])+'). ':'No +15 min closes yet. ')+(report.valid?report.zero+' of '+report.valid+' peaks with complete sales data had no sales in the top 5%.':'No peaks with full coverage and positive sales.');
  $('venue-stats').replaceChildren(...report.venues.map(v=>{
    const row=make('p');row.append(make('strong',v.dex),make('span',v.n+' observations · '+v.pools+' pools'),make('b',pct(v.median)));return row;
  }));
  $('intelligence').querySelector('details').hidden=!report.priced;
}
const holder=$('brief-holder');
if(holder&&document.documentElement.dataset.edition!=='archive'){
  const group=make('details'),head=make('summary','Daily brief'),date=make('span','Last full UTC day'),body=make('div');
  group.id='daily-brief';head.append(date);group.append(head,body);holder.append(group);
  let busy=false,day;
  async function load(){
    if(busy)return;
    busy=true;
    body.replaceChildren(make('p','Collecting five-minute candles…'));
    try{
      const response=await fetch('/api/daily');
      const data=await response.json();
      if(!response.ok||!data.rows?.length)throw Error(data.error||'No report available.');
      const {rows,missing,start,end}=data;
      day=end;
      const top=rows[0],priced=rows.filter(r=>Number.isFinite(r.after));
      date.textContent=utcMinute(start).slice(0,10)+' UTC';
      const text='Solana · '+date.textContent+' · '+top.name+' had the largest observed five-minute spike ('+pct(top.gain)+') across '+rows.length+' currently trending pools. '+(priced.length?priced.filter(r=>r.after>=-5).length+' of '+priced.length+' closed within 5% of the peak or higher 15 minutes later.':'Follow-up closes unavailable.')+' '+missing.length+' pools omitted. Source: GeckoTerminal via CoinGecko API.';
      const copy=make('button','Copy brief'),save=make('button','Download report'),state=make('span');
      state.setAttribute('role','status');
      const lines=rows.map(r=>r.name+' · '+r.dex+' · '+utcMinute(r.minute)+' · peak '+pct(r.gain)+' · +15m '+pct(r.after)+' · '+r.bars+'/288 bars · https://www.geckoterminal.com/solana/pools/'+r.pool);
      copy.onclick=async()=>{try{await navigator.clipboard.writeText(text+' '+location.origin+'/scanner?brief=1');state.textContent='Copied';}catch{state.textContent='Copy unavailable. Download the report instead.';}};
      save.onclick=()=>{const anchor=make('a');anchor.download='solana-'+date.textContent.slice(0,10)+'.txt';anchor.href=URL.createObjectURL(new Blob([[text,...lines].join('\n')],{type:'text/plain;charset=utf-8'}));anchor.click();setTimeout(()=>URL.revokeObjectURL(anchor.href),5000);};
      const controls=make('div');controls.className='data-tools';controls.append(copy,save,state);
      body.replaceChildren(make('p',text),controls,make('p','Open a pool to inspect its five-minute interval. Lines show observed closes. Missing bars are omitted. Changes are measured from each five-minute high.'));
      for(const r of rows){
        const row=make('a'),name=make('strong',r.name);
        identify(name,r);
        row.href='/?'+new URLSearchParams({pool:r.pool,end:r.minute+1800,minutes:60,minute:r.minute,chart:'5m',band:5});
        row.className='brief-row';
        const chart=trace(r.trend,'Five-minute closes, '+r.bars+' bars');
        row.append(name,chart||make('span','—'),make('span',r.bars+'/288 bars'),make('span','Spike '+pct(r.gain)),make('span','+15m '+pct(r.after)),make('span',money(r.volume)+' vol.'));
        body.append(row);
      }
      const source=make('a','Source: GeckoTerminal ↗');source.href='https://www.geckoterminal.com/solana/pools';body.append(source);
    }catch(error){
      const retry=make('button','Try again');retry.onclick=load;body.replaceChildren(make('p',error.message),retry);
    }finally{busy=false;}
  }
  group.ontoggle=()=>{if(group.open&&day!==Math.floor(Date.now()/86400000)*86400)void load();};
  if(new URLSearchParams(location.search).get('brief')==='1')group.open=true;
}
