import assert from 'node:assert/strict';
import {planAskExcelSync,fetchAskExcelSyncData} from './ask-excel-sync.mjs';

const record={nik:'SYN-001',month:'2026-03',fromMonth:'2026-03',toMonth:'2026-03',decision:'excluded',
 reason:'Fictional review',confirmedBy:'Fictional Manda',confirmedAt:'2026-12-24T12:00:00Z',history:[]};
const remoteRow={nik_siad:'SYN-001',periode_date:'2026-03-01',skor_akhir:80,kpi_included:false,
 kuadran_ask:'Non Kuadran',validasi_kpi:'Tidak Masuk KPI',catatan_validasi:'Fictional confirmation'};
const localRow={nik_siad:'SYN-001',periode_date:'2026-03-01',skor_akhir:80,kpi_included:true};
const remoteRecords={'SYN-001|2026-03':record};
const plan=planAskExcelSync(remoteRecords,{},[remoteRow],[localRow]);
assert.deepEqual(plan.updates,[{nik:'SYN-001',month:'2026-03',kpi_included:false,kuadran_ask:'Non Kuadran',
 validasi_kpi:'Tidak Masuk KPI',catatan_validasi:'Fictional confirmation'}]);
assert.deepEqual(plan.records,remoteRecords);
assert.equal(planAskExcelSync(remoteRecords,remoteRecords,[remoteRow],[localRow]).updates.length,0);
const newer={...record,confirmedAt:'2026-12-25T12:00:00Z'};
assert.deepEqual(planAskExcelSync(remoteRecords,{'SYN-001|2026-03':newer},[remoteRow],[localRow]).conflicts,['SYN-001|2026-03']);
assert.deepEqual(planAskExcelSync(remoteRecords,{},[remoteRow],[{...localRow,skor_akhir:70}]).conflicts,['SYN-001|2026-03']);
assert.deepEqual(planAskExcelSync(remoteRecords,{},[remoteRow,remoteRow],[localRow]).conflicts,['SYN-001|2026-03']);

const cfg={url:'https://fictional.supabase.test',key:'fictional-key'};
const fetcher=async url=>{
 if(url.includes('ask_monthly_confirmations'))return Response.json([{
  nik:record.nik,month:record.month,from_month:record.fromMonth,to_month:record.toMonth,
  decision:record.decision,reason:record.reason,confirmed_by:record.confirmedBy,
  confirmed_at:record.confirmedAt,history:[]
 }]);
 if(url.includes('ask_employees'))return Response.json([remoteRow]);
 throw Error('Unexpected fictional URL');
};
const fetched=await fetchAskExcelSyncData(cfg,{},fetcher);
assert.deepEqual(fetched.records,remoteRecords);
assert.deepEqual(fetched.rows,[remoteRow]);
console.log('PASS: fictional Supabase decisions plan one Excel update, avoid repeats, and stop on conflicts.');
