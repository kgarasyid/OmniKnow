import {createHash} from 'node:crypto';
import {askContextRows} from './ask-review-context.mjs';
import {getSupabaseConfig,invalidateReportCache} from './supabase-data.mjs';
import {jobPreview} from '../scripts/ask-transfer-preview.mjs';

const headers={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const monthPattern=/^2026-(0[1-9]|1[0-2])$/;
const placeFields=['ctp','unit_id','unit_name','area','regional','business_model','mitra_pengelola'];
const sbHeaders=cfg=>({apikey:cfg.key,Authorization:`Bearer ${cfg.key}`,'Content-Type':'application/json'});
const permitted=(env,session)=>env.AUTH_MODE==='microsoft'&&session?.type==='session'&&Boolean(session.oid)||
 env.AUTH_MODE==='supabase'&&Boolean(session);
const writable=(env,session)=>env.AUTH_MODE==='microsoft'&&session?.type==='session'&&Boolean(session.oid)||
 env.AUTH_MODE==='supabase'&&session?.role==='admin';
const enabled=env=>env.SUPABASE_REPORTS_ENABLED==='true'||env.SUPABASE_ASK_REPORTS_ENABLED==='true';
const setup=(env,session,write=false)=>{
 if(!(write?writable(env,session):permitted(env,session)))return {error:'Akses ASK diperlukan.',status:403};
 const cfg=getSupabaseConfig(env);
 return !enabled(env)||!cfg?{error:'Sumber ASK Supabase belum diaktifkan.',status:503}:{cfg};
};

async function personRows(cfg,nik,fetcher){
 const columns='id,periode_date,nik_siad,employee_name,job,job_siad,cek_job,job_name,ctp,unit_id,unit_name,area,regional,business_model,mitra_pengelola,kpi_included,kuadran_ask,validasi_kpi,catatan_validasi,employee_status_siad,attitude,skill,knowledge,skor_akhir';
 const response=await fetcher(`${cfg.url}/rest/v1/ask_employees?select=${encodeURIComponent(columns)}&nik_siad=eq.${encodeURIComponent(nik)}&order=periode_date.asc`,{
  headers:sbHeaders(cfg),signal:AbortSignal.timeout(20000)
 });
 if(!response.ok)throw new Error(`ASK rows: ${response.status}`);
 return response.json();
}

export function webReviewPreview(input,reviewCase,rows){
 const event=reviewCase.payload,nik=reviewCase.nik,month=input.decision==='keep'||input.decision==='no_move'?reviewCase.case_month:String(input.month||'');
 if(!monthPattern.test(month)||month>'2026-11'||month>=reviewCase.next_month)throw new Error('Pilih bulan ASK sebelum perpindahan SIAD berikutnya.');
 if(reviewCase.event_type==='job'){
  if(!['include','exclude','keep'].includes(input.decision))throw new Error('Keputusan JOB tidak valid.');
  if(input.decision==='keep')return {nik,name:event.name,source:event.month,target:event.currentJob,months:[]};
  const person=rows.filter(row=>String(row.nik_siad)===nik&&String(row.periode_date).slice(0,7)<reviewCase.next_month);
  const record={nik,month,decision:input.decision,eventId:reviewCase.id,targetJob:event.currentJob};
  const result=jobPreview(person,[event],{},record,{...event,id:reviewCase.id});
  if(!result.months.length)throw new Error('Tidak ada ASK terdampak untuk bulan ini.');
  return result;
 }
 if(!['move','no_move'].includes(input.decision))throw new Error('Keputusan unit tidak valid.');
 const target=reviewCase.target||{};
 const months=input.decision==='move'?rows.filter(row=>String(row.periode_date).slice(0,7)>=month&&
  String(row.periode_date).slice(0,7)<reviewCase.next_month).map(row=>({
   month:String(row.periode_date).slice(0,7),
   before:placeFields.map(field=>row[field]),after:placeFields.map(field=>target[field]),
   warning:!target.area||!target.regional||!target.business_model?'Mapping lokasi belum lengkap':''
  })):[];
 if(input.decision==='move'&&!months.length)throw new Error('Tidak ada ASK terdampak untuk bulan ini.');
 return {nik,name:event.name,source:event.month,target:input.decision==='move'?`${target.ctp} · ${target.unit_name}`:'Tidak pindah',months};
}

const previewVersion=(input,summary,rows)=>createHash('sha256').update(JSON.stringify([
 Object.fromEntries(Object.entries(input).filter(([key])=>!['preview','version'].includes(key))),
 summary,rows.map(row=>[row.id,row.job,row.kpi_included,row.kuadran_ask,row.ctp,row.unit_id,row.unit_name,row.area,row.regional,row.business_model,row.mitra_pengelola,row.catatan_validasi])
])).digest('hex');

export async function askWebCaseDecisionRoute(request,kind,{session,fetcher=fetch,env=process.env}={}){
 const access=setup(env,session,true);
 if(access.error)return json({error:access.error},access.status);
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 const origin=new URL(request.url).origin;
 if(request.headers.get('origin')!==origin||!['same-origin','none',null].includes(request.headers.get('sec-fetch-site')))
  return json({error:'Permintaan lintas situs ditolak.'},403);
 let input;
 try{const body=await request.text();if(body.length>4096)return json({error:'Permintaan terlalu besar.'},413);input=JSON.parse(body)}
 catch{return json({error:'JSON tidak valid.'},400)}
 const id=String(kind==='job'?input.eventId:input.id||'');
 const decision=String(input.decision||''),reason=String(input.reason||input.note||'').trim(),by=String(input.confirmedBy||'').trim();
 if(!id||id.length>250||reason.length<3||reason.length>500||by.length<2||by.length>100)
  return json({error:'Isi keputusan, alasan, dan nama pemeriksa.'},400);
 try{
  const cases=await askContextRows(access.cfg,'ask_review_cases','id,event_type,nik,case_month,next_month,status,target,payload',fetcher);
  const reviewCase=cases.find(item=>item.id===id&&item.event_type===kind);
  if(!reviewCase||reviewCase.status!=='pending')return json({error:'Kasus berubah. Muat ulang dashboard.'},409);
  const rows=await personRows(access.cfg,reviewCase.nik,fetcher);
  const summary=webReviewPreview({...input,decision},reviewCase,rows);
  const version=previewVersion(input,summary,rows);
  if(input.preview===true)return json({...summary,version,webOnly:true});
  if(input.version!==version)return json({error:'Data berubah. Buka pratinjau lagi.'},409);
  const response=await fetcher(`${access.cfg.url}/rest/v1/rpc/confirm_ask_review_case`,{
   method:'POST',headers:sbHeaders(access.cfg),body:JSON.stringify({p_id:id,p_decision:decision,
    p_month:input.month||reviewCase.case_month,p_reason:reason,p_confirmed_by:by,
    p_actor_user_id:session.userId||session.oid}),signal:AbortSignal.timeout(20000)
  });
  if(!response.ok){console.error('ASK web case RPC:',response.status,await response.text());return json({error:'Konfirmasi gagal. Muat ulang kasus dan periksa keputusan bulanan terkait.'},409)}
  invalidateReportCache();
  return json({...await response.json(),webOnly:true});
 }catch(error){console.error('ASK web case:',error);return json({error:error.message||'Kasus ASK belum tersedia.'},503)}
}

export async function askWebTransferRecordsRoute(request,{session,fetcher=fetch,env=process.env}={}){
 const access=setup(env,session);
 if(access.error)return json({error:access.error},access.status);
 if(request.method!=='GET')return json({error:'Method not allowed'},405);
 try{
  const [history,cases]=await Promise.all([
   askContextRows(access.cfg,'ask_audit_confirmation_history','payload',fetcher),
   askContextRows(access.cfg,'ask_review_cases','id,event_type,nik,status,payload',fetcher)
  ]);
  const items=[...history.map(row=>row.payload).filter(row=>row.type==='job'),
   ...cases.filter(row=>row.event_type==='job'&&row.status==='review').map(row=>row.payload)];
  return json(Object.fromEntries(items.filter(row=>row.confirmation?.month).map(row=>[
   `${row.nik}|${row.confirmation.month}`,row.confirmation
  ])));
 }catch(error){console.error('ASK web transfer records:',error);return json({error:'Konfirmasi JOB belum tersedia.'},503)}
}

export async function askWebLocationCasesRoute(request,{session,fetcher=fetch,env=process.env}={}){
 const access=setup(env,session);
 if(access.error)return json({error:access.error},access.status);
 if(request.method!=='GET')return json({error:'Method not allowed'},405);
 try{
  const query=new URL(request.url).searchParams;
  if(query.get('type')!=='location')return json({available:true,rows:[],total:0,page:1,pages:1,start:0,end:0,options:{areas:[],regions:[],units:[]}});
  const cases=await askContextRows(access.cfg,'ask_review_cases','id,event_type,nik,case_month,status,payload',fetcher);
  const from=query.get('from')||'2026-01',to=query.get('to')||'2026-12',q=(query.get('q')||'').toLowerCase();
  const rows=cases.filter(item=>item.event_type==='location'&&
   (query.get('confirmation')==='confirmed'?item.status==='confirmed':item.status==='pending'))
   .map(item=>({...item.payload,confirmation:item.status==='confirmed'?item.payload.confirmation:null}))
   .filter(row=>row.month>=from&&row.month<=to&&
    (!query.get('channel')||row.channel===query.get('channel'))&&
    (!query.get('areaSite')||row.areaSite===query.get('areaSite'))&&
    (!query.get('region')||row.region===query.get('region'))&&
    (!query.get('unit')||row.unit===query.get('unit'))&&
    (!q||[row.nik,row.name].some(value=>String(value||'').toLowerCase().includes(q))));
  const limit=[25,50,100].includes(Number(query.get('limit')))?Number(query.get('limit')):100;
  const page=Math.min(Math.max(1,Number(query.get('page'))||1),Math.max(1,Math.ceil(rows.length/limit)));
  const start=(page-1)*limit;
  return json({available:true,webOnly:true,rows:query.get('export')==='all'?rows:rows.slice(start,start+limit),uniquePeople:new Set(rows.map(row=>row.nik)).size,
   total:rows.length,page,pages:Math.max(1,Math.ceil(rows.length/limit)),start:rows.length?start+1:0,end:Math.min(rows.length,start+limit),
   options:{areas:[...new Set(rows.map(row=>row.areaSite).filter(Boolean))],
    regions:[...new Set(rows.map(row=>row.region).filter(Boolean))],
    units:[...new Set(rows.map(row=>row.unit).filter(Boolean))]}});
 }catch(error){console.error('ASK web location cases:',error);return json({error:'Kasus unit belum tersedia.'},503)}
}

export async function askWebExcelSyncExportRoute(request,{session,fetcher=fetch,env=process.env}={}){
 const access=setup(env,session,true);
 if(access.error)return json({error:access.error},access.status);
 if(request.method!=='GET')return json({error:'Method not allowed'},405);
 try{
  const [history,changes]=await Promise.all([
   askContextRows(access.cfg,'ask_audit_confirmation_history','id,event_type,nik,case_month,confirmed_at,payload',fetcher),
   askContextRows(access.cfg,'ask_review_decision_changes','history_id,nik,month,before_fields,after_fields',fetcher)
  ]);
  return json({version:1,history:history.filter(row=>row.id.startsWith('web-')),
   changes:changes.filter(row=>row.history_id.startsWith('web-'))});
 }catch(error){console.error('ASK Excel sync export:',error);return json({error:'Ekspor sinkronisasi Excel belum tersedia.'},503)}
}
