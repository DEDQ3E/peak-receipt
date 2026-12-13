import {identify,remember} from './identity.js';
const get=id=>document.getElementById(id);
const key='peak-receipt.research';
let device;
try { device=JSON.parse(localStorage.getItem(key)||'{}'); }
catch { device={}; }
const reports=()=>device.reports || [];
const previous=device.visit;
function persist() {
  try { localStorage.setItem(key,JSON.stringify(device)); }
  catch { get('profile-status').textContent='Browser storage unavailable. Changes last only for this visit.'; }
}
const format=(value,currency='USD')=>value==null || value==='' || !Number.isFinite(Number(value)) ? 'Unavailable' :
  new Intl.NumberFormat('en-US',{style:'currency',currency,maximumFractionDigits:2}).format(value);
async function read(path) {
  const response=await fetch(path);
  const data=await response.json();
  if(!response.ok) throw Error(data.error);
  return data;
}
let contextId;
export async function showContext(pool) {
  const box=get('pool-context');
  contextId=pool;
  box.textContent='Fetching current pool context…';
  try {
    const data=await read('/api/context?address='+encodeURIComponent(pool));
    remember({...data,pool});
    if(document.getElementById('source-pool').href.endsWith('/'+pool))identify(document.getElementById('pair'),{...data,pool});
    if(pool!==contextId) return;
    box.replaceChildren();
    for(const [label,value] of [['Liquidity',format(data.reserve)],['24h volume',format(data.volume)],['Token holders',data.holders?.toLocaleString('en-US') ?? 'Unavailable'],['Current snapshot',new Date(data.at).toISOString().slice(0,16).replace('T',' ')+' UTC']]){
      const group=document.createElement('div'),strong=document.createElement('strong');
      strong.textContent=value;group.append(label,strong);box.append(group);
    }
    const note=document.createElement('small');
    note.textContent=(data.reserve!=null && Number(data.reserve)===0?'Zero reported liquidity. ':'')+'Current pool figures can differ from the selected minute. '+(data.holderTime?'Holders updated '+String(data.holderTime).slice(0,16).replace('T',' ')+' UTC':'');
    box.append(note);
    return data.created;
  } catch(error) { if(contextId===pool) box.textContent='Current liquidity, volume and holders unavailable. '+error.message; }
}
export function recordVisit(rows,at) {
  const matches=rows.filter(r=>previous?.prices?.[r.pool]>0 && r.price>0);
  get('changes').textContent=previous ? 'Since '+new Date(previous.at).toISOString().slice(0,16).replace('T',' ')+' UTC · '+(matches.length?matches.map(r=>r.name+' '+((r.price/previous.prices[r.pool]-1)*100).toFixed(2)+'%').join(' · '):'No overlapping quotes.') : 'Your next visit will compare matching trending pools.';
  device.visit={at,prices:Object.fromEntries(rows.map(r=>[r.pool,r.price]))};persist();
}
export function setupTools(current) {
  const drawer=get('profile');
  const shortcuts=[...drawer.querySelectorAll('[data-jump]')];
  const markSection=active=>{
    for(const tab of shortcuts){
      tab.toggleAttribute('data-current',tab===active);
      if(tab===active)tab.setAttribute('aria-current','location');
      else tab.removeAttribute('aria-current');
    }
  };
  for (const button of shortcuts) {
    button.setAttribute('aria-controls',button.dataset.jump);
    button.onclick=()=>{
      const heading=get(button.dataset.jump);
      heading.scrollIntoView({block:'start',behavior:'instant'});
      heading.focus({preventScroll:true});
      markSection(button);
    };
  }
  drawer.addEventListener('scroll',()=>{
    if(!drawer.open)return;
    const edge=drawer.querySelector('.profile-index').getBoundingClientRect().bottom+18;
    const bottom=drawer.scrollHeight-drawer.clientHeight-drawer.scrollTop<2;
    const active=shortcuts.findLast(tab=>get(tab.dataset.jump).getBoundingClientRect().top<=edge);
    const target=shortcuts.find(tab=>get(tab.dataset.jump)===document.activeElement);
    // Short sections may share a final scroll position on large displays.
    if(bottom && target && get(target.dataset.jump).getBoundingClientRect().top>=edge-6)markSection(target);
    else markSection(bottom?shortcuts.at(-1):active);
  },{passive:true});
  drawer.addEventListener('close',()=>markSection(null));
  const offline=()=>{get('offline').hidden=navigator.onLine;};
  window.addEventListener('offline',offline);window.addEventListener('online',offline);offline();
  function library(){
    const list=get('library');list.replaceChildren();
    if(!reports().length) list.textContent='Use Save report on a minute to keep it here.';
    for(const report of reports()){
      const a=document.createElement('a');
      if(typeof report.href!=='string' || !report.href.startsWith('/?')) continue;
      a.href=report.href;
      const date=new Date(report.minute*1000);
      const title=document.createElement('strong'),when=document.createElement('time'),note=document.createElement('span');
      title.textContent=report.title;
      when.dateTime=date.toISOString();
      when.textContent=device.timezone==='Local'?date.toLocaleString('en-US'):date.toISOString().slice(0,16).replace('T',' ')+' UTC';
      note.textContent=report.summary;
      a.append(title,when,note);
      list.append(a);
    }
  }
  get('save-report').onclick=()=>{
    const report=current();
    if(!report) return;
    device.reports=[report,...reports().filter(r=>r.href!==report.href)];
    persist();library();get('profile-open').click();
    document.querySelector('[data-jump="lib-title"]').click();
  };
  let generation=0;
  window.addEventListener('profile-address',event=>{
    generation++;
    busy=false;address='';
    get('assets').replaceChildren();get('more-assets').hidden=true;
    get('address').value=event.detail || '';
    get('balance-state').textContent=event.detail?'Inspect assets to check your signed-in address.':'';
  });
  let address='',page=1,busy=false;
  async function balances(reset) {
    if(busy) return;
    const version=++generation;
    busy=true;
    const state=get('balance-state'),assets=get('assets'),more=get('more-assets');
    if(reset){ address=get('address').value.trim();page=1;assets.replaceChildren(); }
    more.hidden=true;state.textContent='Loading reported assets…';
    try{
      const data=await read('/api/balances?address='+encodeURIComponent(address)+'&page='+page);
      const currency=get('currency').value;
      const rate=currency==='EUR'?(await read('/api/fx')).eur:1;
      if(version!==generation) return;
      for(const row of data.rows){
        const line=document.createElement('p');
        const risk=row.reserve==null || row.value==null ? 'Liquidity comparison unavailable' :
          Number(row.reserve)===0 ? 'Zero reported reserve' : Number(row.value)>Number(row.reserve)*.1 ? 'Position exceeds 10% of reported reserves' : 'Position within 10% of reported reserves';
        line.textContent=(row.symbol || row.address)+' · '+format(row.value==null?null:row.value*rate,currency)+' · '+risk;
        assets.append(line);
      }
      state.textContent=data.rows.length ? assets.children.length+' of '+data.count+' · '+(data.at || 'Update time unavailable') : 'No assets returned.';
      more.hidden=assets.children.length>=data.count || !data.rows.length;
      page++;
    }catch(error){if(version!==generation)return;state.textContent=error.message;more.hidden=page===1;}
    finally{if(version===generation)busy=false;}
  }
  get('more-assets').onclick=()=>balances(false);
  get('lookup').onsubmit=e=>{e.preventDefault();balances(true);};
  get('example-wallet').onclick=()=>{get('address').value='JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';balances(true);};
  for(const name of ['currency','timezone','theme']){
    const control=get(name);
    if(device[name]) control.value=device[name];
    control.onchange=()=>{
      device[name]=control.value;persist();library();
      document.documentElement.classList.toggle('light',device.theme==='Light');
      if(name==='currency' && address){busy=false;balances(true);}
    };
  }
  document.documentElement.classList.toggle('light',device.theme==='Light');library();
  get('my-export').onclick=()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify({device,watchlist:JSON.parse(localStorage.getItem('peak-receipt.device-watchlist.v1')||'[]')},null,2)],{type:'application/json'}));
    link.download='peak-receipt-device.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  };
  const clear=get('clear-data');
  get('erase').onclick=()=>{clear.returnValue='';clear.showModal();};
  clear.onclose=()=>{
    if(clear.returnValue!=='erase')return;
    localStorage.removeItem(key);localStorage.removeItem('peak-receipt.device-watchlist.v1');location.reload();
  };
}
