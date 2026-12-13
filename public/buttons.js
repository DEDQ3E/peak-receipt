const paths={
  bin:'M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
  exit:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  image:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M16 8h.1',
  arrows:'M3 8h17l-5-5M21 16H4l5 5',
  pages:'M4 3h16v18H4zM4 8h16m-12 5h8m-8 4h5',
  time:'M12 3a9 9 0 1 1-9 9 9 9 0 0 1 9-9zm0 4v6l4 2',
  plus:'M4 12h16M12 4v16',
  theme:'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18m0 0v18m4-14v10m3-7v4',
  embed:'m7 7-5 5 5 5m10-10 5 5-5 5m-4-13-3 16',

  save:'M6 3.5h12v17l-6-4-6 4z',
  star:'m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z',
  link:'m9 15 6-6m-5-2 2-2a5 5 0 0 1 7 7l-2 2m-3 3-2 2a5 5 0 0 1-7-7l2-2',
  play:'M7 4v16l13-8Z',pause:'M8 5v14m8-14v14',
  expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  fold:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  export:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  target:'M3 17 10 5l5 8 2-3 4 7H3Zm4-7h6',
  copy:'M9 9h11v12H9zM5 16H3V3h11v2',
  share:'M12 14V3m-5 5 5-5 5 5M6 11H4v10h16V11h-2',
  pin:'m10 5 9 9m-6-12 9 9m-10-7-6 7H3l10 10v-3l7-6M3 21l5-5',
  scan:'M4 19V9m5 10V4m5 15v-7m5 7V7',
  book:'M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4zM12 6v15',
  reset:'M4 11a8 8 0 1 1 2 7M4 5v6h6',
  wallet:'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m0 4h-5v4h5'
};
const names={'#copy-mint':'copy','#copy-wallet':'copy','#clear-date':'time','#example-wallet':'wallet','#more-assets':'plus','#my-export':'export','#erase':'bin','#logout':'exit','#import-device':'copy','#more':'plus','#latest':'time','#export':'image','#compare-market':'arrows','#return-case':'reset','#check':'reset','.weekly-page #theme':'theme','#copy':'copy','#thread':'pages','#link':'link','#image':'image','#embed':'embed','#reset-filters':'reset','#retry-trades':'reset','#retry-market':'reset','#watch':'star','#save-report':'save','#share-link':'link','#studio':'share','#pin':'pin','#peak':'target','#csv':'export','#copy-view':'link','#reload':'reset','#play':'play','#chart-play':'play','#full-view':'expand','#card-png':'export','#card-copy':'copy','#download-trades':'export','#fit-price':'reset','#login':'wallet','#brief-copy':'copy','nav a[href="/scanner"]':'scan','nav a[href="/research"]':'book'};
for(const [q,kind] of Object.entries(names)){
  const el=document.querySelector(q);
  if(!el)continue;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const path=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  svg.classList.add('glyph');svg.append(path);
  const draw=()=>{
    if(!svg.isConnected)el.prepend(svg);
    const on=el.getAttribute('aria-pressed')==='true';
    path.setAttribute('d',paths[on&&kind==='play'?'pause':on&&kind==='expand'?'fold':kind]);
  };
  draw();new MutationObserver(draw).observe(el,{childList:true,attributeFilter:['aria-pressed']});
}

for(const input of document.querySelectorAll('input[type=range]')){
  function sync(){
    input.style.setProperty('--progress',100*(Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min))+'%');
  }
  input.addEventListener('input',sync);
  sync();
  input.closest('.plot-sizing')?.querySelector('button')?.addEventListener('click',()=>queueMicrotask(sync));
}
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  const popover=document.querySelector('#pair-detail[open]');
  if(popover&&!document.querySelector('dialog[open]')){
    popover.open=false;
    popover.querySelector('summary').focus();
    e.stopImmediatePropagation();
  }
},true);
document.addEventListener('pointerdown',event=>{
  const popover=document.querySelector('#pair-detail[open]');
  if(popover&&!popover.contains(event.target))popover.open=false;
});

// Interaction feedback is independent of request timing and chart updates.
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const playing=new Set();
function feedback(element,frames,duration){
  const animation=element.animate(frames,{duration,easing:'cubic-bezier(.2,.72,.24,1)'});
  playing.add(animation);
  animation.oncancel=animation.onfinish=()=>playing.delete(animation);
}
reduceMotion.addEventListener('change',()=>{
  if(reduceMotion.matches)for(const effect of playing)effect.cancel();
});
document.addEventListener('click',event=>{
  if(reduceMotion.matches || event.button!==0)return;
  const target=event.target.closest('button:enabled,summary,nav a,#sort label span');
  if(!target || target.closest('#sell-bars') || target.getAttribute('aria-disabled')==='true')return;
  const scale=target.offsetWidth>200?'.992':'.966';
  feedback(target,[{scale,translate:'0 1px'},{scale:'1',translate:'0 0'}],175);
},true);

// Position the indicator from layout coordinates so finger presses and page scroll never move it.
for(const group of document.querySelectorAll('.view-switch,.period,.profile-index,#sort')){
  const current=()=>group.querySelector('button[aria-pressed=true],button[data-current],label:has(input:checked)');
  let last;
  const place=()=>{
    const active=current();
    if(!active?.offsetWidth){
      group.removeAttribute('data-indicator');
      last=null;
      return;
    }
    const x=active.offsetLeft,y=active.offsetTop+active.offsetHeight-2;
    const width=active.offsetWidth;
    if(last && last.active===active && last.x===x && last.y===y && last.width===width)return;
    group.toggleAttribute('data-slide',Boolean(last && last.active!==active && last.y===y));
    group.style.setProperty('--tab-x',x+'px');
    group.style.setProperty('--tab-y',y+'px');
    group.style.setProperty('--tab-width',width+'px');
    group.setAttribute('data-indicator','');
    last={active,x,y,width};
  };
  new MutationObserver(place).observe(group,{subtree:true,attributeFilter:['aria-pressed','data-current']});
  group.addEventListener('change',place);
  const sizes=new ResizeObserver(place);
  sizes.observe(group);
  for(const item of group.querySelectorAll('button,label'))sizes.observe(item);
  place();
}
