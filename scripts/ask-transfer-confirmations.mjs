import {readFile, writeFile, rename} from 'node:fs/promises';

const defaultPath=new URL('../private-data/ask-job-transfer-confirmations-2026.json',import.meta.url);
let writeQueue=Promise.resolve();

export async function readTransferConfirmations(path=defaultPath){
 try{
  const value=JSON.parse(await readFile(path,'utf8'));
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 }catch(error){
  if(error.code==='ENOENT')return {};
  throw error;
 }
}

export function validateTransferConfirmation(input,events){
 const nik=String(input?.nik||'').trim();
 const month=String(input?.month||'').trim();
 const decision=String(input?.decision||'').trim();
 const confirmedBy=String(input?.confirmedBy||'').trim();
 const reason=String(input?.reason||'').trim();
 const event=events.find(row=>row.nik===nik&&(row.id||'')===(input.eventId||''));
 if(!event||!/^2026-(0[1-9]|1[01])$/.test(month)||!['include','exclude'].includes(decision)||
    confirmedBy.length<2||confirmedBy.length>100||reason.length<3||reason.length>500)return null;
 return {nik,month,decision,reason,confirmedBy,...(event.id?{eventId:event.id,targetJob:event.currentJob}:{}),confirmedAt:new Date().toISOString()};
}

export function saveTransferConfirmation(input,events,path=defaultPath){
 const record=validateTransferConfirmation(input,events);
 if(!record)return Promise.resolve(null);
 const task=writeQueue.then(async()=>{
  const records=await readTransferConfirmations(path);
  records[`${record.nik}|${record.month}`]=record;
  const temporary=new URL(path.href+'.tmp');
  await writeFile(temporary,JSON.stringify(records,null,2)+'\n',{mode:0o600});
  await rename(temporary,path);
  return record;
 });
 writeQueue=task.catch(()=>{});
 return task;
}

export function deleteTransferConfirmation(input,path=defaultPath){
 const nik=String(input?.nik||'').trim(),month=String(input?.month||'').trim();
 if(!nik||!/^2026-(0[1-9]|1[01])$/.test(month))return Promise.resolve(false);
 const task=writeQueue.then(async()=>{
  const records=await readTransferConfirmations(path),key=`${nik}|${month}`;
  if(!records[key])return false;
  delete records[key];
  const temporary=new URL(path.href+'.tmp');
  await writeFile(temporary,JSON.stringify(records,null,2)+'\n',{mode:0o600});
  await rename(temporary,path);
  return true;
 });
 writeQueue=task.catch(()=>{});
 return task;
}
