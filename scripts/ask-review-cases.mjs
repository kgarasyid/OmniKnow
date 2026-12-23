const norm=value=>String(value??'').trim().toLocaleLowerCase('id');
const normJob=value=>norm(value).replace(/[_\s]+/g,' ');
const monthOf=row=>String(row.periode_date||'').slice(0,7);

export function buildAskReviewCases(rows){
 const byPerson=new Map();
 for(const row of rows||[]){
  const nik=String(row.nik_siad||'').trim(),month=monthOf(row);
  if(!nik||!/^2026-(0[1-9]|1[01])$/.test(month))continue;
  const months=byPerson.get(nik)||new Map();
  const existing=months.get(month);
  months.set(month,existing===undefined?row:null); // Duplicate NIK in one month is ambiguous.
  byPerson.set(nik,months);
 }
 const location=[],mismatch=[];
 for(const [nik,months] of byPerson){
  let previous=null;
  for(const [month,row] of [...months].sort(([a],[b])=>a.localeCompare(b))){
   if(!row){previous=null;continue}
   const common={month,nik,name:row.employee_name||'',channel:row.ctp||'',areaSite:row.area||'',region:row.regional||'',unit:row.unit_name||'',
    unitId:row.unit_id||'',job:row.job||'',jobName:row.job_name||'',siadJob:row.job_siad||'',
    siadJobName:row.job_name_siad||'',siadStatus:row.employee_status_siad||'',score:row.skor_akhir,
    kpiIncluded:row.kpi_included===true};
   if(previous){
    const ctpChanged=Boolean(norm(previous.ctp)&&norm(row.ctp)&&norm(previous.ctp)!==norm(row.ctp));
    const unitChanged=Boolean(norm(previous.unit_name)&&norm(row.unit_name)&&norm(previous.unit_name)!==norm(row.unit_name));
    if(ctpChanged||unitChanged)location.push({...common,previousMonth:monthOf(previous),previousCtp:previous.ctp||'',
     previousUnit:previous.unit_name||'',ctpChanged,unitChanged});
   }
   const jobMatch=norm(row.job_siad)?norm(row.job)===norm(row.job_siad):null;
   const jobNameMatch=norm(row.job_name_siad)?normJob(row.job_name)===normJob(row.job_name_siad):null;
   if(jobMatch===false||jobNameMatch===false)mismatch.push({...common,jobMatch,jobNameMatch});
   previous=row;
  }
 }
 const order=(a,b)=>a.month.localeCompare(b.month)||a.name.localeCompare(b.name,'id')||a.nik.localeCompare(b.nik);
 return {location:location.sort(order),mismatch:mismatch.sort(order)};
}

export function askReviewCases(data,query){
 const type=query.get('type')||'';
 if(!['location','mismatch'].includes(type))return null;
 let from=query.get('from')||'2026-01',to=query.get('to')||'2026-11';
 if(from>to)[from,to]=[to,from];
 const search=norm(query.get('q')),channel=query.get('channel')||'',areaSite=query.get('areaSite')||'',region=query.get('region')||'',unit=query.get('unit')||'';
 const employeeStatus=query.get('employeeStatus')||'',inKpi=query.get('inKpi')||'',detail=query.get('detail')||'';
 const page=Number(query.get('page')||1),limit=Number(query.get('limit')||100);
 if(!['','GraPARI','Call Center','E-Care'].includes(channel)||!['','0','1'].includes(employeeStatus)||!['','0','1'].includes(inKpi)||
  !['',...(type==='location'?['ctp','unit']:['job','jobName'])].includes(detail)||!Number.isSafeInteger(page)||page<1||![25,50,100].includes(limit))return null;
 const period=data[type].filter(row=>row.month>=from&&row.month<=to);
 const scoped=period.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)&&(!region||row.region===region)&&(!unit||row.unit===unit)&&
  (!employeeStatus||String(row.siadStatus)===employeeStatus)&&(!inKpi||String(row.kpiIncluded?1:0)===inKpi)&&
  (!detail||(type==='location'?(detail==='ctp'?row.ctpChanged:row.unitChanged):(detail==='job'?row.jobMatch===false:row.jobNameMatch===false))));
 const found=scoped.filter(row=>!search||[row.nik,row.name,row.unit,row.previousUnit,row.previousCtp,row.jobName,row.siadJobName].some(value=>norm(value).includes(search)));
 const start=(page-1)*limit,exportAll=query.get('export')==='all';
 return {available:true,type,total:found.length,from,to,page:exportAll?1:page,pages:Math.max(1,Math.ceil(found.length/limit)),
  start:found.length?(exportAll?1:start+1):0,end:exportAll?found.length:Math.min(start+limit,found.length),
  options:{areas:[...new Set(period.filter(row=>!channel||row.channel===channel).map(row=>row.areaSite))].sort(),
   regions:[...new Set(period.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)).map(row=>row.region).filter(Boolean))].sort(),
   units:[...new Set(period.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)&&(!region||row.region===region)).map(row=>row.unit))].sort()},
  rows:exportAll?found:found.slice(start,start+limit)};
}
