import {identify,avatar} from './identity.js';
import { registry, availableWallets } from './wallets.js';
import { price } from './charts.js';

export function setupWatchlist(current, openPool) {
  const el = id => document.getElementById(id);
  const panel = el('profile'), status = el('profile-status');
  const chooser = el('wallet-choice');
  let wallets = [], unsubscribe;
  function detect() {
    const previous = chooser.value;
    wallets = availableWallets();
    chooser.replaceChildren(...wallets.map(w=>new Option(w.name,w.name)));
    if (wallets.some(w=>w.name===previous)) chooser.value=previous;
    if (!wallets.length) chooser.add(new Option('No wallet detected',''));
    chooser.disabled = !wallets.length;
    el('login').textContent = wallets.length ? 'Connect '+chooser.value : 'Check for wallets';
  }
  registry.on('register',detect); registry.on('unregister',detect);
  chooser.onchange = () => { el('login').textContent = 'Connect '+chooser.value; };
  let state = {wallet:null,favorites:[]};
  const deviceKey='peak-receipt.device-watchlist.v1';
  function deviceMarkets() {
    try {
      const rows=JSON.parse(localStorage.getItem(deviceKey) || '[]');
      return Array.isArray(rows) ? rows.filter(x=>x && typeof x.label==='string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x.pool)) : [];
    } catch { return []; }
  }
  let ready=false;
  let tick, version = 0, pending = false;
  async function request(path, data) {
    const response = await fetch(path, data === undefined ? {} : {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Request failed.');
    return result;
  }
  function updateButton() {
    const watched = state.favorites.some(x => x.pool === current()?.pool);
    el('watch').textContent = watched ? 'Unwatch market' : 'Watch market';
    el('watch').setAttribute('aria-pressed',String(watched));
  }
  let prices = new Map();
  const anchors=new Map();
  const level=el('alert-level');
  const box=el('alerts');
  function clearAlerts(){anchors.clear();box.replaceChildren();box.hidden=true;}
  function checkMoves(rows){
    if(!Number(level.value))return;
    const moves=[];
    for(const quote of rows){
      if(!(quote.price>0))continue;
      const before=anchors.get(quote.pool);
      if(!before){anchors.set(quote.pool,quote.price);continue;}
      const delta=100*(quote.price/before-1);
      if(Math.abs(delta)<Number(level.value))continue;
      const item=state.favorites.find(x=>x.pool===quote.pool);
      if(item)moves.push(item.label+' '+(delta>0?'+':'')+delta.toFixed(2)+'%');
      anchors.set(quote.pool,quote.price);
    }
    if(!moves.length)return;
    box.textContent='Watchlist · '+new Date().toISOString().slice(11,19)+' UTC · '+moves.join(' / ');
    box.hidden=false;
    const dismiss=document.createElement('button');dismiss.textContent='Dismiss';
    dismiss.onclick=()=>{box.hidden=true;};box.append(dismiss);
  }
  level.onchange=()=>{clearAlerts();checkMoves([...prices.values()]);};
  setInterval(async()=>{
    if(!Number(level.value)||document.hidden||pending||panel.open)return;
    const revision=version;
    try{
      for(let i=0;i<state.favorites.length;i+=20){
        const pools=state.favorites.slice(i,i+20).map(x=>x.pool);
        const data=await request('/api/quotes?pools='+pools.join(','));
        if(revision!==version)return;
        checkMoves(data.rows);
      }
    }catch(error){box.hidden=false;box.textContent='Alerts paused until next check. '+error.message;}
  },60000);
  el('watch-filter').oninput = () => render();
  let lastWallet=null;
  function render() {
    if(lastWallet!==(state.wallet || null)){
      clearAlerts();
      lastWallet=state.wallet || null;
      window.dispatchEvent(new CustomEvent('profile-address',{detail:lastWallet}));
    }
    updateButton();
    el('wallet-field').hidden = Boolean(state.wallet);
    el('login').hidden = Boolean(state.wallet);
    const signed=Boolean(state.wallet);
    el('copy-wallet').hidden=el('logout').hidden=!signed;
    const savedPools=new Set(state.favorites.map(item=>item.pool));
    el('import-device').hidden=!signed || !deviceMarkets().some(item=>!savedPools.has(item.pool));
    const address=signed ? state.wallet.slice(0,6)+'…'+state.wallet.slice(-5) : '';
    avatar(document.querySelector('.account-mark'),state.wallet);
    el('account-name').textContent=signed ? address : 'Device profile';
    el('profile-open').lastChild.textContent=signed ? address : 'My profile';
    el('identity').textContent=signed ? 'Wallet watchlist · server storage may reset on free hosting. Keep a device copy.' :
      'Your watchlist is saved in this browser. Sign in for a separate watchlist across devices.';
    el('watch-count').textContent=String(state.favorites.length);
    const list = el('watch-list');
    list.replaceChildren();
    if (!state.favorites.length) list.textContent = 'Choose a pool in Markets, then select Watch market on its receipt. Your saved pools and their 24h changes appear here.';
    el('filter-label').hidden = !state.favorites.length;
    const term = el('watch-filter').value.trim().toLowerCase();
    const matches = state.favorites.filter(item => (item.label+' '+item.pool).toLowerCase().includes(term));
    if (state.favorites.length && !matches.length) list.textContent = 'No watched markets match your search.';
    for (const item of matches) {
      const row = document.createElement('div'), open = document.createElement('button'), remove = document.createElement('button');
      row.className = 'watch-row';
      open.textContent = item.label;
      const quote = prices.get(item.pool);
      const detail = document.createElement('small');
      detail.textContent = quote?.price != null ? price(quote.price) + ' · 24h ' + (quote.change == null ? '—' : (quote.change>0?'+':'')+quote.change+'%') : 'Quote unavailable';
      identify(open,{...item,...quote});
      open.append(detail);
      open.onclick = () => { panel.close(); openPool(item.pool); };
      remove.textContent = 'Remove'; remove.setAttribute('aria-label','Remove '+item.label);
      remove.onclick = () => run(() => save(item,false));
      row.append(open,remove); list.append(row);
    }
  }
  async function refresh() {
    const revision = ++version;
    const profile = await request('/api/profile');
    if (revision !== version) return;
    if (profile.wallet !== state.wallet) { prices.clear(); el('watch-filter').value = ''; }
    if (!profile.wallet) profile.favorites=deviceMarkets();
    ready=true; state = profile; render();
    if (!panel.open || !state.favorites.length) return;
    status.textContent = 'Fetching prices…';
    const rows = [];
    let at = 0, failed = false;
    for (let i=0;i<profile.favorites.length;i+=20) {
      if (revision !== version || !panel.open) return;
      const pools = profile.favorites.slice(i,i+20).map(x=>x.pool);
      try {
        const quotes = await request('/api/quotes?pools='+pools.join(','));
        rows.push(...quotes.rows); at = Math.max(at,quotes.at);
      } catch { failed = true; }
    }
    if (revision !== version || !panel.open) return;
    checkMoves(rows);
    prices = new Map(rows.map(q => [q.pool,q]));
    render();
    status.textContent = (at ? 'Prices checked '+new Date(at).toISOString().slice(11,19)+' UTC. ' : '') +
      (failed ? 'Some quotes are unavailable. Your markets are saved.' : '');
  }
  async function save(item,saved) {
    ++version;
    if (state.wallet) state = await request('/api/profile/favorite',{...item,saved});
    else {
      const remaining=deviceMarkets().filter(x=>x.pool!==item.pool);
      if (saved) remaining.unshift(item);
      localStorage.setItem(deviceKey,JSON.stringify(remaining));
      state={wallet:null,favorites:remaining};
    }
    render();
    if (panel.open) await refresh();
  }
  async function run(action) {
    if (pending) return;
    pending = true;
    el('login').disabled = el('watch').disabled = el('logout').disabled = true;
    status.textContent = '';
    try { await action(); }
    catch (error) {
      if (!panel.open) panel.showModal();
      status.textContent = error.message || 'Wallet request was cancelled.';
    } finally { pending = false; el('login').disabled = el('watch').disabled = el('logout').disabled = false; }
  }
  function show() {
    detect();
    panel.showModal(); render();panel.scrollTop=0;
    for(const tab of panel.querySelectorAll('[data-jump]'))tab.removeAttribute('data-current');
    run(refresh);
    clearInterval(tick);
    tick = setInterval(() => { if (!document.hidden && state.favorites.length) run(refresh); },60_000);
  }
  el('profile-open').onclick = () => show();
  panel.addEventListener('close', () => { clearInterval(tick); ++version; });
  el('watch').onclick = () => {
    const item = current();
    if (!item) return;
    run(async () => {
      if (!ready) await refresh();
      const saved=!state.favorites.some(x=>x.pool===item.pool);
      await save(item,saved);
      const note=el('action-status'); note.hidden=false;
      note.textContent=saved ? 'Saved to your '+(state.wallet?'wallet':'device')+' watchlist.' : 'Removed from your watchlist.';
    });
  };
  el('login').onclick = () => run(async () => {
    detect();
    const wallet = wallets.find(w => w.name === chooser.value);
    if (!wallet) throw new Error('Enable a Solana wallet extension in this browser, or open the site in your wallet’s app browser, then check again.');
    let phase = 'connect';
    try {
      status.textContent = 'Approve the connection in '+wallet.name+'…';
      const account = await wallet.connect();
      phase = 'request sign-in';
      const challenge = await request('/api/profile/challenge',{wallet:account.address});
      phase = 'sign';
      status.textContent = 'Confirm the sign-in message in '+wallet.name+'…';
      const signature = await account.sign(new TextEncoder().encode(challenge.message));
      if (signature?.length !== 64) throw new Error('The wallet returned an invalid signature.');
      phase = 'verify';
      await request('/api/profile/verify',{signature:Array.from(signature,n=>n.toString(16).padStart(2,'0')).join('')});
      unsubscribe?.();
      unsubscribe = wallet.listen(addresses => {
        if (state.wallet && !addresses.includes(state.wallet)) signOut().catch(err=>{status.textContent=err.message;});
      });
    } catch (error) {
      if (error?.code === 4001 || /reject|cancel|denied/i.test(error?.message || '')) throw new Error('Request cancelled in '+wallet.name+'. You can try again.');
      throw new Error(wallet.name+' could not '+phase+'. '+(/unexpected error/i.test(error?.message || '') ?
        'Unlock the wallet, select a Solana account, and retry in its browser or extension.' : error?.message || 'Please try again.'));
    }
    await refresh();
  });
  async function signOut() {
    unsubscribe?.(); unsubscribe = undefined;
    ++version;
    await request('/api/profile/logout',{});
    prices.clear(); el('watch-filter').value = '';
    state = {wallet:null,favorites:deviceMarkets()}; render(); status.textContent = 'Signed out.';
  }
  el('import-device').onclick=()=>run(async()=>{
    const wallet=state.wallet;
    if (!wallet) return;
    const existing=new Set(state.favorites.map(item=>item.pool));
    for (const item of deviceMarkets().filter(row=>!existing.has(row.pool))) {
      if (state.wallet!==wallet) return;
      state=await request('/api/profile/favorite',{...item,saved:true});
      render();
    }
    await refresh();
  });
  el('browse-markets').onclick=()=>{
    panel.close();
    el('choose-market').click();
  };
  el('copy-wallet').onclick=async()=>{
    try { await navigator.clipboard.writeText(state.wallet); status.textContent='Wallet address copied.'; }
    catch { status.textContent=state.wallet; }
  };
  window.addEventListener('storage',event=>{
    if(event.key===deviceKey && !state.wallet) {
      state.favorites=deviceMarkets(); render();
      if(panel.open) run(refresh);
    }
  });
  el('logout').onclick = () => run(signOut);
  refresh().catch(error => {status.textContent = error.message;});
  return updateButton;
}
