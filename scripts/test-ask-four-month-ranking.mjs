import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {askFourMonthRanking} from './ask-four-month-ranking.mjs';
import {askJobMapping} from './ask-job-mapping.mjs';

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
const reviewComparisonFixture={placements:{'2026-09':{},'2026-10':{}}};
for(const [id,name] of [['SYN-CHECK-MATCH','Contoh Cocok'],['SYN-CHECK-NAME','Contoh Nama Beda'],['SYN-CHECK-UNKNOWN','Contoh SIAD Kosong']]){
 reviewComparisonFixture.placements['2026-09'][id]=placement(name,'Call Center','','CC Fiktif',80);
 const current=placement(name,'Call Center','','CC Fiktif',0);
 current[12]='Agent_Prepaid_Technical';
 reviewComparisonFixture.placements['2026-10'][id]=current;
}
const reviewSiad={
 'SYN-CHECK-MATCH':{employeeStatus:'1',unitType:'callcenter',jobName:'Agent_Prepaid_Technical'},
 'SYN-CHECK-NAME':{employeeStatus:'0',unitType:'callcenter',jobName:'Agent_Webservice'},
 'SYN-CHECK-UNKNOWN':{employeeStatus:'1',unitType:'callcenter',jobName:''},
};
const checkReview=filter=>askFourMonthRanking(reviewComparisonFixture,new URLSearchParams(`from=2026-09&to=2026-10&status=review${filter?`&mappingMatch=${filter}`:''}`),reviewSiad);
assert.deepEqual(checkReview('').rows.map(row=>[row.id,row.employeeStatus,row.siadExpectedJob,row.jobNameMatch,row.siadJobMatch,row.mappingMatch,row.reviewMatch]),[
 ['SYN-CHECK-MATCH','1','Agent',true,true,true,'match'],
 ['SYN-CHECK-NAME','0','Agent',false,true,true,'mismatch'],
 ['SYN-CHECK-UNKNOWN','1','',null,null,true,'unmapped'],
]);
for(const [filter,id] of [['match','SYN-CHECK-MATCH'],['mismatch','SYN-CHECK-NAME'],['unmapped','SYN-CHECK-UNKNOWN']]){
 assert.deepEqual(checkReview(filter).rows.map(row=>row.id),[id]);
}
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
assert.equal(zero.average,null);
assert.equal(zero.rank,null);
assert.equal(zero.monthCount,0);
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
data.placements['2026-10']['SYN-9']=placement('CS SAR Dua','GraPARI','Area 1','Unit Lain',95,95,'CS SAR');
data.placements['2026-10']['SYN-9'][13]=true;
const visible=run('');
const exported=run('export=all');
assert.equal(visible.total,5);
assert.equal(exported.total,visible.total);
assert.deepEqual(exported.rows.map(row=>[row.id,row.rank]),visible.rows.map(row=>[row.id,row.rank]));
assert.deepEqual(visible.options.jobs,['Agent','TL']);
assert.equal(visible.excluded,3);
assert.ok(!visible.rows.some(row=>row.id==='SYN-9'));
console.log('PASS: four-month ASK ranking, incomplete months, filtering, sorting, and validation.');
const inactiveFixture={placements:{'2026-09':{'SYN-SIAD':placement('Agent SIAD','GraPARI','Area 1','Unit Satu',80)},'2026-10':{}}};
const inactiveWithSiad=askFourMonthRanking(inactiveFixture,new URLSearchParams('from=2026-09&to=2026-10&status=inactive'),{'SYN-SIAD':{employeeStatus:'0'}});
assert.equal(inactiveWithSiad.rows[0]?.employeeStatus,'0');
assert.equal(inactiveWithSiad.rows[0]?.inKpi,0);
assert.equal(Object.hasOwn(inactiveWithSiad.rows[0],'contractEndDate'),false);
inactiveFixture.placements['2026-09']['SYN-SAR']=placement('Fictional SAR','GraPARI','Area 1','Unit Satu',75,75,'CS SAR');
inactiveFixture.placements['2026-09']['SYN-NON']=placement('Fictional Non Agent','GraPARI','Area 1','Unit Satu',70,70,'Non Agent');
const inactiveJobs=askFourMonthRanking(inactiveFixture,new URLSearchParams('from=2026-09&to=2026-10&status=inactive'));
assert.deepEqual(inactiveJobs.rows.map(row=>[row.id,row.inKpi]),[['SYN-SIAD',0],['SYN-SAR',0],['SYN-NON',0]]);
assert.deepEqual(inactiveJobs.options.jobs,['Agent','CS SAR','Non Agent']);
assert.equal(askFourMonthRanking(inactiveFixture,new URLSearchParams('from=2026-09&to=2026-10')).incomplete,3);
assert.deepEqual(askFourMonthRanking(inactiveFixture,new URLSearchParams('from=2026-09&to=2026-10&status=inactive&job=CS SAR')).rows.map(row=>row.id),['SYN-SAR']);
const movedFixture={placements:{
 '2026-08':{'SYN-MOVE':placement('Fictional Move','GraPARI','Area 1','Unit Satu',85)},
 '2026-09':{'SYN-MOVE':placement('Fictional Move','GraPARI','Area 1','Unit Satu',75,75,'CS SAR')},
 '2026-10':{}
}};
const moved=askFourMonthRanking(movedFixture,new URLSearchParams('from=2026-08&to=2026-10&status=inactive')).rows[0];
assert.deepEqual(moved.jobs,{'2026-08':'Agent','2026-09':'CS SAR'});
assert.equal(moved.inKpi,0);
const excludedPlacement=(id,job,score)=>{const row=placement('Fictional Excluded','GraPARI','Area 1','Unit Satu',score,score,job);row[10]=id;row[12]='Quality Assurance';return row};
const excludedFixture={placements:{'2026-08':{'SYN-MOVED':placement('Fictional Moved','GraPARI','Area 1','Unit Satu',85)},'2026-09':{},'2026-10':{}},summary:{
 '2026-08':{excludedPlacements:{'SYN-ONLY:1':excludedPlacement('SYN-ONLY','Non Agent',70)}},
 '2026-09':{excludedPlacements:{'SYN-MOVED:1':excludedPlacement('SYN-MOVED','CS SAR',75)}},
 '2026-10':{excludedPlacements:{'SYN-ONLY:2':excludedPlacement('SYN-ONLY','Non Agent',65)}}
}};
const zeroScoreExcluded=excludedPlacement('SYN-STATUS-ZERO','Agent',0);
zeroScoreExcluded[13]=false;
zeroScoreExcluded[14]='Status Employee SIAD = 0 dan Skor Akhir = 0, sehingga tidak masuk KPI.';
excludedFixture.summary['2026-10'].excludedPlacements['SYN-STATUS-ZERO:1']=zeroScoreExcluded;
const excludedQuery='from=2026-08&to=2026-10';
const excludedInactive=askFourMonthRanking(excludedFixture,new URLSearchParams(`${excludedQuery}&status=inactive`));
assert.deepEqual(excludedInactive.rows.map(row=>[row.id,row.inKpi]),[['SYN-MOVED',0],['SYN-ONLY',0],['SYN-STATUS-ZERO',0]]);
assert.deepEqual(excludedInactive.rows.find(row=>row.id==='SYN-MOVED').jobs,{'2026-08':'Agent','2026-09':'CS SAR'});
const excludedScored=askFourMonthRanking(excludedFixture,new URLSearchParams(`${excludedQuery}&status=excluded`));
assert.deepEqual(excludedScored.rows.map(row=>[row.id,row.inKpi,row.scores['2026-10']]),[['SYN-ONLY',0,65],['SYN-STATUS-ZERO',0,0]]);
assert.match(excludedScored.rows.find(row=>row.id==='SYN-STATUS-ZERO').kpiNote,/Status Employee SIAD = 0 dan Skor Akhir = 0/);
const matched=askFourMonthRanking(excludedFixture,new URLSearchParams(`${excludedQuery}&status=excluded`),{'SYN-ONLY':{employeeStatus:'1',jobName:'Quality_Assurance',contractStartDate:'2025-01-15'}}).rows[0];
assert.deepEqual([matched.askJobName,matched.siadJobName,matched.jobNameMatch,matched.siadStartDate],['Quality Assurance','Quality_Assurance',true,'2025-01-15']);
const mismatched=askFourMonthRanking(excludedFixture,new URLSearchParams(`${excludedQuery}&status=excluded`),{'SYN-ONLY':{employeeStatus:'1',jobName:'Trainer'}}).rows[0];
assert.equal(mismatched.jobNameMatch,false);
assert.equal(askFourMonthRanking(excludedFixture,new URLSearchParams(excludedQuery)).incomplete,3);
assert.equal(askFourMonthRanking(excludedFixture,new URLSearchParams(excludedQuery)).excluded,2);
const workspaceSource=readFileSync(new URL('../dashboard-workspace.js',import.meta.url),'utf8');
const noteStart=workspaceSource.indexOf('function askMissingKpiNote(');
const noteEnd=workspaceSource.indexOf('function isContiguousMonths(',noteStart);
assert.ok(noteStart>=0&&noteEnd>noteStart);
const kpiNote=runInNewContext(`${workspaceSource.slice(noteStart,noteEnd)};askMissingKpiNote`,{
 ASK_FULL_MONTHS:{'2026-08':'Agustus','2026-09':'September'}
});
assert.equal(kpiNote({employeeStatus:'0',inKpi:0,scores:{'2026-02':80}},['2026-02','2026-03','2026-04']),'RESIGN: Tidak masuk KPI mulai Maret 2026');
assert.equal(kpiNote({employeeStatus:'0',inKpi:0,scores:{'2026-07':80,'2026-09':75}},['2026-07','2026-08','2026-09','2026-10']),'RESIGN: Tidak masuk KPI mulai Oktober 2026');
assert.equal(kpiNote({employeeStatus:'0',inKpi:0,scores:{'2026-09':75,'2026-10':70}},['2026-09','2026-10']),'RESIGN: Tidak masuk KPI');
assert.equal(kpiNote({employeeStatus:'0',inKpi:0,scores:{'2026-07':70}},['2026-07','2026-08','2026-09']),'RESIGN: Tidak masuk KPI mulai Agustus 2026');
const janToOct=Array.from({length:10},(_,index)=>`2026-${String(index+1).padStart(2,'0')}`);
assert.equal(kpiNote({employeeStatus:'0',inKpi:0,scores:{'2026-01':99,'2026-02':100}},janToOct),'RESIGN: Tidak masuk KPI mulai Maret 2026');
assert.equal(kpiNote({employeeStatus:'0',inKpi:0,scores:{'2026-07':100,'2026-08':99}},janToOct),'RESIGN: Tidak masuk KPI mulai September 2026');
assert.match(kpiNote({employeeStatus:'1',inKpi:0,jobs:{'2026-10':'Non Agent'},jobNameMatch:false},['2026-10']),/Job Name ASK berbeda dengan SIAD; cek perubahan JOB/);
assert.match(kpiNote({employeeStatus:'1',inKpi:0,jobs:{'2026-10':'CS SAR'},jobNameMatch:true},['2026-10']),/Job Name ASK cocok dengan SIAD/);
const siadDate=runInNewContext(`${workspaceSource.slice(noteStart,noteEnd)};askSiadStartDate`,{ASK_FULL_MONTHS:{}});
assert.equal(siadDate('2025-01-15'),'15 Januari 2025');
const identityFixture={placements:{
 '2026-07':{'SYN-OLD':placement('Fictional Move','GraPARI','Area 1','Unit Lama',90)},
 '2026-08':{'SYN-NEW':placement('Fictional Move','Call Center','','CC Baru',95)},
 '2026-09':{}
}};
const identityOverrides=[{previousId:'SYN-OLD',currentId:'SYN-NEW',name:'Fictional Move',currentKpiIncluded:false,note:'Aktif; pindah ke Tim Support (Non Agent).'}];
const merged=askFourMonthRanking(identityFixture,new URLSearchParams('from=2026-07&to=2026-09&status=inactive'),{'SYN-OLD':{employeeStatus:'0'},'SYN-NEW':{employeeStatus:'1'}},identityOverrides);
assert.equal(merged.total,1);
assert.deepEqual(merged.rows[0].scores,{'2026-07':90,'2026-08':95});
assert.equal(merged.rows[0].id,'SYN-NEW');
assert.equal(merged.rows[0].inKpi,0);
assert.deepEqual(askFourMonthRanking(identityFixture,new URLSearchParams('from=2026-07&to=2026-09&status=inactive&inKpi=0&q=SYN-OLD'),{'SYN-NEW':{employeeStatus:'1'}},identityOverrides).rows.map(row=>row.id),['SYN-NEW']);
assert.match(kpiNote(merged.rows[0],merged.months),/Aktif; pindah ke Tim Support \(Non Agent\)/);
assert.deepEqual(askJobMapping('grapari','Frontliner_Reguler','CS SAR'),{expectedJob:'CS',matches:false});
assert.deepEqual(askJobMapping('grapari','Sales_Representatif','CS SAR'),{expectedJob:'CS SAR',matches:true});
assert.deepEqual(askJobMapping('callcenter','Complaint_Handling_Officer','Non Agent'),{expectedJob:'Non Agent',matches:true});
assert.deepEqual(askJobMapping('headquarter','BE_Support_HeadOffice','Non Agent'),{expectedJob:'Non Agent',matches:true});
assert.deepEqual(askJobMapping('qao_kp','BE_Support_HeadOffice','Agent'),{expectedJob:'Non Agent',matches:false});
assert.deepEqual(askJobMapping('callcenter','Quality_Assurance','Non Agent'),{expectedJob:'Non Agent',matches:true});
for(const [unitType,jobName,expectedJob] of [
 ['callcenter','Agent_Hpriority_Low','Agent'],['callcenter','Agent_Outbound_Call','Agent'],['online_care','Agent_Outbound_Sales','Agent'],
 ['callcenter','Team_Support','Non Agent'],['callcenter','Trainer','Non Agent'],
 ['callcenter','QAO_KP','Non Agent'],['callcenter','Back_Office','Non Agent'],
 ['headquarter','Technical_Support','Non Agent'],['grapari','PIC_Pengelola_GraPARI_Mitra','Non Agent'],
 ['webservice','Support','Non Agent'],['callcenter','Team_Leader_CC','TL'],
 ['callcenter','TL_QA','TL Non Agent'],['callcenter','TL_CHO','TL Non Agent'],['callcenter','Buffer_CSR','CS'],
 ['callcenter','Administrasi','Non Agent'],['callcenter','Koordinator_CHO','Non Agent'],
 ['callcenter','BE_Support','Non Agent'],['callcenter','SPV_QA','SPV Non Agent'],
 ...['callcenter','headquarter','webservice'].map(unitType=>[unitType,'SPV_QIA','SPV Non Agent']),['callcenter','SPV_CHO','SPV Non Agent'],['callcenter','SPV_CHOSPV_CHO','SPV Non Agent'],['grapari','Team_Leader_Gerai','TL'],
 ['grapari','Front_Office_Support_HVC','FOS'],
 ...['callcenter','grapari','headquarter','webservice'].map(unitType=>[unitType,'Koordinator_TL','Non Agent'])
])assert.deepEqual(askJobMapping(unitType,jobName,expectedJob),{expectedJob,matches:true});
assert.deepEqual(askJobMapping('webservice','Koordinator_TL','TL'),{expectedJob:'Non Agent',matches:false});
const mappingFixture={placements:{'2026-10':{}},summary:{'2026-10':{excludedPlacements:{}}}};
for(const [id,job,jobName] of [['SYN-MAP-CS','CS SAR','Frontliner_Reguler'],['SYN-MAP-SAR','CS SAR','Sales_Representatif'],['SYN-MAP-QA','Non Agent','Quality_Assurance'],['SYN-MAP-UNKNOWN','Non Agent','Unlisted_Job']]){
 const row=excludedPlacement(id,job,80);
 row[12]=jobName;
 mappingFixture.summary['2026-10'].excludedPlacements[id]=row;
}
const mappingSiad=Object.fromEntries(['SYN-MAP-CS','SYN-MAP-SAR','SYN-MAP-QA','SYN-MAP-UNKNOWN'].map(id=>[id,{employeeStatus:'1',unitType:'grapari'}]));
mappingSiad['SYN-MAP-QA'].unitType='callcenter';
mappingSiad['SYN-MAP-UNKNOWN'].unitType='callcenter';
for(const [filter,ids] of [['match',['SYN-MAP-QA','SYN-MAP-SAR']],['mismatch',['SYN-MAP-CS']],['unmapped',['SYN-MAP-UNKNOWN']]]){
 const result=askFourMonthRanking(mappingFixture,new URLSearchParams(`from=2026-10&to=2026-10&status=excluded&mappingMatch=${filter}`),mappingSiad);
 assert.deepEqual(result.rows.map(row=>row.id).sort(),ids.sort());
}
assert.equal(kpiNote({employeeStatus:'',inKpi:0,scores:{'2026-07':80}},['2026-07','2026-08']),'Status akhir SIAD tidak tersedia; KPI belum dapat dipastikan');
assert.equal(kpiNote({employeeStatus:'1',inKpi:1,scores:{'2026-07':80}},['2026-07','2026-08']),'Skor ASK Agustus 2026 tidak ada; penyebab belum tercatat');
const activeSiadFixture={placements:{'2026-09':{'SYN-ONE':placement('Agent Satu','GraPARI','Area 1','Unit Satu',80),'SYN-ZERO':placement('Agent Nol','GraPARI','Area 1','Unit Nol',70)},'2026-10':{}}};
const siadStatuses={'SYN-ONE':{employeeStatus:'1'},'SYN-ZERO':{employeeStatus:'0'}};
for(const [status,id] of [['1','SYN-ONE'],['0','SYN-ZERO']]){
 const result=askFourMonthRanking(activeSiadFixture,new URLSearchParams(`from=2026-09&to=2026-10&status=inactive&employeeStatus=${status}`),siadStatuses);
 assert.deepEqual(result.rows.map(row=>row.id),[id]);
 assert.equal(result.rows[0].inKpi,status==='1'?1:0);
}
assert.deepEqual(askFourMonthRanking(activeSiadFixture,new URLSearchParams('from=2026-09&to=2026-10&status=inactive&inKpi=1'),siadStatuses).rows.map(row=>row.id),['SYN-ONE']);
assert.deepEqual(askFourMonthRanking(activeSiadFixture,new URLSearchParams('from=2026-09&to=2026-10&status=inactive&inKpi=0'),siadStatuses).rows.map(row=>row.id),['SYN-ZERO']);
assert.equal(askFourMonthRanking(activeSiadFixture,new URLSearchParams('status=inactive&inKpi=2'),siadStatuses),null);
