import {identify,exchange,localLogo} from './identity.js';
import './buttons.js';
import './brief.js';
import {updateEvidence,setupDesk} from './desk.js';
import {setupTools,showContext,recordVisit} from './tools.js';
import { setupWatchlist } from './watchlist.js';
import { choosePeak, DEFAULT_BAND, MINUTE, summarize, marketEvents } from './analysis.js';
import { secondBins, canvasContext, dateTime, utcMinute, drawFlow, drawPrice, drawReceiptCard, drawTape, money, price, shortTime } from './charts.js';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(element => [element.id, element]));
const percent = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const initialHash=location.hash;
const params = new URLSearchParams(location.search);
const available = [];
let series;
let activeCase;
const updateWatchButton = setupWatchlist(() => series && ({pool:series.pool,label:series.symbol+' / '+series.quote}), async pool => {
  resetSearch();
  ui.pool.value=pool; ui.end.value='';
  await openLive(pool);
  (ui.status.hidden ? ui.workspace : ui.status).scrollIntoView({block:'start'});
});

let candle;
let coverage;
let tradeError;
let pendingSearch;
let pendingSeries;
let pendingTrades;
let clickableChart;
let windowMode = false, interval = 60;
const fullView = () => ({x:0,y:0,w:1,h:1});
let view = fullView(), drag;
const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
let visibleRows = 14;
let replayTimer;

function browseMarkets() {
  if (!ui['market-browser'].open) ui['market-browser'].showModal();
  ui['market-browser'].scrollTop=0;
  ui.pool.focus();
  ui.pool.select();
}
ui['choose-market'].onclick = ui['wire-all'].onclick = browseMarkets;
ui['nav-markets'].onclick = event => { event.preventDefault(); browseMarkets(); };
if (location.hash==='#live-markets') browseMarkets();
document.addEventListener('keydown', event => {
  if (event.key==='/' && !document.body.classList.contains('chart-open') && !event.ctrlKey && !event.metaKey && !document.querySelector('dialog[open]') && !event.target.matches('input,select,textarea')) {
    event.preventDefault();
    browseMarkets();
  }
});
let saleRange=null;
const rangeOf = (value,high) => Math.min(9,Math.max(0,Math.floor((1-value/high)*10+1e-10)));
const rangeLabel = i => (i*10)+'–'+(i*10+10)+'% below high';
function renderDistribution(high) {
  const box=ui['sell-bars'], detail=ui['sell-detail'];
  const groups=Array.from({length:10},()=>({usd:0,count:0}));
  for (const trade of coverage?.trades || []) {
    if (trade.side!=='sell') continue;
    const group=groups[rangeOf(trade.price,high)];
    group.usd+=trade.usd; group.count++;
  }
  const max=Math.max(...groups.map(g=>g.usd),.000001);
  const largest=groups.reduce((best,g,i)=>g.usd>groups[best].usd?i:best,0);
  const caption=coverage ? (coverage.complete?'':'Partial data · ')+(groups[largest].count ?
    money(groups[largest].usd)+' sold '+rangeLabel(largest)+', the busiest range.' : 'No recorded sales in this minute.') : tradeError || 'Loading recorded sales…';
  detail.textContent=caption;
  box.replaceChildren(...groups.map((g,i)=>{
    const button=node('button'), bar=node('i');
    button.type='button';button.disabled=!g.count;
    const text=rangeLabel(i)+' · '+money(g.usd)+' · '+g.count+(g.count===1?' sale':' sales');
    button.setAttribute('aria-label',text);button.setAttribute('aria-pressed',String(i===saleRange));
    bar.style.height=(100*g.usd/max)+'%';button.append(bar);
    button.onfocus=button.onpointerenter=()=>{detail.textContent=text;};
    button.onblur=button.onpointerleave=()=>{detail.textContent=caption;};
    button.onclick=()=>{
      saleRange=i;ui['near-only'].checked=false;stopReplay();ui.second.value=60;visibleRows=14;
      renderReceipt();updateLink();ui['clear-sale-range'].focus({preventScroll:true});ui['clear-sale-range'].scrollIntoView({block:'center'});
    };
    return button;
  }));
}
ui['clear-sale-range'].onclick=()=>{saleRange=null;renderReceipt();updateLink();ui['near-only'].focus({preventScroll:true});};
ui['help-open'].addEventListener('click', () => ui.guide.showModal());
ui.play.setAttribute('aria-pressed', 'false');

for (const sizing of document.querySelectorAll('.plot-sizing')) {
  const stage = document.querySelector('[data-plot="' + sizing.dataset.target + '"]');
  const controls = sizing.querySelectorAll('input');
  function applySize() {
    for (const input of controls) {
      const width = input.dataset.dimension === 'width';
      stage.style.setProperty(width ? '--plot-width' : '--plot-height-factor', width ? input.value + '%' : String(input.value / 100));
      input.previousElementSibling.value = input.value + '%';
    }
  }
  sizing.addEventListener('input', applySize);
  sizing.querySelector('button').addEventListener('click', () => {
    for (const input of controls) input.value = 100;
    applySize();
  });
}

function syncDeck(){
  ui['chart-time'].value=ui.second.value;
  ui['chart-deck-note'].hidden=Number(ui.second.value)===60;
  ui['chart-deck-note'].textContent='Replay · '+ui.second.value+'s of 60s · peak analysis uses the full minute';
  ui['replay-time'].textContent=ui.second.value+'s';
  ui['chart-play'].disabled=ui['chart-time'].disabled=!coverage;
  styleRange(ui['chart-time']);
}
ui['chart-play'].onclick=()=>ui.play.click();
ui['chart-time'].oninput=()=>{
  const t=ui['chart-time'].value;
  stopReplay();
  if(windowMode)ui.executions.click();
  ui.second.value=t;
  renderReplay();
};
const card=document.querySelector('.chart-card');
function expandChart(open){
  card.classList.toggle('expanded',open);
  ui['full-view'].setAttribute('aria-pressed',String(open));
  ui['full-view'].textContent=open?'Restore':'Expand';
  for(const other of document.querySelectorAll('body > header,body > footer,main > :not(#workspace),#workspace > :not(.work-grid),.work-grid > :not(.chart-card)')){
    other.inert=open;
  }
  document.body.classList.toggle('chart-open',open);
  if(open)card.scrollTop=0;
  ui['full-view'].focus({preventScroll:true});
  requestAnimationFrame(redraw);
}
ui['full-view'].onclick=()=>expandChart(!card.classList.contains('expanded'));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&card.classList.contains('expanded'))expandChart(false);});
document.querySelector('.trade-link').addEventListener('click',()=>{if(card.classList.contains('expanded'))expandChart(false);});
function stopReplay() {
  ui['chart-play'].textContent='Replay';
  ui['chart-play'].setAttribute('aria-pressed','false');
  clearInterval(replayTimer);
  replayTimer = undefined;
  ui.play.textContent = 'Replay minute';
  ui.play.setAttribute('aria-pressed', 'false');
}

function visibleTrades() {
  const until = candle[0] + Number(ui.second.value);
  return (coverage?.trades ?? []).filter(trade => trade.time < until);
}

function caseReceipt(saved, band) {
  const minute = saved.series.candles.find(row => row[0] === saved.minute);
  const trades = saved.coverage.trades.filter(trade => trade.time >= saved.minute && trade.time < saved.minute + MINUTE);
  return summarize(minute, trades, band, saved.coverage.complete);
}

let pinned;
function currentSample() {
  return {series, minute:candle[0], coverage, href:currentRoute()};
}
ui.pin.onclick=()=>{
  if (!coverage) return;
  pinned=currentSample();
  drawComparison(Number(ui.band.value));
};
ui.unpin.onclick=()=>{ pinned=undefined; drawComparison(Number(ui.band.value)); };
ui['compare-market'].onclick=browseMarkets;

