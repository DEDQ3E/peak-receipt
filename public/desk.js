import {peakScore} from './metrics.js';
import {money,price,utcMinute} from './charts.js';
import {aftermath,evidence,horizons,rise} from './evidence.js';
const $=id=>document.getElementById(id);
const make=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
const pct=x=>(x>0?'+':'')+x.toFixed(1)+'%';
const today=()=>Math.floor(Date.now()/60000)*60;
async function read(path,params){
  const res=await fetch(path+'?'+new URLSearchParams(params));
  const result=await res.json();
  if(!res.ok)throw Error(result.error||'Source unavailable.');
  return result;
}
let active,days=[],link;
function closes(snapshot,bars,note,failed=false){
  if(active?.bar!==snapshot.bar)return;
  const changes=aftermath(snapshot.bar,bars);
  $('outcomes').replaceChildren(...changes.map((change,i)=>{
    const col=make('div','+'+horizons[i]+' min');
    const pending=snapshot.bar[0]+(horizons[i]+1)*60>today();
    const value=make('strong',change==null?(pending?'Pending':failed?'Unavailable':'No candle'):pct(change));
    if(change!=null)value.className=change>=0?'up':'down';
    col.append(value);return col;
  }));
  $('outcome-note').textContent=note+' · Relative to the selected high. Missing minutes are never interpolated.';
}
async function loadCloses(snapshot){
  const {series,bar}=snapshot;
  const end=Math.min(today(),bar[0]+3660);
  closes(snapshot,series.candles,'From chart window');
  if(end<=series.end)return;
  $('outcome-note').textContent='Checking later candles…';
  try{
    const next=await read('/api/series',{pool:series.pool,end,minutes:60});
    closes(snapshot,[...series.candles,...next.candles],'Through '+utcMinute(end));
  }catch(error){closes(snapshot,series.candles,'Window only. Follow-up unavailable: '+error.message,true);}
}
export function updateEvidence(series,bar,coverage,band){
  const newBar=active?.bar!==bar;
  if(active?.series!==series){$('life').open=false;days=[];$('life-chart').hidden=true;}
  if(active?.band!==band && $('venues').open)$('venues').open=false;
  if(newBar){$('venues').open=false;$('venue-rows').replaceChildren();}
  const stats=coverage?evidence(bar,coverage,band):null;
  const score=peakScore(stats);
  $('score-value').textContent=score?score.value+' / 100':'N/A';
  $('score-track').firstElementChild.style.width=(score?.value||0)+'%';
  $('score-note').textContent=score?'Within '+band+'% of the high · '+score.volume.toFixed(1)+' volume + '+score.breadth.toFixed(1)+' breadth + '+score.spread.toFixed(1)+' distribution.':'Requires complete trade coverage and positive sell volume.';
  active={series,bar,stats,band,flow:Array(60).fill(0)};
  if(newBar)void loadCloses(active);
  $('studio').disabled=!stats?.legs || (!stats.complete && !stats.sold);
  $('fingerprint').replaceChildren();
  $('sensitivity').textContent='';
  if(!stats?.legs){
    $('audit-finding').textContent=coverage?'No swaps returned.':'Waiting for trade evidence.';
    return;
  }
  $('audit-finding').textContent=stats.sold>0?
    (stats.complete?'':'Partial history · ')+money(stats.sold)+' sold within '+band+'% of the high across '+stats.tx+' distinct transaction'+(stats.tx===1?'':'s')+' in '+stats.seconds+' active second'+(stats.seconds===1?'':'s')+'. The largest transaction accounted for '+(stats.concentration*100).toFixed(1)+'% of this observed amount.':
    !stats.complete?'Incomplete history. No qualifying sales in the returned portion.':'No observed sales within '+band+'% of the high.';
  for(const t of coverage.trades)if(t.side==='sell'&&t.price>=bar[2]*(1-band/100)){
    const index=Math.floor(t.time-bar[0]);
    if(index>=0&&index<60)active.flow[index]+=t.usd;
  }
  const max=Math.max(...active.flow)||1;
  active.flow.forEach((v,i)=>{
    const cell=make('i','');cell.title=i+'s · '+money(v);
    if(v){cell.className='filled';cell.style.height=Math.max(6,100*v/max)+'%';}
    $('fingerprint').append(cell);
  });
  $('sensitivity').textContent=stats.flagged?
    'Excluding '+stats.flagged+' flagged swap legs at the same candle high: '+(stats.clean==null?'no unflagged data':money(stats.clean)+' near the high'+(stats.cleanShare==null?'':' ('+(100*stats.cleanShare).toFixed(1)+'% of unflagged sells)'))+'.':
    'No reported swaps flagged by CoinGecko. Active seconds can be separated by gaps.';
}
async function venues(){
  const {series,bar}=active,box=$('venue-rows');
  const message=text=>{if(active.bar===bar)$('venue-info').textContent=text;};
  message('Checking venues for the same base mint…');box.replaceChildren();
  try{
    const list=await read('/api/venues',{address:series.base});
    const pools=list.rows.filter(m=>m.pool!==series.pool).slice(0,3);
    const results=await Promise.all(pools.map(async m=>{
      try{
        const q={pool:m.pool,minute:bar[0],end:bar[0]+60,minutes:60};
        const trades=await read('/api/trades',q);
        return {...m,trades,href:'/?'+new URLSearchParams({...q,band:active.band})};
      }catch(e){return {...m,error:e.message};}
    }));
    if(active.bar!==bar)return;
    message(results.length?'Other top pools · '+utcMinute(bar[0])+' · Sales at or above the same dollar floor of '+price(bar[2]*(1-active.band/100))+'. Reserves as of '+utcMinute(list.at/1000)+'.':'No other top pool with the same base mint was returned.');
    for(const result of results){
      const el=make('div',''),name=make(result.href?'a':'strong',result.name+' · '+result.dex);
      if(result.href)name.href=result.href;
      const stats=result.trades?evidence(bar,result.trades,active.band):null;
      el.append(name,make('span',result.reserve==null?'Unknown reserves':money(result.reserve)+' reserves'),make('strong',result.error||(!stats.complete&&!stats.sold?'Partial':stats.sold==null?'No data':(stats.complete?'':'≥ ')+money(stats.sold)+' sold')));
      box.append(el);
    }
  }catch(e){message(e.message);}
}
async function life(){
  const {series}=active;
  const note=$('life-info'),chart=$('life-chart');
  note.textContent='Reading daily closes…';$('session').disabled=true;$('day').replaceChildren();
  try{
    const data=await read('/api/lifetime',{address:series.pool});
    if(active.series!==series)return;
    days=data.bars;
    if(!days.length){note.textContent='No completed daily candles yet. Try the first 12 hours.';return;}
    chart.hidden=false;
    const w=chart.width=1200,h=chart.height=280,c=chart.getContext('2d');
    const values=days.map(b=>Math.log(b[4])),lo=Math.min(...values),hi=Math.max(...values);
    const x=i=>24+(days[i][0]-days[0][0])/Math.max(1,days.at(-1)[0]-days[0][0])*(w-48);
    const y=i=>h-34-(values[i]-lo)/(hi-lo||1)*(h-68);
    c.fillStyle='#101920';c.fillRect(0,0,w,h);
    c.strokeStyle='#55dbc1';c.fillStyle='#a1f5df';c.lineWidth=3;
    days.forEach((b,i)=>{
      if(i&&b[0]-days[i-1][0]===86400){c.beginPath();c.moveTo(x(i-1),y(i-1));c.lineTo(x(i),y(i));c.stroke();}
      c.fillRect(x(i)-3,y(i)-3,6,6);
      $('day').add(new Option(utcMinute(b[0]).slice(0,10)+' · '+price(b[4]),b[0]));
    });
    $('day').selectedIndex=days.length-1;
    $('session').disabled=false;
    note.textContent=days.length+' daily closes · log scale · '+utcMinute(days[0][0]).slice(0,10)+' to '+utcMinute(days.at(-1)[0]).slice(0,10)+' · up to 1,000 available trading days. Select a point to choose a day.';
    chart.onclick=e=>{
      const pos=e.offsetX/chart.clientWidth*w;
      $('day').selectedIndex=days.reduce((a,b,i)=>Math.abs(x(i)-pos)<Math.abs(x(a)-pos)?i:a,0);
    };
  }catch(e){if(active.series===series)note.textContent=e.message;}
}
function preview(){
  const {series,bar,stats,band,flow}=active;
  const canvas=$('preview'),square=$('card-format').value==='square';
  canvas.width=square?1080:1200;canvas.height=square?1080:630;
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  c.fillStyle='#0c151c';c.fillRect(0,0,w,h);
  function line(text,y,size,color='#eff6fa'){
    c.fillStyle=color;c.font='600 '+size+'px Plex,Arial';c.fillText(text,54,y,w-108);

  }
  line('PEAK RECEIPT     /     SOLANA                                      '+utcMinute(bar[0]),65,24,'#7be8ce');
  const image=$('pair').querySelector('img');
  const local=image?.naturalWidth&&new URL(image.src).origin===location.origin;
  const baseline=square?194:144;
  if(local){
    c.save();c.beginPath();c.arc(83,baseline-17,29,0,Math.PI*2);c.clip();c.drawImage(image,54,baseline-46,58,58);c.restore();
  }
  c.fillStyle='#eff6fa';c.font='600 49px Plex,Arial';
  c.fillText(series.symbol+' / '+series.quote+'   ·   '+pct(rise(bar))+' spike',local?130:54,baseline,w-(local?184:108));
  line((stats.complete?'':'≥ ')+money(stats.sold)+' sold near the high',square?301:230,72,'#7be8ce');
  line('Within '+band+'% of the high   /   '+stats.tx+' observed transactions   /   '+stats.seconds+' active seconds',square?381:288,27);
  const max=Math.max(...flow)||1;
  flow.forEach((v,i)=>{
    c.fillStyle=v?'#7be8ce':'#34505a';c.fillRect(54+i*(w-108)/60,h-164,(w-108)/60-4,-Math.max(v?9:3,v/max*(square?400:135)));
  });
  line('00s                                     Sell volume per second                                      60s',h-118,21,'#b4c6ce');
  line('Source: GeckoTerminal via CoinGecko API    /    Pool '+series.pool.slice(0,8)+'…'+series.pool.slice(-6),h-48,23);
}
export function setupDesk(open,source){
  link=source;
  $('life').ontoggle=()=>{if($('life').open)life();};
  $('session').onclick=()=>open(active.series.pool,Number($('day').value)+Number($('half').value)*3600);
  $('launch').onclick=()=>open(active.series.pool,Math.min(today(),Math.floor(Date.parse(active.series.created)/60000)*60+43200));
  $('venues').ontoggle=()=>{if($('venues').open)venues();};
  $('studio').onclick=()=>{preview();$('caption-state').textContent='';$('share-studio').showModal();};
  $('card-format').onchange=preview;
  $('card-copy').onclick=async()=>{
    const text=active.series.symbol+' · '+utcMinute(active.bar[0])+' · '+$('audit-finding').textContent+' Source: GeckoTerminal via CoinGecko API '+link();
    try{await navigator.clipboard.writeText(text);$('caption-state').textContent='Caption and source copied.';}
    catch{$('caption-state').textContent=text;}
  };
  $('card-png').onclick=()=>{
    const a=make('a','');a.href=$('preview').toDataURL();a.download='peak-'+active.bar[0]+'.png';a.click();
  };
}
