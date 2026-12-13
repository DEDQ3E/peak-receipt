import './buttons.js';
async function check(){
  const health=document.querySelector('#health');
  try{
    const response=await fetch('/api/trending');
    const feed=await response.json();
    const status=await (await fetch('/api/status')).json();
    health.textContent=(response.ok ? feed.rows.length+' pools · last feed '+new Date(feed.at).toISOString() : 'Feed unavailable · '+feed.error)+
      ' · '+status.minuteCalls+' upstream attempts in 60s · '+status.totalCalls+' since start.';
  }catch(error){health.textContent='Service unavailable. '+error.message;}
}
document.querySelector('#check').onclick=check;
check();
