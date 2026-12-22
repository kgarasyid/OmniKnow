const norm=value=>String(value||'').trim().toLocaleLowerCase('id').replace(/[_\s]+/g,' ');

// A later snapshot can supply a missing contract date only while the SIAD Job Name
// still matches, and only when that date is no later than the original snapshot.
export function fillMissingSiadStartDates(events,history){
 const byNik=new Map();
 for(const snapshot of [...(history?.snapshots||[])].sort((a,b)=>a.date.localeCompare(b.date))){
  const ambiguous=new Set(snapshot.ambiguousNiks||[]);
  for(const row of snapshot.rows||[]){
   if(ambiguous.has(row.nik))continue;
   const items=byNik.get(row.nik)||[];
   items.push({...row,snapshotDate:snapshot.date,snapshotFile:snapshot.file});
   byNik.set(row.nik,items);
  }
 }
 return events.map(event=>{
  if(event.siadStartDate)return event;
  const sourceDate=event.siadDate||`${event.month}-31`;
  const jobName=norm(event.siadJobName);
  if(!jobName)return event;
  for(const item of byNik.get(event.nik)||[]){
   if(item.snapshotDate<=sourceDate)continue;
   if(norm(item.jobName)!==jobName)break;
   if(/^\d{4}-\d{2}-\d{2}$/.test(item.startDate||'')&&item.startDate<=sourceDate){
    return {...event,siadStartDate:item.startDate,siadStartDateSource:item.snapshotFile};
   }
  }
  return event;
 });
}
