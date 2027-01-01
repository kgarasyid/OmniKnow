import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {hardSkillReport} from './hard-skill-report.mjs';

const channels = ['Call Center','E-Care'];
const badTickets = channels.flatMap(channel => [
  {channel,service:'Fixed',month:'2026-10',site:'Site 1 · Bandung',category:'Kategori Fixed Fiktif',count:21},
  {channel,service:'Mobile',month:'2026-10',site:'Site 2 · Semarang',category:'Kategori Mobile Fiktif',count:8},
]);
const badTicketAgents = channels.flatMap(channel => [
  ...Array.from({length:6},(_,index) => ({channel,service:'Fixed',month:'2026-10',
    site:'Site 1 · Bandung',agent:`1234000${index}`,name:`Agen Fixed Fiktif ${index}`,category:'Kategori Fixed Fiktif',count:index+1})),
  {channel,service:'Mobile',month:'2026-10',site:'Site 2 · Semarang',
    agent:'98760001',name:'Agen Mobile Fiktif',category:'Kategori Mobile Fiktif',count:8},
]);
const data = {badTickets,badTicketAgents,mobileTicketDates:{'2026-10':'2026-10-20'}};
const source = await readFile(new URL('../dashboard-hard-skill.js',import.meta.url),'utf8');
const start = source.indexOf('function hardSkillCategoryCount(');
const end = source.indexOf('\nfunction hardSkillGrapariScope(',start);
assert.ok(start>=0 && end>start);
const context = vm.createContext({
  hardSkillScore:new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}),
  dashboardShortMonth:month=>month,
  el:value=>String(value),
  hardSkillNumber:new Intl.NumberFormat('id-ID'),
  hardSkillMovement:()=>'',
  hardSkillSlideTable:(title,headers,rows)=>`<section data-title="${title}">${headers.join('|')}:${rows.map(row=>row.map(cell=>cell?.html || cell).join('|')).join(';')}</section>`,
  hardSkillTicketPerformance:()=>'<div>Grafik</div>',
  hardSkillSlideDisclosure:(_id,_title,_period,body)=>body,
});
vm.runInContext(source.slice(start,end),context);

for (const channel of channels) {
  const ticket = hardSkillReport(data,new URLSearchParams({from:'2026-10-01',to:'2026-10-31',channel})).badTickets[0];
  const [fixed,mobile] = ticket.rankingsByService;
  assert.deepEqual([fixed.name,mobile.name],['Fixed','Mobile']);
  assert.deepEqual([fixed.categories[0].label,mobile.categories[0].label],
    ['Kategori Fixed Fiktif','Kategori Mobile Fiktif']);
  assert.deepEqual(fixed.agents.map(row=>row.count),[6,5,4,3,2]);
  assert.equal(fixed.categories[0].share,100);
  assert.deepEqual(mobile.agents[0].categoryMonths[0].categories,[{label:'Kategori Mobile Fiktif',count:8}]);
  assert.deepEqual(mobile.agents.map(row=>row.label),['Agen Mobile Fiktif']);
  context.ticket = ticket;
  const html = vm.runInContext('hardSkillSitePerformance(ticket,"Oktober 2026",null,true)',context);
  const titles = [...html.matchAll(/data-title="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(titles,[
    'Top 5 Kategori Bad Ticket Fixed','Top 5 Kategori Bad Ticket Mobile',
    'Top 5 Agen Bad Ticket Terbanyak Fixed','Top 5 Agen Bad Ticket Terbanyak Mobile',
  ]);
  assert.match(html,/Kategori Mobile Fiktif/);
  assert.match(html,/Agen Mobile Fiktif/);
  assert.doesNotMatch(html,/Kontribusi/);
  assert.doesNotMatch(html,/Kategori dominan/);
  assert.match(html,/data-hard-skill-category-popup aria-haspopup="dialog"/);
  assert.doesNotMatch(html,/<details class="hard-skill-agent-categories">/);
}
const categoryFixture = {badTickets:Array.from({length:6},(_,i)=>({channel:'Call Center',service:'Fixed',
  month:'2026-10',category:`Kategori Fiktif ${i}`,count:1})),badTicketAgents:[
  {channel:'Call Center',service:'Fixed',month:'2026-10',agent:'12345678',category:'A',count:2},
  {channel:'Call Center',service:'Fixed',month:'2026-10',agent:'12345678',category:'B',count:2},
]};
const ranking = hardSkillReport(categoryFixture,new URLSearchParams({from:'2026-10-01',to:'2026-10-31',channel:'Call Center'})).badTickets[0].rankingsByService[0];
assert.equal(ranking.categories.length,5);
assert.equal(ranking.categories[0].share,100/6);
assert.deepEqual(ranking.agents[0].categoryMonths[0].categories,[{label:'A',count:2},{label:'B',count:2}]);
console.log('PASS: Top 5 kategori dan agen terpisah untuk Fixed/Mobile pada Call Center dan E-Care.');
