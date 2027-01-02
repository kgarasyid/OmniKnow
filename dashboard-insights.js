const DASHBOARD_CSR_ICON_PATH = 'M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m19 0v-2a4 4 0 0 0-3-4m-2-12a4 4 0 0 1 0 8M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z';
const DASHBOARD_ASK_DIMENSION_ICONS = {
 Attitude:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 14a5 5 0 0 0 8 0M9 9h.01M15 9h.01',
 Skill:'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8Z',
 Knowledge:'M12 6v15M3 4h5a4 4 0 0 1 4 2 4 4 0 0 1 4-2h5v14h-5a4 4 0 0 0-4 3 4 4 0 0 0-4-3H3V4Z',
};
const DASHBOARD_QUADRANT_SERIES = [
 {segment:'Call In',label:'Call Center',color:'call-center'},
 {segment:'E-Care',label:'E-Care',color:'ecare'},
 {segment:'Walk In TOMO',label:'GraPARI · TOMO',color:'tomo'},
 {segment:'Walk In Mitra',label:'GraPARI · Mitra',color:'mitra'},
];

function dashboardAskChannelIcon(channel) {
 return dashboardChannelIcon(DASH_CHANNELS.find(item=>item.label===channel)?.icon);
}

// Additive demo migration: existing assignments and connected survey rosters are retained.
function seedEcare(){
  if(state.ecareDemoVersion===1)return;
  for(let i=0;i<12;i++){
    const id='ECARE-DEMO-'+String(i+1).padStart(3,'0');
    if(state.agents.some(a=>a.id===id))continue;
    const a=AREAS[i%4],pre=50+i*2;
    state.agents.push({id,name:'E-Care Demo Agent '+String(i+1).padStart(2,'0'),ctp:'E-Care',area:a,region:REGIONS[a][Math.floor(i/4)],pre,post:Math.min(100,pre+10+i%5*3),attitude:66+i*2,skill:62+i*3,knowledge:65+i*3,complete:i%5!==0,certified:i%4!==0,csat:74+i*2,trainingHours:10+i,unitName:'E-Care Demo Team',branch:'E-Care Demo Team'});
  }
  state.ecareDemoVersion=1;
}
function isShowcaseAgent(a){return demoAgents.some(d=>d.id===a.id)||/^ECARE-DEMO-\d{3}$/.test(a.id)}
function vocRows(xs=filtered()){
  const topics=['Resolution clarity','Response speed','Agent empathy','Follow-up'];
  const sentiments=['Positive','Neutral','Negative'];
  return xs.filter(isShowcaseAgent).flatMap(a=>Array.from({length:3},(_,j)=>{const i=Number(a.id.replace(/\D/g,'')),v=(i*3+j*7)%10,sentiment=sentiments[v<6?0:v<8?1:2],topic=topics[(i+j)%4];return {feedback_id:'VOC-'+a.id+'-'+j,agent_id:a.id,nik:a.nik||a.id,name:a.name,ctp:a.ctp,location:agentLocation(a),region:a.region,date:'2026-10-'+String(10+(i+j)%19).padStart(2,'0'),sentiment,topic,comment:sentiment==='Positive'?'Clear and helpful support.':sentiment==='Neutral'?'Support was adequate; more detail would help.':'Resolution and follow-up need improvement.',source:'Dummy customer feedback'};}));
}
let vocSentiment='All',vocTopic='All';
function visibleVoc(xs){return vocRows(xs).filter(r=>(vocSentiment==='All'||r.sentiment===vocSentiment)&&(vocTopic==='All'||r.topic===vocTopic))}
function agentVocPanel(xs){const all=vocRows(xs),rows=visibleVoc(xs);return `<section class="dw-voc"><div class="dw-section-title"><div><h2>Agent VoC · Voice of Customer</h2><p>Dummy customer feedback linked to agents. ${all.length} responses · ${new Set(all.map(r=>r.agent_id)).size} agents.</p></div></div><div class="dw-grid">${dashCard('Customer sentiment','Click a bar to filter feedback; hover or focus for counts',insightBars(['Positive','Neutral','Negative'].map((s,i)=>({label:s,value:all.filter(r=>r.sentiment===s).length,color:['#1B4F8A','#6B7280','#C8202E'][i],action:'voc-sentiment',key:s})),Math.max(1,all.length)))}${dashCard('Customer feedback topics','Click a topic to inspect related feedback',insightBars(['Resolution clarity','Response speed','Agent empathy','Follow-up'].map(s=>({label:s,value:all.filter(r=>r.topic===s).length,action:'voc-topic',key:s})),Math.max(1,...['Resolution clarity','Response speed','Agent empathy','Follow-up'].map(s=>all.filter(r=>r.topic===s).length))))}</div><div class="dw-footer"><span>${rows.length} matching responses · ${el(vocSentiment)} sentiments · ${el(vocTopic)} topics</span><button class="btn" data-voc-reset>Reset VoC selection</button></div>${dashTable(rows,['name','ctp','location','sentiment','topic','comment','source'])}<p class="small">VoC selection filters this feedback table only. Shared CTP / Area / Site / Region filters apply to the entire page. No sentiment is inferred from test scores.</p></section>`}
function insightBars(rows,max=100){return `<div class="dw-bars">${rows.map(r=>`<button class="di-bar" ${r.action?`data-insight-action="${r.action}" data-insight-key="${el(r.key)}"`:''} data-chart-tip="${el(r.label+': '+r.value+(r.unit?' '+r.unit:''))}" type="button"><span><span>${el(r.label)}</span><strong>${r.value}${el(r.unit||'')}</strong></span><span class="dw-track"><span style="width:${Math.min(100,Math.max(0,r.value/max*100))}%;background:${r.color||'#1B4F8A'}"></span></span></button>`).join('')||'<p class="dw-empty">No matching records.</p>'}</div>`}
function rankDataset(xs=filtered(),tab=dashboardTab,sub=dashboardSub[tab]){
  if(tab===5&&sub==='VoC'){const feedback=dashFilteredRaw(xs);return {metric:'Positive VoC responses (%) per agent · dummy feedback',rows:xs.filter(a=>feedback.some(r=>r.agent_id===a.id)).map(a=>{const rs=feedback.filter(r=>r.agent_id===a.id);return {...a,score:rs.filter(r=>r.sentiment==='Positive').length/rs.length*100}})}}
  if(tab===5&&sub==='Agents'){const ids=new Set(dashFilteredRaw(xs).map(r=>r.agent_id));xs=xs.filter(a=>ids.has(a.id))}
  if(tab===5&&sub==='Activities'){const ids=new Set(dashFilteredRaw(xs).flatMap(r=>[...activityAgentIds(state.activities.find(a=>a.id===r.activity_id))]));xs=xs.filter(a=>ids.has(a.id))}
  if(tab===2||tab===3||(tab===4&&sub==='Reguler Try Out')||(tab===5&&sub==='Programs')){
    const rs=tab===5?dashFilteredRaw(xs):dashboardProgramRows(xs,sub),ids=[...new Set(rs.map(r=>r.agent_id))];
    return {metric:'Average recorded program score / 100',rows:ids.map(id=>{const scored=rs.filter(r=>r.agent_id===id&&validAssessmentScore(r.score));const a=xs.find(a=>a.id===id)||state.agents.find(a=>a.id===id);return {...a,score:scored.length?avg(scored.map(r=>Number(r.score))):null}}).filter(r=>r.id&&r.score!==null)};
  }
  if(tab===0||tab===4){const key=tab===4&&sub==='Pre Test'?'pre':'post';return {metric:(key==='pre'?'Pre-test':'Post-test')+' score / 100 · matched pairs',rows:assessmentRows(xs).map(a=>({...a,score:Number(a[key])}))}}
  return {metric:'Weighted ASK / 100 · 40% Attitude, 30% Skill, 30% Knowledge',rows:xs.map(a=>({...a,score:a.attitude*.4+a.skill*.3+a.knowledge*.3}))};
}
function rankingLists(data){const unique=[...new Map(data.rows.map(a=>[a.id,a])).values()].filter(a=>Number.isFinite(a.score));const top=[...unique].sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,5),bottom=[...unique].sort((a,b)=>a.score-b.score||a.id.localeCompare(b.id)).slice(0,5);return {all:unique,top,bottom}}
function rankingPanel(data){const lists=rankingLists(data);const previous=new Map(withPreviousPeriod(()=>rankDataset(filtered(),page===3?1:page===8?4:dashboardTab,page===8?"Post Test":undefined).rows).map(a=>[a.id,a.score]));const renderList=(rows,ascending)=>rows.map(a=>`<button class="di-rank" data-agent="${el(a.id)}"><span class="di-rank-number">${1+lists.all.filter(x=>ascending?x.score<a.score:x.score>a.score).length}</span><span><strong>${el(a.name)}</strong><small>${el(a.ctp==='Contact Center'?'Call Center':a.ctp)} · ${el(agentLocation(a))} · ${el(a.id)}</small></span><span class="rank-result"><b>${a.score.toFixed(1)}</b>${momBadge(a.score,previous.get(a.id))}</span></button>`).join('')||'<p class="dw-empty">No scored agents in this scope.</p>';return `<section class="di-rankings"><div class="dw-section-title"><div><h2>Top & bottom agent rankings</h2><p>${el(data.metric)} · ${lists.all.length} scored agents. Click an agent for details.</p></div></div><div class="dw-grid">${dashCard('Top 5','Highest scores in the current scope',renderList(lists.top,false))}${dashCard('Bottom 5','Lowest scores in the current scope',renderList(lists.bottom,true))}</div><p class="small">Equal scores share a rank; agent ID orders ties. With fewer than 10 scored agents, the two lists may overlap. Showcase rankings are not employee performance decisions.</p></section>`}
function extraCharts(xs,tab=dashboardTab,sub=dashboardSub[tab]){
  const data=rankDataset(xs,tab,sub),rows=data.rows;
  const bands=SCORE_BANDS.map(b=>({label:b.label,value:rows.filter(a=>a.score>=b.min&&a.score<b.max).length,color:b.color}));
  const regionRows=[...new Set(rows.map(a=>a.region))].map(r=>({label:r,value:Number(avg(rows.filter(a=>a.region===r).map(a=>a.score)).toFixed(1)),action:'region',key:r}));
  return `<div class="dw-grid di-charts">${dashCard('Score distribution',data.metric+' · agent counts',insightBars(bands,Math.max(1,...bands.map(b=>b.value))))}${dashCard('Regional score comparison','Average score / 100 · click a region to filter this page',insightBars(regionRows))}</div>${tab===0||tab===4?pairedChangeChart(xs):''}`;
}
function pairedChangeChart(xs){const rows=assessmentRows(xs);return dashCard('Pre / post learning movement','Each dot is one matched agent. Horizontal: pre-test; vertical: post-test. Click a dot for agent details.',`<svg class="di-scatter" viewBox="0 0 560 290" role="group" aria-label="Pre and post score scatter plot"><path d="M40 20V250H530" fill="none" stroke="#6B7280"/><path d="M40 250L530 20" fill="none" stroke="#6B7280" stroke-dasharray="5 5"/>${[0,25,50,75,100].map(v=>`<text x="${40+4.9*v}" y="269" text-anchor="middle">${v}</text><text x="30" y="${254-2.3*v}" text-anchor="end">${v}</text>`).join('')}<text x="280" y="286" text-anchor="middle">Pre-test score / 100</text><text x="42" y="14">Post-test score / 100</text>${rows.map(a=>`<circle tabindex="0" role="button" data-agent="${el(a.id)}" aria-label="${el(a.name+' pre '+a.pre+', post '+a.post)}" data-chart-tip="${el(a.name+' · '+a.ctp+'\nPre '+a.pre+' · Post '+a.post+' · Gain '+(a.post-a.pre).toFixed(1)+' pp')}" cx="${40+Number(a.pre)*4.9}" cy="${250-Number(a.post)*2.3}" r="5" fill="${a.post<a.pre?'#C8202E':'#1B4F8A'}" stroke="white"/>`).join('')}</svg><p class="small">Dashed line: no score change. Blue: unchanged or improved; red: lower post-test. ${rows.length} valid pairs; overlapping dots can represent multiple agents.</p>`)}

let testDeepDiveMovement = '';
let testDeepDiveProgram = '';
let testDeepDiveMethod = '';
let testDeepDiveSortKey = 'delta';
let testDeepDiveSortDir = 'desc';
const testDeepDiveFilters = {q:'',job:'',areaSite:'',region:'',unit:''};
let testDeepDiveOpen = true;
let tryoutPanelOpen = true;
let tryoutSelectedSession = 'ALL';
let tryoutSelectedChannel = '';
let tryoutAreaSortKey = 'average';
let tryoutAreaSortDir = 'desc';
let tryoutDrillFilter = null;
function dashboardCurrentTryoutPanel() {
 const start=reportFrom.slice(0,7), end=reportTo.slice(0,7);
 const months=[];
 for(let date=new Date(start+'-01T00:00:00Z');date.toISOString().slice(0,7)<=end;date.setUTCMonth(date.getUTCMonth()+1))
  months.push(date.toISOString().slice(0,7));
 const multiMonth=months.length>1;
 const prior=new Date(end+'-01T00:00:00Z');
 prior.setUTCMonth(prior.getUTCMonth()-1);
 const priorMonth=prior.toISOString().slice(0,7);
 return dashboardTryoutAnalyticsPanel({
  rawSnapshots:months.map(month=>localAskReport?.[month]),
  priorRawSnapshots:multiMonth?[]:[localAskReport?.[priorMonth]],
  askPeriod:dashboardTrialPeriodLabel(),multiMonth,priorShort:dashboardShortComparison(priorMonth),
 });
}

function setTestDeepDiveMovement(key) {
 if (!['naik','tetap','turun'].includes(key)) {
  testDeepDiveMovement = '';
  return;
 }
 if (testDeepDiveMovement === key) {
  testDeepDiveMovement = '';
  return;
 }
 testDeepDiveMovement = key;
 testDeepDiveSortKey = 'delta';
 testDeepDiveSortDir = key === 'turun' ? 'asc' : 'desc';
}

function setTestDeepDiveProgram(program) {
 testDeepDiveProgram = ['Bad Ticket','ACS Booster'].includes(program) ? program : '';
}

function setTestDeepDiveMethod(method) {
 testDeepDiveMethod = ['Offline','Online'].includes(method) ? method : '';
 testDeepDiveMovement = '';
}

function setTestDeepDiveSort(key) {
 const validKeys = ['id','name','channel','area','method','pre','post','delta'];
 if (!validKeys.includes(key)) return;
 if (testDeepDiveSortKey === key) {
  testDeepDiveSortDir = testDeepDiveSortDir === 'asc' ? 'desc' : 'asc';
 } else {
  testDeepDiveSortKey = key;
  testDeepDiveSortDir = ['id','name','channel','area','method'].includes(key) ? 'asc' : 'desc';
 }
}

function setTestDeepDiveOrder(value) {
 if (!value) {
  testDeepDiveSortKey = 'delta';
  testDeepDiveSortDir = 'desc';
  return;
 }
 const [key, dir] = String(value).split('-');
 if (!['pre','post','delta'].includes(key) || !['asc','desc'].includes(dir)) return;
 testDeepDiveSortKey = key;
 testDeepDiveSortDir = dir;
}

