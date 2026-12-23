import {needsScoreReview} from './ask-monthly-decisions.mjs';
import {askJobMapping} from './ask-job-mapping.mjs';

const defaultMonths=Array.from({length:10},(_,index)=>`2026-${String(index+1).padStart(2,'0')}`);
const defaultMonthsThroughNovember=[...defaultMonths,'2026-11'];
const collator=new Intl.Collator('id',{numeric:true,sensitivity:'base'});
const norm=value=>String(value??'').trim().toLocaleLowerCase('id');
const normJobName=value=>norm(value).replace(/[_\s]+/g,' ');
const dashboardExcludedJobs=new Set(['non agent','spv non agent','tl non agent','cs sar']);
const isDashboardEligible=row=>row.dashboardKpiOverride===true||
 (row.dashboardKpiIncluded===true||row.dashboardKpiIncluded!==false&&!dashboardExcludedJobs.has(norm(row.job)));
const site=(channel,area,region,unit)=>{
 if(channel==='GraPARI')return area||'Area belum tercatat';
 const location=norm(`${region} ${unit}`);
 if(/bandung|jabar/.test(location))return 'Site 1 · Bandung';
 if(/semarang|jateng/.test(location))return 'Site 2 · Semarang';
 return 'Site belum tercatat';
};

function prevCalendarMonth(ym){
 const [y,m]=ym.split('-').map(Number);
 if(!y||!m)return null;
 return m===1?`${y-1}-12`:`${y}-${String(m-1).padStart(2,'0')}`;
}

