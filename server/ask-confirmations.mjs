import {monthlyDecisionReport} from '../scripts/ask-monthly-decisions.mjs';
import {getSupabaseConfig,invalidateReportCache,invalidateSupabaseSnapshots,onReportCacheInvalidate} from './supabase-data.mjs';

const headers={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const sbHeaders=cfg=>({apikey:cfg.key,Authorization:`Bearer ${cfg.key}`,'Content-Type':'application/json'});
const enabled=env=>env.SUPABASE_ASK_REPORTS_ENABLED==='true'||env.SUPABASE_REPORTS_ENABLED==='true';
const reportSourceCache=new Map();
const REPORT_SOURCE_TTL_MS=5*60_000;
const DECISION_CACHE_TTL_MS=5*60_000;
let decisionCache={key:'',ts:0,data:null,pending:null};
onReportCacheInvalidate(()=>{decisionCache={key:'',ts:0,data:null,pending:null};reportSourceCache.clear();});

async function getRows(cfg,table,select,filter='',fetcher=fetch){
 const rows=[];
 for(let offset=0;;offset+=1000){
  const response=await fetcher(`${cfg.url}/rest/v1/${table}?select=${encodeURIComponent(select)}&limit=1000&offset=${offset}${filter}`,{headers:sbHeaders(cfg),signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error(`Supabase ${table}: ${response.status}`);
  const page=await response.json();rows.push(...page);
  if(page.length<1000)break;
 }
 return rows;
}

export async function askDecisionRecords(cfg,fetcher=fetch){
 const canCache=fetcher===globalThis.fetch;
 const key=`${cfg.url}|${cfg.key}`;
 if(canCache&&decisionCache.key===key&&decisionCache.data&&Date.now()-decisionCache.ts<DECISION_CACHE_TTL_MS){
  return decisionCache.data;
 }
 if(canCache&&decisionCache.key===key&&decisionCache.pending)return decisionCache.pending;
 const load=async()=>{
  const rows=await getRows(cfg,'ask_monthly_confirmations','nik,month,from_month,to_month,decision,reason,confirmed_by,confirmed_at,history','&order=month.asc,nik.asc',fetcher);
  const records=Object.fromEntries(rows.map(row=>[`${row.nik}|${row.month}`,{
   nik:row.nik,month:row.month,fromMonth:row.from_month,toMonth:row.to_month,
   decision:row.decision,reason:row.reason,confirmedBy:row.confirmed_by,
   confirmedAt:row.confirmed_at,history:row.history||[]
  }]));
  if(canCache)decisionCache={key,ts:Date.now(),data:records,pending:null};
  return records;
 };
 if(!canCache)return load();
 const pending=load().catch(err=>{if(decisionCache.pending===pending)decisionCache.pending=null;throw err});
 decisionCache={key,ts:0,data:null,pending};
 return pending;
}

async function monthlyReportSource(cfg,fetcher){
 const cached=reportSourceCache.get(cfg.url);
 if(cached&&Date.now()-cached.ts<REPORT_SOURCE_TTL_MS)return cached.pending;
 const pending=(async()=>{
  const records=await askDecisionRecords(cfg,fetcher);
  const niks=[...new Set(Object.values(records).map(record=>record.nik))];
  const groups=[];
  for(let i=0;i<niks.length;i+=80)groups.push(niks.slice(i,i+80).map(value=>`"${value.replaceAll('"','')}"`).join(','));
  const pages=await Promise.all(groups.map(group=>getRows(cfg,'ask_employees','nik_siad,periode_date,employee_name,job,job_name,ctp,area,regional,unit_name,mitra_pengelola,skor_akhir',`&nik_siad=in.(${encodeURIComponent(group)})&order=id.asc`,fetcher)));
  return {records,rows:pages.flat()};
 })().catch(error=>{if(reportSourceCache.get(cfg.url)?.pending===pending)reportSourceCache.delete(cfg.url);throw error});
 reportSourceCache.set(cfg.url,{ts:Date.now(),pending});
 return pending;
}

export async function askMonthlyConfirmationRoute(request,{session,fetcher=fetch,env=process.env}={}){
 const microsoft=env.AUTH_MODE==='microsoft'&&session?.type==='session'&&Boolean(session.oid);
 const supabase=env.AUTH_MODE==='supabase'&&Boolean(session);
 if(!microsoft&&!supabase)return json({error:'Sesi ASK diperlukan.'},403);
 const cfg=getSupabaseConfig(env);
 if(!enabled(env)||!cfg)return json({error:'Sumber ASK Supabase belum diaktifkan di deployment.'},503);
 if(request.method==='GET'){
  try{
   const {records,rows}=await monthlyReportSource(cfg,fetcher);
   return json({available:true,rows:monthlyDecisionReport(rows,records,new URL(request.url).searchParams)});
  }catch(error){console.error('ASK monthly decisions read:',error);return json({error:'Keputusan bulanan belum tersedia.'},503)}
 }
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 if(!microsoft&&session.role!=='admin')return json({error:'Akses admin diperlukan untuk konfirmasi ASK.'},403);
 const origin=new URL(request.url).origin;
 if(request.headers.get('origin')!==origin||!['same-origin','none',null].includes(request.headers.get('sec-fetch-site')))
  return json({error:'Permintaan lintas situs ditolak.'},403);
 let input;
 try{
  const body=await request.text();if(body.length>4096)return json({error:'Permintaan terlalu besar.'},413);
  input=JSON.parse(body);
 }catch{return json({error:'JSON tidak valid.'},400)}
 const nik=String(input.nik||'').trim(),from=String(input.fromMonth||''),to=String(input.toMonth||from);
 const decision=String(input.decision||''),reason=String(input.reason||'').trim(),by=String(input.confirmedBy||'').trim();
 if(!nik||nik.length>40||!/^20\d\d-(0[1-9]|1[0-2])$/.test(from)||!/^20\d\d-(0[1-9]|1[0-2])$/.test(to)||to<from||
  !['verified','excluded','include_review','exclude_review'].includes(decision)||reason.length<3||reason.length>500||by.length<2||by.length>100)
  return json({error:'Status, bulan, keterangan, atau pemeriksa tidak valid.'},400);
 try{
  const response=await fetcher(`${cfg.url}/rest/v1/rpc/confirm_ask_monthly_decision`,{
   method:'POST',headers:sbHeaders(cfg),body:JSON.stringify({p_nik:nik,p_from_month:from,p_to_month:to,p_decision:decision,p_reason:reason,p_confirmed_by:by,p_actor_user_id:session.userId||session.oid}),signal:AbortSignal.timeout(20000)
  });
  if(!response.ok){console.error('ASK monthly decision RPC:',response.status,await response.text());return json({error:'Konfirmasi gagal. Periksa data ASK bulan tersebut dan coba lagi.'},response.status===400?400:503)}
  const changed=await response.json();reportSourceCache.delete(cfg.url);invalidateReportCache();
  await invalidateSupabaseSnapshots(cfg,['ask_summary'],fetcher);
  return json({saved:true,changed});
 }catch(error){console.error('ASK monthly decision write:',error);return json({error:'Supabase belum dapat menyimpan keputusan.'},503)}
}
