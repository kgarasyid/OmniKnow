const months=['2026-07','2026-08','2026-09','2026-10'];
const collator=new Intl.Collator('id',{numeric:true,sensitivity:'base'});
const norm=value=>String(value??'').trim().toLocaleLowerCase('id');
const dashboardExcludedJobs=new Set(['agent','cs sar']);
const isDashboardEligible=row=>!dashboardExcludedJobs.has(norm(row.job));
const site=(channel,area,region,unit)=>{
 if(channel==='GraPARI')return area||'Area belum tercatat';
 const location=norm(`${region} ${unit}`);
 if(/bandung|jabar/.test(location))return 'Site 1 · Bandung';
 if(/semarang|jateng/.test(location))return 'Site 2 · Semarang';
 return 'Site belum tercatat';
};

export function askFourMonthRanking(data,query) {
 if(!months.every(month=>data.placements?.[month]))return {available:false,months:months.filter(month=>data.placements?.[month])};
 const search=norm(query.get('q'));
 const channel=query.get('channel')||'';
 const job=query.get('job')||'';
 const areaSite=query.get('areaSite')||'';
 const unit=query.get('unit')||'';
 const sort=query.get('sort')||'desc';
 const status=query.get('status')||'active';
 const page=Number(query.get('page')||'1');
 if(!['','GraPARI','Call Center','E-Care'].includes(channel)||!['asc','desc'].includes(sort)||!['active','inactive'].includes(status)||!Number.isSafeInteger(page)||page<1)return null;
 const agents=new Map();
 for(const month of months)for(const [id,placement] of [
  ...Object.entries(data.placements[month]),
  ...Object.entries(data.summary?.[month]?.rankingExtras||{}),
 ]){
  const [segment,,[ctp,area,region,unitId,unitName],name,,,,job,score]=placement;
  if(!Number.isFinite(score)||score<0||score>100)continue;
  const row=agents.get(id)||{id,name,job,channel:ctp,areaSite:site(ctp,area,region,unitName),unit:unitName,unitId,segment,scores:{}};
  // The latest month's roster supplies the displayed name and location.
  Object.assign(row,{name,job,channel:ctp,areaSite:site(ctp,area,region,unitName),unit:unitName,unitId,segment});
  row.scores[month]=score;
  agents.set(id,row);
 }
 const all=[...agents.values()].map(row=>{
  const values=months.map(month=>row.scores[month]).filter(Number.isFinite);
  return {...row,average:Number((values.reduce((sum,value)=>sum+value,0)/values.length).toFixed(2)),monthCount:values.length};
 });
 const inChannel=row=>!channel||row.channel===channel;
 const inArea=row=>!areaSite||row.areaSite===areaSite;
 const inUnit=row=>!unit||row.unit===unit;
 const exportAll=query.get('export')==='all';
 const displayRows=exportAll?all:all.filter(isDashboardEligible);
 const options={areas:[...new Set(displayRows.filter(inChannel).map(row=>row.areaSite))].sort(collator.compare),units:[...new Set(displayRows.filter(row=>inChannel(row)&&inArea(row)).map(row=>row.unit))].sort(collator.compare),jobs:[...new Set(displayRows.filter(row=>inChannel(row)&&inArea(row)&&inUnit(row)).map(row=>row.job||''))].filter(Boolean).sort(collator.compare)};
 const cohort=displayRows.filter(row=>inChannel(row)&&inArea(row)&&inUnit(row)&&(!job||row.job===job));
 const rows=cohort.filter(row=>!search||norm(row.name).includes(search)||norm(row.id).includes(search));
 const matchingIds=new Set(rows.map(row=>row.id));
 const lastMonth=months[months.length-1];
 const hasLastMonth=row=>Number.isFinite(row.scores[lastMonth]);
 const completeCohort=cohort.filter(hasLastMonth).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const ranks=new Map();
 let priorScore,priorRank=0;
 completeCohort.forEach(row=>{if(row.average!==priorScore){priorScore=row.average;priorRank+=1}ranks.set(row.id,priorRank)});
 const incompleteCohort=cohort.filter(row=>!hasLastMonth(row)).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const complete=completeCohort.filter(row=>matchingIds.has(row.id));
 const incomplete=incompleteCohort.filter(row=>matchingIds.has(row.id));
 const fullComplete=sort==='asc'?[...completeCohort].reverse():completeCohort;
 const fullIncomplete=sort==='asc'?[...incompleteCohort].reverse():incompleteCohort;
 if(sort==='asc'){complete.reverse();incomplete.reverse()}
 const fullList=status==='inactive'?fullIncomplete:fullComplete;
 const globalNumbers=new Map(fullList.map((row,index)=>[row.id,index+1]));
 const ranked=status==='inactive'?incomplete:complete;
 const size=100,start=(page-1)*size,end=Math.min(start+size,ranked.length);
 const visible=exportAll?ranked:ranked.slice(start,end);
 return {available:true,months,status,total:ranked.length,complete:complete.length,incomplete:incomplete.length,page:exportAll?1:page,pages:Math.max(1,Math.ceil(ranked.length/size)),start:exportAll?(ranked.length?1:0):start+1,end:exportAll?ranked.length:end,options,rows:visible.map(row=>({...row,average:status==='inactive'?null:row.average,no:globalNumbers.get(row.id)??null,rank:ranks.get(row.id)??null}))};
}
