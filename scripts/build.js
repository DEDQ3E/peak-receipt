import {cpSync, mkdirSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const pattern=/CG-[A-Za-z0-9_-]{18,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|COINGECKO_API_KEY[ \t]*=[ \t]*\S{8,}/;
const scan=(name,data)=>{if(pattern.test(data)) throw Error('Possible secret in '+name);};
const history=git('rev-list','--all').split('\n');
for(const rev of history){
  for(const name of git('ls-tree','-r','--name-only',rev).split('\n')){
    scan(name,execFileSync('git',['show',rev+':'+name],{maxBuffer:30000000}).toString());
  }
}
function inspect(dir){
  for(const item of readdirSync(dir,{withFileTypes:true})){
    if(['node_modules','.git'].includes(item.name)) continue;
    const name=dir+'/'+item.name;
    if(item.isDirectory()) inspect(name);
    else if(!item.name.includes('.sqlite') && item.name!=='.env') scan(name,readFileSync(name,'utf8'));
  }
}
rmSync('dist',{recursive:true,force:true});
mkdirSync('dist');
for(const file of ['public','server.js','profile.js','coingecko.js','weekly.js','social.js','package.json','package-lock.json','wallet-standard.LICENSE']) cpSync(file,'dist/'+file,{recursive:true});
inspect('.');
console.log('Production files staged. Secret scan: workspace, dist and '+history.length+' Git revisions.');

