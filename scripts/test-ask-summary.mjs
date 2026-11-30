import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {localAskDrilldown} from './local-ask-drilldown.mjs';
const root=new URL('../',import.meta.url),ctx=vm.createContext({structuredClone,Blob,TextEncoder,URLSearchParams,console,localStorage:{getItem:()=>null,setItem:()=>{}},setTimeout,clearTimeout});
for(const name of ['survey-monitor.js','dashboard-workspace.js','dashboard-insights.js','dashboard-hard-skill.js','dashboard-downloads.js','dashboard-period.js'])vm.runInContext(await readFile(new URL(name,root),'utf8'),ctx);
const html=await readFile(new URL('index.html',root),'utf8');vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/render\(\);\s*$/,''),ctx);
const run=s=>JSON.parse(JSON.stringify(vm.runInContext(s,ctx)));
run(`
 reportFrom='2026-10-01';reportTo='2026-10-31';dashboardTrialWindow='month';
 ctpScope='All locations';area='All Areas';region='All Regions';dashboardUnit='';
 const fictionalGroup=(total,high)=>({total,high,scoreSum:80*total,dimensionSums:[80*total,80*total,80*total]});
 localAskReport={
 '2026-09':{groups:{'Walk In Mitra':fictionalGroup(10,[5,6,7]),'Walk In TOMO':fictionalGroup(10,[6,7,8]),'Call In':fictionalGroup(20,[12,13,14]),'E-Care':fictionalGroup(10,[7,8,9])}},
 '2026-10':{groups:{'Walk In Mitra':fictionalGroup(10,[6,6,7]),'Walk In TOMO':fictionalGroup(10,[7,7,8]),'Call In':fictionalGroup(20,[11,14,14]),'E-Care':fictionalGroup(10,[8,7,9])}}
 };
`);
// Each channel uses the same summary with its own prior-period denominator.
for (const channel of ['GraPARI','Contact Center','E-Care']) {
 run(`ctp=${JSON.stringify(channel)}`);
 const scoped = run('ctpExecutiveDashboard(filtered(),true)');
 const overview = scoped.match(/<article class="canvas-panel canvas-ask">[\s\S]*?<\/article>/)[0];
 const previousRates = run('dashboardAskTotals(Object.values(dashboardAskSnapshot(localAskReport["2026-09"]).groups))');
 assert.equal((overview.match(/class="canvas-ask-summary-metric"/g)||[]).length,3);
 assert.equal((overview.match(/class="canvas-pass-national-marker"/g)||[]).length,3);
 assert.equal((overview.match(/class="canvas-ask-national-mom"/g)||[]).length,3);
 assert.match(overview,/Garis putih menandai persentase High September 2026/);
 previousRates.high.forEach(high=>assert.ok(overview.includes(`left:clamp(2px,${100*high/previousRates.total}%,calc(100% - 2px))`),channel));
 assert.match(overview,/data-ask-names-label="High Attitude"/);
 assert.match(overview,/data-ask-names-label="Low Knowledge"/);
}
run("ctp='All CTPs'");

