import {catalog,marks} from './catalog.js';
const known=new Map();
const ns='http://www.w3.org/2000/svg';
const iconSource=id=>marks[id]?new URL('./marks/'+marks[id].file,import.meta.url).href:null;
const remote=url=>/^https:\/\/(?:assets\.geckoterminal\.com|coin-images\.coingecko\.com|assets\.coingecko\.com)\//.test(url)?url:null;
export function localLogo(container){
  const img=container.querySelector('img');
  return img?.naturalWidth&&(new URL(img.src).origin===location.origin||img.crossOrigin==='anonymous')?img:null;
}
export function remember(market){
  if(!market.pool||!market.mint)return;
  const old=known.get(market.pool);
  known.set(market.pool,{mint:market.mint,image:remote(market.image)||old?.image,dex:market.dex||old?.dex});
}
function stamp(src,name,kind){
  const spot=document.createElement('span');
  spot.className='emblem '+kind;
  spot.setAttribute('aria-hidden','true');
  spot.textContent=Array.from((name||'?').replace(/^[\s$]+/,'').toUpperCase())[0]||'?';
  if(src){
    const img=new Image();
    img.alt='';img.decoding='async';img.referrerPolicy='no-referrer';
    img.addEventListener('load',()=>spot.replaceChildren(img),{once:true});
    img.src=src;
  }
  return spot;
}
export function identify(el,item){
  if(!el)return;
  remember(item);
  const local=catalog[item.pool]||{},meta=known.get(item.pool)||{};
  const mint=item.mint||item.base||meta.mint||local.mint;
  const src=iconSource(mint)||(mint===meta.mint&&meta.image);
  const name=item.name||item.symbol||item.label||el.textContent;
  const title=[name, item.dex||meta.dex||local.dex, mint&&'Mint '+mint, item.pool&&'Pool '+item.pool].filter(Boolean).join('\n');
  el.querySelector(':scope > .emblem')?.remove();
  el.classList.add('identified');
  el.prepend(stamp(src,name,'token-mark'));
  el.title=title;
}
export function exchange(el,name){
  if(!el||!name)return;
  const key=name.toLowerCase().replace('pump.fun','pumpfun').split('-')[0];
  const src=iconSource(key);
  if(src)el.prepend(stamp(src,name,'dex-mark'));
}
export function trace(series,label){
  const points=series.filter(p=>Number.isFinite(p[1]));
  if(points.length<2)return null;
  const values=points.map(p=>p[1]),min=Math.min(...values),max=Math.max(...values);
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('class','mini-trace');
  svg.setAttribute('viewBox','0 0 84 26');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label',label);
  const title=document.createElementNS(ns,'title');title.textContent=label;svg.append(title);
  const line=document.createElementNS(ns,'path');
  const end=points.at(-1),start=points[0];
  line.setAttribute('d',points.map(([x,y],i)=>(i?'L':'M')+(2+80*(x-start[0])/(end[0]-start[0]||1)).toFixed(2)+' '+(max===min?13:23-(y-min)*20/(max-min)).toFixed(2)).join(' '));
  line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','1.75');line.setAttribute('fill','none');line.setAttribute('stroke-linejoin','round');
  svg.classList.add(end[1]>=start[1]?'up':'down');
  svg.append(line);return svg;
}
export function avatar(node,key){
  node.replaceChildren();
  if(!key){node.textContent='PR';return;}
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 7 7');
  let hash=2166136261;
  for(const c of key)hash=Math.imul(hash^c.charCodeAt(0),16777619);
  for(let i=0;i<15;i++)if(hash&(1<<i)){
    for(const x of new Set([1+i%3,5-i%3])){
      const rect=document.createElementNS(ns,'rect');
      for(const [attr,value] of Object.entries({x,y:1+Math.floor(i/3),width:1,height:1,fill:'#10202a'}))rect.setAttribute(attr,String(value));
      svg.append(rect);
    }
  }
  node.append(svg);
}