function dashboardTestDeepDive(training, breakdown) {
 if (!training?.pairs || !breakdown) return '';
 const number = new Intl.NumberFormat('id-ID');
 const decimal = new Intl.NumberFormat('id-ID', {maximumFractionDigits: 1});
 const fmt = (value, unit = '') => decimal.format(value) + unit;
 const allPairDetails = Array.isArray(breakdown.pairDetails) ? breakdown.pairDetails : [];
 const activeMethod = allPairDetails.some(row => row.method === testDeepDiveMethod) ? testDeepDiveMethod : '';
 const methodRows = activeMethod
  ? allPairDetails.filter(row => row.method === activeMethod)
  : allPairDetails;
 const programRows = testDeepDiveProgram
  ? methodRows.filter(row => row.program === testDeepDiveProgram)
  : methodRows;
 const totalPairs = allPairDetails.length ? programRows.length : (training.pairs || 0);
 const movement = allPairDetails.length ? {
  naik: programRows.filter(row => row.movement === 'naik').length,
  tetap: programRows.filter(row => row.movement === 'tetap').length,
  turun: programRows.filter(row => row.movement === 'turun').length,
 } : (training.pairMovement || {});
 const movementMeta = [
  {key:'naik',label:'Naik',color:'#42B883',textColor:'#16734F'},
  {key:'tetap',label:'Tetap',color:'#C9D0D8',textColor:'#586575'},
  {key:'turun',label:'Turun',color:'#F2363D',textColor:'#B91C24'},
 ];
 const cx = 280, cy = 145, outerR = 76, innerR = 46;
 const toXY = (rad, radius) => [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)];
 const arcPath = (startDeg, endDeg) => {
  const sRad = startDeg * Math.PI / 180;
  const eRad = endDeg * Math.PI / 180;
  const [x1, y1] = toXY(sRad, outerR);
  const [x2, y2] = toXY(eRad, outerR);
  const [x3, y3] = toXY(eRad, innerR);
  const [x4, y4] = toXY(sRad, innerR);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${outerR} ${outerR} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L${x3.toFixed(2)} ${y3.toFixed(2)} A${innerR} ${innerR} 0 ${large} 0 ${x4.toFixed(2)} ${y4.toFixed(2)} Z`;
 };
 let runningDeg = -90;
 const slices = totalPairs ? movementMeta.map(item => {
  const value = movement[item.key] || 0;
  const pct = value / totalPairs * 100;
  const sweep = value / totalPairs * 360;
  const startDeg = runningDeg;
  const endDeg = runningDeg + sweep;
  const midRad = ((startDeg + endDeg) / 2) * Math.PI / 180;
  runningDeg = endDeg;
  const [ax, ay] = toXY(midRad, outerR);
  const [ex, ey] = toXY(midRad, outerR + 20);
  const isRight = Math.cos(midRad) >= 0;
  return {...item, value, pct, startDeg, endDeg, ax, ay, ex, ey, ly: ey, isRight};
 }) : [];
 const spreadSide = sideSlices => {
  sideSlices.sort((a,b) => a.ly - b.ly);
  const minGap = 58;
  for (let i = 1; i < sideSlices.length; i++) {
   if (sideSlices[i].ly - sideSlices[i-1].ly < minGap) sideSlices[i].ly = sideSlices[i-1].ly + minGap;
  }
  const maxY = 250;
  for (let i = sideSlices.length - 1; i >= 0; i--) {
   const limit = i === sideSlices.length - 1 ? maxY : sideSlices[i+1].ly - minGap;
   if (sideSlices[i].ly > limit) sideSlices[i].ly = limit;
   if (sideSlices[i].ly < 42) sideSlices[i].ly = 42;
  }
 };
 spreadSide(slices.filter(s => s.value > 0 && s.isRight));
 spreadSide(slices.filter(s => s.value > 0 && !s.isRight));
 const donutSvg = totalPairs ? `<svg class="canvas-test-donut-svg" viewBox="0 0 560 290" role="group" aria-label="${number.format(movement.naik||0)} naik, ${number.format(movement.tetap||0)} tetap, ${number.format(movement.turun||0)} turun">
  ${slices.filter(s => s.value > 0).map(s => {
   const active = testDeepDiveMovement === s.key;
   const lx = s.isRight ? 394 : 166;
   const labelText = `${number.format(s.value)} (${fmt(s.pct,'%')})`;
   const iconX = s.isRight ? lx + 8 : lx - 23;
   const valueX = s.isRight ? lx + 28 : lx - 28;
   const titleX = s.isRight ? lx + 8 : lx - 8;
   const anchor = s.isRight ? 'start' : 'end';
   const shape = s.pct >= 99.99
    ? `<circle cx="${cx}" cy="${cy}" r="${(outerR+innerR)/2}" fill="none" stroke="${s.color}" stroke-width="${outerR-innerR}"/>`
    : `<path d="${arcPath(s.startDeg, s.endDeg)}" fill="${s.color}"/>`;
   return `<g class="canvas-test-slice${active?' is-active':''}" data-test-movement="${s.key}" role="button" tabindex="0" aria-pressed="${active}" aria-label="${s.label}: ${number.format(s.value)} peserta (${fmt(s.pct,'%')}). Klik untuk filter daftar peserta.">
    ${shape}
    <circle class="canvas-test-leader-dot" cx="${s.ax.toFixed(1)}" cy="${s.ay.toFixed(1)}" r="3.6" fill="${s.color}"/>
    <polyline class="canvas-test-leader-line" points="${s.ax.toFixed(1)},${s.ay.toFixed(1)} ${s.ex.toFixed(1)},${s.ly.toFixed(1)} ${lx},${s.ly.toFixed(1)}" fill="none" stroke="${s.color}" stroke-width="2"/>
    <text class="canvas-test-callout-title" x="${titleX}" y="${(s.ly - 7).toFixed(1)}" text-anchor="${anchor}" fill="${s.textColor}">${s.label}</text>
    <g transform="translate(${iconX},${(s.ly + 2).toFixed(1)}) scale(1.22)" fill="none" stroke="${s.textColor}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
     <circle cx="6" cy="4" r="2.3"/><path d="M1.8 11.2c0-2 1.9-3.2 4.2-3.2s4.2 1.2 4.2 3.2"/>
    </g>
    <text class="canvas-test-callout-value" x="${valueX}" y="${(s.ly + 16).toFixed(1)}" text-anchor="${anchor}">${labelText}</text>
   </g>`;
  }).join('')}
  <g transform="translate(${cx - 15},${cy - 34}) scale(2.5)" fill="none" stroke="#183458" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
   <circle cx="6" cy="4" r="2.3"/><path d="M1.8 11.2c0-2 1.9-3.2 4.2-3.2s4.2 1.2 4.2 3.2"/>
  </g>
  <text class="canvas-test-donut-total" x="${cx}" y="${cy + 24}" text-anchor="middle">${number.format(totalPairs)}</text>
 </svg>` : '<p class="canvas-test-coverage">Belum ada hasil lengkap untuk materi yang dipilih.</p>';
 const activeMeta = movementMeta.find(m => m.key === testDeepDiveMovement);
 const movementRows = activeMeta
  ? programRows.filter(row => row.movement === activeMeta.key)
  : programRows;
 const query = testDeepDiveFilters.q.trim().toLocaleLowerCase('id-ID');
 const filteredRows = movementRows.filter(row =>
  (!query || `${row.id || ''} ${row.name || ''}`.toLocaleLowerCase('id-ID').includes(query)) &&
  (!testDeepDiveFilters.job || row.job === testDeepDiveFilters.job) &&
  (!testDeepDiveFilters.areaSite || row.areaSite === testDeepDiveFilters.areaSite) &&
  (!testDeepDiveFilters.region || row.region === testDeepDiveFilters.region) &&
  (!testDeepDiveFilters.unit || row.unit === testDeepDiveFilters.unit)
 );
 const sortFactor = testDeepDiveSortDir === 'asc' ? 1 : -1;
 const sortedRows = [...filteredRows].sort((a,b) => {
  if (['id','name','channel','area','method'].includes(testDeepDiveSortKey)) {
   return sortFactor * String(a[testDeepDiveSortKey] || '').localeCompare(String(b[testDeepDiveSortKey] || ''), 'id-ID')
    || String(a.name || '').localeCompare(String(b.name || ''), 'id-ID');
  }
  return sortFactor * ((Number(a[testDeepDiveSortKey]) || 0) - (Number(b[testDeepDiveSortKey]) || 0))
   || String(a.name || '').localeCompare(String(b.name || ''), 'id-ID');
 });
 const sortHead = (key, label, numeric = false) => {
  const active = testDeepDiveSortKey === key;
  const arrow = active ? (testDeepDiveSortDir === 'asc' ? '▲' : '▼') : '⇅';
  const ariaSort = active ? (testDeepDiveSortDir === 'asc' ? 'ascending' : 'descending') : 'none';
  return `<th scope="col" aria-sort="${ariaSort}" class="${numeric?'is-num':''}"><button type="button" class="canvas-test-sort-btn${active?' is-active':''}" data-test-sort="${key}">${el(label)} <span aria-hidden="true">${arrow}</span></button></th>`;
 };
 const methodTabs = [
  ['','Semua'],
  ['Offline','Offline'],
  ['Online','Online'],
 ].map(([value,label]) => {
  const count = value ? allPairDetails.filter(row => row.method === value && (!testDeepDiveProgram || row.program === testDeepDiveProgram)).length
   : allPairDetails.filter(row => !testDeepDiveProgram || row.program === testDeepDiveProgram).length;
  return `<button type="button" class="canvas-test-program-btn${activeMethod===value?' is-active':''}" data-test-method="${value}" aria-pressed="${activeMethod===value}">${label} (${number.format(count)})</button>`;
 }).join('');
 const programTabs = [
  ['','Semua Materi'],
  ['Bad Ticket','Bad Ticket'],
  ['ACS Booster','ACS Booster'],
 ].map(([value, label]) => {
  const count = value ? methodRows.filter(r => r.program === value).length : methodRows.length;
  return `<button type="button" class="canvas-test-program-btn${testDeepDiveProgram===value?' is-active':''}" data-test-program="${value}" aria-pressed="${testDeepDiveProgram===value}">${label}${allPairDetails.length?` (${number.format(count)})`:''}</button>`;
 }).join('');
 const detailSelect = (key, label) => {
  const choices = [...new Set(programRows.map(row => String(row[key] || '').trim()).filter(Boolean))]
   .sort((a,b) => a.localeCompare(b, 'id-ID'));
  return `<label><span>${label}</span><select data-test-detail-filter="${key}" aria-label="Filter ${label}"><option value="">Semua ${label}</option>${choices.map(value => `<option value="${el(value)}"${testDeepDiveFilters[key]===value?' selected':''}>${el(value)}</option>`).join('')}</select></label>`;
 };
 const orderValue = ['pre','post','delta'].includes(testDeepDiveSortKey)
  ? `${testDeepDiveSortKey}-${testDeepDiveSortDir}` : '';
 const detailFilters = `<div class="canvas-test-drill-filters" role="group" aria-label="Filter daftar peserta Pre/Post Test">
  <label class="canvas-test-drill-search"><span>Cari Nama / NIK</span><input id="test-detail-q" type="search" data-test-detail-filter="q" value="${el(testDeepDiveFilters.q)}" placeholder="Ketik nama atau NIK" autocomplete="off"></label>
  ${detailSelect('job','Job')}${detailSelect('areaSite','Area / Site')}${detailSelect('region','Region')}${detailSelect('unit','Unit Name')}
  <label><span>Urutkan nilai</span><select data-test-detail-order aria-label="Urutkan nilai"><option value=""${!orderValue?' selected':''}>Sesuai kolom tabel</option><option value="delta-desc"${orderValue==='delta-desc'?' selected':''}>Selisih terbesar</option><option value="delta-asc"${orderValue==='delta-asc'?' selected':''}>Selisih terkecil</option><option value="post-desc"${orderValue==='post-desc'?' selected':''}>Post-test tertinggi</option><option value="post-asc"${orderValue==='post-asc'?' selected':''}>Post-test terendah</option><option value="pre-desc"${orderValue==='pre-desc'?' selected':''}>Pre-test tertinggi</option><option value="pre-asc"${orderValue==='pre-asc'?' selected':''}>Pre-test terendah</option></select></label>
  <button type="button" data-test-detail-reset>Reset filter</button>
 </div>`;
 const drillPanel = `<section class="canvas-test-drill-panel${activeMeta?` is-${activeMeta.key}`:''}" aria-label="Daftar peserta pre-test dan post-test">
  <header class="canvas-test-drill-header">
   <div>
    <h4>${activeMeta?'<i aria-hidden="true"></i>':''}Daftar peserta · ${activeMeta?activeMeta.label:'Semua hasil'}${activeMethod?` · ${activeMethod}`:''}${testDeepDiveProgram?` · ${el(testDeepDiveProgram)}`:''} (${number.format(sortedRows.length)} hasil)</h4>
    <p>Klik judul kolom untuk mengurutkan NIK, nama, CTP, area, metode, pre-test, post-test, atau selisih.</p>
   </div>
   <div class="canvas-test-drill-actions">
    <button type="button" class="canvas-test-pill${!activeMeta?' is-active is-all':''}" data-test-movement="">Semua (${number.format(totalPairs)})</button>
    ${movementMeta.map(m => `<button type="button" class="canvas-test-pill is-${m.key}${m.key===testDeepDiveMovement?' is-active':''}" data-test-movement="${m.key}">${m.label} (${number.format(movement[m.key]||0)})</button>`).join('')}
   </div>
  </header>
  ${detailFilters}
  ${sortedRows.length ? `<div class="canvas-test-drill-scroll" tabindex="0"><table class="canvas-test-drill-table">
   <thead><tr>${sortHead('id','NIK',true)}${sortHead('name','Nama')}${sortHead('channel','CTP')}${sortHead('area','Area')}${sortHead('method','Metode')}${sortHead('pre','Pre-test',true)}${sortHead('post','Post-test',true)}${sortHead('delta','Selisih',true)}</tr></thead>
   <tbody>${sortedRows.map(row => {
    const delta = Number(row.delta) || 0;
    const deltaClass = delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : '';
    const deltaText = `${delta > 0 ? '▲ +' : delta < 0 ? '▼ -' : '→ '}${fmt(Math.abs(delta))}`;
    const metaNote = [row.program || row.title, row.date].filter(Boolean).join(' · ');
    return `<tr>
     <td class="is-num">${el(row.id || '—')}</td>
     <td><strong>${el(row.name)}</strong>${metaNote?`<small>${el(metaNote)}</small>`:''}</td>
     <td>${el(row.channel)}</td>
     <td>${el(row.area)}</td>
     <td>${el(row.method || '—')}</td>
     <td class="is-num">${fmt(row.pre)}</td>
     <td class="is-num">${fmt(row.post)}</td>
     <td class="is-num ${deltaClass}">${deltaText}</td>
    </tr>`;
   }).join('')}</tbody>
  </table></div>` : '<p class="canvas-test-coverage" style="padding:12px 15px;margin:0">Rincian peserta belum tersedia untuk filter ini.</p>'}
 </section>`;
 return `<details class="canvas-test-deep-dive canvas-test-deep-disclosure canvas-executive-disclosure" aria-labelledby="canvas-test-deep-title"${testDeepDiveOpen?' open':''}>
  <summary class="canvas-test-deep-toggle">
   <div>
    <h3 id="canvas-test-deep-title">Performance Pre/Post Test</h3>
    <p class="canvas-test-coverage">n = peserta pada sesi, metode, dan materi yang dipilih; nilai pre/post kosong dihitung 0. Tabel menampilkan semua hasil pada pilihan tersebut; klik warna untuk memfilter berdasarkan perubahan nilai.</p>
   </div>
   <span class="canvas-executive-control"><span class="canvas-executive-hide">Sembunyikan</span><span class="canvas-executive-show">Tampilkan</span><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg></span>
  </summary>
  <div class="canvas-test-deep-body">
   <div class="canvas-test-deep-head">
    <div class="canvas-test-filter-stack">
     ${allPairDetails.some(row => row.method === 'Offline' || row.method === 'Online') ? `<div class="canvas-test-filter-row"><strong>Metode</strong><div class="canvas-test-program-filter" role="group" aria-label="Filter metode">${methodTabs}</div></div>` : ''}
     <div class="canvas-test-filter-row"><strong>Materi</strong><div class="canvas-test-program-filter" role="group" aria-label="Filter materi">${programTabs}</div></div>
    </div>
   </div>
   <div class="canvas-test-pie-layout">${donutSvg}<p class="canvas-test-donut-hint">Klik warna atau label <strong>Naik</strong>, <strong>Tetap</strong>, atau <strong>Turun</strong> untuk memfilter tabel; klik lagi untuk menampilkan semua.</p></div>
   ${drillPanel}
  </div>
 </details>`;
}
function dashboardEnrichment(xs){if(dashboardTab===1)return '';return `${dashboardTab===0?'':participantOverview(xs)}${extraCharts(xs)}${rankingPanel(rankDataset(xs))}${dashboardTab===0||(dashboardTab===4&&dashboardSub[4]!=='Reguler Try Out')?agentVocPanel(xs):''}`}
function alignNumericTableCells(root=document) {
 root.querySelectorAll('table tbody td, table tbody th').forEach(cell=>{
  const value=cell.textContent.trim();
  if (/^[+−-]?\d[\d.,\s]*(?:%|pp|poin|CSR|\/\s*100)?$/i.test(value)) cell.classList.add('numeric-data-cell');
 });
}
function bindTryoutAnalytics(root=document){
 root.querySelectorAll('.canvas-test-deep-disclosure').forEach(d=>d.addEventListener('toggle',()=>{testDeepDiveOpen=d.open}));
 root.querySelectorAll('.canvas-tryout-disclosure').forEach(d=>d.addEventListener('toggle',()=>{tryoutPanelOpen=d.open}));
 root.querySelectorAll('[data-tryout-session]').forEach(b=>b.addEventListener('click',()=>{const s=b.dataset.tryoutSession;tryoutSelectedSession=(tryoutSelectedSession===s&&s!=='ALL')?'ALL':s;if(tryoutDrillFilter?.scope==='session'){tryoutDrillFilter.session=tryoutSelectedSession;tryoutDrillFilter.offset=0}render()}));
 root.querySelectorAll('[data-tryout-channel]').forEach(b=>b.addEventListener('click',()=>{const c=b.dataset.tryoutChannel;tryoutSelectedChannel=tryoutSelectedChannel===c?'':c;if(tryoutDrillFilter?.scope==='distribution'){tryoutDrillFilter.channel=tryoutSelectedChannel;tryoutDrillFilter.offset=0}render()}));
 root.querySelectorAll('[data-tryout-open-channel]').forEach(b=>b.addEventListener('click',()=>{selectDashboardChannel(b.dataset.tryoutOpenChannel==='Call Center'?'Contact Center':b.dataset.tryoutOpenChannel);render()}));
 root.querySelectorAll('tr[data-tryout-session],tr[data-tryout-open-channel],g[data-tryout-session]').forEach(b=>b.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();b.click()}}));
 root.querySelectorAll('[data-tryout-sort]').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.tryoutSort;if(tryoutAreaSortKey===k){tryoutAreaSortDir=tryoutAreaSortDir==='asc'?'desc':'asc'}else{tryoutAreaSortKey=k;tryoutAreaSortDir=k==='label'?'asc':'desc'}render()}));
 root.querySelectorAll('[data-tryout-drill-band]').forEach(b=>b.addEventListener('click',()=>{
  const band=b.dataset.tryoutDrillBand??'';
  const scope=b.dataset.tryoutDrillScope||'distribution';
  const session=scope==='session'?tryoutSelectedSession:'ALL';
  const channel=scope==='distribution'?tryoutSelectedChannel:'';
  const same=tryoutDrillFilter&&tryoutDrillFilter.band===band&&tryoutDrillFilter.scope===scope&&tryoutDrillFilter.session===session&&tryoutDrillFilter.channel===channel;
  tryoutDrillFilter=same?null:{band,scope,session,listArea:'',channel,listUnit:'',q:'',sort:'score-desc',offset:0};
  render();
 }));
 const tryoutDrillBox=root.querySelector('[data-tryout-drill-mount]');
 if(tryoutDrillBox&&tryoutDrillFilter){
  const {band,listArea,listUnit,channel,session,q:dq,sort:dsort,offset}=tryoutDrillFilter;
  const params=new URLSearchParams({
   view:'tryout',
   from:reportFrom,
   to:reportTo,
   session:session||'ALL',
   band,listArea,listUnit:listUnit||'',channel:channel||'',q:dq,sort:dsort,offset:String(offset),
   compare:'previous',
  });
  fetch('/api/local-ask-drilldown?'+params).then(r=>r.ok?r.json():null).then(res=>{
   if(!tryoutDrillBox.isConnected)return;
   if(!res){tryoutDrillBox.innerHTML='<p class="dw-empty">Daftar nama Try Out belum tersedia.</p>';return}
   const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
   const avgFmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
   const cnt=new Intl.NumberFormat('id-ID');
   const end=res.offset+res.rows.length;
   const areas=res.options?.areas||[];
   const units=res.options?.units||[];
   const momCell=r=>{
    if(!Number.isFinite(r.previousScore))return `<span title="${res.comparison?.available?'Belum ada nilai bulan lalu':'Data bulan lalu belum tersedia'}">—</span>`;
    const d=r.tryoutScore-r.previousScore;
    const sym=d>0.049?'▲':d<-0.049?'▼':'→';
    return `<span class="canvas-ask-rank-move ${sym==='▲'?'is-up':sym==='▼'?'is-down':''}" title="Bulan lalu: ${fmt.format(r.previousScore)}">${sym} ${fmt.format(Math.abs(d))}</span>`;
   };
   tryoutDrillBox.innerHTML=`<div class="tryout-drill-head">
    <div><strong>Daftar Nama CSR Try Out</strong><small>${cnt.format(res.total)} peserta${band?' · '+{high:'High (≥80)',mid:'Mid (70–<80)',low:'Low (<70)'}[band]:''}${listArea?' · '+el(listArea):''}</small></div>
    <button type="button" class="btn" data-tryout-drill-close>Tutup</button>
   </div>
   <form class="canvas-ask-drill-search tryout-drill-filters">
    <label class="field">Nama CSR / NIK<input type="search" name="tq" value="${el(dq)}" placeholder="Cari nama atau NIK…"></label>
    <label class="field">CTP<select name="tchannel"><option value="">Semua CTP</option>${['GraPARI','Call Center','E-Care'].map(c=>`<option value="${c}"${channel===c?' selected':''}>${c}</option>`).join('')}</select></label>
    <label class="field">Area / Site<select name="tarea"><option value="">Semua area / site</option>${areas.map(a=>`<option value="${el(a)}"${listArea===a?' selected':''}>${el(a)}</option>`).join('')}</select></label>
    <label class="field">Unit<select name="tunit"><option value="">Semua unit</option>${units.map(u=>`<option value="${el(u)}"${listUnit===u?' selected':''}>${el(u)}</option>`).join('')}</select></label>
    <label class="field">Urutkan<select name="tsort">
     <option value="score-desc"${dsort==='score-desc'?' selected':''}>Nilai tertinggi</option>
     <option value="score-asc"${dsort==='score-asc'?' selected':''}>Nilai terendah</option>
     <option value="name-asc"${dsort==='name-asc'?' selected':''}>Nama A–Z</option>
     <option value="name-desc"${dsort==='name-desc'?' selected':''}>Nama Z–A</option>
    </select></label>
    <button type="submit" class="btn">Cari</button>
   </form>
   ${res.rows.length?`<div class="canvas-training-tryout-table-wrap tryout-area-scroll"><table class="canvas-training-tryout-table"><thead><tr><th>NIK</th><th>Nama</th><th>CTP</th><th>Area / Site</th><th>Unit</th><th scope="col">Mitra Pengelola</th><th class="is-num">TO 1</th><th class="is-num">TO 2</th><th class="is-num">TO 3</th><th class="is-num">iFest</th><th class="is-num" title="Rata-rata skor sesi yang tersedia dari TO 1, TO 2, TO 3, dan iFest">TO–iFest</th><th class="is-num">MoM</th></tr></thead><tbody>${res.rows.map(r=>`<tr><td>${el(r.id||'—')}</td><th scope="row">${el(r.name)}</th><td>${el(r.channel||'—')}</td><td>${el(r.areaSite||r.area||'—')}</td><td>${el(r.unit||'—')}</td><td>${el(csrMitra(r))}</td><td class="is-num">${r.to1!=null?fmt.format(r.to1):'—'}</td><td class="is-num">${r.to2!=null?fmt.format(r.to2):'—'}</td><td class="is-num">${r.to3!=null?fmt.format(r.to3):'—'}</td><td class="is-num">${r.ifest!=null?fmt.format(r.ifest):'—'}</td><td class="is-num"><span class="tryout-band-pill is-${r.band}">${avgFmt.format(r.toIfest)}</span></td><td class="is-num">${momCell(r)}</td></tr>`).join('')}</tbody></table></div>
   <div class="canvas-ask-drill-pager"><button type="button" class="btn" data-tryout-page="-20" ${res.offset===0?'disabled':''}>Sebelumnya</button><span>${cnt.format(res.offset+1)}–${cnt.format(end)} dari ${cnt.format(res.total)}</span><button type="button" class="btn" data-tryout-page="20" ${end>=res.total?'disabled':''}>Berikutnya</button></div>`:'<p class="dw-empty">Tidak ada peserta yang cocok.</p>'}`;
   tryoutDrillBox.querySelector('[data-tryout-drill-close]')?.addEventListener('click',()=>{tryoutDrillFilter=null;render()});
   const form=tryoutDrillBox.querySelector('.tryout-drill-filters');
   const apply=()=>{
    tryoutDrillFilter.q=form.tq.value.trim();
    tryoutDrillFilter.channel=form.tchannel.value;
    tryoutDrillFilter.listArea=form.tarea.value;
    tryoutDrillFilter.listUnit=form.tunit.value;
    tryoutDrillFilter.sort=form.tsort.value;
    tryoutDrillFilter.offset=0;
    render();
   };
   form?.addEventListener('submit',e=>{e.preventDefault();apply()});
   form?.tchannel?.addEventListener('change',()=>{form.tarea.value='';form.tunit.value='';apply()});
   form?.tarea?.addEventListener('change',()=>{form.tunit.value='';apply()});
   form?.tunit?.addEventListener('change',apply);
   form?.tsort?.addEventListener('change',apply);
   tryoutDrillBox.querySelectorAll('[data-tryout-page]').forEach(btn=>btn.addEventListener('click',()=>{tryoutDrillFilter.offset=Math.max(0,tryoutDrillFilter.offset+Number(btn.dataset.tryoutPage));render()}));
  }).catch(()=>{if(tryoutDrillBox.isConnected)tryoutDrillBox.innerHTML='<p class="dw-empty">Gagal memuat daftar nama Try Out.</p>'});
 }
}
function bindInsights(){alignNumericTableCells();bindTryoutAnalytics(document);document.querySelectorAll('[data-pass-loc-sort]').forEach(btn=>btn.addEventListener('click',()=>{const panel=btn.closest('.canvas-pass-donut-locations'),list=panel?.querySelector('ul'),mode=btn.dataset.passLocSort;if(!list)return;const items=[...list.children];items.sort((a,b)=>mode==='desc'?Number(b.dataset.locCount)-Number(a.dataset.locCount)||a.dataset.locLabel.localeCompare(b.dataset.locLabel,'id',{numeric:true}):mode==='asc'?Number(a.dataset.locCount)-Number(b.dataset.locCount)||a.dataset.locLabel.localeCompare(b.dataset.locLabel,'id',{numeric:true}):a.dataset.locLabel.localeCompare(b.dataset.locLabel,'id',{numeric:true}));items.forEach(li=>list.appendChild(li));panel.querySelectorAll('[data-pass-loc-sort]').forEach(b=>{const active=b===btn;b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active))})}));document.querySelectorAll('[data-insight-action]').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.insightKey;if(b.dataset.insightAction==='region'){if(region!==k)dashboardUnit='';region=k}if(b.dataset.insightAction==='voc-sentiment')vocSentiment=k;if(b.dataset.insightAction==='voc-topic')vocTopic=k;render()}));document.querySelectorAll('[data-voc-reset]').forEach(b=>b.addEventListener('click',()=>{vocSentiment='All';vocTopic='All';render()}));document.querySelectorAll('.di-scatter [data-agent]').forEach(b=>b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();modal={type:'agent',id:b.dataset.agent};render()}}));document.querySelectorAll('[data-download-page]').forEach(b=>b.addEventListener('click',()=>downloadPagePdf()));document.querySelectorAll('[data-download-excel]').forEach(b=>b.addEventListener('click',()=>downloadDashboardExcel()));}

function participantOverview(xs){
 const ids=new Set(xs.map(a=>a.id));
 const pairs=assessmentRows(xs).filter(a=>ids.has(a.id)),demo=xs.filter(isShowcaseAgent),weighted=a=>a.attitude*.4+a.skill*.3+a.knowledge*.3;
 const metric=(label,value,note)=>'<article class="dw-metric"><span>'+label+'</span><strong>'+value+'</strong><small>'+note+'</small></article>';
 const counts=key=>[...new Set(xs.map(key))].map(k=>({label:k,value:xs.filter(a=>key(a)===k).length}));
 const regions=counts(a=>a.region).map(r=>({...r,action:'region',key:r.label}));
 const monthKeys=[...new Set(xs.map(a=>(a.report_date||'2026-10-01').slice(0,7)))].sort();const months=monthKeys.map(label=>({label,value:xs.filter(a=>(a.report_date||'2026-10-01').startsWith(label)).length}));
 const mix=['Offline','Online'].map((label,i)=>({label,value:demo.filter(a=>Number(a.id.replace(/\D/g,''))%2===i).length,color:i?'#374151':'#1B4F8A'}));
 const scores=['attitude','skill','knowledge'].map((k,i)=>({label:k[0].toUpperCase()+k.slice(1),value:xs.length?Number(avg(xs.map(a=>a[k])).toFixed(1)):0,color:['#1B4F8A','#6B7280','#374151'][i]}));
 scores.push({label:'Weighted ASK',value:xs.length?Number(avg(xs.map(weighted)).toFixed(1)):0,color:'#C8202E'});
 return '<section class="di-overview"><h2>Participant & capability overview</h2><div class="dw-metrics">'+metric('Total participants',xs.length,'Agents in this overview')+metric('Unique agent IDs',new Set(xs.map(a=>a.id)).size,'Unique roster identities')+metric('Average post-test',pairs.length?avg(pairs.map(a=>a.post)).toFixed(1):'—',pairs.length+' valid pre/post pairs')+metric('Average total ASK',xs.length?avg(xs.map(weighted)).toFixed(1):'—','40% Attitude · 30% Skill · 30% Knowledge')+'</div><div class="dw-grid">'+dashCard('Participants by Month','Latest selected snapshot month per agent; dated dummy history',insightBars(months,Math.max(1,demo.length)))+dashCard('Participants by Region','All matching regions · click to filter',insightBars(regions,Math.max(1,...regions.map(r=>r.value))))+dashCard('Online vs Offline','Illustrative delivery mode for '+demo.length+' demo agents; other records excluded',askDonutChart(mix,demo.length,'learners'))+dashCard('ASK Score Averages','Dimension averages and weighted total / 100',xs.length?insightBars(scores):'<p>No matching agents.</p>')+'</div>'+dashCard('Participants by Area / Site','Operational locations; E-Care location is unassigned',insightBars(counts(agentLocation),Math.max(1,xs.length)))+'</section>';
}

function regularTrainingTestPairs(agents) {
 const ids = new Set(agents.map(agent=>agent.id));
 return state.activities.filter(activity=>['ACS Booster','Bad Ticket'].includes(activity.category) && inReport(activity.date))
  .flatMap(activity=>{
   const byAgent = new Map();
   for (const {agentId,type,score} of activity.assessmentRecords || []) {
    if (!ids.has(agentId) || !['pre','post'].includes(type)) continue;
    const pair = byAgent.get(agentId) || {agentId};
    pair[type] = score;
    byAgent.set(agentId,pair);
   }
   return [...byAgent.values()].filter(pair=>validAssessmentScore(pair.pre) && validAssessmentScore(pair.post));
  });
}

function emptyDashboardAskMetrics() {
 return {total:0,scoreSum:0,dimensionSums:[0,0,0],high:[0,0,0]};
}

function addDashboardAskMetrics(target, group) {
 if (!group?.total) return target;
 target.total += group.total;
 target.scoreSum = target.scoreSum!=null && Number.isFinite(group.scoreSum) ? target.scoreSum+group.scoreSum : null;
 for (let i=0;i<target.high.length;i++) {
  target.high[i] += group.high[i];
  const sum = group.dimensionSums?.[i];
  target.dimensionSums[i] = target.dimensionSums[i]!=null && Number.isFinite(sum) ? target.dimensionSums[i]+sum : null;
 }
 return target;
}

function dashboardAskTotals(groups) {
 return groups.reduce(addDashboardAskMetrics,emptyDashboardAskMetrics());
}

function dashboardAskAverage(metrics, sum=metrics?.scoreSum) {
 return metrics?.total && Number.isFinite(sum) ? sum/metrics.total : null;
}

function addDashboardAskParameters(target, source) {
 for (const [key,parameters] of Object.entries(source || {})) {
  const group = target[key] ||= {};
  for (const [name,{count,gapSum}] of Object.entries(parameters)) {
   const metric = group[name] ||= {count:0,gapSum:0};
   metric.count += count;
   metric.gapSum += gapSum;
  }
 }
}

function dashboardAskSiteLabel(region,unit) {
 const normalize = value=>String(value || '').toLowerCase().replace(/[^a-z0-9]/g,'');
 const unitKey = normalize(unit), regionKey = normalize(region);
 const site = DASHBOARD_SITES.find(({city})=>unitKey.endsWith(normalize(city))) ||
  DASHBOARD_SITES.find(({name,city,region,aliases})=>[name,city,region,...aliases].some(label=>normalize(label)===regionKey));
 return site ? `${site.name} · ${site.city}` : region && region!=='Region belum tersedia' ? region : 'Site belum tercatat';
}

function dashboardAskSnapshot(snapshot, ytd=false) {
 if (!snapshot) return null;
 const channel = ctp==='All CTPs' ? '' : dashboardChannelLabel();
 const localUnit = dashboardLocalUnit();
 const selectedUnit = !localUnit && dashboardUnit && state.agents.find(agent=>dashboardUnitKey(agent)===dashboardUnit);
 const unitName = localUnit?.[4] || (selectedUnit ? dashboardUnitName(selectedUnit) : '');
 const unitId = localUnit?.[3] || selectedUnit?.unitId;
 const unitChannel = localUnit?.[0] || (selectedUnit?.ctp==='Contact Center'?'Call Center':selectedUnit?.ctp);
 const selectedArea = ctpScope==='All locations' ? '' : ctpScope;
 const selectedRegion = region==='All Regions' ? '' : region;
 const geoRegions = area==='All Areas' ? null : REGIONS[area];
 const depth = unitName ? 5 : selectedRegion || geoRegions ? 3 : selectedArea || dashboardReportAreas!==null ? 2 : 0;
 const norm = value=>String(value ?? '').trim().toLowerCase();
 const matches = (parts,level)=>{
  const [name,areaName,regionName,id,unit] = parts;
  return parts.length===level && (!channel || name===channel) &&
   dashboardMatchesReportArea(name,areaName) &&
   (!unitChannel || name===unitChannel) &&
   (!localUnit?.[1] || norm(localUnit[1])===norm(areaName)) &&
   (!localUnit?.[2] || norm(localUnit[2])===norm(regionName)) &&
   (!selectedArea || norm(areaName)===norm(selectedArea)) &&
   (!selectedRegion || norm(regionName)===norm(selectedRegion)) &&
   (!geoRegions || geoRegions.some(value=>norm(value)===norm(regionName))) &&
   (!unitName || (unitId ? String(id)===String(unitId) : norm(unit)===norm(unitName)));
 };
 const matchingLocations = (entries,level)=>Object.entries(entries || {}).map(([key,data])=>[JSON.parse(key),data])
  .filter(([parts])=>matches(parts,level));
 const buckets = entries=>depth ? matchingLocations(entries,depth).map(([,data])=>data) : [];
 const allowed = key=>!channel || (LOCAL_ASK_CHANNELS[channel] || []).includes(key) ||
  (channel==='GraPARI' && key==='GraPARI model belum tercatat');
 const groups = {};
 const areas = Object.create(null);
 const passLocations = new Map();
 const locations = matchingLocations(snapshot.locations,depth || 2);
 const nationalGroups = depth ? locations.map(([,data])=>data) : [snapshot.groups];
 for (const entries of nationalGroups) {
  for (const [name, group] of Object.entries(entries || {})) {
   if (!allowed(name)) continue;
   addDashboardAskMetrics(groups[name] ||= emptyDashboardAskMetrics(),group);
  }
 }
 const passArea = (name,areaName)=>name==='GraPARI' ? areaName || 'Area belum tercatat' : '';
 const savePassMetrics = (parts,entries,sourceRegion)=>{
  const key = JSON.stringify(parts);
  if (!passLocations.has(key)) passLocations.set(key,emptyDashboardAskMetrics());
  const total = passLocations.get(key);
  if (sourceRegion) (total.regions ||= new Set()).add(sourceRegion);
  for (const [segment,group] of Object.entries(entries)) {
   if (!allowed(segment)) continue;
   addDashboardAskMetrics(total,group);
   const segments = total.segments ||= {};
   addDashboardAskMetrics(segments[segment] ||= emptyDashboardAskMetrics(),group);
  }
  return total;
 };
 for (const [[name,areaName],entries] of locations) {
  const metrics = savePassMetrics([name,passArea(name,areaName)],entries);
  if (name==='GraPARI') areas[areaName] = metrics;
 }
 const details = depth>=3 ? locations : matchingLocations(snapshot.locations,3);
 for (const [[name,areaName,regionName,,unit],entries] of details) {
  const place = name==='GraPARI' ? regionName || 'Region belum tercatat' : dashboardAskSiteLabel(regionName,unit);
  savePassMetrics([name,passArea(name,areaName),place],entries,regionName);
 }
 const csrCounts = {};
 const counts = depth ? buckets(snapshot.csrLocations) : snapshot.csrCounts ? [snapshot.csrCounts] : [];
 for (const entries of counts) {
  for (const [name,value] of Object.entries(entries)) if (allowed(name)) csrCounts[name]=(csrCounts[name] || 0)+value;
 }
 const csrSites = {};
 if (['Call Center','E-Care'].includes(channel)) {
  const siteLocations = matchingLocations(snapshot.csrLocations,5);
  const siteRows = siteLocations.length ? siteLocations : matchingLocations(snapshot.csrLocations,3);
  for (const [[,,regionName,,unit],entries] of siteRows) {
   const siteLabel = dashboardAskSiteLabel(regionName,unit);
   for (const [segment,value] of Object.entries(entries)) {
    if (allowed(segment)) csrSites[siteLabel] = (csrSites[siteLabel] || 0)+value;
   }
  }
 }
 const sumScopedCounts = (sources,select,bySegment)=>{
  const totals = {};
  for (const entries of sources) {
   for (const [name, group] of Object.entries(entries || {})) {
    if (!allowed(name)) continue;
    for (const [label,value] of Object.entries(select(group) || {})) {
     totals[label]=(totals[label] || 0)+value;
     if (bySegment) {
      const segment = bySegment[name] ||= {};
      segment[label] = (segment[label] || 0) + value;
     }
    }
   }
  }
  return totals;
 };
 const latestCounts = (locations,segments,bySegment)=>sumScopedCounts(depth ? buckets(locations) : [segments],group=>group,bySegment);
 const quadrantSegments = {};
 const quadrants = ytd
  ? latestCounts(snapshot.latestLocationQuadrants?.ytd,snapshot.latestQuadrants?.ytd,quadrantSegments)
  : sumScopedCounts(nationalGroups,group=>group.quadrants,quadrantSegments);
 const talentPool = ytd
  ? latestCounts(snapshot.latestLocationTalentPool,snapshot.latestTalentPool)
  : sumScopedCounts(nationalGroups,group=>group.talentPool);
 const tryout = latestCounts(snapshot.tryoutLocations,snapshot.tryoutScores);
 const parameters = {};
 for (const [[channel,areaName],metrics] of matchingLocations(snapshot.tappingParameters,depth || 2)) {
  const key = JSON.stringify([channel,passArea(channel,areaName)]);
  addDashboardAskParameters(parameters,{[key]:metrics});
 }
 return {groups,areas,passLocations,activeRoster:depth===0&&!channel?snapshot.activeRoster:null,csrCounts:counts.length ? csrCounts : null,csrSites:Object.keys(csrSites).length ? csrSites : null,quadrants,quadrantSegments,talentPool,tryout,parameters};
}

function dashboardTryoutSessionRows(rawSnapshots) {
 const sessions = new Map();
 const unit = page===0 ? dashboardUnit : '';
 const localUnit = unit ? dashboardLocalUnit() : null;
 const useGlobal = ctp==='All CTPs' && area==='All Areas' && region==='All Regions' && ctpScope==='All locations' && !unit && dashboardReportAreas===null;
 const targetChannel = ctp==='Contact Center' ? 'Call Center' : ctp==='All CTPs' ? '' : ctp;
 for (const snapshot of (rawSnapshots || [])) {
  if (!snapshot) continue;
  if (useGlobal && snapshot.tryoutScores) {
   for (const [session, group] of Object.entries(snapshot.tryoutScores)) {
    const total = sessions.get(session) || {count:0,sum:0,high:0,mid:0,low:0};
    total.count += group.count || 0;
    total.sum += group.sum || 0;
    total.high += group.high || 0;
    total.mid += group.mid || 0;
    total.low += group.low || 0;
    sessions.set(session, total);
   }
  } else if (snapshot.tryoutLocations) {
   for (const [locKey, sessionsObj] of Object.entries(snapshot.tryoutLocations)) {
    let parts;
    try { parts = JSON.parse(locKey); } catch { continue; }
    if (!Array.isArray(parts)) continue;
    const [ch, areaName, regionName, unitId, unitName] = parts;
    if (localUnit) {
     if (parts.length < 5 || ch!==localUnit[0] || areaName!==localUnit[1] || regionName!==localUnit[2] || unitName!==localUnit[4]) continue;
    } else if (region!=='All Regions') {
     if (parts.length !== 3 || regionName!==region) continue;
    } else if (ctpScope!=='All locations') {
     if (parts.length !== 2) continue;
     if (ch==='GraPARI' && areaName!==ctpScope) continue;
     if (ch!=='GraPARI' && dashboardAskSiteLabel(regionName, unitName)!==ctpScope) continue;
    } else {
     if (parts.length !== 2) continue;
    }
    if (targetChannel && ch!==targetChannel) continue;
    if (!dashboardMatchesReportArea(ch, areaName)) continue;
    for (const [session, group] of Object.entries(sessionsObj || {})) {
     const total = sessions.get(session) || {count:0,sum:0,high:0,mid:0,low:0};
     total.count += group.count || 0;
     total.sum += group.sum || 0;
     total.high += group.high || 0;
     total.mid += group.mid || 0;
     total.low += group.low || 0;
     sessions.set(session, total);
    }
   }
  }
 }
 return ['TO 1','TO 2','TO 3','iFest'].flatMap(session=>{
  const result = sessions.get(session);
  return [{session,count:result?.count||0,sum:result?.sum||0,high:result?.high||0,mid:result?.mid||0,low:result?.low||0,average:result?.count?result.sum/result.count:null}];
 });
}

function dashboardTryoutDistributionTotals(snapshots,channel='') {
 const totals={count:0,sum:0,high:0,mid:0,low:0};
 const add=group=>{for(const key of Object.keys(totals))totals[key]+=group?.[key]||0};
 for(const snapshot of snapshots||[]) {
  if(!snapshot)continue;
  if(!channel){
   for(const group of Object.values(snapshot.tryoutScores||{}))add(group);
  }else{
   for(const [key,sessions] of Object.entries(snapshot.tryoutLocations||{})){
    let parts;
    try{parts=JSON.parse(key)}catch{continue}
    if(parts.length!==2||parts[0]!==channel)continue;
    for(const group of Object.values(sessions||{}))add(group);
   }
  }
 }
 return totals;
}

function dashboardTryoutAnalyticsPanel({currentSnapshots, priorSnapshots, rawSnapshots, priorRawSnapshots, askPeriod, multiMonth, priorShort}) {
 const number = new Intl.NumberFormat('id-ID');
 const fmt = (v,d=1)=>v==null||!Number.isFinite(v)?'—':new Intl.NumberFormat('id-ID',{maximumFractionDigits:d}).format(v);
 const pct = (n,d)=>d?100*n/d:0;
 const sessionRows = dashboardTryoutSessionRows(rawSnapshots);
 if (!sessionRows.some(row=>row.count)) return '';
 const priorSessionMap = new Map(dashboardTryoutSessionRows(priorRawSnapshots || []).map(r=>[r.session,r]));
 const activeSession = sessionRows.some(r=>r.session===tryoutSelectedSession&&r.count) ? tryoutSelectedSession : 'ALL';

 const aggregateSessions = rows => rows.reduce((acc,r)=>{
  acc.count += r.count; acc.sum += r.sum; acc.high += r.high; acc.mid += r.mid; acc.low += r.low;
  return acc;
 },{count:0,sum:0,high:0,mid:0,low:0});

 const selectedRows = activeSession==='ALL' ? sessionRows : sessionRows.filter(r=>r.session===activeSession);
 const totals = aggregateSessions(selectedRows);
 const totalAvg = totals.count ? totals.sum/totals.count : null;
 const priorSelectedRows = activeSession==='ALL'
  ? [...priorSessionMap.values()]
  : (priorSessionMap.has(activeSession) ? [priorSessionMap.get(activeSession)] : []);
 const priorTotals = aggregateSessions(priorSelectedRows);
 const priorAvg = priorTotals.count ? priorTotals.sum/priorTotals.count : null;
 const deltaAvg = (!multiMonth && totalAvg!=null && priorAvg!=null) ? totalAvg - priorAvg : null;

 const momBadge = (cur, prev) => {
  if (multiMonth || cur==null || prev==null) return '<span class="tryout-mom is-muted">—</span>';
  const d = cur - prev;
  if (Math.abs(d) < 0.05) return '<span class="tryout-mom is-flat">→ 0,0</span>';
  return `<span class="tryout-mom ${d>0?'is-up':'is-down'}">${d>0?'▲ +':'▼ '}${fmt(Math.abs(d))}</span>`;
 };

 // The distribution and three-CTP breakdown have their own scope. Session
 // selection and the dashboard's location controls do not change them.
 const channelList=['GraPARI','Call Center','E-Care'].map(channel=>{
  const current=dashboardTryoutDistributionTotals(rawSnapshots,channel);
  const previous=dashboardTryoutDistributionTotals(priorRawSnapshots,channel);
  return {label:channel,channel,...current,average:current.count?current.sum/current.count:null,
   prevAvg:previous.count?previous.sum/previous.count:null,
   highPct:pct(current.high,current.count),lowPct:pct(current.low,current.count)};
 }).filter(row=>row.count);
 const distributionTotals=dashboardTryoutDistributionTotals(rawSnapshots,tryoutSelectedChannel);
 const distributionHighPct=pct(distributionTotals.high,distributionTotals.count);
 const distributionMidPct=pct(distributionTotals.mid,distributionTotals.count);
 const distributionLowPct=pct(distributionTotals.low,distributionTotals.count);
 let channelBreakdown=channelList.slice();

 const sortFactor = tryoutAreaSortDir==='asc' ? 1 : -1;
 channelBreakdown.sort((a,b)=>{
  if (tryoutAreaSortKey==='label') return sortFactor * a.label.localeCompare(b.label,'id-ID');
  return sortFactor * ((a[tryoutAreaSortKey]||0) - (b[tryoutAreaSortKey]||0)) || b.count - a.count;
 });

 const sortHead = (key, label, num=true) => {
  const active = tryoutAreaSortKey===key;
  const arrow = active ? (tryoutAreaSortDir==='asc'?'▲':'▼') : '⇅';
  return `<th scope="col"${num?' class="is-num"':''}><button type="button" class="canvas-test-sort-btn" data-tryout-sort="${key}">${label} <span aria-hidden="true">${arrow}</span></button></th>`;
 };

 const highPct = pct(totals.high, totals.count);
 const midPct = pct(totals.mid, totals.count);
 const lowPct = pct(totals.low, totals.count);

 const tryoutIcon = path => `<span class="tryout-inline-icon">${dashboardChannelIcon(path)}</span>`;
 const chartW = 360, chartH = 148, padL = 28, padR = 12, padT = 20, padB = 26;
 const plotW = chartW - padL - padR, plotH = chartH - padT - padB;
 const barW = Math.min(44, plotW / Math.max(1, sessionRows.length) * 0.56);
 const tryoutSvgChart = `<svg class="tryout-bar-svg" viewBox="0 0 ${chartW} ${chartH}" role="img" aria-label="Grafik rata-rata skor Try Out per sesi">
  ${[0,50,100].map(v=>{const y=padT+plotH*(1-v/100);return `<line x1="${padL}" y1="${y}" x2="${chartW-padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/><text x="${padL-5}" y="${y+3}" text-anchor="end" fill="#64748b" font-size="9.5">${v}</text>`;}).join('')}
  ${sessionRows.map((row,idx)=>{
   const slot = plotW / sessionRows.length;
   const x = padL + idx * slot + (slot - barW) / 2;
   if(!row.count)return `<g class="tryout-svg-empty" aria-label="${el(row.session)}: belum ada nilai"><text x="${x+barW/2}" y="${padT+plotH-8}" text-anchor="middle" fill="#64748b" font-size="10.5">—</text><text x="${x+barW/2}" y="${chartH-8}" text-anchor="middle" fill="#334155" font-size="10.5" font-weight="700">${el(row.session)}</text></g>`;
   const h = Math.max(4, plotH * (Math.min(100, Math.max(0, row.average)) / 100));
   const y = padT + plotH - h;
   const isSel = activeSession === row.session;
   const fill = row.average >= 80 ? (isSel ? '#0f5c36' : '#16804b') : (isSel ? '#9b1523' : '#2f6db5');
   return `<g class="tryout-svg-bar" data-tryout-session="${el(row.session)}" tabindex="0" role="button" aria-label="${el(row.session)}: ${fmt(row.average)}">
    <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="5" fill="${fill}" opacity="${activeSession==='ALL'||isSel?1:0.55}"/>
    <text x="${x+barW/2}" y="${y-5}" text-anchor="middle" fill="#172b47" font-size="10.5" font-weight="800">${fmt(row.average)}</text>
    <text x="${x+barW/2}" y="${chartH-8}" text-anchor="middle" fill="#334155" font-size="10.5" font-weight="700">${el(row.session)}</text>
   </g>`;
  }).join('')}
 </svg>`;

 return `<details class="canvas-panel canvas-training canvas-tryout-disclosure canvas-executive-disclosure"${tryoutPanelOpen?' open':''}>
  <summary class="canvas-test-deep-toggle">
   <div class="tryout-title-row">
    ${tryoutIcon('M9 4H5v17h14V4h-4m-6-1h6v4H9zM8 14l2.5 2.5L16 11')}
    <div>
     <h3 id="canvas-training-tryout-title">Performance Try Out &amp; iFest</h3>
     <p class="canvas-test-coverage">Data ASK ${el(askPeriod)} · ${activeSession==='ALL'?'Gabungan seluruh sesi':el(activeSession)}</p>
    </div>
   </div>
   <span class="canvas-executive-control"><span class="canvas-executive-hide">Sembunyikan</span><span class="canvas-executive-show">Tampilkan</span><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg></span>
  </summary>
  <div class="canvas-test-deep-body tryout-analytics-body">
   <div class="tryout-kpi-strip">
    <div class="tryout-kpi-box"><span>${tryoutIcon('M3 4v16h18M6 15l4-4 4 2 5-6')}Rata-rata skor</span><strong>${fmt(totalAvg)} <small>/100</small></strong>${deltaAvg!=null?`<small class="tryout-kpi-sub">${momBadge(totalAvg,priorAvg)} <span>${el(priorShort)}</span></small>`:'<small class="tryout-kpi-sub">Target benchmark ≥80</small>'}</div>
    <div class="tryout-kpi-box"><span>${tryoutIcon('M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z')}Total nilai terisi</span><strong>${number.format(totals.count)}</strong><small class="tryout-kpi-sub">${selectedRows.length} sesi aktif</small></div>
    <button type="button" class="tryout-kpi-box is-high is-clickable" data-tryout-drill-band="high" data-tryout-drill-scope="session"><span>${tryoutIcon('M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z')}High (≥80) · Klik nama</span><strong>${fmt(highPct)}%</strong><small class="tryout-kpi-sub">${number.format(totals.high)} penilaian →</small></button>
    <button type="button" class="tryout-kpi-box is-low is-clickable" data-tryout-drill-band="low" data-tryout-drill-scope="session"><span>${tryoutIcon('M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z')}Need Attention (&lt;70) · Klik nama</span><strong>${fmt(lowPct)}%</strong><small class="tryout-kpi-sub">${number.format(totals.low)} penilaian →</small></button>
   </div>

   <div class="tryout-filter-bar" role="group" aria-label="Filter sesi Try Out">
    <span class="tryout-filter-label">Pilih sesi:</span>
    <button type="button" class="canvas-test-program-btn${activeSession==='ALL'?' is-active':''}" data-tryout-session="ALL">Semua Sesi</button>
    ${sessionRows.map(r=>`<button type="button" class="canvas-test-program-btn${activeSession===r.session?' is-active':''}" data-tryout-session="${el(r.session)}" ${r.count?'':'disabled title="Belum ada nilai pada periode ini"'}>${el(r.session)} (${fmt(r.average)})</button>`).join('')}
   </div>

   <div class="tryout-grid-two">
    <section class="tryout-subcard">
     <header><h4>Performance Try Out · Skor per Sesi</h4><p>TO 1, TO 2, TO 3, dan iFest · Klik batang atau baris untuk memilih sesi.</p></header>
     ${tryoutSvgChart}
     ${!multiMonth && sessionRows.some(row=>row.session==='iFest'&&row.count) && !priorSessionMap.get('iFest')?.count?`<p class="canvas-test-coverage">MoM iFest belum tersedia karena ${el(priorShort.replace(/^vs /,''))} tidak memiliki skor iFest.</p>`:''}
     <div class="canvas-training-tryout-table-wrap">
      <table class="canvas-training-tryout-table tryout-session-table">
       <thead><tr><th>Sesi</th><th class="is-num">Peserta</th><th>Rata-rata</th><th class="is-num">High ≥80</th><th class="is-num">Low &lt;70</th><th class="is-num">MoM</th></tr></thead>
       <tbody>${sessionRows.map(row=>{
        const prev = priorSessionMap.get(row.session);
        const isSelected = activeSession===row.session;
        return `<tr class="${row.count?'tryout-clickable-row':''}${isSelected?' is-selected':''}" ${row.count?`data-tryout-session="${el(row.session)}" tabindex="0" role="button" aria-pressed="${isSelected}"`:''}>
         <th scope="row">${el(row.session)}</th>
         <td class="is-num">${row.count?number.format(row.count):'—'}</td>
         <td>${row.count?`<span class="canvas-training-tryout-score"><span class="canvas-training-tryout-track"><i style="width:${Math.max(0,Math.min(100,row.average))}%"></i></span><b>${fmt(row.average)}</b></span>`:'—'}</td>
         <td class="is-num">${row.count?`<span class="tryout-band-pill is-high">${fmt(pct(row.high,row.count))}%</span>`:'—'}</td>
         <td class="is-num">${row.count?`<span class="tryout-band-pill is-low">${fmt(pct(row.low,row.count))}%</span>`:'—'}</td>
         <td class="is-num">${momBadge(row.average,prev?.average)}</td>
        </tr>`;
       }).join('')}</tbody>
      </table>
     </div>
    </section>

    <div class="tryout-right-stack">
     <section class="tryout-subcard">
      <header><h4>Distribusi Skor · Semua CTP</h4><p>${number.format(distributionTotals.count)} penilaian dari semua sesi</p></header>
      <div class="tryout-dist-stack" aria-label="Distribusi band skor Try Out">
       <span class="is-high" style="width:${distributionHighPct}%" title="High ≥80: ${fmt(distributionHighPct)}%"></span>
       <span class="is-mid" style="width:${distributionMidPct}%" title="Mid 70–<80: ${fmt(distributionMidPct)}%"></span>
       <span class="is-low" style="width:${distributionLowPct}%" title="Low <70: ${fmt(distributionLowPct)}%"></span>
      </div>
      <div class="tryout-dist-cards">
       <button type="button" class="tryout-dist-item is-high is-clickable" data-tryout-drill-band="high" data-tryout-drill-scope="distribution"><span>High (≥80)</span><strong>${fmt(distributionHighPct)}%</strong><small>${number.format(distributionTotals.high)} penilaian →</small></button>
       <button type="button" class="tryout-dist-item is-mid is-clickable" data-tryout-drill-band="mid" data-tryout-drill-scope="distribution"><span>Mid (70–&lt;80)</span><strong>${fmt(distributionMidPct)}%</strong><small>${number.format(distributionTotals.mid)} penilaian →</small></button>
       <button type="button" class="tryout-dist-item is-low is-clickable" data-tryout-drill-band="low" data-tryout-drill-scope="distribution"><span>Low (&lt;70)</span><strong>${fmt(distributionLowPct)}%</strong><small>${number.format(distributionTotals.low)} penilaian →</small></button>
      </div>
     </section>

     ${channelBreakdown.length?`<section class="tryout-subcard tryout-area-card">
      <header><div><h4>Breakdown per CTP</h4><p>GraPARI, Call Center, dan E-Care. Klik baris untuk membuka tab CTP.</p></div></header>
      <div class="canvas-training-tryout-table-wrap tryout-area-scroll">
       <table class="canvas-training-tryout-table">
        <thead><tr>${sortHead('label','CTP',false)}${sortHead('count','Nilai')}${sortHead('average','Rata-rata')}${sortHead('highPct','High ≥80')}${sortHead('lowPct','Low <70')}<th class="is-num">MoM</th></tr></thead>
        <tbody>${channelBreakdown.map(r=>`<tr class="tryout-clickable-row" data-tryout-open-channel="${el(r.channel)}" tabindex="0" role="button">
         <th scope="row">${dashboardAskChannelIcon(r.channel)} ${el(r.channel)}</th>
         <td class="is-num">${number.format(r.count)}</td>
         <td class="is-num"><strong>${fmt(r.average)}</strong></td>
         <td class="is-num"><span class="tryout-band-pill is-high">${fmt(r.highPct)}%</span></td>
         <td class="is-num"><span class="tryout-band-pill is-low">${fmt(r.lowPct)}%</span></td>
         <td class="is-num">${momBadge(r.average,r.prevAvg)}</td>
        </tr>`).join('')}</tbody>
       </table>
      </div>
     </section>`:''}
    </div>
   </div>

   ${tryoutDrillFilter?`<section class="tryout-subcard tryout-drill-panel" data-tryout-drill-mount><p class="dw-empty luna-loading"><span class="luna-spinner" aria-hidden="true"></span><span>Memuat daftar nama CSR Try Out…</span></p></section>`:''}
   <p class="canvas-training-tryout-note">TO 4 belum tersedia pada workbook ASK yang dicek. iFest ditampilkan sesuai periode pada sumber.</p>
  </div>
 </details>`;
}

const ASK_TALENT_BANDS = [
 ['excellent','Excellent Performance','≥80'],
 ['good','Good Performance','70 hingga <80'],
 ['core','Core Performance','60 hingga <70'],
 ['growth','Growth Potential','<60'],
 ['unclassified','Belum diklasifikasikan',''],
];

function dashboardAskDistribution(current, previous, {period, priorPeriod, ytd, missing}) {
 const number = new Intl.NumberFormat('id-ID');
 const percent = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const total = Object.values(current || {}).reduce((sum,count)=>sum+count,0);
 const priorTotal = Object.values(previous || {}).reduce((sum,count)=>sum+count,0);
 if (!total) return {subtitle:'Talent Pool · Workbook ASK lokal',body:`<p>${el(missing)}</p>`};

 const subtitle = `Talent Pool · ${number.format(total)} CSR dinilai · ${period}`;
 const rows = ASK_TALENT_BANDS.filter(([key])=>key!=='unclassified' || current[key] || previous?.[key]);
 const body = `<ul class="ask-distribution-list">${rows.map(([key,label,range])=>{
  const count = current[key] || 0;
  const share = 100*count/total;
  const delta = priorTotal ? 100*(count/total-(previous[key] || 0)/priorTotal) : 0;
  const flat = Math.abs(delta)<0.05;
  const direction = flat?'Tetap':delta>0?'Naik':'Turun';
  const symbol = flat?'→':delta>0?'↑':'↓';
  const change = percent.format(flat?0:Math.abs(delta));
  return `<li class="ask-band-${key}">
   <div class="ask-distribution-meta"><div><b>${label}</b>${range?` <small>${el(range)}</small>`:''}</div>
    <div class="ask-distribution-value"><strong>${percent.format(share)}%</strong> <span>(${number.format(count)})</span>
     ${priorTotal?`<small aria-label="${direction} ${change} poin persentase">${symbol} ${change} pp</small>`:''}
    </div></div>
   <span class="canvas-bar-track" aria-hidden="true"><i style="width:${share}%"></i></span>
  </li>`;
 }).join('')}</ul>
 ${!ytd?`<p class="ask-distribution-foot">${priorTotal?`${period} vs ${priorPeriod} · pp = poin persentase`:`Data ${priorPeriod} belum tersedia`}</p>`:''}`;
 return {subtitle,body};
}

function dashboardMoMChange(value,previous,{lowerIsBetter=false}={}) {
 if (!Number.isFinite(value) || !Number.isFinite(previous)) return null;
 const delta = value-previous;
 if (Math.abs(delta)<0.05) return {symbol:'→',tone:'',direction:'Tetap',amount:0};
 return delta>0
  ? {symbol:'▲',tone:lowerIsBetter?'is-down':'is-up',direction:'Naik',amount:delta}
  : {symbol:'▼',tone:lowerIsBetter?'is-up':'is-down',direction:'Turun',amount:-delta};
}

function dashboardAskPerformanceTable(rows,{period,priorPeriod,comparisonPeriod,ytd,range,detailScope,selectedUnitName=''}) {
 const format = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const multiMonth = ytd || range;
 const shortMonth = label=>{
  const month = String(label).split(' ')[0].slice(0,3);
  return month==='Sep'?'Sept':month;
 };
 const shortPeriod = (()=>{
  const raw = String(period||'').trim();
  if (raw.includes('–')) {
   const [a,b] = raw.split('–').map(s=>s.trim());
   return `${shortMonth(a)}–${shortMonth(b)}`;
  }
  return /^Q\d\b/i.test(raw) ? raw.split(' ')[0] : shortMonth(raw);
 })();
 const dimSub = shortPeriod ? `<br><small style="font-weight:500;opacity:.78">(${el(shortPeriod)})</small>` : '';
 const scoreCell = (value,overall=false,movement=null)=>{
  if (!Number.isFinite(value)) return '<td>—</td>';
  const band = value>=90 ? 'high' : value>=80 ? 'mid' : 'low';
  const score = format.format(value);
  const color = movement ? `dashboard-mom-value ${movement.tone}` : `ask-score-${band}`;
  return `<td class="${color}">${overall?`<strong>${score}</strong>`:score}</td>`;
 };
 const changeCell = movement=>{
  if (!movement) return '<td>—</td>';
  const points = format.format(movement.amount);
  return `<td><span class="canvas-ask-bar-delta dashboard-mom-value ${movement.tone}" aria-label="${movement.direction} ${points} poin">${movement.symbol} ${points}</span></td>`;
 };
 return `<article class="canvas-panel canvas-ask-performance" aria-labelledby="canvas-ask-performance-title">
  <div class="canvas-ask-section-heading">
  <h3 id="canvas-ask-performance-title" tabindex="-1">${selectedUnitName?`Performa A–S–K · ${el(selectedUnitName)}`:'Performa A–S–K per Area &amp; Channel'}</h3>
  <p>${el(multiMonth?period:comparisonPeriod)} · Skor dari 100${multiMonth?' · Total CSR = total data penilaian seluruh bulan terpilih (bukan jumlah CSR unik)':' · Selisih ASK dalam poin'}</p>
  </div>
  ${rows.some(row=>row.total)?`<ul class="canvas-ask-performance-legend" aria-label="Ambang warna skor ASK dan A–S–K">
   <li class="ask-score-high">≥ 90</li><li class="ask-score-mid">80 hingga &lt; 90</li><li class="ask-score-low">&lt; 80</li>
  </ul>`:''}
  <div class="canvas-ask-performance-scroll" role="region" aria-label="${selectedUnitName?`Tabel skor ASK ${el(selectedUnitName)}`:'Tabel skor ASK per area dan channel'}" tabindex="0">
   <table class="${multiMonth?'':'is-monthly'}">
    ${multiMonth?'':`<colgroup><col style="width:23%"><col style="width:12%"><col style="width:9%"><col style="width:9%"><col style="width:9%"><col style="width:12%"><col style="width:12%"><col style="width:14%"></colgroup>`}
    <thead><tr>
     <th scope="col">${selectedUnitName?'Unit':'Area / Channel'}</th>
     ${multiMonth?'':`<th scope="col">Avg ASK<br><small style="font-weight:500;opacity:.78">(${el(shortMonth(priorPeriod))})</small></th>`}
     <th scope="col">Avg Attitude${dimSub}</th><th scope="col">Avg Skill${dimSub}</th><th scope="col">Avg Knowledge${dimSub}</th>
     <th scope="col">${ytd?'Avg ASK YTD':range?'Avg ASK Periode':'Avg ASK'}${dimSub}</th>
     ${multiMonth?'':`<th scope="col">${comparisonPeriod.includes('(QoQ)')?'QoQ':'MoM'}</th>`}
     <th scope="col">${multiMonth?'Total CSR':'CSR dinilai'}</th>
    </tr></thead>
    <tbody>${rows.map(row=>{
     const movement = multiMonth ? null : dashboardMoMChange(row.score,row.previous);
     return `<tr${row.subtotal?` class="is-total${row.label==='Nasional'?' is-national-total':''}"`:''}>
     <th scope="row">${el(selectedUnitName&&row.channel==='GraPARI'?selectedUnitName:row.label)}</th>
     ${multiMonth?'':scoreCell(row.previous)}
     ${row.metrics.dimensionSums.map(sum=>scoreCell(dashboardAskAverage(row.metrics,sum))).join('')}
     ${scoreCell(row.score,true,movement)}
     ${multiMonth?'':changeCell(movement)}<td>${row.total?format.format(row.total):'—'}</td>
    </tr>`;
    }).join('') || `<tr><td colspan="${multiMonth?6:8}">Belum ada data ASK untuk cakupan ini.</td></tr>`}</tbody>
   </table>
  </div>
  <section id="canvas-ask-quadrant-csr" class="canvas-ask-inline-list" aria-labelledby="canvas-ask-quadrant-csr-title" data-ask-scope="${el(detailScope)}" hidden>
   <header><div><h4 id="canvas-ask-quadrant-csr-title" tabindex="-1">Daftar CSR</h4><p data-ask-list-scope></p></div>
    <button type="button" class="btn" data-ask-clear-quadrant>Hapus pilihan</button></header>
   ${dashboardAskListControls()}
  </section>
 </article>`;
}

function dashboardAskListControls(roster=false) {
 return `<p class="canvas-ask-drill-breakdown" hidden></p>
  <form class="canvas-ask-drill-search"><label class="field">Nama CSR / NIK<input type="search" name="q" maxlength="100" autocomplete="off" placeholder="Cari nama atau NIK…"></label>
   <label class="field">CTP<select name="channel"><option value="">${ctp==='All CTPs'?'Semua CTP':el(dashboardChannelLabel())}</option>${(ctp==='All CTPs'?['GraPARI','Call Center','E-Care']:[]).map(channel=>`<option value="${el(channel)}">${el(channel)}</option>`).join('')}</select></label>
   <label class="field">Area / Site<select name="listArea"><option value="">Semua area / site</option></select></label><label class="field">Unit<select name="listUnit"><option value="">Semua unit</option></select></label>${roster?'<label class="field">JOB<select name="listJob"><option value="">Semua JOB</option></select></label>':''}
   <label class="field">Urutkan<select name="sort"><option value="name-asc">Nama A–Z</option><option value="name-desc">Nama Z–A</option><option value="score-desc">Terbesar ke terkecil</option><option value="score-asc">Terkecil ke terbesar</option></select></label>
   <button type="submit" class="btn">Cari</button></form>
  <div class="canvas-ask-drill-rows" aria-live="polite"></div>
  <nav class="canvas-ask-drill-pager" aria-label="Halaman daftar CSR">
   <button class="btn" type="button" data-ask-page="previous" disabled>Sebelumnya</button><span role="status"></span>
   <button class="btn" type="button" data-ask-page="next" disabled>Berikutnya</button></nav>`;
}

// Referensi Improvement Needed — peta ke KLP, Agustus 2026.
const DASHBOARD_ASK_AUGUST_IMPROVEMENT = {
 'Area 1':['Etika Pelayanan 22% · Edukasi Layanan 12% · Penampilan 10%', 'Coaching etika dan grooming di Duri, Sungai Penuh, dan Betung.'],
 'Area 2':['Etika Pelayanan 20% · Edukasi Layanan 14% · Penampilan 11%', 'Coaching clinic di 5 GraPARI Jakarta Banten dan tambah sampel SQ.'],
 'Area 3':['Edukasi Layanan 43% · Etika Pelayanan 32% · Solusi & Konfirmasi 17%', 'Learning edukasi dan solusi, dengan prioritas Bali Nusra.'],
 'Area 4':['Edukasi Layanan 57% · Etika Pelayanan 23% · Gali Informasi 19%', 'Learning edukasi dan cross selling di Papua Maluku.'],
 'Call Center':['Etika Pelayanan 77% · Holding Time 77% · Edukasi Layanan 68%', 'Call-listening etika per TL dan training holding serta KIP.'],
 'E-Care':['Dokumentasi KIP 21% · Kejelasan Informasi 14% · Etika Pelayanan 14%', 'Training dokumentasi KIP dan template jawaban chat.'],
};
const DASHBOARD_ASK_INTERVENTIONS = [
 ['Coaching','Attitude','coaching','Etika Pelayanan','Coaching lewat review interaksi pelanggan.'],
 ['Training','Skill','training','Holding Time','Latihan prosedur hold dan konfirmasi ke pelanggan.'],
 ['Learning','Knowledge','learning','Edukasi Layanan','Latihan menjelaskan layanan kepada pelanggan.'],
];

function dashboardAskPriorityPanel(groups, totals, parameters, {period,scope,multiMonth,useAugustReference}) {
 const format = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const low = (metrics,index)=>Math.max(0,metrics.total-metrics.high[index]);
 const countLabel = multiMonth?'penilaian':'CSR';
 const needs = DASHBOARD_ASK_INTERVENTIONS.map(([label,dimension,tone],index)=>({
  label,dimension,tone,count:low(totals,index),
 }));
 const highest = needs.toSorted((a,b)=>b.count-a.count)[0];
 const distinctHighest = highest.count && needs.filter(row=>row.count===highest.count).length===1;
 const groupNeeds = groups.map(group=>low(group.metrics,needs.indexOf(highest)));
 const largestGroupIndex = groupNeeds.indexOf(Math.max(...groupNeeds));
 const largestGroup = groups[largestGroupIndex];
 let showsReference = false, showsGap = false;
 const rows = groups.map(({name,label,channel,metrics})=>{
  const location = JSON.stringify([channel,channel==='GraPARI'?name:'']);
  const stats = parameters?.[location];
  const reference = useAugustReference && DASHBOARD_ASK_AUGUST_IMPROVEMENT[name];
  const measured = DASHBOARD_ASK_INTERVENTIONS.flatMap(([,,,parameter,action])=>{
   const metric = stats?.[parameter.toLowerCase()];
   return metric?.count ? [{parameter,action,gap:100*metric.gapSum/metric.count}] : [];
  }).sort((a,b)=>b.gap-a.gap);
  let finding = 'Data tapping per parameter belum tersedia.';
  let action = '';
  let measure = '';
  if (reference) {
   showsReference = true;
   [finding,action] = reference;
   measure = channel==='GraPARI'?'Gap terhadap bobot':channel==='Call Center'?'% CSR dengan NC':'% interaksi NOK';
  } else if (measured.length) {
   showsGap = true;
   finding = measured.map(({parameter,gap})=>parameter+' '+format.format(gap)+'%').join(' · ');
   action = measured[0].gap>0 ? measured[0].action : '';
   measure = 'Gap terhadap bobot · parameter yang dipantau';
  }
  return `<tr><th scope="row">${el(name)}</th>${needs.map(({tone},index)=>`<td class="is-${tone}">${format.format(low(metrics,index))}</td>`).join('')}
   <td><details class="canvas-ask-priority-row"><summary aria-label="Lihat parameter dan fokus perbaikan ${el(label)}">Lihat fokus</summary>
    ${measure?`<small>${el(measure)}</small>`:''}<p>${el(finding)}</p>${action?`<p><strong>${reference?'Fokus report':'Usulan tindak lanjut'}</strong><br>${el(action)}</p>`:''}</details></td></tr>`;
 });
 return `<article class="canvas-panel canvas-ask-priority" aria-labelledby="canvas-ask-priority-title" hidden>
  <div class="canvas-ask-section-heading"><h3 id="canvas-ask-priority-title">Prioritas Perbaikan ASK</h3>
   <p>${el(period)}${scope==='Nasional'?'':` · ${el(scope)}`} · Skor komponen &lt;80</p></div>
  ${totals.total?`
   <div class="canvas-ask-interventions">${needs.map(({label,dimension,tone,count})=>{
    const content = `<span>${label}</span><strong>${format.format(count)}</strong><small>${countLabel} · ${dimension} &lt;80</small>`;
    return count?`<button type="button" class="canvas-ask-intervention is-${tone}" ${dashboardAskNamesAttributes(dimension,'low',label+' · '+dimension+' <80')}>${content}</button>`
     :`<div class="canvas-ask-intervention is-${tone}">${content}</div>`;
   }).join('')}</div>
   ${distinctHighest?`<p class="canvas-ask-priority-insight"><strong>${highest.label}</strong> paling banyak dibutuhkan (${format.format(highest.count)} ${countLabel}).${groups.length>1&&largestGroup?` ${el(largestGroup.label)} mencatat ${format.format(groupNeeds[largestGroupIndex])} atau ${format.format(100*groupNeeds[largestGroupIndex]/highest.count)}% dari kebutuhan ${highest.label}.`:''}</p>`:''}
   <details class="canvas-ask-priority-details"><summary>Rincian per area dan channel</summary>
    <div class="canvas-ask-priority-table" role="region" aria-label="Kebutuhan intervensi dan fokus perbaikan" tabindex="0"><table>
     <thead><tr><th scope="col">Area / Channel</th>${needs.map(({label})=>`<th scope="col">${label}</th>`).join('')}<th scope="col">Parameter &amp; fokus</th></tr></thead>
     <tbody>${rows.join('')}</tbody></table></div>
    ${showsReference?'<p>Jumlah intervensi dihitung dari workbook ASK yang aktif. Parameter terlemah dan fokus bersumber dari slide Improvement Needed — peta ke KLP, Agustus 2026.</p>':''}
    ${showsGap?'<p>Gap terhadap bobot memakai rata-rata selisih relatif per tapping yang valid.</p>':''}
   </details>
   <p>Satu CSR bisa masuk beberapa intervensi.${multiMonth?' Penilaian dari beberapa bulan dijumlahkan.':''}</p>`
   :'<p>Belum ada skor ASK untuk menghitung kebutuhan intervensi pada cakupan ini.</p>'}
 </article>`;
}

function dashboardAskOverviewDelta(value,prior,unit='pts',showPoints=false) {
 const change = dashboardMoMChange(value,prior);
 if (!change) return '';
 const points = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(change.amount);
 return `<small class="canvas-ask-overview-delta dashboard-mom-value ${change.tone}" aria-label="${change.direction} ${points} ${unit==='pp'?'poin persentase':unit}">${change.symbol} ${points}${unit==='pp'||showPoints?` ${unit}`:''}</small>`;
}

function dashboardAskNationalDelta(value,prior,plain=false) {
 const change = dashboardMoMChange(value,prior);
 if (!change) return '';
 const points = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(change.amount);
 const icon = plain?'':change.tone==='is-down'?'⚠':change.tone==='is-up'?'👍':'';
 return `<strong class="canvas-ask-national-delta dashboard-mom-value ${change.tone}" aria-label="${change.direction} ${points} poin persentase">${icon?`<span class="canvas-ask-national-delta-icon" aria-hidden="true">${icon}</span>`:''}<span>${change.symbol} ${points} pp</span></strong>`;
}

function dashboardAskQuadrantChart(rows,series,number) {
 const peak = Math.max(...rows.map(row=>row.value));
 const roughStep = peak/4;
 const magnitude = Math.max(1,10**Math.floor(Math.log10(roughStep)));
 const step = [1,2,5,10].find(unit=>unit*magnitude>=roughStep)*magnitude;
 const intervals = Math.ceil(peak/step);
 const scale = step*intervals;
 return `<figure class="canvas-quadrant-chart" aria-label="Jumlah CSR per kuadran dan channel">
  <figcaption><strong>Jumlah CSR</strong><ul class="canvas-quadrant-legend" aria-label="Channel CTP">
   ${series.map(({label,color})=>`<li><i class="canvas-quadrant-swatch" data-series="${color}" aria-hidden="true"></i>${el(label)}</li>`).join('')}
  </ul></figcaption>
  <div class="canvas-quadrant-plot">
   <div class="canvas-quadrant-gridlines" aria-hidden="true">${Array.from({length:intervals+1},(_,index)=>
    `<span style="bottom:${100*index/intervals}%"><small>${number.format(index*step)}</small></span>`).join('')}</div>
   <ol class="canvas-quadrant-columns" style="--quadrant-columns:${rows.length}">
    ${rows.map(({code,value,label,parts,breakdown,action,statuses})=>{
     const count = number.format(value);
     const segments = parts.filter(part=>part.value>0).map(part=>`<span class="canvas-quadrant-segment"
      data-series="${part.color}" style="--segment-size:${100*part.value/value}%">${part.value/scale>=.09?number.format(part.value):''}</span>`).join('');
     const description = statuses.map(({dimension,status})=>`${dimension} ${status}`).join(', ');
     const bar = `<span class="canvas-quadrant-column-label">
      <span class="canvas-quadrant-column-code">${el(code==='BELUM TERSEDIA'?'Belum tercatat':code)}</span>
      <span class="canvas-quadrant-column-statuses" aria-hidden="true">
       ${statuses.map(({dimension,tone,symbol})=>`<span>${el(dimension[0])}<b class="is-${tone}">${symbol}</b></span>`).join('')}
      </span></span>
      <span class="canvas-quadrant-column-track" aria-hidden="true">
       <span class="canvas-quadrant-column-stack" style="--stack-size:${100*value/scale}%">
        <strong class="canvas-quadrant-column-count">${count}</strong>${segments}
       </span>
      </span><strong class="canvas-quadrant-column-count-mobile">${count}</strong>`;
     const segmentValues = series.length>1 ? `<dl class="canvas-quadrant-segment-values" aria-label="Jumlah per channel ${el(code)}">
      ${parts.map(({label,color,value})=>`<div data-series="${color}" title="${el(label)}"${value?'':' data-zero'}>
       <dt class="ask-quadrant-sr">${el(label)}</dt><dd><i class="canvas-quadrant-swatch" aria-hidden="true"></i>${number.format(value)}</dd>
      </div>`).join('')}
     </dl>` : '';
     return `<li>${value?`<button type="button" class="canvas-quadrant-column" ${action}
      aria-label="Lihat daftar CSR ${el(code)}, ${count} CSR" aria-description="${el(description)}" title="${el(breakdown)}">${bar}
      <span class="canvas-quadrant-summary" hidden>${el(label)}</span></button>`
      :`<div class="canvas-quadrant-column" role="img" aria-label="${el(code)}, 0 CSR" aria-description="${el(description)}">${bar}</div>`}${segmentValues}</li>`;
    }).join('')}
   </ol>
  </div>
  <div class="canvas-quadrant-status-key">
   <span>A Attitude · S Skill · K Knowledge</span>
   <span><b class="is-passing" aria-hidden="true">✓</b> High</span>
   <span><b class="is-failing" aria-hidden="true">×</b> Low</span>
  </div>
 </figure>`;
}

function dashboardAskQuadrants(current,previous,{scope,comparisonPeriod,priorPeriod,priorShort,ytd,multiMonth,dimensions,bySegment}) {
 const total = Object.values(current || {}).reduce((sum,count)=>sum+count,0);
 const priorTotal = multiMonth ? 0 : Object.values(previous || {}).reduce((sum,count)=>sum+count,0);
 const number = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const listFormat = new Intl.ListFormat('id-ID',{type:'conjunction'});
 const counts = {...(priorTotal ? previous : {}),...current};
 const series = DASHBOARD_QUADRANT_SERIES.filter(({segment})=>Object.values(bySegment?.[segment] || {}).some(Boolean));
 const order = ASK_QUADRANTS.map(([code,,...levels])=>({code,levels,passed:levels.filter(level=>level==='High').length}))
  .sort((a,b)=>b.passed-a.passed);
 const unassigned = Object.keys(counts).filter(code=>!order.some(item=>item.code===code)).map(code=>({code}));
 const rows = [...order,...unassigned].map(({code,levels})=>{
  const low = dimensions.filter((_,index)=>levels?.[index]==='Low');
  const label = !levels ? 'Kuadran belum tercatat' : low.length ? listFormat.format(low)+' masuk kategori Low' : 'Semua dimensi High';
  const parts = series.map(({segment,label,color})=>({label,color,value:bySegment[segment][code] || 0}));
  const breakdown = parts.map(part=>part.label+' '+number.format(part.value)).join(' · ');
  const action = `data-ask-quadrant-code="${el(code)}" aria-controls="canvas-ask-quadrant-csr" aria-pressed="false" data-ask-quadrant-breakdown="${el(breakdown)}"`;
  const statuses = dimensions.map((dimension,index)=>{
   const level = levels?.[index];
   const [tone,symbol,status] = level==='High' ? ['passing','✓','High']
    : level==='Low' ? ['failing','×','Low'] : ['unavailable','—','Belum tercatat'];
   return {dimension,tone,symbol,status};
  });
  return {code,levels,label,parts,breakdown,action,statuses,value:current?.[code] || 0,isPass:levels && !low.length};
 });
 const mobileLabel = label=>`<span class="canvas-quadrant-mobile-label" aria-hidden="true">${el(label)}</span>`;
 const tableRows = rows.filter(({code})=>Object.hasOwn(counts,code)).sort((a,b)=>b.value-a.value).map(({code,label,statuses,value,isPass,action})=>{
  const share = total ? 100*value/total : 0;
  const priorShare = priorTotal ? 100*(previous[code] || 0)/priorTotal : null;
  const cells = statuses.map(({dimension,tone,symbol,status})=>`<td role="cell">${mobileLabel(dimension)}
    <span class="canvas-quadrant-badge is-${tone}" role="img" aria-label="${el(dimension)} ${el(status)}">
     <span aria-hidden="true">${symbol}</span> ${status}</span>
   </td>`).join('');
  const heading = `<b>${el(code)}</b><small class="canvas-quadrant-summary">${el(label)}</small>`;
  return `<tr role="row"${isPass?' class="is-pass"':''}>
   <th scope="row" role="rowheader">${value?`<button type="button" class="canvas-quadrant-select" ${action}>${heading}</button>`
    :`<span class="canvas-quadrant-select is-inactive">${heading}</span>`}</th>
   ${cells}
   <td role="cell">${mobileLabel('Jumlah CSR')}<strong>${number.format(value)}</strong></td>
   <td role="cell" class="canvas-quadrant-share">${mobileLabel('Porsi CSR')}<strong>${number.format(share)}%</strong>
    <span class="canvas-bar-track" aria-hidden="true"><i style="width:${share}%"></i></span></td>
   ${priorTotal?`<td role="cell" class="canvas-quadrant-mom">${mobileLabel(priorShort)}
    <span title="${number.format(priorShare)}% pada ${el(priorPeriod)}">${dashboardAskOverviewDelta(share,priorShare,'pp')}</span></td>`:''}
  </tr>`;
 });
 return `<article class="canvas-panel canvas-quadrant"${multiMonth?` data-ask-quadrant-summary="avg" data-ask-quadrant-scope="${el(scope)}"`:''}><div class="canvas-ask-section-heading"><h3>Distribusi kuadran ASK</h3>
  <p>${el(scope)}${total?` · ${number.format(total)} CSR${multiMonth?' masuk KPI bulan akhir · rata-rata A, S, K periode':ytd?' pada penilaian terakhir':''}`:''}</p>
  </div>
  ${total?`
   ${series.length?dashboardAskQuadrantChart(rows.filter(({levels,value})=>levels || value),series,number):''}
   <p>Pilih ${series.length?'batang':'kode kuadran'} untuk melihat daftar CSR di panel Performa ASK.</p>
   <details class="canvas-quadrant-details"${series.length?'':' open'}>
    <summary>Rincian kuadran</summary>
    <div class="canvas-quadrant-details-body">
     ${multiMonth?'':`<p>${priorTotal?`${el(comparisonPeriod)} · pp = poin persentase`:`Data ${el(priorPeriod)} belum tersedia`}</p>`}
     <div class="canvas-quadrant-table-wrap"><table class="canvas-quadrant-table" role="table" aria-label="Distribusi kuadran ASK">
      <thead role="rowgroup"><tr role="row">
       ${['Kuadran',...dimensions,'Jumlah CSR','Porsi CSR',...(priorTotal?[priorShort]:[])].map(label=>
        `<th scope="col" role="columnheader">${el(label)}</th>`).join('')}
      </tr></thead>
      <tbody role="rowgroup">${tableRows.join('')}</tbody>
     </table></div>
    </div>
   </details>`
   :'<p>Belum ada data kuadran untuk cakupan ini.</p>'}
 </article>`;
}

function dashboardAskOverviewDistribution(current,previous,{multiMonth,comparisonPeriod,priorShort,distributionPeriod,panelClass='canvas-panel canvas-distribution',compact=false}) {
 const number = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const total = Object.values(current || {}).reduce((sum,count)=>sum+count,0);
 const priorTotal = Object.values(previous || {}).reduce((sum,count)=>sum+count,0);
 const bands = ASK_TALENT_BANDS.filter(([key])=>key!=='unclassified' || current?.[key] || (!multiMonth && previous?.[key]));
 const bandColors = {excellent:'#047857',good:'#28588e',core:'#985500',growth:'#be123c',unclassified:'#64748b'};
 const donutLabel = compact&&total ? bands.map(([key,label])=>
  `${label}: ${number.format(current?.[key] || 0)} CSR, ${number.format(100*(current?.[key] || 0)/total)}%`).join('; ') : '';
 const donutRadius=70,donutCircumference=2*Math.PI*donutRadius;
 let donutOffset=0;
 const donutSlices=compact&&total ? bands.filter(([key])=>current?.[key]>0).map(([key])=>{
  const count=current[key],share=count/total,start=donutOffset;
  donutOffset+=share;
  const angle=share===1?-Math.PI/4:-Math.PI/2+(start+share/2)*2*Math.PI;
  return {key,count,share,start,angle,side:Math.cos(angle)>=0?'right':'left',y:120+Math.sin(angle)*102};
 }) : [];
 for (const side of ['left','right']) {
  const sideSlices=donutSlices.filter(slice=>slice.side===side).sort((a,b)=>a.y-b.y);
  let lastY=0;
  sideSlices.forEach(slice=>{slice.y=Math.max(28,Math.min(212,slice.y),lastY+28);lastY=slice.y});
  const overflow=lastY-212;
  if (overflow>0) sideSlices.forEach(slice=>slice.y-=overflow);
 }
 const donutSvg=compact&&total ? `<svg class="canvas-ask-unit-donut-svg" viewBox="0 0 420 240" role="img" aria-label="${el(donutLabel)}">
  <circle cx="210" cy="120" r="${donutRadius}" fill="none" stroke="#e8edf2" stroke-width="38"/>
  ${donutSlices.map(slice=>`<circle cx="210" cy="120" r="${donutRadius}" fill="none" stroke="${bandColors[slice.key]}" stroke-width="38" stroke-dasharray="${(slice.share*donutCircumference).toFixed(3)} ${(donutCircumference-slice.share*donutCircumference).toFixed(3)}" stroke-dashoffset="${(-slice.start*donutCircumference).toFixed(3)}" transform="rotate(-90 210 120)"/>`).join('')}
  <circle cx="210" cy="120" r="51" fill="#fff"/><text class="canvas-ask-unit-donut-total" x="210" y="119" text-anchor="middle">${number.format(total)}</text><text class="canvas-ask-unit-donut-center-label" x="210" y="138" text-anchor="middle">CSR dinilai</text>
  ${donutSlices.map(slice=>{
   const x1=210+Math.cos(slice.angle)*90,y1=120+Math.sin(slice.angle)*90;
   const x2=210+Math.cos(slice.angle)*105,x3=slice.side==='right'?325:95;
   const labelX=slice.side==='right'?331:89,anchor=slice.side==='right'?'start':'end';
   return `<polyline class="canvas-ask-unit-leader" points="${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${slice.y.toFixed(1)} ${x3},${slice.y.toFixed(1)}"/><circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="3.5" fill="#fff" stroke="${bandColors[slice.key]}" stroke-width="2"/><text class="canvas-ask-unit-slice-label" x="${labelX}" y="${(slice.y-5).toFixed(1)}" text-anchor="${anchor}">${number.format(100*slice.share)}% (${number.format(slice.count)})</text>`;
  }).join('')}
 </svg>` : '';
 return `<article class="${panelClass}"><h4>Distribusi skor ASK</h4><div class="canvas-ask-panel-body">
  ${total ? `<p>${number.format(total)} CSR dinilai${multiMonth?` · ${el(distributionPeriod)}`:''}</p>
   ${compact?`<div class="canvas-ask-unit-distribution-layout">${donutSvg}`:''}
   <ul class="canvas-ask-score-bands">${bands.map(([key,label,range])=>{
    const count = current?.[key] || 0;
    const share = 100*count/total;
    const priorShare = priorTotal ? 100*(previous?.[key] || 0)/priorTotal : null;
    return `<li class="tone-${key}${compact&&!count?' is-zero':''}"${compact?` style="--ask-swatch:${bandColors[key]}"`:''}><button type="button" class="canvas-ask-band-button" data-ask-talent-band="${key}"
     data-ask-talent-label="${el(label)}" aria-label="Lihat daftar ${el(label)}: ${number.format(count)} CSR (${number.format(share)}%)" aria-haspopup="dialog">
     ${compact?'<span class="canvas-ask-unit-swatch" aria-hidden="true"></span>':''}
     <div class="canvas-ask-band-values"><strong>${number.format(count)}</strong><b>${number.format(share)}%</b></div>
     <p>${el(label)}${range?` · ${el(range)}`:''}</p><span class="canvas-bar-track" aria-hidden="true"><i style="width:${share}%"></i></span>
     ${!multiMonth && priorShare!==null?`<div class="canvas-ask-period-delta">${dashboardAskOverviewDelta(share,priorShare,'pp')}<small>${el(priorShort)}</small></div>`:''}
    </button></li>`;
   }).join('')}</ul>${compact?'</div>':''}
   ${!multiMonth?`<p>${priorTotal?`${el(comparisonPeriod)} · pp = poin persentase`:'Pembanding belum tersedia'}</p>`:''}`
   : '<p>Data distribusi skor belum tersedia untuk cakupan ini.</p>'}
 </div></article>`;
}

function dashboardAskNamesAttributes(dimension,level,label,filters={}) {
 return `data-ask-names="${el(JSON.stringify({dimension:dimension.toLowerCase(),level,...filters}))}" data-ask-names-label="${el(label)}" aria-haspopup="dialog"`;
}

function dashboardAskSegmentPass(groups,{dimensions,period,multiMonth,locations,national,singleUnit,previousGroups,priorPeriod,priorShort,comparisonPeriod}) {
 const standardSegments = [
  ['Walk In TOMO','GraPARI · TOMO','GraPARI'],
  ['Walk In Mitra','GraPARI · MOMO','GraPARI'],
  ['Call In','Call Center','Call Center'],
  ['E-Care','E-Care','E-Care'],
 ];
 const segments = standardSegments.filter(([segment])=>groups[segment]?.total);
 if (!segments.length) return '';
 const number = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const unit = multiMonth ? 'penilaian CSR' : 'CSR dinilai';
 const chartSegments = national ? standardSegments : segments;
 const charts = chartSegments.map(([segment,label,channel],segmentIndex)=>{
  const icon = dashboardAskChannelIcon(channel);
  const heading = `<div class="canvas-pass-segment-title">${icon}<h4>${el(label)}</h4></div>`;
  if (!groups[segment]?.total) return {
   metrics:dimensions.map(()=>({
    visual:`<div class="canvas-pass-compare-row"><div class="canvas-pass-compare-pair" aria-hidden="true"></div><strong>${el(label)}</strong></div>`,
    row:`<tr data-ask-pass-segment="${el(segment)}"><th scope="row">${el(label)}</th><td colspan="3">Belum ada penilaian</td></tr>`,
   })),
   card:'',details:'',
  };
  const {total,high} = groups[segment];
  const prior = previousGroups?.[segment];
  const places = [...locations].flatMap(([key,metrics])=>{
   const [,area,place] = JSON.parse(key);
   const scoped = metrics.segments?.[segment];
   return scoped?.total ? [{area,place,metrics:scoped,regions:[...(metrics.regions || [])]}] : [];
  });
  const detailedAreas = new Set(places.filter(row=>row.place).map(row=>row.area));
  const detailRows = places.filter(row=>row.place || !detailedAreas.has(row.area));
  const areaTotals = new Set(places.filter(row=>!row.place).map(row=>row.area));
  const passedRows = channel==='GraPARI' && new Set(places.map(row=>row.area)).size>1
   ? places.filter(row=>!row.place || !areaTotals.has(row.area)) : detailRows;
  const metrics = dimensions.map((dimension,index)=>{
    const passed = high[index], low = total-passed, lowRate = 100*low/total;
    const passRate = 100*passed/total;
    const priorRate = prior?.total ? 100*prior.high[index]/prior.total : null;
    const id = `ask-donut-locations-${segmentIndex}-${index}`;
    const resultButton = (isPassed,count,rate)=>{
     const status = isPassed?'High':'Low';
     const target = isPassed?`${id}-passed`:id;
     const amount = number.format(count);
     return `<button type="button"${isPassed?' class="canvas-pass-metric-passed"':''} data-ask-donut-location="${target}" aria-controls="${target}" aria-expanded="false"
      aria-label="${el(label)} · ${status} ${el(dimension)}, ${amount}. Lihat rincian lokasi.">${national?`<strong>${amount}</strong>`:`<strong>${number.format(rate)}%</strong><small>${status} · ${amount}</small>`}</button>`;
    };
    const passedButton = resultButton(true,passed,passRate);
    const lowButton = resultButton(false,low,lowRate);
    const mom = multiMonth?'':`<div class="canvas-pass-metric-mom">
      ${priorRate===null?'Data bulan lalu belum tersedia':`<span title="${el(priorPeriod)} · ${number.format(prior.total)} CSR dinilai">${el(priorShort)} <b>${number.format(priorRate)}%</b></span>${dashboardAskOverviewDelta(passRate,priorRate,'pp')}`}
     </div>`;
    if (national) return {
     visual:`<div class="canvas-pass-compare-row" data-ask-pass-segment="${el(segment)}">
     <div class="canvas-pass-compare-pair" aria-hidden="true">
      <span class="canvas-pass-compare-column is-passed" style="height:${passRate}%"><b>${number.format(passRate)}%</b></span>
      <span class="canvas-pass-compare-column is-below" style="height:${lowRate}%"><b>${number.format(lowRate)}%</b></span>
     </div>
     <div class="canvas-pass-compare-label">${icon}<div><strong>${el(label)}</strong><small>${number.format(total)} ${unit}</small></div></div>
    </div>`,
     row:`<tr data-ask-pass-segment="${el(segment)}">
      <th scope="row">${el(label)}</th>
      <td>${passedButton}</td><td>${lowButton}</td>
      <td><strong>${number.format(passRate)}%</strong>${mom}</td>
     </tr>`,
    };
    if (singleUnit && channel==='GraPARI') {
     const cx=180,cy=95,radius=58,circumference=2*Math.PI*radius;
     const slices=[
      {status:'High',count:passed,rate:passRate,start:0,isPassed:true},
      {status:'Low',count:low,rate:lowRate,start:passed/total,isPassed:false},
     ];
     const labels=slices.map((slice,sliceIndex)=>{
      const angle=slice.count===total ? -Math.PI/4 : -Math.PI/2+(slice.start+slice.count/total/2)*2*Math.PI;
      const side=slice.count ? (Math.cos(angle)>=0?'right':'left') : (sliceIndex?'left':'right');
      const y=slice.count ? Math.max(26,Math.min(164,cy+Math.sin(angle)*84)) : 36;
      return {...slice,angle,side,y};
     });
     const labelMarkup=labels.map(slice=>{
      const x=slice.side==='right'?260:0,edge=slice.side==='right'?260:100;
      const tone=slice.isPassed?'is-high':'is-low';
      const line=slice.count ? (()=>{
       const x1=cx+Math.cos(slice.angle)*68,y1=cy+Math.sin(slice.angle)*68;
       const x2=cx+Math.cos(slice.angle)*84;
       return `<polyline class="canvas-pass-unit-leader ${tone}" points="${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${slice.y.toFixed(1)} ${edge},${slice.y.toFixed(1)}"/><circle class="canvas-pass-unit-dot ${tone}" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="3"/>`;
      })() : '';
      return `${line}<foreignObject x="${x}" y="${slice.y-24}" width="100" height="48"><button xmlns="http://www.w3.org/1999/xhtml" type="button" class="canvas-pass-unit-label ${tone}" ${dashboardAskNamesAttributes(dimension,slice.isPassed?'high':'low',`${label} · ${slice.status} ${dimension}`,{segment})} data-ask-unit-details aria-label="${el(label)} · ${slice.status} ${el(dimension)}, ${number.format(slice.count)} CSR. Lihat rincian CSR."><span>${slice.status}</span><strong>${number.format(slice.rate)}% (${number.format(slice.count)})</strong></button></foreignObject>`;
     }).join('');
     return {visual:`<div class="canvas-pass-metric is-unit">
      <h5>${el(dimension)}</h5>
      <svg class="canvas-pass-unit-donut" viewBox="0 0 360 190" role="img" aria-label="${el(dimension)}: High ${number.format(passRate)}%, ${number.format(passed)} CSR; Low ${number.format(lowRate)}%, ${number.format(low)} CSR">
       <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#e8edf2" stroke-width="17"/>
       <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#1b365d" stroke-width="17" stroke-dasharray="${(passed/total*circumference).toFixed(3)} ${(low/total*circumference).toFixed(3)}" transform="rotate(-90 ${cx} ${cy})"/>
       ${low?`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#c90032" stroke-width="17" stroke-dasharray="${(low/total*circumference).toFixed(3)} ${(passed/total*circumference).toFixed(3)}" stroke-dashoffset="${(-passed/total*circumference).toFixed(3)}" transform="rotate(-90 ${cx} ${cy})"/>`:''}
       <text class="canvas-pass-unit-total" x="${cx}" y="${cy-2}" text-anchor="middle">${number.format(total)}</text><text class="canvas-pass-unit-center" x="${cx}" y="${cy+17}" text-anchor="middle">CSR dinilai</text>
       ${labelMarkup}
      </svg>${mom}
     </div>`};
    }
    return {visual:`<div class="canvas-pass-metric">
     <h5>${el(dimension)}</h5>
     <div class="canvas-pass-donut-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
       <circle class="canvas-pass-donut-high" cx="60" cy="60" r="49"/>
       ${low?`<circle class="canvas-pass-donut-low" cx="60" cy="60" r="49" pathLength="100"
        stroke-dasharray="${lowRate} ${100-lowRate}" transform="rotate(-90 60 60)" data-ask-donut-location="${id}"/>`:''}
      </svg>
      <div><strong>${number.format(total)}</strong><small>${unit}</small></div>
     </div>
     <div class="canvas-pass-metric-values">${passedButton}${lowButton}</div>${mom}
    </div>`};
   });
  const card = national?'':`<section class="canvas-pass-segment" data-ask-pass-segment="${el(segment)}" data-channel="${el(channel)}">
   ${heading}
   <div class="canvas-pass-metrics">${metrics.map(metric=>metric.visual).join('')}</div>
  </section>`;
  const details = dimensions.flatMap((dimension,index)=>[true,false].map(passed=>{
    const rows = passedRows;
    const locationTotal = rows.reduce((sum,row)=>sum+row.metrics.total,0);
    const level = passed?'high':'low';
    const status = passed?'High':'Low';
    const selectedCount = passed ? high[index] : total-high[index];
    const ranked = rows.map(({area,place,metrics,regions})=>({
     label:[area,place].filter(Boolean).join(' · ') || label,
     highCount:metrics.high[index],total:metrics.total,
     filters:{segment,locationArea:area,locationRegions:regions.length?JSON.stringify(regions):''},
    })).sort((a,b)=>a.label.localeCompare(b.label,'id',{numeric:true}));
    return `<section class="canvas-pass-donut-locations${passed?' is-passed':''}" id="ask-donut-locations-${segmentIndex}-${index}${passed?'-passed':''}" tabindex="-1" hidden>
     <div class="canvas-pass-loc-head">
      <div class="canvas-pass-loc-heading"><h4>${el(label)} · ${el(dimension)} · ${status}</h4>
       <p><strong>${number.format(selectedCount)}</strong> dari ${number.format(total)} ${unit} (${number.format(100*selectedCount/total)}%) · ${status} = skor ${passed?'≥80':'<80'}</p></div>
      <button type="button" class="canvas-link canvas-pass-loc-all" ${dashboardAskNamesAttributes(dimension,level,`${label} · ${status} ${dimension}`,{segment})}>Lihat nama CSR ${status}</button>
      ${ranked.length>1?`<div class="canvas-pass-loc-sort" role="group" aria-label="Urutkan area">
       <span>Urutkan jumlah ${status}:</span>
       <button type="button" class="canvas-test-program-btn is-active" data-pass-loc-sort="area" aria-pressed="true">Area</button>
       <button type="button" class="canvas-test-program-btn" data-pass-loc-sort="desc" aria-pressed="false">Terbanyak</button>
       <button type="button" class="canvas-test-program-btn" data-pass-loc-sort="asc" aria-pressed="false">Tersedikit</button>
      </div>`:''}
     </div>
     <p class="canvas-pass-loc-hint">Setiap batang menunjukkan persentase CSR ${status} di area tersebut. Pilih Rincian untuk melihat jumlah High dan Low.</p>
     ${locationTotal && locationTotal<total?`<p>Rincian lokasi mencakup ${number.format(locationTotal)} dari ${number.format(total)} ${multiMonth?'penilaian':'CSR'}.</p>`:''}
     ${ranked.length?`<ul>${ranked.map(({label:location,highCount,total,filters})=>{
      const lowCount = total-highCount;
      const highShare = 100*highCount/total;
      const selectedInArea=passed?highCount:lowCount;
      const selectedShare=passed?highShare:100-highShare;
      return `<li data-loc-label="${el(location)}" data-loc-count="${selectedInArea}"><details class="canvas-pass-location-detail">
       <summary class="canvas-pass-location-select" aria-label="${el(location)}: ${status} ${number.format(selectedInArea)} dari ${number.format(total)} ${unit}, ${number.format(selectedShare)} persen. Buka rincian High dan Low.">
        <span class="canvas-pass-location-name">${el(location)}</span>
        <span class="canvas-pass-location-bar${passed?'':' is-low'}" aria-hidden="true"><i style="width:${selectedShare}%"></i></span>
        <span class="canvas-pass-location-value"><strong>${number.format(selectedInArea)} ${status}</strong><small>${number.format(selectedShare)}% dari ${number.format(total)} ${unit}</small></span>
        <span class="canvas-pass-location-action" aria-hidden="true">Rincian <span>⌄</span></span>
       </summary>
       <div class="canvas-pass-location-breakdown">
        <button type="button" class="canvas-pass-location-level is-high" ${dashboardAskNamesAttributes(dimension,'high',`${label} · High ${dimension} · ${location}`,filters)}>
         <span>High <small>≥80</small></span><strong>${number.format(highCount)}</strong><small>${number.format(highShare)}% dari ${number.format(total)} · Lihat nama →</small></button>
        <button type="button" class="canvas-pass-location-level is-low" ${dashboardAskNamesAttributes(dimension,'low',`${label} · Low ${dimension} · ${location}`,filters)}>
         <span>Low <small>&lt;80</small></span><strong>${number.format(lowCount)}</strong><small>${number.format(100-highShare)}% dari ${number.format(total)} · Lihat nama →</small></button>
       </div>
      </details></li>`;
     }).join('')}</ul>`:'<p>Rincian lokasi belum tersedia untuk channel ini.</p>'}
    </section>`;
   })).join('');
  return {card,details,metrics};
 });
 return `<article class="canvas-panel canvas-ask-segment-pass" data-pass-view="${national?'national':'detail'}" aria-labelledby="canvas-ask-segment-pass-title">
  <div class="canvas-ask-section-heading">
   <h3 id="canvas-ask-segment-pass-title">High &amp; Low by CTP</h3>
   <p>${el(multiMonth?period:comparisonPeriod)} · High ≥80 · Low &lt;80${multiMonth?'':' · pp = poin persentase'}</p>
  </div>
  ${national?'<div class="canvas-pass-compare-legend"><span>High</span><span>Low</span></div>':''}
  ${national?`<div class="canvas-pass-compare-groups">${dimensions.map((dimension,index)=>`
   <section class="canvas-pass-compare-group" aria-labelledby="ask-pass-dimension-${index}">
    <h4 id="ask-pass-dimension-${index}">${el(dimension)}</h4>
    <div class="canvas-pass-compare-layout">
    <div class="canvas-pass-compare-scroll" tabindex="0" role="region" aria-labelledby="ask-pass-dimension-${index}">
     <div class="canvas-pass-compare-plot">
      <div class="canvas-pass-compare-scale" aria-hidden="true"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>
      ${charts.map(chart=>chart.metrics[index].visual).join('')}
     </div>
    </div>
    <div class="canvas-pass-compare-table-wrap">
     <table class="canvas-pass-compare-table" aria-label="High dan Low ${el(dimension)} per channel">
      <thead><tr><th scope="col">Channel</th><th scope="col">High</th><th scope="col">Low</th><th scope="col">% High</th></tr></thead>
      <tbody>${charts.map(chart=>chart.metrics[index].row).join('')}</tbody>
     </table>
    </div>
    </div>
   </section>`).join('')}</div>`:`<div class="canvas-pass-segment-grid${charts.length===1?' is-single':''}" style="--pass-segment-columns:${Math.min(charts.length,4)}">
   ${charts.map(({card})=>card).join('')}
  </div>`}
  ${charts.map(({details})=>details).join('')}
 </article>`;
}

function dashboardAskPassDetails(rows,previous,{dimensions,scope,period,priorPeriod,multiMonth,currentMonth,priorMonth,comparisonPeriod,selectedUnitName='',monthly=[]}) {
 const groups = new Map();
 for (const [key,metrics] of rows) {
  if (!metrics.total) continue;
  const [channel,area,place] = JSON.parse(key);
  const groupKey = JSON.stringify([channel,area]);
  if (!groups.has(groupKey)) groups.set(groupKey,{channel,label:[channel,area].filter(Boolean).join(' · '),places:[]});
  if (place) groups.get(groupKey).places.push({key,label:place,metrics});
  else Object.assign(groups.get(groupKey),{key,metrics});
 }
 const sort = (a,b)=>a.label.localeCompare(b.label,'id',{numeric:true});
 const number = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const rate = (value,total)=>100*value/total;
 const count = total=>number.format(total);
 const monthName = key=>/^\d{4}-\d{2}$/.test(key) ? dashboardShortMonth(key) : key;
 const comparisonLabel = multiMonth ? null : (comparisonPeriod || dashboardCompareMonths(currentMonth,priorMonth));
 const statusForRate = pct=>{
  if (pct>=90) return {tone:'good',label:'Optimal'};
  if (pct>=80) return {tone:'warn',label:'Perlu Perhatian'};
  return {tone:'alert',label:'Prioritas'};
 };
 const deltaText = (currentRate,priorRate)=>{
  if (multiMonth || !Number.isFinite(priorRate)) return '';
  const diff = currentRate - priorRate;
  const vsLabel = priorMonth ? ` vs ${monthName(priorMonth)}` : '';
  if (Math.abs(diff)<0.05) return `<span class="canvas-pass-delta is-flat">→ 0%${el(vsLabel)}</span>`;
  const cls = diff>0 ? 'is-up' : 'is-down';
  return `<span class="canvas-pass-delta ${cls}">${diff>0?'▲':'▼'} ${number.format(Math.abs(diff))}%${el(vsLabel)}</span>`;
 };
 const unitLabel = multiMonth ? 'penilaian' : 'CSR';
 const quickSummary = (key,metrics,places,tabLabel)=>{
  if (!metrics?.total) return '';
  const prior = previous?.get(key);
  const dimRates = dimensions.map((name,i)=>{
   const high = metrics.high[i] || 0;
   const low = metrics.total - high;
   const curr = rate(high,metrics.total);
   const lowRate = 100 - curr;
   const prev = prior?.total ? rate(prior.high[i]||0,prior.total) : null;
   const diff = !multiMonth && Number.isFinite(prev) ? curr - prev : null;
   return {name,i,rate:curr,lowRate,high,low,diff};
  }).sort((a,b)=>a.rate-b.rate);
  const weakest = dimRates[0];
  const strongest = dimRates.at(-1);
  if (!weakest) return '';
  const vsText = weakest.diff!=null && Math.abs(weakest.diff)>=0.05 && priorMonth
   ? ` · ${weakest.diff>0?'▲':'▼'} ${number.format(Math.abs(weakest.diff))}% vs ${monthName(priorMonth)}`
   : '';
  const status = statusForRate(weakest.rate);
  const allPriority = strongest && strongest.rate<80;
  const statusTone = `is-${status.tone}`;
  const statusLabel = status.tone==='good'
   ? `Semua Aspek Optimal · Terendah ${weakest.name}`
   : allPriority
    ? `Semua Aspek Prioritas · Terendah ${weakest.name}`
    : status.tone==='warn'
     ? `${weakest.name} Perlu Perhatian`
     : `${weakest.name} Prioritas`;
  const statText = `High <strong>${number.format(weakest.rate)}%</strong> (${count(weakest.high)}) · Low <strong>${number.format(weakest.lowRate)}%</strong> (${count(weakest.low)})${el(vsText)}`;
  if (places && places.length) {
   const rankedPlaces = [...places].map(p=>{
    const pHigh = p.metrics.high[weakest.i] || 0;
    const pTotal = p.metrics.total || 0;
    const pRate = rate(pHigh,pTotal);
    return {
     label:p.label,
     rate:pRate,
     lowRate:100-pRate,
     high:pHigh,
     low:pTotal-pHigh,
    };
   });
   const mostLow = [...rankedPlaces].sort((a,b)=>b.low-a.low)[0];
   const bestPlace = [...rankedPlaces].sort((a,b)=>b.rate-a.rate)[0];
   const detailParts = [
    mostLow?.low>0 ? `Low (&lt;80) terbanyak di <strong>${el(mostLow.label)}</strong> ${number.format(mostLow.lowRate)}% (${count(mostLow.low)})` : '',
    bestPlace && mostLow && bestPlace.label!==mostLow.label ? `High (≥80) terbanyak di <strong>${el(bestPlace.label)}</strong> ${number.format(bestPlace.rate)}% (${count(bestPlace.high)})` : '',
   ].filter(Boolean).join(', ');
   return `<p class="canvas-pass-insight ${statusTone}"><strong>${el(statusLabel)}:</strong> ${statText}${detailParts?'. '+detailParts:''}.</p>`;
  }
  const strongText = strongest && strongest.name!==weakest.name
   ? `. Tertinggi: <strong>${el(strongest.name)}</strong> High ${number.format(strongest.rate)}% (${count(strongest.high)})`
   : '';
  return `<p class="canvas-pass-insight ${statusTone}"><strong>${el(tabLabel)} · ${el(statusLabel)}:</strong> ${statText}${strongText}.</p>`;
 };
 const totalChart = ({key,label,metrics})=>{
  const prior = previous?.get(key);
  const currentPeriodLabel = multiMonth ? period : monthName(currentMonth);
  const [chName,areaName,placeName] = JSON.parse(key);
  const nameFilters = {
   ...(chName?{channel:chName}:{}),
   ...(areaName?{locationArea:areaName}:{}),
   ...(placeName?{locationRegions:JSON.stringify([placeName])}:{}),
  };
  return `<figure class="canvas-ask-pass-chart canvas-ask-pass-total-chart">
   <figcaption><strong>${el(label)}</strong><small>${count(metrics.total)} ${multiMonth?'penilaian CSR':'CSR dinilai'}</small></figcaption>
   <div class="canvas-pass-cards">${dimensions.map((dimension,index)=>{
    const currentRate = rate(metrics.high[index],metrics.total);
    const lowRate = 100 - currentRate;
    const highCount = metrics.high[index] || 0;
    const lowCount = metrics.total - highCount;
    const status = statusForRate(currentRate);
    const priorRate = prior?.total ? rate(prior.high[index],prior.total) : null;
    const points = monthly.map(({key:month,locations})=>{
     const value = locations?.get(key);
     if (!value?.total) return {month:monthName(month),empty:true};
     const mHigh = value.high[index] || 0;
     const mRate = rate(mHigh,value.total);
     return {month:monthName(month),empty:false,highRate:mRate,status:statusForRate(mRate)};
    });
    const leftX = 34, rightPad = 16, topY = 24, plotH = 74, baseY = topY+plotH, svgH = baseY+20;
    const svgW = Math.max(200,leftX+rightPad+points.length*60);
    const plotW = svgW-leftX-rightPad;
    const stepX = points.length>1 ? plotW/points.length : 0;
    const barW = Math.min(28,points.length>1 ? stepX*0.5 : 30);
    const coords = points.map((p,idx)=>{
     const cx = points.length===1 ? leftX+plotW/2 : leftX+stepX*(idx+0.5);
     const y = p.empty ? baseY : topY+(1-p.highRate/100)*plotH;
     return {...p,cx,y};
    });
    const yTicks = [0,50,100].map(pct=>{
     const y = topY+(1-pct/100)*plotH;
     return `<line x1="${leftX}" y1="${y.toFixed(1)}" x2="${svgW-rightPad}" y2="${y.toFixed(1)}" class="canvas-combo-grid"/>
      <text x="${leftX-5}" y="${(y+3.5).toFixed(1)}" text-anchor="end" class="canvas-combo-axis-label">${pct}%</text>`;
    }).join('');
    const axesSvg = `${yTicks}
     <line x1="${leftX}" y1="${topY}" x2="${leftX}" y2="${baseY}" class="canvas-combo-axis"/>
     <line x1="${leftX}" y1="${baseY}" x2="${svgW-rightPad}" y2="${baseY}" class="canvas-combo-axis"/>`;
    const validCoords = coords.filter(c=>!c.empty);
    const linePath = validCoords.length>1
     ? validCoords.map((c,i)=>`${i===0?'M':'L'}${c.cx.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
     : '';
    const barsSvg = coords.map(c=>{
     if (c.empty) return `<text x="${c.cx.toFixed(1)}" y="${baseY+14}" text-anchor="middle" class="canvas-combo-label">${el(c.month)}</text>`;
     const highH = (c.highRate/100)*plotH;
     const lowH = plotH - highH;
     const fill = c.status.tone==='good' ? '#1e3a5f' : c.status.tone==='warn' ? '#d97706' : '#dc2626';
     const labelY = Math.max(12,c.y-7);
     return `<rect x="${(c.cx-barW/2).toFixed(1)}" y="${topY}" width="${barW}" height="${lowH.toFixed(1)}" rx="2" fill="#fecaca"/>
      <rect x="${(c.cx-barW/2).toFixed(1)}" y="${c.y.toFixed(1)}" width="${barW}" height="${highH.toFixed(1)}" rx="2" fill="${fill}"/>
      <text x="${c.cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="canvas-combo-pct">${number.format(c.highRate)}%</text>
      <text x="${c.cx.toFixed(1)}" y="${baseY+14}" text-anchor="middle" class="canvas-combo-label">${el(c.month)}</text>`;
    }).join('');
    const lineSvg = linePath ? `<path d="${linePath}" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : '';
    const dotsSvg = validCoords.map(c=>`<circle cx="${c.cx.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="#fff" stroke="#0f172a" stroke-width="2"/>`).join('');
    const lowPill = lowCount>0
     ? `<button type="button" class="canvas-pass-low-link" ${dashboardAskNamesAttributes(dimension,'low',`${label} · Low ${dimension}`,nameFilters)}>Low ${number.format(lowRate)}% (${count(lowCount)})</button>`
     : `<span>Low 0% (0)</span>`;
    return `<section class="canvas-pass-dim-card is-${status.tone}" aria-label="${el(dimension)}">
     <header class="canvas-pass-dim-head">
      <div><h5>${el(dimension)}</h5><span class="canvas-pass-badge is-${status.tone}">${status.label}</span></div>
      ${deltaText(currentRate,priorRate)}
     </header>
     <div class="canvas-pass-dim-stat">
      <span class="canvas-pass-stat-period">${el(currentPeriodLabel)}</span>
      <span>High <strong>${number.format(currentRate)}%</strong> (${count(highCount)})</span>
      <span>·</span>
      ${lowPill}
     </div>
     <svg class="canvas-combo-svg" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="Tren ${el(dimension)}">${axesSvg}${barsSvg}${lineSvg}${dotsSvg}</svg>
    </section>`;
   }).join('')}</div>
  </figure>`;
 };
 const regionMatrix = (groupLabel,places,totalMetrics)=>{
  const defaultDimIndex = dimensions.reduce((best,_,i)=>{
   const r = totalMetrics?.total ? rate(totalMetrics.high[i]||0,totalMetrics.total) : 100;
   return r < best.rate ? {i,rate:r} : best;
  },{i:0,rate:101}).i;
  const activeDim = dashboardAskPassDisclosures.get(`dim:${groupLabel}`) ?? defaultDimIndex;
  const tabsHtml = `<div class="canvas-pass-dim-tabs" role="tablist" aria-label="Pilih aspek ${el(groupLabel)}">${dimensions.map((d,i)=>`
   <button type="button" role="tab" data-pass-dim-group="${el(groupLabel)}" data-pass-dim-index="${i}" aria-selected="${activeDim===i}">${el(d)}</button>`).join('')}</div>`;
  const panelsHtml = dimensions.map((d,index)=>{
   const sortedPlaces = [...places].sort((a,b)=>{
    const lowA = (a.metrics.total||0)-(a.metrics.high[index]||0);
    const lowB = (b.metrics.total||0)-(b.metrics.high[index]||0);
    return lowB-lowA || sort(a,b);
   });
   const byRate = [...sortedPlaces].sort((a,b)=>rate(b.metrics.high[index]||0,b.metrics.total)-rate(a.metrics.high[index]||0,a.metrics.total));
   const bestPlace = byRate[0];
   const worstPlace = byRate.at(-1);
   const compareBanner = sortedPlaces.length>1 && bestPlace && worstPlace && bestPlace.key!==worstPlace.key
    ? `<div class="canvas-pass-compare-banner">
       <span class="is-best">Terbaik: <strong>${el(bestPlace.label)}</strong> (High ${number.format(rate(bestPlace.metrics.high[index]||0,bestPlace.metrics.total))}%)</span>
       <span class="is-worst">Terendah: <strong>${el(worstPlace.label)}</strong> (High ${number.format(rate(worstPlace.metrics.high[index]||0,worstPlace.metrics.total))}% · ${count((worstPlace.metrics.total||0)-(worstPlace.metrics.high[index]||0))} Low)</span>
      </div>` : '';
   const rows = sortedPlaces.map(({key,label,metrics})=>{
    const [,areaName,placeName] = JSON.parse(key);
    const [chName] = JSON.parse(key);
    const prior = previous?.get(key);
    const highCount = metrics.high[index] || 0;
    const lowCount = metrics.total - highCount;
    const highRate = rate(highCount,metrics.total);
    const lowRate = 100 - highRate;
    const priorRate = prior?.total ? rate(prior.high[index],prior.total) : null;
    const diff = !multiMonth && Number.isFinite(priorRate) ? highRate - priorRate : null;
    const status = statusForRate(highRate);
    const hot = status.tone==='alert' || (diff!=null && diff<=-5);
    const warn = !hot && status.tone==='warn';
    const barCls = status.tone==='good' ? 'is-good' : status.tone==='warn' ? 'is-warn' : 'is-alert';
    const isBest = sortedPlaces.length>1 && bestPlace?.key===key;
    const isWorst = sortedPlaces.length>1 && worstPlace?.key===key && !isBest;
    const rankTag = isBest ? '<span class="canvas-pass-rank-tag is-best">Terbaik</span>' : isWorst ? '<span class="canvas-pass-rank-tag is-worst">Terendah</span>' : '';
    const vsLabel = priorMonth ? ` vs ${monthName(priorMonth)}` : '';
    return `<button type="button" class="canvas-pass-region-row${hot?' is-hot':warn?' is-warn':''}" data-pass-region-channel="${el(chName)}" data-pass-region-area="${el(areaName)}" data-pass-region-name="${el(placeName || label)}" title="Klik untuk filter ke ${el(label)}">
     <div class="canvas-pass-region-name"><div><strong>${el(label)}</strong>${rankTag}</div><small>${count(metrics.total)} ${unitLabel}</small></div>
     <div class="canvas-pass-region-track-wrap">
      <div class="canvas-pass-region-track" aria-hidden="true">
       <i class="is-high ${barCls}" style="width:${highRate}%"></i>
       <i class="is-low" style="width:${lowRate}%"></i>
       ${!multiMonth&&Number.isFinite(priorRate)?`<b class="canvas-pass-prior-marker" style="left:clamp(2px,${priorRate}%,calc(100% - 2px))" title="${el(monthName(priorMonth))}: ${number.format(priorRate)}%"></b>`:''}
      </div>
     </div>
     <div class="canvas-pass-region-nums">
      <span class="canvas-pass-dot is-${status.tone}" aria-hidden="true"></span>
      <strong>High ${number.format(highRate)}%</strong> <small>(${count(highCount)})</small>
      <span class="canvas-pass-low-pill${hot?' is-hot':''}">Low ${number.format(lowRate)}% (${count(lowCount)})</span>
      ${diff!=null&&Math.abs(diff)>=0.05?`<span class="canvas-pass-cell-delta ${diff>0?'is-up':'is-down'}">${diff>0?'▲':'▼'} ${number.format(Math.abs(diff))}%${el(vsLabel)}</span>`:''}
     </div>
    </button>`;
   }).join('');
   return `<div class="canvas-pass-dim-panel" data-pass-dim-panel="${el(groupLabel)}:${index}"${activeDim===index?'':' hidden'}>${compareBanner}${rows}</div>`;
  }).join('');
  return `${tabsHtml}${!multiMonth?`<p class="canvas-pass-marker-note"><i aria-hidden="true"></i> Garis hitam pada bar menandai posisi High ${el(monthName(priorMonth))}. Klik baris region untuk memfilter.</p>`:'<p class="canvas-pass-marker-note">Klik baris region untuk memfilter.</p>'}<div class="canvas-pass-region-list">${panelsHtml}</div>`;
 };
 const renderGroupBox = ({key,channel,label,metrics,places})=>{
  const unitMode = Boolean(selectedUnitName && channel==='GraPARI');
  const displayLabel = unitMode ? selectedUnitName : label;
  const totalMetrics = metrics || dashboardAskTotals(places.map(place=>place.metrics));
  const sortedPlaces = [...places].sort(sort);
  const availableTabs = [
   ...(metrics ? [{id:'all',label:'Semua',key,metrics}] : []),
   ...sortedPlaces.map(place=>({id:place.label,label:place.label,key:place.key,metrics:place.metrics})),
  ];
  const tabItems = unitMode ? availableTabs.slice(0,1) : availableTabs;
  const savedTab = dashboardAskPassDisclosures.get(`box:${label}`);
  const activeTab = tabItems.some(t=>t.id===savedTab) ? savedTab : (tabItems[0]?.id || '');
  const tabsHtml = tabItems.length>1 ? `<div class="canvas-pass-box-tabs" role="tablist" aria-label="Pilih region ${el(label)}">${tabItems.map(item=>{
   const minRate = item.metrics.total
    ? Math.min(...dimensions.map((_,i)=>rate(item.metrics.high[i]||0,item.metrics.total)))
    : 100;
   const tabStatus = statusForRate(minRate);
   return `<button type="button" role="tab" data-pass-box-name="${el(label)}" data-pass-box-tab="${el(item.id)}" aria-selected="${activeTab===item.id}">
    <i class="canvas-pass-dot is-${tabStatus.tone}" aria-hidden="true"></i><span>${el(item.label)}</span><small>${count(item.metrics.total)}</small>
   </button>`;
  }).join('')}</div>` : '';
  const panelsHtml = tabItems.map(item=>{
   const isActive = activeTab===item.id;
   return `<div class="canvas-pass-box-panel" data-pass-box-panel="${el(label)}:${el(item.id)}"${isActive?'':' hidden'}>
    ${quickSummary(item.key,item.metrics,item.id==='all'&&!unitMode?places:null,item.label)}
    ${totalChart({key:item.key,label:item.id==='all'?displayLabel:`${displayLabel} · ${item.label}`,metrics:item.metrics})}
   </div>`;
  }).join('');
  return `<section class="canvas-pass-box" data-channel="${el(channel)}" aria-label="${el(displayLabel)}">
   <header class="canvas-pass-group-head">
    <strong>${dashboardAskChannelIcon(channel)}${el(displayLabel)}</strong>
    <span>${totalMetrics.total?`${count(totalMetrics.total)} ${multiMonth?'penilaian':'CSR dinilai'}`:''}</span>
   </header>
   ${tabsHtml}
   <div class="canvas-pass-box-panels">${panelsHtml}</div>
  </section>`;
 };
 if (!groups.size) return '';
 const channelOrder = Object.keys(LOCAL_ASK_CHANNELS);
 const groupRows = [...groups.values()].sort((a,b)=>channelOrder.indexOf(a.channel)-channelOrder.indexOf(b.channel) || sort(a,b));
 const grapariRows = groupRows.filter(g=>g.channel==='GraPARI');
 const contactRows = groupRows.filter(g=>g.channel!=='GraPARI');
 return `<details class="canvas-ask-pass-details" data-ask-pass-group="all"${dashboardAskPassDisclosures.get('all')!==false?' open':''}>
  <summary>High &amp; Low by Area &amp; Region</summary>
  <div class="canvas-ask-pass-body">
   <p>${el(scope)} · ${el(comparisonLabel || period)} · High = skor ≥80 · Low = skor &lt;80</p>
   ${multiMonth?'<p>Total penilaian dijumlahkan dari bulan-bulan yang tersedia. Satu CSR bisa tercatat di beberapa bulan.</p>':''}
   <div class="canvas-pass-traffic-legend" aria-label="Keterangan status">
    <span><i class="canvas-pass-dot is-good" aria-hidden="true"></i> Optimal (≥90%)</span>
    <span><i class="canvas-pass-dot is-warn" aria-hidden="true"></i> Perlu Perhatian (80–89%)</span>
    <span><i class="canvas-pass-dot is-alert" aria-hidden="true"></i> Prioritas (&lt;80%)</span>
    <span class="canvas-pass-legend-bar"><i class="is-high" aria-hidden="true"></i> High (≥80)</span>
    <span class="canvas-pass-legend-bar"><i class="is-low" aria-hidden="true"></i> Low (&lt;80)</span>
    <span class="canvas-pass-legend-line"><i aria-hidden="true"></i> Tren per bulan</span>
   </div>
   ${grapariRows.length?`<section class="canvas-pass-family" aria-label="GraPARI">
    <h4 class="canvas-pass-family-title">${dashboardAskChannelIcon('GraPARI')}GraPARI</h4>
    <div class="canvas-pass-boxes-grid">${grapariRows.map(renderGroupBox).join('')}</div>
   </section>`:''}
   ${contactRows.length?`<section class="canvas-pass-family" aria-label="Contact Center">
    <h4 class="canvas-pass-family-title">${dashboardAskChannelIcon('Call Center')}Contact Center</h4>
    <div class="canvas-pass-boxes-grid">${contactRows.map(renderGroupBox).join('')}</div>
   </section>`:''}
  </div>
 </details>`;
}

function dashboardExecCard(title,tone,items) {
 const execIcons = {
  summary:'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z',
  pain:'M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
  action:'M4 12h15m-6-6 6 6-6 6',
 };
 return `<section class="canvas-ask-exec-card is-${tone}">
  <h4><span class="canvas-ask-exec-icon">${dashboardChannelIcon(execIcons[tone])}</span>${title}</h4>
  <ul>${items.filter(Boolean).map(item=>`<li><span class="canvas-ask-exec-bullet">${dashboardChannelIcon(execIcons[tone])}</span><span>${item}</span></li>`).join('')}</ul></section>`;
}

function dashboardAskReport({scope,channel,period,priorPeriod,priorShort,comparisonPeriod,ytd,range,detailMonth,detailScope,coverage,current,previous,dimensions,talentPool,distributionPeriod,csrOverview,grapariAreaCsrCard='',contactCsrCard='',highLowOverview,segmentDetails,channelTrend,quadrants,ranking,useAugustReference,singleUnit=false,selectedUnitName='',askKpiCards='',askKpiItems=[],grapariAreaLayout=false,contactLayout=false}) {
 const format = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const scoreFormat = new Intl.NumberFormat('id-ID',{minimumFractionDigits:1,maximumFractionDigits:1});
 const multiMonth = ytd || range;
 const countLabel = multiMonth ? 'penilaian CSR' : 'CSR dinilai';
 const currentTotals = dashboardAskTotals(Object.values(current.groups));
 const previousTotals = dashboardAskTotals(Object.values(previous?.groups || {}));
 const average = dashboardAskAverage(currentTotals);
 const priorAverage = dashboardAskAverage(previousTotals);
 const number = value=>value==null?'—':format.format(value);
 const score = value=>value==null?'—':scoreFormat.format(value);
 const asScore = value=>value==null?'—':number(value)+'/100';
 const indicator = (value,prior)=>multiMonth?'':dashboardAskOverviewDelta(value,prior,'pts',true);
 const scoreColor = (value,prior,fallback='')=>{
  const movement = multiMonth ? null : dashboardMoMChange(value,prior);
  return movement ? `dashboard-mom-value ${movement.tone}` : fallback;
 };
 const areas = Object.keys(multiMonth?current.areas:{...previous?.areas,...current.areas})
  .sort((a,b)=>a.localeCompare(b,'id',{numeric:true}));
 const cohort = (label,channel,now,older,name=label)=>({
  label,channel,name,total:now.total,priorTotal:older?.total,
  score:dashboardAskAverage(now),previous:dashboardAskAverage(older),metrics:now,
 });
 const comparisonGroups = Object.entries(LOCAL_ASK_CHANNELS).flatMap(([channel,segments])=>{
  if (channel==='GraPARI' && areas.length) return areas.map(area=>
   cohort('GraPARI · '+area,channel,current.areas[area] || emptyDashboardAskMetrics(),previous?.areas[area],area));
  return cohort(channel,channel,dashboardAskTotals(segments.map(segment=>current.groups[segment])),
   dashboardAskTotals(segments.map(segment=>previous?.groups[segment])));
 });
 const groups = comparisonGroups.filter(group=>group.total);
 const performanceRows = comparisonGroups.filter(group=>group.total || (!multiMonth && group.priorTotal));
 const lastGraPARI = performanceRows.findLastIndex(group=>group.channel==='GraPARI');
 if (lastGraPARI>0) {
  const segments = LOCAL_ASK_CHANNELS.GraPARI;
  const total = cohort('All GraPARI','GraPARI',dashboardAskTotals(segments.map(segment=>current.groups[segment])),
   dashboardAskTotals(segments.map(segment=>previous?.groups[segment])));
  performanceRows.splice(lastGraPARI+1,0,{...total,subtotal:true});
 }
 if (channel==='All CTP' && scope==='Nasional') {
  const siteMetrics = (snapshot,channel,city)=>dashboardAskTotals([...snapshot?.passLocations || []]
   .filter(([key])=>{const parts=JSON.parse(key);return parts.length===3 && parts[0]===channel && parts[2].endsWith(city)})
   .map(([,metrics])=>metrics));
  for (const [siteChannel,label] of [['Call Center','Call Center'],['E-Care','E-Care']]) {
   const index=performanceRows.findIndex(row=>row.channel===siteChannel);
   if (index<0) continue;
   const sites=['Semarang','Bandung'].map(city=>cohort(`${label} · ${city}`,siteChannel,
    siteMetrics(current,siteChannel,city),siteMetrics(previous,siteChannel,city)))
    .filter(row=>row.total || (!multiMonth && row.priorTotal));
   performanceRows.splice(index,0,...sites);
   performanceRows[index+sites.length]={...performanceRows[index+sites.length],label:`All ${label}`,subtotal:true};
  }
 }
 const allChannels = channel==='All CTP';
 const singleContactChannel = ['Call Center','E-Care'].includes(channel);
 const csrIcon = dashboardChannelIcon(DASHBOARD_CSR_ICON_PATH);
 const areaIcon = dashboardChannelIcon('M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z');
 const contactSiteMetrics = (snapshot,ch,city,regionAlias)=>dashboardAskTotals([...snapshot?.passLocations || []]
  .filter(([key])=>{
   const parts = JSON.parse(key);
   return parts.length===3 && parts[0]===ch && (parts[2].endsWith(city) || parts[2]===regionAlias);
  })
  .map(([,metrics])=>metrics));
 const contactSiteRows = singleContactChannel
  ? [['Bandung','Site 1 · Bandung','Jabar'],['Semarang','Site 2 · Semarang','Jateng']]
     .map(([city,siteLabel,regionAlias])=>cohort(siteLabel,channel,
      contactSiteMetrics(current,channel,city,regionAlias),
      contactSiteMetrics(previous,channel,city,regionAlias),siteLabel))
     .filter(row=>row.total)
  : [];
 const cohortGroups = singleContactChannel
  ? [{id:'contact',label:channel,icon:channel,rows:contactSiteRows}].filter(group=>group.rows.length)
  : [
   {id:'grapari',label:'GraPARI',icon:'GraPARI',rows:groups.filter(row=>row.channel==='GraPARI')},
   {id:'contact',label:'Contact Center',icon:'Call Center',rows:groups.filter(row=>row.channel!=='GraPARI')},
  ].filter(group=>group.rows.length);
 const showCohortComparison = cohortGroups.reduce((count,group)=>count+group.rows.length,0)>1 ||
  (singleUnit && cohortGroups.some(group=>group.id==='grapari' && group.rows.length===1));
 if (allChannels && (currentTotals.total || (!multiMonth && previousTotals.total))) {
  const total = cohort(scope==='Nasional'?'Nasional':'Total cakupan','',currentTotals,previousTotals);
  performanceRows.push({...total,subtotal:true});
 }
 const dimensionRows = dimensions.map((label,index)=>({
  label,score:dashboardAskAverage(currentTotals,currentTotals.dimensionSums[index]),
  previous:dashboardAskAverage(previousTotals,previousTotals.dimensionSums[index]),
 }));
 const compactGraPARI = singleUnit && cohortGroups.some(group=>group.id==='grapari' && group.rows.length===1);
 const compactSummaryLayout = grapariAreaLayout || contactLayout;
 const dimensionDescriptions = {
  Attitude:'Perilaku sesuai service culture Telkomsel; dinilai dari tapping dan Checklist Attitude bulanan.',
  Skill:'Keahlian melayani pelanggan; dinilai dari tapping kualitas interaksi bulanan.',
  Knowledge:'Pengetahuan sesuai aturan layanan; dinilai dari tapping bulanan serta nilai TryOut dan iFest mingguan.',
 };
 const dimensionCards = `<div class="canvas-ask-components" role="group" aria-label="Komponen ASK">${dimensionRows.map(row=>`<article class="canvas-ask-component" data-dimension="${row.label.toLowerCase()}">
     <div><h4><span class="canvas-ask-dimension-icon">${dashboardChannelIcon(DASHBOARD_ASK_DIMENSION_ICONS[row.label])}</span>${el(row.label)}</h4><p>${ytd?'rata-rata YTD':range?'rata-rata periode':scope==='Nasional'&&allChannels?'rata-rata nasional':'rata-rata cakupan'}</p></div>
     <div class="canvas-ask-component-value"><strong class="${scoreColor(row.score,row.previous)}">${score(row.score)}</strong>${!multiMonth&&Number.isFinite(row.previous)?`<span class="canvas-ask-change-badge">${dashboardAskOverviewDelta(row.score,row.previous,'poin',true)}<small title="${el(priorPeriod)}">${el(priorShort)} (${score(row.previous)})</small></span>`:''}</div>
     <details class="canvas-ask-definition"><summary>Dasar penilaian</summary><p>${el(dimensionDescriptions[row.label])}</p></details>
    </article>`).join('')}</div>`;
 const lowest = rows=>{
  const ranked = rows.filter(row=>Number.isFinite(row.score)).sort((a,b)=>a.score-b.score);
  return ranked.length>1 && format.format(ranked[0].score)!==format.format(ranked[1].score) ? ranked[0] : null;
 };
 const lowestDimension = lowest(dimensionRows);
 const lowestGroup = lowest(groups);
 const lowCount = ['good','core','growth'].reduce((total,key)=>total+(talentPool?.[key] || 0),0);
 const bandTotal = (talentPool?.excellent || 0)+lowCount;
 const delta = average-priorAverage;
 const movement = priorAverage==null ? `Pembanding ${priorPeriod} belum tersedia.`
  : Math.abs(delta)<0.05 ? `Relatif stabil dibanding ${priorPeriod}.`
   : `${delta>0?'Naik':'Turun'} ${number(Math.abs(delta))} poin dibanding ${priorPeriod}.`;
 const highestGroup = [...groups].filter(row=>Number.isFinite(row.score)).sort((a,b)=>b.score-a.score)[0];
 const summary = average==null ? '<p>Belum ada skor ASK yang bisa dirangkum untuk periode dan lokasi ini.</p>'
  : `<div class="canvas-ask-exec-grid">
    ${dashboardExecCard('Summary','summary',[
     `Capaian ASK rata-rata <strong>${asScore(average)}</strong> dari <strong>${number(currentTotals.total)}</strong> ${multiMonth?'penilaian CSR':'CSR'}. ${multiMonth?'':movement}`,
     bandTotal?`<strong>${number(bandTotal-lowCount)} CSR</strong> (${number(100*(bandTotal-lowCount)/bandTotal)}%) masuk kategori Excellent (≥80).`:'',
     !singleUnit&&highestGroup?`Kelompok tertinggi: <strong>${el(highestGroup.label)}</strong> (${asScore(highestGroup.score)}).`:'',
    ])}
    ${dashboardExecCard('Pain Points','pain',[
     bandTotal&&lowCount?`<strong>${number(lowCount)} CSR</strong> (${number(100*lowCount/bandTotal)}%) memiliki skor ASK di bawah 80.${multiMonth&&distributionPeriod?' ('+el(distributionPeriod)+')':''}`:'Tidak ada CSR dengan skor ASK di bawah 80 pada cakupan ini.',
     lowestDimension?`Aspek ASK terendah: <strong>${el(lowestDimension.label)}</strong> (${asScore(lowestDimension.score)}).`:'',
     !singleUnit&&lowestGroup?`Kelompok terendah: <strong>${el(lowestGroup.label)}</strong> (${asScore(lowestGroup.score)}).`:'',
    ])}
    ${dashboardExecCard('Action Plan / Recommendation','action',[
     `Prioritaskan pembinaan pada aspek <strong>${el(lowestDimension?.label || 'Attitude')}</strong> melalui coaching dan review interaksi.`,
     !singleUnit&&lowestGroup?`Fokuskan pendampingan di <strong>${el(lowestGroup.label)}</strong> serta tinjau daftar CSR di peringkat terbawah.`:'Tinjau daftar CSR pada peringkat terbawah untuk tindak lanjut.',
     'Pantau pergerakan skor CSR kategori Core &amp; Growth Potential pada periode berikutnya.',
    ])}
   </div>`;
 const chartOptions = {period,priorPeriod,comparisonPeriod,ytd,range,detailScope,selectedUnitName};
 const open = ctp==='All CTPs' ? dashboardNationalAskReportOpen : dashboardAskReportOpen;
 const executive = `<details class="canvas-ask-executive canvas-executive-disclosure" data-executive-channel="${el(ctp)}"${dashboardExecutiveDisclosures.get(ctp)!==false?' open':''}>
  <summary><h2>Executive Summary${selectedUnitName?` · ${el(selectedUnitName)}`:''}</h2><span class="canvas-executive-control"><span class="canvas-executive-hide">Sembunyikan</span><span class="canvas-executive-show">Tampilkan</span><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg></span></summary>
  <div class="canvas-executive-body">${summary}</div>
 </details>`;
 const cohortComparison = !showCohortComparison ? '' : `<section class="canvas-ask-overview${contactLayout?' canvas-ask-contact-sites':''}" aria-label="Ringkasan skor ASK per CTP">
   <div class="canvas-ask-cohort-groups">${cohortGroups.map(group=>
    `<section class="canvas-ask-cohort-set" data-cohort-family="${group.id}">
     ${compactGraPARI&&group.id==='grapari'?'':`<header><h4>${dashboardAskChannelIcon(group.icon)}${group.label}</h4></header>`}
     ${compactGraPARI&&group.id==='grapari'?dimensionCards:`<ul class="canvas-ask-overview-cohorts" aria-label="Skor ASK ${group.label}">${group.rows.map(row=>{
      const tone = row.score==null?'neutral':row.score>=90?'high':row.score>=80?'mid':'low';
      return `<li data-channel="${el(row.channel)}">
       <h5>${row.channel==='GraPARI' && row.name!==row.channel?areaIcon:dashboardAskChannelIcon(row.channel)}${el(row.name)}</h5>
       <div class="canvas-ask-overview-score"><strong class="${scoreColor(row.score,row.previous,'tone-'+tone)}">${score(row.score)}${row.score!=null?' <small>/100</small>':''}</strong>
        ${!multiMonth && row.previous!==null?`<div class="canvas-ask-period-delta">${indicator(row.score,row.previous)}<small title="${el(priorPeriod)}">${el(priorShort)}</small></div>`:''}
       </div>
       <p class="canvas-ask-cohort-count">${csrIcon}${number(row.total)} ${countLabel}</p>
      </li>`;
     }).join('')}</ul>`}
    </section>`).join('')}</div>
  </section>`;
 return {executive,report:`<details class="canvas-ask-report"${open?' open':''}${detailMonth?` data-ask-detail-month="${el(detailMonth)}"`:''}>
  <summary class="canvas-ask-report-toggle">
   <div class="canvas-ask-report-heading">
    <h2 id="canvas-ask-report-title">Performance ASK – ${el(selectedUnitName || channel)}</h2>
    <small class="canvas-ask-report-period">${el(multiMonth?period:comparisonPeriod)}${scope==='Nasional'?'':` · ${el(scope)}`}</small>
   </div>
   <span class="canvas-ask-toggle-open" aria-hidden="true">Sembunyikan</span><span class="canvas-ask-toggle-closed" aria-hidden="true">Tampilkan</span>
  </summary>
  <div class="canvas-ask-report-content" role="region" aria-labelledby="canvas-ask-report-title">
  ${compactSummaryLayout?`<div class="canvas-ask-area-top${contactLayout?' is-contact':''}" aria-label="Ringkasan ${el(channel)}">${contactLayout?contactCsrCard:grapariAreaCsrCard}<article class="canvas-ask-area-score" aria-label="Rata-rata ASK dan komponen Attitude, Skill, Knowledge"><div class="canvas-ask-area-score-body">${askKpiItems[1] || ''}${dimensionCards}</div></article></div>${contactLayout?cohortComparison:''}`:!showCohortComparison&&!askKpiCards?'':`<div class="canvas-ask-overview-cards${askKpiCards?' has-side-kpis':''}${showCohortComparison?'':' is-single-cohort'}">
  ${askKpiCards?`<aside class="canvas-ask-side-kpis" aria-label="Ringkasan Total CSR dan Rata-rata ASK">${askKpiCards}</aside>`:''}
  ${cohortComparison}
  </div>`}
   <section class="canvas-ask-overview canvas-ask-analysis${compactGraPARI?' is-compact':''}${grapariAreaLayout?' is-grapari-area':''}${contactLayout?' is-contact-summary':''}" id="canvas-ask-comparison" tabindex="-1" aria-label="Perbandingan dimensi dan distribusi ASK">
   <div class="canvas-ask-overview-panels">
    ${compactGraPARI||compactSummaryLayout?'':`<div class="canvas-ask-analysis-left">${csrOverview}${dimensionCards}</div>`}
    ${highLowOverview}
    ${dashboardAskOverviewDistribution(talentPool,previous?.talentPool,{multiMonth,comparisonPeriod,priorShort,distributionPeriod,compact:compactGraPARI})}
   </div>
   ${channelTrend?`<article class="canvas-panel canvas-focus">${channelTrend}</article>`:''}
   </section>
   ${segmentDetails}
   <div class="canvas-ask-report-panels">
    <div class="canvas-ask-performance-column">
     ${dashboardAskPerformanceTable(performanceRows,chartOptions)}
     ${dashboardAskPriorityPanel(groups,currentTotals,current.parameters,{period,scope,multiMonth,useAugustReference})}
    </div>
    ${quadrants}
   </div>
   ${ranking}
  <p class="canvas-ask-report-source">Data bersumber dari workbook ASK lokal. Skor ASK berbobot 40% Attitude, 30% Skill, dan 30% Knowledge.
   Warna A–S–K di tabel mengikuti ambang ≥90, 80 hingga &lt;90, dan &lt;80.${!multiMonth?' Warna skor ASK dan panah mengikuti perubahan terhadap bulan sebelumnya.':''}
   ${ytd?'Rata-rata YTD memakai semua penilaian yang tersedia. Distribusi skor memakai penilaian valid terakhir tiap CSR.':range?'Rata-rata periode memakai semua penilaian yang tersedia dalam rentang. Distribusi dan peringkat memakai bulan terbaru yang memiliki penilaian dalam rentang.':''}</p>
  </div>
 </details>`};
}

function dashboardCsrPie(groups,{compact=false}={}) {
 const rows = groups.filter(({value})=>Number.isFinite(value) && value>0);
 if (!rows.length) return '<p>Data jumlah CSR lokal belum tersedia untuk periode ini.</p>';
 const colors = {
  'GraPARI · MOMO':'#9f1239','GraPARI · TOMO':'#e6002b','Call Center':'var(--canvas-contact-center-green)',
  'E-Care':'var(--canvas-ecare-blue)','CTP belum terpetakan':'#7a657a',
 };
 const total = rows.reduce((sum,row)=>sum+row.value,0);
 const counts = new Intl.NumberFormat('id-ID');
 const shares = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const center = compact ? {x:180,y:75,radius:61} : {x:180,y:102,radius:63};
 const point = (angle,radius)=>({x:center.x+Math.cos(angle)*radius,y:center.y+Math.sin(angle)*radius});
 let start = -Math.PI/2;
 const slices = rows.map(row=>{
  const share = row.value/total;
  const end = start+share*2*Math.PI;
  const begin = point(start,center.radius), finish = point(end,center.radius);
  const middle = (start+end)/2;
  const anchor = point(middle,center.radius-2);
  const bend = point(middle,center.radius+10);
  const color = row.color || colors[row.label] || '#64748b';
  const shape = share===1 ? `<circle cx="${center.x}" cy="${center.y}" r="${center.radius}" fill="${color}"/>` :
   `<path d="M${center.x},${center.y} L${begin.x},${begin.y} A${center.radius},${center.radius} 0 ${share>0.5?1:0} 1 ${finish.x},${finish.y} Z" fill="${color}"/>`;
  start = end;
  return {...row,shape,anchor,bend,color,percentage:share<0.001?'<0,1%':shares.format(share*100)+'%'};
 });
 const summary = slices.map(({label,percentage,value})=>`${label} ${percentage} (${counts.format(value)} CSR)`).join(', ');
 const labels = compact ? slices.map(slice=>{
  const right=slice.anchor.x>=center.x;
  const labelX=right?268:92;
  const edge=right?260:100;
  const y=Math.max(32,Math.min(118,slice.bend.y));
  return `<g class="canvas-pie-callout">
   <polyline points="${slice.anchor.x},${slice.anchor.y} ${slice.bend.x},${slice.bend.y} ${edge},${y}"/>
   <circle cx="${slice.anchor.x}" cy="${slice.anchor.y}" r="2.2" fill="${slice.color}"/>
   <text x="${labelX}" y="${y-2}" text-anchor="${right?'start':'end'}">${el(slice.label.replace('GraPARI · ',''))}</text>
   <text class="canvas-pie-value" x="${labelX}" y="${y+13}" text-anchor="${right?'start':'end'}">${counts.format(slice.value)} CSR · ${slice.percentage}</text>
  </g>`;
 }).join('') : [false,true].flatMap(right=>{
  const side = slices.filter(slice=>(slice.anchor.x>=center.x)===right).sort((a,b)=>a.bend.y-b.bend.y);
  const edge = right?250:110;
  const labelX = right?254:106;
  let lastY = -10;
  return side.map((slice,index)=>{
   const {anchor,bend,percentage,value,label,color} = slice;
   const y = Math.max(17,lastY+27,Math.min(bend.y,181-(side.length-1-index)*27));
   lastY = y;
   return `<g class="canvas-pie-callout">
    <polyline points="${anchor.x},${anchor.y} ${bend.x},${bend.y} ${edge},${y}"/>
    <circle cx="${anchor.x}" cy="${anchor.y}" r="2.2" fill="${color}"/>
    <text x="${labelX}" y="${y-1}" text-anchor="${right?'start':'end'}">${el(label)}</text>
    <text class="canvas-pie-value" x="${labelX}" y="${y+12}" text-anchor="${right?'start':'end'}">${el(percentage)} (${counts.format(value)})</text>
   </g>`;
  });
 }).join('');
 return `<svg class="canvas-csr-pie${compact?' is-compact':''}" viewBox="0 0 360 ${compact?150:200}" role="img" aria-label="${el(summary)}">
  <g class="canvas-pie-slices">${slices.map(slice=>slice.shape).join('')}</g>${labels}
 </svg>`;
}

function dashboardLearningDisclosure(id,title,scope,body) {
 const heading = `canvas-learning-${id}-title`;
 const open = dashboardLearningOpen.has(id) || (id==='hard' && !dashboardLearningClosed.has(id));
 return `<details class="canvas-learning-report" data-learning-disclosure="${id}"${open?' open':''}>
  <summary class="canvas-learning-toggle"><h2 class="canvas-learning-title" id="${heading}">${el(title)}<small>${el(scope)}</small></h2>
   <span class="canvas-learning-action" aria-hidden="true"><span class="canvas-learning-show">Tampilkan</span><span class="canvas-learning-hide">Sembunyikan</span></span>
  </summary>
  <div class="canvas-learning-body" role="region" aria-labelledby="${heading}">${body}</div>
 </details>`;
}

function dashboardNationalShortcuts() {
 const topics = ctp==='All CTPs'
  ? [['ask','ASK'],['ask-comparison','Distribusi & Dimensi'],['ask-ranking','Peringkat CSR'],['training','Training'],['bad-ticket','Bad Ticket']]
  : [['ask-comparison','Distribusi & Dimensi'],['ask-ranking','Peringkat CSR'],['training','Training'],['bad-ticket','Bad Ticket']];
 return `<section class="canvas-national-details" aria-labelledby="canvas-national-details-title">
   <h2 id="canvas-national-details-title">${ctp==='All CTPs'?'Rincian Nasional':'Pintasan Bagian'}</h2>
   <nav aria-label="${ctp==='All CTPs'?'Pintasan rincian Nasional':'Pintasan bagian dashboard'}">${topics.map(([key,label])=>
    `<button type="button" id="canvas-national-detail-${key}" class="canvas-link" data-dashboard-jump="${key}">${label}</button>`).join('')}</nav>
  </section>`;
}

function ctpExecutiveDashboard(agents, trial=false, map='') {
 const dimensions = ['Attitude','Skill','Knowledge'];
 const number = new Intl.NumberFormat('id-ID');
 const score = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 const fmt = (value,unit='')=>value==null ? 'Belum ada data' : score.format(value)+(unit==='%'?'%':unit?' '+unit:'');
 const count = ids=>new Set(ids).size;
 const reportMonth = (trial ? reportTo : reportFrom).slice(0,7);
 const [year,month] = reportMonth.split('-').map(Number);
 const iso = (year,month,day)=>new Date(Date.UTC(year,month,day)).toISOString().slice(0,10);
 const fullMonth = reportFrom.endsWith('-01') && reportTo===iso(year,month,0);
 const priorMonth = iso(year,month-2,1);
 const quarter = trial && dashboardTrialWindow==='quarter';
 const ytd = trial && dashboardTrialWindow==='ytd';
 const range = trial && !ytd && !quarter && reportFrom.slice(0,7)!==reportMonth;
 const multiMonth = ytd || range || quarter;
 const noComparison = ytd || range;
 const currentQ = Math.ceil(month/3);
 const prevQ = currentQ===1 ? 4 : currentQ-1;
 const prevQYear = currentQ===1 ? year-1 : year;
 const prevQFirstMonth = (prevQ-1)*3+1;
 const prevQMonthKeys = quarter ? Array.from({length:3},(_,i)=>iso(prevQYear,prevQFirstMonth-1+i,1).slice(0,7)) : [];
 const prevQFrom = quarter ? prevQMonthKeys[0]+'-01' : '';
 const prevQTo = quarter ? iso(prevQYear,prevQFirstMonth+2,0) : '';
 const currentQuarterLabel = `Q${currentQ} ${year}`;
 const previousQuarterLabel = `Q${prevQ} ${prevQYear}`;
 const aggregateAskSnapshots = snapshots => {
  const agg = {groups:{},areas:Object.create(null),passLocations:new Map(),parameters:{},tryout:{count:0,sum:0,high:0,mid:0,low:0}};
  let latestWithCsr = null, latestWithTalent = null;
  for (const data of snapshots) {
   if (!data) continue;
   if (data.csrCounts!=null) latestWithCsr = data;
   if (data.talentPool || data.quadrants) latestWithTalent = data;
   for (const key of Object.keys(agg.tryout)) agg.tryout[key] += data?.tryout?.[key] || 0;
   addDashboardAskParameters(agg.parameters,data?.parameters);
   for (const [key,group] of Object.entries(data?.groups || {})) {
    addDashboardAskMetrics(agg.groups[key] ||= emptyDashboardAskMetrics(),group);
   }
   for (const [name,metrics] of Object.entries(data?.areas || {})) {
    addDashboardAskMetrics(agg.areas[name] ||= emptyDashboardAskMetrics(),metrics);
   }
   for (const [key,metrics] of data?.passLocations || []) {
    if (!agg.passLocations.has(key)) agg.passLocations.set(key,emptyDashboardAskMetrics());
    const total = agg.passLocations.get(key);
    addDashboardAskMetrics(total,metrics);
    for (const name of metrics.regions || []) (total.regions ||= new Set()).add(name);
    const segments = total.segments ||= {};
    for (const [segment,group] of Object.entries(metrics.segments || {})) {
     addDashboardAskMetrics(segments[segment] ||= emptyDashboardAskMetrics(),group);
    }
   }
  }
  agg.csrCounts = latestWithCsr?.csrCounts || null;
  agg.activeRoster=[...new Set(snapshots.flatMap(data=>data?.activeRoster||[]))];
  agg.talentPool = latestWithTalent?.talentPool || null;
  agg.quadrants = latestWithTalent?.quadrants || null;
  return agg;
 };
 const lastAsk = trial || fullMonth ? dashboardAskSnapshot(localAskReport?.[reportMonth]) : null;
 const priorQuarterSnapshots = quarter ? prevQMonthKeys.map(key=>dashboardAskSnapshot(localAskReport?.[key])).filter(Boolean) : [];
 const previousAsk = quarter ? (priorQuarterSnapshots.length ? aggregateAskSnapshots(priorQuarterSnapshots) : null)
  : (trial || fullMonth ? dashboardAskSnapshot(localAskReport?.[priorMonth.slice(0,7)]) : null);
 const priorLabel = quarter ? previousQuarterLabel : new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'})
  .format(new Date(priorMonth+'T00:00:00Z'));
 const comparisonPeriod = quarter ? `Comparison Period: ${currentQuarterLabel} vs ${previousQuarterLabel} (QoQ)`
  : dashboardCompareMonths(reportMonth,priorMonth.slice(0,7));
 const priorShort = quarter ? `vs ${previousQuarterLabel}` : dashboardShortComparison(priorMonth.slice(0,7));
 const monthLabel = key=>new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'})
  .format(new Date(key+'-01T00:00:00Z'));
 const [hard,soft,acs,bad,tryout] = DASH_PROGRAMS;
 const learning = dashboardLearningReport();
 const trainingLocal = Boolean(learning?.training || learning?.status);
 const tryoutLocal = Boolean(learning?.tryout || learning?.status);
 const training = learning?.training || {};
 const practice = learning?.tryout || {};
 const loadingMessage = learning?.status==='loading' ? 'Memuat rekap lokal…' :
  learning?.status==='error' ? 'Rekap lokal tidak dapat dibaca.' : '';
 const programs = Object.fromEntries(DASH_PROGRAMS.map(program=>[program,dashboardProgramRows(agents,program)]));
 const programIds = new Set(Object.values(programs).flat().map(row=>row.agent_id));
 const programRoster = state.agents.filter(agent=>programIds.has(agent.id));
 const regularPairs = regularTrainingTestPairs(programRoster);
 const source = rows=>{
  const hasDemo = rows.some(row=>row.source==='Dummy program fixture');
  const hasSaved = rows.some(row=>row.source==='Saved activity');
  return hasDemo && hasSaved ? 'Aktivitas tersimpan dan program demo' : hasDemo ? 'Data program demo' : hasSaved ? 'Aktivitas tersimpan' : 'Belum ada catatan program';
 };
 const programCount = (keys, ids)=> {
  if (!ids && trainingLocal && keys[0]!==tryout) {
   const name = keys.length>1 ? 'regular' : {[hard]:'hard',[soft]:'soft',[acs]:'acs',[bad]:'bad'}[keys[0]];
   return training[name];
  }
  if (!ids && tryoutLocal && keys[0]===tryout) return practice.attempts || null;
  const rows = keys.flatMap(key=>programs[key]);
  return rows.length ? count(rows.filter(row=>!ids || ids.has(row.agent_id)).map(row=>row.agent_id)) : null;
 };
 const average = (pairs,key)=>pairs.length ? avg(pairs.map(pair=>Number(pair[key]))) : null;
 const pairAverage = (key)=>trainingLocal ? training[key==='pre'?'pairPre':'pairPost'] : average(regularPairs,key);
 const pairCount = trainingLocal ? training.pairs : regularPairs.length;
 const trainingNote = trainingLocal ? loadingMessage || (training.attendance
  ? `Rekap Training lokal · ${number.format(training.attendance)} kehadiran · ${number.format(training.sessions)} sesi`
  : 'Belum ada kehadiran Training dalam cakupan ini.') : source([...programs[hard],...programs[soft],...programs[acs],...programs[bad]]);
 const pairNote = loadingMessage || (pairCount
  ? `${number.format(pairCount)} pasangan tes dalam aktivitas yang sama`
  : 'Belum ada pasangan tes reguler dalam cakupan ini.');
 const askRates = (high,total)=>high.map(value=>total ? 100*value/total : null);
 const locationLabel = dashboardLocationLabel();
  const selectedUnitName = dashboardUnit ? (dashboardLocalUnit()?.[4] || (()=>{const agent=state.agents.find(item=>dashboardUnitKey(item)===dashboardUnit);return agent?dashboardUnitName(agent):''})()) : '';
 const [firstYear,firstMonth] = (ytd ? `${year}-01` : range||quarter ? reportFrom.slice(0,7) : reportMonth).split('-').map(Number);
 const trialMonths = trial ? Array.from({length:(year-firstYear)*12+month-firstMonth+1},(_,index)=>{
  const key = iso(firstYear,firstMonth-1+index,1).slice(0,7);
  return {key,data:key===reportMonth && !ytd ? lastAsk : dashboardAskSnapshot(localAskReport?.[key],ytd)};
 }) : [];
 const csrSnapshot = multiMonth ? trialMonths.findLast(({data})=>data?.csrCounts!=null)
  : {key:reportMonth,data:lastAsk};
 const csrMonth = csrSnapshot?.key || '';
 const csrSnapshotLabel = csrMonth ? monthLabel(csrMonth) : '';
 const localCsr = csrSnapshot?.data?.csrCounts;
 const priorCsr = previousAsk?.csrCounts;
 const latestDistribution = multiMonth ? trialMonths.findLast(({data})=>
  data && (ytd || Object.values(data.groups).some(group=>group.total))) : null;
 const distribution = trial ? null : dashboardAskDistribution(
  lastAsk?.talentPool,
  previousAsk?.talentPool,
  {
   period:monthLabel(reportMonth),
   priorPeriod:priorLabel,
   ytd:false,
   missing:!fullMonth ? 'Pilih satu bulan kalender penuh untuk melihat distribusi skor ASK.'
    : `Data Talent Pool belum tersedia untuk cakupan ${monthLabel(reportMonth)}.`,
  },
 );
 const totalCsr = counts=>counts ? Object.entries(counts).reduce((sum,[name,value])=>
  sum+(name==='GraPARI model belum tercatat'?0:value),0) : null;
 const workbook = trial ? aggregateAskSnapshots(trialMonths.map(({data})=>data))
  : fullMonth && locationLabel==='Nasional' && category==='All Categories' && !q ? localAskReport?.[reportMonth] : null;
 const workbookTotals = workbook ? dashboardAskTotals(Object.values(workbook.groups)) : null;
 const priorWorkbookTotals = previousAsk ? dashboardAskTotals(Object.values(previousAsk.groups || {})) : null;
 const total = multiMonth&&workbook?.activeRoster?.length ? workbook.activeRoster.length : workbookTotals ? workbookTotals.total : totalCsr(localCsr);
 const prior = multiMonth&&previousAsk?.activeRoster?.length ? previousAsk.activeRoster.length : priorWorkbookTotals ? priorWorkbookTotals.total : totalCsr(priorCsr);
 const difference = prior==null || total==null ? null : total-prior;
 const [direction, symbol, tone] = difference > 0 ? ['Naik','↑','positive']
  : difference < 0 ? ['Turun','↓','negative'] : ['Tetap','→','neutral'];
 const csrMonthComparison = difference==null ? '<p>Data pembanding belum tersedia</p>'
  : `<p class="ctp-csr-mom"><b class="ak-delta ${tone}"><span role="img" aria-label="${direction}">${symbol}</span> ${fmt(Math.abs(difference),'CSR')}</b>
     <span>${priorLabel}: ${fmt(prior,'CSR')}</span></p>`;
 const csrNote = multiMonth
  ? 'CSR unik masuk KPI pada bulan akhir periode'
  : `CSR dinilai · ${monthLabel(reportMonth)}`;
 const rosterAsk = workbook ? null : askStats(agents);
 const covered = workbookTotals ? workbookTotals.total : rosterAsk.n;
 const dashboardHigh = workbookTotals ? workbookTotals.high : rosterAsk.high.map(metric=>metric.count);
 const dashboardAsk = askRates(dashboardHigh,covered);
 const rosterSource = agents.some(isShowcaseAgent) ? 'Roster training · mencakup data demo' : 'Roster training';
 const askSource = workbook ? 'Workbook ASK lokal' : rosterSource;
 const monthsAvailable = trialMonths.filter(({data})=>Object.values(data?.groups || {}).some(group=>group.total)).length;
 const monthCoverage = `Data ${monthsAvailable}/${trialMonths.length} bulan`;
 const askCoverage = `${number.format(covered)} ${multiMonth?'penilaian CSR':'CSR dinilai'}${multiMonth?' · '+monthCoverage:''}`;
 const scoredTryout = programs[tryout].filter(row=>validAssessmentScore(row.score));
 const askTryout = (multiMonth ? trialMonths.map(({data})=>data) : [lastAsk]).reduce((total,snapshot)=>{
  for (const key of Object.keys(total)) total[key] += snapshot?.tryout?.[key] || 0;
  return total;
 },{count:0,sum:0,high:0,mid:0,low:0});
 const useAskTryout = askTryout.count>0;
 const nationalTryout = (multiMonth ? trialMonths.map(({key})=>localAskReport?.[key]) : [localAskReport?.[reportMonth]])
  .reduce((total,snapshot)=>{
   for (const group of Object.values(snapshot?.tryoutScores || {})) {
    total.count += group.count || 0;
    total.sum += group.sum || 0;
   }
   return total;
  },{count:0,sum:0});
 const nationalTryoutAverage = nationalTryout.count ? nationalTryout.sum/nationalTryout.count : null;
 const tryoutAverage = useAskTryout ? askTryout.sum/askTryout.count
  : tryoutLocal ? practice.score : average(scoredTryout,'score');
 const tryoutCoverage = (practice.coverage || []).map(coverage=>{
  const [month,week] = coverage.split(' ');
  return `${week} ${monthLabel(month)}`;
 }).join(', ');
 const tryoutNote = tryoutLocal ? loadingMessage || (practice.attempts
  ? `${tryoutCoverage} · Susulan · ${number.format(practice.attempts)} percobaan terisi`
  : 'Belum ada hasil Tryout lokal dalam cakupan ini.') : source(programs[tryout]);
 const askTryoutNote = `Workbook ASK · ${number.format(askTryout.count)} nilai TO`;
 const card = (title,body,foot='')=>`<article class="dw-card ctp-kpi"><h3>${title}</h3>${body}${foot?'<p>'+foot+'</p>':''}</article>`;
 const values = items=>`<dl class="ctp-kpi-values">${items.map(([label,value,unit])=>
  `<div><dt>${label}</dt><dd>${fmt(value,unit)}</dd></div>`).join('')}</dl>`;
 const programDetail = (label,tab,sub)=>`<button type="button" class="dw-link" data-dash-tab="${tab}"${sub?` data-dash-open-sub="${sub}"`:''}>${label}</button>`;
 const cards = [
  card(trial && (locationLabel!=='Nasional' || ctp!=='All CTPs') ? 'Total CSR' : 'Total CSR Nasional',total==null
   ? `<p><b>${trial?'Data CSR lokal belum tersedia untuk cakupan ini.':fullMonth?'Data CSR lokal belum tersedia untuk bulan ini.':'Pilih satu bulan kalender penuh untuk melihat total CSR.'}</b></p>`
   : `<strong class="ctp-kpi-number">${number.format(total)} <small>CSR</small></strong>
      ${csrMonthComparison}`,
   trial ? `Workbook ASK lokal · ${csrNote}` : 'Workbook ASK lokal · Semua CTP · CSR unik, termasuk skor yang belum lengkap'),
  card(locationLabel==='Nasional' && ctp==='All CTPs' ? 'High ASK Nasional' : 'High ASK',values(dimensions.map((label,i)=>[label,dashboardAsk[i],'%'])),
   `${askSource} · ${askCoverage} · High = skor minimal 80`),
  card('Training Hard Skill',values([['Peserta unik',programCount([hard]),'CSR']])+
   (trainingLocal?'':programDetail('Rincian training',2)),trainingLocal?trainingNote:source(programs[hard])),
  card('Tryout',values([[useAskTryout?'Nilai TO terisi':tryoutLocal?'Percobaan terisi':'Peserta',
   useAskTryout?askTryout.count:programCount([tryout]),useAskTryout||tryoutLocal?'':'peserta'],
   [tryoutLocal&&!useAskTryout?'Rata-rata akurasi':'Rata-rata nilai',tryoutAverage,'/ 100']])+
   (useAskTryout||tryoutLocal?'':programDetail('Rincian Tryout',4,tryout)),useAskTryout?askTryoutNote:tryoutNote),
  card('Training Reguler',values([['Peserta unik',programCount([acs,bad]),'peserta'],['ACS Booster',programCount([acs]),'peserta'],['Bad Ticket',programCount([bad]),'peserta']])+
   (trainingLocal?'':programDetail('Rincian training reguler',3)),trainingLocal?trainingNote:source([...programs[acs],...programs[bad]])),
  card('Pre-test & Post-test Reguler',values([['Pre-test',pairAverage('pre'),'/ 100'],['Post-test',pairAverage('post'),'/ 100']]),pairNote),
 ];
 const cohortDefinitions = [
  ['GraPARI · MOMO','Walk In Mitra',agent=>agent.ctp==='GraPARI' && askSegment(agent)==='MOMO'],
  ['GraPARI · TOMO','Walk In TOMO',agent=>agent.ctp==='GraPARI' && askSegment(agent)==='TOMO'],
  ['Call Center','Call In',agent=>agent.ctp==='Contact Center'],
  ['E-Care','E-Care',agent=>agent.ctp==='E-Care'],
 ];
 if (trial && ctp!=='All CTPs') {
  const allowed = LOCAL_ASK_CHANNELS[dashboardChannelLabel()] || [];
  cohortDefinitions.splice(0,cohortDefinitions.length,...cohortDefinitions.filter(([,key])=>allowed.includes(key)));
 }
 const cohorts = cohortDefinitions.map(([label,key,matches])=>{
  const rows = agents.filter(matches);
  const programAgentIds = new Set(programRoster.filter(matches).map(agent=>agent.id));
  const group = workbook?.groups[key];
  const scopedAsk = workbook ? null : askStats(rows);
  return {
   label,
   programAgentIds,
   ask: workbook ? (group ? askRates(group.high,group.total) : null) : scopedAsk.high.map(metric=>metric.rate),
   askTotal: workbook ? group?.total : scopedAsk.n,
   pairs: regularPairs.filter(pair=>programAgentIds.has(pair.agentId)),
  };
 });
 const compare = (title,note,groups,metrics,unit,max)=>dashCard(title,note,`<div class="ctp-bars">${groups.map(group=>{
  const rows = metrics.map(([label,read],index)=>{
   const value = read(group);
   return value==null ? '' : `<div class="ctp-bar-row"><span>${label}</span><span class="ctp-bar-track" aria-hidden="true">
    <i class="ctp-bar-fill tone-${index}" style="width:${100*value/max}%"></i>
   </span><b>${fmt(value,unit)}</b></div>`;
  }).join('');
  return `<div class="ctp-bar-group"><h4>${el(group.label)}</h4>${rows || '<p>Belum ada data untuk kelompok ini.</p>'}</div>`;
 }).join('')}</div>`);
 const csrGroups = cohortDefinitions.filter(([,key])=>key)
  .map(([label,key])=>({label,value:workbook ? (workbook.groups?.[key]?.total || 0) : localCsr?.[key]}));
 const singleCsrChannel = trial && ['Contact Center','E-Care'].includes(ctp);
 const csrTitle = singleCsrChannel ? 'Jumlah CSR · '+dashboardChannelLabel() : 'CSR per CTP';
 const csrAmount = value=>Number.isFinite(value)?`${number.format(value)} <small>CSR</small>`:'<small>Data belum tersedia</small>';
 const includedSiteCounts = {};
 if (singleCsrChannel && workbook?.passLocations) {
  for (const [key, metrics] of workbook.passLocations) {
   const parts = JSON.parse(key);
   if (parts.length===3 && metrics?.total) {
    const label = dashboardAskSiteLabel(parts[2],'');
    includedSiteCounts[label] = (includedSiteCounts[label] || 0) + metrics.total;
   }
  }
 }
 const siteEntries = singleCsrChannel ? Object.entries(
  Object.keys(includedSiteCounts).length ? includedSiteCounts : (csrSnapshot?.data?.csrSites || {})
 ).sort(([a],[b])=>a.localeCompare(b,'id',{numeric:true})) : [];
 const siteColors = ctp==='E-Care'
  ? ['var(--canvas-ecare-blue)','#60a5fa']
  : ['var(--canvas-contact-center-green)','#52b788'];
 const showSiteTrend = singleCsrChannel && (Boolean(dashboardUnit) || siteEntries.length<=1);
 const siteTrendRows = showSiteTrend ? Array.from({length:6},(_,index)=>{
  const key=iso(year,month-6+index,1).slice(0,7);
  const snapshot=dashboardAskSnapshot(localAskReport?.[key]);
  const metrics=snapshot ? dashboardAskTotals(Object.values(snapshot.groups || {})) : null;
  return {key,total:metrics?.total || null,average:metrics?.total ? dashboardAskAverage(metrics) : null};
 }) : [];
 const siteTrend = `<div class="canvas-site-trend${ctp==='E-Care'?' is-ecare':''}" aria-label="Tren bulanan CSR dan rata-rata ASK">
  <div class="canvas-site-trend-head"><span>Bulan</span><span>Rata-rata ASK /100</span><span>CSR dinilai</span></div>
  ${siteTrendRows.map(row=>`<div class="canvas-site-trend-row">
   <span>${el(new Intl.DateTimeFormat('id-ID',{month:'short',year:'2-digit',timeZone:'UTC'}).format(new Date(row.key+'-01T00:00:00Z')))}</span>
   <span class="canvas-site-trend-score"><i style="width:${Math.max(0,Math.min(100,row.average || 0))}%"></i><strong>${row.average==null?'—':score.format(row.average)}</strong></span>
   <strong>${row.total==null?'—':number.format(row.total)}</strong>
  </div>`).join('')}
  <p>Skor dan jumlah mengikuti filter lokasi saat ini. Tanda — berarti belum ada penilaian valid pada bulan itu.</p>
 </div>`;
 const csrMom = !noComparison && Number.isFinite(difference)
  ? `<p class="canvas-csr-pie-mom"><b class="ak-delta ${tone}" aria-label="${direction} ${fmt(Math.abs(difference),'CSR')}">${symbol} ${fmt(Math.abs(difference),'CSR')}</b> ${el(priorShort)}</p>` : '';
 const csrBreakdown = showSiteTrend ? siteTrend : singleCsrChannel ? (siteEntries.length
  ? `${dashboardCsrPie(siteEntries.map(([label,value],index)=>({label,value,color:siteColors[index % siteColors.length]})))}${csrMom}`
  : `<div class="canvas-csr-count">
  <dl>
   <div><dt>${quarter?el(currentQuarterLabel):multiMonth?'Posisi terakhir':el(monthLabel(reportMonth))}</dt><dd>${csrAmount(total)}</dd></div>
   ${noComparison?'':`<div><dt>${el(priorLabel)}</dt><dd>${csrAmount(prior)}</dd></div>`}
  </dl>
  ${csrMom}
 </div>`) : dashboardCsrPie(csrGroups);
 const csrChart = dashCard(showSiteTrend?'Tren CSR & ASK':singleCsrChannel?el(csrTitle):'Total CSR per CTP',
  showSiteTrend?'6 bulan terakhir · mengikuti filter lokasi':trial?`${csrNote} · hanya CSR dengan skor ASK valid.`:'Cakupan nasional, hanya CSR dengan skor ASK valid.',
  csrBreakdown);
 const askChart = compare('High ASK per CTP',`${askSource} · Persentase CSR dengan skor minimal 80.`,
  cohorts.filter(group=>!workbook || group.ask).map(group=>({
   ...group,label:group.askTotal ? `${group.label} · ${number.format(group.askTotal)} CSR` : group.label,
  })),
  dimensions.map((label,i)=>[label,group=>group.ask?.[i]]),'%',100);
 const programMetrics = [['Hard Skill',[hard]],['Tryout',[tryout]],['Training Reguler',[acs,bad]]];
 const localMetrics = [['Hard Skill','hard'],['Training Reguler','regular']];
 const learningGroups = learning?.groups || [];
 const trainingChart = trainingLocal
  ? compare('Peserta training per CTP','CSR unik per kategori. Satu sesi dapat masuk kategori Hard Skill dan Training Reguler.',
    learningGroups.filter(group=>group.training.attendance),localMetrics.map(([label,key])=>[label,group=>group.training[key]]),
    'CSR',Math.max(1,...learningGroups.flatMap(group=>localMetrics.map(([,key])=>group.training[key] || 0))))
  : compare('Peserta training dan Tryout per CTP',`Peserta unik per program · ${source(Object.values(programs).flat())}.`,
  cohorts,programMetrics.map(([label,keys])=>[label,group=>group.programAgentIds.size?programCount(keys,group.programAgentIds):null]),
  'peserta',Math.max(1,...cohorts.map(group=>group.programAgentIds.size)));
 const testTitle = 'Nilai pre-test dan post-test reguler per CTP';
 const testChart = pairCount
  ? compare(testTitle,'Rata-rata nilai dari pasangan tes di aktivitas reguler yang sama.',trainingLocal
     ? learningGroups.filter(group=>group.training.pairs) : cohorts,[['Pre-test',group=>trainingLocal
      ? group.training.pairPre : average(group.pairs,'pre')],['Post-test',group=>trainingLocal
      ? group.training.pairPost : average(group.pairs,'post')]],'/ 100',100)
  : dashCard(testTitle,'Rata-rata nilai dari pasangan tes di aktivitas reguler yang sama.',`<p>${pairNote}</p>`);
 const tryoutDetail = practice.attempts ? dashCard('Tryout per level',
  `${tryoutNote} · Nilai dari kolom Accuracy.`,dashTable(practice.levels.map(level=>({
   Level:level.level,'Percobaan terisi':number.format(level.attempts),'Rata-rata akurasi':fmt(level.score,'/ 100'),
  })),['Level','Percobaan terisi','Rata-rata akurasi'])+(practice.unmapped
   ? `<p>${number.format(practice.unmapped)} percobaan belum terpetakan ke CTP.</p>` : ''))+
  compare('Rata-rata akurasi Tryout per CTP','Percobaan terisi per CTP.',
   learningGroups.filter(group=>group.tryout.attempts).map(group=>({
    ...group,label:`${group.label} · ${number.format(group.tryout.attempts)} percobaan`,
   })),[['Akurasi',group=>group.tryout.score]],'/ 100',100) : '';
 if (trial) {
  const trendChannels = Object.entries(LOCAL_ASK_CHANNELS).filter(([label])=>ctp==='All CTPs'||label===dashboardChannelLabel());
  const trendRows = trialMonths.map(({key,data})=>({
   label:monthLabel(key),
   total:dashboardAskTotals(Object.values(data?.groups || {})).total,
   values:trendChannels.map(([,segments])=>dashboardAskAverage(dashboardAskTotals(segments.map(segment=>data?.groups[segment])))),
  }));
  const latest = multiMonth ? latestDistribution?.data : lastAsk;
  const hasQuadrants = Object.values(latest?.quadrants || {}).some(count=>count>0);
  const previous = dashboardAskTotals(Object.values(previousAsk?.groups || {}));
  const detailsButton = (id,label)=>`<button type="button" class="canvas-link" data-canvas-dialog="${id}" aria-haspopup="dialog">${label}</button>`;
  const averageAsk = dashboardAskAverage(workbookTotals);
  const priorAsk = dashboardAskAverage(previous);
  const priorTraining = noComparison ? null : withPreviousPeriod(()=>{
   reportFrom = quarter ? prevQFrom : priorMonth;
   reportTo = quarter ? prevQTo : iso(year,month-1,0);
   const priorAgents = filtered();
   const priorPrograms = Object.fromEntries(DASH_PROGRAMS.map(key=>[key,dashboardProgramRows(priorAgents,key)]));
   const ids = new Set(Object.values(priorPrograms).flat().map(row=>row.agent_id));
   return {programs:priorPrograms,pairs:regularTrainingTestPairs(state.agents.filter(agent=>ids.has(agent.id)))};
  });
  const mom = (value,previous,unit='',options)=>{
   if (noComparison || !Number.isFinite(value)) return '';
   const movement = dashboardMoMChange(value,previous,options);
   if (!movement) return '<span class="canvas-kpi-mom">Pembanding belum tersedia</span>';
   const change = fmt(movement.amount,unit);
   const priorText = Number.isFinite(previous) ? ` (${score.format(previous)})` : '';
   return `<span class="canvas-kpi-mom" title="${el(priorLabel)} · ${fmt(previous)}"><b class="dashboard-mom-value ${movement.tone}" aria-label="${movement.direction} ${change}">${movement.symbol} ${change}</b><span>${el(priorShort)}${priorText}</span></span>`;
  };
  const datedComparison = (current,previous,unit='')=>!noComparison && Number.isFinite(current) && Number.isFinite(previous)
   ? `<p>Pembanding ${priorLabel} · ${fmt(previous,unit)}</p>` : '';
  const momColor = (value,prior,options)=>{
   const movement = noComparison ? null : dashboardMoMChange(value,prior,options);
   return movement?.tone ? ` dashboard-mom-value ${movement.tone}` : '';
  };
  const headline = (value,unit='',prior,options)=>Number.isFinite(value)
   ? `<strong class="canvas-kpi-value${momColor(value,prior,options)}">${score.format(value)}${unit?` <small>${unit}</small>`:''}</strong>`
   : '<strong class="canvas-kpi-value is-unavailable">Data belum tersedia</strong>';
  const priorAskTryout = previousAsk?.tryout;
  const priorTryoutAverage = useAskTryout ? (priorAskTryout?.count ? priorAskTryout.sum/priorAskTryout.count : null)
   : tryoutLocal ? learning?.priorTryout?.score
   : average((priorTraining?.programs[tryout] || []).filter(row=>validAssessmentScore(row.score)),'score');
  const pairedPre = pairAverage('pre') ?? null;
  const pairedPost = pairAverage('post') ?? null;
  // Match the difference between the two one-decimal scores shown on the dashboard.
  const testGain = (pre,post)=> (Math.round(post*10)-Math.round(pre*10))/10;
  const pairedGain = Number.isFinite(pairedPre) && Number.isFinite(pairedPost) ? testGain(pairedPre,pairedPost) : null;
  const pairedCountNote = pairCount ? `${number.format(pairCount)} pasangan tes` : '';
  const pairedComparisons = noComparison || pairedGain==null ? '' : `<p>Pembanding ${priorLabel}</p><dl class="canvas-kpi-test-comparisons">${[
   ['Pre-test','pre','pairPre'],['Post-test','post','pairPost'],
  ].map(([label,key,summaryKey])=>{
   const previous = trainingLocal ? learning?.priorTraining?.[summaryKey] : average(priorTraining?.pairs || [],key);
   return `<div><dt>${label}</dt><dd>${Number.isFinite(previous)?score.format(previous):'Data belum tersedia'}</dd></div>`;
  }).join('')}</dl>`;
  const [gainSymbol,gainTone,gainDirection] = pairedGain>0 ? ['▲',' is-up','Naik'] : pairedGain<0 ? ['▼',' is-down','Turun'] : ['→','','Tetap'];
  const pairedKpi = pairedGain==null ? headline(null) : `<span class="canvas-kpi-score-flow" aria-label="Pre-test ${score.format(pairedPre)}, post-test ${score.format(pairedPost)}">
   <span><small>Pre-test</small>${headline(pairedPre)}</span><span aria-hidden="true">→</span><span><small>Post-test</small>${headline(pairedPost,'/100')}</span></span>
   <span class="canvas-kpi-mom"><strong class="canvas-kpi-test-gain${gainTone}" aria-label="${gainDirection} ${fmt(Math.abs(pairedGain),'pts')}">${gainSymbol} ${fmt(Math.abs(pairedGain),'pts')}</strong><span>Selisih pre–post</span></span>`;
  const icon = path=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
  const chevron = `<svg class="canvas-kpi-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
   stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4"/></svg>`;
  const kpi = (id,title,symbol,body,note,detail)=>`<details class="canvas-kpi" data-kpi="${id}"${dashboardOpenKpis.has(id)?' open':''}>
   <summary class="canvas-kpi-summary" id="canvas-kpi-summary-${id}"><span class="canvas-kpi-head"><span class="canvas-kpi-icon">${symbol}</span>
    <span class="canvas-kpi-title">${title}</span>${chevron}</span>
    <span class="canvas-kpi-body">${body}</span>${note?`<span class="canvas-kpi-note">${note}</span>`:''}
   </summary><div class="canvas-kpi-details">${detail}</div>
  </details>`;
  const hardTotal = programCount([hard]);
  const regularTotal = programCount([acs,bad]);
  const priorHardRows = priorTraining?.programs[hard];
  const priorHard = trainingLocal ? learning?.priorTraining?.hard : priorHardRows?.length ? count(priorHardRows.map(row=>row.agent_id)) : null;
  const hardCoverage = training.hardAttendance ? `${number.format(training.hardAttendance)} kehadiran · ${number.format(training.hardSessions)} sesi Hard Skill` : '';
  const hardSkillParticipantTone = {lowerIsBetter:true};
  const csrCoverageNote = covered!=null ? `${number.format(covered)} CSR dinilai · hanya skor ASK valid` : '';
  const tryoutScoped = ctp!=='All CTPs' || locationLabel!=='Nasional';
  const tryoutDisplay = tryoutScoped ? tryoutAverage : (nationalTryoutAverage ?? tryoutAverage);
  const tryoutPrior = !noComparison && Number.isFinite(priorTryoutAverage) ? priorTryoutAverage : null;
  const tryoutCount = tryoutScoped
   ? (useAskTryout ? askTryout.count : (tryoutLocal ? practice.attempts : scoredTryout.length))
   : (nationalTryout.count || (useAskTryout ? askTryout.count : 0));
  const tryoutBenchmark = tryoutScoped && Number.isFinite(nationalTryoutAverage)
   ? `Benchmark nasional: ${score.format(nationalTryoutAverage)}/100`
   : '';
  const tryoutKpiNote = [
   tryoutCount ? `${number.format(tryoutCount)} nilai TO` : '',
   tryoutBenchmark || (!multiMonth ? monthLabel(reportMonth) : ''),
  ].filter(Boolean).join(' · ');
  const pairDetails = Array.isArray(learning?.testBreakdown?.pairDetails) ? learning.testBreakdown.pairDetails : [];
  const passTotal = pairDetails.length;
  const passCount = pairDetails.filter(row=>Number(row.post)>=80).length;
  const passRate = passTotal ? (100*passCount/passTotal) : null;
  const dropCount = pairDetails.filter(row=>row.movement==='turun').length;
  const passKpiNote = passTotal ? `${number.format(passCount)} dari ${number.format(passTotal)} peserta ≥80` : 'Mengikuti pasangan tes reguler';
  const kpis = [
   kpi('csr',locationLabel==='Nasional'&&ctp==='All CTPs'?'Total CSR Nasional':'Total CSR',
    icon(DASHBOARD_CSR_ICON_PATH),
    headline(total,'CSR')+mom(total,prior,'CSR'),csrCoverageNote,
    `<p>Workbook ASK lokal · ${el(csrNote)}</p><p>Hanya menghitung CSR dengan skor ASK lengkap dan valid (tidak termasuk Non Kuadran / belum lengkap).</p>${datedComparison(total,prior,'CSR')}`),
   kpi('ask','Rata-rata ASK',icon('M3 4v16h18M6 15l4-4 4 2 5-6m-4 0h4v4'),
    headline(averageAsk,'/100',priorAsk)+mom(averageAsk,priorAsk,'poin'),`Skor berbobot · ${askCoverage}`,
    `<p>Workbook ASK lokal · Attitude 40%, Skill 30%, Knowledge 30%</p>${datedComparison(averageAsk,priorAsk,'/100')}`),
   kpi('skills','Peserta Training Hard Skill',icon('M14 6a4 4 0 0 0-5 5.5l-5.5 5.6a2.4 2.4 0 0 0 3.4 3.4l5.6-5.5A4 4 0 0 0 18 10l-2 2-3-3 2-2Z'),
    headline(hardTotal,'CSR',priorHard,hardSkillParticipantTone)+mom(hardTotal,priorHard,'CSR',hardSkillParticipantTone),'Peserta unik · Penurunan = remedial berkurang',
    `<p>${trainingLocal?loadingMessage || 'Workbook Training lokal':source(programs[hard])}${hardCoverage?' · '+hardCoverage:''}</p><p>Penurunan jumlah peserta menandakan berkurangnya kebutuhan remedial atau eskalasi.</p>${datedComparison(hardTotal,priorHard,'CSR')}`),
   kpi('tryout',tryoutScoped?'Rata-rata Tryout':'Rata-rata Tryout Nasional',icon('M9 4H5v17h14V4h-4m-6-1h6v4H9zM8 14l2.5 2.5L16 11'),
    headline(tryoutDisplay,'/100',tryoutPrior)+mom(tryoutDisplay,tryoutPrior,'pts'),
    tryoutKpiNote ? `Workbook ASK · ${tryoutKpiNote}` : '',
    `<p>${tryoutScoped?'Rata-rata nilai TO terisi untuk cakupan filter ini.':'Rata-rata seluruh nilai TO terisi secara nasional pada periode ini.'}</p>${tryoutBenchmark?`<p>${tryoutBenchmark}</p>`:''}${datedComparison(tryoutDisplay,tryoutPrior,'/100')}`),
   kpi('tests','Pre-test &amp; Post-test Reguler',icon('M3 7h17m-4-4 4 4-4 4m5 6H4m4-4-4 4 4 4'),
    pairedKpi,pairedCountNote,`<p>${pairNote}</p>${pairedComparisons}`),
   kpi('passrate','Kelulusan Post-test (≥80)',icon('M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'),
    headline(passRate,'%'),passKpiNote,
    `<p>Persentase peserta evaluasi reguler yang mencapai ambang skor target 80 pada post-test.</p>${dropCount?`<p>${number.format(dropCount)} peserta mengalami penurunan skor dari pre-test ke post-test.</p>`:''}`),
  ];
  const channelTrend = ytd ? askMonthlyTrend(trendRows,`Jan–${monthLabel(reportMonth)}`,trendChannels.map(([label])=>label),{
     heading:'Tren ASK per Channel',
     description:'Rata-rata skor ASK berbobot dari 100 per bulan.',
     score:true,
    }) : '';
  const talentPool = latest?.talentPool;
  const distributionPeriod = latestDistribution ? (ytd?'Penilaian terakhir per CSR · s.d. ':'Bulan terakhir dengan penilaian · ')+monthLabel(latestDistribution.key) : '';
  const askPeriod = dashboardTrialPeriodLabel();
  const scopeParts = [ctp==='All CTPs'?'':dashboardChannelLabel(),locationLabel].filter(Boolean);
  const askScopeLabel = [...scopeParts,askPeriod].join(' · ');
  const detailScope = range&&latestDistribution ? [...scopeParts,monthLabel(latestDistribution.key)].join(' · ') : askScopeLabel;
  const rankingLimit = 5;
  const rankBottomByCtp = !dashboardUnit;
  const rankingLevel = dashboardUnit ? 'Unit' : 'CTP';
  const shortUnitRanking = Boolean(dashboardUnit && covered<=rankingLimit);
  const hasMap = DASH_CHANNELS.some(channel=>channel.value===ctp && channel.mapView) && dashboardHasLocalMap();
  const selectedMapUnit = hasMap ? dashboardLocalUnit() : null;
  const mapDistribution = selectedMapUnit ? `<section class="canvas-map-distribution canvas-ask-overview" aria-labelledby="dashboard-map-distribution-title">
   <header class="canvas-map-distribution-head">
    <h2 id="dashboard-map-distribution-title" tabindex="-1">Distribusi ASK · ${el(selectedMapUnit[4])}</h2>
    <p>${[...selectedMapUnit.slice(0,3),noComparison?askPeriod:comparisonPeriod].filter(Boolean).map(el).join(' · ')}</p>
   </header>
   <div class="canvas-map-distribution-body">
    <dl class="canvas-map-metrics">
     <div><dt>Total CSR${multiMonth && csrSnapshotLabel?' · '+el(csrSnapshotLabel):''}</dt><dd>${total==null?'—':number.format(total)}</dd>
      ${mom(total,prior,'CSR')}</div>
     <div><dt>Rata-rata ASK</dt><dd class="${momColor(averageAsk,priorAsk).trim()}">${averageAsk==null?'—':`${score.format(averageAsk)} <small>/100</small>`}</dd>
      ${mom(averageAsk,priorAsk,'pts')}</div>
     <div><dt>${multiMonth?'Penilaian CSR':'CSR dinilai'}</dt><dd>${number.format(covered)}</dd></div>
    </dl>
    ${dashboardAskOverviewDistribution(talentPool,previousAsk?.talentPool,{multiMonth:noComparison,comparisonPeriod,priorShort,distributionPeriod,panelClass:'canvas-map-score-distribution'})}
   </div>
  </section>`:'';
  const analysisScale = (suffix='')=>`<div class="canvas-analysis-scale" aria-hidden="true"><span>0${suffix}</span><span>50${suffix}</span><span>100${suffix}</span></div>`;
  const nationalAsk = ctp==='All CTPs' && locationLabel==='Nasional';
  const priorSummaryAsk = !noComparison
   ? dashboardAskTotals(Object.values(previousAsk?.groups || {})) : null;
  const csrOverview = `<article class="canvas-panel canvas-ctp"><header><h3>${showSiteTrend?'Tren CSR &amp; ASK':el(csrTitle)}</h3>${detailsButton('canvas-ctp-detail',singleCsrChannel?'Rincian CSR':'Rincian CTP')}</header><div class="canvas-ask-panel-body">
    <p>${el(showSiteTrend?'6 bulan terakhir · mengikuti filter lokasi':singleCsrChannel&&!multiMonth?'CSR unik · Perbandingan bulanan':csrNote)}</p>
    ${csrBreakdown}
   </div></article>`;
  const grapariAreaCsrCard = `<article class="canvas-panel canvas-ask-area-csr">
   <header><h3>Total CSR &amp; Komposisi CTP</h3>${detailsButton('canvas-ctp-detail','Rincian CTP')}</header>
   <div class="canvas-ask-area-csr-content canvas-ask-panel-body">
    <div class="canvas-ask-area-csr-total"><strong>${total==null?'—':number.format(total)} <small>CSR</small></strong>
     ${mom(total,prior,'CSR')}<p>Hanya skor ASK valid</p></div>
    <div class="canvas-ask-area-csr-breakdown">${dashboardCsrPie(csrGroups,{compact:true})}</div>
   </div>
  </article>`;
  const contactSingleSiteLayout = singleCsrChannel && Boolean(dashboardUnit);
  const contactCsrCard = contactSingleSiteLayout ? `<article class="canvas-panel canvas-ask-area-csr canvas-ask-contact-csr">
   <header><h3>${dashboardChannelIcon(DASHBOARD_CSR_ICON_PATH)}Total CSR</h3>${detailsButton('canvas-ctp-detail','Rincian CSR')}</header>
   <div class="canvas-ask-area-csr-content canvas-ask-panel-body">
    <div class="canvas-ask-area-csr-total"><strong>${total==null?'—':number.format(total)} <small>CSR</small></strong>
     ${mom(total,prior,'CSR')}<p>Hanya skor ASK valid</p></div>
   </div>
  </article>` : '';
  const highLowOverview = `<article class="canvas-panel canvas-ask${nationalAsk?' is-national':''}"><header><h3>High &amp; Low ASK${nationalAsk?' Nasional':''}</h3><button type="button" class="canvas-link" data-dashboard-ask-detail>Laporan ASK</button></header><div class="canvas-ask-panel-body">
    <p>${askCoverage} · High ≥80 · Low &lt;80</p>
    ${covered?`<p>Pilih angka High atau Low untuk melihat nama CSR.</p>
    ${priorSummaryAsk?.total?`<p class="canvas-pass-marker-key"><i aria-hidden="true"></i> Garis putih menandai persentase High ${el(priorLabel)}.</p>`:''}
    <ul class="canvas-ask-summary-grid">${dimensions.map((label,i)=>{
     const rate = dashboardAsk[i];
     const low = 100-rate;
     const highCount = dashboardHigh[i];
     const countUnit = multiMonth?'penilaian':'CSR';
     const priorRate = priorSummaryAsk?.total ? 100*priorSummaryAsk.high[i]/priorSummaryAsk.total : null;
     return `<li class="canvas-ask-summary-metric">
      <h4>High ${el(label)}</h4>
      <button type="button" class="canvas-ask-summary-value" ${dashboardAskNamesAttributes(label,'high',`High ${label}`)}
       aria-label="High ${el(label)} ${fmt(rate,'%')}, ${number.format(highCount)} ${countUnit}">
       <strong>${fmt(rate,'%')}</strong><span>${number.format(highCount)} ${countUnit}</span>
      </button>
      <span class="canvas-ask-stacked-track" aria-hidden="true"><i style="width:${rate}%"></i>${priorRate===null?'':`<b class="canvas-pass-national-marker" style="left:clamp(2px,${priorRate}%,calc(100% - 2px))"></b>`}</span>
      <button type="button" class="canvas-ask-summary-low" ${dashboardAskNamesAttributes(label,'low',`Low ${label}`)}>Low <strong>${fmt(low,'%')}</strong><span>${number.format(covered-highCount)} ${countUnit}</span></button>
      ${priorSummaryAsk?`<div class="canvas-ask-national-mom">${priorRate===null?'Pembanding belum tersedia':`<span title="${el(priorLabel)}">${el(priorShort)} <b>${fmt(priorRate,'%')}</b></span>${dashboardAskNationalDelta(rate,priorRate,Boolean(dashboardUnit))}`}</div>`:''}
     </li>`;
    }).join('')}</ul>`:'<p>Data belum tersedia</p>'}
   </div></article>`;
  const segmentDetails = `${dashboardAskSegmentPass(workbook.groups,{
   dimensions,period:askPeriod,multiMonth:noComparison,locations:workbook.passLocations,national:nationalAsk,singleUnit:Boolean(dashboardUnit),
   previousGroups:previousAsk?.groups,priorPeriod:priorLabel,priorShort,comparisonPeriod,
  })}
  ${dashboardAskPassDetails(workbook.passLocations,previousAsk?.passLocations,{
   dimensions,scope:locationLabel,period:askPeriod,priorPeriod:priorLabel,multiMonth:noComparison,currentMonth:quarter?currentQuarterLabel:reportMonth,priorMonth:quarter?previousQuarterLabel:priorMonth.slice(0,7),comparisonPeriod,
   selectedUnitName,
   monthly:[...(!multiMonth && previousAsk?.passLocations?[{key:priorMonth.slice(0,7),locations:previousAsk.passLocations}]:[]),
    ...(trialMonths.length?trialMonths.map(({key,data})=>({key,locations:data?.passLocations})):[{key:reportMonth,locations:lastAsk?.passLocations || workbook.passLocations}])],
  })}`;
  const {report:askReport,executive:executiveSummaryPanel} = dashboardAskReport({
   scope:locationLabel,
   channel:ctp==='All CTPs' ? 'All CTP' : dashboardChannelLabel(),
   period:askPeriod,
   priorPeriod:priorLabel,
   priorShort,
   comparisonPeriod,
   ytd,
   range,
   detailMonth:range ? latestDistribution?.key : '',
   detailScope,
   useAugustReference:!multiMonth && reportMonth==='2026-08' && !dashboardUnit &&
    region==='All Regions' && area==='All Areas',
   coverage:monthCoverage,
   current:workbook,
   previous:previousAsk,
   dimensions,
   talentPool,
   distributionPeriod,
   csrOverview,
   grapariAreaCsrCard,
   contactCsrCard,
   highLowOverview,
   grapariAreaLayout:Boolean(dashboardSingleGraPARIArea()),
   contactLayout:contactSingleSiteLayout,
   singleUnit:Boolean(dashboardUnit),
   selectedUnitName,
   segmentDetails,
   channelTrend,
   quadrants:dashboardAskQuadrants(latest?.quadrants,previousAsk?.quadrants,{
    scope:detailScope,comparisonPeriod,priorPeriod:priorLabel,priorShort,ytd,multiMonth:noComparison,dimensions,bySegment:latest?.quadrantSegments,
   }),
   askKpiCards:[kpis[0],kpis[1]].join(''),
   askKpiItems:[kpis[0],kpis[1]],
   ranking:`<section class="canvas-panel canvas-ask-rankings${dashboardUnit?' is-unit':''}" aria-labelledby="canvas-ask-ranking-title">
    <div class="canvas-ask-section-heading"><h3 id="canvas-ask-ranking-title" tabindex="-1">${shortUnitRanking?'Peringkat ASK per Unit':`Top &amp; Bottom ${rankingLimit} ASK per ${rankingLevel}`}</h3>
     <p>${el(askScopeLabel)} · ${number.format(covered)} CSR dinilai · AVG Skor Akhir 3 bulan terakhir (lengkap 3 bulan)</p></div>
    <div class="canvas-ask-rank-result"${covered?` data-ask-ranking="${rankingLimit}"`:''}${rankBottomByCtp?' data-ask-ranking-bottom="ctp"':''}${shortUnitRanking?' data-ask-ranking-small="true"':''}${!multiMonth?` data-ask-ranking-prior="${el(priorLabel)}" data-ask-ranking-prior-short="${el(priorShort)}"`:''} aria-live="polite"><p>${covered?'<span class="luna-loading"><span class="luna-spinner" aria-hidden="true"></span><span>Memuat peringkat ASK…</span></span>':'Belum ada skor ASK untuk cakupan ini.'}</p></div>
    <details class="canvas-ask-inline-list canvas-ask-roster" data-ask-roster aria-label="Daftar semua CSR">
     <summary>Daftar Semua CSR <span>Buka / tutup daftar</span></summary>
     <p>Semua CSR dengan skor ASK valid dalam cakupan filter.</p>
     ${dashboardAskListControls(true)}
    </details>
   </section>`,
  });
  const nationalMap = ctp==='All CTPs' && dashboardHasLocalMap() ? dashboardNationalMapPanel(csrMonth || reportMonth,askPeriod) : '';
  const trainingExecKey = `training:${ctp}`;
  const trainingDelta = !noComparison && Number.isFinite(hardTotal) && Number.isFinite(priorHard) ? hardTotal - priorHard : null;
  const trainingDeltaText = trainingDelta==null ? '' : trainingDelta===0 ? `Sama dibanding ${priorLabel}.` : `${trainingDelta<0?'Turun':'Naik'} ${number.format(Math.abs(trainingDelta))} CSR dibanding ${priorLabel}.`;
  dashboardTrainingExecContext = {
   hardTotal, hardCoverage, trainingDelta, trainingDeltaText,
   pairedPre, pairedPost, pairedGain, pairNote, passRate, passCount, passTotal, dropCount,
   tryoutDisplay, tryoutScoped, channelLabel: dashboardChannelLabel(),
   learningGroups, practice,
  };
  const cachedHardReport = typeof hardSkillResults!=='undefined' && typeof localLearningQuery==='function'
   ? hardSkillResults.get(localLearningQuery())?.report : null;
  const trainingSummaryGrid = buildTrainingExecutiveSummary(dashboardTrainingExecContext, cachedHardReport);
  const trainingExecutive = `<details class="canvas-ask-executive canvas-executive-disclosure" data-executive-channel="${el(trainingExecKey)}"${dashboardExecutiveDisclosures.get(trainingExecKey)!==false?' open':''}>
   <summary><h2>Executive Summary</h2><span class="canvas-executive-control"><span class="canvas-executive-hide">Sembunyikan</span><span class="canvas-executive-show">Tampilkan</span><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg></span></summary>
   <div class="canvas-executive-body" data-training-executive-body>${trainingSummaryGrid}</div>
  </details>`;
  return `<section class="ctp-executive ctp-trial" data-active-report="${dashboardReportTab}" aria-label="Ringkasan CTP">
   <div class="canvas-report-tablist" role="tablist" aria-label="Laporan Learning Overview">
    ${[['ask','Performance ASK'],['training','Performance Bad Ticket & Training']].map(([key,label])=>`
     <button type="button" id="canvas-report-tab-${key}" role="tab" data-dashboard-report-tab="${key}"
      aria-controls="canvas-report-panel-${key}" aria-selected="${dashboardReportTab===key}" tabindex="${dashboardReportTab===key?0:-1}">${label}</button>`).join('')}
   </div>
   <div class="canvas-map-slot" data-dashboard-map-tab="ask"${dashboardReportTab==='ask'?'':' hidden'}>${map?`<div class="wall-map">${map}</div>`:''}${nationalMap}${dashboardUnit?'':mapDistribution}</div>
   <section class="canvas-kpis" aria-label="KPI dashboard" data-dashboard-kpi-tab="training"${dashboardReportTab==='training'?'':' hidden'}>
    ${noComparison?'':`<p class="canvas-kpi-period">${el(comparisonPeriod)}</p>`}
    <div class="canvas-kpi-group is-learning" role="group" aria-labelledby="canvas-kpi-learning-title">
     <h2 class="canvas-kpi-group-title" id="canvas-kpi-learning-title">Performance Training</h2>
     <div class="canvas-kpi-group-cards">${[kpis[2],kpis[4],kpis[5]].join('')}</div>
    </div>
   </section>
   <div class="canvas-exec-slot" data-dashboard-executive-tab="ask"${dashboardReportTab==='ask'?'':' hidden'}>${executiveSummaryPanel}</div>
   <div class="canvas-exec-slot" data-dashboard-executive-tab="training"${dashboardReportTab==='training'?'':' hidden'}>${trainingExecutive}</div>
   <div class="canvas-report-tabs">
   <div id="canvas-report-panel-ask" role="tabpanel" aria-labelledby="canvas-report-tab-ask"${dashboardReportTab==='ask'?'':' hidden'}>
    ${askReport}
   </div>
   <div id="canvas-report-panel-training" role="tabpanel" aria-labelledby="canvas-report-tab-training"${dashboardReportTab==='training'?'':' hidden'}>
   <section class="canvas-learning-reports" aria-label="Distribusi Training">
   ${dashboardHardSkillSection([ctp==='All CTPs'?'':dashboardChannelLabel(),locationLabel].filter(Boolean).join(' · '))}
   </section>
   </div>
   </div>
   ${hasQuadrants || covered?`<dialog class="canvas-dialog canvas-ask-drill-dialog" id="canvas-ask-drill" aria-labelledby="canvas-ask-drill-title">
    <header class="canvas-dialog-top"><div><h3 id="canvas-ask-drill-title">Daftar CSR</h3><p>${el(askScopeLabel)}</p></div>
     <form method="dialog"><button type="submit" class="btn">Tutup</button></form></header>
    ${dashboardAskListControls()}
   </dialog>`:''}
   <dialog class="canvas-dialog" id="canvas-ctp-detail" aria-labelledby="canvas-ctp-title">
    <div class="canvas-dialog-top"><h3 id="canvas-ctp-title">${singleCsrChannel?'Rincian '+el(dashboardChannelLabel()):'Perbandingan CTP'}</h3><form method="dialog"><button class="btn">Tutup</button></form></div>
    <div class="dw-grid">${csrChart}${askChart}</div>
   </dialog>
   <dialog class="canvas-dialog" id="canvas-training-detail" aria-labelledby="canvas-training-title">
    <div class="canvas-dialog-top"><h3 id="canvas-training-title">Training &amp; Evaluasi</h3><form method="dialog"><button class="btn">Tutup</button></form></div>
    <div class="ctp-kpis">${cards.slice(2).join('')}</div>
    <div class="dw-grid">${trainingChart}${testChart}${tryoutDetail}</div>
   </dialog>
  </section>`;
 }
 return `<section class="ctp-executive" aria-label="Ringkasan CTP">
  <div class="dw-section-title"><h3>Ringkasan · ${el(locationLabel)}</h3></div>
  <div class="ctp-kpis">${cards.join('')}</div>
  <section class="ctp-comparisons" aria-label="Perbandingan antar CTP"><h3>Perbandingan antar CTP</h3>
   <div class="dw-grid">${csrChart}${askChart}${localAskReport ? dashCard('Distribusi skor ASK',distribution.subtitle,distribution.body) : ''}
    ${trainingChart}${testChart}${tryoutDetail}</div>
  </section>
 </section>`;
}

