import assert from 'node:assert/strict';
import {applyAskTransferKpiOverrides} from './ask-transfer-kpi-overrides.mjs';
import {buildAskSummaryAndPlacements} from '../server/supabase-data.mjs';
import {askFourMonthRanking} from './ask-four-month-ranking.mjs';

const row=(month,score,status='1')=>({
 periode_date:`${month}-01`,nik_siad:'SYN-001',employee_name:'Fictional Agent',job:'Agent',
 job_name:'Agent_Webservice',ctp:'Call Center',business_model:'',area:'',regional:'Fictional Region',
 unit_id:'SYN-UNIT',unit_name:'CC Fictional',mitra_pengelola:'Fictional Vendor',
 attitude:score,skill:score,knowledge:score,skor_akhir:score,
 kuadran_ask:score>=80?'HAHAKO (HA)':'LOLOKO (LA)',kpi_included:true,employee_status_siad:status,
});
const source=[row('2026-01',90),row('2026-02',80),row('2026-03',70),row('2026-04',60)];
const events=[{nik:'SYN-001',currentJob:'Non Agent'}];
const exclude={'SYN-001|2026-03':{nik:'SYN-001',month:'2026-03',decision:'exclude',confirmedBy:'Fictional Reviewer',reason:'Fictional transfer'}};
const applied=applyAskTransferKpiOverrides(source,exclude,events);
assert.equal(applied.appliedRows,2);
assert.equal(source[2].job,'Agent');
assert.equal(applied.rows[2].kuadran_ask,'Non Kuadran');
assert.equal(applied.rows[2].validasi_kpi,'Tidak Masuk KPI');
assert.deepEqual(applied.rows.map(item=>[item.job,item.kpi_included]),[
 ['Agent',true],['Agent',true],['Non Agent',false],['Non Agent',false],
]);
const data=buildAskSummaryAndPlacements(applied.rows,null).ask;
assert.equal(data.summary['2026-03'].excluded,1);
assert.equal(data.summary['2026-04'].excluded,1);
assert.equal(data.placements['2026-03']['SYN-001'],undefined);
const query=new URLSearchParams('from=2026-01&to=2026-04');
assert.equal(askFourMonthRanking(data,query).total,0);
assert.equal(askFourMonthRanking(data,new URLSearchParams('from=2026-01&to=2026-04&status=inactive')).total,1);

const include={...exclude,'SYN-001|2026-04':{nik:'SYN-001',month:'2026-04',decision:'include',confirmedBy:'Fictional Reviewer',reason:'Fictional exception'}};
const included=applyAskTransferKpiOverrides(source.map((item,index)=>index===3?{...item,kuadran_ask:'Non Kuadran'}:item),include,events).rows;
assert.equal(included[3].kuadran_ask,'LOLOKO (LA)');
assert.equal(included[3].validasi_kpi,'Masuk KPI');
const includedData=buildAskSummaryAndPlacements(included,null).ask;
assert.equal(includedData.summary['2026-04'].excluded,0);
assert.equal(includedData.placements['2026-04']['SYN-001'][13],true);
assert.equal(askFourMonthRanking(includedData,query).rows[0].average,76.67);

const inactiveZero=[row('2026-04',0,'0')];
const zero=applyAskTransferKpiOverrides(inactiveZero,include,events).rows[0];
assert.equal(zero.kpi_included,false);
assert.equal(applyAskTransferKpiOverrides([],include,events).appliedRows,0);
console.log('PASS: confirmed transfer changes local ASK KPI, ranking, and quadrant inputs by month.');
