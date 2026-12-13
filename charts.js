import { MINUTE } from './analysis.js';

const lightMode=()=>typeof document!=='undefined'&&document.documentElement.classList.contains('light');
const axisFont = '12px PlexMono, Consolas, monospace';
const utc = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' });
export const shortTime = timestamp => utc.format(timestamp * 1000);

export const dateTime = timestamp => new Date(timestamp * 1000).toISOString();
export const utcMinute = timestamp => dateTime(timestamp).slice(0, 16).replace('T', ' ') + ' UTC';

export function money(value) {
  if (value > 0 && value < 0.01) return '<$0.01';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

export function price(value) {
  if (value > 0 && value < 0.00000001) return '$' + value.toExponential(3);
  return '$' + value.toLocaleString('en-US', { maximumSignificantDigits: 6 });
}

export function canvasContext(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

function line(ctx, color, x1, y1, x2, y2, width = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

export function priceAxis(low, high, zoomed=false) {
  const scale = high < .001 ? 10 ** (3 * Math.floor(Math.log10(Math.max(high, 1e-18)) / 3)) : 1;
  const span = Math.max(high - low, zoomed?0:high * .015, 1e-18);
  const target = span / scale / 3.5;
  const order = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 2.5, 5, 10].find(n => n * order >= target) * order;
  const min = Math.max(0, Math.floor(low / scale / step) * step);
  const max = Math.max(min + step, Math.ceil(high / scale / step) * step);
  const ticks = Array.from({length: Math.round((max - min) / step) + 1}, (_, i) => min + i * step);
  const unit = ({ '0.000001': 'µUSD', '1e-9': 'nUSD', '1e-12': 'pUSD' })[scale]
    ?? (scale === 1 ? 'USD' : 'USD × 10^' + Math.round(Math.log10(scale)));
  const digits = Math.max(0, -Math.floor(Math.log10(step)) + (step / order === 2.5 ? 1 : 0));
  return { scale, min, max, unit, ticks, label: value => value.toLocaleString('en-US', {maximumFractionDigits: Math.min(20,digits)}) };
}

export function secondBins(trades, minute, near = new Set()) {
  const bins = Array.from({length: MINUTE}, (_, second) => ({
    second, buy: 0, sell: 0, buys: 0, sells: 0, near: 0, prices: [], median: null
  }));
  for (const trade of trades) {
    const bin = bins[Math.floor(trade.time - minute)];
    if (!bin) continue;
    bin[trade.side] += trade.usd;
    bin[trade.side === 'buy' ? 'buys' : 'sells']++;
    bin.prices.push(trade.price);
    if (near.has(trade.id)) bin.near++;
  }
  for (const bin of bins) {
    bin.prices.sort((a,b) => a-b);
    const n = bin.prices.length;
    if (n) bin.median = (bin.prices[(n-1)>>1] + bin.prices[n>>1]) / 2;
  }
  return bins;
}

export function groupCandles(rows, seconds) {
  const groups = [];
  for (const [time,open,high,low,close,volume] of rows) {
    const start = Math.floor(time/seconds)*seconds;
    const previous = groups.at(-1);
    if (previous?.[0] === start) {
      previous[2] = Math.max(previous[2],high);
      previous[3] = Math.min(previous[3],low);
      previous[4] = close;
      previous[5] += volume;
    } else groups.push([start,open,high,low,close,volume]);
  }
  return groups;
}

export function drawPrice(ctx, width, height, series, candle, band, trades, windowMode, interval, view) {
  const floor = candle[2] * (1 - band / 100);
  const rows = windowMode ? groupCandles(series.candles,interval) : [];
  const values = windowMode ? rows.flatMap(row => [row[2], row[3]]) : trades.map(t => t.price);
  let low = Math.min(floor, candle[3]), high = candle[2];
  for (const value of values) { low = Math.min(low, value); high = Math.max(high, value); }
  const base = priceAxis(low,high);
  const baseLow = base.min*base.scale, span = (base.max-base.min)*base.scale;
  const priceLow = baseLow+view.y*span, priceSpan = view.h*span;
  const axis = priceAxis(priceLow,priceLow+priceSpan,true);
  ctx.font = axisFont;
  const left = Math.max(42, ...axis.ticks.map(t => ctx.measureText(axis.label(t)).width + 13));
  const right = width - 18, top = 28, bottom = height - 31;
  const volumeHeight=height>=230?Math.round(Math.min(52,height*.14)):0;
  const floorY=bottom-volumeHeight;
  const light=lightMode();
  const axisInk=light?'#364e60':'#a9becc',gridInk=light?'#cfdce3':'#23323e';
  const up=light?'#00715e':'#55dbb4',down=light?'#bb412c':'#ff896c';
  const origin = windowMode ? Math.floor(series.start/interval)*interval : candle[0];
  const duration = windowMode ? Math.ceil(series.end/interval)*interval-origin : MINUTE;
  const start = origin+duration*view.x, end = start+duration*view.w;
  const x = t => left + (t - start) / (end - start) * (right - left);
  const y = v => floorY - (v-priceLow)/priceSpan * (floorY-top);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = axisInk;
  ctx.fillText(axis.unit, 0, 10);
  for (const tick of axis.ticks) {
    const py = y(tick * axis.scale);
    if (py < top-.01 || py > floorY+.01) continue;
    line(ctx, gridInk, left, py, right, py);
    ctx.textAlign = 'right';
    ctx.fillText(axis.label(tick), left - 9, py);
  }
  let marker;
  const timeline=windowMode?null:secondBins(trades,candle[0]);
  const bars=windowMode?rows.map(r=>[r[0]+interval/2,r[5],r[4]>=r[1]]):timeline.map(b=>[candle[0]+b.second+.5,b.buy+b.sell,b.buy>=b.sell]);
  const visible=bars.filter(([t])=>t>=start&&t<end);
  if(volumeHeight){
    const peak=Math.max(0,...visible.map(r=>r[1]));
    const barWidth=Math.min(32,Math.max(1,(right-left)/(end-start)*(windowMode?interval:1)*.7));
    ctx.save();ctx.beginPath();ctx.rect(left,floorY,right-left,volumeHeight);ctx.clip();
    if(peak>0)for(const [t,value,positive] of visible){
      if(!value)continue;
      ctx.fillStyle=(positive?up:down)+'99';
      ctx.fillRect(x(t)-barWidth/2,bottom,barWidth,-Math.max(1,value/peak*(volumeHeight-7)));
    }
    ctx.restore();ctx.fillStyle=axisInk;ctx.textAlign='right';ctx.fillText('VOL',left-8,bottom-10);
  }
  ctx.save(); ctx.beginPath(); ctx.rect(left,top,right-left,floorY-top); ctx.clip();
  ctx.fillStyle = light?'#0067511a':'#56e4c126';
  ctx.fillRect(left, y(candle[2]), right - left, y(floor) - y(candle[2]));
  ctx.setLineDash([4,4]);
  line(ctx, up, left, y(floor), right, y(floor));
  ctx.setLineDash([]);
  if (windowMode) {
    const cell = x(start + interval) - left;
    const body = Math.max(.5, Math.min(32, cell * .7));
    for (const [t, open, hi, lo, close] of rows) {
        if(t+interval<start || t>end)continue;
      const px = x(t + interval / 2);
      const color = close>=open?up:down;
      if(t<=candle[0]&&candle[0]<t+interval){
        ctx.fillStyle=light?'#3856891c':'#b1ceff1c';
        ctx.fillRect(px-cell/2,top,cell,floorY-top);
        line(ctx,axisInk,px-4,top+2,px+4,top+2,3);
      }
      line(ctx, color, px, y(hi), px, y(lo), 1.5);
      ctx.fillStyle = color;
      ctx.fillRect(px - body / 2, Math.min(y(open),y(close)), body, Math.max(2, Math.abs(y(open)-y(close))));
    }
  } else {
    const bins = timeline;
    const fill = ctx.createLinearGradient(0,top,0,bottom);
    fill.addColorStop(0,'#ff917461');
    fill.addColorStop(1,'#ff985d06');
    const observed = bins.filter(bin => bin.median !== null);
    if (observed.length) {
      const px = bin => x(candle[0] + bin.second + .5);
      const py = bin => y(bin.median);
      const first = observed[0], last = observed.at(-1);
      // One fill across the observed span. Dashed connectors mark unobserved intervals.
      ctx.beginPath();
      ctx.moveTo(px(first), floorY);
      for (const bin of observed) ctx.lineTo(px(bin), py(bin));
      ctx.lineTo(px(last), floorY);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      for (let i = 1; i < observed.length; i++) {
        const previous = observed[i-1], current = observed[i];
        const gap = current.second > previous.second + 1;
        ctx.setLineDash(gap ? [5,3] : []);
        line(ctx, gap ? axisInk : down, px(previous), py(previous), px(current), py(current), gap ? 1.65 : 2.4);
      }
      ctx.setLineDash([]);
      for (const bin of observed) {
        line(ctx,light?'#665aa3':'#b1b8ea',px(bin),y(bin.prices[0]),px(bin),y(bin.prices.at(-1)));
        line(ctx,down,px(bin)-2,py(bin),px(bin)+2,py(bin),2.5);
      }
      ctx.font = axisFont;
      if(px(last)>=left&&px(last)<=right&&py(last)>=top&&py(last)<=floorY)marker=[px(last),py(last)];
      ctx.fillStyle = axisInk;
      for (const [from,to] of [[left,px(first)], [px(last),right]]) {
        if (to-from > ctx.measureText('No swaps').width+20) {
          ctx.textAlign = 'center';
          ctx.fillText('No swaps',(from+to)/2,floorY-12);
        }
      }
    }
  }
  ctx.restore();
  if(marker){
    ctx.save();ctx.beginPath();ctx.arc(...marker,3.5,0,Math.PI*2);ctx.fillStyle=down;ctx.fill();
    ctx.beginPath();ctx.arc(...marker,6,0,Math.PI*2);ctx.strokeStyle=down+'88';ctx.lineWidth=1;ctx.stroke();ctx.restore();
  }
  const maxTicks = Math.max(2,Math.floor((right-left)/75));
  const steps = windowMode ? [60,120,300,600,900,1800,3600,7200,14400,21600,43200] : [1,2,5,10,15,30,60];
  const step = steps.find(s => s >= (end-start)/maxTicks) || steps.at(-1);
  ctx.fillStyle = axisInk;
  ctx.textAlign='right';
  const latest=windowMode?rows.filter(r=>r[0]<end&&r[0]+interval>start).at(-1)?.[4]:timeline.filter(r=>r.median!==null&&candle[0]+r.second+.5>=start&&candle[0]+r.second+.5<end).at(-1)?.median;
  if(latest!=null){
    const tag=(windowMode?'Close ':'Median ')+price(latest);
    if(ctx.measureText(tag).width<right-left-4)ctx.fillText(tag,right,10);
  }
  for(let t=Math.ceil(start/step)*step;t<=end;t+=step){
    ctx.textAlign = 'center';
    ctx.fillText(windowMode ? shortTime(t) : (t-origin)+'s',Math.max(left+14,Math.min(right-14,x(t))),bottom+18);
  }
  ctx.textAlign = 'left';
  return {left,right,top,bottom,floorY,start,end,y,rows,duration};
}

export function drawTape(ctx, width, height, minute, trades, near, clear = true, elapsed = MINUTE) {
  const light=!clear||lightMode();
  if (clear) ctx.clearRect(0, 0, width, height);
  const left = 44;
  const right = Math.max(left + 8, width - 18);
  const bins = secondBins(trades, minute, near);
  const max = Math.max(1,...bins.flatMap(bin => [bin.buy,bin.sell]));
  const cell = (right-left)/60;
  ctx.font = axisFont;
  ctx.textBaseline = 'middle';
  for (const [side, lane] of [['buy',height*.28],['sell',height*.60]]) {
    ctx.fillStyle = light?'#364e60':'#a9becc';
    ctx.fillText(side.toUpperCase(),3,lane);
    for (const bin of bins) {
      const px = left + bin.second * cell;
      const visible = bin.second < elapsed && bin[side === 'buy' ? 'buys' : 'sells'] > 0;
      const intensity = Math.sqrt(bin[side]/max);
      const color = light?(side==='buy'?'36,79,190':'190,65,21'):(side==='buy'?'151,174,255':'255,152,99');
      ctx.fillStyle = visible ? 'rgba('+color+','+(.32+.68*intensity)+')' : light?'#e1e9ee':'#262f3f';
      ctx.fillRect(px,lane-13,Math.max(.5,cell-1),26);
      if (visible && side === 'sell' && bin.near) {
        ctx.fillStyle = light?'#541e13':'#fff1cb';
        ctx.fillRect(px,lane+8,Math.max(.5,cell-1),4);
      }
    }
  }
  if (elapsed < MINUTE) {
    const px = left + elapsed*cell;
    line(ctx,light?'#863608':'#ffd3a6',px,height*.12,px,height*.75);
  }
  ctx.fillStyle = light?'#364e60':'#a9becc';
  for (let i = 0; i <= 4; i++) {
    const x = left + (right - left) * i / 4;
    ctx.fillText(i === 4 ? '+60s' : ':' + String(i * 15).padStart(2, '0'), x - (i === 4 ? 25 : 10), height - 13);
  }
}

export function drawReceiptCard(ctx, { series, candle, coverage, result, band, sourceUrl, logo = null }) {
  ctx.fillStyle = '#e3edf2';
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = '#171922';
  ctx.fillRect(0, 0, 1200, 70);
  ctx.fillStyle = '#56e4c1';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('PEAK RECEIPT / SOLANA', 42, 44);
  ctx.fillStyle = '#171922';
  ctx.font = 'bold 42px sans-serif';
  if(logo){
    ctx.save();ctx.beginPath();ctx.arc(67,114,25,0,Math.PI*2);ctx.clip();ctx.drawImage(logo,42,89,50,50);ctx.restore();
  }
  ctx.fillText(series.symbol + ' / ' + series.quote, logo?106:42, 130, logo?1036:1100);
  ctx.font = '21px monospace';
  ctx.fillText(utcMinute(candle[0]) + '  ·  1-minute candle', 42, 169);
  ctx.font = 'bold 76px sans-serif';
  ctx.fillText((result.complete ? '' : '≥ ') + money(result.sold) + ' sold', 42, 268, 1100);
  ctx.font = '23px sans-serif';
  ctx.fillText(result.count + ' observed sells at or above ' + price(result.floor) + ' (' + band + '% below the high)', 42, 310, 1100);
  ctx.save();
  ctx.translate(42, 338);
  drawTape(ctx, 1100, 142, candle[0], coverage.trades, result.near, false);
  ctx.restore();
  ctx.fillStyle = '#171922';
  ctx.font = '18px monospace';
  ctx.fillText('Pool ' + series.pool, 42, 526, 1110);
  ctx.fillText('Data by CoinGecko API · GeckoTerminal  ·  ' + (result.complete ? 'All trade pages returned' : 'Partial coverage'), 42, 563, 1110);
  ctx.font = '15px monospace';
  ctx.fillText(sourceUrl, 42, 594, 1110);
}

export function drawFlow(canvas, trades, minute) {
  const {ctx,width,height} = canvasContext(canvas);
  const bins = secondBins(trades, minute);
  const max = Math.max(1, ...bins.flatMap(bin => [bin.buy,bin.sell]));
  const left = 20, right = width - 20, center = height / 2;
  const cell = (right-left)/60;
  const extent = center-27;
  for (const side of ['buy','sell']) {
    const sign = side === 'buy' ? -1 : 1;
    const color = lightMode()?(side==='buy'?'#3058af':'#b74216'):(side==='buy'?'#9aafff':'#ffa46e');
    const gradient = ctx.createLinearGradient(0,center,0,center+sign*extent);
    gradient.addColorStop(0,color+'17'); gradient.addColorStop(1,color+'b5');
    ctx.beginPath(); ctx.moveTo(left,center);
    for (const bin of bins) {
      const py = center+sign*bin[side]/max*extent;
      ctx.lineTo(left+bin.second*cell,py);
      ctx.lineTo(left+(bin.second+1)*cell,py);
    }
    ctx.lineTo(right,center); ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    ctx.stroke(); ctx.closePath(); ctx.fillStyle = gradient; ctx.fill();
  }
  line(ctx,'#626371',left,center,right,center);
  ctx.font = axisFont;
  ctx.fillStyle = lightMode()?'#364e60':'#a9becc';
  ctx.fillText('BUY',left,16);
  ctx.fillText('SELL',left,height-9);
  ctx.textAlign = 'right';
  ctx.fillText(money(max) + ' / div',right,16);
  ctx.fillText('60s',right,height-9);
  ctx.textAlign = 'left';
}
