import assert from 'node:assert/strict';
import {hardSkillReport} from './hard-skill-report.mjs';

const cohort = (date, method, before, after, mobileComplete = true) => ({
  date, channel:'GraPARI', area:'Area 1', region:'Region Fiktif', unit:'Gerai Fiktif',
  method, material:'Bad Ticket', services:{
    Fixed:{complete:true,before,after,afterCategories:after ? {'Kategori fiktif':after} : {}},
    Mobile:{complete:mobileComplete,before:1,after:0,afterCategories:{}},
  },
});
const attendance = (material,pre,post) => ({
  id:'99990001',date:'2026-09-10',channel:'GraPARI',area:'Area 1',region:'Region Fiktif',
  unit:'Gerai Fiktif',site:'',method:'Online',material,title:material,batch:'A',
  session:['2026-09-10',material,'Online','A'],function:'CSR',pre,post,
});
const data = {hardSkill:[attendance('Bad Ticket',60,80),attendance('ACS iBooster',90,90)], trainingImpact:[
  cohort('2026-09-10','Offline',3,1),
  cohort('2026-09-11','Online',0,2,false),
  {...cohort('2026-10-01','Offline',1,0),area:'Area 2'},
]};
const report = filters => hardSkillReport(data,new URLSearchParams({
  from:'2026-09-01',to:'2026-09-30',channel:'GraPARI',...filters,
})).trainingImpact;

assert.deepEqual(report(),{participants:2,windowDays:30,services:[
  {name:'Fixed',participants:2,before:3,after:3,improved:1,unchanged:0,increased:1,
    afterCategories:[{label:'Kategori fiktif',count:3}]},
  {name:'Mobile',participants:1,before:1,after:0,improved:1,unchanged:0,increased:0,afterCategories:[]},
]});
assert.equal(report({method:'Offline'}).services[0].participants,1);
assert.equal(report({area:'Area 2'}).participants,0);
assert.equal(report({channel:'Call Center'}).participants,0);
const selected = hardSkillReport(data,new URLSearchParams({from:'2026-09-01',to:'2026-09-30'}));
assert.deepEqual(selected.badTicketEvaluation,{pairs:1,pre:60,post:80,surveySubmitted:0,surveyRecorded:false});
assert.equal(hardSkillReport({hardSkill:[]},new URLSearchParams({
  from:'2026-09-01',to:'2026-09-30',
})).trainingImpact,null);
console.log('PASS: training impact uses complete, filtered cohorts and fictional records.');
