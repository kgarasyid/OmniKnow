const months=['2026-07','2026-08','2026-09','2026-10'];
const collator=new Intl.Collator('id',{numeric:true,sensitivity:'base'});
const norm=value=>String(value??'').trim().toLocaleLowerCase('id');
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
 const page=Number(query.get('page')||'1');
 if(!['','GraPARI','Call Center','E-Care'].includes(channel)||!['asc','desc'].includes(sort)||!Number.isSafeInteger(page)||page<1)return null;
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
 const options={areas:[...new Set(all.filter(inChannel).map(row=>row.areaSite))].sort(collator.compare),units:[...new Set(all.filter(row=>inChannel(row)&&inArea(row)).map(row=>row.unit))].sort(collator.compare),jobs:[...new Set(all.filter(row=>inChannel(row)&&inArea(row)&&inUnit(row)).map(row=>row.job||''))].filter(Boolean).sort(collator.compare)};
 const rows=all.filter(row=>inChannel(row)&&inArea(row)&&inUnit(row)&&(!job||row.job===job)&&(!search||norm(row.name).includes(search)||norm(row.id).includes(search)));
 const complete=rows.filter(row=>row.monthCount===4).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 const ranks=new Map();
 let priorScore,priorRank=0;
 complete.forEach((row,index)=>{if(row.average!==priorScore){priorScore=row.average;priorRank=index+1}ranks.set(row.id,priorRank)});
 const incomplete=rows.filter(row=>row.monthCount<4).toSorted((a,b)=>b.average-a.average||collator.compare(a.id,b.id));
 if(sort==='asc'){complete.reverse();incomplete.reverse()}
 const ranked=[...complete,...incomplete];
 const size=25,start=(page-1)*size;
 return {available:true,months,total:rows.length,complete:complete.length,incomplete:incomplete.length,page,pages:Math.max(1,Math.ceil(rows.length/size)),options,rows:ranked.slice(start,start+size).map(row=>({...row,rank:ranks.get(row.id)??null}))};
}
