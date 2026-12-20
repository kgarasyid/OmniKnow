const norm=value=>String(value??'').trim().toLocaleLowerCase('id');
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
const decisionMonths=Array.from({length:11},(_,index)=>`2026-${String(index+1).padStart(2,'0')}`);
const isConfirmed=(row,confirmations)=>decisionMonths.some(month=>{
 const item=confirmations[`${row.nik}|${month}`];
 if((item?.eventId||'')!==(row.id||''))return false;
 const decision=item?.decision;
 return decision==='include'||decision==='exclude';
 });

export function askAgentRoleAudit(data,query,confirmations={}){
 if(!data?.available)return {available:false,rows:[],total:0,snapshotMonths:[]};
 let from=query.get('from')||'2026-01',to=query.get('to')||'2026-11';
 if(from>to)[from,to]=[to,from];
 const search=norm(query.get('q'));
 const channel=query.get('channel')||'';
 const areaSite=query.get('areaSite')||'';
 const unit=query.get('unit')||'';
 const selectedDirection=query.get('direction')||'';
 const selectedTransition=query.get('transition')||'';
 const selectedJanMatch=query.get('janMatch')||'';
 const confirmation=query.get('confirmation')||'';
 const page=Number(query.get('page')||'1');
 const requestedSize=Number(query.get('limit')||'100');
 if(!['','agent_to_non','non_to_agent','other'].includes(selectedDirection)||
    !['','match','mismatch','unavailable'].includes(selectedJanMatch)||
    !['','pending','confirmed'].includes(confirmation)||
    !['','GraPARI','Call Center','E-Care'].includes(channel)||
    !Number.isSafeInteger(page)||page<1||![25,50,100].includes(requestedSize))return null;
 const periodRows=data.rows.filter(row=>row.month>=from&&row.month<=to);
 const scoped=periodRows.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)&&(!unit||row.unit===unit));
 const transitionCounts=new Map();
 for(const row of scoped){const key=transitionKey(row),item=transitionCounts.get(key)||{key,label:transitionLabel(row),count:0};item.count++;transitionCounts.set(key,item)}
 if(selectedTransition.length>160)return null;
 const candidates=scoped.filter(row=>(!search||[row.name,row.nik,row.previousStartDate,row.siadStartDate,snapshotDates[row.previousMonth],snapshotDates[row.month],row.previousSiadFile,row.siadFile,row.previousSiadJobName,row.siadJobName,row.previousJob,row.currentJob].some(value=>norm(value).includes(search)))&&
                                   (!selectedDirection||direction(row)===selectedDirection)&&(!selectedTransition||transitionKey(row)===selectedTransition));
 const reviewRows=candidates.filter(row=>!selectedJanMatch||row.janMatch===selectedJanMatch);
 const confirmationCounts={pending:reviewRows.filter(row=>!isConfirmed(row,confirmations)).length,confirmed:reviewRows.filter(row=>isConfirmed(row,confirmations)).length};
 const rows=reviewRows.filter(row=>!confirmation||(confirmation==='confirmed')===isConfirmed(row,confirmations));
 const options={
  areas:[...new Set(periodRows.filter(row=>!channel||row.channel===channel).map(row=>row.areaSite))].sort(),
  units:[...new Set(periodRows.filter(row=>(!channel||row.channel===channel)&&(!areaSite||row.areaSite===areaSite)).map(row=>row.unit))].sort(),
  transitions:[...transitionCounts.values()].sort((a,b)=>a.label.localeCompare(b.label,'id')),
 };
 const exportAll=query.get('export')==='all';
 const start=(page-1)*requestedSize;
 const visible=exportAll?rows:rows.slice(start,start+requestedSize);
 return {available:true,snapshotMonths:data.snapshotMonths,months:(data.scoreMonths||[]).filter(month=>month>=from&&month<=to),from,to,uniquePeople:new Set(rows.map(row=>row.nik)).size,total:rows.length,
  confirmationCounts,
  janMatchCounts:{match:candidates.filter(row=>row.janMatch==='match').length,
                  mismatch:candidates.filter(row=>row.janMatch==='mismatch').length,
                  unavailable:candidates.filter(row=>row.janMatch==='unavailable').length},
  counts:{agentToNon:scoped.filter(row=>direction(row)==='agent_to_non').length,
          nonToAgent:scoped.filter(row=>direction(row)==='non_to_agent').length,
          other:scoped.filter(row=>direction(row)==='other').length},
  options,page:exportAll?1:page,pages:Math.max(1,Math.ceil(rows.length/requestedSize)),
  start:rows.length?(exportAll?1:start+1):0,end:exportAll?rows.length:Math.min(start+requestedSize,rows.length),
  rows:visible.map(row=>({...row,direction:direction(row)}))};
}