let dashboardTrainingExecContext = null;

function buildTrainingExecutiveSummary(ctx, hardReport = null) {
 if (!ctx) return '';
 const number = new Intl.NumberFormat('id-ID');
 const score = new Intl.NumberFormat('id-ID', {maximumFractionDigits: 1});
 const fmt = (value, unit = '') => Number.isFinite(value) ? `${score.format(value)}${unit ? ' ' + unit : ''}` : 'Data belum tersedia';
 const {
  hardTotal, hardCoverage, trainingDelta, trainingDeltaText,
  pairedPre, pairedPost, pairedGain, pairNote, passRate, passCount, passTotal, dropCount,
  tryoutDisplay, tryoutScoped, channelLabel, learningGroups = [], practice = {},
 } = ctx;

 // Dynamic insights from learningGroups & practice
 const lowestTryoutLevel = [...(practice.levels || [])]
  .filter(level => level.attempts > 0 && Number.isFinite(level.score))
  .sort((a, b) => a.score - b.score)[0] || null;
 const lowestTryoutChannel = [...learningGroups]
  .filter(g => g.tryout?.attempts > 0 && Number.isFinite(g.tryout?.score))
  .sort((a, b) => a.tryout.score - b.tryout.score)[0] || null;
 const lowestPostChannel = [...learningGroups]
  .filter(g => g.training?.pairs > 0 && Number.isFinite(g.training?.pairPost))
  .sort((a, b) => a.training.pairPost - b.training.pairPost)[0] || null;

 // Dynamic insights from hardReport (Bad Ticket & VoC)
 const ticketChannels = (hardReport?.badTickets || []).map(ticket => {
  const total = (ticket.serviceTotals || []).reduce((sum, s) => sum + (Number(s.count) || 0), 0)
   || (ticket.categories || []).reduce((sum, c) => sum + (Number(c.count) || 0), 0);
  return {channel: ticket.channel, total, ticket};
 }).filter(item => item.total > 0).sort((a, b) => b.total - a.total);
 const topTicketChannel = ticketChannels[0] || null;

 const categoryMap = new Map();
 for (const ticket of (hardReport?.badTickets || [])) {
  for (const row of (ticket.categoryDetails || ticket.categories || [])) {
   const label = row.category || row.label;
   const count = Number(row.count) || 0;
   if (!label || !count) continue;
   categoryMap.set(label, (categoryMap.get(label) || 0) + count);
  }
 }
 const topTicketCategory = [...categoryMap.entries()].sort((a, b) => b[1] - a[1])[0] || null;
 const voc = hardReport?.voc;
 const vocOverall = voc?.responses ? voc.averages?.overall : null;
 const vocPosShare = voc?.responses ? (100 * (voc.sentiment?.positive || 0) / voc.responses) : null;

 const summaryLines = [
  topTicketChannel
   ? `Bad Ticket terbanyak pada <strong>${el(topTicketChannel.channel)}</strong>: ${number.format(topTicketChannel.total)} tiket.`
   : '',
  `Peserta unik Training Hard Skill: <strong>${fmt(hardTotal, 'CSR')}</strong>${hardCoverage ? ' (' + el(hardCoverage) + ')' : ''}. ${el(trainingDeltaText)}`,
  pairedGain != null
   ? `Evaluasi reguler: Pre-test <strong>${fmt(pairedPre, '/ 100')}</strong> → Post-test <strong>${fmt(pairedPost, '/ 100')}</strong> (${pairedGain >= 0 ? '+' : ''}${score.format(pairedGain)} pts${passTotal ? `, ${score.format(passRate)}% lulus ≥80` : ''}).`
   : el(pairNote),
 ].filter(Boolean);

 const painLines = [
  topTicketChannel
   ? `Kategori Bad Ticket teratas: <strong>${el(topTicketCategory?.[0] || 'belum tercatat')}</strong>${topTicketCategory ? ` (${number.format(topTicketCategory[1])} tiket)` : ''}.`
   : '',
  trainingDelta > 0 ? `Kenaikan <strong>${number.format(trainingDelta)} CSR</strong> pada Hard Skill menandakan masih tingginya kebutuhan remedial/eskalasi.` : '',
  Number.isFinite(pairedPost) && pairedPost < 80
   ? `Rata-rata Post-test reguler (<strong>${fmt(pairedPost, '/ 100')}</strong>) masih di bawah target 80${lowestPostChannel ? ` · terendah di <strong>${el(lowestPostChannel.label)}</strong> (${score.format(lowestPostChannel.training.pairPost)})` : ''}.`
   : (dropCount > 0 ? `Terdapat <strong>${number.format(dropCount)} peserta</strong> yang mengalami penurunan skor dari Pre-test ke Post-test.` : ''),
 ];

 const jumpBtn = (target, label) => `<button type="button" class="canvas-exec-jump" data-training-jump="${target}">${label} →</button>`;
 const actionLines = [
  `${topTicketCategory ? `Prioritaskan materi coaching untuk isu <strong>${el(topTicketCategory[0])}</strong>${topTicketChannel ? ` di channel <strong>${el(topTicketChannel.channel)}</strong>` : ''}.` : 'Fokuskan coaching lanjutan pada unit atau channel dengan frekuensi Bad Ticket tertinggi.'} ${jumpBtn('bad-tickets', 'Lihat Bad Ticket')}`,
  `${passTotal && passTotal - passCount > 0 ? `Pantau <strong>${number.format(passTotal - passCount)} peserta</strong> yang belum mencapai target 80 pada evaluasi Pre/Post.` : 'Tinjau topik materi dengan skor Post-test reguler terendah pada evaluasi di bawah.'} ${jumpBtn('evaluation', 'Buka Evaluasi Pre/Post')}`,
  `Pantau kelengkapan kehadiran sesi dan tindak lanjut peserta remedial pada periode berjalan. ${jumpBtn('sessions', 'Rincian Sesi')}`,
 ];

 return `<div class="canvas-ask-exec-grid">
  ${dashboardExecCard('Summary', 'summary', summaryLines)}
  ${dashboardExecCard('Pain Points', 'pain', painLines.filter(Boolean).length ? painLines : ['Tidak ada gap signifikan terhadap ambang target 80 pada cakupan ini.'])}
  ${dashboardExecCard('Action Plan / Recommendation', 'action', actionLines)}
 </div>`;
}

