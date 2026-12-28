const validDecision=value=>value==='include'||value==='exclude';
const validMonth=value=>/^2026-(0[1-9]|1[01])$/.test(value);
const quadrantByLevels={HHH:'HAHAKO (HA)',HHL:'HALOKO (HA)',HLH:'LOHAKO (HA)',HLL:'LOLOKO (HA)',LHH:'HAHAKO (LA)',LHL:'HALOKO (LA)',LLH:'LOHAKO (LA)',LLL:'LOLOKO (LA)'};

function quadrantFor(row){
 if([row.attitude,row.skill,row.knowledge].some(value=>value===null||value===undefined||value===''))return row.kuadran_ask;
 const scores=[row.attitude,row.skill,row.knowledge].map(Number);
 if(!scores.every(score=>Number.isFinite(score)&&score>=0&&score<=100))return row.kuadran_ask;
 return quadrantByLevels[scores.map(score=>score>=80?'H':'L').join('')];
}

export function applyAskTransferKpiOverrides(rows,confirmations,events){
 if(!Array.isArray(rows)||!Array.isArray(events))throw new TypeError('ASK rows and SIAD events must be arrays');
 const eventsByNik=new Map(events.map(event=>[String(event.nik),event]));
 const byNik=new Map();
 for(const item of Object.values(confirmations||{})){
  if(!item||!validMonth(item.month)||!validDecision(item.decision))continue;
  const nik=String(item.nik||'').trim();
  const event=item.eventId?{currentJob:item.targetJob}:eventsByNik.get(nik);
  if(!event)continue;
  const decisions=byNik.get(nik)||[];
  decisions.push({...item,targetJob:event.currentJob});
  byNik.set(nik,decisions);
 }
 for(const decisions of byNik.values())decisions.sort((a,b)=>a.month.localeCompare(b.month));
 let appliedRows=0;
 const effectiveRows=rows.map(row=>{
  const nik=String(row.nik_siad||'').trim();
  const month=String(row.periode_date||'').slice(0,7);
  const decisions=byNik.get(nik);
  if(!decisions||!validMonth(month))return row;
  const decision=decisions.findLast(item=>item.month<=month);
  if(!decision)return row;
  const zeroInactive=String(row.employee_status_siad??'').trim()==='0'&&Number(row.skor_akhir)===0;
  const dimensionValues=[row.attitude,row.skill,row.knowledge];
  const completeDimensions=dimensionValues.every(value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=100);
  const included=decision.decision==='include'&&!zeroInactive&&completeDimensions;
  const outcome=included?'Masuk KPI':decision.decision==='exclude'?'Tidak masuk KPI':zeroInactive
   ? 'Tidak masuk KPI karena status employee 0 dan skor akhir 0':'Tidak masuk KPI karena skor ASK belum lengkap';
  const note=`Konfirmasi perpindahan: ${decision.targetJob} mulai ASK ${decision.month}; ${outcome}; ${decision.confirmedBy||'—'}; ${decision.reason||'—'}`;
  appliedRows++;
  return {
   ...row,
   job:decision.targetJob,
   ask_manual_job_decision:{month:decision.month,decision:decision.decision,confirmedBy:decision.confirmedBy},
   kpi_included:included,
   ask_transfer_kpi_override:included,
   kuadran_ask:included&&!['Non Agent','SPV Non Agent','TL Non Agent','CS SAR'].includes(decision.targetJob)?quadrantFor(row):'Non Kuadran',
   validasi_kpi:included?'Masuk KPI':'Tidak Masuk KPI',
   catatan_validasi:[String(row.catatan_validasi||'').split(/(?:^| [|] )Konfirmasi perpindahan:/)[0],note].filter(Boolean).join(' | '),
  };
 });
 return {rows:effectiveRows,appliedRows};
}
