import assert from 'node:assert/strict';
import {askAgentRoleAudit,markAlreadyAlignedJobEvents} from './ask-agent-role-audit.mjs';

const audit={available:true,snapshotMonths:['2026-01','2026-11'],scoreMonths:['2026-01','2026-02','2026-11'],rows:[
 {month:'2026-01',nik:'90000001',name:'Contoh Satu',askJob:'Non Agent',siadExpectedJob:'Agent',janMatch:'mismatch',channel:'Call Center',areaSite:'Call Center',unit:'CC Fiktif'},
 {month:'2026-11',nik:'90000002',name:'Contoh Dua',askJob:'Agent',siadExpectedJob:'Non Agent',janMatch:'match',channel:'Call Center',areaSite:'Call Center',unit:'CC Fiktif'},
]};
const query=params=>new URLSearchParams(params);
assert.equal(askAgentRoleAudit(audit,query({from:'2026-01',to:'2026-11'})).total,2);
assert.deepEqual(askAgentRoleAudit(audit,query({from:'2026-01',to:'2026-02'})).months,['2026-01','2026-02']);
assert.deepEqual(askAgentRoleAudit(audit,query({from:'2026-11',to:'2026-11'})).months,['2026-11']);
assert.deepEqual(askAgentRoleAudit(audit,query({from:'2026-02',to:'2026-10'})).rows,[]);
assert.equal(askAgentRoleAudit(audit,query({direction:'agent_to_non'})).rows[0].nik,'90000002');
assert.deepEqual(askAgentRoleAudit(audit,query({})).options.transitions.map(item=>item.label),['Agent → Non Agent','Non Agent → Agent']);
assert.equal(askAgentRoleAudit(audit,query({transition:'job:Agent|Non Agent'})).total,1);
assert.equal(askAgentRoleAudit(audit,query({transition:'job:Non Agent|Agent'})).rows[0].nik,'90000001');
assert.deepEqual(askAgentRoleAudit(audit,query({})).janMatchCounts,{match:1,mismatch:1,unavailable:0});
assert.equal(askAgentRoleAudit(audit,query({janMatch:'match'})).rows[0].nik,'90000002');
assert.equal(askAgentRoleAudit(audit,query({janMatch:'mismatch'})).rows[0].nik,'90000001');
assert.equal(askAgentRoleAudit(audit,query({janMatch:'invalid'})),null);
assert.equal(askAgentRoleAudit(audit,query({q:'satu'})).rows[0].nik,'90000001');
assert.equal(askAgentRoleAudit(audit,query({q:'2026-11-30'})).rows[0].nik,'90000002');
assert.equal(askAgentRoleAudit(audit,query({direction:'invalid'})),null);
const confirmed={'90000001|2026-04':{decision:'include',confirmedBy:'Fictional Reviewer'}};
assert.deepEqual(askAgentRoleAudit(audit,query({}),confirmed).confirmationCounts,{pending:1,confirmed:1});
assert.equal(askAgentRoleAudit(audit,query({confirmation:'confirmed'}),confirmed).rows[0].nik,'90000001');
assert.equal(askAgentRoleAudit(audit,query({confirmation:'pending'}),confirmed).rows[0].nik,'90000002');
assert.deepEqual(askAgentRoleAudit(audit,query({confirmation:'pending'}),confirmed).options.transitions.map(item=>[item.label,item.count]),[['Agent → Non Agent',1]]);
assert.deepEqual(askAgentRoleAudit(audit,query({confirmation:'confirmed'}),confirmed).options.transitions.map(item=>[item.label,item.count]),[['Non Agent → Agent',1]]);
assert.equal(askAgentRoleAudit(audit,query({confirmation:'invalid'}),confirmed),null);
const jobEvents=markAlreadyAlignedJobEvents([
 {id:'first',month:'2026-04',nik:'90000003',name:'Contoh Tiga',previousJob:'TL',currentJob:'CS',siadJobName:'CS_Reguler',channel:'Call Center'},
 {id:'second',month:'2026-07',nik:'90000004',name:'Contoh Empat',previousJob:'TL',currentJob:'CS',siadJobName:'Frontliner',channel:'Call Center'},
 {id:'third',month:'2026-04',nik:'90000005',name:'Contoh Lima',previousJob:'Agent',currentJob:'Non Agent',siadJobName:'Technical_Support',channel:'Call Center'},
 {id:'fourth',month:'2026-04',nik:'90000006',name:'Contoh Enam',previousJob:'Agent',currentJob:'TL',siadJobName:'Team_Leader',channel:'Call Center'},
 {id:'fifth',month:'2026-06',nik:'90000007',name:'Contoh Tujuh',previousJob:'Agent',currentJob:'Non Agent',siadJobName:'Technical_Support',channel:'Call Center'},
 {id:'sixth',month:'2026-08',nik:'90000007',name:'Contoh Tujuh',previousJob:'Non Agent',currentJob:'TL',siadJobName:'Team_Leader',channel:'Call Center'},
],[
 {nik_siad:'90000003',periode_date:'2026-04-01',job:'CS',job_name:'CS_Reguler'},
 {nik_siad:'90000003',periode_date:'2026-05-01',job:'CS',job_name:'CS_Reguler'},
 {nik_siad:'90000004',periode_date:'2026-07-01',job:'TL',job_name:'Team_Leader'},
 {nik_siad:'90000004',periode_date:'2026-08-01',job:'CS',job_name:'Frontliner'},
 {nik_siad:'90000005',periode_date:'2026-01-01',job:'Agent',job_name:'Agent_Webservice'},
 {nik_siad:'90000006',periode_date:'2026-05-01',job:'TL',job_name:'Team_Leader'},
 {nik_siad:'90000007',periode_date:'2026-09-01',job:'TL',job_name:'Team_Leader'},
]);
assert.deepEqual(jobEvents.map(row=>row.alreadyAligned),[true,false,false,false,false,false]);
assert.deepEqual(jobEvents.map(row=>row.noAskInTransitionPeriod),[false,false,true,false,true,false]);
const jobAudit={...audit,rows:jobEvents};
assert.deepEqual(askAgentRoleAudit(jobAudit,query({confirmation:'pending'})).rows.map(row=>row.nik),['90000004','90000006','90000007']);
assert.deepEqual(askAgentRoleAudit(jobAudit,query({confirmation:'pending'}),{'90000003|2026-04':{decision:'reopened',eventId:'first'}}).rows.map(row=>row.nik),['90000003','90000004','90000006','90000007']);
assert.equal(askAgentRoleAudit(jobAudit,query({confirmation:'confirmed'}),{'90000003|2026-04':{decision:'keep',eventId:'first'}}).total,1);
const sortable={...audit,rows:Array.from({length:26},(_,index)=>({month:'2026-11',nik:`SYN-${String(index).padStart(3,'0')}`,name:`Fictional ${index}`,siadStartDate:`2026-11-${String(index+1).padStart(2,'0')}`,scores:{'2026-11':index},channel:'Call Center'}))};
assert.equal(askAgentRoleAudit(sortable,query({sortKey:'score:2026-11',sortDir:'desc',limit:'25'})).rows[0].scores['2026-11'],25);
assert.equal(askAgentRoleAudit(sortable,query({sortKey:'score:2026-11',sortDir:'desc',limit:'25',page:'2'})).rows[0].scores['2026-11'],0);
assert.equal(askAgentRoleAudit(sortable,query({sortKey:'startDate',sortDir:'asc'})).rows[0].nik,'SYN-000');
assert.equal(askAgentRoleAudit(sortable,query({sortKey:'unknown'})),null);
const avgAudit={...audit,rows:[
 {month:'2026-01',nik:'SYN-101',name:'Fictional Average',scores:{'2026-01':90,'2026-02':0,'2026-11':null},channel:'Call Center'},
 {month:'2026-01',nik:'SYN-102',name:'Fictional Missing',scores:{'2026-01':null,'2026-02':null,'2026-11':null},channel:'Call Center'},
]};
assert.equal(askAgentRoleAudit(avgAudit,query({from:'2026-01',to:'2026-02'})).rows[0].average,45);
assert.equal(askAgentRoleAudit(avgAudit,query({from:'2026-01',to:'2026-01'})).rows[0].average,90);
assert.equal(askAgentRoleAudit(avgAudit,query({from:'2026-01',to:'2026-02'})).rows[1].average,null);
assert.equal(askAgentRoleAudit(avgAudit,query({sortKey:'avg',sortDir:'desc'})).rows[0].nik,'SYN-101');
console.log('PASS: ASK Agent / Non Agent audit filters and month bounds.');