function refreshTrainingExecutiveSummary(hardReport) {
 const slot = document.querySelector('[data-training-executive-body]');
 if (!slot || !dashboardTrainingExecContext) return;
 slot.innerHTML = buildTrainingExecutiveSummary(dashboardTrainingExecContext, hardReport);
}

function executiveSummary(xs){
 const pairs=assessmentRows(xs),feedback=vocRows(xs),weighted=a=>a.attitude*.4+a.skill*.3+a.knowledge*.3;
 const channels=ctp==='All CTPs'?CTPS:[ctp];
 const summary=channels.map(ctp=>{const agents=xs.filter(a=>a.ctp===ctp),tests=pairs.filter(a=>a.ctp===ctp),voc=feedback.filter(r=>r.ctp===ctp);return {CTP:ctp==='Contact Center'?'Call Center':ctp,Agents:agents.length,'Training complete':agents.length?agents.filter(a=>a.complete).length+' / '+agents.length:'—','ASK / 100':agents.length?avg(agents.map(weighted)).toFixed(1):'—','Post-test / 100':tests.length?avg(tests.map(a=>a.post)).toFixed(1):'—','VoC overall / 5':voc.some(r=>Number.isFinite(r.overall))?avg(voc.filter(r=>Number.isFinite(r.overall)).map(r=>r.overall)).toFixed(2):'—','VoC responses':voc.length}});
 const askLow=xs.filter(a=>weighted(a)<80),testLow=pairs.filter(a=>a.post<80),unfinished=xs.filter(a=>!a.complete),negative=feedback.filter(r=>r.sentiment==='Negative');
 const topicCounts=[...new Set(negative.map(r=>r.topic))].map(topic=>({topic,count:negative.filter(r=>r.topic===topic).length})).sort((a,b)=>b.count-a.count||a.topic.localeCompare(b.topic));
 const pain=[{count:askLow.length,text:`${askLow.length} of ${xs.length} agents have weighted ASK below the showcase target of 80.`},{count:testLow.length,text:`${testLow.length} of ${pairs.length} paired agents have post-test scores below 80.`},{count:unfinished.length,text:`${unfinished.length} of ${xs.length} agents have unfinished training.`},{count:negative.length,text:`${negative.length} of ${feedback.length} customer responses are negative.${topicCounts[0]?' Most frequent negative-feedback topic: '+topicCounts[0].topic+' ('+topicCounts[0].count+' responses).':''}`}].filter(p=>p.count>0);
 const plans=[{title:'1. Target capability gaps',body:askLow.length?`Review the ${askLow.length} agents below ASK 80, identify their lowest dimension, and assign focused coaching.`:'Maintain capability checks; use the ASK breakdown to identify emerging gaps.',measure:'Suggested measure: next-period ASK average and number below 80.',tab:1},{title:'2. Close training and assessment gaps',body:`Review ${unfinished.length} unfinished training records and ${testLow.length} below-target post-tests. Confirm attendance, assign refresher learning where needed, and schedule reassessment. These groups may overlap.`,measure:'Suggested measure: completion rate and post-test improvement.',tab:4},{title:'3. Act on customer feedback',body:negative.length?`Read the ${negative.length} negative responses in full${topicCounts[0]?', starting with '+topicCounts[0].topic:''}. Check the context with the agent and agree a follow-up action.`:'Review the full feedback table and preserve practices associated with positive feedback.',measure:'Suggested measure: negative-response share and average overall rating.',tab:null}];
 return `<section class="executive-summary" aria-label="Executive Summary"><div class="dw-section-title"><div><h2>Executive Summary</h2><p>Selected period and filters · Dated showcase data · Recommendations are proposed actions, not completed work.</p></div></div><h3>${ctp==='All CTPs'?'Summary on each CTP':'Summary for '+el(dashboardChannelLabel())}</h3>${dashTable(summary,['CTP','Agents','Training complete','ASK / 100','Post-test / 100','VoC overall / 5','VoC responses'])}<p class="small">Agent metrics use selected roster snapshots; tests use valid paired assessments; VoC uses dated feedback events. Their populations may differ.</p><div class="dw-card"><div class="dw-card-head"><h3>Pain Point</h3></div><div class="dw-card-body">${pain.length?'<ul>'+pain.map(p=>'<li>'+el(p.text)+'</li>').join('')+'</ul>':'<p>'+(!xs.length&&!feedback.length?'No dated data in this scope. Select another period to identify pain points.':'No gaps against these showcase thresholds in this scope.')+'</p>'}</div></div><h3>3 Recommendation Plan</h3><div class="executive-plans">${plans.map(p=>`<article class="dw-card"><div class="dw-card-head"><h3>${p.title}</h3></div><div class="dw-card-body"><p>${!xs.length&&!feedback.length?'Collect or select dated records before assigning actions.':el(p.body)}</p><p class="small">${p.measure}</p><button class="btn" ${p.tab===null?'data-voc-detail':`data-dash-tab="${p.tab}"`}>${p.tab===null?'Review feedback →':'Open supporting data →'}</button></div></article>`).join('')}</div></section>`;
}
