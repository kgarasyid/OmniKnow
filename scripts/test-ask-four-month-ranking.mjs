import assert from 'node:assert/strict';
import {askFourMonthRanking} from './ask-four-month-ranking.mjs';

const months=['2026-07','2026-08','2026-09','2026-10'];
const placement=(name,channel,area,unit,score,final=score,job='Agent')=>['Walk In TOMO','HAHAKO (HA)',[channel,area,'Fictional Region','U1',unit],name,[score,score,score],'good',{},job,final];
const data={placements:Object.fromEntries(months.map(month=>[month,{}]))};
for(const month of months){
 data.placements[month]['SYN-1']=placement('Agent Satu','GraPARI','Area 1','Unit Satu',90);
 data.placements[month]['SYN-2']=placement('Agent Dua','GraPARI','Area 1','Unit Dua',80);
}
data.placements['2026-10']['SYN-3']=placement('Agent Tiga','Call Center','','CC Bandung',100);
const run=query=>askFourMonthRanking(data,new URLSearchParams(query));
const tenMonthData={placements:Object.fromEntries(Array.from({length:10},(_,index)=>[
 `2026-${String(index+1).padStart(2,'0')}`,{'SYN-TEN':placement('Agent Sepuluh Bulan','GraPARI','Area 1','Unit Satu',80)}
]))};
assert.equal(askFourMonthRanking(tenMonthData,new URLSearchParams()).months.length,10);
for(const month of Object.keys(tenMonthData.placements)){
 tenMonthData.placements[month]['SYN-ZERO']=placement('Agent Nol Penuh','GraPARI','Area 1','Unit Satu',0);
 tenMonthData.placements[month]['SYN-RECOVER']=placement('Agent Pulih','GraPARI','Area 1','Unit Satu',0);
 if(month!=='2026-01')tenMonthData.placements[month]['SYN-DASH']=placement('Agent Belum Masuk','Call Center','','CC Bandung',0,0,'TL');
 tenMonthData.placements[month]['SYN-FALL']=placement('Agent Turun Nol','GraPARI','Area 1','Unit Satu',month==='2026-10'?0:80);
 if(month!=='2026-05')tenMonthData.placements[month]['SYN-GAP']=placement('Agent Data Terputus','GraPARI','Area 1','Unit Satu',80);
 if(month!=='2026-01'&&month!=='2026-05')tenMonthData.placements[month]['SYN-ZEROGAP']=placement('Agent Nol Terputus','GraPARI','Area 1','Unit Satu',0);
 if(month!=='2026-09')tenMonthData.placements[month]['SYN-RETURNZERO']=placement('Agent Kembali Nol','GraPARI','Area 1','Unit Satu',month==='2026-10'?0:75);
}
tenMonthData.placements['2026-10']['SYN-NEWZERO']=placement('Agent Baru Nol','GraPARI','Area 1','Unit Satu',0);
const tenMonthRanking=askFourMonthRanking(tenMonthData,new URLSearchParams());
assert.equal(tenMonthRanking.complete,4);
assert.equal(tenMonthRanking.needsConfirmation,5);
const review=query=>askFourMonthRanking(tenMonthData,new URLSearchParams({status:'review',...query}));
assert.deepEqual(review({}).rows.map(row=>[row.id,row.average,row.rank]),[
 ['SYN-FALL',72,null],['SYN-DASH',0,null],['SYN-RECOVER',0,null],['SYN-ZERO',0,null],['SYN-ZEROGAP',0,null]
]);
assert.deepEqual(review({sort:'asc'}).rows.map(row=>row.id),['SYN-DASH','SYN-RECOVER','SYN-ZERO','SYN-ZEROGAP','SYN-FALL']);
assert.equal(review({q:'turun'}).total,1);
assert.ok(tenMonthRanking.rows.some(row=>row.id==='SYN-RETURNZERO'));
assert.deepEqual(review({channel:'Call Center'}).rows.map(row=>row.id),['SYN-DASH']);
assert.deepEqual(review({job:'TL'}).rows.map(row=>row.id),['SYN-DASH']);
assert.deepEqual(review({areaSite:'Site 1 · Bandung'}).rows.map(row=>row.id),['SYN-DASH']);
assert.deepEqual(review({unit:'CC Bandung'}).rows.map(row=>row.id),['SYN-DASH']);
assert.equal(Object.hasOwn(review({}).rows[0],'reviewReason'),false);
assert.ok(tenMonthRanking.rows.some(row=>row.id==='SYN-GAP'));
assert.ok(tenMonthRanking.rows.some(row=>row.id==='SYN-NEWZERO'));
tenMonthData.placements['2026-11']={
 'SYN-TEN':placement('Agent Sepuluh Bulan','GraPARI','Area 1','Unit Satu',80),
 'SYN-ZERO':placement('Agent Nol Penuh','GraPARI','Area 1','Unit Satu',0),
 'SYN-RECOVER':placement('Agent Pulih','GraPARI','Area 1','Unit Satu',75),
 'SYN-DASH':placement('Agent Belum Masuk','Call Center','','CC Bandung',0,0,'TL'),
 'SYN-FALL':placement('Agent Turun Nol','GraPARI','Area 1','Unit Satu',0),
 'SYN-GAP':placement('Agent Data Terputus','GraPARI','Area 1','Unit Satu',80),
 'SYN-ZEROGAP':placement('Agent Nol Terputus','GraPARI','Area 1','Unit Satu',0),
 'SYN-RETURNZERO':placement('Agent Kembali Nol','GraPARI','Area 1','Unit Satu',75),
 'SYN-NEWZERO':placement('Agent Baru Nol','GraPARI','Area 1','Unit Satu',75)
};
const elevenMonthRanking=askFourMonthRanking(tenMonthData,new URLSearchParams('from=2026-01&to=2026-11'));
assert.equal(elevenMonthRanking.needsConfirmation,4);
assert.equal(elevenMonthRanking.complete,5);
assert.equal(askFourMonthRanking(tenMonthData,new URLSearchParams('from=2026-11&to=2026-11&status=review')).total,4);
assert.deepEqual(review({from:'2026-01',to:'2026-11'}).rows.map(row=>row.id),['SYN-FALL','SYN-DASH','SYN-ZERO','SYN-ZEROGAP']);
assert.deepEqual(review({from:'2026-01',to:'2026-11',sort:'asc'}).rows.map(row=>row.id),['SYN-DASH','SYN-ZERO','SYN-ZEROGAP','SYN-FALL']);
const all=run('');
assert.equal(all.total,3);
assert.equal(all.complete,3);
assert.equal(all.incomplete,0);
assert.equal(all.rows[0].job,'Agent');
assert.deepEqual(all.rows.map(row=>row.rank),[1,2,3]);
assert.deepEqual(all.rows[0].scores,{'2026-10':100});
assert.deepEqual(run('sort=asc').rows.map(row=>row.id),['SYN-2','SYN-1','SYN-3']);
assert.deepEqual(run('channel=Call+Center').rows.map(row=>row.id),['SYN-3']);
assert.deepEqual(run('channel=Call+Center').options.jobs,['Agent']);
assert.equal(run('job=TL').total,0);
assert.equal(run('q=dua').rows[0].rank,3);
assert.equal(run('sort=invalid'),null);
for(const month of months)data.placements[month]['SYN-4']=placement('Agent Nol','GraPARI','Area 1','Unit Nol',0);
const zero=run('q=nol&status=review').rows[0];
assert.equal(zero.average,0);
assert.equal(zero.rank,null);
assert.equal(zero.monthCount,4);
for(const month of months)data.placements[month]['SYN-5']=placement('Agent Sumber','GraPARI','Area 1','Unit Sumber',20,95);
assert.equal(run('q=sumber').rows[0].average,95);
data.summary={'2026-10':{rankingExtras:{'SYN-6':[null,'BELUM TERSEDIA',['GraPARI','Area 1','Fictional Region','U6','Unit Tanpa Model'],'Agent Tanpa Model',[0,0,0],'unclassified',{},'TL',0]}}};
const unassigned=run('q=tanpa').rows[0];
assert.equal(unassigned.job,'TL');
assert.equal(unassigned.scores['2026-10'],0);
assert.equal(unassigned.rank,5);
assert.deepEqual(run('job=TL').rows.map(row=>row.id),['SYN-6']);
assert.deepEqual(run('channel=GraPARI').options.jobs,['Agent','TL']);
data.placements['2026-10']['SYN-7']=placement('Bukan Agent','GraPARI','Area 1','Unit Lain',100,100,'Non Agent');
data.placements['2026-10']['SYN-8']=placement('CS SAR Satu','GraPARI','Area 1','Unit Lain',100,100,'CS SAR');
const visible=run('');
const exported=run('export=all');
assert.equal(visible.total,5);
assert.equal(exported.total,visible.total);
assert.deepEqual(exported.rows.map(row=>[row.id,row.rank]),visible.rows.map(row=>[row.id,row.rank]));
assert.deepEqual(visible.options.jobs,['Agent','TL']);
console.log('PASS: four-month ASK ranking, incomplete months, filtering, sorting, and validation.');
