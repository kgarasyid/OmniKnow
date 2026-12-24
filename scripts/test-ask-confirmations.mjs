import assert from 'node:assert/strict';
import {askMonthlyConfirmationRoute,askDecisionRecords} from '../server/ask-confirmations.mjs';

const env={AUTH_MODE:'supabase',SUPABASE_ASK_REPORTS_ENABLED:'true',SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fictional-server-key'};
const session={role:'admin',userId:'fictional-admin'};
const input={nik:'SYN-001',fromMonth:'2026-01',toMonth:'2026-01',decision:'excluded',reason:'Contoh data fiktif',confirmedBy:'Penguji'};
const request=(method,body,origin='https://example.test')=>new Request('https://example.test/api/local-ask-monthly-decisions',{method,headers:{...(origin?{Origin:origin}:{}),'Sec-Fetch-Site':'same-origin'},...(body?{body:JSON.stringify(body)}:{})});
const calls=[];
const fetcher=async(url,options)=>{
 calls.push({url,options});
 if(url.includes('/rpc/'))return Response.json(1);
 if(url.includes('ask_monthly_confirmations'))return Response.json([{
  nik:'SYN-001',month:'2026-01',from_month:'2026-01',to_month:'2026-01',
  decision:'excluded',reason:'Contoh data fiktif',confirmed_by:'Penguji',confirmed_at:'2026-01-01T00:00:00Z',history:[]
 }]);
 if(url.includes('ask_employees'))return Response.json([{
  nik_siad:'SYN-001',periode_date:'2026-01-01',employee_name:'Agen Fiktif',job:'CS',job_name:'CS',
  ctp:'GraPARI',area:'Jakarta',regional:'Jabodetabek',unit_name:'Unit Fiktif',mitra_pengelola:'Mitra Fiktif',skor_akhir:75
 }]);
 throw Error('Unexpected URL');
};

assert.equal((await askMonthlyConfirmationRoute(request('POST',input),{session:{role:'user'},fetcher,env})).status,403);
assert.equal((await askMonthlyConfirmationRoute(request('POST',input,'https://other.test'),{session,fetcher,env})).status,403);
assert.equal((await askMonthlyConfirmationRoute(request('POST',{...input,decision:'unknown'}),{session,fetcher,env})).status,400);
assert.equal(calls.length,0);
const saved=await askMonthlyConfirmationRoute(request('POST',input),{session,fetcher,env});
assert.equal(saved.status,200);assert.deepEqual(await saved.json(),{saved:true,changed:1});
assert.equal(JSON.parse(calls[0].options.body).p_actor_user_id,'fictional-admin');
const loaded=await askMonthlyConfirmationRoute(request('GET'),{session,fetcher,env});
assert.equal(loaded.status,200);
const data=await loaded.json();assert.equal(data.rows.length,1);assert.equal(data.rows[0].nik,'SYN-001');
assert.equal(Object.keys(await askDecisionRecords({url:env.SUPABASE_URL,key:env.SUPABASE_SERVICE_ROLE_KEY},fetcher)).length,1);
const microsoftEnv={...env,AUTH_MODE:'microsoft'};
const microsoftSession={type:'session',oid:'fictional-microsoft-user'};
assert.equal((await askMonthlyConfirmationRoute(request('GET'),{fetcher,env:microsoftEnv})).status,403);
assert.equal((await askMonthlyConfirmationRoute(request('GET'),{session:microsoftSession,fetcher,env:microsoftEnv})).status,200);
assert.equal((await askMonthlyConfirmationRoute(request('GET'),{session:{role:'user'},fetcher,env})).status,200);
assert.equal(calls.filter(call=>call.url.includes('ask_employees')).length,1,'ranking tabs should reuse monthly decision source');
const microsoftSaved=await askMonthlyConfirmationRoute(request('POST',input),{session:microsoftSession,fetcher,env:microsoftEnv});
assert.equal(microsoftSaved.status,200);
assert.equal(JSON.parse(calls.at(-1).options.body).p_actor_user_id,'fictional-microsoft-user');
assert.equal((await askMonthlyConfirmationRoute(request('GET'),{session,fetcher,env})).status,200);
assert.equal(calls.filter(call=>call.url.includes('ask_employees')).length,2,'saving a decision should refresh the cached source');
console.log('PASS: monthly ASK authenticated read and authorized write with fictional data');
