import {createHash} from 'node:crypto';
import {applyAskTransferKpiOverrides} from './ask-transfer-kpi-overrides.mjs';

export function previewResult(input,summary){
 const {preview,version,...decision}=input;
 const key=createHash('sha256').update(JSON.stringify([decision,summary])).digest('hex');
 if(preview===true)return {...summary,version:key};
 if(version!==key)return {error:'Data berubah. Buka pratinjau lagi sebelum menyimpan.'};
 return null;
}

export function jobPreview(rows,events,records,record,event){
 const {nik,month}=record;
 const person=rows.filter(r=>String(r.nik_siad)===nik);
 const before=applyAskTransferKpiOverrides(person,records,events).rows;
 const after=applyAskTransferKpiOverrides(person,{...records,[nik+'|'+month]:record},events).rows;
 const values=r=>[r.job,r.kpi_included?'Masuk KPI':'Tidak masuk KPI',r.kuadran_ask];
 const months=[];
 for(const [i,row] of after.entries()){
  const m=row.periode_date.slice(0,7);
  if(m<month||m>'2026-11'||Object.values(records).some(d=>d.nik===nik&&d.month>month&&d.month<=m))continue;
  const warning=record.decision==='include'&&!row.kpi_included?
   (String(row.employee_status_siad)==='0'&&Number(row.skor_akhir)===0?'Status 0 dan skor akhir 0':'Skor ASK belum lengkap'):'';
  months.push({month:m,before:values(before[i]),after:values(row),warning});
 }
 return {nik,name:event.name,source:event.month,target:event.currentJob,months};
}

export function locationPreview(rows,plan,previous){
 const {nik,id,target}=plan.record;
 const person=rows.filter(r=>String(r.nik_siad)===nik);
 const values=r=>[r.ctp,r.unit_id,r.unit_name,r.area,r.regional,r.business_model,r.mitra_pengelola];
 const months=plan.updates.map(update=>({
  month:update.month,before:values(update.expected),after:values(update),
  warning:!update.area||!update.regional||!update.business_model?'Mapping lokasi belum lengkap':''
 }));
 return {nik,name:person[0]?.employee_name,source:id.split('|')[1].slice(0,7),target:target?[target.ctp,target.unit_name].join(' · '):'Tidak pindah',previous:previous?.confirmedAt,months};
}
