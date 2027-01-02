import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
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

const {byChannel,participantDetails,scopeChannel,from,to, ...aggregate} = report();
assert.deepEqual(aggregate,{participants:2,comparison:'previous-vs-training-month',services:[
  {name:'Fixed',participants:2,before:3,after:3,improved:1,unchanged:0,increased:1,
    afterCategories:[{label:'Kategori fiktif',count:3}]},
  {name:'Mobile',participants:1,before:1,after:0,improved:1,unchanged:0,increased:0,afterCategories:[]},
]});
assert.equal(scopeChannel,'GraPARI');
assert.equal(participantDetails.length,2);
assert.equal(report({method:'Offline'}).services[0].participants,1);
assert.equal(report({area:'Area 2'}).participants,0);
assert.equal(report({channel:'Call Center'}).participants,0);
const selected = hardSkillReport(data,new URLSearchParams({from:'2026-09-01',to:'2026-09-30'}));
assert.deepEqual(selected.badTicketEvaluation,{pairs:1,pre:60,post:80,surveySubmitted:0,surveyRecorded:false});
assert.equal(hardSkillReport({hardSkill:[]},new URLSearchParams({
  from:'2026-09-01',to:'2026-09-30',
})).trainingImpact,null);
console.log('PASS: training impact uses complete, filtered cohorts and fictional records.');

assert.equal(byChannel[0].channel,'GraPARI');
assert.deepEqual(byChannel[0].services,aggregate.services);
assert.deepEqual(selected.badTicketEvaluationByChannel.map(r => [r.channel,r.attendance,r.pairs]),
 [['GraPARI',1,1],['Call Center',0,0],['E-Care',0,0]]);
const mixed = {...data,hardSkill:[...data.hardSkill,{...attendance('Bad Ticket',80,70),channel:'Call Center',id:'009999'}],
 trainingImpact:[...data.trainingImpact,{...cohort('2026-09-12','Online',7,2),channel:'Call Center'}]};
const national = hardSkillReport(mixed,new URLSearchParams({from:'2026-09-01',to:'2026-09-30'}));
assert.equal(national.trainingImpact.byChannel.find(r=>r.channel==='Call Center').services[0].before,7);
assert.equal(national.badTicketEvaluationByChannel.find(r=>r.channel==='Call Center').post,70);
const scoped = hardSkillReport(mixed,new URLSearchParams({from:'2026-09-01',to:'2026-09-30',channel:'Call Center'}));
assert.equal(scoped.trainingImpact.byChannel.length,1);
assert.equal(scoped.badTicketEvaluationByChannel[0].pairs,1);
assert.equal(scoped.trainingImpact.services[0].before,7);
console.log('PASS: per-CTP learning and impact preserve channel isolation and empty states.');

