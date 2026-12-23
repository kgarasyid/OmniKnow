export const ASK_ZERO_REVIEW_MONTHS=Array.from({length:11},(_,index)=>
 `2026-${String(index+1).padStart(2,'0')}`);

const excludedJobs=new Set(['non agent','spv non agent','tl non agent','cs sar']);
const eligibleJob=value=>{
 const job=String(value??'').trim().toLocaleLowerCase('id');
 return job!==''&&!excludedJobs.has(job);
};

export function askZeroScoreReviewCases(rows,expectedKpi=true){
 const cases=(rows||[]).filter(row=>ASK_ZERO_REVIEW_MONTHS.every(month=>
  row.scores?.[month]===0&&row.kpiIncludedByMonth?.[month]===expectedKpi&&eligibleJob(row.jobs?.[month])))
  .map(row=>({nik:String(row.id),name:row.name,job:row.job,jobName:row.askJobName||'',channel:row.channel,
   areaSite:row.areaSite,unit:row.unit,region:row.region||'',mitraPengelola:row.mitraPengelola||'',reviewReason:'Perlu Review ASK',scores:Object.fromEntries(ASK_ZERO_REVIEW_MONTHS.map(month=>[month,0]))}))
  .sort((a,b)=>a.name.localeCompare(b.name,'id')||a.nik.localeCompare(b.nik,'id'));
 return {available:true,months:ASK_ZERO_REVIEW_MONTHS,total:cases.length,
  options:{areas:[...new Set(cases.map(row=>row.areaSite).filter(Boolean))].sort(),
   units:[...new Set(cases.map(row=>row.unit).filter(Boolean))].sort()},rows:cases};
}
