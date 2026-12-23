import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
export const monthlyDecisionPath=new URL('../private-data/ask-monthly-kpi-decisions.json',import.meta.url);
export const decisionLabels={verified:'Masuk KPI — sudah diverifikasi',excluded:'Tidak masuk KPI — sudah terkonfirmasi',include_review:'Masuk KPI — perlu review nilai ASK',exclude_review:'Tidak masuk KPI — perlu review nilai ASK'};
export const needsScoreReview=record=>['include_review','exclude_review'].includes(record?.decision);
export async function readMonthlyDecisions(path=monthlyDecisionPath){
 try{return JSON.parse(await readFile(path,'utf8'))}catch(error){if(error.code==='ENOENT')return {};throw error}
}
let queue=Promise.resolve();
export function validateMonthlyDecision(input,rows){
 const nik=String(input?.nik||'').trim(),from=String(input?.fromMonth||''),to=String(input?.toMonth||from);
 const decision=String(input?.decision||''),reason=String(input?.reason||'').trim(),confirmedBy=String(input?.confirmedBy||'').trim();
 if(!nik||!/^\d{4}-(0[1-9]|1[0-2])$/.test(from)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(to)||to<from||!Object.hasOwn(decisionLabels,decision)||reason.length<3||reason.length>500||confirmedBy.length<2||confirmedBy.length>100)throw new Error('Pilih status dan rentang bulan; isi keterangan minimal 3 karakter dan nama pemeriksa minimal 2 karakter.');
 const months=[];let current=from;
 while(current<=to&&months.length<120){months.push(current);const [y,m]=current.split('-').map(Number);current=m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`}
 if(current<=to)throw new Error('Rentang bulan terlalu panjang.');
 return months.map(month=>{
  const matches=rows.filter(row=>String(row.nik_siad)===nik&&String(row.periode_date).slice(0,7)===month);
  if(matches.length!==1)throw new Error(`ASK ${month} harus tersedia tepat satu baris untuk NIK ini.`);
  const row=matches[0];
  if(['verified','include_review'].includes(decision)&&[row.skor_akhir,row.attitude,row.skill,row.knowledge].some(v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))||Number(v)<0||Number(v)>100))throw new Error(`Nilai ASK ${month} belum lengkap atau tidak valid untuk masuk KPI.`);
  return {nik,month,fromMonth:from,toMonth:to,decision,reason,confirmedBy,confirmedAt:new Date().toISOString()};
 });
}
export function saveMonthlyDecision(input,rows,path=monthlyDecisionPath){
 const task=queue.then(async()=>{
  const {records}=prepareMonthlyDecision(input,rows,await readMonthlyDecisions(path));
  await mkdir(new URL('.',path),{recursive:true});const tmp=new URL(path.href+'.tmp');
  await writeFile(tmp,JSON.stringify(records,null,2)+'\n',{mode:0o600});await rename(tmp,path);
  return records;
 });queue=task.catch(()=>{});return task;
}
export function prepareMonthlyDecision(input,rows,currentRecords){
 const updates=validateMonthlyDecision(input,rows),records={...currentRecords};
 for(const record of updates){const key=`${record.nik}|${record.month}`,previous=records[key];const {history,...old}=previous||{};records[key]={...record,history:previous?[...(history||[]),old]:[]}}
 return {records,updates};
}
export function applyMonthlyDecisions(rows,records){
 let appliedRows=0;
 const result=rows.map(row=>{
  const record=records[`${row.nik_siad}|${String(row.periode_date).slice(0,7)}`];if(!record)return row;
  appliedRows++;
  const included=['verified','include_review'].includes(record.decision);
  const levels=[row.attitude,row.skill,row.knowledge].map(v=>Number(v)>=80?'H':'L').join('');
  const quadrants={HHH:'HAHAKO (HA)',HHL:'HALOKO (HA)',HLH:'LOHAKO (HA)',HLL:'LOLOKO (HA)',LHH:'HAHAKO (LA)',LHL:'HALOKO (LA)',LLH:'LOHAKO (LA)',LLL:'LOLOKO (LA)'};
  const note=`${decisionLabels[record.decision]}; bulan ${record.month}; ${record.reason}; pemeriksa ${record.confirmedBy}`;
  return {...row,kpi_included:included,ask_transfer_kpi_override:included,kuadran_ask:included?quadrants[levels]:'Non Kuadran',validasi_kpi:included?'Masuk KPI':'Tidak Masuk KPI',catatan_validasi:String(row.catatan_validasi||'').includes(note)?row.catatan_validasi:[row.catatan_validasi,note].filter(Boolean).join(' | ')};
 });return {rows:result,appliedRows};
}
export function monthlyDecisionReport(rows,records,query){
 const norm=v=>String(v||'').trim().toLocaleLowerCase('id');
 const byKey=new Map(),scoresByNik=new Map();
 for(const row of rows){const nik=String(row.nik_siad||''),month=String(row.periode_date||'').slice(0,7);byKey.set(`${nik}|${month}`,row);const scores=scoresByNik.get(nik)||{};if(row.skor_akhir!==null&&row.skor_akhir!==undefined&&row.skor_akhir!=='')scores[month]=Number(row.skor_akhir);scoresByNik.set(nik,scores)}
 return Object.values(records).flatMap(record=>{
  const row=byKey.get(`${record.nik}|${record.month}`);if(!row)return [];
  if(query.get('from')&&record.month<query.get('from')||query.get('to')&&record.month>query.get('to'))return [];
  const site=row.ctp==='GraPARI'?row.area||'Area belum tercatat':/bandung|jabar/i.test(`${row.region} ${row.unit_name}`)?'Site 1 · Bandung':/semarang|jateng/i.test(`${row.region} ${row.unit_name}`)?'Site 2 · Semarang':'Site belum tercatat';
  if(['channel','job','unit','areaSite'].some(key=>query.get(key)&&query.get(key)!==({channel:row.ctp,job:row.job,unit:row.unit_name,areaSite:site})[key]))return [];
  if(query.get('q')&&!norm(`${record.nik} ${row.employee_name}`).includes(norm(query.get('q'))))return [];
  return [{...record,name:row.employee_name,job:row.job,jobName:row.job_name||'',region:row.regional||'',mitraPengelola:row.mitra_pengelola||'',scores:scoresByNik.get(record.nik)||{},channel:row.ctp,unit:row.unit_name,areaSite:site,score:row.skor_akhir,label:decisionLabels[record.decision],inKpi:['verified','include_review'].includes(record.decision),needsReview:needsScoreReview(record)}];
 }).sort((a,b)=>b.month.localeCompare(a.month)||a.nik.localeCompare(b.nik));
}
