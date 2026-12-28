import assert from 'node:assert/strict';
import {askWebCaseDecisionRoute,askWebLocationCasesRoute,askWebExcelSyncExportRoute,webReviewPreview} from '../server/ask-web-decisions.mjs';

const env={AUTH_MODE:'microsoft',SUPABASE_ASK_REPORTS_ENABLED:'true',SUPABASE_URL:'https://fictional.supabase.test',SUPABASE_SERVICE_ROLE_KEY:'fictional-key'};
const session={type:'session',oid:'fictional-microsoft-user'};
const jobCase={id:'SYN-10|2026-10',event_type:'job',nik:'SYN-10',case_month:'2026-10',next_month:'2026-12',status:'pending',target:null,
 payload:{id:'SYN-10|2026-10',nik:'SYN-10',month:'2026-10',name:'Fictional Agent',currentJob:'Non Agent',previousJob:'Agent',channel:'GraPARI',areaSite:'Area 1',unit:'Fictional Unit',scores:{'2026-10':85}}};
const locationCase={id:'SYN-11|2026-10',event_type:'location',nik:'SYN-11',case_month:'2026-10',next_month:'2026-12',status:'pending',
 target:{ctp:'Call Center',unit_id:'20',unit_name:'Fictional Center',area:'Fictional Area',regional:'Fictional Region',business_model:'Call Center',mitra_pengelola:'Fictional Partner'},
 payload:{id:'SYN-11|2026-10',nik:'SYN-11',month:'2026-10',name:'Fictional Mover',channel:'Call Center',unit:'Fictional Center',areaSite:'Site 1 · Bandung',region:'Fictional Region'}};
const rows=[{id:'FIC-1',nik_siad:'SYN-10',periode_date:'2026-10-01',employee_name:'Fictional Agent',job:'Agent',job_siad:'Non Agent',kpi_included:true,kuadran_ask:'HAHAKO (HA)',validasi_kpi:'Masuk KPI',catatan_validasi:'',employee_status_siad:'1',attitude:85,skill:85,knowledge:85,skor_akhir:85}];
const input={nik:'SYN-10',eventId:jobCase.id,decision:'exclude',month:'2026-10',reason:'Fictional review reason',confirmedBy:'Fictional Reviewer'};
assert.deepEqual(webReviewPreview(input,jobCase,rows).months[0].after,['Non Agent','Tidak masuk KPI','Non Kuadran']);
const calls=[];
const fetcher=async(url,options)=>{
 calls.push({url,options});
 if(url.includes('ask_review_cases'))return Response.json([jobCase,locationCase]);
 if(url.includes('ask_employees'))return Response.json(rows);
 if(url.includes('ask_audit_confirmation_history'))return Response.json([{id:'web-fictional',event_type:'job',nik:'SYN-10',case_month:'2026-10',confirmed_at:'2026-12-01T00:00:00Z',payload:{type:'job'}}]);
 if(url.includes('ask_review_decision_changes'))return Response.json([]);
 if(url.includes('/rpc/confirm_ask_review_case'))return Response.json({saved:true,changed:1});
 throw Error(`Unexpected fictional request: ${url}`);
};
const request=body=>new Request('https://fictional.test/api/local-ask-transfer-confirmations',{
 method:'POST',headers:{Origin:'https://fictional.test','Sec-Fetch-Site':'same-origin'},body:JSON.stringify(body)
});
assert.equal((await askWebCaseDecisionRoute(request({...input,preview:true}),'job',{fetcher,env})).status,403);
const preview=await askWebCaseDecisionRoute(request({...input,preview:true}),'job',{session,fetcher,env});
assert.equal(preview.status,200);
const version=(await preview.json()).version;
assert.equal((await askWebCaseDecisionRoute(request({...input,version:'wrong'}),'job',{session,fetcher,env})).status,409);
const saved=await askWebCaseDecisionRoute(request({...input,version}),'job',{session,fetcher,env});
assert.equal(saved.status,200);
assert.equal((await saved.json()).changed,1);
assert.equal(JSON.parse(calls.at(-1).options.body).p_actor_user_id,'fictional-microsoft-user');
const location=await askWebLocationCasesRoute(new Request('https://fictional.test/api/local-ask-review-cases?type=location'),{session,fetcher,env});
assert.equal((await location.json()).total,1);
const exportData=await askWebExcelSyncExportRoute(new Request('https://fictional.test/api/local-ask-excel-sync-export'),{session,fetcher,env});
assert.equal((await exportData.json()).history.length,1);
console.log('PASS: ASK web JOB/unit previews, authorization, version checks and RPC call with fictional records');
