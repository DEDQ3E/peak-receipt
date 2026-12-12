import {Resvg} from '@resvg/resvg-js';
import {money,utcMinute} from './public/charts.js';

export function renderCard(series,minute,result,band) {
  const name=(series.symbol+' / '+series.quote).replace(/[<>&"']/g,'').slice(0,39);
  const title=!result.complete&&!result.sold?'Incomplete trade history':result.swapCount ? (result.complete?'':'At least ')+money(result.sold)+' sold near the high' : 'No observed swaps';
  const lines=[
    [74,28,'#56e4c1','PEAK RECEIPT   /   SOLANA'],
    [175,46,'#e9f0f3',name],
    [235,30,'#a9bbc8',utcMinute(minute)],
    [355,57,'#56e4c1',title.replaceAll('<','&lt;')],
    [425,28,'#e9f0f3','Threshold: '+band+'% below the minute high. '+result.count+' observed sell legs.'],
    [567,26,'#a9bbc8','Source: GeckoTerminal via CoinGecko API']
  ];
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#10171e"/>'+
    lines.map(([y,size,color,value])=>'<text x="54" y="'+y+'" font-size="'+size+'" fill="'+color+'">'+value+'</text>').join('')+'</svg>';
  return new Resvg(svg,{font:{defaultFontFamily:process.platform==='win32'?'Segoe UI':'DejaVu Sans'}}).render().asPng();
}
