import {readFile,writeFile,rename} from 'node:fs/promises';

const defaultPath=new URL('../private-data/ask-location-transfer-confirmations-2026.json',import.meta.url);
let queue=Promise.resolve();

export async function readLocationConfirmations(path=defaultPath){
 try{
  const value=JSON.parse(await readFile(path,'utf8'));
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 }catch(error){if(error.code==='ENOENT')return {};throw error}
}

export function saveLocationConfirmation(input,events,path=defaultPath){
 const id=String(input?.id||'').trim(),decision=String(input?.decision||'').trim();
 const confirmedBy=String(input?.confirmedBy||'').trim(),note=String(input?.note||'').trim();
 if(!events.some(row=>row.id===id)||!['move','no_move'].includes(decision)||confirmedBy.length<2||confirmedBy.length>100||note.length>500)return Promise.resolve(null);
 const location=events.find(row=>row.id===id)?.askMismatchMonths;
 const month=decision==='move'?String(input.month||'').trim():'';
 if(location&&decision==='move'&&!/^2026-(0[1-9]|1[01])$/.test(month))return Promise.resolve(null);
 const record={id,decision,confirmedBy,note,confirmedAt:new Date().toISOString(),...(location?{month}:{})};
 const task=queue.then(async()=>{
  const values=await readLocationConfirmations(path);
  values[id]=record;
  const temporary=new URL(path.href+'.tmp');
  await writeFile(temporary,JSON.stringify(values,null,2)+'\n',{mode:0o600});
  await rename(temporary,path);
  return record;
 });
 queue=task.catch(()=>{});
 return task;
}
