import assert from 'node:assert/strict';
import {buildAskReviewCases,askReviewCases} from './ask-review-cases.mjs';

const row=(month,overrides={})=>({periode_date:`${month}-01`,nik_siad:'SYN-001',employee_name:'Fictional Person',ctp:'Call Center',unit_name:'Fictional A',area:'',job:'Agent',job_name:'Agent_Webservice',job_siad:'Agent',job_name_siad:'Agent_Webservice',employee_status_siad:'1',skor_akhir:80,kpi_included:true,...overrides});
const cases=buildAskReviewCases([
 row('2026-01'),
 row('2026-02',{unit_name:'Fictional B'}),
 row('2026-03',{ctp:'E-Care',unit_name:'Fictional B',job_siad:'Non Agent',job_name_siad:'Complaint_Handling_Officer'}),
]);
assert.equal(cases.location.length,2);
assert.equal(cases.location[0].unitChanged,true);
assert.equal(cases.location[1].ctpChanged,true);
assert.equal(cases.mismatch.length,1);
assert.equal(cases.mismatch[0].jobMatch,false);
assert.equal(cases.mismatch[0].jobNameMatch,false);
assert.equal(askReviewCases(cases,new URLSearchParams('type=location&from=2026-03&to=2026-03')).total,1);
assert.equal(askReviewCases(cases,new URLSearchParams('type=mismatch&channel=E-Care')).total,1);
assert.equal(askReviewCases(cases,new URLSearchParams('type=location&detail=ctp')).total,1);
assert.equal(askReviewCases(cases,new URLSearchParams('type=location&employeeStatus=0')).total,0);
assert.equal(askReviewCases(cases,new URLSearchParams('type=mismatch&detail=jobName&inKpi=1')).total,1);
assert.equal(askReviewCases(cases,new URLSearchParams('type=wrong')),null);
assert.equal(buildAskReviewCases([row('2026-01'),row('2026-01'),row('2026-02')]).location.length,0);
console.log('PASS: fictional CTP/Unit Name transitions and same-month SIAD mismatches');
