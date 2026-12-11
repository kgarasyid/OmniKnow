const defaultMonths=Array.from({length:10},(_,index)=>`2026-${String(index+1).padStart(2,'0')}`);
const collator=new Intl.Collator('id',{numeric:true,sensitivity:'base'});
const norm=value=>String(value??'').trim().toLocaleLowerCase('id');
const dashboardExcludedJobs=new Set(['non agent','cs sar']);
const isDashboardEligible=row=>!dashboardExcludedJobs.has(norm(row.job));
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

export function askFourMonthRanking(data,query) {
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
  months=defaultMonths.every(m=>data.placements?.[m])?defaultMonths:availableMonths.slice(-4);
  if(!months.length)return {available:false,availableMonths,months:[]};
 }

 const singleMonth=months.length===1;
 const previousMonth=singleMonth?prevCalendarMonth(months[0]):null;
 const hasPrevData=Boolean(previousMonth&&data.placements?.[previousMonth]);

 const search=norm(query.get('q'));
 const channel=query.get('channel')||'';
 const job=query.get('job')||'';
 const areaSite=query.get('areaSite')||'';
 const unit=query.get('unit')||'';
 const sort=query.get('sort')||'desc';
 const status=query.get('status')||'active';
 const page=Number(query.get('page')||'1');
 if(!['','GraPARI','Call Center','E-Care'].includes(channel)||!['asc','desc'].includes(sort)||!['active','inactive','review'].includes(status)||!Number.isSafeInteger(page)||page<1)return null;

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
  const row=agents.get(id)||{id,name,job:jobTitle,channel:ctp,areaSite:site(ctp,area,region,unitName),unit:unitName,unitId,segment,scores:{}};
  Object.assign(row,{name,job:jobTitle,channel:ctp,areaSite:site(ctp,area,region,unitName),unit:unitName,unitId,segment});
  row.scores[month]=score;
  agents.set(id,row);
 }

 const all=[...agents.values()].map(row=>{
  const values=months.map(month=>row.scores[month]).filter(Number.isFinite);
  const average=Number((values.reduce((sum,value)=>sum+value,0)/values.length).toFixed(2));
  const prevScore=hasPrevData&&prevScores.has(row.id)?prevScores.get(row.id):null;
  const momDelta=singleMonth&&Number.isFinite(prevScore)&&Number.isFinite(row.scores[months[0]])
   ? Number((row.scores[months[0]]-prevScore).toFixed(2))
   : null;
  return {...row,average,previousScore:prevScore,momDelta,monthCount:values.length};
 });

 const inChannel=row=>!channel||row.channel===channel;
 const inArea=row=>!areaSite||row.areaSite===areaSite;
 const inUnit=row=>!unit||row.unit===unit;
 const exportAll=query.get('export')==='all';
 const displayRows=all.filter(isDashboardEligible);
 const options={
  areas:[...new Set(displayRows.filter(inChannel).map(row=>row.areaSite))].sort(collator.compare),
  units:[...new Set(displayRows.filter(row=>inChannel(row)&&inArea(row)).map(row=>row.unit))].sort(collator.compare),
  jobs:[...new Set(displayRows.filter(row=>inChannel(row)&&inArea(row)&&inUnit(row)).map(row=>row.job||''))].filter(Boolean).sort(collator.compare)
 };
 const cohort=displayRows.filter(row=>inChannel(row)&&inArea(row)&&inUnit(row)&&(!job||row.job===job));
 const rows=cohort.filter(row=>!search||norm(row.name).includes(search)||norm(row.id).includes(search));
 const matchingIds=new Set(rows.map(row=>row.id));
 const lastMonth=months[months.length-1];
 const hasLastMonth=row=>Number.isFinite(row.scores[lastMonth]);
 const priorMonth=prevCalendarMonth(lastMonth);
 const sourceScore=(row,month)=>{
  const placement=data.placements?.[month]?.[row.id]??data.summary?.[month]?.rankingExtras?.[row.id];
  return placement?.[8];
 };
 const reviewIds=new Set();
 for(const row of cohort){
  if(row.scores[lastMonth]===0&&Number.isFinite(sourceScore(row,priorMonth)))reviewIds.add(row.id);
 }
 const reviewOrder=(a,b)=>(sort==='asc'?a.average-b.average:b.average-a.average)||collator.compare(a.id,b.id);
 const reviewCohort=cohort.filter(row=>reviewIds.has(row.id)).toSorted(reviewOrder);
 const completeCohort=cohort.filter(row=>hasLastMonth(row)&&!reviewIds.has(row.id)).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const ranks=new Map();
 let priorScore,priorRank=0;
 completeCohort.forEach(row=>{if(row.average!==priorScore){priorScore=row.average;priorRank+=1}ranks.set(row.id,priorRank)});
 const incompleteCohort=cohort.filter(row=>!hasLastMonth(row)).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const complete=completeCohort.filter(row=>matchingIds.has(row.id));
 const incomplete=incompleteCohort.filter(row=>matchingIds.has(row.id));
 const review=reviewCohort.filter(row=>matchingIds.has(row.id));
 const fullComplete=sort==='asc'?[...completeCohort].reverse():completeCohort;
 const fullIncomplete=sort==='asc'?[...incompleteCohort].reverse():incompleteCohort;
 const fullReview=reviewCohort;
 if(sort==='asc'){complete.reverse();incomplete.reverse()}
 const fullList=status==='inactive'?fullIncomplete:status==='review'?fullReview:fullComplete;
 const globalNumbers=new Map(fullList.map((row,index)=>[row.id,index+1]));
 const ranked=status==='inactive'?incomplete:status==='review'?review:complete;
 const reqSize=Number(query.get('limit'));
 const size=[25,50,100].includes(reqSize)?reqSize:100,start=(page-1)*size,end=Math.min(start+size,ranked.length);
 const visible=exportAll?ranked:ranked.slice(start,end);
 return {
  available:true,availableMonths,months,singleMonth,previousMonth:hasPrevData?previousMonth:null,status,
  total:ranked.length,complete:complete.length,incomplete:incomplete.length,needsConfirmation:review.length,
  page:exportAll?1:page,pages:Math.max(1,Math.ceil(ranked.length/size)),
  start:exportAll?(ranked.length?1:0):start+1,end:exportAll?ranked.length:end,options,
  rows:visible.map(row=>({...row,average:status==='inactive'?null:row.average,no:globalNumbers.get(row.id)??null,rank:ranks.get(row.id)??null}))
 };
}
