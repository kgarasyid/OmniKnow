export function confirmedHistory(jobs,locations,records,query,mapping={}){
 const rows=Object.values(mapping).filter(r=>r.event).map(r=>({...r.event,type:'mapping',confirmation:r}));
 for(const item of Object.values(records)){
  const event=jobs.find(r=>r.nik===item.nik&&(r.id||'')===(item.eventId||''));
  if(event)rows.push({...event,type:'job',confirmation:item});
 }
 for(const event of locations)if(event.confirmation)rows.push({...event,type:'location'});
 const from=query.get('from')||'2026-01',to=query.get('to')||'2026-12';
 const channel=query.get('channel'),area=query.get('areaSite'),unit=query.get('unit');
 const type=query.get('historyType'),q=(query.get('q')||'').trim().toLowerCase();
 const period=rows.filter(r=>r.month>=from&&r.month<=to&&(!channel||r.channel===channel));
 const scoped=period.filter(r=>(!area||r.areaSite===area)&&(!unit||r.unit===unit)&&
  (!q||[r.name,r.nik,r.siadStartDate,r.confirmation.confirmedBy,r.previousUnit,r.unit].some(v=>String(v||'').toLowerCase().includes(q))));
 const list=scoped.filter(r=>!type||type===r.type).sort((a,b)=>b.confirmation.confirmedAt.localeCompare(a.confirmation.confirmedAt));
 const limit=[25,50,100].includes(Number(query.get('limit')))?Number(query.get('limit')):100;
 const pages=Math.max(1,Math.ceil(list.length/limit)),page=Math.min(pages,Math.max(1,Number(query.get('page'))||1));
 const start=(page-1)*limit;
 return {available:true,uniquePeople:new Set(list.map(row=>row.nik)).size,total:list.length,page,pages,start:list.length?start+1:0,end:Math.min(list.length,start+limit),
  counts:{mapping:scoped.filter(r=>r.type==='mapping').length,job:scoped.filter(r=>r.type==='job').length,location:scoped.filter(r=>r.type==='location').length},
  confirmationCounts:{confirmed:scoped.length},
  options:{areas:[...new Set(period.map(r=>r.areaSite).filter(Boolean))].sort(),units:[...new Set(period.filter(r=>!area||r.areaSite===area).map(r=>r.unit).filter(Boolean))].sort()},
  rows:query.get('export')==='all'?list:list.slice(start,start+limit)};
}
