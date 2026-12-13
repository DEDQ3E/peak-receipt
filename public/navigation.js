const brand='<a class="brand" href="/" aria-label="Peak Receipt home"><svg class="peak-mark" width="38" height="32" fill="none" viewBox="0 0 42 32" aria-hidden="true"><path fill="currentColor" d="M1 28 15 5h7L8 28zM12 28 27 3h7L19 28z"/><path fill="var(--trace)" d="m23 28 10-17 8 17h-7l-2-5-2.8 5Z"/></svg>Peak Receipt</a>';
const marks={
  Markets:'M3 19V5m0 14h18M6 15l4-5 4 2 6-7',
  Scanner:'M4 19V9m5 10V4m5 15v-7m5 7V7',
  Research:'M3 5c4-1 7 0 9 2 3-2 6-3 9-2v13c-4-1-7 0-9 2-3-2-6-3-9-2zM12 7v13',
  Weekly:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 17v-2m4 2v-4m4 4v-3',
  Method:'M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h3',
  Trades:'M2 12h5l3-8 4 16 3-8h5',
  Tour:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 8l-2.5 5.5L8 16l2.5-5.5Z',
  Guide:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9 9a3 3 0 1 1 4.5 2.6C12.4 12.2 12 13 12 14m0 3h.01',
  Daily:'M5 4h16v15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9h2m2-5v15a2 2 0 0 1-2 2M10 8h8m-8 4h3m-3 4h3m3-4h2v4h-2Z',
  Profile:'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM4.5 20c0-4.1 3.2-6.5 7.5-6.5s7.5 2.4 7.5 6.5'
};
function icon(label){
  return '<svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+marks[label.split(' ')[0]]+'"/></svg>';
}

// Render before the first paint. Only fixed routes below can become links.
export function masthead(route,archive=false){
  const home=route==='/';
  const base=archive?'https://peak-receipt.onrender.com':'';
  const url=path=>archive&&path==='/research'?'./':archive&&path==='/method'?'./method.html':base+path;
  const section=(path,label)=>{
    const current=route===path?' aria-current="page"':'';
    const market=path==='/'&&home;
    const attr=market?' id="nav-markets" aria-haspopup="dialog"':'';
    return '<a href="'+(market?'#live-markets':url(path))+'"'+attr+current+'>'+icon(label)+'<span>'+label.replace(' report','<span class="long-label"> report</span>')+'</span></a>';
  };
  const sections=[['/','Markets'],['/scanner','Scanner'],['/research','Research'],['/weekly','Weekly report'],['/method','Method']];
  const action=(id,label,hash,dialog=false)=>{
    const content=icon(label)+'<span>'+label+'</span>';
    return home?'<button type="button" id="'+id+'"'+(dialog?' aria-haspopup="dialog"':'')+' title="'+label+'">'+content+'</button>':
      '<a href="'+base+'/#'+hash+'" title="'+label+'">'+content+'</a>';
  };
  const profile=icon('Profile')+'My profile';
  return '<header class="masthead"><div class="shell masthead-inner">'+brand.replace('href="/"','href="'+base+'/"')+
    '<nav aria-label="Sections">'+sections.map(([path,label])=>section(path,label)).join('')+'</nav>'+
    '<nav aria-label="Tools"><a title="Trades" href="'+(home?'':base+'/')+'#tape-title">'+icon('Trades')+'<span>Trades</span></a>'+
    action('tour','Tour','walkthrough')+action('help-open','Guide','guide-open',true)+
    '<a title="Daily brief" href="'+base+'/scanner?brief=1">'+icon('Daily')+'<span>Daily brief</span></a></nav>'+
    (home?'<button type="button" id="profile-open" aria-haspopup="dialog" aria-label="My profile">'+profile+'</button>':
      '<a id="profile-open" aria-label="My profile" href="'+base+'/#my-profile">'+profile+'</a>')+
    '</div></header>';
}
