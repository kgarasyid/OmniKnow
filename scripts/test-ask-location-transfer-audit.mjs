import assert from 'node:assert/strict';
import {buildAskLocationTransferAudit,askLocationTransferAudit,askMonthFromSiadDate} from './ask-location-transfer-audit.mjs';

const ask=[
 {periode_date:'2026-01-01',nik_siad:'FIC-1',employee_name:'Fictional Person',ctp:'Call Center',unit_id:'OLD',unit_name:'Fictional Old',skor_akhir:90,kpi_included:true},
 {periode_date:'2026-03-01',nik_siad:'FIC-1',employee_name:'Fictional Person',ctp:'Call Center',unit_id:'OLD',unit_name:'Fictional Old',skor_akhir:75,kpi_included:true},
 {periode_date:'2026-04-01',nik_siad:'FIC-1',employee_name:'Fictional Person',ctp:'Call Center',unit_id:'OLD',unit_name:'Fictional Old',skor_akhir:65,kpi_included:true},
];
const snapshots={snapshots:[
 {date:'2026-01-26',file:'Fictional Jan.xlsx',rows:[{nik:'FIC-1',ctp:'Call Center',unitId:'OLD',unitName:'Fictional Old'}]},
 {date:'2026-03-31',file:'Fictional Mar.xlsx',rows:[{nik:'FIC-1',ctp:'E-Care',unitId:'NEW',unitName:'Fictional New'}]},
 {date:'2026-12-07',file:'Fictional Dec.xlsx',rows:[{nik:'FIC-1',ctp:'E-Care',unitId:'NEW',unitName:'Fictional New'}]},
]};
const rows=buildAskLocationTransferAudit(ask,snapshots);
assert.equal(rows.length,1);
assert.equal(rows[0].siadDate,'2026-03-31');
assert.equal(rows[0].previousSiadDate,'2026-01-26');
assert.equal(rows[0].channel,'E-Care');
assert.equal(rows[0].askStartMonth,'2026-04');
assert.equal(rows[0].askHistory['2026-03'].ctp,'Call Center');
assert.equal(rows[0].askHistory['2026-04'].ctp,'Call Center');
assert.equal(rows[0].askHistory['2026-04'].score,65);
assert.deepEqual(rows[0].askMismatchMonths,['2026-04']);
assert.equal(askMonthFromSiadDate('2026-03-14'),'2026-03');
assert.equal(askMonthFromSiadDate('2026-03-15'),'2026-03');
assert.equal(askMonthFromSiadDate('2026-03-16'),'2026-04');
assert.equal(askMonthFromSiadDate('2026-03-31'),'2026-04');
assert.equal(askMonthFromSiadDate('2026-12-31'),'2027-01');
assert.equal(askLocationTransferAudit(rows,new URLSearchParams('from=2026-01&to=2026-12&confirmation=pending')).total,1);
assert.equal(askLocationTransferAudit(rows,new URLSearchParams('confirmation=confirmed')).total,0);
assert.equal(askLocationTransferAudit(rows,new URLSearchParams('detail=ctp')).total,1);
assert.equal(buildAskLocationTransferAudit(ask,{snapshots:[snapshots.snapshots[0],{...snapshots.snapshots[1],ambiguousNiks:['FIC-1']},snapshots.snapshots[2]]}).length,0);
assert.equal(buildAskLocationTransferAudit(ask.map(row=>row.periode_date==='2026-04-01'?{...row,ctp:'E-Care',unit_id:'NEW',unit_name:'Fictional New'}:row),snapshots).length,0);
const alignedAsk=ask.map(row=>row.periode_date==='2026-04-01'?{...row,ctp:'E-Care',unit_id:'NEW',unit_name:'Fictional New'}:row);
assert.equal(buildAskLocationTransferAudit(alignedAsk,snapshots,{'FIC-1|2026-03-31':{decision:'move',month:'2026-04'}}).length,1);
const threeUnits=buildAskLocationTransferAudit(
 [...ask,{periode_date:'2026-05-01',nik_siad:'FIC-1',employee_name:'Fictional Person',ctp:'E-Care',unit_id:'FINAL',unit_name:'Fictional Final',skor_akhir:80,kpi_included:true}],
 {snapshots:[snapshots.snapshots[0],snapshots.snapshots[1],{date:'2026-05-31',file:'Fictional May.xlsx',rows:[{nik:'FIC-1',ctp:'E-Care',unitId:'FINAL',unitName:'Fictional Final'}]}]}
);
assert.equal(threeUnits.length,1);
assert.deepEqual(threeUnits[0].siadUnitTimeline.map(item=>[item.unitName,item.firstSeen]),[
 ['Fictional Old','2026-01-26'],['Fictional New','2026-03-31'],['Fictional Final','2026-05-31']
]);
assert.deepEqual(threeUnits[0].siadUnitTimeline.map(item=>item.askMonth),['2026-02','2026-04','2026-06']);
const twoMoves=buildAskLocationTransferAudit([
 ...ask,
 {periode_date:'2026-08-01',nik_siad:'FIC-1',employee_name:'Fictional Person',ctp:'E-Care',unit_id:'FINAL',unit_name:'Fictional Final',skor_akhir:80,kpi_included:true},
 {periode_date:'2026-09-01',nik_siad:'FIC-1',employee_name:'Fictional Person',ctp:'E-Care',unit_id:'NEW',unit_name:'Fictional New',skor_akhir:80,kpi_included:true},
],{snapshots:[snapshots.snapshots[0],snapshots.snapshots[1],{date:'2026-08-31',file:'Fictional Aug.xlsx',rows:[{nik:'FIC-1',ctp:'E-Care',unitId:'FINAL',unitName:'Fictional Final'}]}]});
assert.deepEqual(twoMoves.map(row=>[row.askStartMonth,row.nextMonth,row.askMismatchMonths]),[
 ['2026-04','2026-09',['2026-04','2026-08']],
 ['2026-09','2026-12',['2026-09']],
]);
console.log('ASK location transfer audit tests passed');
