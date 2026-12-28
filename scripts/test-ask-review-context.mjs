import assert from 'node:assert/strict';
import {askAuditHistoryRoute,askSiadStatuses,storedAskAuditHistory} from '../server/ask-review-context.mjs';
import {askFourMonthRanking} from './ask-four-month-ranking.mjs';

const cfg={url:'https://fictional.supabase.test',key:'fictional-key'};
const fakeFetch=async url=>{
 if(url.includes('ask_siad_status_snapshots'))return Response.json([
  {snapshot_month:'2026-09',statuses:{'SYN-1':'1'}},
  {snapshot_month:'2026-10',statuses:{'SYN-1':'0'}}
 ]);
 if(url.includes('ask_audit_confirmation_history'))return Response.json([
  {payload:{nik:'SYN-1',month:'2026-10',name:'Fictional Employee',type:'job',channel:'GraPARI',areaSite:'Area 1',region:'Fictional Region',unit:'Unit One',confirmation:{confirmedAt:'2026-12-01T00:00:00Z',confirmedBy:'Fictional Reviewer',decision:'exclude'}}},
  {payload:{nik:'SYN-2',month:'2026-10',name:'Fictional Employee Two',type:'location',channel:'GraPARI',areaSite:'Area 2',region:'Fictional Region',unit:'Unit Two',confirmation:{confirmedAt:'2026-12-02T00:00:00Z',confirmedBy:'Fictional Reviewer',decision:'move'}}}
 ]);
 if(url.includes('ask_review_cases'))return Response.json([{
  id:'SYN-3|2026-10',event_type:'job',nik:'SYN-3',case_month:'2026-10',next_month:'2026-12',status:'pending',
  payload:{id:'SYN-3|2026-10',nik:'SYN-3',month:'2026-10',name:'Fictional Pending',channel:'GraPARI',areaSite:'Area 1',region:'Fictional Region',unit:'Unit One',direction:'agent_to_non',currentJob:'Non Agent',scores:{'2026-10':80}}
 }]);
 throw Error('Unexpected table');
};

const statuses=await askSiadStatuses(cfg,fakeFetch);
assert.equal(statuses.get('2026-10').get('SYN-1'),'0');
const placement=[null,'BELUM TERSEDIA',['GraPARI','Area 1','Fictional Region','1','Unit One'],'Fictional Employee',[80,80,80],'unclassified',null,'Agent',80,null,'SYN-1','Fictional Partner','Frontliner',true,'','1'];
const data={placements:{'2026-09':{'SYN-1':placement},'2026-10':{}}};
const inactive=askFourMonthRanking(data,new URLSearchParams('from=2026-09&to=2026-10&status=inactive'),null,[],false,statuses);
assert.equal(inactive.total,1);
assert.equal(inactive.rows[0].employeeStatus,'0');

const fakeRows=(await fakeFetch('ask_audit_confirmation_history')).json();
const records=(await fakeRows).map(row=>row.payload);
const all=storedAskAuditHistory(records,new URLSearchParams('from=2026-01&to=2026-11&history=1'));
assert.equal(all.total,2);
assert.equal(all.confirmationCounts.confirmed,2);
assert.equal(all.readOnly,true);
assert.deepEqual(all.rows.map(row=>row.type),['location','job']);
const jobs=storedAskAuditHistory(records,new URLSearchParams('from=2026-01&to=2026-11&history=1&historyType=job'));
assert.equal(jobs.total,1);
assert.equal(jobs.counts.location,1);
const route=await askAuditHistoryRoute(new Request('https://fictional.test/api/local-ask-job-audit?history=1'),{
 session:{role:'user'},fetcher:fakeFetch,env:{AUTH_MODE:'supabase',SUPABASE_ASK_REPORTS_ENABLED:'true',SUPABASE_URL:cfg.url,SUPABASE_SERVICE_ROLE_KEY:cfg.key}
});
assert.equal(route.status,200);
assert.equal((await route.json()).total,2);
const pending=await askAuditHistoryRoute(new Request('https://fictional.test/api/local-ask-job-audit?confirmation=pending'),{
 session:{role:'user'},fetcher:fakeFetch,env:{AUTH_MODE:'supabase',SUPABASE_ASK_REPORTS_ENABLED:'true',SUPABASE_URL:cfg.url,SUPABASE_SERVICE_ROLE_KEY:cfg.key}
});
assert.equal((await pending.json()).total,1);
assert.equal((await askAuditHistoryRoute(new Request('https://fictional.test/api/local-ask-job-audit'),{
 fetcher:fakeFetch,env:{AUTH_MODE:'supabase',SUPABASE_ASK_REPORTS_ENABLED:'true',SUPABASE_URL:cfg.url,SUPABASE_SERVICE_ROLE_KEY:cfg.key}
})).status,403);
console.log('PASS: web ASK status snapshots and confirmed history with fictional records');
