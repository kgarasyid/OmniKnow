import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir,copyFile,stat} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url),out=new URL('deployment-data/',root);
await mkdir(out,{recursive:true});
const run=async(script,args)=>{
 const {stdout}=await promisify(execFile)('python3',['-B',fileURLToPath(new URL(script,import.meta.url)),...args],{timeout:180000,maxBuffer:64*1024*1024});
 JSON.parse(stdout);return stdout;
};
const path=name=>fileURLToPath(new URL('private-data/'+name+'/',root));
const fullAsk=path('ask-raw-2026');
const askSource=await stat(fullAsk).then(info=>info.isDirectory(),()=>false)?fullAsk:path('ask');
const ask=await run('read-ask-summary.py',[askSource,'--details']);
await writeFile(new URL('ask.json.gz',out),gzipSync(ask));
if(!process.argv.includes('--ask-only')){
 const learning=await run('read-local-learning.py',[path('training'),path('tryout'),askSource]);
 await writeFile(new URL('learning.json.gz',out),gzipSync(learning));
 for(const name of ['grapari-units','grapari-locations']){
  const bytes=await readFile(new URL('private-data/'+name+'.json',root));JSON.parse(bytes);
  await writeFile(new URL(name+'.json.gz',out),gzipSync(bytes));
 }
 await copyFile(new URL('private-data/call-center-training-slide.png',root),new URL('call-center-training-slide.png',out));
}
console.log('Prepared '+(process.argv.includes('--ask-only')?'ASK':'reporting')+' snapshots from local sources. Raw workbooks remain excluded.');
