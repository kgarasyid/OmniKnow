import assert from 'node:assert/strict';
import {localAskDrilldown} from './local-ask-drilldown.mjs';

const scope = {from:'2026-09-01',to:'2026-10-31',view:'talent'};
const placement = (name,area,scores,band,sourceFinal=null)=>
 ['Walk In Mitra','HAHAKO (HA)',['GraPARI',area,'Region Fiktif','U1','Unit Fiktif'],name,scores,band,null,'CSR',sourceFinal];
const data = {placements:{
 '2026-09':{a:placement('CSR A Fiktif','Area 1',[65,65,65],'growth')},
 '2026-10':{
  a:placement('CSR A Fiktif','Area 1',[65,65,65],'excellent',82),
  b:placement('CSR B Fiktif','Area 2',[72,72,72],'good'),
 },
}};
const query = values=>new URLSearchParams({...scope,...values});
const excellent = localAskDrilldown(data,query({band:'excellent'}));
assert.equal(excellent.total,1);
assert.deepEqual(excellent.rows.map(({name,score,month})=>[name,score,month]),[['CSR A Fiktif',82,'2026-10']]);
assert.equal(localAskDrilldown(data,query({band:'growth'})).total,0);
assert.deepEqual(localAskDrilldown(data,query({band:'good',reportArea:'Area 2'})).rows.map(row=>row.name),['CSR B Fiktif']);
assert.equal(localAskDrilldown(data,query({band:'invalid'})),null);
console.log('PASS: Talent Pool names match latest snapshot, selected area, and source final score.');
