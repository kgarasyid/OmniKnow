import {buildAskLocationTransferAudit} from './ask-location-transfer-audit.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const fields=['ctp','unit_id','unit_name','area','regional','business_model','mitra_pengelola'];
const placement=row=>Object.fromEntries(fields.map(key=>[key,row[key]??null]));
const monthOf=row=>String(row.periode_date).slice(0,7);
const nikOf=row=>String(row.nik_siad||'').trim();

export function locationEvents(rows,siad,records){
 // Reconstruct the original audit even after the final workbooks have been updated.
 const originals=new Map(Object.values(records).filter(r=>r.original).map(r=>[r.nik,r.original]));
 const originalRows=rows.map(row=>{
  const original=originals.get(nikOf(row))?.[monthOf(row)];
  return original?{...row,...original}:row;
 });
 return buildAskLocationTransferAudit(originalRows,siad,records);
}

async function destination(event,rows){
 const {stdout}=await promisify(execFile)('python3',['-B','-c',`
import json,sys
sys.path.insert(0,'scripts')
from grapari_mapping import load_grapari_mapping,load_non_grapari_mapping
uid=sys.argv[1]
if sys.argv[2]=='GraPARI':
    lookup=load_grapari_mapping()
    matches=[v for v in lookup.values() if v['unit_id']==uid]
    unit=matches[0] if matches and all(v==matches[0] for v in matches) else lookup.get(sys.argv[3].strip().casefold(),{})
else:
    unit=load_non_grapari_mapping().get(uid,{})
print(json.dumps(unit))
`,event.unitId,event.channel,event.unit],{cwd:fileURLToPath(new URL('../',import.meta.url))});
 const master=JSON.parse(stdout);
 const result={ctp:event.channel,unit_id:event.unitId,unit_name:event.unit};
 if(master.ctp&&master.ctp!==event.channel)throw new Error('CTP tujuan berbeda dari mapping final.');
 const peers=rows.filter(r=>r.ctp===event.channel&&String(r.unit_id)===event.unitId);
 for(const field of ['area','regional','business_model','mitra_pengelola']){
  const values=new Set(peers.map(r=>r[field]).filter(Boolean));
  const value=master[field==='business_model'?'model':field]||(values.size===1?[...values][0]:null);
  if(value)result[field]=value;
  else if(field==='business_model'&&event.channel!=='GraPARI')result[field]=event.channel;
  else if(field!=='mitra_pengelola')result[field]=null;
 }
 return result;
}

export async function planLocation(input,rows,siad,records){
 const events=locationEvents(rows,siad,records);
 const event=events.find(e=>e.id===input.id);
 const {decision}=input,month=decision==='move'?String(input.month||''):'';
 const confirmedBy=String(input.confirmedBy||'').trim(),note=String(input.note||'').trim();
 if(!event||!['move','no_move'].includes(decision)||confirmedBy.length<2||confirmedBy.length>100||!note||note.length>500)throw new Error('Periksa keputusan, alasan dan nama pengonfirmasi.');
 const {nik,id}=event;
 const person=rows.filter(row=>nikOf(row)===nik);
 const previous=Object.values(records).find(r=>r.nik===nik&&r.original);
 const original=previous?.original||Object.fromEntries(person.map(row=>[monthOf(row),placement(row)]));
 const record={id,nik,decision,month,confirmedBy,note,confirmedAt:new Date().toISOString(),original};
 if(decision==='move'){
  if(!/^2026-(0[1-9]|1[01])$/.test(month)||month>=event.nextMonth)throw new Error('Pilih bulan sebelum perpindahan SIAD berikutnya.');
  if(!event.unitId||!event.unit||!event.channel)throw new Error('Lokasi SIAD tujuan belum lengkap.');
  record.target=await destination(event,rows);
 }
 const next={...records,[id]:record};
 const moves=events.filter(e=>e.nik===nik&&next[e.id]?.target).map(e=>({...next[e.id],end:e.nextMonth}));
 for(let i=1;i<moves.length;i++)if(moves[i].month<=moves[i-1].month)throw new Error('Bulan mulai harus mengikuti urutan perpindahan.');
 const updates=[],changes=new Map();
 let covered=false;
 for(const row of person){
  const m=monthOf(row),move=moves.findLast(v=>v.month<=m&&m<v.end);
  if(move?.id===id)covered=true;
  if(!original[m])continue;
  const target={...original[m],...move?.target};
  if(fields.every(k=>(row[k]??null)===target[k]))continue;
  if(person.filter(r=>monthOf(r)===m).length!==1)throw new Error('NIK ganda pada ASK '+m);
  updates.push({nik,month:m,...target,expected:placement(row)});
  changes.set(row,{...row,...target});
 }
 if(decision==='move'&&!covered)throw new Error('Tidak ada data ASK untuk rentang bulan yang dipilih.');
 return {record,records:next,updates,rows:rows.map(row=>changes.get(row)||row)};
}
