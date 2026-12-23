import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../dashboard-workspace.js',import.meta.url),'utf8');
const start=source.indexOf('function askMonthlyDecisionPanel('),end=source.indexOf('function openAskMonthlyDecision(',start);
assert.ok(start>=0&&end>start);
const months=Array.from({length:11},(_,index)=>`2026-${String(index+1).padStart(2,'0')}`);
const labels=Object.fromEntries(months.map((month,index)=>[month,['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov'][index]]));
const render=runInNewContext(`${source.slice(start,end)};askMonthlyDecisionPanel`,{el:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;'),ASK_SHORT_MONTHS:labels,ASK_FULL_MONTHS:labels,Intl});
const records=[
 {nik:'FIC-1',name:'Fictional One',month:'2026-10',score:0,scores:{'2026-09':75,'2026-10':0,'2026-11':20},needsReview:true,inKpi:false,reason:'Perlu review nilai ASK',decision:'exclude_review'},
 {nik:'FIC-1',name:'Fictional One',month:'2026-11',score:20,scores:{'2026-09':75,'2026-10':0,'2026-11':20},needsReview:true,inKpi:false,reason:'Perlu review nilai ASK',decision:'exclude_review'},
];
const zeros=[{nik:'FIC-2',name:'Fictional Two',job:'Agent',jobName:'Agent_Webservice',channel:'Call Center',areaSite:'Fictional Site',unit:'Fictional Unit',region:'Fictional Region',mitraPengelola:'Fictional Mitra',reviewReason:'Perlu Review ASK',scores:Object.fromEntries(months.map(month=>[month,0]))}];
const html=render(records,true,zeros,months);
assert.match(html,/Perlu Review Nilai ASK · 2 orang/);
assert.equal((html.match(/<tr>/g)||[]).length,3,'One header and one row per person');
assert.match(html,/Fictional One/);
assert.match(html,/Fictional Two/);
assert.match(html,/Perlu Review ASK/);
assert.match(html,/data-review-zero="1"/);
assert.match(html,/ASK Okt/);
for(const label of ['JOB','Job Name','CTP','Area / Site','Unit','Region','Mitra Pengelola'])assert.match(html,new RegExp(label));
assert.match(html,/Fictional Region/);
assert.match(html,/Fictional Mitra/);
assert.match(html,/75/,'Non-review source months remain visible');
assert.match(html,/Bulan <select/);
assert.match(html,/Konfirmasi/);
assert.doesNotMatch(html,/data-monthly-all|data-monthly-bulk/);
const confirmed=months.map(month=>({nik:'FIC-2',name:'Fictional Two',month,score:0,needsReview:false,decision:'excluded'}));
const after=render([...records,...confirmed],true,zeros,months);
assert.doesNotMatch(after,/Fictional Two/,'Fully confirmed zero-score person leaves pending review');
console.log('PASS: review grid groups monthly cases, shows zero-score cases, and removes confirmed cases.');
