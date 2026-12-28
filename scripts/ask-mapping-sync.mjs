import {applyAskTransferKpiOverrides} from './ask-transfer-kpi-overrides.mjs';
const fields=['job','kpi_included','kuadran_ask','validasi_kpi','catatan_validasi'];
export const mappingValues=row=>Object.fromEntries(fields.map(k=>[k,row[k]??null]));
export function applyMapping(rows,records){
 return rows.map(row=>{
  const record=records[row.nik_siad+'|'+String(row.periode_date).slice(0,7)];
  return record?.after&&!row.ask_manual_job_decision?{...row,...record.after,ask_transfer_kpi_override:record.after.kpi_included===true}:row;
 });
}
export function planMapping(input,event,rows,previous){
 if(!event||!['mapping','keep'].includes(input.decision)||String(input.note||'').trim().length<3||String(input.confirmedBy||'').trim().length<2)throw new Error('Pilih keputusan, alasan dan nama pengonfirmasi.');
 const row=rows.find(r=>String(r.nik_siad)===event.nik&&r.periode_date.slice(0,7)===event.month);
 if(!row)throw new Error('Baris ASK tidak ditemukan.');
 if(row.ask_manual_job_decision)throw new Error('Bulan ini memiliki keputusan JOB/KPI manual. Ubah atau batalkan keputusan tersebut terlebih dahulu; mapping tidak dapat menimpanya.');
 const original=previous?.original||mappingValues(row);
 let after=mappingValues(row);
 if(input.decision==='mapping'){
  const decision={nik:event.nik,month:event.month,eventId:'mapping',targetJob:event.expectedJob,decision:['Non Agent','SPV Non Agent','TL Non Agent','CS SAR'].includes(event.expectedJob)?'exclude':'include',confirmedBy:input.confirmedBy,reason:input.note};
  after=mappingValues(applyAskTransferKpiOverrides([row],{mapping:decision},[]).rows[0]);
  after.catatan_validasi=[row.catatan_validasi,'Konfirmasi mapping '+event.month+' · '+event.job+' → '+event.expectedJob+' · '+input.confirmedBy+' · '+input.note].filter(Boolean).join(' | ');
 }
 const record={...input,preview:undefined,version:undefined,event,nik:event.nik,month:event.month,original,after,confirmedAt:new Date().toISOString()};
 const values=r=>[r.job,r.kpi_included?'Masuk KPI':'Tidak masuk KPI',r.kuadran_ask];
 return {record,summary:{nik:event.nik,name:event.name,source:event.month,target:event.expectedJob,months:[{month:event.month,before:values(row),after:values(after)}]}};
}
