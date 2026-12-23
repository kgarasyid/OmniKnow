import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {localAskDrilldown, askUnitDetails} from './local-ask-drilldown.mjs';
import {askFourMonthRanking} from './ask-four-month-ranking.mjs';
import {askTappingMissing} from './ask-tapping-missing.mjs';
const unit=['GraPARI','Area 1','Fictional Region','SYN-U1','Unit Fiksi'];
const placement=mitra=>['Walk In TOMO','HAHAKO (HA)',unit,'CSR Fiksi',[90,90,90],'excellent',{'TO 1':90},'Agent',90,[null,null], 'SYN-1',mitra];
const months=['2026-09','2026-10'];
const data={placements:Object.fromEntries(months.map((m,i)=>[m,{'SYN-1':placement(i?'PT Fiksi Baru':'PT Fiksi Lama')}])),summary:Object.fromEntries(months.map(m=>[m,{locations:{[JSON.stringify(unit)]:{}}}]))};
const query=extra=>new URLSearchParams({from:'2026-09-01',to:'2026-10-31',...extra});
for(const extra of [{view:'roster'},{view:'quadrant',quadrant:'HAHAKO (HA)',mode:'avg'},{view:'tryout'},{view:'dimension',dimension:'attitude',level:'high'}]){
 const result=localAskDrilldown(data,query(extra));
 assert.ok(result.rows.length,JSON.stringify(extra));
 assert.ok(result.rows.every(r=>/^PT Fiksi (Lama|Baru)$/.test(r.mitraPengelola)),JSON.stringify(extra));
 if(extra.mode==='avg'||extra.view==='roster')assert.equal(result.rows[0].mitraPengelola,'PT Fiksi Baru');
}
assert.equal(localAskDrilldown(data,query({view:'ranking'})).top[0].mitraPengelola,'PT Fiksi Baru');
assert.equal(askFourMonthRanking(data,new URLSearchParams({from:'2026-09',to:'2026-10'})).rows[0].mitraPengelola,'PT Fiksi Baru');
assert.equal(askUnitDetails(data,new URLSearchParams({from:'2026-09',to:'2026-10',unit:JSON.stringify(unit),quadrant:'HAHAKO (HA)'}))[0].mitraPengelola,'PT Fiksi Baru');
assert.equal(askTappingMissing(data,new URLSearchParams({from:'2026-09',to:'2026-10'})).rows[0].mitraPengelola,'PT Fiksi Baru');
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(html.match(/function csrMitra\(row\)\{[^}]+\}/)[0],context);
assert.equal(vm.runInContext("csrMitra({mitra_pengelola:' PT Fiksi '})",context),'PT Fiksi');
assert.equal(vm.runInContext('csrMitra({})',context),'—');
for(const m of months)data.placements[m]['SYN-1']=placement(undefined);
assert.equal(askFourMonthRanking(data,new URLSearchParams({from:'2026-09',to:'2026-10'})).rows[0].mitraPengelola,'');
console.log('PASS: CSR mitra survives ASK detail, ranking, tryout, tapping and monthly aggregation; missing values remain unassigned.');
