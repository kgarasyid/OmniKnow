const norm=value=>String(value??'').trim().toLocaleLowerCase('id');
const normJobName=value=>norm(value).replace(/[_\s]+/g,' ');
const direction=row=>row.direction|| (row.askJob==='Agent'?'agent_to_non':'non_to_agent');
const transitionKey=row=>{
 const previous=String(row.previousJob||row.askJob||'').trim();
 const current=String(row.currentJob||row.siadExpectedJob||'').trim();
 return previous===current?`name:${current}`:`job:${previous}|${current}`;
};
const transitionLabel=row=>{
 const previous=String(row.previousJob||row.askJob||'').trim();
 const current=String(row.currentJob||row.siadExpectedJob||'').trim();
 return previous===current?`Perubahan Job Name (${current})`:`${previous} → ${current}`;
};
const snapshotDates={'2026-01':'2026-01-26','2026-03':'2026-03-31','2026-04':'2026-04-27','2026-05':'2026-05-05','2026-06':'2026-06-30','2026-07':'2026-07-31','2026-08':'2026-08-31','2026-09':'2026-09-14','2026-10':'2026-10-31','2026-11':'2026-11-30'};
const decisionMonths=Array.from({length:12},(_,index)=>`2026-${String(index+1).padStart(2,'0')}`);
const averageFor=(row,months)=>{
 const scores=months.map(month=>row.scores?.[month]).filter(score=>Number.isFinite(score)&&score>0);
 return scores.length?Number((scores.reduce((total,score)=>total+score,0)/scores.length).toFixed(2)):null;
};
const isConfirmed=(row,confirmations)=>decisionMonths.some(month=>{
 const item=confirmations[`${row.nik}|${month}`];
 if((item?.eventId||'')!==(row.id||''))return false;
 const decision=item?.decision;
 return decision==='include'||decision==='exclude'||decision==='keep'||decision==='review';
 });
const isReopened=(row,confirmations)=>decisionMonths.some(month=>{
 const item=confirmations[`${row.nik}|${month}`];
 return item?.decision==='reopened'&&(item.eventId||'')===(row.id||'');
});

export function markAlreadyAlignedJobEvents(events,askRows){
 const byNik=new Map();
 for(const row of askRows||[]){
  const nik=String(row.nik_siad||'').trim();
  const month=String(row.periode_date||'').slice(0,7);
  if(!nik||!month)continue;
  const months=byNik.get(nik)||new Map();
  const entries=months.get(month)||[];
  entries.push(row);
  months.set(month,entries);
  byNik.set(nik,months);
 }
 const eventMonths=new Map();
 for(const row of events){
  const nik=String(row.nik||'').trim();
  const months=eventMonths.get(nik)||[];
  months.push(row.month);
  eventMonths.set(nik,months);
 }
 return events.map(event=>{
  const nik=String(event.nik||'').trim();
  const targetJob=norm(event.currentJob||event.siadExpectedJob);
  const targetName=normJobName(event.siadJobName);
  const monthly=byNik.get(nik);
  const next=(eventMonths.get(nik)||[]).filter(month=>month>event.month).sort()[0];
  const period=[...(monthly?.entries()||[])].filter(([month])=>month>=event.month&&(!next||month<next));
  const eventRows=monthly?.get(event.month)||[];
  const matches=row=>norm(row.job)===targetJob&&normJobName(row.job_name)===targetName;
  const askMismatchMonths=period.filter(([,rows])=>rows.length!==1||!targetJob||!targetName||!rows.every(matches)).map(([month])=>month).sort();
  const askAtEvent=eventRows.length===1?eventRows[0]:null;
  const latest=period.sort(([a],[b])=>a.localeCompare(b)).at(-1);
  const askLatestMonth=latest?.[0]||'';
  const askLatestAligned=!!(latest&&latest[1].length===1&&targetJob&&targetName&&latest[1].every(matches));
  const alreadyAligned=!!(targetJob&&targetName&&eventRows.length&&eventRows.every(matches));
  const noAskInTransitionPeriod=!period.length;
  return {...event,region:askAtEvent?.regional||latest?.[1]?.[0]?.regional||'',alreadyAligned,noAskInTransitionPeriod,askJobAtEvent:askAtEvent?.job||'',
   askJobNameAtEvent:askAtEvent?.job_name||'',askMismatchMonths,askLatestMonth,askLatestAligned};
 });
}

