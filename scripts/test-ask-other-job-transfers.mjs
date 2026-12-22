import assert from 'node:assert/strict';
import {buildOtherJobTransfers} from './ask-other-job-transfers.mjs';
import {askAgentRoleAudit,markAlreadyAlignedJobEvents} from './ask-agent-role-audit.mjs';

const ask=[
 {periode_date:'2026-01-01',nik_siad:'FIC-1',employee_name:'Fictional CSR',job:'CS',job_name:'Frontliner',ctp:'GraPARI',area:'Area Fictional',unit_name:'GraPARI Fictional',skor_akhir:90},
 {periode_date:'2026-03-01',nik_siad:'FIC-1',employee_name:'Fictional CSR',job:'TL',job_name:'Team_Leader',ctp:'GraPARI',area:'Area Fictional',unit_name:'GraPARI Fictional',skor_akhir:80},
];
const siad={snapshots:[
 {date:'2026-01-26',file:'Fictional January.xlsx',rows:[{nik:'FIC-1',unitType:'grapari',jobName:'Frontliner'}]},
 {date:'2026-03-31',file:'Fictional March.xlsx',rows:[{nik:'FIC-1',unitType:'grapari',jobName:'Team_Leader',employeeStatus:'1'}]},
]};
const rows=buildOtherJobTransfers(ask,siad);
assert.equal(rows.length,1);
assert.equal(rows[0].previousJob,'CS');
assert.equal(rows[0].currentJob,'TL');
assert.equal(rows[0].previousSiadJobName,'Frontliner');
assert.equal(rows[0].siadJobName,'Team_Leader');
const data={available:true,snapshotMonths:['2026-01','2026-03'],scoreMonths:['2026-01','2026-03'],rows};
assert.equal(askAgentRoleAudit(data,new URLSearchParams('direction=other&confirmation=pending')).total,1);
assert.equal(askAgentRoleAudit(data,new URLSearchParams('transition=job%3ACS%7CTL')).total,1);
assert.equal(askAgentRoleAudit(data,new URLSearchParams('transition=job%3ACS%7CFOS')).total,0);
assert.equal(askAgentRoleAudit(data,new URLSearchParams('direction=other&confirmation=confirmed')).total,0);
const confirmation={decision:'include',eventId:rows[0].id,confirmedBy:'Fictional Reviewer'};
const confirmed=buildOtherJobTransfers(ask,siad,{[rows[0].id]:confirmation});
assert.equal(askAgentRoleAudit({...data,rows:confirmed},new URLSearchParams('confirmation=confirmed'),{'FIC-1|2026-03':confirmation}).total,1);
const roleAsk=[{periode_date:'2026-03-01',nik_siad:'FIC-2',employee_name:'Fictional Agent',job:'Agent',job_name:'Agent_Webservice',skor_akhir:85}];
const roleSiad={snapshots:[
 {date:'2026-01-26',file:'Fictional January.xlsx',rows:[{nik:'FIC-2',unitType:'webservice',jobName:'Agent_Webservice'}]},
 {date:'2026-03-31',file:'Fictional March.xlsx',rows:[{nik:'FIC-2',unitType:'webservice',jobName:'Quality_Assurance'}]},
]};
const roleTransfers=buildOtherJobTransfers(roleAsk,roleSiad);
assert.equal(roleTransfers.length,1);
assert.deepEqual([roleTransfers[0].previousJob,roleTransfers[0].currentJob],['Agent','Non Agent']);
assert.equal(buildOtherJobTransfers(roleAsk,roleSiad,{},[{nik:'FIC-2',month:'2026-03'}]).length,0);
const aligned=markAlreadyAlignedJobEvents([{
 nik:'FIC-3',month:'2026-03',currentJob:'FOS',siadJobName:'Front_Office_Support',
}], [
 {nik_siad:'FIC-3',periode_date:'2026-03-01',job:'FOS',job_name:'Front_Office_Support'},
 {nik_siad:'FIC-3',periode_date:'2026-05-01',job:'TL',job_name:'Team_Leader'},
]);
assert.equal(aligned[0].alreadyAligned,true);
const mismatched=markAlreadyAlignedJobEvents([{
 nik:'FIC-4',month:'2026-10',currentJob:'FOS',siadJobName:'Front_Office_Support',
}], [{nik_siad:'FIC-4',periode_date:'2026-10-01',job:'CS',job_name:'Frontliner'}]);
assert.equal(mismatched[0].alreadyAligned,false);
console.log('Fictional other JOB transfer tests passed');
