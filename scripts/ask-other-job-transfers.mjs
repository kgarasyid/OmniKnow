import {askJobMapping} from './ask-job-mapping.mjs';

const norm=value=>String(value??'').trim().toLocaleLowerCase('id').replace(/[_\s]+/g,' ');

export function buildOtherJobTransfers(askRows,siadData,confirmations={},legacyRows=[]){
 const legacyMonths=new Set(legacyRows.map(row=>`${row.nik}|${row.month}`));
 const askByNik=new Map();
 for(const row of askRows||[]){
  const nik=String(row.nik_siad||'').trim(),month=String(row.periode_date||'').slice(0,7);
  if(!nik||!/^2026-(0[1-9]|1[01])$/.test(month))continue;
  const months=askByNik.get(nik)||new Map();
  months.set(month,months.has(month)?null:row);
  askByNik.set(nik,months);
 }
 const byNik=new Map();
 for(const snapshot of [...(siadData?.snapshots||[])].sort((a,b)=>a.date.localeCompare(b.date))){
  const ambiguous=new Set(snapshot.ambiguousNiks||[]);
  for(const item of snapshot.rows||[]){
   if(!askByNik.has(item.nik)||ambiguous.has(item.nik))continue;
   const history=byNik.get(item.nik)||[];
   history.push({...item,date:snapshot.date,file:snapshot.file});
   byNik.set(item.nik,history);
  }
 }
 const result=[];
 for(const [nik,history] of byNik){
  const askMonths=askByNik.get(nik);
  const scoreHistory=Object.fromEntries([...askMonths].filter(([,row])=>row).map(([month,row])=>[month,row.skor_akhir]));
  for(let index=1;index<history.length;index++){
   const previous=history[index-1],current=history[index];
   if(!norm(previous.jobName)||!norm(current.jobName)||norm(previous.jobName)===norm(current.jobName))continue;
   const previousJob=askJobMapping(previous.unitType,previous.jobName).expectedJob||'Belum terpetakan';
   const currentJob=askJobMapping(current.unitType,current.jobName).expectedJob||'Belum terpetakan';
   if(previousJob===currentJob)continue;
   const month=current.date.slice(0,7),ask=askMonths.get(month),latestAsk=[...askMonths.values()].findLast(Boolean);
   if(['Agent','Non Agent'].includes(previousJob)&&['Agent','Non Agent'].includes(currentJob)&&previousJob!==currentJob&&legacyMonths.has(`${nik}|${month}`))continue;
   const id=`${nik}|${current.date}|${norm(current.jobName)}`;
   result.push({kind:'other',id,direction:'other',nik,month,name:latestAsk?.employee_name||'',
    previousMonth:previous.date.slice(0,7),previousSiadDate:previous.date,previousSiadFile:previous.file,
    siadDate:current.date,siadFile:current.file,siadStartDate:current.startDate||'',siadStatus:current.employeeStatus||'',
    previousJob,previousSiadJobName:previous.jobName,currentJob,siadJobName:current.jobName,
    channel:ask?.ctp||latestAsk?.ctp||'',areaSite:ask?.area||latestAsk?.area||'',unit:ask?.unit_name||latestAsk?.unit_name||'',
    askJob:ask?.job||'',askJobName:ask?.job_name||'',scores:scoreHistory,
    janMatch:'unavailable',confirmation:confirmations[id]||null});
  }
 }
 result.sort((a,b)=>a.siadDate.localeCompare(b.siadDate)||a.name.localeCompare(b.name,'id')||a.nik.localeCompare(b.nik));
 return result;
}
