import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {hardSkillReport} from './hard-skill-report.mjs';

const agents = [
 {channel:'Call Center',service:'Fixed',month:'2026-10',agent:'NIK-FIKTIF-A',name:'Agen Fiktif A',site:'Site Fiktif',unit:'Unit Fiktif',region:'Region Fiktif',count:2},
 {channel:'Call Center',service:'Fixed',month:'2026-10',agent:'NIK-FIKTIF-A',name:'Agen Fiktif A',site:'Site Fiktif',unit:'Unit Fiktif',region:'Region Fiktif',count:3},
 {channel:'GraPARI',service:'Fixed',month:'2026-10',agent:'NIK-FIKTIF-B',name:'Agen Fiktif B',area:'Area 1',unit:'Gerai Fiktif',region:'Region Fiktif',count:4},
 {channel:'GraPARI',service:'Mobile',month:'2026-10',agent:'NIK-FIKTIF-B',name:'Agen Fiktif B',area:'Area 1',unit:'Gerai Fiktif',region:'Region Fiktif',count:6},
 {channel:'E-Care',service:'Mobile',month:'2026-10',agent:'NIK-FIKTIF-B',name:'Agen Fiktif E',site:'Site Fiktif',unit:'Unit Fiktif',region:'Region Fiktif',count:3},
 {channel:'GraPARI',service:'Fixed',month:'2026-09',agent:'NIK-FIKTIF-C',name:'Agen Fiktif C',area:'Area 1',unit:'Gerai Fiktif',region:'Region Fiktif',count:9},
];
const query=new URLSearchParams({from:'2026-10-01',to:'2026-10-31'});
const data={hardSkill:[],badTicketAgents:agents,badTickets:agents.map(row=>({
 channel:row.channel,service:row.service,month:row.month,area:row.area||'',region:row.region,
 unit:row.unit,site:row.site||'',category:'Kategori fiktif',count:row.count,
})).concat({channel:'Call Center',service:'Fixed',month:'2026-09',region:'Region Fiktif',unit:'Unit Fiktif',category:'Kategori fiktif',count:0})};
const ranking=hardSkillReport(data,query).badTicketAgentRanking;
assert.deepEqual(ranking.Fixed.map(row=>[row.channel,row.nik,row.count]),[
 ['Call Center','NIK-FIKTIF-A',5],['GraPARI','NIK-FIKTIF-B',4],
]);
assert.equal(ranking.Fixed[0].area,'Site Fiktif');
assert.equal(ranking.Fixed[1].area,'Area 1');
assert.deepEqual(ranking.Mobile.map(row=>[row.channel,row.nik,row.count]),[
 ['GraPARI','NIK-FIKTIF-B',6],['E-Care','NIK-FIKTIF-B',3],
]);
assert.deepEqual(ranking.Fixed[0].monthly,[{month:'2026-10',count:5}]);
assert.equal(ranking.Fixed[0].previous,0);
const range=hardSkillReport(data,new URLSearchParams({from:'2026-08-01',to:'2026-11-30'})).badTicketAgentRanking;
assert.deepEqual(range.months,['2026-08','2026-09','2026-10','2026-11']);
assert.deepEqual(range.Fixed.find(row=>row.nik==='NIK-FIKTIF-C').monthly.map(row=>row.count),[null,9,0,null]);
const grapariRange=hardSkillReport(data,new URLSearchParams({from:'2026-09-01',to:'2026-10-31',channel:'GraPARI'})).badTickets[0].services[0];
const grapariOctober=hardSkillReport(data,new URLSearchParams({from:'2026-10-01',to:'2026-10-31',channel:'GraPARI'})).badTickets[0].services[0];
assert.equal(grapariRange.suspectCount,2);
assert.deepEqual(grapariRange.suspects.map(row=>row.count),[9,4]);
assert.equal(grapariOctober.suspectCount,1);

const source=await readFile(new URL('../dashboard-hard-skill.js',import.meta.url),'utf8');
const start=source.indexOf('function hardSkillDisplayAgentName(');
const end=source.indexOf('\nfunction hardSkillNationalAnalytics(',start);
const context=vm.createContext({
 hardSkillNationalRankService:'Fixed',
 hardSkillNationalRankFilters:{Fixed:{q:'',channel:'Call Center',area:'',region:'',unitSite:''},
  Mobile:{q:'',channel:'',area:'',region:'',unitSite:''}},
 hardSkillNumber:new Intl.NumberFormat('id-ID'),
 hardSkillMonthLabel:key=>key,
 hardSkillCount:(count,label)=>`${count} ${label}`,
 el:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
 ranking,
});
vm.runInContext(source.slice(start,end),context);
assert.equal(vm.runInContext('hardSkillDisplayAgentName("NABILAH ATIKAH FELLA")',context),'Nabilah Atikah Fella');
const fixedHtml=vm.runInContext('hardSkillNationalAgentRanking(ranking)',context);
assert.match(fixedHtml,/1 agen · urutan Bad Ticket terbanyak ke paling sedikit/);
assert.match(fixedHtml,/<td>NIK-FIKTIF-A<\/td>/);
assert.match(fixedHtml,/<th scope="colgroup" colspan="2">Bad Ticket<\/th>/);
assert.match(fixedHtml,/<th scope="col">Okt 2026<\/th><th scope="col">vs Sep 2026 \(MoM\)<\/th>/);
assert.match(fixedHtml,/▲ 5/);
assert.doesNotMatch(fixedHtml,/NIK-FIKTIF-B/);
context.hardSkillNationalRankService='Mobile';
const mobileHtml=vm.runInContext('hardSkillNationalAgentRanking(ranking)',context);
assert.match(mobileHtml,/aria-selected="true" tabindex="0">Mobile/);
assert.match(mobileHtml,/<td>NIK-FIKTIF-B<\/td>/);
context.ranking=range;
const rangeHtml=vm.runInContext('hardSkillNationalAgentRanking(ranking)',context);
assert.match(rangeHtml,/<th scope="col">Agu 2026<\/th><th scope="col">Sep 2026<\/th><th scope="col">Okt 2026<\/th><th scope="col">Nov 2026<\/th><th scope="col">Total<\/th>/);
assert.match(rangeHtml,/<th scope="colgroup" colspan="5">Bad Ticket<\/th>/);
console.log('PASS: national Fixed/Mobile rankings aggregate per CTP and NIK, filter, and sort descending.');