const impactSource = await readFile(new URL('../dashboard-hard-skill.js',import.meta.url),'utf8');
const rosterStart = impactSource.indexOf('function hardSkillImpactParticipantTable(');
const rosterEnd = impactSource.indexOf('\nfunction hardSkillTrainingImpact(',rosterStart);
const rosterContext = vm.createContext({
  el:value=>String(value),hardSkillNumber:new Intl.NumberFormat('id-ID'),
  hardSkillCount:(count,label)=>`${count} ${label}`,
  hardSkillImpactFilters:{Offline:{q:'',job:'',areaSite:'',region:'',unit:'',sort:'desc'},Online:{q:'',job:'',areaSite:'',region:'',unit:'',sort:'desc'}},
});
vm.runInContext(impactSource.slice(rosterStart,rosterEnd),rosterContext);
const monthlyImpact = {from:'2026-08-01',to:'2026-10-31',participantDetails:[{
  id:'99990001',name:'Peserta Fiktif',date:'2026-08-15',method:'Online',channel:'GraPARI',
  job:'Agent',areaSite:'Area 1',region:'Region Fiktif',unit:'Unit Fiktif',services:[
    {name:'Fixed',monthly:{'2026-08':1,'2026-09':2,'2026-10':3},coverage:{from:'2026-08-01',to:'2026-10-31'}},
    {name:'Mobile',monthly:{'2026-09':1},coverage:{from:'2026-08-01',to:'2026-10-31'}},
  ],
}]};
rosterContext.monthlyImpact=monthlyImpact;
const monthlyHtml=vm.runInContext('hardSkillImpactParticipantTable(monthlyImpact)',rosterContext);
assert.match(monthlyHtml,/<th scope="col">Agu 2026<\/th><th scope="col">Sep 2026<\/th><th scope="col">Okt 2026<\/th><th scope="col">Total<\/th>/);
assert.match(monthlyHtml,/<td class="is-num">1<\/td><td class="is-num">3<\/td><td class="is-num">3<\/td><td class="is-num"><strong>7<\/strong><\/td>/);
const octoberHtml=vm.runInContext('hardSkillImpactParticipantTable({...monthlyImpact,from:"2026-10-01",to:"2026-10-31"})',rosterContext);
assert.match(octoberHtml,/<th scope="col">Sep 2026<\/th><th scope="col">Okt 2026<\/th><th scope="col">Total<\/th>/);
assert.doesNotMatch(octoberHtml,/<th scope="col">Agu 2026<\/th>/);
assert.match(octoberHtml,/<td class="is-num">3<\/td><td class="is-num">3<\/td><td class="is-num"><strong>6<\/strong><\/td>/);
const incompleteHtml=vm.runInContext('hardSkillImpactParticipantTable({...monthlyImpact,participantDetails:monthlyImpact.participantDetails.map(row=>({...row,services:row.services.map(service=>({...service,coverage:{from:"2026-09-01",to:"2026-10-31"}}))}))})',rosterContext);
assert.match(incompleteHtml,/<td class="is-num">—<\/td><td class="is-num">3<\/td><td class="is-num">3<\/td><td class="is-num"><strong>—<\/strong><\/td>/);
console.log('PASS: selected months become columns, sum to Total, and incomplete months are marked.');

// Render the new tables with fictional aggregates, including missing and zero baselines.
const {readFileSync} = await import('node:fs');
const {runInNewContext} = await import('node:vm');
const source = readFileSync(new URL('../dashboard-hard-skill.js',import.meta.url),'utf8');
const renderers = source.slice(source.indexOf('function hardSkillPairedChart('),source.indexOf('function hardSkillTrainingImpact('));
const context = {
 el:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
 hardSkillNumber:new Intl.NumberFormat('id-ID'),hardSkillScore:new Intl.NumberFormat('id-ID',{maximumFractionDigits:2}),
 hardSkillCount:(count,label)=>`${count} ${label}`,
 DASH_CHANNELS:[{label:'GraPARI',icon:'fiktif'}], dashboardChannelIcon:()=>'<svg aria-hidden="true"></svg>',
};
runInNewContext(renderers,context);
const learningHtml=context.hardSkillLearningByChannel(national.badTicketEvaluationByChannel);
assert.match(learningHtml,/Call Center/);
assert.match(learningHtml,/-10/);
const impactHtml=context.hardSkillImpactByChannel(national.trainingImpact);
assert.match(impactHtml,/Belum tercakup/);
assert.doesNotMatch(impactHtml,/NaN|Infinity|undefined/);
const zeroHtml=context.hardSkillImpactByChannel({services:[{name:'Mobile',participants:1,before:0,after:1}],byChannel:[{channel:'Fiktif <CTP>',participants:1,services:[{name:'Mobile',participants:1,before:0,after:1}]}]});
assert.match(zeroHtml,/awal 0/);
assert.match(zeroHtml,/&lt;CTP&gt;/);
console.log('PASS: table rendering handles missing coverage, zero baseline, and escaped labels.');

assert.match(learningHtml,/Perbandingan nilai per CTP/);
assert.match(learningHtml,/Skala 0–100/);
assert.match(learningHtml,/width:60%/);
assert.match(impactHtml,/Bad Ticket Fixed/);
assert.match(impactHtml,/Bad Ticket Mobile/);
assert.match(zeroHtml,/height:0%/);
assert.match(zeroHtml,/height:100%/);
assert.doesNotMatch(zeroHtml,/NaN|Infinity|undefined/);
assert.match(context.hardSkillLearningByChannel([{channel:'Fiktif',pairs:0,attendance:4,participants:4,pre:null,post:null}]),/Belum ada pasangan nilai/);
console.log('PASS: paired charts show fixed score scale, zero baseline, and unavailable data.');