export function askAgentRoleAudit(data,query,confirmations={}){
 if(!data?.available)return {available:false,rows:[],total:0,snapshotMonths:[]};
 let from=query.get('from')||'2026-01',to=query.get('to')||'2026-11';
 if(from>to)[from,to]=[to,from];
 const scoreMonths=(data.scoreMonths||[]).filter(month=>month>=from&&month<=to);
 const search=norm(query.get('q'));
 const channel=query.get('channel')||'';
 const areaSite=query.get('areaSite')||'';
 const region=query.get('region')||'';
 const unit=query.get('unit')||'';
 const selectedDirection=query.get('direction')||'';
 const selectedTransition=query.get('transition')||'';
 const selectedJanMatch=query.get('janMatch')||'';
 const confirmation=query.get('confirmation')||'';
 const sortKey=query.get('sortKey')||'';
 const sortDir=query.get('sortDir')||'asc';
 const page=Number(query.get('page')||'1');
 const requestedSize=Number(query.get('limit')||'100');
 const sortFields={nik:row=>row.nik,name:row=>row.name,transition:transitionLabel,month:row=>row.month,
  startDate:row=>row.siadStartDate,siadFile:row=>row.siadFile,previousJob:row=>row.previousJob,
  previousJobName:row=>row.previousSiadJobName,currentJob:row=>row.currentJob,
  currentJobName:row=>row.siadJobName,status:row=>row.siadStatus,avg:row=>averageFor(row,scoreMonths)};
 const scoreMonth=sortKey.startsWith('score:')?sortKey.slice(6):'';
 if(!['','agent_to_non','non_to_agent','other'].includes(selectedDirection)||
    !['','match','mismatch','unavailable'].includes(selectedJanMatch)||
    !['','pending','confirmed'].includes(confirmation)||
    !(sortKey===''||Object.hasOwn(sortFields,sortKey)||/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(scoreMonth))||
    !['asc','desc'].includes(sortDir)||
    !['','GraPARI','Call Center','E-Care'].includes(channel)||
    !Number.isSafeInteger(page)||page<1||![25,50,100].includes(requestedSize))return null;
 const periodRows=data.rows.filter(row=>row.month>=from&&row.month<=to&&!(confirmation==='pending'&&(row.alreadyAligned||row.noAskInTransitionPeriod)&&!isConfirmed(row,confirmations)&&!isReopened(row,confirmations)));
 const scoped=periodRows.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)&&(!region||row.region===region)&&(!unit||row.unit===unit));
 if(selectedTransition.length>160)return null;
 const transitionCounts=new Map();
 for(const row of scoped.filter(row=>!confirmation||(confirmation==='confirmed')===isConfirmed(row,confirmations))){
  const key=transitionKey(row),item=transitionCounts.get(key)||{key,label:transitionLabel(row),count:0};
  item.count++;
  transitionCounts.set(key,item);
 }
 const candidates=scoped.filter(row=>(!search||[row.name,row.nik,row.previousStartDate,row.siadStartDate,snapshotDates[row.previousMonth],snapshotDates[row.month],row.previousSiadFile,row.siadFile,row.previousSiadJobName,row.siadJobName,row.previousJob,row.currentJob].some(value=>norm(value).includes(search)))&&
                                   (!selectedDirection||direction(row)===selectedDirection)&&(!selectedTransition||transitionKey(row)===selectedTransition));
 const reviewRows=candidates.filter(row=>!selectedJanMatch||row.janMatch===selectedJanMatch);
 const confirmationCounts={pending:reviewRows.filter(row=>!isConfirmed(row,confirmations)).length,confirmed:reviewRows.filter(row=>isConfirmed(row,confirmations)).length};
 const rows=reviewRows.filter(row=>!confirmation||(confirmation==='confirmed')===isConfirmed(row,confirmations));
 if(sortKey){
  const value=scoreMonth?row=>Number.isFinite(row.scores?.[scoreMonth])?row.scores[scoreMonth]:null:sortFields[sortKey];
  const collator=new Intl.Collator('id',{numeric:true,sensitivity:'base'});
  rows.sort((a,b)=>{
   const left=value(a),right=value(b),leftMissing=left===null||left===undefined||left==='';
   const rightMissing=right===null||right===undefined||right==='';
   if(leftMissing!==rightMissing)return leftMissing?1:-1;
   const compared=leftMissing?0:(scoreMonth||sortKey==='avg')?left-right:collator.compare(String(left),String(right));
   return (sortDir==='desc'?-compared:compared)||collator.compare(String(a.name||''),String(b.name||''))||collator.compare(String(a.nik||''),String(b.nik||''))||collator.compare(String(a.month||''),String(b.month||''));
  });
 }
 const options={
  areas:[...new Set(periodRows.filter(row=>!channel||row.channel===channel).map(row=>row.areaSite))].sort(),
  regions:[...new Set(periodRows.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)).map(row=>row.region).filter(Boolean))].sort(),
  units:[...new Set(periodRows.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)&&(!region||row.region===region)).map(row=>row.unit))].sort(),
  transitions:[...transitionCounts.values()].sort((a,b)=>a.label.localeCompare(b.label,'id')),
 };
 const exportAll=query.get('export')==='all';
 const start=(page-1)*requestedSize;
 const visible=exportAll?rows:rows.slice(start,start+requestedSize);
 return {available:true,snapshotMonths:data.snapshotMonths,months:scoreMonths,from,to,uniquePeople:new Set(rows.map(row=>row.nik)).size,total:rows.length,
  confirmationCounts,
  janMatchCounts:{match:candidates.filter(row=>row.janMatch==='match').length,
                  mismatch:candidates.filter(row=>row.janMatch==='mismatch').length,
                  unavailable:candidates.filter(row=>row.janMatch==='unavailable').length},
  counts:{agentToNon:scoped.filter(row=>direction(row)==='agent_to_non').length,
          nonToAgent:scoped.filter(row=>direction(row)==='non_to_agent').length,
          other:scoped.filter(row=>direction(row)==='other').length},
  options,page:exportAll?1:page,pages:Math.max(1,Math.ceil(rows.length/requestedSize)),
  start:rows.length?(exportAll?1:start+1):0,end:exportAll?rows.length:Math.min(start+requestedSize,rows.length),
  rows:visible.map(row=>({...row,direction:direction(row),average:averageFor(row,scoreMonths)}))};
}
