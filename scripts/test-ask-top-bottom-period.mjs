import assert from 'node:assert/strict';
import { localAskDrilldown } from './local-ask-drilldown.mjs';

const placement = (name,score) => ['Call In','LOLOKO (LA)',
  ['Call Center','','Region Fiktif','CC','Unit Fiktif'],name,[score,score,score]];
const data = {placements:{
  '2026-01':{a:placement('CSR Fiktif A',100)},
  '2026-07':{a:placement('CSR Fiktif A',10),b:placement('CSR Fiktif B',35)},
  '2026-08':{a:placement('CSR Fiktif A',20),b:placement('CSR Fiktif B',35),d:placement('CSR Fiktif D',100)},
  '2026-09':{a:placement('CSR Fiktif A',30),b:placement('CSR Fiktif B',35),d:placement('CSR Fiktif D',100),e:placement('CSR Fiktif E',50)},
  '2026-10':{a:placement('CSR Fiktif A',40),b:placement('CSR Fiktif B',35),c:placement('CSR Fiktif C',80),e:placement('CSR Fiktif E',60)},
  '2026-11':{a:placement('CSR Fiktif A',100)},
}};
const ranking = (from,to) => localAskDrilldown(data,new URLSearchParams({
  from,to,view:'ranking',bottomBy:'ctp',limit:'5',minMonths:'3',
}));

const october = ranking('2026-08-01','2026-10-31');
assert.deepEqual(october.periodRange,['2026-08','2026-10']);
assert.deepEqual(october.rankingsByCtp[0].top.map(row=>[row.name,row.score]),
  [['CSR Fiktif B',35],['CSR Fiktif A',30]]);
assert.deepEqual(october.rankingsByCtp[0].bottom.map(row=>[row.name,row.score]),
  [['CSR Fiktif A',30],['CSR Fiktif B',35]]);
assert.deepEqual(october.limitedHistory.rows.map(row=>[row.name,row.threeMonthCount]),
  [['CSR Fiktif C',1],['CSR Fiktif E',2]]);

const september = ranking('2026-07-01','2026-09-30');
assert.deepEqual(september.periodRange,['2026-07','2026-09']);
assert.equal(september.rankingsByCtp[0].bottom[0].score,20);
assert.equal(september.rankingsByCtp[0].top[0].name,'CSR Fiktif B');
assert.equal(september.limitedHistory.total,2);
console.log('PASS: Top & Bottom require all 3 recent months and separate incomplete histories.');