function drawComparison(band) {
  ui.pin.disabled=!coverage;
  ui.unpin.hidden=!pinned;
  const samples=pinned ? [pinned] : [];
  if (coverage) samples.push(currentSample());
  if (!pinned) {
    const other=available.find(s=>s.series.pool!==series.pool);
    if(other) samples.push(other);
  }
  const amounts=samples.map(sample=>caseReceipt(sample,band));
  const largest=Math.max(.01,...amounts.map(item=>item.sold));
  ui.difference.textContent='';
  if (amounts.length===2 && amounts.every(item=>item.complete)) {
    const diff=amounts[0].sold-amounts[1].sold;
    const winner=samples[diff>0?0:1];
    const same=samples[0].series.pool===samples[1].series.pool && samples[0].minute===samples[1].minute;
    if (!same) ui.difference.textContent=diff===0 ? 'Equal observed sales in this band.' :
      winner.series.symbol+' at '+shortTime(winner.minute)+' UTC recorded '+money(Math.abs(diff))+' more sales within '+band+'% of its high.';
  }
  ui['compare-note'].textContent=pinned ?
    'Pinned vs selected minute. Both use the same '+band+'% band. Select a different minute or market to compare.' :
    'Selected minute vs an archived example. Pin a minute to compare any two pools at the same threshold.';
  ui.comparison.replaceChildren(...samples.map((sample,index)=>{
    const item=amounts[index], row=node('div');
    const bar=node('meter');
    bar.min=0; bar.max=largest; bar.value=item.sold;
    bar.setAttribute('aria-label',sample.series.symbol+' observed sales in USD');
    bar.setAttribute('aria-valuetext',(item.complete?'':'At least ')+money(item.sold)+' in observed sales');
    const link=node('a',sample.series.symbol+' / '+sample.series.quote);
    const target=new URL(sample.href || urlFor('/',{case:sample.id,minute:sample.minute}),location.origin);
    target.searchParams.set('band',band);
    link.href=target.href; link.target='_blank'; link.rel='noopener';
    identify(link,sample.series);
    const label=node('div');
    label.append(link,node('small',utcMinute(sample.minute)));
    const value=node('div');
    value.append(node('strong',(item.complete?'':'≥ ')+money(item.sold)),node('small',item.share===null?'Share unavailable':percent.format(item.share*100)+'% of sales'));
    row.append(label,bar,value);
    return row;
  }));
}
function filteredTrades(result) {
  const trades=visibleTrades();
  if (saleRange!==null) return trades.filter(t=>t.side==='sell' && rangeOf(t.price,candle[2])===saleRange);
  return ui['near-only'].checked ? trades.filter(item=>result.near.has(item.id)) : trades;
}
function orderedTrades(result) {
  const orders = { time: (a,b) => a.time-b.time, size: (a,b) => b.usd-a.usd, price: (a,b) => b.price-a.price };
  return filteredTrades(result).sort(orders[ui.sort.querySelector('input:checked').value]);
}
ui['download-trades'].onclick=()=>{
  if (!coverage) return;
  const result=summarize(candle,coverage.trades,Number(ui.band.value),coverage.complete);
  const records=orderedTrades(result).map(t=>[dateTime(t.time),series.pool,t.side,t.price,t.usd,t.flagged,t.tx,ui.band.value,result.near.has(t.id),coverage.complete,'GeckoTerminal via CoinGecko API'].join(','));
  const header='UTC,Pool,Side,PriceUSD,ValueUSD,Flagged,Transaction,BandPercent,NearHighSale,Complete,Source';
  const link=node('a');
  link.href=URL.createObjectURL(new Blob([[header,...records].join('\r\n')],{type:'text/csv'}));
  link.download='peak-trades-'+candle[0]+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
};
ui['brief-copy'].onclick=async()=>{
  if (!coverage) return;
  const text=[ui['move-title'].textContent,ui['sale-title'].textContent,ui['case-context'].textContent,utcMinute(candle[0]),'Source: GeckoTerminal via CoinGecko API',new URL(currentRoute(),location.href).href].join(' ');
  try { await navigator.clipboard.writeText(text); actionStatus('Summary and source copied.'); }
  catch { actionStatus(text); }
};
for (const button of ui.presets.children) {
  button.onclick=()=>{
    ui.band.value=parseInt(button.textContent,10);
    ui.band.dispatchEvent(new Event('input',{bubbles:true}));
  };
}

function node(tag, value) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  return element;
}

function status(message, error = false, retry) {
  ui['retry-market'].hidden = !retry;
  ui['retry-market'].onclick = retry || null;
  ui.status.hidden = !message;
  ui.status.textContent = message;
  ui.status.classList.toggle('error', error);
}

function actionStatus(message) {
  ui['action-status'].hidden = !message;
  ui['action-status'].textContent = message;
}

