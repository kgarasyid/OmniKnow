import {getSupabaseConfig} from './supabase-data.mjs';

const headers={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers});
const sbHeaders=cfg=>({apikey:cfg.key,Authorization:`Bearer ${cfg.key}`});
const reportsEnabled=env=>env.SUPABASE_REPORTS_ENABLED==='true'||env.SUPABASE_ASK_REPORTS_ENABLED==='true';

async function getRows(cfg,table,select,fetcher=fetch){
 const rows=[];
 for(let offset=0;;offset+=1000){
  const response=await fetcher(`${cfg.url}/rest/v1/${table}?select=${encodeURIComponent(select)}&limit=1000&offset=${offset}`,{
   headers:sbHeaders(cfg),signal:AbortSignal.timeout(20000)
  });
  if(!response.ok)throw new Error(`Supabase ${table}: ${response.status}`);
  const page=await response.json();rows.push(...page);
  if(page.length<1000)break;
 }
 return rows;
}

export async function askSiadStatuses(cfg,fetcher=fetch){
 const snapshots=await getRows(cfg,'ask_siad_status_snapshots','snapshot_month,statuses',fetcher);
 return new Map(snapshots.map(({snapshot_month,statuses})=>[
  snapshot_month,new Map(Object.entries(statuses||{}).map(([nik,status])=>[nik,String(status)]))
 ]));
}

export function storedAskAuditHistory(records,query){
 const from=query.get('from')||'2026-01',to=query.get('to')||'2026-12';
 const channel=query.get('channel'),area=query.get('areaSite'),region=query.get('region'),unit=query.get('unit');
 const type=query.get('historyType'),q=(query.get('q')||'').trim().toLowerCase();
 const period=records.filter(row=>row.month>=from&&row.month<=to&&(!channel||row.channel===channel));
 const scoped=period.filter(row=>(!area||row.areaSite===area)&&(!region||row.region===region)&&(!unit||row.unit===unit)&&
  (!q||[row.name,row.nik,row.siadStartDate,row.confirmation?.confirmedBy,row.previousUnit,row.unit]
   .some(value=>String(value||'').toLowerCase().includes(q))));
 const list=scoped.filter(row=>!type||type===row.type).sort((a,b)=>
  String(b.confirmation?.confirmedAt||'').localeCompare(String(a.confirmation?.confirmedAt||'')));
 const limit=[25,50,100].includes(Number(query.get('limit')))?Number(query.get('limit')):100;
 const pages=Math.max(1,Math.ceil(list.length/limit)),page=Math.min(pages,Math.max(1,Number(query.get('page'))||1));
 const start=(page-1)*limit;
 return {available:true,readOnly:true,uniquePeople:new Set(list.map(row=>row.nik)).size,total:list.length,page,pages,
  start:list.length?start+1:0,end:Math.min(list.length,start+limit),
  counts:{mapping:scoped.filter(row=>row.type==='mapping').length,job:scoped.filter(row=>row.type==='job').length,
   location:scoped.filter(row=>row.type==='location').length},
  confirmationCounts:{confirmed:scoped.length},
  options:{areas:[...new Set(period.map(row=>row.areaSite).filter(Boolean))].sort(),
   regions:[...new Set(period.filter(row=>!area||row.areaSite===area).map(row=>row.region).filter(Boolean))].sort(),
   units:[...new Set(period.filter(row=>(!area||row.areaSite===area)&&(!region||row.region===region)).map(row=>row.unit).filter(Boolean))].sort()},
  rows:query.get('history')==='1'?(query.get('export')==='all'?list:list.slice(start,start+limit)):[]};
}

export async function askAuditHistoryRoute(request,{session,fetcher=fetch,env=process.env}={}){
 if(!['GET','HEAD'].includes(request.method))return json({error:'Method not allowed'},405);
 if(!((env.AUTH_MODE==='microsoft'&&session?.type==='session'&&Boolean(session.oid))||
  (env.AUTH_MODE==='supabase'&&Boolean(session))))
  return json({error:'Sesi ASK diperlukan.'},403);
 if(!reportsEnabled(env))return json({error:'Riwayat ASK web belum diaktifkan.'},503);
 const cfg=getSupabaseConfig(env);
 if(!cfg)return json({error:'Sumber ASK Supabase belum tersedia.'},503);
 try{
  const records=await getRows(cfg,'ask_audit_confirmation_history','payload',fetcher);
  const report=storedAskAuditHistory(records.map(row=>row.payload),new URL(request.url).searchParams);
  return request.method==='HEAD'?new Response(null,{headers}):json(report);
 }catch(error){console.error('ASK audit history:',error);return json({error:'Riwayat ASK web belum tersedia.'},503)}
}
