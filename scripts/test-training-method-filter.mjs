import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {localLearningReport} from './local-learning.mjs';

const pair = (id,method,program,date,pre,post) => ({
  id,date,session:[date,program.toLowerCase(),'Batch Fiktif',method.toLowerCase()],
  name:id === 'FIKTIF-A' ? 'Alya Fiktif' : 'Bima Fiktif',
  job:id === 'FIKTIF-A' ? 'Agent' : 'Supervisor',
  type:'Hard Skill',program,channel:'GraPARI',area:id === 'FIKTIF-A' ? 'Area 1' : 'Area 2',
  region:id === 'FIKTIF-A' ? 'Region A' : 'Region B',
  unit:id === 'FIKTIF-A' ? 'Unit A' : 'Unit B',pre,post,
});
const data = {hasTraining:true,hasTryout:false,tryout:[],hardSkill:[],training:[
  pair('FIKTIF-A','Offline','Bad Ticket','2026-10-01',50,60),
  pair('FIKTIF-A','Online','Bad Ticket','2026-10-02',60,60),
  pair('FIKTIF-B','Online','Bad Ticket','2026-10-02',70,75),
  pair('FIKTIF-B','Online','ACS Booster','2026-10-03',80,70),
]};
const report = localLearningReport(data,new URLSearchParams({from:'2026-10-01',to:'2026-10-31'}));
assert.deepEqual(report.testBreakdown.pairDetails.map(row=>row.method),['Offline','Online','Online','Online']);

const context = vm.createContext({el:value=>value,trainingFixture:report.training,breakdownFixture:report.testBreakdown});
vm.runInContext(await readFile(new URL('../dashboard-insights.js',import.meta.url),'utf8'),context);
const render = code => vm.runInContext(`${code};dashboardTestDeepDive(trainingFixture,breakdownFixture)`,context);
const all = render("setTestDeepDiveMethod('');setTestDeepDiveProgram('')");
assert.match(all,/data-test-method="Offline" aria-pressed="false">Offline \(1\)/);
assert.match(all,/data-test-method="Online" aria-pressed="false">Online \(3\)/);
assert.match(all,/class="canvas-test-donut-total"[^>]*>4<\/text>/);

const onlineBadTicket = render("setTestDeepDiveMethod('Online');setTestDeepDiveProgram('Bad Ticket')");
assert.match(onlineBadTicket,/data-test-method="Online" aria-pressed="true">Online \(2\)/);
assert.match(onlineBadTicket,/data-test-program="Bad Ticket" aria-pressed="true">Bad Ticket \(2\)/);
assert.match(onlineBadTicket,/class="canvas-test-donut-total"[^>]*>2<\/text>/);
assert.match(onlineBadTicket,/Daftar peserta · Semua hasil · Online · Bad Ticket \(2 hasil\)/);
const naik = render("setTestDeepDiveMovement('naik')");
assert.match(naik,/Daftar peserta · Naik · Online · Bad Ticket \(1 hasil\)/);
const searched = render("setTestDeepDiveMovement('');testDeepDiveFilters.q='alya'");
assert.match(searched,/Daftar peserta · Semua hasil · Online · Bad Ticket \(1 hasil\)/);
assert.match(searched,/Alya Fiktif/);
assert.doesNotMatch(searched,/Bima Fiktif<\/strong>/);
const narrowed = render("testDeepDiveFilters.q='';testDeepDiveFilters.job='Supervisor';testDeepDiveFilters.areaSite='Area 2';testDeepDiveFilters.region='Region B';testDeepDiveFilters.unit='Unit B';setTestDeepDiveOrder('post-asc')");
assert.match(narrowed,/Daftar peserta · Semua hasil · Online · Bad Ticket \(1 hasil\)/);
assert.match(narrowed,/value="post-asc" selected/);
assert.match(narrowed,/Bima Fiktif<\/strong>/);
assert.doesNotMatch(narrowed,/Alya Fiktif<\/strong>/);
console.log('PASS: method and material filters keep chart, tabs, and detail counts aligned.');
