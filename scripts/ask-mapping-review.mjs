import {askJobMapping} from './ask-job-mapping.mjs';
import {readFile,writeFile,rename} from 'node:fs/promises';
const path=new URL('../private-data/ask-mapping-confirmations-2026.json',import.meta.url);
export async function mappingDecisions(){
 try{return JSON.parse(await readFile(path,'utf8'))}catch(e){if(e.code==='ENOENT')return {};throw e}
}
export function mappingCases(rows,siad,records={}){
 const snapshots=new Map((siad?.snapshots||[]).map(s=>[s.date.slice(0,7),s]));
 const indexes=new Map();
 for(const [month,snapshot] of snapshots){
  const ambiguous=new Set(snapshot.ambiguousNiks||[]),map=new Map();
  for(const item of snapshot.rows||[])if(!ambiguous.has(item.nik))map.set(item.nik,item);
  indexes.set(month,map);
 }
 const counts=new Map();
 for(const r of rows){const key=r.nik_siad+'|'+String(r.periode_date).slice(0,7);counts.set(key,(counts.get(key)||0)+1)}
 const result=[];
 for(const row of rows){
  const nik=String(row.nik_siad||''),month=String(row.periode_date).slice(0,7),id=nik+'|'+month;
  if(!nik||counts.get(id)!==1||month>'2026-11')continue;
  const source=month==='2026-02'?'2026-03':month;
  const employee=indexes.get(source)?.get(nik);
  if(!employee)continue;
  const mapping=askJobMapping(employee.unitType,row.job_name,row.job);
  if(mapping.matches!==false)continue;
  result.push({id,nik,month,name:row.employee_name,channel:row.ctp,areaSite:row.area||'',unit:row.unit_name,
   unitType:employee.unitType,job:row.job,jobName:row.job_name,expectedJob:mapping.expectedJob,
   siadFile:snapshots.get(source).file,sourceMonth:source,siadStartDate:employee.startDate||'',score:row.skor_akhir,kpi:!!row.kpi_included,
   confirmation:records[id]||null});
 }
 return result.sort((a,b)=>a.month.localeCompare(b.month)||a.name.localeCompare(b.name,'id'));
}
export function mappingReport(rows,q,askRows=[],siad=null,jobTransfers=[]){
 const excludedJobs=new Set(['Non Agent','SPV Non Agent','TL Non Agent','CS SAR']);
 const changesKpi=row=>row.kpi===excludedJobs.has(row.expectedJob);
 const period=rows.filter(r=>r.month>=(q.get('from')||'2026-01')&&r.month<=(q.get('to')||'2026-11'));
 const search=(q.get('q')||'').trim().toLowerCase();
 const scoped=period.filter(r=>['channel','areaSite','unit'].every(k=>!q.get(k)||r[k]===q.get(k))&&
  (!search||[r.name,r.nik,r.jobName,r.expectedJob].some(v=>String(v).toLowerCase().includes(search)))&&
  (!q.get('confirmation')||(q.get('confirmation')==='confirmed')===!!r.confirmation));
 const direction=r=>r.job+' → '+r.expectedJob;
 const candidates=scoped.filter(r=>q.get('kpiImpact')!=='potential'||changesKpi(r));
 const unique=q.get('view')!=='monthly';
 const latest=items=>{
  if(!unique)return items;
  const byNik=new Map();
  for(const row of items)if(!byNik.has(row.nik)||row.month>=byNik.get(row.nik).month)byNik.set(row.nik,row);
  return [...byNik.values()].sort((a,b)=>a.month.localeCompare(b.month)||a.name.localeCompare(b.name,'id'));
 };
 const directionCounts={};
 for(const row of latest(candidates)){
  const key=direction(row);
  directionCounts[key]=(directionCounts[key]||0)+1;
 }
 const transitions=Object.keys(directionCounts).sort();
 const matching=candidates.filter(r=>!q.get('mappingDirection')||direction(r)===q.get('mappingDirection'));
 const firstDetected=new Map();
 const mismatchMonths=new Map();
 for(const row of matching){
  const key=JSON.stringify([row.nik,direction(row)]);
  if(!firstDetected.has(key)||row.month<firstDetected.get(key))firstDetected.set(key,row.month);
  const months=mismatchMonths.get(key)||new Set();
  months.add(row.month);
  mismatchMonths.set(key,months);
 }
 const found=latest(matching);
 const limit=[25,50,100].includes(+q.get('limit'))?+q.get('limit'):100;
 const pages=Math.max(1,Math.ceil(found.length/limit)),page=Math.min(pages,Math.max(1,+q.get('page')||1)),start=(page-1)*limit;
 const visible=q.get('export')==='all'?found:found.slice(start,start+limit);
 const snapshots=new Map((siad?.snapshots||[]).map(snapshot=>{
  const ambiguous=new Set(snapshot.ambiguousNiks||[]),byNik=new Map();
  for(const employee of snapshot.rows||[])if(!ambiguous.has(employee.nik))byNik.set(employee.nik,employee);
  return [snapshot.date.slice(0,7),byNik];
 }));
 const transfersByNik=new Map();
 for(const event of jobTransfers){
  const events=transfersByNik.get(String(event.nik))||new Set();
  events.add(event.month);
  transfersByNik.set(String(event.nik),events);
 }
 const normalizeJobName=value=>String(value??'').trim().toLocaleLowerCase('id').replace(/[_\s]+/g,' ');
 const histories=new Map(visible.map(r=>[r.nik,{}]));
 let lastMonth=0;
 for(const r of askRows){
  const month=String(r.periode_date).slice(0,7);
  if(!/^2026-(0[1-9]|1[0-2])$/.test(month))continue;
  lastMonth=Math.max(lastMonth,Number(month.slice(5)));
  const scores=histories.get(String(r.nik_siad));
  if(scores)(scores[month]??=[]).push(r.skor_akhir??'—');
 }
 const months=Array.from({length:lastMonth},(_,i)=>'2026-'+String(i+1).padStart(2,'0'));
 return {months,transitions,directionCounts,allDirectionsTotal:latest(candidates).length,available:true,uniquePeople:new Set(found.map(row=>row.nik)).size,total:found.length,page,pages,start:found.length?start+1:0,end:Math.min(start+limit,found.length),
 options:{areas:[...new Set(period.map(r=>r.areaSite))].sort(),units:[...new Set(period.map(r=>r.unit))].sort()},
 rows:visible.map(r=>{
  const employee=snapshots.get(r.sourceMonth||(r.month==='2026-02'?'2026-03':r.month))?.get(r.nik);
  const key=JSON.stringify([r.nik,direction(r)]),siadJobName=employee?.jobName||'';
  return {...r,siadStartDate:r.siadStartDate||employee?.startDate||'',siadJobName,
   jobNameMatchesSiad:siadJobName?normalizeJobName(r.jobName)===normalizeJobName(siadJobName):null,
   mismatchMonths:[...(mismatchMonths.get(key)||[])].sort(),jobTransferMonths:[...(transfersByNik.get(r.nik)||[])].sort(),
   scores:histories.get(r.nik),firstDetectedMonth:firstDetected.get(key),
   kpiImpact:changesKpi(r)?(r.kpi?'Masuk → tidak masuk':'Tidak masuk → berpotensi masuk'):'Tidak berubah'};
 })};
}
let queue=Promise.resolve();
export function saveMapping(input,rows){
 const task=queue.then(async()=>{
  const row=rows.find(r=>r.id===input.id);
  const confirmedBy=String(input.confirmedBy||'').trim(),note=String(input.note||'').trim();
  if(!row||!['mapping','keep'].includes(input.decision)||confirmedBy.length<2||confirmedBy.length>100||note.length<3||note.length>500)return null;
  const records=await mappingDecisions();
  const record={id:row.id,decision:input.decision,job:row.job,jobName:row.jobName,expectedJob:row.expectedJob,confirmedBy,note,confirmedAt:new Date().toISOString()};
  records[row.id]=record;
  const temp=new URL(path.href+'.tmp');
  await writeFile(temp,JSON.stringify(records,null,2)+'\n',{mode:0o600});await rename(temp,path);
  return record;
 });
 queue=task.catch(()=>{});return task;
}