run("ctp='E-Care';delete localAskReport['2026-09']");
const missing=run('ctpExecutiveDashboard(filtered(),true)').match(/<article class="canvas-panel canvas-ask">[\s\S]*?<\/article>/)[0];
assert.match(missing,/Pembanding belum tersedia/);
assert.doesNotMatch(missing,/class="canvas-pass-national-marker"|class="canvas-ask-national-delta/);
run("setDashboardTrialPeriod('ytd','2026-10');true");
const ytd=run('ctpExecutiveDashboard(filtered(),true)').match(/<article class="canvas-panel canvas-ask">[\s\S]*?<\/article>/)[0];
assert.doesNotMatch(ytd,/canvas-pass-national-marker|canvas-ask-national-mom/);
console.log('PASS: channel ASK summaries share three cards, scoped prior markers, MoM, and drill-down controls; missing comparisons and YTD remain accurate.');

// Fictional Try Out scores keep the four-session chart separate from the CTP distribution.
const tryoutValues={
 'GraPARI':[90,95,100,85],
 'Call Center':[75,80,85,70],
 'E-Care':[65,70,75,60],
};
const sessions=['TO 1','TO 2','TO 3','iFest'];
const metrics=value=>({count:1,sum:value,high:Number(value>=80),mid:Number(value>=70&&value<80),low:Number(value<70)});
const locations={};
for(const [channel,values] of Object.entries(tryoutValues))
 locations[JSON.stringify([channel,channel==='GraPARI'?'Area Fiktif':'Site Fiktif'])]=Object.fromEntries(sessions.map((session,index)=>[session,metrics(values[index])]));
const scores=Object.fromEntries(sessions.map((session,index)=>{
 const values=Object.values(tryoutValues).map(row=>row[index]);
 return [session,{count:values.length,sum:values.reduce((a,b)=>a+b,0),high:values.filter(v=>v>=80).length,mid:values.filter(v=>v>=70&&v<80).length,low:values.filter(v=>v<70).length}];
}));
vm.runInContext(`var tryoutFixture=${JSON.stringify({tryoutScores:scores,tryoutLocations:locations})};
 ctp='All CTPs';area='All Areas';region='All Regions';ctpScope='All locations';dashboardUnit='';dashboardReportAreas=null;
 tryoutSelectedSession='TO 1';tryoutSelectedChannel='';`,ctx);
const panel=()=>run(`dashboardTryoutAnalyticsPanel({rawSnapshots:[tryoutFixture],priorRawSnapshots:[],askPeriod:'Oktober 2026',multiMonth:false,priorShort:'Sept 2026'})`);
let tryoutPanel=panel();
assert.equal((tryoutPanel.match(/class="tryout-svg-bar"/g)||[]).length,4);
assert.doesNotMatch(tryoutPanel,/Target 80|stroke-dasharray="4 3"/);
assert.match(tryoutPanel,/MoM iFest belum tersedia karena Sept 2026 tidak memiliki skor iFest/);
assert.equal((tryoutPanel.match(/data-tryout-open-channel=/g)||[]).length,3);
assert.match(tryoutPanel,/Total nilai terisi<\/span><strong>3<\/strong>/);
assert.match(tryoutPanel,/Distribusi Skor · Semua CTP<\/h4><p>12 penilaian/);
vm.runInContext("tryoutSelectedChannel='GraPARI';ctp='E-Care'",ctx);
tryoutPanel=panel();
assert.match(tryoutPanel,/Distribusi Skor · GraPARI<\/h4><p>4 penilaian/);
assert.match(tryoutPanel,/Total nilai terisi<\/span><strong>1<\/strong>/);
assert.equal((tryoutPanel.match(/data-tryout-open-channel=/g)||[]).length,3);
vm.runInContext("localAskReport['2026-10']=tryoutFixture;ctp='All CTPs';tryoutSelectedChannel='';tryoutSelectedSession='ALL';setDashboardTrialPeriod('month','2026-10')",ctx);
const currentPeriodPanel=run('dashboardCurrentTryoutPanel()');
assert.match(currentPeriodPanel,/Data ASK Oktober 2026/);
assert.equal((currentPeriodPanel.match(/class="tryout-svg-bar"/g)||[]).length,4);
console.log('PASS: Try Out shows four sessions, independent CTP distribution, and three CTP breakdown rows.');
const fictionalPlacements={placements:{'2026-01':{'FICTIONAL-1':[
 'Walk In Mitra','HAHAKO (HA)',['GraPARI','Area Fiktif','Region Fiktif','UNIT-1','Unit Fiktif'],
 'CSR Fiktif',[90,90,90],'excellent',{'TO 1':75,'TO 2':90,'TO 3':100,iFest:100},
]}}};
const tryoutDetail=localAskDrilldown(fictionalPlacements,new URLSearchParams({
 view:'tryout',from:'2026-01-01',to:'2026-01-31',session:'TO 1',sort:'score-desc',offset:'0',
}));
assert.equal(tryoutDetail.rows[0].tryoutScore,75);
assert.equal(tryoutDetail.rows[0].toIfest,91.25);
assert.equal(tryoutDetail.rows[0].ifest,100);
console.log('PASS: TO–iFest is the per-CSR average of TO 1, TO 2, TO 3, and iFest.');
