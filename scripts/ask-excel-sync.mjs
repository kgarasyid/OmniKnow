import {askDecisionRecords} from '../server/ask-confirmations.mjs';

const fields=['kpi_included','kuadran_ask','validasi_kpi','catatan_validasi'];
const headers=cfg=>({apikey:cfg.key,Authorization:`Bearer ${cfg.key}`});

export function planAskExcelSync(remoteRecords,localRecords,remoteRows,localRows){
 const records={...localRecords},updates=[],conflicts=[];
 const remoteByKey=new Map(),localByKey=new Map();
 for(const row of remoteRows){
  const key=`${row.nik_siad}|${String(row.periode_date).slice(0,7)}`;
  remoteByKey.set(key,[...(remoteByKey.get(key)||[]),row]);
 }
 for(const row of localRows){
  const key=`${row.nik_siad}|${String(row.periode_date).slice(0,7)}`;
  localByKey.set(key,[...(localByKey.get(key)||[]),row]);
 }
 for(const [key,record] of Object.entries(remoteRecords)){
  const prior=records[key];
  if(prior?.confirmedAt===record.confirmedAt&&prior?.decision===record.decision)continue;
  if(prior&&Date.parse(prior.confirmedAt)>Date.parse(record.confirmedAt)){
   conflicts.push(key);continue;
  }
  const remote=remoteByKey.get(key)||[],local=localByKey.get(key)||[];
  if(remote.length!==1||local.length!==1||remote[0].skor_akhir===null||local[0].skor_akhir===null||
   Number(remote[0].skor_akhir)!==Number(local[0].skor_akhir)||
   typeof remote[0].kpi_included!=='boolean'||fields.slice(1).some(field=>typeof remote[0][field]!=='string')){
   conflicts.push(key);continue;
  }
  records[key]=record;
  updates.push({nik:record.nik,month:record.month,...Object.fromEntries(fields.map(field=>[field,remote[0][field]]))});
 }
 return {records,updates,conflicts};
}

export async function fetchAskExcelSyncData(cfg,localRecords={},fetcher=fetch){
 const records=await askDecisionRecords(cfg,fetcher);
 const niks=[...new Set(Object.entries(records).filter(([key,record])=>
  localRecords[key]?.confirmedAt!==record.confirmedAt||localRecords[key]?.decision!==record.decision
 ).map(([,record])=>record.nik))];
 const rows=[];
 for(let i=0;i<niks.length;i+=50){
  const group=niks.slice(i,i+50).map(nik=>`"${nik.replaceAll('"','')}"`).join(',');
  for(let offset=0;;offset+=1000){
   const select='nik_siad,periode_date,skor_akhir,kpi_included,kuadran_ask,validasi_kpi,catatan_validasi';
   const url=`${cfg.url}/rest/v1/ask_employees?select=${encodeURIComponent(select)}&nik_siad=in.(${encodeURIComponent(group)})&limit=1000&offset=${offset}`;
   const response=await fetcher(url,{headers:headers(cfg),signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw new Error(`Supabase ASK sync: ${response.status}`);
   const page=await response.json();rows.push(...page);
   if(page.length<1000)break;
  }
 }
 return {records,rows};
}