async function json(url, signal) {
  const response = await fetch(url, { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not load data.');
  return result;
}

function urlFor(path, values) {
  const query = new URLSearchParams(values);
  return path + '?' + query;
}

function currentRoute() {
  const selection = { minute: candle[0], band: ui.band.value, chart:windowMode ? interval/60+'m' : 'trades' };
  selection.order=ui.sort.querySelector('input:checked').value;
  selection.sales=ui['near-only'].checked?'near':'all';
  if(saleRange!==null) selection.range=saleRange;
  const path = location.pathname;
  if (activeCase) return urlFor(path, { case: activeCase.id, ...selection });
  return urlFor(path, { pool: series.pool, end: series.end, minutes: series.minutes, ...selection });
}

function updateLink() {
  history.replaceState(null, '', currentRoute());
}

function readPool(value) {
  const trimmed = value.trim();
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'https:' && ['www.geckoterminal.com', 'geckoterminal.com'].includes(url.hostname)) {
      return url.pathname.match(/^\/solana\/pools\/([1-9A-HJ-NP-Za-km-z]{32,44})\/?$/)?.[1];
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function paintPrice(frame, trades=visibleTrades()){
  const chart=canvasContext(ui['price-chart']);
  const scaled=frame.w!==1||frame.h!==1;
  ui['price-chart'].dataset.zoomed=String(scaled);
  ui['fit-price'].title=scaled?'Reset zoom · '+(1/frame.w).toFixed(1)+'× time, '+(1/frame.h).toFixed(1)+'× price':'Double-click chart or press 0 to reset';
  clickableChart=drawPrice(chart.ctx,chart.width,chart.height,series,candle,Number(ui.band.value),trades,windowMode,interval,frame);
}
function redraw() {
  if (!series || !candle || ui.workspace.hidden) return;
  cancelMotion();
  const trades = visibleTrades();
  ui['price-key'].textContent = '';
  for (const [label, type] of windowMode ? [['Rising','rise'],['Falling','sell'],['Price band','band']] : [['Median','sell'],['Range','buy'],['Price band','band']]) {
    const key = node('span', label);
    const swatch = node('i');
    swatch.className = 'swatch ' + type;
    key.prepend(swatch);
    ui['price-key'].append(key);
  }
  ui['chart-note'].textContent = windowMode
    ? (interval/60)+'m OHLC · selected candle shaded · volume in USD · UTC'
    : coverage ? trades.length + ' observed swaps · ' + shortTime(candle[0]) + ' UTC · median, range and volume per second · dashed gaps have no swaps'
      : tradeError || 'Loading swap prices…';
  ui['plot-help'].textContent = 'Wheel or pinch to zoom time. Shift + wheel zooms price. Drag either axis to scale it, or drag the plot to pan. Use + and − to zoom, 0 or double-click to fit.';
  ui['price-chart'].setAttribute('aria-label', ui['chart-note'].textContent);
  paintPrice(view,trades);
  const tape = canvasContext(ui['tape-chart']);
  const receipt = coverage && summarize(candle, coverage.trades, Number(ui.band.value), coverage.complete);
  drawTape(tape.ctx, tape.width, tape.height, candle[0], trades, receipt?.near ?? new Set(), true, Number(ui.second.value));
}

let receiptOrigin;
ui['verify-claim'].onclick=ui['inspect-sales'].onclick=event=>{
  receiptOrigin=event.currentTarget;
  stopReplay();
  ui.second.value=60;
  visibleRows=14;
  saleRange=null;
  ui['near-only'].checked=summarize(candle,coverage.trades,Number(ui.band.value),coverage.complete).count>0;
  renderReceipt();
  updateLink();
  ui['trade-context'].focus({preventScroll:true});
  ui['trade-context'].scrollIntoView({block:'center'});
};
ui['back-receipt'].onclick=()=>{
  const origin=receiptOrigin || ui['inspect-sales'];
  origin.focus({preventScroll:true});
  origin.scrollIntoView({block:'center'});
};

function drawRows(result) {
  const body = ui['trade-rows'];
  body.replaceChildren();
  const rows=orderedTrades(result);
  ui['download-trades'].disabled=!rows.length;
  ui['clear-sale-range'].hidden=saleRange===null;
  if(saleRange!==null) ui['clear-sale-range'].textContent='Sales '+rangeLabel(saleRange)+'  ×  Clear filter';
  const scope=saleRange!==null ? 'Sales '+rangeLabel(saleRange) :
    ui['near-only'].checked ? 'Sales within '+ui.band.value+'% of the high' : 'All swaps';
  ui['trade-context'].hidden=!coverage?.trades.length;
  ui['trade-scope'].textContent=shortTime(candle[0])+' UTC · '+scope+
    (Number(ui.second.value)<60 ? ' · First '+ui.second.value+'s' : '')+
    (coverage && !coverage.complete ? ' · Partial data' : '');
  ui['table-count'].textContent = !coverage ? '' : rows.length<=visibleRows ?
    rows.length + (rows.length===1?' matching swap':' matching swaps') :
    'Showing '+visibleRows+' of '+rows.length+' matching swaps';
  ui.more.hidden = rows.length <= visibleRows;
  if (!rows.length) {
    const message = !coverage ? tradeError || 'Loading swaps…' :
      !coverage.trades.length ? 'No swaps returned for this minute.' :
      Number(ui.second.value)<60 ? 'No matches yet. Move the replay forward to see later trades.' :
      ui['near-only'].checked ? 'No recorded sales in this band. Uncheck “Only sales near the high” to see all swaps.' :
      'No swaps match this filter.';
    const cell = node('td', message);
    cell.colSpan = 5;
    const row = node('tr');
    row.append(cell);
    body.append(row);
    return;
  }
  for (const trade of rows.slice(0, visibleRows)) {
    const row = node('tr');
    row.append(node('td', dateTime(trade.time).slice(11, 19)));
    const side = node('td', trade.side === 'sell' ? 'Sell' : 'Buy');
    if (trade.flagged) {
      const flag = node('span', ' · flagged');
      flag.className = 'trade-flag';
      flag.title = 'CoinGecko marked this swap as anomalous';
      side.append(flag);
    }
    const txCell = node('td');
    const link = node('a', trade.tx.slice(0, 9) + '…' + trade.tx.slice(-5));
    link.href = 'https://explorer.solana.com/tx/' + encodeURIComponent(trade.tx);
    link.target = '_blank';
    link.rel = 'noopener';
    link.setAttribute('aria-label', link.textContent+' · Solana transaction '+trade.tx);
    txCell.append(link);
    row.append(side, node('td', price(trade.price)), node('td', money(trade.usd)), txCell);
    body.append(row);
  }
}

function styleRange(range) {
  const progress = (range.value - range.min) / (range.max - range.min);
  range.style.setProperty('--progress', (100*progress) + '%');
}

function renderReplay() {
  const running=visibleTrades();
  const live=summarize(candle,running,Number(ui.band.value),false);
  ui.running.textContent=running.length+' swaps so far · '+money(live.sold)+' sold near the final high · '+money(live.total)+' in sells';
  if(!windowMode)redraw();
  renderTerrain();
  styleRange(ui.second);
  syncDeck();
  ui.position.textContent = ui.second.value + ' / 60 s';
  const result = summarize(candle, coverage?.trades ?? [], Number(ui.band.value), coverage?.complete ?? false);
  drawRows(result);
  const tape = canvasContext(ui['tape-chart']);
  drawTape(tape.ctx, tape.width, tape.height, candle[0], coverage?.trades ?? [], result.near, true, Number(ui.second.value));
}

function renderReceipt() {
  bins = secondBins(coverage?.trades ?? [], candle[0]);
  const band = Number(ui.band.value);
  const result = summarize(candle, coverage?.trades ?? [], band, coverage?.complete ?? false);
  const change = (candle[2] / candle[1] - 1) * 100;
  const lower = coverage?.complete ? '' : '≥ ';
  const move = percent.format(change);
  ui['case-stamp'].textContent = (activeCase ? 'Archive' : 'Onchain') + '  /  Solana  ·  ' + utcMinute(candle[0]);
  ui['move-title'].textContent = change === 0 ? series.symbol + ' held its open.' :
    series.symbol + ' spiked ' + (move === '0' ? '<0.1' : move) + '%.';
  ui['sale-title'].textContent = coverage
    ? (coverage.complete ? '' : 'At least ') + money(result.sold) + ' sold near the high.'
    : 'How much sold near the high?';
  ui['case-context'].textContent = coverage
    ? (coverage.complete ? '' : 'At least ') + result.count + (result.count === 1 ? ' sell' : ' sells')
      + ' within ' + band + '% of the one-minute high in the ' + series.symbol + ' / ' + series.quote + ' pool.'
    : tradeError || 'Reading the recorded swaps for this minute…';
  if (coverage && result.share!==null) {
    const share=percent.format(result.share*100);
    ui['case-context'].textContent='Of '+money(result.total)+' sold in this minute, '+(share==='0'&&result.share>0?'<0.1':share)+'% traded within '+band+'% of the high. '+result.count+' qualifying '+(result.count===1?'sale':'sales')+' in '+series.symbol+' / '+series.quote+'.';
  }
  ui.confidence.textContent=coverage ? (coverage.complete?'Coverage: all returned pages':'Limited coverage: lower bounds only')+' · '+coverage.trades.filter(t=>t.flagged).length+' flagged legs' : 'Coverage unavailable';
  const unknown=coverage && !coverage.complete && !result.count;
  if(unknown || (coverage && !coverage.trades.length)){
    ui['sale-title'].textContent=unknown?'Incomplete trade history.':'No swaps returned.';
    ui['case-context'].textContent='Near-high sales cannot be determined from the returned trades.';
  }
  ui['save-report'].disabled=!coverage?.trades.length;
  ui['minute-label'].textContent = shortTime(candle[0]) + ' UTC';
  ui.sold.textContent = coverage?.trades.length && !unknown ? lower + money(result.sold) : '—';
  ui.count.textContent = !coverage?.trades.length ? '' : unknown ? 'Incomplete history' :
    lower + result.count + (result.count === 1 ? ' sale' : ' sales') + ' within ' + band + '% of the high';
  ui['inspect-sales'].hidden=!coverage?.trades.length;
  ui['verify-claim'].hidden=!coverage?.trades.length;
  ui['verify-claim'].textContent=result.count ? (result.count===1?'Verify the sale ↓':'Verify sales ↓') : 'Inspect swaps ↓';
  ui['back-receipt'].textContent=receiptOrigin===ui['verify-claim']?'Back to summary ↑':'Back to receipt ↑';
  ui['inspect-label'].textContent=result.count ? (result.count===1?'View sale':'View sales') : 'View all swaps';
  ui.high.textContent = price(result.high);
  ui.change.textContent = '+' + percent.format(change) + '%';
  ui['sell-total'].textContent = coverage?.trades.length && (coverage.complete||result.total) ? lower + money(result.total) : '—';
  ui.share.textContent = result.share === null ? '—' : percent.format(result.share * 100) + '%';
  ui['band-value'].textContent = band + '% below high';
  styleRange(ui.band);
  ui.band.setAttribute('aria-valuetext', band + ' percent below high');
  ui.floor.textContent = 'Qualifying price ≥ ' + price(result.floor);
  ui.coverage.textContent = tradeError || (coverage
    ? result.swapCount + ' swaps · ' + (coverage.complete ? 'all trade pages returned' : 'partial data, totals are lower bounds')
    : 'Loading swaps…');
  ui['retry-trades'].hidden = !tradeError;
  ui.export.disabled = ui['brief-copy'].disabled = !coverage?.trades.length || unknown;
  ui['share-fill'].style.width=100*(result.share ?? 0)+'%';
  ui['share-fill'].parentElement.hidden=result.share===null;
  for (const button of ui.presets.children) {
    const cutoff=parseInt(button.textContent,10);
    button.setAttribute('aria-pressed',String(cutoff===band));
    const data=summarize(candle,coverage?.trades || [],cutoff,coverage?.complete || false);
    const bar=node('i');
    bar.style.setProperty('--amount',(data.share || 0)*100+'%');
    const share=data.share==null?'—':percent.format(data.share*100)+'%';
    button.replaceChildren(node('strong',cutoff+'%'),bar,node('small',share));
    button.setAttribute('aria-label',cutoff+'% '+share+' · cutoff and share of sales');
  }
  ui['share-link'].disabled = false;
  ui.play.disabled = ui.second.disabled = !coverage;
  styleRange(ui.second);
  syncDeck();
  ui.position.textContent = ui.second.value + ' / 60 s';
  ui.running.textContent='';
  updateEvidence(series,candle,coverage,band);
  renderDistribution(candle[2]);
  drawComparison(band);
  renderTerrain();
  drawRows(result);
  redraw();
  if (hovered) inspectColumn(hovered.plot, hovered.fraction);
}

ui['retry-trades'].onclick = () => selectMinute(candle[0]);

async function selectMinute(value) {
  receiptOrigin=undefined;
  saleRange=null;
  pendingTrades?.abort();
  pendingTrades = null;
  stopReplay();
  ui.second.value = 60;
  candle = series.candles.find(row => row[0] === value) ?? choosePeak(series.candles);
  ui.minute.value = String(candle[0]);
  ui['prev-minute'].disabled = ui.minute.selectedIndex <= 0;
  ui['next-minute'].disabled = ui.minute.selectedIndex >= ui.minute.length-1;
  visibleRows = 14;
  tradeError = '';
  actionStatus('');
  if (activeCase) {
    const { trades, complete, skipped } = activeCase.coverage;
    coverage = { trades: trades.filter(trade => trade.time >= candle[0] && trade.time < candle[0] + MINUTE), complete, skipped };
  } else {
    coverage = undefined;
  }
  renderReceipt();
  updateLink();
  if (activeCase) return;

  const controller = new AbortController();
  pendingTrades = controller;
  try {
    const url = urlFor('/api/trades', { pool: series.pool, end: series.end, minutes:series.minutes, minute: candle[0] });
    const data = await json(url, controller.signal);
    if (!controller.signal.aborted) {
      coverage = data;
      renderReceipt();
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      tradeError = error.message;
      renderReceipt();
    }
  } finally {
    if (pendingTrades === controller) pendingTrades = null;
  }
}

async function openSeries(next, saved, selected) {
  clearCursor();
  view = fullView();
  if(ui['market-browser'].open) ui['market-browser'].close();
  series = next;
  next.created=next.created || saved?.createdAt;
  ui.launch.disabled=!next.created;
  activeCase = saved;
  refreshHistoryControls();
  showContext(next.pool).then(created=>{
    if(series!==next || !created)return;
    next.created=created;
    ui.launch.disabled=false;
    refreshHistoryControls();
  });
  ui.latest.hidden=Boolean(saved);
  ui.latest.onclick=async()=>{
    ui.end.value='';
    const currentPool=series.pool;
    ui.latest.disabled=true;
    try {
      const latestEnd=Math.floor(Date.now()/60000)*60;
      await openLive(currentPool,latestEnd,latestEnd-60);
    } finally { ui.latest.disabled=false; }
  };
  updateWatchButton();
  ui.pool.removeAttribute('aria-invalid');
  ui.workspace.hidden = false;
  ui['terrain-symbol'].textContent = series.symbol + ' / ' + series.quote;
  ui.pair.textContent = series.symbol + ' / ' + series.quote;
  identify(ui.pair,series);
  ui.mode.textContent = saved ? 'Saved snapshot' : 'Onchain market';
  ui.window.textContent = utcMinute(series.start).slice(0,10) + '  ·  ' + shortTime(series.start) + '–' + (dateTime(series.start).slice(0,10) === dateTime(series.end).slice(0,10) ? shortTime(series.end) + ' UTC' : utcMinute(series.end));
  ui['token-address'].textContent=series.base;
  ui['pool-address'].textContent=series.pool;
  ui['pair-detail'].open=false;
  ui['copy-mint'].textContent='Copy token address';
  ui['copy-mint'].onclick=async()=>{
    try{await navigator.clipboard.writeText(next.base);if(series===next)ui['copy-mint'].textContent='Address copied';}
    catch{ui['copy-mint'].textContent='Select the address above to copy';}
  };
  ui['source-pool'].href = 'https://www.geckoterminal.com/solana/pools/' + encodeURIComponent(series.pool);
  for (const button of ui['case-buttons'].children) {
    button.setAttribute('aria-pressed', String(button.dataset.case === saved?.id));
  }
  const options = series.candles.map(row => {
    const option = node('option', shortTime(row[0]) + ' UTC');
    option.value = row[0];
    return option;
  });
  ui.minute.replaceChildren(...options);
  const exact=series.candles.some(row=>row[0]===selected);
  await selectMinute(selected && !exact ? series.candles.at(-1)[0] : selected);
  if (series===next && selected && !exact) actionStatus('No candle for that minute. Showing the last recorded minute in this window.');
}

const periodButtons = [...document.querySelectorAll('[data-period]')];
const historyNote = ui['history-note'];
function refreshHistoryControls() {
  const example = available.find(item => item.series.pool===series.pool);
  const created = example?.createdAt || series.created;
  ui['return-case'].hidden = !example || Boolean(activeCase);
  ui['return-case'].onclick = () => openSaved(example);
  ui.earlier.disabled = Boolean(created && series.start <= Date.parse(created)/1000);
  ui.later.disabled = series.end >= Math.floor(Date.now()/60000)*60;
  for (const button of periodButtons) button.setAttribute('aria-pressed',String(windowMode && series.minutes===Number(button.dataset.period)));
  const start = created ? 'Pool created '+created.slice(0,19).replace('T',' ')+' UTC. ' : '';
  historyNote.textContent=start+(windowMode ? series.candles.length+' active minutes. Empty intervals have no recorded trades.' :
    'Showing one minute of swaps. Choose a history window for candles.');
}
async function loadHistory(minutes, direction=0) {
  if (!series || !candle) return;
  const end=Math.min(Math.floor(Date.now()/60000)*60,
    direction<0 ? series.start : direction>0 ? series.end+minutes*60 : series.end);
  const selected=candle[0]>=end-minutes*60 && candle[0]<end ? candle[0] : undefined;
  await openLive(series.pool,end,selected,minutes,true);
}
for (const button of periodButtons) button.onclick=()=>loadHistory(Number(button.dataset.period));
ui.earlier.onclick=()=>loadHistory(series.minutes || 60,-1);
ui.later.onclick=()=>loadHistory(series.minutes || 60,1);

async function openLive(pool, end, selected, minutes=60, historyRequest=false) {
  pendingSeries?.abort();
  const controller = new AbortController();
  pendingSeries = controller;
  if (historyRequest) historyNote.textContent='Loading historical candles…';
  else status('Loading one-minute candles from CoinGecko…');
  const query = end === undefined ? { pool, minutes } : { pool, end, minutes };
  try {
    const response = await json(urlFor('/api/series', query), controller.signal);
    if (!controller.signal.aborted) {
      status('');
      response.minutes=minutes;
      if (historyRequest) {
        windowMode=true;
        interval=minutes>=360?300:60;
        ui.fifteen.setAttribute('aria-pressed','false');
        ui.hourly.setAttribute('aria-pressed','false');
        ui.five.setAttribute('aria-pressed',String(interval===300));
        ui.candles.setAttribute('aria-pressed',String(interval===60));
        ui.executions.setAttribute('aria-pressed','false');
      }
      if(selected==='recent'){
        const recent=response.candles.filter(r=>r[0]>=response.end-300 && r[0]<response.end);
        if(!recent.length)throw new Error('No candles in the last five closed minutes.');
        selected=choosePeak(recent)[0];
      }
      await openSeries(response, undefined, selected);
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      if (historyRequest) {
        historyNote.textContent=error.message+' Keeping the current window.';
        return;
      }
      const current = series ? ' Still showing '+series.symbol+' / '+series.quote+'.' : '';
      browseMarkets();
      status(error.message+current, true, () => openLive(pool,end,selected,minutes));
    }
  } finally {
    if (pendingSeries === controller) pendingSeries = null;
  }
}

function openSaved(saved, selected = saved.minute) {
  resetSearch();
  pendingSeries?.abort();
  pendingTrades?.abort();
  status('');
  return openSeries(saved.series, saved, selected);
}

function addCases() {
  for (const saved of available) {
    const selected = saved.series.candles.find(row => row[0] === saved.minute);
    const trades = saved.coverage.trades.filter(trade => trade.time >= saved.minute && trade.time < saved.minute + MINUTE);
    const result = summarize(selected, trades, DEFAULT_BAND, saved.coverage.complete);
    const button = node('button');
    button.type = 'button';
    button.className = 'case-button';
    button.dataset.case = saved.id;
    button.setAttribute('aria-pressed', 'false');
    const move = '+' + percent.format((selected[2] / selected[1] - 1) * 100) + '%';
    const spark = document.createElementNS('http://www.w3.org/2000/svg','svg');
    spark.setAttribute('viewBox','0 0 56 24');
    spark.setAttribute('aria-hidden','true');
    const line = document.createElementNS(spark.namespaceURI,'polyline');
    const highs = saved.series.candles.map(row => row[2]);
    const low = Math.min(...highs), span = Math.max(...highs)-low || 1;
    line.setAttribute('points',highs.map((high,i) => (2+52*i/Math.max(1,highs.length-1))+','+(21-18*(high-low)/span)).join(' '));
    spark.append(line);
    button.append(node('strong', saved.series.symbol), spark, node('small',move+' peak · '+money(result.sold)+' sold'));
    button.title = 'Open the saved ' + saved.series.symbol + ' example';
    button.addEventListener('click', () => {
      ui.band.value = DEFAULT_BAND;
      openSaved(saved);
    });
    identify(button.querySelector('strong'),saved.series);
    ui['case-buttons'].append(button);
  }
}

function resetSearch() {
  pendingSearch?.abort();
  ui.markets.replaceChildren();
}

ui['clear-date'].onclick=()=>{
  ui.end.value='';
  ui.end.closest('details').open=false;
  status('');
  ui.pool.focus();
};
ui['market-browser'].addEventListener('keydown',event=>{
  if(!['ArrowDown','ArrowUp'].includes(event.key))return;
  const items=[ui.pool,...ui.markets.querySelectorAll('button')];
  const index=items.indexOf(event.target);
  if(index<0||items.length===1)return;
  event.preventDefault();
  items[(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
});
function selectedEnd() {
  const raw = ui.end.value.trim().replace(' ', 'T');
  if (!raw) return undefined;
  const ms = Date.parse(raw + ':00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0,16) !== raw ||
      ms < Date.UTC(2021,8,1) || ms > Date.now()) {
    throw new Error('Use YYYY-MM-DD HH:MM in UTC, from September 2021 through the current minute.');
  }
  return ms / 1000;
}

async function findMarket() {
  resetSearch();
  pendingSeries?.abort();
  const term = ui.pool.value.trim();
  let end;
  try { end = selectedEnd(); } catch (error) {
    ui.end.closest('details').open = true;
    ui.end.focus();
    return status(error.message, true);
  }
  const pool = readPool(term);
  if (pool && term.includes('://')) return openLive(pool,end);
  if (term.length < 2 || term.length > 80 || term.includes('://')) {
    ui.pool.focus();
    return status('Enter a token name, ticker, Solana pool address or GeckoTerminal pool URL.', true);
  }
  const controller = new AbortController();
  pendingSearch = controller;
  status('Searching Solana markets…');
  try {
    const markets = await json(urlFor('/api/search',{q:term}),controller.signal);
    if (controller.signal.aborted) return;
    if (pool && (!markets.length || markets.some(m=>m.pool===pool))) return openLive(pool,end);
    status(markets.length ? 'Select a pool to inspect its trades. Prices shown in USD per base token.' : 'No Solana markets found. Try another ticker.');
    for (const market of markets) {
      const button = node('button');
      button.type = 'button';
      button.append(node('strong',market.name),node('b',Number.isFinite(market.price) ? price(market.price) : 'Unavailable'),
        node('small',(market.dex || 'Solana') + ' · ' + market.pool.slice(0,6) + '…' + market.pool.slice(-5)));
      button.addEventListener('click', () => {
        let until;
        try { until = selectedEnd(); } catch (error) { return status(error.message,true); }
        resetSearch();
        openLive(market.pool,until);
      });
      identify(button.querySelector('strong'),market);
      exchange(button.querySelector('small'),market.dex);
      ui.markets.append(button);
    }
  } catch (error) { if (!controller.signal.aborted) status(error.message,true,findMarket); }
}

ui['pool-form'].addEventListener('submit', event => { event.preventDefault(); findMarket(); });
ui.pool.addEventListener('input', () => { resetSearch(); status(''); });
for (const [id,step] of [['prev-minute',-1],['next-minute',1]]) {
  ui[id].onclick = () => selectMinute(Number(ui.minute.options[ui.minute.selectedIndex+step].value));
}
ui.minute.addEventListener('change', () => selectMinute(Number(ui.minute.value)));
ui.peak.addEventListener('click', () => selectMinute(choosePeak(series.candles)[0]));
ui.band.addEventListener('input', () => {
  visibleRows = 14;
  renderReceipt();
  updateLink();
});
ui['near-only'].addEventListener('change', () => { saleRange=null; visibleRows = 14; renderReceipt(); updateLink(); });
ui.sort.addEventListener('change', () => { visibleRows = 14; renderReceipt(); updateLink(); });
ui.second.addEventListener('input', () => { stopReplay(); renderReplay(); });
ui.play.addEventListener('click', () => {
  if (replayTimer) return stopReplay();
  if (Number(ui.second.value) === MINUTE) ui.second.value = 0;
  if(windowMode)ui.executions.click();
  ui['chart-play'].textContent='Pause';
  ui['chart-play'].setAttribute('aria-pressed','true');
  ui.play.textContent = 'Pause replay';
  ui.play.setAttribute('aria-pressed', 'true');
  renderReplay();
  replayTimer = setInterval(() => {
    ui.second.value = Number(ui.second.value) + 1;
    renderReplay();
    if (Number(ui.second.value) >= MINUTE) stopReplay();
  }, 1000/Number(ui.speed.value));
});
ui.more.addEventListener('click', () => { visibleRows += 30; renderReceipt(); });
ui.speed.onchange=()=>{if(replayTimer){stopReplay();ui.play.click();}};
const intervals=[ui.executions,ui.candles,ui.five,ui.fifteen,ui.hourly];
for (const button of intervals) {
  button.addEventListener('click', () => {
    clearCursor();
    if(button!==ui.executions&&Number(ui.second.value)<60){stopReplay();ui.second.value=60;renderReplay();}
    windowMode = button !== ui.executions;
    interval = button === ui.hourly ? 3600 : button===ui.fifteen?900:button === ui.five ? 300 : 60;
    ui.fifteen.setAttribute('aria-pressed',String(interval===900));
    ui.hourly.setAttribute('aria-pressed',String(interval===3600));
    view = fullView();
    ui.five.setAttribute('aria-pressed',String(button===ui.five));
    ui.candles.setAttribute('aria-pressed', String(button===ui.candles));
    ui.executions.setAttribute('aria-pressed', String(!windowMode));
    if (candle) { updateLink(); refreshHistoryControls(); }
    redraw();
  });
}

const plots = [...document.querySelectorAll('.plot-stage')].map(stage => ({
  canvas: stage.querySelector('canvas'), line: stage.querySelector('.scan-line'),
  level: stage.querySelector('.scan-level'), tip: stage.querySelector('.plot-tip')
}));
let candleTimer;
let pendingHover;
let focusedColumn = 0;
let bins = [];
let hovered;

function clearCursor() {
  clearTimeout(candleTimer);
  pendingHover=undefined;
  hovered = undefined;
  for (const plot of plots) {
    plot.line.hidden = plot.level.hidden = plot.tip.hidden = true;
  }
}

function inspectColumn(plot, fraction) {
  if (!candle || !clickableChart) return;
  hovered = {plot, fraction};
  const isCandle = windowMode && plot.canvas === ui['price-chart'];
  const coords = clickableChart;
  const time = coords.start + fraction * (coords.end - coords.start);
  const second = Math.max(0, Math.min(59, Math.floor(plot.canvas === ui['price-chart'] ? time-candle[0] : fraction*60)));
  const bin = bins[second];
  let selected, message;
  if (isCandle) {
    selected=coords.rows.find(row=>time>=row[0] && time<row[0]+interval);
    if(!selected){
      clearCursor();
      plot.line.hidden=plot.tip.hidden=false;
      const x=coords.left+fraction*(coords.right-coords.left);
      plot.line.style.left=x+'px';
      plot.tip.textContent=shortTime(Math.floor(time/interval)*interval)+' UTC\nNo candle recorded';
      plot.tip.style.left=clamp(x+10,5,plot.canvas.clientWidth-plot.tip.offsetWidth-5)+'px';
      return;
    }
    focusedColumn = coords.rows.indexOf(selected);
    message = shortTime(selected[0]) + ' UTC · '+interval/60+'m candle'
      + '\nOpen  ' + price(selected[1]) + '   High  ' + price(selected[2])
      + '\nLow   ' + price(selected[3]) + '   Close ' + price(selected[4])
      + '\nVolume '+money(selected[5])+' · '+((selected[4]/selected[1]-1)*100).toFixed(2)+'%';
    const minute = choosePeak(series.candles.filter(r=>r[0]>=selected[0] && r[0]<selected[0]+interval))[0];
    if (interval>60) {
      if (selected[0]<series.start || selected[0]+interval>series.end) message += '\nPartial window';
      message += '\nReceipt: peak minute '+shortTime(minute)+' UTC';
    }
    if(pendingHover!==minute){
      clearTimeout(candleTimer);
      pendingHover=minute;
      if(minute!==candle[0])candleTimer=setTimeout(()=>{pendingHover=undefined;selectMinute(minute);},140);
    }
  } else {
    focusedColumn = second;
    const timeLabel = dateTime(candle[0]+second).slice(11,19)+' UTC';
    const unreplayed = second >= Number(ui.second.value);
    if (!coverage || !bin || unreplayed) {
      message = timeLabel + '\n' + (unreplayed ? 'Ahead of replay' : tradeError || 'Loading swaps…');
    } else {
      message = timeLabel + ' · ' + bin.prices.length + ' swaps'
        + '\nBuy  ' + money(bin.buy) + ' (' + bin.buys + ')    Sell  ' + money(bin.sell) + ' (' + bin.sells + ')';
      if (bin.prices.length) message += '\nMedian ' + price(bin.median)
        + (bin.prices.length > 1 ? '\nRange  ' + price(bin.prices[0]) + ' – ' + price(bin.prices.at(-1)) : '');
    }
  }
  for (const target of plots) {
    const active = target === plot;
    target.tip.hidden = !active;
    target.level.hidden = true;
    const canvas = target.canvas;
    const isPrice = canvas === ui['price-chart'];
    const width = canvas.clientWidth;
    const left = isPrice ? coords.left : canvas === ui.terrain ? 20 : 44;
    const right = isPrice ? coords.right : width - (canvas === ui.terrain ? 20 : 18);
    const synced = active || (!isCandle && !(windowMode && isPrice));
    target.line.hidden = !synced;
    if (!synced) continue;
    const ratio = isPrice ? ((isCandle ? selected[0]+interval/2 : candle[0]+second+.5)-coords.start)/(coords.end-coords.start) : (second+.5)/60;
    if (ratio<0 || ratio>1) { target.line.hidden=true; target.tip.hidden=true; continue; }
    const x = left + ratio*(right-left);
    target.line.style.left = x+'px';
    const value = isCandle ? selected[4] : second>=Number(ui.second.value)?null:bin?.median;
    if (isPrice && value != null) {
      target.level.hidden = coords.y(value)<coords.top || coords.y(value)>coords.floorY;
      target.level.style.top = coords.y(value)+'px';
      target.level.style.left=left+'px';
      target.level.style.right=(width-right)+'px';
      target.level.style.setProperty('--cursor-x',(x-left)+'px');
    }
    if(isPrice){
      target.line.style.top=coords.top+'px';
      target.line.style.bottom=(canvas.clientHeight-coords.bottom)+'px';
    }
    if (active) {
      if(target.tip.textContent!==message)target.tip.textContent = message;
      target.tip.style.left = Math.max(5,Math.min(width-target.tip.offsetWidth-5,
        x < width/2 ? x+11 : x-target.tip.offsetWidth-11))+'px';
    }
  }
}

const priceCanvas = ui['price-chart'];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let animation=0,displayed,dragFrame=0;
function cancelMotion(){
  cancelAnimationFrame(animation);
  cancelAnimationFrame(dragFrame);
  animation=dragFrame=0;
  displayed=null;
}
function scaleChart(vertical,factor,anchor){
  const from=displayed||{...view};
  cancelMotion();
  zoom({...view},vertical,factor,anchor);
  clearCursor();
  if(reduced.matches){paintPrice(view);return;}
  const start=performance.now();
  const step=now=>{
    const t=clamp((now-start)/145,0,1);
    for(const key of ['x','y','w','h'])displayed[key]=view[key]+(from[key]-view[key])*(1-t)**3;
    paintPrice(displayed);
    if(t<1)animation=requestAnimationFrame(step);
    else {animation=0;displayed=null;}
  };
  displayed={...from};
  animation=requestAnimationFrame(step);
}
function schedulePan(){
  if(!dragFrame)dragFrame=requestAnimationFrame(()=>{dragFrame=0;paintPrice(view);});
}
priceCanvas.addEventListener('keydown',event=>{
  if(!clickableChart||event.ctrlKey||event.metaKey||!['+','=','-','0'].includes(event.key))return;
  event.preventDefault();
  if(event.key==='0')fitPrice();
  else scaleChart(false,event.key==='-'?1.25:.8,.5);
});
function zone(event) {
  const box=priceCanvas.getBoundingClientRect();
  if (event.clientY-box.top >= clickableChart.bottom) return 'time';
  if (event.clientX-box.left <= clickableChart.left || event.clientX-box.left >= clickableChart.right) return 'price';
  return 'plot';
}
function zoom(base, priceSide, factor, anchor) {
  const pos=priceSide?'y':'x', size=priceSide?'h':'w';
  const minimum=priceSide ? .025 : Math.min(.25,(windowMode?interval:2)/clickableChart.duration);
  const next=clamp(base[size]*factor,minimum,2);
  view[size]=next;
  view[pos]=clamp(base[pos]+(base[size]-next)*anchor, Math.min(0,1-next),Math.max(0,1-next));
}
function fitPrice() { view=fullView(); clearCursor(); redraw(); }
ui['fit-price'].onclick=fitPrice;
priceCanvas.addEventListener('dblclick',fitPrice);
priceCanvas.addEventListener('wheel',event=>{
  if(!clickableChart || drag || pinch) return;
  event.preventDefault();
  const c=clickableChart, box=priceCanvas.getBoundingClientRect();
  const vertical=zone(event)==='price' || event.shiftKey;
  const anchor=vertical ? (c.floorY-event.clientY+box.top)/(c.floorY-c.top) : (event.clientX-box.left-c.left)/(c.right-c.left);
  const delta=(event.deltaY || event.deltaX)*(event.deltaMode===1?16:event.deltaMode===2?box.height:1);
  scaleChart(vertical,Math.exp(clamp(delta*.002,-1,1)),clamp(anchor,0,1));
},{passive:false});
const touches=new Map();
let pinch;
function fingers(){
  const [a,b]=[...touches.values()];
  return {distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),center:(a.x+b.x)/2};
}
priceCanvas.addEventListener('pointerdown',event=>{
  if(!clickableChart)return;
  if(displayed)view={...displayed};
  cancelMotion();
  if(event.pointerType==='touch'){
    priceCanvas.setPointerCapture(event.pointerId);
    touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(touches.size>=2){
      drag=undefined;
      clearCursor();
      const {distance,center}=fingers(),c=clickableChart;
      pinch={distance,view:{...view},anchor:clamp((center-priceCanvas.getBoundingClientRect().left-c.left)/(c.right-c.left),0,1)};
      return;
    }
  }
  if(!clickableChart || event.button!==0 || !event.isPrimary) return;
  const c=clickableChart;
  drag={id:event.pointerId,zone:zone(event),x:event.clientX,y:event.clientY,view:{...view},width:c.right-c.left,height:c.floorY-c.top,moved:false};
  priceCanvas.setPointerCapture(event.pointerId);
  clearCursor();
});
priceCanvas.addEventListener('pointermove',event=>{
  if(!clickableChart) return;
  if(touches.has(event.pointerId))touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if(pinch){
    zoom(pinch.view,false,pinch.distance/fingers().distance,pinch.anchor);
    schedulePan();
    return;
  }
  const area=drag?.zone || zone(event);
  priceCanvas.style.cursor=area==='price'?'ns-resize':area==='time'?'ew-resize':drag?'grabbing':'crosshair';
  if(!drag || drag.id!==event.pointerId) return;
  const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
  if(!drag.moved && Math.abs(dx)+Math.abs(dy)<3) return;
  drag.moved=true;
  const initial=drag.view;
  if(area==='price') zoom(initial,true,Math.exp(clamp(dy/125,-4,4)),.5);
  else if(area==='time') zoom(initial,false,Math.exp(clamp(-dx/160,-4,4)),.5);
  else {
    view.x=clamp(initial.x-dx/drag.width*initial.w,Math.min(0,1-initial.w),Math.max(0,1-initial.w));
    view.y=clamp(initial.y+dy/drag.height*initial.h,Math.min(0,1-initial.h),Math.max(0,1-initial.h));
  }
  clearCursor(); schedulePan();
});
priceCanvas.addEventListener('pointerup',event=>{
  if(drag?.id!==event.pointerId) return;
  const tap=drag.zone==='plot' && !drag.moved;
  drag=undefined;
  if(tap) {
    const rect=priceCanvas.getBoundingClientRect(), c=clickableChart;
    inspectColumn(plots.find(p=>p.canvas===priceCanvas),clamp((event.clientX-rect.left-c.left)/(c.right-c.left),0,1));
  }
});
for(const name of ['pointerup','lostpointercapture','pointercancel'])priceCanvas.addEventListener(name,event=>{
  touches.delete(event.pointerId);
  if(touches.size<2)pinch=undefined;
  if(drag?.id===event.pointerId)drag=undefined;
  priceCanvas.style.cursor='crosshair';
});

for (const plot of plots) {
  const canvas = plot.canvas;
  function follow(event) {
    if (!clickableChart) return;
    const rect = canvas.getBoundingClientRect();
    const left = canvas === ui['price-chart'] ? clickableChart.left : canvas === ui.terrain ? 20 : 44;
    const right = canvas === ui['price-chart'] ? clickableChart.right : rect.width - (canvas === ui.terrain ? 20 : 18);
    if(canvas===priceCanvas && (drag || pinch || animation || zone(event)!=='plot')) return clearCursor();
    const ratio = (event.clientX - rect.left - left)/(right-left);
    inspectColumn(plot,Math.max(0,Math.min(1,ratio)));
  }
  canvas.addEventListener('pointermove', follow);
  canvas.addEventListener('pointerdown', follow);
  canvas.addEventListener('pointerleave', clearCursor);
  canvas.addEventListener('pointercancel', clearCursor);
  canvas.addEventListener('blur', clearCursor);
  canvas.addEventListener('keydown', event => {
    if (event.key === 'Escape') return clearCursor();
    if (!['ArrowLeft','ArrowRight'].includes(event.key) || !candle) return;
    event.preventDefault();
    const candles = windowMode && canvas === ui['price-chart'];
    const limit = candles ? clickableChart.rows.length : 60;
    const index = Math.max(0,Math.min(limit-1,focusedColumn + (event.key === 'ArrowRight' ? 1 : -1)));
    inspectColumn(plot,candles ? (clickableChart.rows[index][0]+interval/2-clickableChart.start)/(clickableChart.end-clickableChart.start) : canvas===priceCanvas ? (candle[0]+index+.5-clickableChart.start)/(clickableChart.end-clickableChart.start) : (index+.5)/60);
  });
}

ui['share-link'].addEventListener('click', async () => {
  const url = new URL(currentRoute(), location.href).href;
  try {
    await navigator.clipboard.writeText(url);
    actionStatus('Link copied.');
  } catch {
    actionStatus('Copy this link: ' + url);
  }
});

ui.export.addEventListener('click', () => {
  if (!coverage) return;
  const result = summarize(candle, coverage.trades, Number(ui.band.value), coverage.complete);
  const canvas = node('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  drawReceiptCard(canvas.getContext('2d'), {
    series, candle, coverage, result, band: ui.band.value,
    logo:localLogo(ui.pair),sourceUrl: new URL(currentRoute(), location.href).href,
  });
  const filename = 'peak-receipt-' + candle[0] + '.png';
  canvas.toBlob(blob => {
    if (!blob) return actionStatus('Could not generate PNG.');
    const href = URL.createObjectURL(blob);
    const link = node('a');
    link.href = href;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    actionStatus('PNG saved.');
  }, 'image/png');
});

function renderTerrain() {
  if (!series || !candle) return;
  const trades = visibleTrades();
  ui['terrain-caption'].textContent = coverage ? 'Observed USD per second' : tradeError || 'Loading volume…';
  ui['terrain-time'].textContent = shortTime(candle[0]) + ' UTC';
  drawFlow(ui.terrain, trades, candle[0]);
}
new MutationObserver(()=>{
  if(!candle||!series)return;
  redraw();renderTerrain();
}).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
const terrainResize = new ResizeObserver(renderTerrain);
terrainResize.observe(ui.terrain);
const resize = new ResizeObserver(redraw);
resize.observe(ui['price-chart']);
resize.observe(ui['tape-chart']);
setupDesk((pool,end)=>openLive(pool,end,undefined,720,true),()=>new URL(currentRoute(),location.href).href);
if(params.get('chart')==='15m')ui.fifteen.click();
if(params.get('chart')==='60m')ui.hourly.click();
if (params.get('chart')==='5m') ui.five.click();
if (params.get('chart')==='1m') ui.candles.click();
for(const radio of ui.sort.querySelectorAll('input')) if(radio.value===params.get('order')) radio.checked=true;
ui['near-only'].checked=params.get('sales')!=='all';
const requestedBand = Number(params.get('band'));
if (Number.isInteger(requestedBand) && requestedBand >= 1 && requestedBand <= 25) ui.band.value = requestedBand;
let savedError;
try {
  available.push(...await json('/cases.json'));
  addCases();
} catch (error) {
  savedError = error;
}
const requestedMinute = Number(params.get('minute'));
if (params.has('pool')) {
  ui.pool.value = params.get('pool');
  const end = params.has('end') ? Number(params.get('end')) : undefined;
  if (end && Number.isFinite(end) && Math.abs(end) < 8.64e12) { ui.end.value = dateTime(end).slice(0,16).replace('T',' '); ui.end.closest('details').open = true; }
  const minutes=Number(params.get('minutes') || 36);
  await openLive(ui.pool.value, end, requestedMinute, [36,60,360,720].includes(minutes)?minutes:60);
} else {
  const saved = available.find(item => item.id === params.get('case')) ?? available[0];
  if (saved) await openSaved(saved, requestedMinute || saved.minute);
  else status(savedError ? 'Saved cases could not be loaded.' : 'Enter a pool address to inspect live swaps.');
}

ui['reading-pool'].remove();
if(params.has('range') && /^[0-9]$/.test(params.get('range')) && candle) {
  saleRange=Number(params.get('range'));
  ui['near-only'].checked=false;
  renderReceipt();updateLink();
}
setupTools(()=>coverage?.trades.length ? {title:ui.pair.textContent,summary:ui['sale-title'].textContent,minute:candle[0],href:currentRoute()} : null);
let todayPool, todayEnd;
async function dailyFinding(row, at){
  todayPool=row?.pool;
  todayEnd=Math.floor(at/60000)*60;
  const label=ui['today-note'];
  if(!row){label.textContent='No trending pools reported.';return;}
  const prefix=row.name+' · '+new Date(at).toISOString().slice(0,16).replace('T',' ')+' UTC · ';
  label.textContent=prefix+'Checking the last hour…';
  const query={pool:row.pool,minutes:60,end:todayEnd};
  try{
    const data=await json(urlFor('/api/series',query));
    const peak=choosePeak(data.candles);
    const receipt=await json(urlFor('/api/trades',{...query,minute:peak[0]}));
    const result=summarize(peak,receipt.trades,5,receipt.complete);
    if(todayEnd!==query.end || todayPool!==row.pool)return;
    label.textContent=prefix+(result.share===null ? (receipt.complete?'No sells observed in the peak minute.':'Partial trade history. Share unavailable.') :
      money(result.sold)+' of '+money(result.total)+' sold within 5% of the hourly high during its peak minute.');
  }catch(error){
    if(todayPool===row.pool) label.textContent=prefix+'Peak analysis unavailable. '+error.message;
  }
}
ui.today.onclick=async()=>{
  if (!todayPool) return browseMarkets();
  ui.today.disabled=true;
  ui['today-note'].textContent='Reading the highest minute in the last hour…';
  const pool=todayPool;
  await openLive(pool,todayEnd);
  ui.today.disabled=false;
  ui['today-note'].textContent=series?.pool===pool && coverage ? ui['case-context'].textContent : 'Could not load a complete observation. Try another pool.';
};
let step=0;
const tourSteps=[
  ['.desk-heading','Compare the spike with dollars sold near the high.'],
  ['#presets','Switch from 5% to 10% to test the cutoff.'],
  ['.compare','Pin a minute and choose another pool to compare.'],
  ['.tape-card','Check signatures in Solana Explorer.'],
  ['.receipt-actions','Save this observation or copy the sourced summary.']
];
function advanceTour(){
  if(step>=tourSteps.length){ui['tour-step'].hidden=true;return;}
  const [selector,message]=tourSteps[step++];
  ui['tour-text'].textContent=step+'/5 · '+message;
  ui.advance.textContent=step===5?'Finish':'Next';
  document.querySelector(selector).scrollIntoView({block:'center'});
}
ui.tour.onclick=async()=>{
  step=0;
  if(!candle&&todayPool) await ui.today.onclick();
  if(!candle) return browseMarkets();
  ui['tour-step'].hidden=false;advanceTour();
};
ui.advance.onclick=advanceTour;
if(initialHash==='#walkthrough')ui.tour.click();
if(initialHash==='#guide-open')ui['help-open'].click();
if(initialHash==='#my-profile')ui['profile-open'].click();
if(initialHash==='#tape-title')ui['tape-title'].scrollIntoView();
ui['end-tour'].onclick=()=>{ui['tour-step'].hidden=true;};
const marketBoard = document.getElementById('feed-rows');
const feedState = document.getElementById('feed-state');
let feedRequested = 0, feedBusy = false, feedTime = '';
function showPulse(rows,at) {
  const events=marketEvents(rows);
  const host=ui['pulse-events'], focus=document.activeElement?.dataset.eventPool;
  const label=({move,burst})=>[
    move!==null && (move>0?'+':'')+move.toFixed(2)+'%',
    burst!==null && burst.toFixed(1)+'× volume'
  ].filter(Boolean).join(' · ');
  const observed=rows.filter(m=>Number.isFinite(m.move5) ||
    (Number.isFinite(m.volume5)&&m.volume60>m.volume5)).length;
  ui['pulse-time'].textContent=new Date(at).toISOString().slice(11,16)+' UTC';
  ui['pulse-head'].textContent=events.length
    ? '5m · '+events[0].market.name+' · '+label(events[0])+(events.length>1?' · '+(events.length-1)+' more':'')
    : observed?'5m · No unusual moves':'5m data unavailable';
  ui['pulse-state'].textContent=observed+' of '+rows.length+' pools with usable data · '+events.length+' flagged';
  host.replaceChildren(...events.map(event=>{
    const {market,move}=event;
    const item=node('button');
    item.type='button';
    item.dataset.eventPool=market.pool;
    const name=node('strong',market.name);
    identify(name,market);
    const metric=node('b',label(event));
    metric.className=move<0?'negative':'positive';
    item.append(name,metric,node('span',market.dex+(market.volume5>=0&&market.volume5!=null?' · '+money(market.volume5)+' in 5m':'')),node('span','Inspect peak →'));
    item.onclick=async()=>{
      resetSearch();
      ui.pool.value=market.pool;
      ui.end.value='';
      item.disabled=true;
      ui['pulse-state'].textContent='Checking closed candles for '+market.name+'…';
      await openLive(market.pool,Math.floor(at/60000)*60,'recent');
      item.disabled=false;
      if(ui.pool.value!==market.pool)return;
      if(!ui.status.hidden){ui['pulse-state'].textContent='Unable to load '+market.name;return;}
      if(series?.pool!==market.pool || activeCase)return;
      ui['pulse-state'].textContent='Inspected '+market.name+' · '+shortTime(candle[0])+' UTC';
      ui.pulse.open=false;
      ui['case-stamp'].scrollIntoView({block:'start'});
      (ui['verify-claim'].hidden?ui['choose-market']:ui['verify-claim']).focus({preventScroll:true});
    };
    return item;
  }));
  if(focus)([...host.children].find(el=>el.dataset.eventPool===focus)||ui.pulse.querySelector('summary')).focus({preventScroll:true});
}
ui['wire-next'].onclick=()=>{
  const wire=ui['wire-quotes'];
  wire.scrollTo({left:wire.scrollLeft+wire.clientWidth>=wire.scrollWidth-3?0:wire.scrollLeft+wire.clientWidth+4,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
};
new ResizeObserver(()=>{const w=ui['wire-quotes'];ui['wire-next'].hidden=w.scrollWidth<=w.clientWidth+1;}).observe(ui['wire-quotes']);
async function refreshFeed() {
  if (document.hidden || feedBusy || Date.now() - feedRequested < 60000) return;
  feedRequested = Date.now();
  feedBusy = true;
  try {
    const {rows, at} = await json('/api/trending');
    showPulse(rows,at);
    void dailyFinding(rows[0],at);
    recordVisit(rows,at);
    const focused = document.activeElement?.dataset.pool;
    const entries = rows.map(market => {
      const row = node('button');
      row.type = 'button';
      row.dataset.pool = market.pool;
      row.title = 'Inspect ' + market.name + ' on ' + market.dex;
      const change = node('b', market.change == null ? '—' :
        (market.change > 0 ? '+' : '') + market.change.toFixed(2) + '%');
      change.className = market.change < 0 ? 'down' : market.change > 0 ? 'up' : '';
      row.append(node('small',market.dex), node('strong',market.name),
        node('span',market.price == null ? '—' : price(market.price)), change);
      identify(row.querySelector('strong'),market);
      exchange(row.querySelector('small'),market.dex);
      row.onclick = async () => {
        resetSearch();
        ui.pool.value = market.pool;
        ui.end.value = '';
        await openLive(market.pool);
        if (ui.pool.value === market.pool) {
          const destination = document.getElementById(ui.status.hidden ? 'workspace' : 'status');
          destination.scrollIntoView({block:'start'});
        }
      };
      return row;
    });
    const wire=ui['wire-quotes'];
    const wireLeft=wire.scrollLeft;
    const previousFocus=document.activeElement?.dataset.wire;
    const previous=new Map([...wire.children].map(el=>[el.dataset.wire,Number(el.dataset.price)]));
    wire.replaceChildren(...rows.map((market,i)=>{
      const button=node('button');button.type='button';button.dataset.wire=market.pool;
      button.append(node('strong',market.name),node('span',market.change==null?'—':(market.change>0?'+':'')+market.change.toFixed(1)+'%'));
      button.lastChild.className=market.change>0?'up':market.change<0?'down':'';
      identify(button.querySelector('strong'),market);
      button.dataset.price=market.price??'';
      const last=previous.get(market.pool);
      if(last&&market.price&&market.price!==last)button.classList.add(market.price>last?'tick-rise':'tick-fall');
      button.title='24h price change · Open '+market.name;button.onclick=entries[i].onclick;
      return button;
    }));
    wire.scrollLeft=wireLeft;
    ui['wire-next'].hidden=wire.scrollWidth<=wire.clientWidth+1;
    if(previousFocus) [...wire.children].find(b=>b.dataset.wire===previousFocus)?.focus({preventScroll:true});
    marketBoard.replaceChildren(...entries);
    entries.find(row => row.dataset.pool === focused)?.focus({preventScroll:true});
    feedTime = new Date(at).toISOString().slice(11,19) + ' UTC';
    feedState.textContent = rows.length ? 'Updated ' + feedTime + ' · every minute' : 'No trending pools reported';
  } catch {
    ui['pulse-head'].textContent='Feed unavailable · retrying';
    ui['pulse-time'].textContent='';
    ui['pulse-events'].replaceChildren();
    ui['pulse-state'].textContent='No current observations. Retrying in one minute.';
    ui['today-note'].textContent='Trending data unavailable. Archived observations remain available.';
    if (!feedTime) ui['wire-quotes'].textContent='Quotes unavailable · retrying';
    else ui['wire-all'].title='Last updated '+feedTime;
    feedState.textContent = (feedTime ? 'Last update ' + feedTime : 'Feed unavailable') + ' · retrying in 1 min';
  } finally { feedBusy = false; }
}
refreshFeed();
setInterval(refreshFeed, 60000);
ui.pulse.addEventListener('toggle',()=>{if(ui.pulse.open)refreshFeed();});
document.addEventListener('visibilitychange', refreshFeed);

fetch('/api/weekly').then(async response => {
  if (!response.ok) return;
  const report = await response.json();
  const leader = report.groups[0];
  ui['weekly-preview'].textContent = leader.name + ' ' + (leader.delta >= 0 ? '+' : '') + leader.delta.toFixed(2) + ' pp in basket share · ' + new Date(report.end).toISOString().slice(0,10) + ' ↗';
}).catch(() => {});
