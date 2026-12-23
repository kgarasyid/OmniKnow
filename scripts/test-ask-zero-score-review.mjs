import assert from 'node:assert/strict';
import {ASK_ZERO_REVIEW_MONTHS,askZeroScoreReviewCases} from './ask-zero-score-review.mjs';

const zero=Object.fromEntries(ASK_ZERO_REVIEW_MONTHS.map(month=>[month,0]));
const included=Object.fromEntries(ASK_ZERO_REVIEW_MONTHS.map(month=>[month,true]));
const jobs=Object.fromEntries(ASK_ZERO_REVIEW_MONTHS.map(month=>[month,'Agent']));
const base={id:'SYN-001',name:'Fictional Agent',job:'Agent',channel:'Call Center',areaSite:'Fictional Site',unit:'Fictional Unit',region:'Fictional Region',mitraPengelola:'Fictional Mitra',scores:zero,kpiIncludedByMonth:included,jobs};
const cases=askZeroScoreReviewCases([
 base,
 {...base,id:'SYN-002',scores:{...zero,'2026-02':null}},
 {...base,id:'SYN-003',kpiIncludedByMonth:{...included,'2026-03':false}},
 {...base,id:'SYN-004',jobs:{...jobs,'2026-04':'Non Agent'}},
 {...base,id:'SYN-005',scores:{...zero,'2026-11':1}},
]);
assert.equal(cases.total,1);
assert.equal(cases.rows[0].nik,'SYN-001');
assert.equal(cases.rows[0].reviewReason,'Perlu Review ASK');
assert.equal(cases.rows[0].region,'Fictional Region');
assert.equal(cases.rows[0].mitraPengelola,'Fictional Mitra');
assert.equal(cases.months.length,11);
assert.equal(cases.options.units[0],'Fictional Unit');
console.log('PASS: zero-score review requires eleven zero scores, KPI inclusion, and eligible JOB.');