export function askFourMonthRanking(data,query,siadStatus=null,identityOverrides=[],countOnly=false,statusesByMonth=null,pendingByNik=null,monthlyDecisions={}) {
 const availableMonths=Object.keys(data.placements||{}).sort();
 const rawMonths=(query.get('months')||'').split(',').map(s=>s.trim()).filter(Boolean);
 let from=query.get('from')||'';
 let to=query.get('to')||'';
 let months;
 if(rawMonths.length){
  const availSet=new Set(availableMonths);
  months=[...new Set(rawMonths)].filter(m=>availSet.has(m)).sort();
  if(!months.length)return {available:false,availableMonths,months:[]};
 }else if(from||to){
  if(!from)from=to;
  if(!to)to=from;
  if(from>to)[from,to]=[to,from];
  months=availableMonths.filter(m=>m>=from&&m<=to);
  if(!months.length)return {available:false,availableMonths,months:[]};
 }else{
  months=defaultMonthsThroughNovember.every(m=>data.placements?.[m])?defaultMonthsThroughNovember:
   defaultMonths.every(m=>data.placements?.[m])?defaultMonths:availableMonths.slice(-4);
  if(!months.length)return {available:false,availableMonths,months:[]};
 }

 const statusAtEnd=statusesByMonth?.get(months.at(-1)==='2026-02'?'2026-03':months.at(-1));
 const employeeAtEnd=row=>statusAtEnd?.get(String(row.id))||'';
 const singleMonth=months.length===1;
 const previousMonth=singleMonth?prevCalendarMonth(months[0]):null;
 const hasPrevData=Boolean(previousMonth&&data.placements?.[previousMonth]);

 const search=norm(query.get('q'));
 const channel=query.get('channel')||'';
 const job=query.get('job')||'';
 const areaSite=query.get('areaSite')||'';
 const region=query.get('region')||'';
 const unit=query.get('unit')||'';
 const sort=query.get('sort')||'desc';
 const status=query.get('status')||'active';
 const employeeStatus=query.get('employeeStatus')||'';
 const inKpi=query.get('inKpi')||'';
 const mappingMatch=query.get('mappingMatch')||'';
 const reviewFilter=query.get('reviewFilter')||'';
 const page=Number(query.get('page')||'1');
 if(!['','GraPARI','Call Center','E-Care'].includes(channel)||!['asc','desc'].includes(sort)||!['active','inactive','excluded','review'].includes(status)||!['','0','1'].includes(employeeStatus)||!['','0','1'].includes(inKpi)||!['','match','mismatch','unmapped'].includes(mappingMatch)||!['','pending','withoutPending'].includes(reviewFilter)||!Number.isSafeInteger(page)||page<1)return null;

 const prevScores=new Map();
 if(hasPrevData){
  for(const [id,placement] of [
   ...Object.entries(data.placements[previousMonth]),
   ...Object.entries(data.summary?.[previousMonth]?.rankingExtras||{}),
  ]){
   const score=placement[8];
   if(Number.isFinite(score)&&score>=0&&score<=100)prevScores.set(id,score);
  }
 }

 const agents=new Map();
 for(const month of months)for(const [id,placement] of [
  ...Object.entries(data.placements[month]),
  ...Object.entries(data.summary?.[month]?.rankingExtras||{}),
 ]){
  const [segment,,[ctp,area,region,unitId,unitName],name,,,,jobTitle,score]=placement;
  if(!Number.isFinite(score)||score<0||score>100)continue;
  const row=agents.get(id)||{id,name,job:jobTitle,channel:ctp,areaSite:site(ctp,area,region,unitName),unit:unitName,unitId,region,segment,scores:{},eligibleScores:{},jobs:{},kpiIncludedByMonth:{},kpiOverrideByMonth:{},kpiNotes:{}};
  Object.assign(row,{mitraPengelola:String(placement[11] ?? '').trim(),askJobName:String(placement[12]??'').trim(),name,job:jobTitle,channel:ctp,areaSite:site(ctp,area,region,unitName),unit:unitName,unitId,region,segment});
  Object.assign(row,{dashboardKpiIncluded:typeof placement[13]==='boolean'?placement[13]:undefined,dashboardKpiOverride:placement[16]===true});
  row.scores[month]=score;
  row.kpiIncludedByMonth[month]=typeof placement[13]==='boolean'?placement[13]:null;
  row.kpiOverrideByMonth[month]=placement[16]===true;
  row.kpiNotes[month]=String(placement[14]??'').trim();
  if(isDashboardEligible(row))row.eligibleScores[month]=score;
  row.jobs[month]=jobTitle;
  agents.set(id,row);
 }

 if(status==='inactive'||status==='excluded')for(const month of months)for(const placement of Object.values(data.summary?.[month]?.excludedPlacements||{})){
  const [segment,,location,name,,,,jobTitle,score,,id]=placement;
  const explicitKpiFlag=placement[13];
  if(!id||!(explicitKpiFlag===false||((explicitKpiFlag===undefined||explicitKpiFlag===null)&&dashboardExcludedJobs.has(norm(jobTitle)))))continue;
  const existing=agents.get(id);
  if(existing?.eligibleScores[month]!==undefined)continue;
  if(!existing&&(!Number.isFinite(score)||score<0||score>100))continue;
  const [ctp,area,region,unitId,unitName]=location;
  const row=existing||{id,name,job:jobTitle,channel:ctp,areaSite:site(ctp,area,region,unitName),unit:unitName,unitId,region,segment,scores:{},eligibleScores:{},jobs:{},kpiIncludedByMonth:{},kpiOverrideByMonth:{},kpiNotes:{}};
  if(!existing||month>=Object.keys(row.jobs).sort().at(-1))Object.assign(row,{mitraPengelola:String(placement[11]??'').trim(),askJobName:String(placement[12]??'').trim(),name,job:jobTitle,channel:ctp,areaSite:site(ctp,area,region,unitName),unit:unitName,unitId,region,segment,dashboardKpiIncluded:typeof explicitKpiFlag==='boolean'?explicitKpiFlag:undefined});
  if(Number.isFinite(score)&&score>=0&&score<=100)row.scores[month]=score;
  row.jobs[month]=jobTitle;
  row.kpiIncludedByMonth[month]=typeof explicitKpiFlag==='boolean'?explicitKpiFlag:null;
  row.kpiOverrideByMonth[month]=false;
  row.kpiNotes[month]=String(placement[14]??'').trim();
  agents.set(id,row);
 }

 for(const override of identityOverrides){
  const current=agents.get(override.currentId);
  if(!current||norm(current.name)!==norm(override.name))continue;
  current.currentKpiIncluded=override.currentKpiIncluded;
  current.currentKpiNote=String(override.note||'');
  const previous=agents.get(override.previousId);
  if(!previous||norm(previous.name)!==norm(current.name))continue;
  const currentFirstMonth=Object.keys(current.scores).sort()[0];
  for(const month of Object.keys(previous.scores)){
   if(month>=currentFirstMonth||Number.isFinite(current.scores[month]))continue;
   current.scores[month]=previous.scores[month];
   if(Number.isFinite(previous.eligibleScores[month]))current.eligibleScores[month]=previous.eligibleScores[month];
   current.jobs[month]=previous.jobs[month];
   current.kpiIncludedByMonth[month]=previous.kpiIncludedByMonth[month];
   current.kpiOverrideByMonth[month]=previous.kpiOverrideByMonth[month];
  }
  current.previousIds=[previous.id];
  agents.delete(previous.id);
 }


 const all=[...agents.values()].map(row=>{
  const values=months.map(month=>row.eligibleScores[month]).filter(value=>Number.isFinite(value)&&value>0);
  const average=values.length?Number((values.reduce((sum,value)=>sum+value,0)/values.length).toFixed(2)):null;
  const prevScore=hasPrevData&&prevScores.has(row.id)?prevScores.get(row.id):null;
  const momDelta=singleMonth&&Number.isFinite(prevScore)&&Number.isFinite(row.scores[months[0]])
   ? Number((row.scores[months[0]]-prevScore).toFixed(2))
   : null;
  return {...row,average,previousScore:prevScore,momDelta,monthCount:values.length};
 });

 const inChannel=row=>!channel||row.channel===channel;
 const inArea=row=>!areaSite||row.areaSite===areaSite;
 const inRegion=row=>!region||row.region===region;
 const inUnit=row=>!unit||row.unit===unit;
 const exportAll=query.get('export')==='all';
 const displayRows=status==='inactive'||status==='excluded'?all:all.filter(row=>Object.keys(row.eligibleScores).length>0);
 const options={
  areas:[...new Set(displayRows.filter(inChannel).map(row=>row.areaSite))].sort(collator.compare),
  regions:[...new Set(displayRows.filter(row=>inChannel(row)&&inArea(row)).map(row=>row.region).filter(Boolean))].sort(collator.compare),
  units:[...new Set(displayRows.filter(row=>inChannel(row)&&inArea(row)&&inRegion(row)).map(row=>row.unit))].sort(collator.compare),
  jobs:[...new Set(displayRows.filter(row=>inChannel(row)&&inArea(row)&&inRegion(row)&&inUnit(row)).map(row=>row.job||''))].filter(Boolean).sort(collator.compare)
 };
 const cohort=displayRows.filter(row=>inChannel(row)&&inArea(row)&&inRegion(row)&&inUnit(row)&&(!job||row.job===job));
 const rows=cohort.filter(row=>(!search||norm(row.name).includes(search)||norm(row.id).includes(search)||row.previousIds?.some(id=>norm(id).includes(search)))&&(status!=='active'||reviewFilter===''||(reviewFilter==='pending'&&pendingByNik?.has(String(row.id)))||(reviewFilter==='withoutPending'&&!pendingByNik?.has(String(row.id)))));
 const matchingIds=new Set(rows.map(row=>row.id));
 const lastMonth=months[months.length-1];
 const hasLastMonth=row=>Number.isFinite(row.eligibleScores[lastMonth]);
 const hasRawLastMonth=row=>Number.isFinite(row.scores[lastMonth]);
 const priorMonth=prevCalendarMonth(lastMonth);
 const sourceScore=(row,month)=>{
  const placement=data.placements?.[month]?.[row.id]??data.summary?.[month]?.rankingExtras?.[row.id];
  return placement?.[8];
 };
 const reviewIds=new Set();
 for(const row of cohort){
  if(row.eligibleScores[lastMonth]===0&&Number.isFinite(sourceScore(row,priorMonth)))reviewIds.add(row.id);
 }
 const reviewOrder=(a,b)=>(sort==='asc'?a.average-b.average:b.average-a.average)||collator.compare(a.id,b.id);
 const reviewCohort=cohort.filter(row=>reviewIds.has(row.id)&&employeeAtEnd(row)!=='0').toSorted(reviewOrder);
 const completeCohort=cohort.filter(hasLastMonth).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const ranks=new Map();
 let priorScore,priorRank=0;
 completeCohort.forEach(row=>{if(!Number.isFinite(row.average))return;if(row.average!==priorScore){priorScore=row.average;priorRank+=1}ranks.set(row.id,priorRank)});
 const incompleteCohort=cohort.filter(row=>!hasRawLastMonth(row)).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const excludedCohort=cohort.filter(row=>hasRawLastMonth(row)&&!hasLastMonth(row)).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const inactiveCohort=cohort.filter(row=>employeeAtEnd(row)==='0').toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const displayedActive=row=>!months.some(month=>needsScoreReview(monthlyDecisions[`${row.id}|${month}`]));
 const complete=completeCohort.filter(row=>matchingIds.has(row.id)&&displayedActive(row));
 const incomplete=incompleteCohort.filter(row=>matchingIds.has(row.id));
 const excluded=excludedCohort.filter(row=>matchingIds.has(row.id));
 const inactive=inactiveCohort.filter(row=>matchingIds.has(row.id));
 const review=reviewCohort.filter(row=>matchingIds.has(row.id));
 const visibleComplete=completeCohort.filter(displayedActive);
 const fullComplete=sort==='asc'?[...visibleComplete].reverse():visibleComplete;
 const fullIncomplete=sort==='asc'?[...incompleteCohort].reverse():incompleteCohort;
 const fullExcluded=sort==='asc'?[...excludedCohort].reverse():excludedCohort;
 const fullInactive=sort==='asc'?[...inactiveCohort].reverse():inactiveCohort;
 const fullReview=reviewCohort;
 if(sort==='asc'){complete.reverse();incomplete.reverse();excluded.reverse();inactive.reverse()}
 const eligibleNow=row=>{
  if(row.kpiOverrideByMonth?.[lastMonth]===true)return true;
  const monthlyFlag=row.kpiIncludedByMonth?.[lastMonth];
  if(monthlyFlag===false)return false;
  if(monthlyFlag===true)return true;
  if(dashboardExcludedJobs.has(norm(row.jobs?.[lastMonth]||row.job)))return false;
  return isDashboardEligible(row)&&row.currentKpiIncluded!==false;
 };
 const matchesKpi=row=>status!=='inactive'||!inKpi||String(eligibleNow(row)?1:0)===inKpi;
 const mappingFor=row=>askJobMapping(siadStatus?.[row.id]?.unitType,row.askJobName,row.job);
 const reviewComparison=row=>{
  const siad=siadStatus?.[row.id];
  const askJobName=row.askJobName||'';
  const siadJobName=siad?.jobName||'';
  const jobNameMatch=askJobName&&siadJobName?normJobName(askJobName)===normJobName(siadJobName):null;
  const siadExpectedJob=askJobMapping(siad?.unitType,siadJobName,'').expectedJob;
  const siadJobMatch=siadExpectedJob?norm(row.job)===norm(siadExpectedJob):null;
  const mapping=mappingFor(row);
  const reviewMatch=[jobNameMatch,siadJobMatch,mapping.matches].includes(false)?'mismatch':
    [jobNameMatch,siadJobMatch,mapping.matches].every(value=>value===true)?'match':'unmapped';
  return {askJobName,siadJobName,jobNameMatch,siadExpectedJob,siadJobMatch,
   mappingExpectedJob:mapping.expectedJob,mappingMatch:mapping.matches,reviewMatch};
 };
 const matchesMapping=row=>{
  if(!mappingMatch)return true;
  if(status==='excluded')return ({match:mappingFor(row).matches===true,mismatch:mappingFor(row).matches===false,unmapped:mappingFor(row).matches===null})[mappingMatch];
  if(status==='review')return reviewComparison(row).reviewMatch===mappingMatch;
  return true;
 };
 const fullList=(status==='inactive'?fullInactive:status==='excluded'?fullExcluded:status==='review'?fullReview:fullComplete).filter(row=>(!employeeStatus||employeeAtEnd(row)===employeeStatus)&&matchesKpi(row)&&matchesMapping(row));
 const globalNumbers=new Map(fullList.map((row,index)=>[row.id,index+1]));
 const ranked=(status==='inactive'?inactive:status==='excluded'?excluded:status==='review'?review:complete).filter(row=>(!employeeStatus||employeeAtEnd(row)===employeeStatus)&&matchesKpi(row)&&matchesMapping(row));
 if(countOnly)return {total:ranked.length};
 const reqSize=Number(query.get('limit'));
 const size=[25,50,100].includes(reqSize)?reqSize:100,start=(page-1)*size,end=Math.min(start+size,ranked.length);
 const visible=exportAll?ranked:ranked.slice(start,end);
 const countStatus=target=>{
  if(status===target)return ranked.length;
  const params=new URLSearchParams(query);
  params.set('status',target);
  if(target!=='active')params.delete('reviewFilter');
  return askFourMonthRanking(data,params,siadStatus,identityOverrides,true,statusesByMonth,pendingByNik,monthlyDecisions).total;
 };
 return {
  available:true,availableMonths,months,singleMonth,previousMonth:hasPrevData?previousMonth:null,status,
  total:ranked.length,complete:complete.length,incomplete:countStatus('inactive'),inactiveTotal:countStatus('inactive'),excluded:countStatus('excluded'),needsConfirmation:review.length,
  page:exportAll?1:page,pages:Math.max(1,Math.ceil(ranked.length/size)),
  start:exportAll?(ranked.length?1:0):start+1,end:exportAll?ranked.length:end,options,
  rows:visible.map(row=>{
   const siad=siadStatus?.[row.id];
   const finalStatus=employeeAtEnd(row);
   const comparison=reviewComparison(row);
   const {askJobName,siadJobName,jobNameMatch}=comparison;
   const mapping=mappingFor(row);
   return {...row,pendingReview:pendingByNik?.get(String(row.id))||[],kpiNote:row.kpiNotes?.[lastMonth]||'',average:status==='inactive'||status==='excluded'?null:row.average,no:globalNumbers.get(row.id)??null,rank:ranks.get(row.id)??null,...(status==='inactive'||status==='excluded'||status==='review' ? {employeeStatus:finalStatus,inKpi:eligibleNow(row)?1:0} : {}),...(status==='excluded'?{askJobName,siadJobName,jobNameMatch,siadStartDate:siad?.contractStartDate||'',siadUnitType:siad?.unitType||'',mappingExpectedJob:mapping.expectedJob,mappingMatch:mapping.matches}:{}),...(status==='review'?{...comparison,siadUnitType:siad?.unitType||''}:{})};
  })
 };
}
