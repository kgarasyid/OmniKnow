const norm=value=>String(value??'').trim().toLocaleLowerCase('id');
const monthOf=row=>String(row.periode_date||'').slice(0,7);

export function buildAskLocationTransferAudit(askRows,siadData,confirmations={}){
 const askByNik=new Map();
 for(const row of askRows||[]){
  const nik=String(row.nik_siad||'').trim(),month=monthOf(row);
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
 const rows=[];
 for(const [nik,history] of byNik){
  const askMonths=askByNik.get(nik);
  const askHistory=Object.fromEntries([...askMonths].sort(([a],[b])=>a.localeCompare(b)).filter(([,row])=>row).map(([month,row])=>[month,{ctp:row.ctp||'',unit:row.unit_name||'',unitId:row.unit_id||'',score:row.skor_akhir,kpiIncluded:row.kpi_included===true}]));
  const lastAsk=[...askMonths.values()].findLast(Boolean);
  for(let index=1;index<history.length;index++){
   const previous=history[index-1],current=history[index];
   const ctpChanged=Boolean(previous.ctp&&current.ctp&&norm(previous.ctp)!==norm(current.ctp));
   const unitChanged=Boolean(previous.unitId&&current.unitId?norm(previous.unitId)!==norm(current.unitId):previous.unitName&&current.unitName&&norm(previous.unitName)!==norm(current.unitName));
   if(!ctpChanged&&!unitChanged)continue;
   const month=current.date.slice(0,7),id=`${nik}|${current.date}`;
   const askMismatchMonths=[];
   let nextMonth='2026-12';
   for(let later=index;later<history.length;later++){
    const observed=history[later],observedMonth=observed.date.slice(0,7);
    const observedCtpChanged=Boolean(current.ctp&&observed.ctp&&norm(current.ctp)!==norm(observed.ctp));
    const observedUnitChanged=Boolean(current.unitId&&observed.unitId?norm(current.unitId)!==norm(observed.unitId):current.unitName&&observed.unitName&&norm(current.unitName)!==norm(observed.unitName));
    if(observedCtpChanged||observedUnitChanged){nextMonth=observedMonth;break;}
    const askAtSnapshot=askHistory[observedMonth];
    if(!askAtSnapshot)continue;
    const ctpMismatch=Boolean(observed.ctp&&askAtSnapshot.ctp&&norm(askAtSnapshot.ctp)!==norm(observed.ctp));
    const unitMismatch=Boolean(observed.unitId&&askAtSnapshot.unitId?norm(askAtSnapshot.unitId)!==norm(observed.unitId):observed.unitName&&askAtSnapshot.unit&&norm(askAtSnapshot.unit)!==norm(observed.unitName));
    if(ctpMismatch||unitMismatch)askMismatchMonths.push(observedMonth);
   }
   if(!askMismatchMonths.length)continue;
   const ask=askHistory[askMismatchMonths[0]];
   rows.push({id,nextMonth,nik,name:lastAsk?.employee_name||'',month,siadDate:current.date,siadFile:current.file,
    previousSiadDate:previous.date,previousSiadFile:previous.file,previousCtp:previous.ctp,previousUnit:previous.unitName,
    previousUnitId:previous.unitId,channel:current.ctp,unit:current.unitName,unitId:current.unitId,
    ctpChanged,unitChanged,askHistory,askCtp:ask?.ctp||'',askUnit:ask?.unit||'',askMismatchMonths,
    score:ask?.score??null,kpiIncluded:ask?.kpiIncluded??false,
    areaSite:lastAsk?.area||'',siadStartDate:current.startDate||'',siadStatus:current.employeeStatus??'',confirmation:confirmations[id]||null});
  }
 }
 rows.sort((a,b)=>a.siadDate.localeCompare(b.siadDate)||a.name.localeCompare(b.name,'id')||a.nik.localeCompare(b.nik));
 return rows;
}

export function askLocationTransferAudit(rows,query){
 let from=query.get('from')||'2026-01',to=query.get('to')||'2026-12';
 if(from>to)[from,to]=[to,from];
 const search=norm(query.get('q')),channel=query.get('channel')||'',areaSite=query.get('areaSite')||'',unit=query.get('unit')||'';
 const detail=query.get('detail')||'',employeeStatus=query.get('employeeStatus')||'',inKpi=query.get('inKpi')||'';
 const confirmation=query.get('confirmation')??'pending',page=Number(query.get('page')||1),limit=Number(query.get('limit')||100);
 if(!['','GraPARI','Call Center','E-Care'].includes(channel)||!['','ctp','unit'].includes(detail)||
  !['','0','1'].includes(employeeStatus)||!['','0','1'].includes(inKpi)||!['','pending','confirmed'].includes(confirmation)||
  !Number.isSafeInteger(page)||page<1||![25,50,100].includes(limit))return null;
 const period=rows.filter(row=>row.month>=from&&row.month<=to);
 const scoped=period.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)&&(!unit||row.unit===unit)&&
  (!detail||(detail==='ctp'?row.ctpChanged:row.unitChanged))&&(!employeeStatus||String(row.siadStatus)===employeeStatus)&&
  (!inKpi||String(row.kpiIncluded?1:0)===inKpi)&&(!confirmation||(confirmation==='confirmed')===Boolean(row.confirmation)));
 const found=scoped.filter(row=>!search||[row.nik,row.name,row.unit,row.previousUnit,row.askUnit,row.siadFile,row.siadStartDate,row.channel,row.previousCtp].some(value=>norm(value).includes(search)));
 const start=(page-1)*limit,exportAll=query.get('export')==='all';
 return {available:true,type:'location',uniquePeople:new Set(found.map(row=>row.nik)).size,total:found.length,from,to,page:exportAll?1:page,pages:Math.max(1,Math.ceil(found.length/limit)),
  start:found.length?(exportAll?1:start+1):0,end:exportAll?found.length:Math.min(start+limit,found.length),
  options:{areas:[...new Set(period.map(row=>row.areaSite).filter(Boolean))].sort(),units:[...new Set(period.filter(row=>!areaSite||row.areaSite===areaSite).map(row=>row.unit).filter(Boolean))].sort()},
  confirmationCounts:{pending:rows.filter(row=>!row.confirmation).length,confirmed:rows.filter(row=>row.confirmation).length},
  rows:exportAll?found:found.slice(start,start+limit)};
}
