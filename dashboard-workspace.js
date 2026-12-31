// Dashboard presentation. Existing roster and survey calculations remain the source of truth.
const DASH_VIEWS=['Summary','ASK Performance','Training Hardskill & Soft skill','Training Reguler','Test Evaluation','Raw Data Table All'];
const DASH_CHANNELS = [
  {value:'All CTPs', label:'Nasional'},
  {
    value:'GraPARI', label:'GraPARI', mapView:'grapari',
    icon:'M4 21h16M6 21V4h12v17M10 21v-4h4v4M9 8h1m4 0h1M9 12h1m4 0h1',
  },
  {
    value:'Contact Center', label:'Call Center', mapView:'call-center',
    icon:'M4 10V9a8 8 0 0 1 16 0v1M4 10h2v5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Zm16 0h-2v5h2a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1ZM8 9v2a4 4 0 0 0 8 0V9m4 6a2 2 0 0 1-2 2h-2M5 22a7 7 0 0 1 14 0',
  },
  {
    value:'E-Care', label:'E-Care', mapView:'e-care',
    icon:'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 14.5h2',
  },
];
const DASHBOARD_AREAS = ['Area 1','Area 2','Area 3','Area 4','Call Center','E-Care'];
const DASHBOARD_SITES = [
  {name:'Site 1',city:'Bandung',region:'Jabar',aliases:['Jawa Barat','Contact Center 1']},
  {name:'Site 2',city:'Semarang',region:'Jateng',aliases:['Jawa Tengah','Jateng-DIY','Contact Center 2']},
];
let dashboardReportAreas = null;
const dashboardAreasByChannel = new Map();
const dashboardAreaChoices = () => ctp==='GraPARI' ? DASHBOARD_AREAS.slice(0,4) : DASHBOARD_AREAS;
const dashboardHasLocalMap = () => globalThis.location?.protocol==='https:' || ['127.0.0.1', 'localhost', '[::1]'].includes(globalThis.location?.hostname);

let dashboardTab=0,dashboardSub={2:'Hardskill',3:'ACS Booster',4:'Pre Test',5:'Agents'},dashboardGroup='Area',dashboardRawQuery='',dashboardRawPage=0;
let dashboardTrial = true;
const dashboardExecutiveDisclosures = new Map();
const DASHBOARD_TRIAL_DEFAULT_START = '2026-08';
const DASHBOARD_TRIAL_DEFAULT_MONTH = '2026-10';
let dashboardTrialWindow = 'month';
let dashboardTrialRangeStart = DASHBOARD_TRIAL_DEFAULT_START;
let dashboardAskReportOpen = true;
let dashboardNationalAskReportOpen = true;
let dashboardReportTab = 'ask';
try {
  const savedReportTab = sessionStorage.getItem('omniknow-report-tab');
  if (savedReportTab==='ask' || savedReportTab==='training') dashboardReportTab = savedReportTab;
} catch {}
const dashboardAskPassDisclosures = new Map();
const dashboardOpenKpis = new Set();
const dashboardLearningOpen = new Set();
const dashboardLearningClosed = new Set();
let dashboardAskDrillState = null;
let dashboardAskQuadrantState = null;
const DASH_PROGRAMS=['Hardskill','Soft skill','ACS Booster','Bad Ticket','Reguler Try Out'];
function dashboardProgramRows(xs,program){
  const linked=state.activities.filter(a=>a.category===program);
  if(linked.length)return linked.flatMap(activity=>xs.filter(a=>activityAgentIds(activity).has(a.id)).map(a=>({nik:a.nik||a.id,agent_id:a.id,name:a.name,ctp:a.ctp,location:agentLocation(a),region:a.region,program,date:activity.date,status:activity.assessmentRecords?.some(r=>r.agentId===a.id&&r.type==='post')?'Completed':'Assigned',score:activity.assessmentRecords?.find(r=>r.agentId===a.id&&r.type==='post')?.score??'',source:'Saved activity',activity_id:activity.id})));
  // Isolated showcase fixtures: never written to the roster, survey feeds, or saved activities.
  const p=DASH_PROGRAMS.indexOf(program);
  return xs.filter(isShowcaseAgent).filter(a=>(Number(a.id.replace(/\D/g,''))+p)%4!==0).map(a=>{const i=Number(a.id.replace(/\D/g,''));const complete=(i+p)%7!==0;return {nik:a.nik||a.id,agent_id:a.id,name:a.name,ctp:a.ctp,location:agentLocation(a),region:a.region,program,date:'2026-10-'+String(8+p*3).padStart(2,'0'),status:complete?'Completed':'In Progress',score:complete?55+(i*7+p*11)%46:'',source:'Dummy program fixture',activity_id:'DEMO-PROGRAM-'+p}});
}
function dashMetric(label,value,note,target){return `<button class="dw-metric" data-dash-tab="${target}"><span>${label}</span><strong>${value}</strong><small>${note}</small><span class="dw-detail">View detail →</span></button>`}
function dashBars(rows,max=100){return `<div class="dw-bars">${rows.map(r=>`<div class="dw-bar" tabindex="0" data-chart-tip="${el(r.label+': '+r.value+' '+(r.unit||''))}"><div><span>${el(r.label)}</span><strong>${el(r.display??r.value)}${r.unit?' '+el(r.unit):''}</strong></div><div class="dw-track"><span style="width:${Math.max(0,Math.min(100,r.value/max*100))}%;background:${r.color||'#1B4F8A'}"></span></div></div>`).join('')||'<p class="dw-empty">No records match these filters.</p>'}</div>`}
function dashCard(title,subtitle,body,action=''){return `<article class="dw-card"><div class="dw-card-head"><div><h3>${title}</h3><p>${subtitle}</p></div>${action}</div><div class="dw-card-body">${body}</div></article>`}
function dashGroupControls(){return `<div class="cert-tabs" role="group" aria-label="Dashboard chart grouping">${['Nat','Area','Region'].map(g=>`<button class="cert-tab ${dashboardGroup===g?'active':''}" data-dash-group="${g}" aria-pressed="${dashboardGroup===g}">${g==='Nat'?'Nat.':g}</button>`).join('')}</div>`}
function dashGroups(xs){return !xs.length?[]:dashboardGroup==='Nat'?[{name:'National',rows:xs}]:assessmentGroups(xs,dashboardGroup)}
function dashSummary(xs){const paired=assessmentRows(xs),completed=xs.filter(a=>a.complete).length,cert=xs.filter(a=>a.certified).length;return `<div class="dw-metrics">${dashMetric('Agents in scope',xs.length,'Unique roster records',5)}${dashMetric('Training completed',xs.length?pct(completed,xs.length)+'%':'—',completed+' of '+xs.length+' agents',5)}${dashMetric('Average score gain',paired.length?(avg(paired.map(a=>a.post-a.pre))>=0?'+':'')+avg(paired.map(a=>a.post-a.pre)).toFixed(1)+' pp':'—',paired.length+' matched pre/post pairs',4)}${dashMetric('Certified agents',cert, xs.length?pct(cert,xs.length)+'% of filtered roster':'No matching agents',5)}</div><div class="dw-grid">${dashCard('Learning readiness','Roster completion and certification',dashBars([{label:'Training completed',value:completed,display:completed+' / '+xs.length},{label:'Certified',value:cert,display:cert+' / '+xs.length,color:'#374151'},{label:'Training unfinished',value:xs.length-completed,display:xs.length-completed,color:'#C8202E'}],Math.max(1,xs.length)),`<button class="dw-link" data-dash-tab="5">Training details →</button>`)}${dashCard('Where to focus','Counts update with the selected CTP and Area / Site',`<div class="dw-focus"><strong>${xs.length-completed}</strong><span>agents have unfinished training</span><strong>${paired.filter(a=>a.post<70).length}</strong><span>paired agents have post-test scores below 70</span><strong>${xs.filter(a=>a.attitude*.4+a.skill*.3+a.knowledge*.3<80).length}</strong><span>agents have weighted ASK scores below 80</span></div><p class="small">Showcase thresholds guide exploration; they are not official pass rules.</p>`,`<button class="dw-link" data-dash-tab="5">Inspect records →</button>`)}</div>${assessmentDistributions(xs)}${dashCard('Agent distribution','Counts by operational Area / Site or geographic Region',dashBars(dashGroups(xs).map(g=>({label:g.name,value:g.rows.length,unit:'agents'})),Math.max(1,...dashGroups(xs).map(g=>g.rows.length))),dashGroupControls())}`}
function dashASK(xs){return askDashboard(xs)}
function dashSubtabs(values){const current=dashboardSub[dashboardTab];return `<div class="dw-subtabs" role="group" aria-label="${el(DASH_VIEWS[dashboardTab])} sections">${values.map(v=>`<button data-dash-sub="${el(v)}" class="${current===v?'active':''}" aria-pressed="${current===v}">${el(v)}</button>`).join('')}</div>`}
function dashProgram(xs,program){const rows=dashboardProgramRows(xs,program),done=rows.filter(r=>r.status==='Completed'),scored=rows.filter(r=>r.score!==''&&Number.isFinite(Number(r.score)));const groups=[...new Set(rows.map(r=>r.location))];return `<p class="dw-source">${rows.some(r=>r.source==='Dummy program fixture')?'Dummy program showcase · Illustrative assignments and scores; separate from Pre-Post Evaluation.':'Saved activity records · Only explicitly linked attendees and assessments are included.'}</p><div class="dw-metrics">${dashMetric('Participants',new Set(rows.map(r=>r.agent_id)).size,program+' unique agents',5)}${dashMetric('Assignments',rows.length,'One row per agent and activity',5)}${dashMetric('Completed',done.length,rows.length?pct(done.length,rows.length)+'% of assignments':'No assignments',5)}${dashMetric('Average score',scored.length?avg(scored.map(r=>Number(r.score))).toFixed(1):'—',scored.length+' recorded scores / 100',5)}</div><div class="dw-grid">${dashCard('Completion status',program+' assignments',dashBars([{label:'Completed',value:done.length},{label:'Not completed',value:rows.length-done.length,color:'#C8202E'}],Math.max(1,rows.length)))}${dashCard('Participants by Area / Site','Assignment counts, not unique cross-program totals',dashBars(groups.map(g=>({label:g,value:rows.filter(r=>r.location===g).length})),Math.max(1,...groups.map(g=>rows.filter(r=>r.location===g).length))))}</div>${dashCard(program+' records','Inspect the records behind these charts',dashTable(rows,['agent_id','name','ctp','location','status','score','source']),`<button class="dw-link" data-dash-export="program">Export CSV</button>`)}`}
function dashTests(xs){const key=dashboardSub[4]==='Pre Test'?'pre':'post';if(dashboardSub[4]==='Reguler Try Out')return dashProgram(xs,'Reguler Try Out');const rows=assessmentRows(xs);return `<div class="dw-footer"><div><strong>${rows.length} matched pre/post pairs</strong><p class="small">${surveyState().enabled?'Connected survey snapshots':'Demo roster scores'} · Same paired records as Pre-Post Evaluation.</p></div><button class="btn" data-goto="8">Connect / manage survey links</button></div>${assessmentPie(rows,key,key==='pre'?'Pre-Test Distribution':'Post-Test Distribution')}${dashCard('Assessment records','Scores / 100; gain is post minus pre in percentage points',dashTable(rows.map(a=>({agent_id:a.id,name:a.name,ctp:a.ctp,location:agentLocation(a),pre:a.pre,post:a.post,gain:Number((a.post-a.pre).toFixed(1))})),['agent_id','name','ctp','location','pre','post','gain']))}`}
function dashRawRows(xs){if(dashboardSub[5]==='VoC')return vocRows(xs);if(dashboardSub[5]==='Programs')return DASH_PROGRAMS.flatMap(p=>dashboardProgramRows(xs,p));if(dashboardSub[5]==='Activities'){const ids=new Set(xs.map(a=>a.id));return state.activities.filter(a=>category==='All Categories'||a.category===category).filter(a=>ctp==='All CTPs'||a.ctp===ctp).filter(a=>(area==='All Areas'&&region==='All Regions'&&ctpScope==='All locations'&&!q&&(page!==0||!dashboardUnit))||[...activityAgentIds(a)].some(id=>ids.has(id))).map(a=>({activity_id:a.id,title:a.title,category:a.category,date:a.date,ctp:a.ctp,status:a.status,linked_agents:[...activityAgentIds(a)].filter(id=>ids.has(id)).length,source:'Saved activity'}))}const pairs=new Map(assessmentRows(xs).map(a=>[a.id,a]));return xs.map(a=>({nik:a.nik||a.id,agent_id:a.id,name:a.name,ctp:a.ctp,location:agentLocation(a),region:a.region,geographic_area:a.area,unit:a.unitName,csat:a.csat,fcr:meta(a).fcr,quiz:meta(a).quiz,attitude:a.attitude,skill:a.skill,knowledge:a.knowledge,weighted_ask:Number((a.attitude*.4+a.skill*.3+a.knowledge*.3).toFixed(1)),pre:pairs.get(a.id)?.pre??'',post:pairs.get(a.id)?.post??'',complete:a.complete,certified:a.certified,training_hours:a.trainingHours,source:surveyState().enabled?'Roster + connected paired scores':'Demo / locally imported roster'}))}
function dashFilteredRaw(xs){const query=dashboardRawQuery.toLowerCase();return dashRawRows(xs).filter(r=>Object.values(r).some(v=>String(v).toLowerCase().includes(query)))}
function dashTable(rows,keys){return `<div class="tablewrap dw-table" tabindex="0" aria-label="Scrollable data table"><table><thead><tr>${keys.map(k=>`<th scope="col">${el(k==='nik'?'NIK':k.replaceAll('_',' '))}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${keys.map(k=>`<td>${el(r[k]===''||r[k]==null?'—':r[k])}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${keys.length}">No matching records. Reset filters or choose another category.</td></tr>`}</tbody></table></div>`}
function dashRaw(xs){const rows=dashFilteredRaw(xs),pages=Math.max(1,Math.ceil(rows.length/20));dashboardRawPage=Math.min(dashboardRawPage,pages-1);const keys=Object.keys(rows[0]||{agent_id:'',name:'',source:''});return `<div class="dw-footer"><form id="dashRawForm" class="dw-raw-search"><label class="field">Search this table<input id="dashRawSearch" placeholder="Search any column" value="${el(dashboardRawQuery)}"></label><button class="btn" type="submit">Apply search</button></form><span>${rows.length} matching records · All columns included in export</span><button class="btn" data-dash-export="raw">Export filtered CSV</button></div>${dashTable(rows.slice(dashboardRawPage*20,(dashboardRawPage+1)*20),keys)}<div class="dw-pagination"><button class="btn" data-dash-page="-1" ${dashboardRawPage===0?'disabled':''}>Previous</button><span>Page ${dashboardRawPage+1} of ${pages}</span><button class="btn" data-dash-page="1" ${dashboardRawPage>=pages-1?'disabled':''}>Next</button></div><p class="small">Agents, program assignments, saved activities, and VoC are separate tables to avoid double-counting. Download Excel includes all four datasets using the shared filters and applied table search. Unlinked activities appear only without location or agent restrictions.</p>`}
function dashboardChannelLabel() {
  return DASH_CHANNELS.find(channel=>channel.value===ctp)?.label ?? DASH_CHANNELS[0].label;
}

function dashboardSiteChannel() {
  return ctp==='Contact Center' ? 'Call Center' : ctp==='E-Care' ? 'E-Care' : '';
}

function dashboardSiteUnits(channel) {
  const normalize = name=>name.toLowerCase().replace(/[^a-z0-9]/g,'');
  const workbook = dashboardWorkbookUnits();
  const selected = normalize(dashboardLocalUnit()?.[4] || '');
  const prefix = channel==='Call Center' ? 'CC' : 'E-Care';
  return DASHBOARD_SITES.map(({name,city,region})=>{
    const label = `${prefix} ${city}`;
    const unit = normalize(label);
    const match = workbook.find(([,parts])=>normalize(parts[4] || '')===unit);
    const rosterUnit = !match && state.agents.find(agent=>agent.ctp===ctp && normalize(dashboardUnitName(agent))===unit);
    const key = match?.[0] || JSON.stringify([
      channel,'',rosterUnit?.region || region,'',rosterUnit ? dashboardUnitName(rosterUnit) : label,
    ]);
    return {name,label,key,selected:selected===unit};
  });
}

function dashboardViewTitle() {
  return dashboardTab === 0 ? dashboardChannelLabel() : DASH_VIEWS[dashboardTab];
}

function dashboardChannelIcon(path) {
  return path ? `<svg class="dw-channel-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>` : '';
}

function dashboardTabs() {
  return `<nav class="dw-tabs" aria-label="Dashboard categories">${DASH_CHANNELS.map(({value,label,icon})=>
    `<button type="button" data-dash-channel="${value}"${dashboardTab===0 && ctp===value ? ' aria-current="page"' : ''}>${dashboardChannelIcon(icon)}${label}</button>`
  ).join('')}</nav>`;
}

function dashboardMatchesReportArea(channel, location) {
  const key = channel==='GraPARI' ? location : channel==='Contact Center' ? 'Call Center' : channel;
  const siteChannel = dashboardSiteChannel();
  if (siteChannel) return key===siteChannel;
  return dashboardReportAreas===null || dashboardReportAreas.includes(key);
}

function dashboardReportAreaLabel() {
  if (dashboardReportAreas===null) return '';
  if (!dashboardReportAreas.length) return 'Tidak ada area dipilih';
  return dashboardReportAreas.join(', ');
}

function dashboardSingleGraPARIArea() {
  if (ctp!=='GraPARI' || dashboardUnit) return '';
  const selected = dashboardReportAreas===null ? ctpScope : dashboardReportAreas.length===1 ? dashboardReportAreas[0] : '';
  return DASHBOARD_AREAS.slice(0,4).includes(selected) ? selected : '';
}

function dashboardAreaControl() {
  const checked = value=>dashboardReportAreas===null || dashboardReportAreas.includes(value);
  return `<div class="field dw-area-field"><span>Area</span>
   <details class="dw-area-dropdown">
    <summary id="dashboardArea" aria-label="Area" title="${el(dashboardReportAreaLabel() || 'Semua area')}">
     <span>${dashboardReportAreas===null?'Semua area':dashboardReportAreas.length>1?`${dashboardReportAreas.length} area dipilih`:el(dashboardReportAreaLabel())}</span>
    </summary>
    <fieldset class="dw-area-options" aria-label="Pilih area atau channel">
     <label><input id="dashboardAreaAll" type="checkbox" data-dashboard-area="all"${dashboardReportAreas===null?' checked':''}> Pilih semua</label>
     ${dashboardAreaChoices().map((value,index)=>`<label><input id="dashboardAreaChoice${index}" type="checkbox" data-dashboard-area="${el(value)}"${checked(value)?' checked':''}> ${el(value)}</label>`).join('')}
    </fieldset>
   </details>
  </div>`;
}

function setDashboardReportAreas(selected) {
  const choices = dashboardAreaChoices();
  const next = choices.filter(value=>selected.includes(value));
  dashboardReportAreas = next.length===choices.length ? null : next;
  ctpScope = 'All locations';
  area = 'All Areas';
  region = 'All Regions';
  dashboardUnit = '';
  dashboardRawPage = 0;
}

function selectDashboardChannel(channel) {
  if (ctp !== channel) {
    if (!dashboardSiteChannel()) dashboardAreasByChannel.set(ctp,dashboardReportAreas);
    ctp = channel;
    dashboardReportAreas = dashboardAreasByChannel.get(channel) ?? null;
    area = 'All Areas';
    const locations = dashboardSiteChannel() ? [] : dashboardWorkbookUnits();
    if (!locations.some(([,parts])=>parts[1]===ctpScope)) ctpScope = 'All locations';
    const inArea = locations.filter(([,parts])=>dashboardMatchesReportArea(parts[0],parts[1]) &&
      (ctpScope==='All locations' || parts[1]===ctpScope));
    if (!inArea.some(([,parts])=>parts[2]===region)) region = 'All Regions';
    if (!inArea.some(([key,parts])=>key===dashboardUnit && (region==='All Regions' || parts[2]===region))) dashboardUnit = '';
    dashboardAskDrillState = dashboardAskQuadrantState = null;
  }
  dashboardTab = 0;
  dashboardRawQuery = '';
  dashboardRawPage = 0;
}

function dashboardLocationControls(trial=false) {
  const select = (label,id,choices,selected,defaultValue,defaultLabel)=>`<label class="field">${label}<select id="${id}">
    ${defaultLabel?`<option value="${defaultValue}">${defaultLabel}</option>`:''}${choices.map(([value,text])=>`<option value="${el(value)}"${selected===value?' selected':''}>${el(text)}</option>`).join('')}
  </select></label>`;
  const siteChannel = dashboardSiteChannel();
  if (siteChannel) {
    const sites = dashboardSiteUnits(siteChannel);
    const selected = sites.find(site=>site.selected);
    const unitOptions = (selected ? [selected] : sites).map(({key,label})=>[key,label]);
    return `<div class="dw-filter-grid">
      <label class="field">Area<select id="dashboardArea" disabled><option>${el(siteChannel)}</option></select></label>
      ${select('Site','dashboardSite',sites.map(({name})=>[name,name]),selected?.name || '','','Semua site')}
      ${select('Unit','dashboardUnit',unitOptions,selected?.key || '','',selected ? '' : 'Semua unit')}
    </div>`;
  }
  const roster = state.agents.filter(agent=>
    (ctp==='All CTPs' || agent.ctp===ctp) && (area==='All Areas' || agent.area===area));
  const areaRows = roster.filter(agent=>dashboardMatchesReportArea(agent.ctp,agentLocation(agent)) &&
    (ctpScope==='All locations' || agentLocation(agent)===ctpScope));
  const regionRows = areaRows.filter(agent=>region==='All Regions' || agent.region===region);
  const sort = (a,b)=>a.localeCompare(b,'id',{numeric:true});
  const unique = values=>[...new Set(values.filter(Boolean))].sort(sort);
  const options = values=>unique(values).map(value=>[value,value]);
  const units = new Map();
  for (const agent of regionRows) {
    const name = dashboardUnitName(agent);
    if (name) units.set(dashboardUnitKey(agent),{name,agent});
  }
  const nameCounts = new Map();
  for (const {name} of units.values()) nameCounts.set(name,(nameCounts.get(name) || 0)+1);
  const workbook = dashboardWorkbookUnits();
  const workbookArea = workbook.filter(([,parts])=>dashboardMatchesReportArea(parts[0],parts[1]) &&
    (ctpScope==='All locations' || parts[1]===ctpScope));
  const workbookRegion = workbookArea.filter(([,parts])=>region==='All Regions' || parts[2]===region);
  const workbookNames = new Map();
  const unitNameKey = name=>String(name || '').trim().toLocaleLowerCase('id-ID');
  for (const [,parts] of workbookRegion) workbookNames.set(unitNameKey(parts[4]),(workbookNames.get(unitNameKey(parts[4])) || 0)+1);
  const unitOptions = (workbook.length ? workbookRegion.map(([key,parts])=>[key,
    workbookNames.get(unitNameKey(parts[4]))>1 ? [parts[4],parts[0],parts[2],parts[3]].filter(Boolean).join(' · ') : parts[4]]) : [...units].map(([key,{name,agent}])=>[
    key,
    nameCounts.get(name)>1 ? [name,agent.ctp,agentLocation(agent),agent.region,agent.unitId].filter(Boolean).join(' · ') : name,
  ])).sort((a,b)=>sort(a[1],b[1]));
  const selectedUnit = dashboardLocalUnit();
  if (selectedUnit && !unitOptions.some(([key])=>key===dashboardUnit)) unitOptions.unshift([dashboardUnit,selectedUnit[4]]);
  return `<div class="dw-filter-grid">
    ${dashboardAreaControl()}
    ${select('Region','dashboardRegion',options(workbook.length?[...workbookArea.map(([,parts])=>parts[2]),region==='All Regions'?'':region]:areaRows.map(agent=>agent.region)),region,'All Regions','Semua region')}
    ${select(trial?'Unit / Site':'Unit Name','dashboardUnit',unitOptions,dashboardUnit,'',trial?'Semua unit / site':'Semua unit')}
  </div>`;
}

function dashboardWorkbookUnits() {
  if (!dashboardTrial || !dashboardHasLocalMap()) return [];
  const channel = ctp==='All CTPs' ? '' : dashboardChannelLabel();
  const keys = new Set(Object.values(localAskReport || {}).flatMap(month=>Object.keys(month.csrLocations || {})));
  return [...keys].map(key=>[key,JSON.parse(key)]).filter(([,parts])=>parts.length===5 && (!channel || parts[0]===channel));
}

function applyDashboardMapScope({mapArea='',mapRegion='',unit='',unitId=''}) {
  const channel = dashboardChannelLabel();
  if (channel==='GraPARI') {
    dashboardReportAreas = DASHBOARD_AREAS.slice(0,4).includes(mapArea) ? [mapArea] : null;
  }
  const normalized = name=>String(name || '').toLowerCase().replace(/[^a-z0-9]/g,'');
  const matched = unit && dashboardWorkbookUnits().find(([,parts])=>
    parts[0]===channel && (unitId ? parts[3]===unitId : normalized(parts[4])===normalized(unit)) &&
    (!mapArea || parts[1]===mapArea) && (!mapRegion || parts[2]===mapRegion));
  const selected = matched ? matched[1] : [channel,mapArea,mapRegion,unitId,unit];
  area = 'All Areas';
  ctpScope = selected[1] || 'All locations';
  region = selected[2] || 'All Regions';
  dashboardUnit = unit ? JSON.stringify(selected) : '';
  dashboardRawPage = 0;
}

function applyDashboardNationalMapTarget(channel,target) {
  const destination = DASH_CHANNELS.find(item=>item.mapView && item.label===channel);
  if (!destination) return false;
  if (channel==='GraPARI') {
    if (!DASHBOARD_AREAS.slice(0,4).includes(target)) return false;
    selectDashboardChannel(destination.value);
    setDashboardReportAreas([target]);
  } else {
    if (!DASHBOARD_SITES.some(site=>site.name===target)) return false;
    selectDashboardChannel(destination.value);
    const site = dashboardSiteUnits(channel).find(item=>item.name===target);
    const [, , mapRegion,unitId,unit] = JSON.parse(site.key);
    applyDashboardMapScope({mapRegion,unitId,unit});
  }
  return true;
}

function dashboardNationalMapPanel(month,period) {
  if (typeof checkAuthSession === 'function') checkAuthSession();
  const params = new URLSearchParams({view:'national',month});
  return `<section class="canvas-national-map canvas-learning-report" aria-labelledby="canvas-national-map-title">
   <header class="canvas-national-map-heading">
    <h2 class="canvas-learning-title" id="canvas-national-map-title">Peta Sebaran CTP<small>${el(period)}</small></h2>
   </header>
   <div class="canvas-learning-body">
    ${dashboardMapFrame('/local-grapari-map?'+params.toString(),'Peta Sebaran CTP Nasional')}
   </div>
  </section>`;
}

let dashboardPreservedMapSrc = '';
function dashboardMapFrame(src,title) {
  const attribute=dashboardPreservedMapSrc===src?'data-preserved-src':'src';
  return `<iframe class="dw-grapari-map" ${attribute}="${el(src)}" title="${el(title)}"></iframe>`;
}

function dashboardLocationLabel() {
  const siteChannel = dashboardSiteChannel();
  if (siteChannel) {
    const unit = dashboardLocalUnit()?.[4];
    const site = DASHBOARD_SITES.find(({city})=>unit?.toLowerCase().endsWith(' '+city.toLowerCase()));
    if (site) return `${site.name} · ${siteChannel==='Call Center'?'CC':'E-Care'} ${site.city}`;
    return unit || 'Nasional';
  }
  return [
    dashboardReportAreaLabel(),
    area==='All Areas' ? '' : area,
    ctpScope==='All locations' ? '' : ctpScope,
    region==='All Regions' ? '' : region,
    dashboardUnit ? dashboardLocalUnit()?.[4] || dashboardUnitName(state.agents.find(agent=>dashboardUnitKey(agent)===dashboardUnit) || {}) : '',
  ].filter(Boolean).join(' · ') || 'Nasional';
}

const dashboardTrialMonthFormat = new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
const dashboardTrialMonthName = new Intl.DateTimeFormat('id-ID',{month:'long',timeZone:'UTC'});
const dashboardTrialShortMonth = new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const dashboardTrialJakartaMonth = new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'Asia/Jakarta'});
const dashboardTrialShortMonthFormat = new Intl.DateTimeFormat('en-US',{month:'short',year:'numeric',timeZone:'UTC'});
const dashboardTrialMonthDate = month=>new Date(month+'-01T00:00:00Z');
const dashboardTrialFormatMonth = month=>dashboardTrialMonthFormat.format(dashboardTrialMonthDate(month));
const dashboardShortMonth = month=>{
  const label = dashboardTrialShortMonth.format(dashboardTrialMonthDate(month));
  return label==='Sep' ? 'Sept' : label;
};
const dashboardShortComparison = month=>`vs ${dashboardShortMonth(month)} ${month.slice(0,4)}`;

function dashboardCompareMonths(current,previous) {
  const label = month=>dashboardTrialShortMonthFormat.format(dashboardTrialMonthDate(month)).replace(/^Sep\b/,'Sept');
  return `Comparison Period: ${label(current)} vs ${label(previous)} (MoM)`;
}

function dashboardTrialCurrentMonth(date=new Date()) {
  const parts = dashboardTrialJakartaMonth.formatToParts(date);
  return `${parts.find(part=>part.type==='year').value}-${parts.find(part=>part.type==='month').value}`;
}

function setDashboardTrialPeriod(window, month=reportTo.slice(0,7), startMonth=dashboardTrialRangeStart) {
  dashboardTrialWindow = window;
  if (window==='current') month = dashboardTrialCurrentMonth();
  if (window==='range') dashboardTrialRangeStart = startMonth<=month ? startMonth : month;
  let start = window==='range' ? dashboardTrialRangeStart : window==='ytd' ? month.slice(0,4)+'-01' : month;
  const end = dashboardTrialMonthDate(month);
  if (window==='quarter') {
    const firstMonth = 3*Math.floor(end.getUTCMonth()/3);
    end.setUTCMonth(firstMonth);
    start = end.toISOString().slice(0,7);
    end.setUTCMonth(firstMonth+2);
  }
  end.setUTCMonth(end.getUTCMonth()+1,0);
  reportFrom = start+'-01';
  reportTo = end.toISOString().slice(0,10);
}

function dashboardTrialKnownMonths() {
  const local = [...localAskAvailableMonths,...Object.keys(localAskReport || {}),...localLearningMonths];
  const dated = [
    ...state.agents.map(agent=>isoDay(agent.assessmentDate || agent.date).slice(0,7)),
    ...state.activities.map(activity=>isoDay(activity.date).slice(0,7)),
  ];
  return {local,dated};
}

function dashboardTrialYtdMonth(year) {
  const current = dashboardTrialCurrentMonth();
  const ceiling = current.startsWith(year+'-') ? current : year+'-12';
  const {local,dated} = dashboardTrialKnownMonths();
  const eligible = month=>month.startsWith(year+'-') && month<=ceiling;
  return local.filter(eligible).sort().at(-1) || dated.filter(eligible).sort().at(-1) || ceiling;
}

function setDashboardTrialSelection(value) {
  if (!/^\d{4}-(?:0[1-9]|1[0-2]|q[1-4]|ytd)$/.test(value)) return;
  const [year,choice] = value.split('-');
  if (choice==='ytd') setDashboardTrialPeriod('ytd',dashboardTrialYtdMonth(year));
  else if (choice.startsWith('q')) setDashboardTrialPeriod('quarter',`${year}-${String(Number(choice[1])*3).padStart(2,'0')}`);
  else setDashboardTrialPeriod('month',value);
}

function refreshDashboardTrialYtd() {
  if (dashboardTrialWindow==='ytd' && document.querySelector('#dashboardTrialSelection')) {
    setDashboardTrialSelection(reportTo.slice(0,4)+'-ytd');
  }
}

function resetDashboardTrialPeriod() {
  dashboardTrialRangeStart = DASHBOARD_TRIAL_DEFAULT_START;
  setDashboardTrialPeriod('month',DASHBOARD_TRIAL_DEFAULT_MONTH);
}

function dashboardTrialPeriodLabel() {
  const start = reportFrom.slice(0,7);
  const end = reportTo.slice(0,7);
  const label = dashboardTrialFormatMonth(end);
  if (dashboardTrialWindow==='ytd') return 'YTD s.d. '+label;
  if (dashboardTrialWindow==='quarter') return `Q${Math.ceil(Number(end.slice(5))/3)} ${end.slice(0,4)}`;
  if (dashboardTrialWindow!=='range' || start===end) return label;
  const first = start.slice(0,4)===end.slice(0,4) ? dashboardTrialMonthName.format(dashboardTrialMonthDate(start)) : dashboardTrialFormatMonth(start);
  return first+'–'+label;
}

function dashboardTrialPeriodControls() {
  return `<div class="dw-filter-grid dw-trial-period"><label class="field">Periode Bulan<button type="button" id="trialPeriodTrigger" class="ask-period-trigger"><span id="trialPeriodLabel">${el(dashboardTrialPeriodLabel())}</span><span aria-hidden="true">📅</span></button></label>
  <dialog id="trialPeriodDialog" class="ask-period-dialog" aria-labelledby="trialPeriodDialogTitle">
    <div class="ask-period-head"><h4 id="trialPeriodDialogTitle">Pilih Periode Dashboard</h4><button type="button" class="ask-period-close" id="trialPeriodClose" aria-label="Tutup">✕</button></div>
    <div class="ask-period-body">
      <div class="ask-period-presets" role="group" aria-label="Pilihan periode"><button type="button" class="ask-period-preset" data-trial-period-mode="month">Satu bulan</button><button type="button" class="ask-period-preset" data-trial-period-mode="range">Rentang bulan</button></div>
      <div class="ask-period-yearbar"><button type="button" class="ask-period-yearbtn" id="trialPeriodPrevYear" aria-label="Tahun sebelumnya">‹</button><strong id="trialPeriodYearLabel">${el(reportTo.slice(0,4))}</strong><button type="button" class="ask-period-yearbtn" id="trialPeriodNextYear" aria-label="Tahun berikutnya">›</button></div>
      <div class="ask-period-grid" id="trialPeriodGrid"></div>
      <div class="ask-period-summary" id="trialPeriodSummary">Pilih satu bulan untuk periode dashboard.</div>
      <p class="ask-period-scope">Periode ini berlaku untuk Bad Ticket, Training, dan bagian dashboard lainnya.</p>
    </div>
    <div class="ask-period-foot"><button type="button" class="btn" id="trialPeriodCancel">Batal</button><button type="button" class="ask-period-apply" id="trialPeriodApply">Terapkan</button></div>
  </dialog></div>`;
}

let localLearningAvailable = true;
let localLearningMonths = [];
const localLearningReports = new Map();

function localLearningQuery() {
  const localUnit = dashboardLocalUnit();
  const agent = dashboardUnit && !localUnit && state.agents.find(row=>dashboardUnitKey(row)===dashboardUnit);
  const params = new URLSearchParams({from:reportFrom,to:reportTo});
  if (ctp!=='All CTPs') params.set('channel',dashboardChannelLabel());
  appendDashboardReportAreaParams(params);
  if (ctpScope!=='All locations') params.set('area',ctpScope);
  if (region!=='All Regions') params.set('region',region);
  if (area!=='All Areas') for (const member of REGIONS[area] || []) params.append('geoRegion',member);
  const unit = localUnit?.[4] || (agent && dashboardUnitName(agent));
  const unitId = localUnit?.[3] || agent?.unitId;
  if (unit) params.set('unit',unit);
  if (unitId) params.set('unitId',unitId);
  return params.toString();
}

function appendDashboardReportAreaParams(params) {
  const siteChannel = dashboardSiteChannel();
  if (siteChannel) {
    params.append('reportArea',siteChannel);
  } else if (dashboardReportAreas!==null) {
    for (const value of dashboardReportAreas.length ? dashboardReportAreas : ['']) params.append('reportArea',value);
  }
}

function dashboardLearningReport() {
  if (!dashboardHasLocalMap() || !localLearningAvailable) return null;
  return localLearningReports.get(localLearningQuery()) || {status:'loading'};
}

async function loadLocalLearningReport() {
  if (!dashboardHasLocalMap() || !localLearningAvailable) return;
  const query = localLearningQuery();
  if (localLearningReports.has(query)) return;
  localLearningReports.set(query,{status:'loading'});
  try {
    const response = await fetch('/api/local-learning?' + query);
    if (response.status===404) localLearningAvailable = false;
    else if (!response.ok) localLearningReports.set(query,{status:'error'});
    else {
      const data = await response.json();
      localLearningMonths = data.months;
      localLearningReports.set(query,data);
    }
  } catch {
    localLearningReports.set(query,{status:'error'});
  }
  if (!document.querySelector('.ctp-executive') || localLearningQuery()!==query) return;
  refreshDashboardTrialYtd();
  const focus = document.activeElement?.id;
  const openDialog = document.querySelector('.canvas-dialog[open]:not(#canvas-ask-drill)')?.id;
  renderDashboardFilters(focus);
  if (openDialog) {
    const dialog = document.getElementById(openDialog);
    if (dialog && !dialog.open) dialog.showModal();
  }
}

function renderDashboardFilters(focusId) {
  const scrollTop = document.scrollingElement?.scrollTop;
  const areaOpen = document.querySelector('.dw-area-dropdown')?.open;
  const frame=document.querySelector('.dw-grapari-map');
  const src=frame?.getAttribute('src');
  const originalParent=frame?.parentElement;
  const originalNext=frame?.nextSibling;
  let parking;
  if(src && typeof document.body.moveBefore==='function') {
    parking=document.createElement('div');
    parking.hidden=true;
    document.body.append(parking);
    parking.moveBefore(frame,null);
    dashboardPreservedMapSrc=src;
  }
  try {
    render();
    if(parking) {
      const placeholder=document.querySelector('.dw-grapari-map[data-preserved-src]');
      if(placeholder?.getAttribute('data-preserved-src')===src) {
        placeholder.parentElement.moveBefore(frame,placeholder);
        placeholder.remove();
      }
    }
  } catch(error) {
    if(parking && originalParent?.isConnected)
      originalParent.moveBefore(frame,originalNext?.parentNode===originalParent?originalNext:null);
    throw error;
  } finally {
    dashboardPreservedMapSrc='';
    parking?.remove();
  }
  if (scrollTop!=null && document.scrollingElement.scrollTop!==scrollTop) document.scrollingElement.scrollTop = scrollTop;
  const dropdown = document.querySelector('.dw-area-dropdown');
  if (areaOpen && dropdown && focusId!=='dashboardResetFilters') dropdown.open = true;
  if (focusId) document.getElementById(focusId)?.focus({preventScroll:true});
}

function dashboardActiveFilterChips() {
  const chips = [];
  if (ctp!=='All CTPs') chips.push({key:'ctp',label:`Channel: ${dashboardChannelLabel()}`});
  if (dashboardReportAreas?.length) chips.push({key:'areas',label:`Area: ${dashboardReportAreas.join(', ')}`});
  else if (ctpScope!=='All locations') chips.push({key:'scope',label:`Lokasi: ${ctpScope}`});
  if (region!=='All Regions') chips.push({key:'region',label:`Region: ${region}`});
  if (dashboardUnit) chips.push({key:'unit',label:`Unit: ${dashboardLocalUnit()?.[4] || dashboardUnit}`});
  if (category!=='All Categories') chips.push({key:'category',label:`Kategori: ${category}`});
  if (q) chips.push({key:'q',label:`Cari: ${q}`});
  if (!chips.length) return '';
  return `<div class="dw-active-chips" role="region" aria-label="Filter aktif">${chips.map(c=>
    `<button type="button" class="dw-filter-chip" data-clear-filter="${c.key}" aria-label="Hapus filter ${el(c.label)}"><span>${el(c.label)}</span><span aria-hidden="true">×</span></button>`
  ).join('')}</div>`;
}

function dashboardWorkspace() {
  const xs = filtered();
  const title = dashboardViewTitle();
  const showExecutiveCards = dashboardTab===0 && ctp==='All CTPs';
  const canTrial = dashboardTab===0 && dashboardHasLocalMap();
  const trial = canTrial && dashboardTrial;
  const descriptions = [
    ctp==='All CTPs' ? 'Ringkasan kinerja training untuk semua CTP.' : `Ringkasan kinerja training untuk ${dashboardChannelLabel()}.`,
    'Understand Attitude, Skill and Knowledge, then identify capability gaps.',
    'Explore each training stream and the participants behind its results.',
    'Review regular training programs independently.',
    'Compare matched assessments or explore the separate Try Out showcase.',
    'Inspect and export the source records behind the dashboard.',
  ];
  const mapView = DASH_CHANNELS.find(channel=>channel.value===ctp)?.mapView;
  const canMap = dashboardTab===0 && mapView && dashboardHasLocalMap();
  const mapParams = canMap ? new URLSearchParams({
    view:mapView,
    month:reportTo.slice(0,7),
    area:ctpScope==='All locations'?'':ctpScope,
    region:region==='All Regions'?'':region,
    unit:dashboardLocalUnit()?.[4] || '',
    unitId:dashboardLocalUnit()?.[3] || '',
  }) : null;
  if (mapParams) {
    appendDashboardReportAreaParams(mapParams);
    if (typeof checkAuthSession === 'function') checkAuthSession();
  }
  const map = mapParams
    ? dashboardMapFrame('/local-grapari-map?'+mapParams.toString(),`Peta persebaran ${dashboardChannelLabel()} 3D`)
    : '';
  const subTabs = {
    2:['Hardskill','Soft skill'],
    3:['ACS Booster','Bad Ticket'],
    4:['Pre Test','Post Test','Reguler Try Out'],
    5:['Agents','Programs','Activities','VoC'],
  };
  const actions = `<div class="di-actions">${showExecutiveCards||trial?'':'<span class="dw-demo">SHOWCASE DATA</span>'}<button class="btn" data-download-excel>Download Excel</button>${dashboardTab===5?'':'<button class="btn" data-download-page>Download PDF</button>'}</div>`;
  const location = dashboardLocationLabel();
  const national = ctp==='All CTPs' && location==='Nasional';
  const periodLabel = trial ? dashboardTrialPeriodLabel() : '';
  return `<div class="dw-workspace${trial?' dw-wall':''}" data-report-channel="${el(dashboardChannelLabel())}">
    ${trial?`<header class="wall-header"><div><div class="wall-heading"><h1>Learning &amp; Capability Overview</h1>
     <time class="wall-period" datetime="${reportTo.slice(0,7)}">${periodLabel}</time></div>
     <p>${ctp==='All CTPs'?'Semua CTP':dashboardChannelLabel()}${national?'':` · ${el(location)}`}</p></div>${actions}</header>`:''}
    ${dashboardTabs()}
    <section class="dw-filter${trial?' dw-wall-filters':''}" aria-label="${trial?'Filter dashboard':'Filter lokasi'}">
      <div class="dw-filter-title"><strong>Cakupan lokasi</strong><button type="button" class="dw-link" id="dashboardResetFilters">${trial?'Reset filter':'Nasional'}</button>${trial&&document.querySelector('meta[name="audrey-password-auth"][content="1"]')?'<a class="dw-password-link" href="/auth/change-password">Ganti password</a>':''}${trial&&typeof audreyLogoutControl==='function'?audreyLogoutControl():''}</div>
      ${trial ? dashboardTrialPeriodControls() : ''}
      ${dashboardLocationControls(trial)}
      ${trial ? dashboardActiveFilterChips() : ''}
      <div class="dw-scope">${showExecutiveCards||trial?'':xs.length+' agents · '}${el(dashboardLocationLabel())}${category==='All Categories'?'':' · Activity: '+el(category)}${q?' · Search: '+el(q):''}<span>${trial ? 'Periode laporan · '+el(reportFrom)+' — '+el(reportTo) : 'Demo reporting · October 2026'}</span></div>
    </section>
    <section aria-label="${title}" class="dw-panel">
      ${trial?'':`<div class="dw-section-title"><div><h2 tabindex="-1">${title}</h2><p>${descriptions[dashboardTab]}</p></div>${actions}</div>`}
      ${subTabs[dashboardTab] ? dashSubtabs(subTabs[dashboardTab]) : ''}
      ${trial ? ctpExecutiveDashboard(xs,true,map)
        : showExecutiveCards ? ctpExecutiveDashboard(xs)+`<details class="dw-card ctp-supporting">
        <summary>Data pendukung dan analisis detail</summary>
        ${executiveSummary(xs)+participantOverview(xs)+dashSummary(xs)+dashboardEnrichment(xs)}
      </details>`
        : dashboardTab===0 ? map+executiveSummary(xs)+participantOverview(xs)+dashSummary(xs)
        : dashboardTab===1 ? dashASK(xs)
        : dashboardTab===2||dashboardTab===3 ? dashProgram(xs,dashboardSub[dashboardTab])
        : dashboardTab===4 ? dashTests(xs) : dashRaw(xs)}
      ${showExecutiveCards||trial?'':dashboardEnrichment(xs)}
    </section>
  </div>`;
}
function bindDashboardMap() {
  const frame = document.querySelector('.dw-grapari-map');
  function resizeMap() {
    const content = frame.contentDocument?.querySelector('main');
    if (!content) return;
    frame.removeEventListener('load',resizeMap);
    const observer = new ResizeObserver(() => {
      if (!frame.isConnected) {
        observer.disconnect();
        return;
      }
      frame.style.height = Math.ceil(content.getBoundingClientRect().height + 2) + 'px';
    });
    observer.observe(content);
  }
  frame?.addEventListener('load',resizeMap);
  if (frame) resizeMap();
}

globalThis.window?.addEventListener('message',event=>{
  const frame = document.querySelector('.dw-grapari-map');
  const data = event.data;
  if (!frame || event.origin!==location.origin || event.source!==frame.contentWindow) return;
  if (data?.type==='omniknow-national-map-open') {
    if (ctp!=='All CTPs' || !frame.closest('.canvas-national-map') ||
        !applyDashboardNationalMapTarget(data.channel,data.target)) return;
    render();
    const heading = document.getElementById('dashboard-map-distribution-title') ||
      document.querySelector('.dw-tabs [aria-current="page"]');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'start'});
    return;
  }
  if (data?.type!=='omniknow-map-scope' || data.channel!==dashboardChannelLabel() ||
      !['mapArea','mapRegion','unit','unitId'].every(key=>typeof data[key]==='string')) return;
  const before = JSON.stringify([dashboardReportAreas,ctpScope,region,dashboardUnit]);
  applyDashboardMapScope(data);
  if (before!==JSON.stringify([dashboardReportAreas,ctpScope,region,dashboardUnit])) render();
  if (data.activate===true && data.unit) {
    const heading = document.getElementById('canvas-ask-report-title') || document.getElementById('dashboard-map-distribution-title');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'start'});
  }
});

const askDrilldownCache = new Map();
function fetchAskDrilldownCached(queryStr) {
  if (askDrilldownCache.has(queryStr)) return askDrilldownCache.get(queryStr);
  const p = fetch('/api/local-ask-drilldown?'+queryStr).then(async r => {
    if (r.status===404) return null;
    if (!r.ok) throw new Error('ASK detail unavailable');
    return r.json();
  }).catch(err => {
    if (askDrilldownCache.get(queryStr) === p) askDrilldownCache.delete(queryStr);
    throw err;
  });
  if (askDrilldownCache.size >= 24) askDrilldownCache.delete(askDrilldownCache.keys().next().value);
  askDrilldownCache.set(queryStr, p);
  return p;
}

function bindDashboardAskDrilldown(report) {
  if (!report) return;
  const dimensionScope = new URLSearchParams(localLearningQuery());
  const localUnit = dashboardLocalUnit();
  if (localUnit) {
    for (const [key,value] of [['channel',localUnit[0]],['area',localUnit[1]],['region',localUnit[2]]]) {
      if (value && !dimensionScope.has(key)) dimensionScope.set(key,value);
    }
  }
  const scope = new URLSearchParams(dimensionScope);
  if (report.dataset.askDetailMonth) {
    const month = report.dataset.askDetailMonth;
    const lastDay = dashboardTrialMonthDate(month);
    lastDay.setUTCMonth(lastDay.getUTCMonth()+1,0);
    scope.set('from',month+'-01');
    scope.set('to',lastDay.toISOString().slice(0,10));
  }
  const scopeKey = `${dimensionScope}|${scope}`;
  const rosterMoM = scope.get('from')?.slice(0,7)===scope.get('to')?.slice(0,7);
  const score = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
  const count = new Intl.NumberFormat('id-ID');
  const unitLabel = row=>[row.unit,row.area || row.region || row.channel].filter(Boolean).join(' · ') || '—';
  const scoreLabel = value=>Number.isFinite(value) ? score.format(value) : '—';
  async function request(view,filters={}) {
    const isAvgQuadrant = report.querySelector('.canvas-quadrant')?.dataset.askQuadrantSummary==='avg';
    const useFullRange = view==='dimension' || view==='quadrant-summary' || view==='ranking' || (isAvgQuadrant && ['quadrant','roster'].includes(view));
    const query = new URLSearchParams(useFullRange?dimensionScope:scope);
    query.set('view',view);
    if (view==='quadrant' && isAvgQuadrant) query.set('mode','avg');
    for (const [key,value] of Object.entries(filters)) if (value!=='') query.set(key,value);
    query.set('activeAt',reportTo.slice(0,7));
    return fetchAskDrilldownCached(query.toString());
  }

  const rank = report.querySelector('[data-ask-ranking]');
  async function loadRanking() {
    if (!rank || !report.open || rank.dataset.loaded) return;
    rank.dataset.loaded = 'true';
    rank.setAttribute('aria-busy','true');
    const limit = Number(rank.dataset.askRanking);
    const bottomBy = rank.dataset.askRankingBottom || '';
    const priorMonth = rank.dataset.askRankingPrior;
    const priorShort = rank.dataset.askRankingPriorShort;
    const previousPosition = (previousScore,currentScore,available)=>{
      if (!available) return '—';
      if (!Number.isFinite(previousScore)) return '<small class="canvas-ask-rank-move">Belum dinilai bulan lalu</small>';
      const delta = currentScore-previousScore;
      const symbol = delta>0?'▲':delta<0?'▼':'→';
      const direction = delta>0?'Naik':delta<0?'Turun':'Tetap';
      return `<strong title="Skor ${el(priorMonth)}">${scoreLabel(previousScore)}</strong><small class="canvas-ask-rank-move ${delta>0?'is-up':delta<0?'is-down':''}" aria-label="${direction} ${scoreLabel(Math.abs(delta))} poin">${symbol} ${scoreLabel(Math.abs(delta))} poin</small>`;
    };
    let rankingMeta = { multiMonth: false, shortRange: '', monthCount: 1 };
    const fmt2 = new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
    const num2 = v => Number.isFinite(v) ? fmt2.format(v) : '—';
    const weightedAsk = row => [row.attitude,row.skill,row.knowledge].every(Number.isFinite)
      ? (row.attitude*4+row.skill*3+row.knowledge*3)/10 : null;
    const dimCell = (v, highlightLow) => {
      const low = highlightLow && Number.isFinite(v) && v < 80;
      return `<td class="canvas-ask-rank-num${low?' is-low':''}">${low?`<span>${num2(v)}</span>`:num2(v)}</td>`;
    };
    const rankingTable = (title,rows,comparison,opts={})=>{
      const isMulti = rankingMeta.multiMonth;
      const askScoreOnly = Boolean(opts.askScoreOnly);
      const showWeightedAsk = !askScoreOnly && rank.closest('.canvas-ask-rankings')?.classList.contains('is-unit');
      const omitCtp = Boolean(opts.omitCtp);
      const highlightLow = Boolean(opts.highlightLow);
      const sub = isMulti && rankingMeta.shortRange ? `<br><small style="font-weight:500;opacity:.78">(${el(rankingMeta.shortRange)})</small>` : '';
      if (askScoreOnly) {
        const avgLabel = rankingMeta.shortRange ? `Avg ASK<br><small style="font-weight:500;opacity:.78">(${el(rankingMeta.shortRange)})</small>` : 'Avg ASK';
        return `<div class="canvas-ask-rank-wrap"><table class="canvas-ask-rank-table" aria-label="${el(title)}">
         <thead><tr><th scope="col" class="canvas-ask-rank-no">Rank</th><th scope="col" class="canvas-ask-rank-nik">NIK</th><th scope="col" class="canvas-ask-rank-name">Nama</th><th scope="col">JOB</th><th scope="col">CTP</th><th scope="col">Area / Site</th><th scope="col">Unit</th><th scope="col">Mitra Pengelola</th><th scope="col" class="canvas-ask-rank-score">${avgLabel}</th></tr></thead>
         <tbody>${rows.map((row,index)=>`<tr><td class="canvas-ask-rank-no">${row.rank ?? (index+1)}</td><td class="canvas-ask-rank-nik">${el(row.id || '—')}</td><th scope="row" class="canvas-ask-rank-name">${el(row.name)}</th><td>${el(row.job || '—')}</td><td>${el(row.channel || '—')}</td><td>${el(row.areaSite || row.area || '—')}</td><td>${el(row.unit || '—')}</td><td>${el(csrMitra(row))}</td><td class="canvas-ask-rank-score"><strong>${num2(row.score)}</strong><small class="canvas-ask-rank-location">${row.threeMonthCount || 1} dari 3 bln</small></td></tr>`).join('')}</tbody>
        </table></div>`;
      }
      return `<div class="canvas-ask-rank-wrap"><table class="canvas-ask-rank-table" aria-label="${el(title)}">
       <thead><tr><th scope="col" class="canvas-ask-rank-no">Rank</th><th scope="col" class="canvas-ask-rank-name">CSR</th>${omitCtp?'':'<th scope="col">CTP</th>'}<th scope="col">Unit / Area</th><th scope="col">Mitra Pengelola</th>
        <th scope="col" class="canvas-ask-rank-num">${isMulti?`<abbr title="Rata-rata Attitude">Avg A</abbr>${sub}`:'<abbr title="Attitude">A</abbr>'}</th><th scope="col" class="canvas-ask-rank-num">${isMulti?`<abbr title="Rata-rata Skill">Avg S</abbr>${sub}`:'<abbr title="Skill">S</abbr>'}</th>
        <th scope="col" class="canvas-ask-rank-num">${isMulti?`<abbr title="Rata-rata Knowledge">Avg K</abbr>${sub}`:'<abbr title="Knowledge">K</abbr>'}</th>${showWeightedAsk?`<th scope="col" class="canvas-ask-rank-score" title="40% Attitude + 30% Skill + 30% Knowledge">${isMulti?'Avg ASK':'ASK'}<small class="canvas-ask-rank-sub">40/30/30</small></th>`:''}<th scope="col" class="canvas-ask-rank-score">${isMulti?`Avg Skor Akhir${sub}`:'Skor Akhir'}</th>
        ${!isMulti&&priorMonth?'<th scope="col" class="canvas-ask-rank-prior">MoM</th>':''}</tr></thead>
       <tbody>${rows.map((row,index)=>`<tr><td class="canvas-ask-rank-no">${row.rank ?? (index+1)}</td><th scope="row" class="canvas-ask-rank-name">${el(row.name)}<small class="canvas-ask-rank-sub">${el(row.id || '—')}</small></th>
        ${omitCtp?'':`<td>${el(row.channel || '—')}</td>`}<td><span class="canvas-ask-rank-unit">${el(row.unit || '—')}</span><small class="canvas-ask-rank-sub">${el(row.areaSite || row.area || '—')}</small></td><td>${el(csrMitra(row))}</td>
        ${dimCell(row.attitude,highlightLow)}${dimCell(row.skill,highlightLow)}${dimCell(row.knowledge,highlightLow)}
        ${showWeightedAsk?`<td class="canvas-ask-rank-score"><strong>${num2(weightedAsk(row))}</strong></td>`:''}
        <td class="canvas-ask-rank-score"><strong>${num2(row.score)}</strong>${isMulti?`<small class="canvas-ask-rank-location">${row.threeMonthCount || 1} dari 3 bln</small>`:''}</td>
        ${!isMulti&&priorMonth?`<td class="canvas-ask-rank-prior">${previousPosition(row.previousScore,row.score,comparison?.available)}</td>`:''}</tr>`).join('')}
       </tbody>
      </table></div>`;
    };
    const perfectExtrasBlock = (extras,comparison,opts={})=>{
      if (!extras?.length) return '';
      const scoreText = fmt2.format(extras[0].score);
      const label = `Lihat ${count.format(extras.length)} CSR lainnya dengan nilai sama (${scoreText})`;
      return `<details class="canvas-ask-rank-area canvas-ask-rank-extras"><summary>${label}</summary><div class="canvas-ask-rank-extras-scroll">${rankingTable(label,extras,comparison,opts)}</div></details>`;
    };
    const rankingCard = (title,rows,comparison,extras=[],opts={})=>`<article><h4>${el(title)}</h4>${rankingTable(title,rows,comparison,opts)}${perfectExtrasBlock(extras,comparison,opts)}</article>`;
    const areaBottom = areas=>{
      const title = 'Bottom '+limit+' per Area GraPARI';
      return `<article><h4>${title}</h4>${areas?.length?
        areas.map(area=>`<details class="canvas-ask-rank-area"${areas.length===1?' open':''}>
          <summary>${el(area.area)} <small>${count.format(area.total)} CSR dinilai</small></summary>
          ${rankingTable(title+' · '+area.area,area.rows,area.comparison,{omitCtp:true,highlightLow:true})}
        </details>`).join(''):'<p>Belum ada skor ASK GraPARI untuk area dalam cakupan ini.</p>'}</article>`;
    };
    const ctpTabbedRanks = groups=>{
      if (!groups?.length) return '<p>Belum ada skor ASK per CTP dalam cakupan ini.</p>';
      const saved = rank.dataset.activeCtp;
      const activeChannel = groups.some(g=>g.channel===saved) ? saved : groups[0].channel;
      rank.dataset.activeCtp = activeChannel;
      const tabs = groups.map(g=>{
        const selected = g.channel === activeChannel;
        return `<button type="button" class="canvas-ask-ctp-tab${selected?' is-active':''}" role="tab" aria-selected="${selected}" data-ctp-tab="${el(g.channel)}">${el(g.channel)} <span>(${count.format(g.total)})</span></button>`;
      }).join('');
      const panels = groups.map(g=>{
        const selected = g.channel === activeChannel;
        return `<div class="canvas-ask-ctp-panel" role="tabpanel" data-ctp-panel="${el(g.channel)}"${selected?'':' hidden'}>
          ${g.total?`<div class="canvas-ask-rank-grid">
            ${rankingCard(`Top ${limit} · ${g.channel}`,g.top,g.comparison,g.topPerfectExtras,{askScoreOnly:true})}
            ${rankingCard(`Bottom ${limit} · ${g.channel}`,g.bottom,g.comparison,g.bottomTieExtras,{askScoreOnly:true})}
          </div>`:'<p>Belum ada CSR dengan nilai lengkap 3 bulan untuk CTP ini.</p>'}
        </div>`;
      }).join('');
      return `<div class="canvas-ask-ctp-tabs" role="tablist" aria-label="Pilih CTP">${tabs}</div>${panels}`;
    };
    const locationRanks = (title,key,locations)=>{
      return `<article><h4>${title}</h4>${locations?.length?
        locations.map(location=>`<details class="canvas-ask-rank-area">
          <summary>${el(location.location)} <small>${count.format(location.total)} CSR dinilai</small></summary>
          ${rankingTable(title+' · '+location.location,location[key],location.comparison,{highlightLow:key==='bottom'})}
          ${key==='top'?perfectExtrasBlock(location.topPerfectExtras,location.comparison,{highlightLow:false}):''}
        </details>`).join(''):'<p>Belum ada skor ASK per lokasi dalam cakupan ini.</p>'}</article>`;
    };
    try {
      const start = new Date(reportTo.slice(0,7)+'-01T00:00:00Z');
      start.setUTCMonth(start.getUTCMonth()-2);
      const rankingFrom = start.toISOString().slice(0,10);
      const shortM = m => ASK_SHORT_MONTHS[m] || m;
      rankingMeta = {multiMonth:true,shortRange:`${shortM(rankingFrom.slice(0,7))}–${shortM(reportTo.slice(0,7))}`,monthCount:3};
      const result = await request('ranking',{from:rankingFrom,minMonths:3,limit,bottomBy});
      if (!rank.isConnected) return;
      const singleUnitList = !bottomBy && result?.total > 0 && result.total <= limit;
      const rankingNote = rankingMeta.multiMonth
        ? `<p class="canvas-ask-rank-note">Peringkat memakai rata-rata Skor Akhir ${el(rankingMeta.shortRange)}. CSR harus memiliki skor lengkap pada ketiga bulan, termasuk bulan terpilih.${singleUnitList?' Seluruh CSR yang memenuhi syarat di unit ini ditampilkan.':''}${bottomBy==='ctp'?' Daftar dihitung terpisah dalam tiap CTP.':bottomBy==='location'?' Daftar dihitung terpisah dalam tiap lokasi.':bottomBy?' Daftar Bottom dihitung dalam area masing-masing.':''}</p>`
        : priorMonth ? `<p class="canvas-ask-rank-note">${result?.comparison?.available
        ? `Peringkat dihitung dari Skor Akhir bulan ini (aturan sama dengan tab ASK Ranking; nilai sama mendapat peringkat yang sama). Kolom MoM menunjukkan skor bulan lalu (${el(priorShort.replace(/^vs /,''))}) dan arah perubahan skor.${singleUnitList?' Seluruh CSR dinilai di unit ini ditampilkan.':''}${bottomBy==='ctp'?' Daftar dihitung terpisah dalam tiap CTP.':bottomBy==='location'?' Daftar dihitung terpisah dalam tiap lokasi.':bottomBy?' Daftar Bottom dihitung dalam area masing-masing.':''}`
        : `Peringkat dihitung dari Skor Akhir bulan ini (nilai sama mendapat peringkat yang sama). Pembanding ${el(priorMonth)} belum tersedia untuk cakupan ini.`}</p>` : '';
      const unitAskNote = rank.closest('.canvas-ask-rankings')?.classList.contains('is-unit')
        ? '<p class="canvas-ask-rank-note">ASK 40/30/30 dihitung dari 40% Attitude, 30% Skill, dan 30% Knowledge. Peringkat tetap mengikuti Skor Akhir dari sumber.</p>' : '';
      const rankedContent = bottomBy==='ctp' ? ctpTabbedRanks(result?.rankingsByCtp)
        : result?.total ? `<div class="canvas-ask-rank-grid">${singleUnitList
          ? rankingCard('Semua CSR di unit ini · skor tertinggi ke terendah',result.top,result.comparison)
          : bottomBy==='location'
          ? `${locationRanks('Top '+limit+' per Lokasi','top',result.rankingsByLocation)}${locationRanks('Bottom '+limit+' per Lokasi','bottom',result.rankingsByLocation)}`
          : `${rankingCard('Top '+limit,result.top,result.comparison,result.topPerfectExtras)}${bottomBy
          ? areaBottom(result.bottomByArea)
          : rankingCard('Bottom '+limit,result.bottom,result.comparison,result.bottomTieExtras,{highlightLow:true})}`}</div>`
        : '<p>Belum ada CSR dengan nilai lengkap 3 bulan dalam periode ini.</p>';
      rank.innerHTML = !result ? '<p>Daftar nama ASK belum diaktifkan di server lokal.</p>'
        : `${rankingNote}${unitAskNote}${rankedContent}`;
      rank.querySelectorAll('[data-ctp-tab]').forEach(btn=>btn.addEventListener('click',()=>{
        const target = btn.dataset.ctpTab;
        rank.dataset.activeCtp = target;
        rank.querySelectorAll('[data-ctp-tab]').forEach(b=>{
          const on = b.dataset.ctpTab === target;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        rank.querySelectorAll('[data-ctp-panel]').forEach(p=>{
          p.hidden = p.dataset.ctpPanel !== target;
        });
      }));
      alignNumericTableCells(rank);
    } catch {
      delete rank.dataset.loaded;
      if (rank.isConnected) rank.textContent = 'Peringkat ASK belum bisa dimuat.';
    } finally {
      rank.removeAttribute('aria-busy');
    }
  }
  report.addEventListener('toggle',loadRanking);
  loadRanking();

  function bindNamesList(panel) {
    let state;
    const form = panel.querySelector('.canvas-ask-drill-search');
    const search = form.elements.namedItem('q');
    const order = form.elements.namedItem('sort');
    const channelFilter = form.elements.namedItem('channel');
    const areaFilter = form.elements.namedItem('listArea');
    const unitFilter = form.elements.namedItem('listUnit');
    const jobFilter = form.elements.namedItem('listJob');
    const rows = panel.querySelector('.canvas-ask-drill-rows');
    const previous = panel.querySelector('[data-ask-page="previous"]');
    const next = panel.querySelector('[data-ask-page="next"]');
    const status = panel.querySelector('.canvas-ask-drill-pager [role="status"]');
    const pageSize = 20;
    let requestId = 0;

    async function loadNames() {
      const id = ++requestId;
      const {code,offset,query,sort,filters,view,band,channel,listArea,listUnit,listJob,namesOnly,unitDetails} = state;
      const isDimension = Boolean(filters);
      const multiMonth = (isDimension || view==='talent') && dimensionScope.get('from').slice(0,7)!==dimensionScope.get('to').slice(0,7);
      previous.disabled = next.disabled = true;
      status.textContent = '';
      rows.setAttribute('aria-busy','true');
      rows.innerHTML = '<p class="luna-loading"><span class="luna-spinner" aria-hidden="true"></span><span>Memuat daftar CSR…</span></p>';
      try {
        const result = await request(view || (isDimension?'dimension':'quadrant'),{...(filters || (view==='talent'?{band}:view==='roster'?{}:{quadrant:code})),channel,listArea,listUnit,listJob,offset,q:query,sort});
        if (id!==requestId || !panel.isConnected) return;
        if (result?.options) {
          for (const [control,values,label,value] of [[areaFilter,result.options.areas,'Semua area / site',listArea],[unitFilter,result.options.units,'Semua unit',listUnit],[jobFilter,result.options.jobs || [],'Semua JOB',listJob]]) {
            if (!control) continue;
            control.innerHTML = `<option value="">${label}</option>`+values.map(item=>`<option value="${el(item)}">${el(item)}</option>`).join('');
            control.value = value || '';
          }
        }
        const renderRosterRankTable = () => {
          const isMulti = Boolean(result.multiMonth && Array.isArray(result.periodRange));
          const shortM = m => (typeof ASK_SHORT_MONTHS!=='undefined' && ASK_SHORT_MONTHS[m]) || m;
          const shortRange = isMulti ? (result.periodRange[0]===result.periodRange[1] ? shortM(result.periodRange[0]) : `${shortM(result.periodRange[0])}–${shortM(result.periodRange[1])}`) : '';
          const sub = isMulti && shortRange ? `<br><small style="font-weight:500;opacity:.78">(${el(shortRange)})</small>` : '';
          const rosterMonths = isMulti ? (result.months || []) : [];
          const curMonthLbl = result.currentMonth ? ` ${shortM(result.currentMonth)}` : '';
          const fmt2 = new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
          const num2 = v => Number.isFinite(v) ? fmt2.format(v) : '—';
          return `<div class="canvas-ask-rank-wrap"><table class="canvas-ask-rank-table"><thead><tr><th scope="col" class="canvas-ask-rank-no">No.</th><th scope="col" class="canvas-ask-rank-nik">NIK</th><th scope="col" class="canvas-ask-rank-name">Nama</th><th scope="col">JOB</th><th scope="col">CTP</th><th scope="col">Area / Site</th><th scope="col">Unit</th><th scope="col">Mitra Pengelola</th>${rosterMonths.map(m=>`<th scope="col" class="canvas-ask-rank-num">ASK ${el(shortM(m))}</th>`).join('')}<th scope="col" class="canvas-ask-rank-score">${isMulti?`Avg ASK${sub}`:`ASK${el(curMonthLbl)}`}</th></tr></thead><tbody>${result.rows.map((row,idx)=>`<tr><td class="canvas-ask-rank-no">${result.offset+idx+1}</td><td class="canvas-ask-rank-nik">${el(row.id || '—')}</td><th scope="row" class="canvas-ask-rank-name">${el(row.name)}</th><td>${el(row.job || '—')}</td><td>${el(row.channel || '—')}</td><td>${el(row.areaSite || row.area || '—')}</td><td>${el(row.unit || '—')}</td><td>${el(csrMitra(row))}</td>${rosterMonths.map(m=>`<td class="canvas-ask-rank-num">${num2(row.scores?.[m])}</td>`).join('')}<td class="canvas-ask-rank-score"><strong>${num2(row.score)}</strong>${isMulti?`<small class="canvas-ask-rank-location">${row.threeMonthCount || 1} bln</small>`:''}</td></tr>`).join('')}</tbody></table></div>`;
        };
        rows.innerHTML = !result ? '<p>Daftar nama ASK belum diaktifkan di server lokal.</p>'
          : !result.rows.length ? '<p>Tidak ada nama CSR yang cocok.</p>'
          : namesOnly ? `<div class="tablewrap"><table><thead><tr><th>Nama CSR</th><th>Mitra Pengelola</th></tr></thead><tbody>${result.rows.map(row=>`<tr><th scope="row">${el(row.name)}</th><td>${el(csrMitra(row))}</td></tr>`).join('')}</tbody></table></div>`
          : unitDetails ? `<div class="canvas-ask-rank-wrap"><table class="canvas-ask-rank-table"><thead><tr><th scope="col">NIK</th><th scope="col">Nama</th><th scope="col">Area</th><th scope="col">Region</th><th scope="col">Unit / Site</th><th scope="col">Mitra Pengelola</th>${multiMonth?'<th scope="col">Bulan penilaian</th>':''}<th scope="col">Nilai ${el({attitude:'Attitude',skill:'Skill',knowledge:'Knowledge'}[filters.dimension] || 'ASK')}</th></tr></thead><tbody>${result.rows.map(row=>`<tr><td>${el(row.id || '—')}</td><th scope="row">${el(row.name)}</th><td>${el(row.area || '—')}</td><td>${el(row.region || '—')}</td><td>${el(row.unit || row.areaSite || '—')}</td><td>${el(row.mitraPengelola || '—')}</td>${multiMonth?`<td>${el(dashboardTrialFormatMonth(row.month))}</td>`:''}<td class="is-num">${scoreLabel(row.dimensionScore)}</td></tr>`).join('')}</tbody></table></div>`
          : view==='roster' ? renderRosterRankTable()
          : `<table><thead><tr><th scope="col">NIK</th><th scope="col">Nama</th><th scope="col">CTP</th><th scope="col">Area / Site</th><th scope="col">Unit</th><th scope="col">Mitra Pengelola</th>${multiMonth?'<th scope="col">Bulan penilaian</th>':''}<th scope="col">${isDimension?el({attitude:'Attitude',skill:'Skill',knowledge:'Knowledge'}[filters.dimension]):'ASK'} /100</th></tr></thead>
            <tbody>${result.rows.map(row=>`<tr><td>${el(row.id || '—')}</td><th scope="row">${el(row.name)}</th><td>${el(row.channel || '—')}</td><td>${el(row.areaSite || row.area || '—')}</td><td>${el(row.unit || '—')}</td><td>${el(csrMitra(row))}</td>
             ${multiMonth?`<td>${el(dashboardTrialFormatMonth(row.month))}</td>`:''}<td class="is-num">${scoreLabel(isDimension?row.dimensionScore:row.score)}</td></tr>`).join('')}</tbody></table>`;
        if (result?.rows.length) {
          const end = result.offset + result.rows.length;
          status.textContent = `${count.format(result.offset+1)}–${count.format(end)} dari ${count.format(result.total)} ${multiMonth?'penilaian':'CSR'}`;
          previous.disabled = result.offset===0;
          next.disabled = end>=result.total;
        }
      } catch {
        if (id===requestId && panel.isConnected) rows.textContent = 'Daftar CSR belum bisa dimuat.';
      } finally {
        if (id===requestId) rows.removeAttribute('aria-busy');
      }
    }

    const applyListFilters = ()=>{
      Object.assign(state,{offset:0,query:search.value.trim(),sort:order.value,...(channelFilter?{channel:channelFilter.value,listArea:areaFilter.value,listUnit:unitFilter.value,listJob:jobFilter?.value || ''}:{})});
      loadNames();
    };
    form.addEventListener('submit',event=>{
      event.preventDefault();
      applyListFilters();
    });
    order.addEventListener('change',applyListFilters);
    channelFilter?.addEventListener('change',()=>{areaFilter.value='';unitFilter.value='';if(jobFilter)jobFilter.value='';applyListFilters()});
    areaFilter?.addEventListener('change',()=>{unitFilter.value='';if(jobFilter)jobFilter.value='';applyListFilters()});
    unitFilter?.addEventListener('change',()=>{if(jobFilter)jobFilter.value='';applyListFilters()});
    jobFilter?.addEventListener('change',applyListFilters);
    previous.addEventListener('click',()=>{state.offset -= pageSize;loadNames()});
    next.addEventListener('click',()=>{state.offset += pageSize;loadNames()});

    return {
      show(selection) {
        state = selection;
        const breakdown = panel.querySelector('.canvas-ask-drill-breakdown');
        breakdown.textContent = state.segmentCounts || '';
        breakdown.hidden = !state.segmentCounts;
        search.value = state.query;
        order.value = state.sort;
        loadNames();
      },
      cancel() {requestId++},
    };
  }

  const selection = details=>({scope:scopeKey,offset:0,query:'',channel:'',listArea:'',listUnit:'',listJob:'',sort:'name-asc',...details});
  const roster = report.querySelector('[data-ask-roster]');
  if (roster) {
    const list = bindNamesList(roster);
    let loaded = false;
    roster.addEventListener('toggle',()=>{
      if (roster.open && !loaded) {
        loaded = true;
        list.show(selection({view:'roster',channel:'',listArea:'',listUnit:'',listJob:''}));
      }
    });
  }
  const inline = report.querySelector('#canvas-ask-quadrant-csr');
  const inlineTitle = inline.querySelector('h4');
  const inlineList = bindNamesList(inline);
  let quadrantButtons = [...report.querySelectorAll('[data-ask-quadrant-code]')];
  let quadrantTrigger;
  function showQuadrant() {
    const {code,label} = dashboardAskQuadrantState;
    inlineTitle.textContent = 'Daftar CSR · '+code;
    inline.querySelector('[data-ask-list-scope]').textContent = label+' · '+inline.dataset.askScope;
    inline.hidden = false;
    for (const button of quadrantButtons) {
      button.setAttribute('aria-pressed',String(button.dataset.askQuadrantCode===code));
    }
    inlineList.show(dashboardAskQuadrantState);
  }
  const bindQuadrantButtons = () => {
    quadrantButtons = [...report.querySelectorAll('[data-ask-quadrant-code]')];
    quadrantButtons.forEach(button=>button.addEventListener('click',()=>{
      const {askQuadrantCode:code,askQuadrantBreakdown:segmentCounts} = button.dataset;
      const label = button.querySelector('.canvas-quadrant-summary').textContent;
      dashboardAskQuadrantState = selection({code,label,segmentCounts});
      quadrantTrigger = button;
      showQuadrant();
      inlineTitle.focus({preventScroll:true});
      inline.scrollIntoView({block:'nearest'});
    }));
  };
  bindQuadrantButtons();
  const quadrantCard = report.querySelector('.canvas-quadrant[data-ask-quadrant-summary="avg"]');
  if (quadrantCard && typeof dashboardAskQuadrants === 'function') {
    request('quadrant-summary').then(res => {
      if (!res || !quadrantCard.isConnected) return;
      const tmp = document.createElement('div');
      tmp.innerHTML = dashboardAskQuadrants(res.quadrants, null, {
        scope: quadrantCard.dataset.askQuadrantScope || '',
        multiMonth: true,
        ytd: dashboardTrialWindow==='ytd',
        dimensions: ['Attitude','Skill','Knowledge'],
        bySegment: res.bySegment,
      });
      const updated = tmp.firstElementChild;
      if (!updated) return;
      quadrantCard.innerHTML = updated.innerHTML;
      bindQuadrantButtons();
    }).catch(()=>{});
  }
  inline.querySelector('[data-ask-clear-quadrant]').addEventListener('click',()=>{
    inlineList.cancel();
    inline.hidden = true;
    dashboardAskQuadrantState = null;
    for (const button of quadrantButtons) button.setAttribute('aria-pressed','false');
    quadrantTrigger?.focus();
  });
  if (dashboardAskQuadrantState?.scope===scopeKey) {
    quadrantTrigger = quadrantButtons.find(button=>button.dataset.askQuadrantCode===dashboardAskQuadrantState.code);
    if (quadrantTrigger) showQuadrant();
  } else dashboardAskQuadrantState = null;

  const dialog = document.getElementById('canvas-ask-drill');
  if (!dialog) return;
  const dialogList = bindNamesList(dialog);
  function openNames() {
    dialog.querySelector('h3').textContent = dashboardAskDrillState.label;
    dialog.classList.toggle('is-names-only',Boolean(dashboardAskDrillState.namesOnly));
    if (!dialog.open) dialog.showModal();
    dialogList.show(dashboardAskDrillState);
  }
  report.querySelectorAll('[data-ask-names]').forEach(button=>button.addEventListener('click',()=>{
    const {askNames,askNamesLabel:label} = button.dataset;
    dashboardAskDrillState = selection({filters:JSON.parse(askNames),label,namesOnly:button.hasAttribute('data-ask-names-only'),unitDetails:button.hasAttribute('data-ask-unit-details')});
    openNames();
  }));
  document.querySelectorAll('[data-ask-talent-band]').forEach(button=>button.addEventListener('click',()=>{
    dashboardAskDrillState = selection({view:'talent',band:button.dataset.askTalentBand,label:'Daftar CSR · '+button.dataset.askTalentLabel});
    openNames();
  }));
  dialog.addEventListener('close',()=>{
    dialogList.cancel();
    if (dialog.isConnected) dashboardAskDrillState = null;
  });
  if (dashboardAskDrillState?.scope===scopeKey) openNames();
  else dashboardAskDrillState = null;
}

function bindDashboard(){
  bindDashboardMap();
  document.querySelectorAll('[data-executive-channel]').forEach(panel=>panel.addEventListener('toggle',()=>{
    if (panel.isConnected) dashboardExecutiveDisclosures.set(panel.dataset.executiveChannel,panel.open);
  }));
  document.querySelectorAll('.canvas-kpi[data-kpi]').forEach(card=>card.addEventListener('toggle',()=>{
    if (!card.isConnected) return;
    if (card.open) dashboardOpenKpis.add(card.dataset.kpi);
    else dashboardOpenKpis.delete(card.dataset.kpi);
  }));
  document.querySelectorAll('details[data-learning-disclosure]').forEach(disclosure=>disclosure.addEventListener('toggle',()=>{
    if (!disclosure.isConnected) return;
    const key = disclosure.dataset.learningDisclosure;
    if (disclosure.open) {dashboardLearningOpen.add(key);dashboardLearningClosed.delete(key)}
    else {dashboardLearningOpen.delete(key);dashboardLearningClosed.add(key)}
  }));
  bindDashboardHardSkill();
  const askReport = document.querySelector('.canvas-ask-report');
  const rememberAskReport = open=>{
    if (ctp==='All CTPs') dashboardNationalAskReportOpen = open;
    else dashboardAskReportOpen = open;
  };
  askReport?.querySelector('summary')?.addEventListener('click',()=>{
    rememberAskReport(!askReport.open);
  });
  askReport?.addEventListener('toggle',()=>{
    if (askReport.isConnected) rememberAskReport(askReport.open);
  });
  const reportTabs = [...document.querySelectorAll('[data-dashboard-report-tab]')];
  const selectReportTab = key=>{
    if (!reportTabs.length) return;
    dashboardReportTab = key;
    const reportView = reportTabs[0].closest('.ctp-trial');
    if (reportView) reportView.dataset.activeReport = key;
    try {sessionStorage.setItem('omniknow-report-tab',key);} catch {}
    document.querySelectorAll('[data-dashboard-executive-tab]').forEach(panel=>{
      panel.hidden = panel.dataset.dashboardExecutiveTab!==key;
    });
    document.querySelectorAll('[data-dashboard-map-tab]').forEach(panel=>{
      panel.hidden = panel.dataset.dashboardMapTab!==key;
    });
    document.querySelectorAll('[data-dashboard-kpi-tab]').forEach(group=>{
      group.hidden = group.dataset.dashboardKpiTab!==key;
    });
    for (const tab of reportTabs) {
      const selected = tab.dataset.dashboardReportTab===key;
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    }
    if (key==='ask' && askReport) {
      rememberAskReport(true);
      askReport.open = true;
    }
    if (key==='training') loadLocalLearningReport();
  };
  reportTabs.forEach((tab,index)=>{
    tab.addEventListener('click',()=>selectReportTab(tab.dataset.dashboardReportTab));
    tab.addEventListener('keydown',event=>{
      const next = {
        ArrowLeft:(index+reportTabs.length-1)%reportTabs.length,
        ArrowRight:(index+1)%reportTabs.length,
        Home:0, End:reportTabs.length-1,
      }[event.key];
      if (next===undefined) return;
      event.preventDefault();
      const target = reportTabs[next];
      selectReportTab(target.dataset.dashboardReportTab);
      target.focus();
    });
  });
  document.querySelectorAll('[data-dashboard-jump]').forEach(button=>button.addEventListener('click',()=>{
    const destination = button.dataset.dashboardJump;
    if (destination==='ask' && askReport) {
      selectReportTab('ask');
      askReport.querySelector('summary')?.focus({preventScroll:true});
      askReport.scrollIntoView({block:'start'});
    } else if (destination==='training') {
      selectReportTab('training');
      const training = document.getElementById('canvas-training-summary-title');
      training?.focus({preventScroll:true});
      training?.scrollIntoView({block:'start'});
    } else if (destination==='bad-ticket') {
      selectReportTab('training');
      openDashboardBadTickets();
    } else if (destination==='ask-comparison') {
      selectReportTab('ask');
      const target = document.getElementById('canvas-ask-comparison');
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'start'});
    } else if (destination==='ask-ranking') {
      selectReportTab('ask');
      const target = document.getElementById('canvas-ask-ranking-title');
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'start'});
    }
  }));
  askReport?.querySelectorAll('[data-ask-pass-group]').forEach(disclosure=>disclosure.addEventListener('toggle',()=>{
    if (disclosure.isConnected) dashboardAskPassDisclosures.set(disclosure.dataset.askPassGroup,disclosure.open);
  }));
  askReport?.addEventListener('click',event=>{
    const boxTab = event.target.closest('[data-pass-box-tab]');
    if (boxTab) {
      const boxName = boxTab.dataset.passBoxName;
      const tabId = boxTab.dataset.passBoxTab;
      dashboardAskPassDisclosures.set(`box:${boxName}`,tabId);
      const box = boxTab.closest('.canvas-pass-box');
      box?.querySelectorAll('[data-pass-box-tab]').forEach(btn=>{
        btn.setAttribute('aria-selected',String(btn.dataset.passBoxTab===tabId));
      });
      box?.querySelectorAll('[data-pass-box-panel]').forEach(panel=>{
        panel.hidden = panel.dataset.passBoxPanel!==`${boxName}:${tabId}`;
      });
      return;
    }
    const regionBtn = event.target.closest('[data-pass-region-name]');
    if (regionBtn) {
      const ch = regionBtn.dataset.passRegionChannel;
      const areaVal = regionBtn.dataset.passRegionArea;
      const regionVal = regionBtn.dataset.passRegionName;
      if (ch) ctp = ch;
      dashboardReportAreas = null;
      area = 'All Areas';
      ctpScope = areaVal || 'All locations';
      region = regionVal || 'All Regions';
      dashboardUnit = '';
      renderDashboardFilters();
      return;
    }
    const groupTab = event.target.closest('[data-pass-group-tab]');
    if (groupTab) {
      const selected = groupTab.dataset.passGroupTab;
      dashboardAskPassDisclosures.set('active-group',selected);
      const body = groupTab.closest('.canvas-ask-pass-body');
      body?.querySelectorAll('[data-pass-group-tab]').forEach(btn=>{
        btn.setAttribute('aria-selected',String(btn.dataset.passGroupTab===selected));
      });
      body?.querySelectorAll('[data-pass-group-panel]').forEach(panel=>{
        panel.hidden = panel.dataset.passGroupPanel!==selected;
      });
      return;
    }
    const tab = event.target.closest('[data-pass-dim-group]');
    if (!tab) return;
    const group = tab.dataset.passDimGroup;
    const index = Number(tab.dataset.passDimIndex);
    dashboardAskPassDisclosures.set(`dim:${group}`,index);
    const parent = tab.closest('.canvas-ask-pass-regions');
    parent?.querySelectorAll('[data-pass-dim-group]').forEach(btn=>{
      btn.setAttribute('aria-selected',String(Number(btn.dataset.passDimIndex)===index));
    });
    parent?.querySelectorAll('[data-pass-dim-panel]').forEach(panel=>{
      panel.hidden = panel.dataset.passDimPanel!==`${group}:${index}`;
    });
  });
  const segmentPass = askReport?.querySelector('.canvas-ask-segment-pass');
  segmentPass?.addEventListener('click',event=>{
    const trigger = event.target.closest('[data-ask-donut-location]');
    if (!trigger) return;
    const target = document.getElementById(trigger.dataset.askDonutLocation);
    const expand = target.hidden;
    segmentPass.querySelectorAll('.canvas-pass-donut-locations').forEach(panel=>{panel.hidden = panel!==target || !expand;});
    segmentPass.querySelectorAll('button[data-ask-donut-location]').forEach(button=>{
      button.setAttribute('aria-expanded',String(expand && button.dataset.askDonutLocation===target.id));
    });
    if (expand) target.focus();
  });
  bindDashboardAskDrilldown(askReport);
  if (document.querySelector('.ctp-executive')) {
    loadLocalAskReport();
    loadLocalLearningReport();
  }
  (()=>{
    const dlg=document.getElementById('trialPeriodDialog');
    const trigger=document.getElementById('trialPeriodTrigger');
    const grid=document.getElementById('trialPeriodGrid');
    const summaryBox=document.getElementById('trialPeriodSummary');
    const yearLbl=document.getElementById('trialPeriodYearLabel');
    if(!dlg||!trigger||!grid)return;
    const {local,dated}=dashboardTrialKnownMonths();
    const knownMonths=[...new Set([...local,...dated].filter(month=>/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)))].sort();
    const availableMonths=new Set(knownMonths);
    const years=[...new Set([Number(reportTo.slice(0,4)),...knownMonths.map(m=>Number(m.slice(0,4)))])].filter(Number.isFinite).sort();
    const minY=years.length?Math.min(...years):2026,maxY=years.length?Math.max(...years):2026;
    let draftYear=Number(reportTo.slice(0,4))||2026;
    let draftMonth=reportTo.slice(0,7);
    let draftMode=dashboardTrialWindow==='range'?'range':'month';
    let draftStart=reportFrom.slice(0,7),draftEnd=reportTo.slice(0,7);
    const applyButton=document.getElementById('trialPeriodApply');
    const monthNamesShort=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
    const renderGrid=()=>{
      yearLbl.textContent=String(draftYear);
      dlg.querySelectorAll('[data-trial-period-mode]').forEach(btn=>{
        const selected=btn.dataset.trialPeriodMode===draftMode;
        btn.setAttribute('aria-pressed',String(selected));
        btn.classList.toggle('is-active',selected);
      });
      const prevBtn=document.getElementById('trialPeriodPrevYear'),nextBtn=document.getElementById('trialPeriodNextYear');
      if(prevBtn)prevBtn.disabled=draftYear<=minY;
      if(nextBtn)nextBtn.disabled=draftYear>=maxY;
      grid.innerHTML=monthNamesShort.map((lbl,i)=>{
        const ym=`${draftYear}-${String(i+1).padStart(2,'0')}`;
        const available=availableMonths.has(ym);
        const edge=draftMode==='range' ? ym===draftStart || ym===draftEnd : ym===draftMonth;
        const between=draftMode==='range' && draftStart && draftEnd && ym>draftStart && ym<draftEnd;
        return `<button type="button" class="ask-period-month${edge?' is-edge':between?' is-in-range':''}" data-ym="${ym}" aria-pressed="${Boolean(edge||between)}"${available?'':' disabled title="Data belum tersedia"'}>${lbl}</button>`;
      }).join('');
      grid.querySelectorAll('.ask-period-month').forEach(btn=>btn.addEventListener('click',()=>{
        const selected=btn.dataset.ym;
        if(draftMode==='range') {
          if(!draftStart || draftEnd) {draftStart=selected;draftEnd='';}
          else [draftStart,draftEnd]=[draftStart,selected].sort();
        } else draftMonth=selected;
        renderGrid();
      }));
      if(summaryBox){
        if(draftMode==='range') {
          const count=draftStart&&draftEnd ? (Number(draftEnd.slice(0,4))-Number(draftStart.slice(0,4)))*12+Number(draftEnd.slice(5))-Number(draftStart.slice(5))+1 : 0;
          summaryBox.innerHTML=draftStart&&draftEnd
            ? `Terpilih: <strong>${el(dashboardTrialFormatMonth(draftStart))} – ${el(dashboardTrialFormatMonth(draftEnd))}</strong> · <strong>${count} bulan</strong>`
            : draftStart ? `Awal: <strong>${el(dashboardTrialFormatMonth(draftStart))}</strong> · Pilih bulan akhir.`
            : 'Pilih bulan awal, lalu bulan akhir. Rentang ini berlaku untuk seluruh dashboard.';
        } else {
          const monthName=ASK_FULL_MONTHS[draftMonth]||draftMonth;
          summaryBox.innerHTML=availableMonths.has(draftMonth)
            ? `Terpilih: <strong>${monthName} ${draftMonth.slice(0,4)}</strong> · <strong>1 bulan</strong>`
            : `Data <strong>${monthName} ${draftMonth.slice(0,4)}</strong> belum tersedia.`;
        }
      }
      if(applyButton)applyButton.disabled=draftMode==='range' ? !draftStart||!draftEnd : !availableMonths.has(draftMonth);
    };
    dlg.querySelectorAll('[data-trial-period-mode]').forEach(btn=>btn.addEventListener('click',()=>{
      draftMode=btn.dataset.trialPeriodMode;
      if(draftMode==='range') {draftStart='';draftEnd='';}
      renderGrid();
    }));
    trigger.addEventListener('click',()=>{
      draftMonth=reportTo.slice(0,7);
      draftMode=dashboardTrialWindow==='range'?'range':'month';
      draftStart=reportFrom.slice(0,7);
      draftEnd=reportTo.slice(0,7);
      draftYear=Number(draftMonth.slice(0,4))||2026;
      renderGrid();
      dlg.showModal();
    });
    document.getElementById('trialPeriodPrevYear')?.addEventListener('click',()=>{draftYear-=1;renderGrid()});
    document.getElementById('trialPeriodNextYear')?.addEventListener('click',()=>{draftYear+=1;renderGrid()});
    document.getElementById('trialPeriodClose')?.addEventListener('click',()=>dlg.close());
    document.getElementById('trialPeriodCancel')?.addEventListener('click',()=>dlg.close());
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
    document.getElementById('trialPeriodApply')?.addEventListener('click',()=>{
      if(draftMode==='range' ? !draftStart||!draftEnd : !availableMonths.has(draftMonth))return;
      dlg.close();
      if(draftMode==='range') setDashboardTrialPeriod('range',draftEnd,draftStart);
      else setDashboardTrialPeriod('month',draftMonth);
      renderDashboardFilters('trialPeriodTrigger');
    });
  })();
  document.querySelectorAll('[data-canvas-dialog]').forEach(button=>button.addEventListener('click',()=>{
    document.getElementById(button.dataset.canvasDialog)?.showModal();
  }));
  document.querySelector('[data-dashboard-ask-detail]')?.addEventListener('click',()=>{
    localAskWindow = dashboardTrialWindow==='ytd' ? 'ytd' : dashboardTrialWindow==='quarter' ? 'quarter' : 'month';
    localAskMonth = askReport?.dataset.askDetailMonth || reportTo.slice(0,7);
    const unit = dashboardLocalUnit();
    localAskChannel = unit?.[0] || (ctp==='All CTPs' ? '' : dashboardChannelLabel());
    localAskModel = '';
    Object.assign(localAskLocation,{area:unit?.[1] || '',region:unit?.[2] || '',unit:unit ? dashboardUnit : ''});
    page = 3;
    render();
  });
  document.querySelectorAll('[data-clear-filter]').forEach(button=>button.addEventListener('click',()=>{
    const key = button.dataset.clearFilter;
    if (key==='ctp') {
      ctp='All CTPs'; area='All Areas'; region='All Regions'; ctpScope='All locations';
      dashboardReportAreas=null; dashboardUnit='';
    } else if (key==='areas' || key==='scope') {
      dashboardReportAreas=null; area='All Areas'; ctpScope='All locations'; region='All Regions'; dashboardUnit='';
    } else if (key==='region') {
      region='All Regions'; dashboardUnit='';
    } else if (key==='unit') {
      dashboardUnit='';
    } else if (key==='category') {
      category='All Categories';
    } else if (key==='q') {
      q='';
    }
    resetHardSkillDrilldown();
    renderDashboardFilters('dashboardResetFilters');
  }));
  document.getElementById('dashboardResetFilters')?.addEventListener('click',()=>{
    area='All Areas';
    region='All Regions';
    ctpScope='All locations';
    dashboardReportAreas=null;
    category='All Categories';
    trendWindow='MoM';
    q='';
    dashboardUnit='';
    dashboardRawQuery='';
    dashboardRawPage=0;
    if (document.querySelector('.dw-wall-filters')) {
      resetDashboardTrialPeriod();
      resetHardSkillDrilldown();
    }
    renderDashboardFilters('dashboardResetFilters');
  });
  const dropdown = document.querySelector('.dw-area-dropdown');
  if (dropdown) {
    const all = dropdown.querySelector('#dashboardAreaAll');
    all.indeterminate = Boolean(dashboardReportAreas?.length);
    dropdown.addEventListener('change',({target})=>{
      const value = target.dataset.dashboardArea;
      if (!value) return;
      const choices = dashboardAreaChoices();
      const selected = new Set(dashboardReportAreas ?? choices);
      if (value==='all') setDashboardReportAreas(target.checked ? choices : []);
      else {
        if (target.checked) selected.add(value);
        else selected.delete(value);
        setDashboardReportAreas([...selected]);
      }
      renderDashboardFilters(target.id);
    });
    dropdown.addEventListener('keydown',event=>{
      if (event.key==='Escape' && dropdown.open) {
        dropdown.open = false;
        dropdown.querySelector('summary').focus();
        event.preventDefault();
      }
    });
  }
  const locationFilters = {
    dashboardRegion(value){region=value;dashboardUnit=''},
    dashboardSite(value){
      const site = dashboardSiteUnits(dashboardSiteChannel()).find(item=>item.name===value);
      if (site) locationFilters.dashboardUnit(site.key);
      else applyDashboardMapScope({});
    },
    dashboardUnit(value){
      dashboardUnit=value;
      const selection=dashboardLocalUnit();
      if (selection) {
        ctpScope=selection[1] || 'All locations';
        region=selection[2] || 'All Regions';
      }
    },
  };
  for (const [id,apply] of Object.entries(locationFilters)) {
    document.getElementById(id)?.addEventListener('change',event=>{
      apply(event.target.value);
      dashboardRawPage=0;
      renderDashboardFilters(id);
    });
  }
  document.querySelectorAll('[data-dash-channel]').forEach(button=>button.addEventListener('click',()=>{
    selectDashboardChannel(button.dataset.dashChannel);
    if (dashboardTrial && dashboardHasLocalMap()) setDashboardTrialPeriod(dashboardTrialWindow,reportTo.slice(0,7));
    render();
    document.querySelector('.dw-tabs [aria-current]')?.focus({preventScroll:true});
  }));
  document.querySelectorAll('[data-dash-tab]').forEach(b=>b.addEventListener('click',()=>{if(Number(b.dataset.dashTab)===5){dashboardSub[5]=(dashboardTab===2||dashboardTab===3||(dashboardTab===4&&dashboardSub[4]==='Reguler Try Out'))?'Programs':'Agents';dashboardRawQuery=(dashboardSub[5]==='Programs'?dashboardSub[dashboardTab]:'')}dashboardTab=Number(b.dataset.dashTab);if(b.dataset.dashOpenSub)dashboardSub[dashboardTab]=b.dataset.dashOpenSub;dashboardRawPage=0;render();document.querySelector('.dw-panel h2')?.focus({preventScroll:true})}));document.querySelectorAll('[data-dash-sub]').forEach(b=>b.addEventListener('click',()=>{dashboardSub[dashboardTab]=b.dataset.dashSub;dashboardRawQuery='';dashboardRawPage=0;render();document.querySelector('.dw-subtabs .active')?.focus({preventScroll:true})}));document.querySelectorAll('[data-dash-group]').forEach(b=>b.addEventListener('click',()=>{dashboardGroup=b.dataset.dashGroup;render()}));document.getElementById('dashRawForm')?.addEventListener('submit',e=>{e.preventDefault();dashboardRawQuery=document.getElementById('dashRawSearch').value;dashboardRawPage=0;render()});document.querySelectorAll('[data-dash-page]').forEach(b=>b.addEventListener('click',()=>{dashboardRawPage+=Number(b.dataset.dashPage);render()}));document.querySelectorAll('[data-dash-export]').forEach(b=>b.addEventListener('click',()=>{const rows=b.dataset.dashExport==='raw'?dashFilteredRaw(filtered()):dashboardProgramRows(filtered(),dashboardSub[dashboardTab]);if(!rows.length){notify('No records to export');return}csvDownload('luna-'+(b.dataset.dashExport==='raw'?dashboardSub[5]:dashboardSub[dashboardTab]),rows)}))}

// ASK uses final dimension scores. No personal workbook data is embedded in source.
let askSegmentFilter='All',askQuadrantFilter='All',askDetailQuery='',askDetailPage=0,askPerformanceWindow='MoM';
const ASK_QUADRANTS=[['HAHAKO (HA)','Dipertahankan, diberi challenge dan pengembangan karier','High','High','High'],['HAHAKO (LA)','Perbaikan attitude','Low','High','High'],['HALOKO (HA)','Perkuat knowledge','High','High','Low'],['HALOKO (LA)','Perkuat knowledge & attitude','Low','High','Low'],['LOHAKO (HA)','Tingkatkan skill','High','Low','High'],['LOHAKO (LA)','Tingkatkan skill & attitude','Low','Low','High'],['LOLOKO (HA)','Tingkatkan skill & knowledge','High','Low','Low'],['LOLOKO (LA)','Tingkatkan skill, knowledge & attitude','Low','Low','Low']];
const ASK_QUADRANT_CONTEXT={
 'HAHAKO (HA)':{condition:'Talenta ideal, performa terbaik',note:'Star Talent',tone:'positive'},
 'HAHAKO (LA)':{condition:'Kompeten tetapi sikap kurang mendukung',note:'Need Coaching',tone:'caution'},
 'HALOKO (HA)':{condition:'Mampu bekerja baik tetapi pengetahuan masih kurang',note:'Potential Talent',tone:'positive'},
 'LOHAKO (HA)':{condition:'Paham pekerjaan namun eksekusi belum optimal',note:'Potential Talent',tone:'positive'},
 'HALOKO (LA)':{condition:'Punya skill kuat tetapi knowledge dan attitude kurang',note:'Need Improvement Plan',tone:'warning'},
 'LOHAKO (LA)':{condition:'Pengetahuan cukup tetapi skill dan attitude kurang',note:'Need Improvement Plan',tone:'warning'},
 'LOLOKO (HA)':{condition:'Sikap baik namun kompetensi masih kurang',note:'Need Upskilling',tone:'caution'},
 'LOLOKO (LA)':{condition:'Perlu perhatian dan pembinaan menyeluruh',note:'Critical Development Area',tone:'critical'},
};
function askNumeric(v){return v==null||typeof v==='boolean'||String(v).trim()===''?NaN:Number(v)}
function askSegment(a){if(a.ctp==='E-Care')return 'E-Care';if(['Contact Center','Call Center'].includes(a.ctp))return 'Call Center';const model=a.businessModel||a.business_model||a.model;return ['MOMO','TOMO'].includes(model)?model:'GraPARI · model belum tersedia'}
function askPopulation(xs){const unique=[...new Map(xs.map(a=>[a.id,a])).values()];return {all:unique,excluded:unique.filter(a=>['Non Agent','CS SAR'].includes(a.askRole||a.job||a.JOB)),valid:unique.filter(a=>!['Non Agent','CS SAR'].includes(a.askRole||a.job||a.JOB)&&['attitude','skill','knowledge'].every(k=>Number.isFinite(askNumeric(a[k]))&&askNumeric(a[k])>=0&&askNumeric(a[k])<=100))}}
function askScope(xs){return xs.filter(a=>askSegmentFilter==='All'||askSegment(a)===askSegmentFilter)}
function askStats(xs){const p=askPopulation(xs),n=p.valid.length;return {...p,n,score:n?avg(p.valid.map(a=>askExcelLogic(a).score)):null,high:['attitude','skill','knowledge'].map(k=>({key:k,count:p.valid.filter(a=>askNumeric(a[k])>=80).length,rate:n?100*p.valid.filter(a=>askNumeric(a[k])>=80).length/n:null}))}}
function askDelta(now,previous,unit='pp',higherBetter=true){if(!Number.isFinite(now)||!Number.isFinite(previous))return '<span class="ak-delta neutral">— Belum ada pembanding</span>';const d=now-previous,flat=Math.abs(d)<.00001;return `<span class="ak-delta ${flat?'neutral':(d>0)===higherBetter?'positive':'negative'}">${flat?'→ Tetap':d>0?'↑ Naik':'↓ Turun'} ${Math.abs(d).toFixed(1)} ${unit}</span>`}
function askShiftDay(value,months){const [year,month,day]=value.split('-').map(Number),first=new Date(Date.UTC(year,month-1-months,1)),last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();return new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth(),Math.min(day,last))).toISOString().slice(0,10)}
function askWindowMonths(){return {MoM:1,Quarter:3,Semester:6,YTD:12}[askPerformanceWindow]||1}
function withAskPreviousPeriod(fn){const from=reportFrom,to=reportTo;try{reportFrom=askShiftDay(from,askWindowMonths());reportTo=askShiftDay(to,askWindowMonths());return fn()}finally{reportFrom=from;reportTo=to}}
function askComparisonBounds(){return {from:askShiftDay(reportFrom,askWindowMonths()),to:askShiftDay(reportTo,askWindowMonths())}}
function askPrior(){return withAskPreviousPeriod(()=>askStats(askScope(filtered())))}
function askDetailRows(xs){return askStats(askScope(xs)).valid.filter(a=>(askQuadrantFilter==='All'||askExcelLogic(a).quadrant===askQuadrantFilter)&&(!askDetailQuery||[a.name,a.nik,a.id,a.region,a.unitName].join(' ').toLowerCase().includes(askDetailQuery.toLowerCase()))).sort((a,b)=>askExcelLogic(a).score-askExcelLogic(b).score||String(a.id).localeCompare(String(b.id)))}
let localAskReport;
if (globalThis.window) globalThis.window.__omniknowMapSummary = month => {
 const summary=localAskReport?.[month];
 return summary ? {[month]:{csrLocations:summary.csrLocations||{},passLocations:summary.passLocations||{}}} : null;
};
let localAskAvailableMonths = [];
let localAskMonth;
let localAskWindow = 'month';
let localAskChannel = '';
let localAskModel = '';
const localAskLocation = {area:'',region:'',unit:''};
const LOCAL_ASK_CHANNELS = {
 GraPARI: ['Walk In Mitra','Walk In TOMO'],
 'Call Center': ['Call In'],
 'E-Care': ['E-Care'],
};
let localAskQuadrantOrder = 'desc';
let localAskRequested = false;
let localAskActiveAt = '';

function loadLocalAskReport() {
 if(page===3)return;
 const activeAt=reportTo.slice(0,7);
 const start=reportFrom.slice(0,7),end=reportTo.slice(0,7);
 const startIndex=Number(start.slice(0,4))*12+Number(start.slice(5));
 const endIndex=Number(end.slice(0,4))*12+Number(end.slice(5));
 const back=dashboardTrialWindow==='ytd'?12:Math.max(1,endIndex-startIndex+1);
 const prior=new Date(`${start}-01T00:00:00Z`);
 prior.setUTCMonth(prior.getUTCMonth()-back);
 const from=prior.toISOString().slice(0,7);
 const params=new URLSearchParams({activeAt});
 params.set('from',from);params.set('to',end);
 const query=params.toString();
 const hasRange=localAskRequested&&localAskReport&&localAskReport[end]&&(!localAskAvailableMonths.length||localAskAvailableMonths.every(m=>m<from||m>end||Boolean(localAskReport[m])));
 if (!dashboardHasLocalMap() || (localAskRequested&&localAskActiveAt===query) || hasRange) return;
 localAskRequested = true;
 localAskActiveAt = query;
 if (document.querySelector('.ctp-executive') && ctp==='All CTPs' && region==='All Regions' && !dashboardUnit && !q) {
  const drillParams = new URLSearchParams({from:reportFrom,to:reportTo,view:'ranking',limit:'5',bottomBy:'ctp',compare:'previous',activeAt});
  fetchAskDrilldownCached(drillParams.toString()).catch(()=>{});
 }
 const refresh = ()=>{
  if (document.querySelector('.ctp-executive')) renderDashboardFilters(document.activeElement?.id);
  else if (document.querySelector('.ak-dashboard:not(.ask-four-month)')) render();
 };
 fetch('/api/local-ask-summary?'+query).then(async response => {
  if (response.status === 404) return;
  const result=response.ok?await response.json():{};
  if(localAskActiveAt!==query)return;
  localAskReport=result;
  localAskAvailableMonths=(response.headers.get('X-Ask-Months')||'').split(',').filter(Boolean);
  refreshDashboardTrialYtd();
  refresh();
  if(document.querySelector('.ctp-executive'))loadLocalLearningReport();
 }).catch(error => {
  console.error('ASK summary could not load or render',error);
  if(localAskActiveAt!==query)return;
  localAskRequested=false;
  if (!localAskReport) localAskReport = {};
  refresh();
  if(document.querySelector('.ctp-executive'))loadLocalLearningReport();
 });
}

function localAskHighTrend(rows, scope, dimensions) {
 return askMonthlyTrend(rows.map(row=>({
  ...row, values:row.high.map(count=>row.total ? 100*count/row.total : null),
 })),scope,dimensions,{
  heading:'Tren High bulanan',
  description:'Persentase CSR dengan skor ≥80 per dimensi.',
  suffix:'%',
 });
}

function askMonthlyTrend(rows, scope, labels, {heading,description,suffix='',score=false}) {
 const hasData = row=>row?.values.some(Number.isFinite);
 if (rows.filter(hasData).length < 2) {
  return `<section class="ak-panel ask-report-trend"><h3>${heading} · ${scope}</h3>
   <p>Grafik tren tersedia setelah ada penilaian untuk minimal dua bulan dalam rentang ini.</p>
  </section>`;
 }
 const scoreClasses = {'GraPARI':'grapari','Call Center':'call-center','E-Care':'ecare'};
 const series = score ? labels.map(label=>scoreClasses[label]) : ['attitude','skill','knowledge'];
 const chartClass = name=>score?'ask-score-'+name:'ask-high-'+name;
 const monthNames = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
 const selected = rows.findLastIndex(hasData);
 const format = new Intl.NumberFormat('id-ID', {maximumFractionDigits: 1});
 const left = 48, right = 696, top = 18, bottom = 208;
 const step = (right - left) / rows.length;
 const x = index => left + step * (index + 0.5);
 const minimum = score ? Math.min(60,10*Math.floor(Math.min(...rows.flatMap(row=>row.values.filter(Number.isFinite)))/10)) : 0;
 const ticks = score ? Array.from({length:(100-minimum)/10+1},(_,i)=>minimum+10*i) : [0,25,50,75,100];
 const y = value => bottom - (value-minimum) / (100-minimum) * (bottom - top);
 const labelValue = value=>Number.isFinite(value)?format.format(value)+suffix:'—';
 const points = rows.map((row,index)=>{
  if (!hasData(row)) return '';
  const summary = `${row.label}, ${format.format(row.total)} CSR. ${labels.map((name,i)=>`${name} ${labelValue(row.values[i])}`).join(', ')}`;
  return `<g role="button" tabindex="0" aria-pressed="${index===selected}" aria-label="${el(summary)}" data-ask-trend-point="${index}">
   <title>${el(summary)}</title>
   <line class="ask-trend-guide" x1="${x(index)}" x2="${x(index)}" y1="${top}" y2="${bottom}"/>
   ${series.map((name,i)=>Number.isFinite(row.values[i])?`<circle class="${chartClass(name)}" cx="${x(index)}" cy="${y(row.values[i])}" r="4"/>`:'').join('')}
   <rect class="ask-trend-hit" x="${left + step * index}" y="${top}" width="${step}" height="${bottom - top}"/>
  </g>`;
 }).join('');
 const lines = series.map((name,i)=>{
  const path = rows.map((row,index)=>Number.isFinite(row.values[i])
   ? `${Number.isFinite(rows[index-1]?.values[i]) ? 'L' : 'M'}${x(index)} ${y(row.values[i])}` : '').join(' ');
  return `<path class="${chartClass(name)}" d="${path.trim()}"/>`;
 }).join('');
 const details = rows.map((row,index)=>hasData(row) ? `<div class="ask-trend-month-detail" data-ask-trend-detail="${index}"${index===selected?'':' hidden'}>
  <span><strong>${row.label}</strong> · ${format.format(row.total)} CSR dinilai</span>
  ${series.map((name,i)=>`<span class="${chartClass(name)}"><i aria-hidden="true"></i>${labels[i]} <strong>${labelValue(row.values[i])}</strong></span>`).join('')}
 </div>` : '').join('');
 return `<section class="ak-panel ask-report-trend"><h3>${heading} · ${scope}</h3>
  <p>${description} ${rows.some(row=>!hasData(row)) ? 'Bulan tanpa penilaian ditampilkan sebagai celah. ' : ''}Pilih bulan untuk melihat rinciannya.</p>
  <svg class="ask-high-chart" viewBox="0 0 712 244" role="group" aria-label="${heading}, ${rows[0].label} sampai ${rows.at(-1).label}">
   ${ticks.map(value=>`<line class="ask-trend-grid" x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}"/>
    <text x="${left - 8}" y="${y(value) + 5}" text-anchor="end">${value}${suffix}</text>`).join('')}
   ${rows.map((row,index)=>`<text class="ask-trend-tick${hasData(row)?'':' is-missing'}" x="${x(index)}" y="232" text-anchor="middle">${monthNames[index]}</text>`).join('')}
   ${lines}${points}
  </svg>
  <div class="ask-trend-details" aria-live="polite">${details}</div>
 </section>`;
}

function localAskSlideTwo() {
 const months = Object.keys(localAskReport).sort();
 if (!months.length) return '<section class="ak-dashboard ak-panel"><h2>Report ASK · Slide 2</h2><p>Sumber ASK lokal belum bisa dibaca. Periksa workbook dan jalankan ulang server.</p></section>';
 const anchor = localAskMonth || months.at(-1);
 const years = [...new Set(months.map(key=>key.slice(0,4)))];
 const latestInYear = year => months.findLast(key=>key.startsWith(year+'-'));
 const month = localAskWindow==='ytd' ? latestInYear(anchor.slice(0,4))
  : localAskWindow==='month' && !months.includes(anchor) ? latestInYear(anchor.slice(0,4)) : anchor;
 const [year,number] = month.split('-').map(Number);
 const monthKey = offset => new Date(Date.UTC(year,number-1+offset,1)).toISOString().slice(0,7);
 const size = {month:1,quarter:3,semester:6,ytd:number}[localAskWindow];
 const first = localAskWindow==='ytd' ? 1-number : -((number-1)%size);
 const priorFirst = first-(localAskWindow==='ytd'?12:size);
 const range = start => Array.from({length:size},(_,index)=>monthKey(start+index));
 const expected = range(first), priorExpected = range(priorFirst);
 const available = expected.filter(key=>localAskReport[key]);
 const priorAvailable = priorExpected.filter(key=>localAskReport[key]);
 const comparable = available.length===size && priorAvailable.length===size;
 const allSegments = Object.values(LOCAL_ASK_CHANNELS).flat();
 const channelSegments = localAskChannel ? LOCAL_ASK_CHANNELS[localAskChannel] : allSegments;
 const segments = localAskChannel==='GraPARI' && localAskModel ? [localAskModel] : channelSegments;
 const scopedName = localAskModel==='Walk In Mitra'?'GraPARI · MOMO':localAskModel==='Walk In TOMO'?'GraPARI · TOMO':localAskChannel || 'Nasional';
 const currentLocationKeys = new Set(available.flatMap(key=>Object.keys(localAskReport[key].locations || {})));
 const locationOptions = [...currentLocationKeys].map(JSON.parse).filter(parts=>parts[0]===localAskChannel);
 const hasSelectedModel = parts => !localAskModel || available.some(key=>localAskReport[key].locations?.[JSON.stringify(parts)]?.[localAskModel]);
 const areas = localAskChannel==='GraPARI' ? locationOptions.filter(parts=>parts.length===2 && hasSelectedModel(parts)).map(parts=>parts[1]) : [];
 const area = areas.includes(localAskLocation.area) ? localAskLocation.area : '';
 const regions = locationOptions.filter(parts=>parts.length===3 && parts[1]===area && hasSelectedModel(parts)).map(parts=>parts[2]);
 const region = regions.includes(localAskLocation.region) ? localAskLocation.region : '';
 const units = locationOptions.filter(parts=>parts.length===5 && parts[1]===area && parts[2]===region && hasSelectedModel(parts));
 const unitParts = units.find(parts=>JSON.stringify(parts)===localAskLocation.unit);
 const locationKey = unitParts ? JSON.stringify(unitParts) : region ? JSON.stringify([localAskChannel,area,region]) : area ? JSON.stringify([localAskChannel,area]) : '';
 const scope = [scopedName,area,region,unitParts?.[4]].filter(Boolean).map(el).join(' · ');
 const quadrantMonth = available.at(-1);
 const rollup = keys => {
  const result = {groups:Object.fromEntries(segments.map(name=>[name,{total:0,high:[0,0,0]}])),excluded:0,incomplete:0,unassigned:0};
  for(const key of keys){
   const row=localAskReport[key];
   for(const field of ['excluded','incomplete','unassigned']) result[field]+=row[field];
   for(const name of segments){
    const group = locationKey ? row.locations?.[locationKey]?.[name] : row.groups[name];
    if (!group) continue;
    result.groups[name].total+=group.total;
    group.high.forEach((count,index)=>{result.groups[name].high[index]+=count});
   }
  }
  return result;
 };
 const current = rollup(available);
 const previous = comparable ? rollup(priorAvailable) : null;
 const snapshot = quadrantMonth && localAskReport[quadrantMonth];
 const quadrantGroups = !snapshot ? null : localAskWindow==='month'
  ? Object.fromEntries(segments.map(name=>[name,(locationKey ? snapshot.locations?.[locationKey]?.[name] : snapshot.groups[name])?.quadrants || {}]))
  : locationKey ? snapshot.latestLocationQuadrants?.[localAskWindow]?.[locationKey] || {}
   : snapshot.latestQuadrants?.[localAskWindow];
 const availableQuadrants = Object.fromEntries(segments.map(name=>[name,quadrantGroups?.[name] || {}]));
 const unit = size===1 ? 'CSR' : 'penilaian';
 const segmentNames = {'Walk In Mitra':'Walk In (Mitra)','Walk In TOMO':'Walk In (TOMO)','Call In':'Call In','E-Care':'E-Care'};
 const segmentSymbols = {'Walk In Mitra':'▦','Walk In TOMO':'▥','Call In':'☎','E-Care':'✉'};
 const num = value => value.toLocaleString('id-ID');
 const pct = (count,total) => total ? (100*count/total).toLocaleString('id-ID',{maximumFractionDigits:1})+'%' : '—';
 const rate = (count,total) => total ? 100*count/total : null;
 const total = segments.reduce((sum,name)=>sum+current.groups[name].total,0);
 const dimensions = ['Attitude','Skill','Knowledge'];
 const monthLabel = value => new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'-01T00:00:00Z'));
 const rangeLabel = keys => keys.length===1 ? monthLabel(keys[0]) : `${monthLabel(keys[0])} – ${monthLabel(keys.at(-1))}`;
 const coverage = keys => keys.length ? keys.map(monthLabel).join(', ') : 'Belum ada data';
 const previousTotal = previous ? segments.reduce((sum,name)=>sum+previous.groups[name].total,0) : 0;
 const periods = {
  month: months.map(key=>[key,monthLabel(key)]),
  quarter: years.flatMap(y=>['01','04','07','10'].map((m,i)=>[`${y}-${m}`,`Q${i+1} ${y}`])),
  semester: years.flatMap(y=>['01','07'].map((m,i)=>[`${y}-${m}`,`S${i+1} ${y}`])),
  ytd: years.map(y=>[latestInYear(y),y]),
 };
 const periodLabels = {month:'Bulan laporan',quarter:'Triwulan laporan',semester:'Semester laporan',ytd:'Tahun laporan'};
 const selectedPeriod = localAskWindow==='quarter'||localAskWindow==='semester' ? expected[0] : month;
 const countComparison = (count,before) => {
  if (before===undefined) return '<small>Pembanding belum tersedia</small>';
  const change = count-before;
  const direction = change>0 ? '↑ Naik' : change<0 ? '↓ Turun' : '→ Tetap';
  const style = change>0 ? 'positive' : change<0 ? 'negative' : 'neutral';
  return `<small>Sebelumnya ${num(before)} ${unit}</small> <span class="ak-delta ${style}">${direction}${change?` ${num(Math.abs(change))} ${unit}`:''}</span>`;
 };
 const resultLabel = (count,denominator) => `${num(count)} (${pct(count,denominator)})`;
 const failureLabel = (pass,denominator) => `${num(denominator-pass)} dari ${num(denominator)} ${unit} (${pct(denominator-pass,denominator)})`;
 const channelCards = Object.entries(LOCAL_ASK_CHANNELS).filter(([name])=>!localAskChannel||localAskChannel===name).map(([name,children])=>{
  const visible = children.filter(child=>segments.includes(child));
  const count = visible.reduce((sum,child)=>sum+current.groups[child].total,0);
  const before = previous ? visible.reduce((sum,child)=>sum+previous.groups[child].total,0) : undefined;
  return `<article class="ak-kpi ask-report-stat ask-report-csr"><span class="ask-report-icon" aria-hidden="true">${segmentSymbols[children[0]]}</span><span>${name}</span><strong>${num(count)} <small>${unit}</small></strong>${countComparison(count,before)}${name==='GraPARI'?`<ul class="ask-channel-children">${visible.map(child=>`<li><span>${segmentNames[child]}</span><b>${num(current.groups[child].total)}</b></li><li class="ask-child-comparison">${countComparison(current.groups[child].total,previous?.groups[child].total)}</li>`).join('')}</ul>`:''}</article>`;
 }).join('');
 const summary = dimensions.map((label,index)=>{
  const high = segments.reduce((sum,name)=>sum+current.groups[name].high[index],0);
  const before = previous ? segments.reduce((sum,name)=>sum+previous.groups[name].high[index],0) : 0;
  return `<article class="ak-kpi ask-report-stat"><span class="ask-report-icon" aria-hidden="true">✓</span><span>High ${label}</span><strong>${resultLabel(high,total)}</strong><small>Dari ${num(total)} ${unit}</small>${previous?`<small>Sebelumnya ${resultLabel(before,previousTotal)} dari ${num(previousTotal)} ${unit}</small>`: ''}${previous?askDelta(rate(high,total),rate(before,previousTotal)):''}<dl class="ask-report-fail"><dt>Low</dt><dd><span>${rangeLabel(expected)}</span><b>${failureLabel(high,total)}</b></dd><dd><span>${rangeLabel(priorExpected)}</span><b>${previous?failureLabel(before,previousTotal):'Belum tersedia'}</b></dd></dl></article>`;
 }).join('');
 const findings = size === 1 && !locationKey ? snapshot?.parameterFindings : null;
 const nationalFindings = findings && !localAskChannel ? `<details class="ak-panel ask-report-findings">
  <summary>3 parameter terendah per dimensi · Nasional</summary>
  <p>Sumber: Monthly Update ASK September 2026, slide 4. Slide mencantumkan nama parameter.</p>
  <dl>${dimensions.map((dimension,index)=>`<dt>${dimension}</dt><dd>${findings.national[index].map(el).join(' · ')}</dd>`).join('')}</dl>
 </details>` : '';
 const cards = segments.map(name => {
  const now = current.groups[name], before = previous?.groups[name];
  return `<article class="ak-panel ask-report-card"><header><h4><span class="ask-report-icon" aria-hidden="true">${segmentSymbols[name]}</span> ${el(segmentNames[name])}</h4><span>${num(now.total)} ${unit}</span></header>
  ${now.high.map((count,index)=>{
   const last = before ? rate(before.high[index],before.total) : null;
   const parameters = index === 0 ? findings?.attitudeBySegment[name] : null;
   const parameterDetails = parameters ? `<details class="ask-report-findings">
    <summary>Rincian parameter Attitude</summary>
    <ol>${parameters.map(([label,percent])=>`<li>${el(label)} <strong>${num(percent)}%</strong></li>`).join('')}</ol>
    <small>Persentase tapping dari slide 5. Jumlah CSR per parameter belum tersedia.</small>
   </details>` : '';
   return `<div class="ask-report-metric"><div><span>${dimensions[index]}</span><strong>${resultLabel(count,now.total)}</strong></div>
   <div class="ask-report-bar" aria-hidden="true"><i style="width:${rate(count,now.total) ?? 0}%"></i>${last===null?'':`<b style="left:${last}%"></b>`}</div>
   <div class="ask-report-detail"><small>High dari ${num(now.total)} ${unit}</small><small>Low ${resultLabel(now.total-count,now.total)}</small></div>
   ${before ? `<div class="ask-report-detail"><small>Sebelumnya · High ${resultLabel(before.high[index],before.total)} · Low ${resultLabel(before.total-before.high[index],before.total)} dari ${num(before.total)} ${unit}</small>${askDelta(rate(count,now.total),last)}</div>` : ''}${parameterDetails}</div>`;
  }).join('')}</article>`;
 }).join('');
 const trend = localAskWindow==='ytd' ? expected.map(key=>{
  const groups = Object.values(rollup(localAskReport[key] ? [key] : []).groups);
  return {
   label: monthLabel(key),
   total: groups.reduce((sum, group)=>sum + group.total, 0),
   high: dimensions.map((_,i)=>groups.reduce((sum, group)=>sum + group.high[i], 0)),
  };
 }) : null;
 const quadrants = ['HAHAKO (HA)','HAHAKO (LA)','HALOKO (HA)','LOHAKO (HA)','HALOKO (LA)','LOHAKO (LA)','LOLOKO (HA)','LOLOKO (LA)'];
 if (segments.some(name => availableQuadrants[name]['BELUM TERSEDIA'])) quadrants.push('BELUM TERSEDIA');
 const quadrantCounts = quadrants.map(label=>({
  label, count: segments.reduce((sum,name)=>sum+(availableQuadrants[name][label] || 0),0)
 })).sort((a,b)=>localAskQuadrantOrder==='asc'?a.count-b.count:b.count-a.count);
 const scale = Math.max(1,...quadrantCounts.map(row=>row.count));
 const quadrantColors = Object.fromEntries(allSegments.map((name,i)=>[name,['#203b6b','#487fb6','#78b9df','#bcdcf0'][i]]));
 const quadrantChart = quadrantCounts.map(({label,count})=>{
  const levels = ASK_QUADRANTS.find(([code])=>code===label)?.slice(2);
  const context = ASK_QUADRANT_CONTEXT[label];
  const explanation = levels ? dimensions.map((name,i)=>`<span class="${levels[i]==='High'?'ask-level-high':'ask-level-low'}">${name} ${levels[i]==='High'?'High':'Low'}</span>`).join('') : '<span>Kuadran belum tercatat</span>';
  const parts = segments.map(name=>{
   const value = availableQuadrants[name][label] || 0;
   return value ? `<span style="width:${100*value/scale}%;background:${quadrantColors[name]}" title="${el(segmentNames[name])} · ${num(value)} CSR"></span>` : '';
  }).join('');
  const counts = segments.map(name=>{
   const value = availableQuadrants[name][label] || 0;
   return `<span title="${el(segmentNames[name])}"><i style="background:${quadrantColors[name]}" aria-hidden="true"></i><span class="ask-quadrant-sr">${el(segmentNames[name])} </span>${num(value)}</span>`;
  }).join('');
  const detailQuery = unitParts && count ? new URLSearchParams({
   unit: locationKey, quadrant: label, from: expected[0], to: expected.at(-1), segment: localAskModel,
  }) : null;
  const detail = detailQuery
   ? `<div class="ask-csr-detail" data-ask-unit-query="${el(detailQuery.toString())}" aria-live="polite"></div>`
   : `<p>${unitParts?'Tidak ada CSR di kuadran ini untuk unit terpilih.':'Pilih Unit Name untuk melihat detail CSR.'}</p>`;
  return `<details class="ask-quadrant-drill"><summary class="ask-quadrant-row" aria-label="Lihat rincian ${label}"><div class="ask-quadrant-label"><b>${label}</b><div class="ask-quadrant-levels">${explanation}</div>${context?`<small>${el(context.note)} · ${el(ASK_QUADRANTS.find(([code])=>code===label)[1])}</small>`:''}</div><div><div class="ask-quadrant-track" aria-hidden="true">${parts}</div><div class="ask-quadrant-counts" aria-label="Jumlah CSR per channel">${counts}</div></div><strong>${num(count)} <span aria-hidden="true">⌄</span></strong></summary>
  <div class="ask-quadrant-drill-body">${context?`<p><strong>Kondisi:</strong> ${el(context.condition)}</p>`:''}<ul>${segments.map(name=>`<li>${el(segmentNames[name])} <b>${num(availableQuadrants[name][label] || 0)} CSR</b></li>`).join('')}</ul>${detail}</div></details>`;
 }).join('');
 const locationSelect = (id,label,options,selected) => options.length ? `<label>${label}<select id="${id}"><option value="">Semua</option>${options.sort((a,b)=>a[1].localeCompare(b[1],'id')).map(([value,text])=>`<option value="${el(value)}" ${value===selected?'selected':''}>${el(text)}</option>`).join('')}</select></label>` : '';
 const unitOptions = units.map(parts=>[JSON.stringify(parts),units.some(other=>other!==parts && other[4]===parts[4]) ? `${parts[4]} (${parts[3] || 'tanpa ID'})` : parts[4]]);
 const locationFilters = locationSelect('localAskArea','Area',areas.map(value=>[value,value]),area)
  + locationSelect('localAskRegion','Region',regions.map(value=>[value,value]),region)
  + locationSelect('localAskUnit','Unit Name',unitOptions,unitParts?localAskLocation.unit:'');
 return `<section class="ak-dashboard ask-report" aria-label="Laporan ASK">
 <header class="ak-hero"><div><h2>Profil ASK per channel</h2><p>Kategori High dan Low, perbandingan periode, dan distribusi kuadran.</p></div></header>
 <div class="ak-panel ask-report-filters"><div class="ak-toolbar ask-filter-row"><label>Periode kinerja<select id="localAskWindow">${Object.entries({month:'Bulanan',quarter:'Triwulan',semester:'Semester',ytd:'YTD'}).map(([value,label])=>`<option value="${value}" ${value===localAskWindow?'selected':''}>${label}</option>`).join('')}</select></label><label>${periodLabels[localAskWindow]}<select id="localAskMonth">${periods[localAskWindow].map(([value,label])=>`<option value="${el(value)}" ${value===selectedPeriod?'selected':''}>${el(label)}</option>`).join('')}</select></label>
 <label>CTP / Channel<select id="localAskChannel"><option value="">Nasional · Semua CTP</option>${Object.keys(LOCAL_ASK_CHANNELS).map(name=>`<option ${name===localAskChannel?'selected':''}>${name}</option>`).join('')}</select></label>
 <button type="button" class="btn" id="localAskReset">Reset filter ASK</button>
 </div>
 ${localAskChannel?`<div class="ask-filter-location"><h3>Lokasi</h3><div class="ak-toolbar ask-filter-row">${localAskChannel==='GraPARI'?`<label>Business Model<select id="localAskModel"><option value="">Semua model</option>${LOCAL_ASK_CHANNELS.GraPARI.map((name,i)=>`<option value="${name}" ${name===localAskModel?'selected':''}>${['MOMO','TOMO'][i]} · ${segmentNames[name]}</option>`).join('')}</select></label>`:''}${locationFilters}</div></div>`: ''}</div>
 <div class="ak-panel ask-report-periods"><div><small>Periode laporan</small><strong>${rangeLabel(expected)}</strong><p>Data tersedia (${available.length}/${size} bulan) · ${coverage(available)}</p></div><div><small>Periode pembanding</small><strong>${rangeLabel(priorExpected)}</strong><p>Data tersedia (${priorAvailable.length}/${size} bulan) · ${coverage(priorAvailable)}</p></div>${comparable?'':'<p>Perubahan belum ditampilkan karena cakupan kedua periode belum lengkap.</p>'}</div>
 ${!available.length?'<div class="ak-panel"><h3>Belum ada data untuk periode ini</h3><p>Pilih periode lain untuk melihat hasil ASK.</p></div>':`<section><h3>Cakupan · ${scope}</h3><p><strong>${num(total)} ${unit}</strong> ${countComparison(total,previous?previousTotal:undefined)}${size===1?'':' Satu CSR dapat menyumbang satu penilaian setiap bulan.'}</p><div class="ask-report-grid">${channelCards}</div></section>
 <section><h3>High dan Low ASK · ${scope}</h3><div class="ask-report-national">${summary}</div></section>
 ${trend ? localAskHighTrend(trend, scope, dimensions) : ''}
 <section><h3>High dan Low ASK per channel</h3><p>High = skor ≥80. Low = skor di bawah 80. ${previous?'Garis pada batang menandai persentase periode sebelumnya.':''}</p>${nationalFindings}<div class="ask-report-segments">${cards}</div></section>
 <section class="ak-panel ask-report-extra"><div class="ask-quadrant-heading"><div><h3>Distribusi kuadran ASK</h3><p>Posisi terakhir setiap CSR dalam periode. Setiap kuadran menunjukkan kombinasi High dan Low untuk Attitude, Skill, dan Knowledge.</p></div>
 <label>Urutkan berdasarkan total CSR <select id="localAskQuadrantOrder"><option value="desc" ${localAskQuadrantOrder==='desc'?'selected':''}>Terbanyak ke tersedikit</option><option value="asc" ${localAskQuadrantOrder==='asc'?'selected':''}>Tersedikit ke terbanyak</option></select></label></div>
 <ul class="ask-quadrant-legend">${segments.map(name=>`<li><i style="background:${quadrantColors[name]}" aria-hidden="true"></i>${el(segmentNames[name])}</li>`).join('')}</ul>
 <div class="ask-quadrant-chart">${quadrantGroups?quadrantChart:'<p>Data kuadran periode ini belum tersedia. Jalankan ulang server lokal.</p>'}</div>
 ${askQuadrantGuide()}
 <details class="ask-report-extra"><summary>Lihat jumlah per channel</summary><div class="tablewrap" style="overflow:auto"><table><thead><tr><th scope="col">Kuadran</th>${segments.map(name=>`<th scope="col">${el(segmentNames[name])}</th>`).join('')}</tr></thead><tbody>${quadrantCounts.map(({label})=>`<tr><th scope="row">${label}</th>${segments.map(name=>`<td>${num(availableQuadrants[name][label] || 0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details></section>
 <details class="ak-panel ask-report-extra"><summary>Detail cakupan data nasional</summary><p>${num(current.excluded)} Non Kuadran · ${num(current.incomplete)} skor belum valid · ${num(current.unassigned)} belum terpetakan ke channel. Perubahan persentase ditampilkan dalam poin persentase (pp).</p></details>`}</section>`;
}

const ASK_MONTHLY_DECISIONS={verified:'Masuk KPI — sudah diverifikasi',excluded:'Tidak masuk KPI — sudah terkonfirmasi',include_review:'Masuk KPI — perlu review nilai ASK',exclude_review:'Tidak masuk KPI — perlu review nilai ASK'};
function askMonthlyDecisionPanel(rows,review,zeroRows=[],months=[]){
 const items=rows.filter(row=>review?row.needsReview:row.decision==='excluded');
 if(!review)return `<section class="ak-panel"><h3>Keputusan Tidak Masuk KPI per Bulan (${items.length})</h3><p class="ask-table-hint">Keputusan ini mengeluarkan nilai dari perhitungan KPI hanya pada bulan yang tercantum.</p><button type="button" class="btn" data-monthly-export="confirmed">↓ Download keputusan bulanan</button><div class="tablewrap"><table><thead><tr>${['NIK','Nama','Bulan berlaku','Nilai ASK','Status','Keterangan','Pemeriksa','Waktu','Aksi'].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${items.map(row=>`<tr><td>${el(row.nik)}</td><th scope="row">${el(row.name)}</th><td>${el(row.month)}</td><td>${el(row.score??'—')}</td><td>${el(row.label)}</td><td>${el(row.reason)}</td><td>${el(row.confirmedBy)}</td><td>${el(row.confirmedAt)}</td><td><button type="button" class="btn" data-monthly-nik="${el(row.nik)}" data-monthly-month="${el(row.month)}" data-monthly-name="${el(row.name)}">Ubah status</button></td></tr>`).join('')||'<tr><td colspan="9">Belum ada keputusan pada filter ini.</td></tr>'}</tbody></table></div></section>`;
 const byPerson=new Map();
 for(const row of items){const person=byPerson.get(row.nik)||{nik:row.nik,name:row.name,scores:{},pending:[],reasons:new Set(),status:new Set(),zero:false,job:row.job,jobName:row.jobName,channel:row.channel,areaSite:row.areaSite,unit:row.unit,region:row.region,mitraPengelola:row.mitraPengelola};person.scores={...(row.scores||{}),...person.scores,[row.month]:row.score};person.pending.push(row.month);person.reasons.add(row.reason);person.status.add(row.inKpi?'Masuk KPI':'Tidak masuk KPI');byPerson.set(row.nik,person)}
 for(const zero of zeroRows){
  const explicit=rows.filter(row=>row.nik===zero.nik);
  const pendingMonths=months.filter(month=>!explicit.some(row=>row.month===month));
  if(!pendingMonths.length)continue;
  const person=byPerson.get(zero.nik)||{nik:zero.nik,name:zero.name,scores:{},pending:[],reasons:new Set(),status:new Set(),zero:true,job:zero.job,jobName:zero.jobName,channel:zero.channel,areaSite:zero.areaSite,unit:zero.unit,region:zero.region,mitraPengelola:zero.mitraPengelola};
  person.zero=true;person.scores={...zero.scores,...person.scores};person.pending.push(...pendingMonths);person.reasons.add(zero.reviewReason||'Perlu Review ASK');person.status.add('Tidak masuk KPI');byPerson.set(zero.nik,person);
 }
 const display=[...byPerson.values()].sort((a,b)=>a.name.localeCompare(b.name,'id')||a.nik.localeCompare(b.nik,'id'));
 return `<section class="ak-panel"><h3>Perlu Review Nilai ASK · ${display.length} orang</h3><p class="ask-table-hint">Nilai ASK sumber tetap terlihat per bulan. Bulan yang perlu review ditandai; pilih bulan pada baris lalu konfirmasi hasilnya. Kasus skor 0 sepanjang Januari–November berasal dari ASK Ranking dan diberi keterangan “Perlu Review ASK”.</p><button type="button" class="btn" data-monthly-export="review">↓ Download keputusan bulanan</button><div class="tablewrap ask-four-month-table is-many-months is-role-audit ask-score-review-grid" tabindex="0" aria-label="Perlu review nilai ASK per orang dan bulan"><table><thead><tr>${['NO','NIK','NAMA','JOB','Job Name','CTP','Area / Site','Region','Unit','Mitra Pengelola',...months.map(month=>`ASK ${ASK_SHORT_MONTHS[month]||month}`),'STATUS KPI','KETERANGAN','KONFIRMASI'].map(label=>`<th scope="col">${el(label)}</th>`).join('')}</tr></thead><tbody>${display.map((person,index)=>{const pending=[...new Set(person.pending)].sort();return `<tr><td>${index+1}</td><td>${el(person.nik)}</td><th scope="row">${el(person.name)}</th><td>${el(person.job||'—')}</td><td>${el(person.jobName||'—')}</td><td>${el(person.channel||'—')}</td><td>${el(person.areaSite||'—')}</td><td>${el(person.region||'—')}</td><td>${el(person.unit||'—')}</td><td>${el(person.mitraPengelola||'—')}</td>${months.map(month=>`<td class="is-num${pending.includes(month)?' is-ask-review-month':''}">${Number.isFinite(Number(person.scores[month]))&&person.scores[month]!==undefined?fmtAskReviewScore(person.scores[month]):'—'}${pending.includes(month)?'<small title="Perlu review"> •</small>':''}</td>`).join('')}<td>${el([...person.status].join(' / '))}</td><td>${el([...person.reasons].join(' | '))}</td><td><label>Bulan <select class="monthly-review-month" aria-label="Bulan review ${el(person.name)}">${pending.map(month=>`<option value="${month}">${el(ASK_FULL_MONTHS[month]||month)} ${el(month.slice(0,4))}</option>`).join('')}</select></label> <button type="button" class="btn" data-review-person="${el(person.nik)}" data-review-name="${el(person.name)}" data-review-zero="${person.zero?'1':'0'}">Konfirmasi</button></td></tr>`}).join('')||`<tr><td colspan="${months.length+14}">Belum ada nilai ASK yang perlu review.</td></tr>`}</tbody></table></div></section>`;
}
function fmtAskReviewScore(value){return new Intl.NumberFormat('id-ID',{maximumFractionDigits:2}).format(Number(value))}
function openAskMonthlyDecision(input,records,onSaved){
 const existing=records.find(r=>r.nik===input.nik&&r.month===input.month);
 const dialog=document.createElement('dialog');dialog.style.cssText='max-width:620px;width:calc(100% - 40px);border:1px solid #ccd7e4;border-radius:14px;padding:24px';
 dialog.innerHTML=`<form><h3>Review KPI · ${el(input.name)} (${el(input.nik)})</h3><p>Keputusan berlaku per orang per bulan. Nilai sumber tetap tercatat. Bulan di luar rentang tidak berubah.</p><label>Mulai bulan <input name="fromMonth" type="month" required value="${el(input.month)}"></label> <label>Sampai bulan <input name="toMonth" type="month" required value="${el(input.toMonth||input.month)}"></label><p><label>Status nilai dan KPI <select name="decision" required><option value="">Pilih keputusan</option>${Object.entries(ASK_MONTHLY_DECISIONS).map(([v,label])=>`<option value="${v}" ${existing?.decision===v?'selected':''}>${label}</option>`).join('')}</select></label></p><p data-decision-impact></p><p><label>Keterangan<br><textarea name="reason" required minlength="3" maxlength="500" rows="3" style="width:100%" placeholder="Contoh: pertama muncul November; perlu konfirmasi kelengkapan penilaian.">${el(existing?.reason||input.defaultReason||'')}</textarea></label></p><p><label>Diperiksa oleh <input name="confirmedBy" required minlength="2" maxlength="100" value="${el(existing?.confirmedBy||'')}"></label></p><p role="alert" data-error></p><button class="btn" type="button" data-cancel>Batal</button> <button class="btn" type="submit">Simpan keputusan</button></form>`;
 document.body.append(dialog);const form=dialog.querySelector('form');
 const impact=()=>{const d=form.elements.decision.value;dialog.querySelector('[data-decision-impact]').textContent=({verified:'Tampil di ASK Ranking; nilai masuk perhitungan KPI.',excluded:'Tampil di Sudah Terkonfirmasi; nilai tidak masuk KPI.',include_review:'Tampil di Review Nilai ASK; nilai saat ini tetap dihitung dalam KPI dan ranking.',exclude_review:'Tampil di Review Nilai ASK; nilai tidak masuk KPI.'})[d]||''};
 form.elements.decision.onchange=impact;impact();
 form.elements.fromMonth.onchange=()=>{form.elements.toMonth.value=form.elements.fromMonth.value;form.elements.toMonth.min=form.elements.fromMonth.value};
 dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 form.onsubmit=async event=>{event.preventDefault();const submit=form.querySelector('[type=submit]');submit.disabled=true;
  try{const payload={nik:input.nik,...Object.fromEntries(new FormData(form))};const response=await fetch('/api/local-ask-monthly-decisions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const result=await response.json();if(!response.ok)throw new Error(result.error||'Gagal menyimpan keputusan');dialog.close();onSaved(payload)}catch(error){dialog.querySelector('[data-error]').textContent=error.message;submit.disabled=false}
 };dialog.showModal();
}

const askFourMonthState={from:'2026-01',to:'2026-11',q:'',channel:'',job:'',areaSite:'',region:'',unit:'',sort:'desc',status:'active',reviewFilter:'',reviewCase:'job',historyType:'',mappingDirection:'',mappingKpiImpact:'potential',mappingView:'unique',caseDetail:'',caseConfirmation:'pending',employeeStatus:'',inKpi:'',mappingMatch:'',auditTransition:'',auditDirection:'',auditJanMatch:'',auditSortKey:'',auditSortDir:'asc',page:1,limit:100};
const askTransferSortDrafts=new Map();
const ASK_ALL_MONTHS_2026=[['2026-01','Jan'],['2026-02','Feb'],['2026-03','Mar'],['2026-04','Apr'],['2026-05','Mei'],['2026-06','Jun'],['2026-07','Jul'],['2026-08','Agu'],['2026-09','Sep'],['2026-10','Okt'],['2026-11','Nov'],['2026-12','Des']];
const ASK_FULL_MONTHS={'2026-01':'Januari','2026-02':'Februari','2026-03':'Maret','2026-04':'April','2026-05':'Mei','2026-06':'Juni','2026-07':'Juli','2026-08':'Agustus','2026-09':'September','2026-10':'Oktober','2026-11':'November','2026-12':'Desember'};
const ASK_SHORT_MONTHS=Object.fromEntries(ASK_ALL_MONTHS_2026);
const ASK_TRANSFER_DECISION_MONTHS=ASK_ALL_MONTHS_2026.map(([month])=>month).filter(month=>month<='2026-11');
const ASK_HISTORY_SCORE_FORMAT=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
async function readAskTransferConfirmations(){
 const response=await fetch('/api/local-ask-transfer-confirmations');
 if(!response.ok)throw new Error('Konfirmasi perpindahan belum tersedia');
 return response.json();
}
async function reviewAskTransfer(kind,input){
 const location=kind==='location';
 const url=kind==='mapping'?'/api/local-ask-mapping-confirmations':location?'/api/local-ask-location-confirmations':'/api/local-ask-transfer-confirmations';
 async function send(extra){
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,...extra})});
  const result=await response.json();
  if(!response.ok)throw new Error(response.status===400?result.error:'Gagal memproses keputusan. Periksa Excel clean dan coba lagi.');
  return result;
 }
 const data=await send({preview:true});
 if(!data.version)throw new Error('Pratinjau belum tersedia. Muat ulang dashboard.');
 const labels=location?['CTP','Unit ID','Unit Name','Area','Regional','Model bisnis','Mitra']:['JOB','KPI','Kuadran'];
 const decision={move:'Pindah',no_move:'Tidak pindah',include:'Masuk KPI',exclude:'Tidak masuk KPI',mapping:'Mengikuti mapping',review:'Belum masuk KPI, masih perlu review nilai ASK',keep:kind==='job'?'Konfirmasi tanpa perubahan':'Pertahankan JOB ASK'}[input.decision];
 const dialog=document.createElement('dialog');
 dialog.className='ask-change-preview';
 dialog.setAttribute('aria-labelledby','ask-preview-title');
 const body=data.months.map(({month,before,after,warning})=>{
  const fields=labels.map((label,i)=>({label,i})).filter(({i})=>!location||i<3||before[i]!==after[i]);
  return fields.map(({label,i},n)=>`<tr class="${n===0?'month-start':''}">${n===0?`<th scope="rowgroup" rowspan="${fields.length}">${ASK_FULL_MONTHS[month]}</th>`:''}<td>${label}</td><td>${el(before[i]||'—')}</td><td class="${before[i]!==after[i]?'changed':''}">${el(after[i]||'—')}${warning&&i===1?`<small>${el(warning)}</small>`:''}</td></tr>`).join('');
 }).join('');
 dialog.innerHTML=`<header><small>ASK 2026 · ${location?'CTP / UNIT':'JOB'}</small><h2 id="ask-preview-title">Pratinjau perpindahan ${location?'CTP/Unit':'JOB'}</h2>
 <b>${el(data.name)} · ${el(data.nik)}</b></header>
 <section><p><strong>${decision}</strong>${input.month&&input.decision!=='keep'?' mulai '+ASK_FULL_MONTHS[input.month]+' 2026':''} · ${data.months.length} bulan terdampak</p>
 <p>SIAD ${ASK_FULL_MONTHS[data.source]} · ${el(data.target)}</p>
 <p>Pengonfirmasi <b>${el(input.confirmedBy)}</b> · ${el(input.reason||input.note)}</p>
 ${body?`<table><thead><tr><th>Bulan ASK</th><th>Kolom</th><th>Sebelum</th><th>Sesudah</th></tr></thead><tbody>${body}</tbody></table>`:'<p>Hanya keputusan audit yang disimpan. '+(location?'Lokasi ASK':'Nilai, JOB ASK, dan status KPI')+' tetap sama.</p>'}
 </section><footer><span>${body?'Perubahan berlaku di dashboard lokal dan sheet final Excel clean.':'Keputusan ini tersimpan di audit lokal.'}</span><button type="button" class="btn" autofocus>Batal</button><button type="button" class="btn primary">Konfirmasi &amp; Simpan</button></footer>`;
 document.body.append(dialog);
 const accepted=await new Promise(resolve=>{
  dialog.addEventListener('close',()=>{dialog.remove();resolve(dialog.returnValue==='save')},{once:true});
  const [cancel,save]=dialog.querySelectorAll('button');
  cancel.onclick=()=>dialog.close();
  save.onclick=()=>dialog.close('save');
  dialog.showModal();
 });
 return accepted?send({version:data.version}):null;
}
function historyRecord(row,no){
 const job=row.type!=='location',item=row.confirmation;
 const month=m=>m?ASK_FULL_MONTHS[m]+' 2026':'—';
 return {NO:no,NIK:row.nik,Nama:row.name,'Area / Site':row.areaSite||'—',Region:row.region||'—','Status Employee SIAD':row.employeeStatusForCase||'—','Kategori Review':row.type==='mapping'?'Ketidaksesuaian JOB dengan Mapping':job?'Perpindahan JOB':'Perpindahan CTP/Unit Name',
  Perpindahan:row.type==='mapping'?`${row.job} → ${row.expectedJob}`:job?`${row.previousJob} → ${row.currentJob}`:`${row.previousCtp} · ${row.previousUnit} → ${row.channel} · ${row.unit}`,
  'Bulan SIAD':job?month(row.month):[month(row.month),...locationMovementDateLines(row)].join(' | '),
  ...Object.fromEntries(ASK_TRANSFER_DECISION_MONTHS.map(period=>{
   const value=row.scores?.[period];
   return [`ASK ${ASK_SHORT_MONTHS[period]}`,value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))?ASK_HISTORY_SCORE_FORMAT.format(Number(value)):'—'];
  })),
  Review:item.decision==='review'?(item.finalDecision==='include'?'Masuk KPI (setelah review nilai ASK)':item.finalDecision==='exclude'?'Tidak masuk KPI (setelah review nilai ASK)':'Masih perlu review nilai ASK'):({move:'Pindah',no_move:'Tidak pindah',include:'Masuk KPI',exclude:'Tidak masuk KPI',mapping:'Mengikuti mapping',keep:row.type==='job'?'Konfirmasi tanpa perubahan':'Pertahankan JOB ASK'})[item.decision],
  Keterangan:item.reason||item.note||'—','Dikonfirmasi oleh':item.confirmedBy,
  'Waktu Konfirmasi':item.confirmedAt?new Date(item.confirmedAt).toLocaleString('id-ID'):'—'};
}
function locationMovementDateLines(row){
 const dates=(row.siadUnitTimeline||[]).slice(1).map(item=>item.firstSeen).filter(Boolean);
 if(!dates.length&&row.siadDate)dates.push(row.siadDate);
 return dates.map((date,index)=>`${dates.length===1?'Start Date perpindahan':`Start Date perpindahan ${index+1}`}: ${askSiadStartDate(date)}`);
}
function locationAskMonthLabel(month){
 if(!/^\d{4}-\d{2}$/.test(month||''))return '—';
 return `${ASK_FULL_MONTHS['2026-'+month.slice(5)]||month} ${month.slice(0,4)}`;
}
function locationAskMonthSuggestion(row){
 const month=row.askStartMonth;
 const target=`${row.channel||'—'} · ${row.unit||'—'}`;
 const affected=(row.askMismatchMonths||[]).map(m=>ASK_SHORT_MONTHS[m]||m).join(', ');
 return `Mulai ${locationAskMonthLabel(month)}: ${target}. ASK berbeda: ${affected||'—'}.`;
}
function locationAuditRecord(row,no){
 const history=row.askHistory||{},different=row.askMismatchMonths||[];
 const timeline=row.siadUnitTimeline?.length?row.siadUnitTimeline:[
  {ctp:row.previousCtp,unitName:row.previousUnit,unitId:row.previousUnitId},
  {ctp:row.channel,unitName:row.unit,unitId:row.unitId,firstSeen:row.siadDate},
 ];
 const movement=timeline.map(item=>item.unitName||item.unitId||item.ctp||'—').join(' → ');
 const movementDates=timeline.slice(1).map((item,index)=>`Perpindahan ${index+1}: ${item.firstSeen?askSiadStartDate(item.firstSeen):'—'} → ASK ${locationAskMonthLabel(item.askMonth)}`).join(' | ');
 const groups=[];
 for(const month of ASK_TRANSFER_DECISION_MONTHS){
  const item=history[month];
  const label=item?[(item.ctp||'—'),(item.unit||'—')].join(' · '):'';
  const last=groups.at(-1);
  if(label&&last?.label===label&&last.end===ASK_TRANSFER_DECISION_MONTHS[ASK_TRANSFER_DECISION_MONTHS.indexOf(month)-1])last.end=month;
  else if(label)groups.push({start:month,end:month,label});
 }
 const saved=row.confirmation;
 return {NO:no,NIK:row.nik,Nama:row.name,'Area / Site':row.areaSite||'—',Region:row.region||'—','Pindah CTP/Unit Name':movement,
  'Tanggal SIAD per Perpindahan':movementDates,'Bulan SIAD':ASK_FULL_MONTHS[row.month]+' 2026','File SIAD Saat Ini':row.siadFile,
  'Start Date Kontrak (SIAD)':row.siadStartDate,'CTP Sebelumnya (SIAD)':row.previousCtp,'Unit Name Sebelumnya (SIAD)':row.previousUnit,
  'CTP Seharusnya (SIAD)':row.channel,'Unit Name Seharusnya (SIAD)':row.unit,'Status Employee SIAD':row.employeeStatusForCase||row.siadStatus||'—',
  'CTP/Unit di ASK':groups.map(g=>ASK_SHORT_MONTHS[g.start]+(g.start===g.end?'':'–'+ASK_SHORT_MONTHS[g.end])+' · '+g.label).join(' | '),
  'Bulan ASK Berbeda':different.map(m=>ASK_SHORT_MONTHS[m]).join(', '),
  'Usulan Bulan ASK':locationAskMonthSuggestion(row),
  ...Object.fromEntries(ASK_TRANSFER_DECISION_MONTHS.map(m=>['ASK '+ASK_SHORT_MONTHS[m],history[m]?.score??''])),
  'Mulai CTP/Unit Baru di ASK Bulan':saved?.month?ASK_FULL_MONTHS[saved.month]+' 2026':'',
  Keputusan:saved?(saved.decision==='move'?'Pindah':'Tidak pindah'):'Belum dikonfirmasi',
  Alasan:saved?.note||'','Nama Pengonfirmasi':saved?.confirmedBy||'','Waktu Konfirmasi':saved?.confirmedAt?new Date(saved.confirmedAt).toLocaleString('id-ID'):'',
 };
}
async function saveAskOtherJobConfirmation(id,decision,note,confirmedBy){
 const response=await fetch('/api/local-ask-other-job-confirmations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,decision,note,confirmedBy})});
 if(!response.ok)throw new Error('Konfirmasi perpindahan JOB lain gagal disimpan');
 return response.json();
}
function askMissingKpiNote(row,months){
 const notes=[];
 if(row.kpiNote)return [...new Set(String(row.kpiNote).split(/;\s*/).map(note=>note.trim()).filter(Boolean))].join('; ');
 const lastScored=(months||[]).findLastIndex(month=>Number.isFinite(row.scores?.[month]));
 const missingMonth=(months||[]).slice(lastScored+1).find(month=>!Number.isFinite(row.scores?.[month]));
 if(row.employeeStatus==='0'){
  notes.push(missingMonth?`RESIGN: Tidak masuk KPI mulai ${ASK_FULL_MONTHS[missingMonth]||new Intl.DateTimeFormat('id-ID',{month:'long',timeZone:'UTC'}).format(new Date(`${missingMonth}-01T00:00:00Z`))} ${missingMonth.slice(0,4)}`:'RESIGN: Tidak masuk KPI');
 }else if(row.employeeStatus!=='1'){
  notes.push('Status akhir SIAD tidak tersedia; KPI belum dapat dipastikan');
 }
 const jobs=Object.entries(row.jobs||{}).sort(([a],[b])=>a.localeCompare(b));
 const excluded=jobs.filter(([,job])=>['cs sar','non agent'].includes(String(job||'').trim().toLocaleLowerCase('id')));
 if(excluded.length){
  const monthLabel=month=>`${ASK_FULL_MONTHS[month]||month} ${month.slice(0,4)}`;
  const affected=excluded.map(([month,job])=>`${monthLabel(month)} (${String(job).trim()})`).join(', ');
  const previous=jobs.filter(([month,job])=>month<excluded[0][0]&&!['cs sar','non agent'].includes(String(job||'').trim().toLocaleLowerCase('id'))).at(-1);
  notes.push(`Tidak masuk KPI pada ${affected}${previous?`; perpindahan dari JOB ${String(previous[1]).trim()} (${monthLabel(previous[0])})`:''}`);
 }
 if(Object.hasOwn(row,'jobNameMatch')){
  if(row.jobNameMatch===true)notes.push('Job Name ASK cocok dengan SIAD');
  else if(row.jobNameMatch===false)notes.push('Job Name ASK berbeda dengan SIAD; cek perubahan JOB');
  else notes.push('Job Name belum dapat dicocokkan dengan SIAD');
 }
 if(row.currentKpiNote&&row.employeeStatus==='1')notes.push(row.currentKpiNote);
 if(!notes.length&&missingMonth)notes.push(`Skor ASK ${ASK_FULL_MONTHS[missingMonth]||missingMonth} ${missingMonth.slice(0,4)} tidak ada; penyebab belum tercatat`);
 return notes.join('; ')||'—';
}
function askSiadStartDate(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return '—';
 return new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${value}T00:00:00Z`));
}
function askComparisonLabel(value){
 return value===true?'Cocok':value===false?'Tidak cocok':'Tidak tersedia';
}
function isContiguousMonths(months){
 if(months.length<=1)return true;
 for(let i=1;i<months.length;i++){
  const [y1,m1]=months[i-1].split('-').map(Number),[y2,m2]=months[i].split('-').map(Number);
  if((y2*12+m2)-(y1*12+m1)!==1)return false;
 }
 return true;
}
function formatAskTriggerLabel(from,to){
 const f=ASK_SHORT_MONTHS[from]||from.slice(5);
 const t=ASK_SHORT_MONTHS[to]||to.slice(5);
 const y=to.slice(0,4);
 return from===to?`${f} ${y} (MoM)`:`${f} – ${t} ${y}`;
}
function formatAskRangeTitle(months){
 const list=(months||[]).slice().sort();
 if(!list.length)return 'Performance ASK 2026';
 const year=list[list.length-1].slice(0,4);
 if(list.length===1)return `Performance ASK ${ASK_FULL_MONTHS[list[0]]||list[0]} ${year}`;
 if(isContiguousMonths(list))return `Performance ASK ${ASK_FULL_MONTHS[list[0]]||list[0]} - ${ASK_FULL_MONTHS[list[list.length-1]]||list[list.length-1]} ${year}`;
 return `Performance ASK ${list.map(m=>ASK_SHORT_MONTHS[m]||m).join(', ')} ${year}`;
}
function askFourMonthPanel(){
 const monthOpts=selected=>ASK_ALL_MONTHS_2026.map(([v,lbl])=>`<option value="${v}"${v===selected?' selected':''}>${lbl} 2026</option>`).join('');
 return `<section class="ak-dashboard ak-panel ask-four-month" aria-labelledby="ask-four-month-title"><div class="ak-section-head"><div><span class="ak-eyebrow">PERINGKAT AGENT</span><h3 id="ask-four-month-title">Performance ASK Januari - Oktober 2026</h3><p id="ask-four-month-desc">ASK bulanan diambil dari kolom Skor Akhir. AVG adalah rata-rata nilai Skor Akhir pada rentang bulan terpilih; jika hanya 1 bulan yang dipilih, kolom AVG diganti menjadi perbandingan MoM terhadap bulan sebelumnya.</p></div><button class="btn" type="button" id="askFourMonthExcel">↓ Download Excel</button></div><div class="ask-four-month-tabs" role="tablist" aria-label="CTP ranking ASK">${[['','All CTP'],['GraPARI','GraPARI'],['Call Center','Call Center'],['E-Care','E-Care']].map(([value,label])=>`<button type="button" role="tab" data-ask-four-channel="${value}" aria-selected="${askFourMonthState.channel===value}" aria-controls="askFourMonthResult" class="${askFourMonthState.channel===value?'active':''}">${label}</button>`).join('')}</div><form id="askFourMonthFilters" class="ask-four-month-filters"><label>Periode Bulan<button type="button" id="askPeriodTrigger" class="ask-period-trigger"><span id="askPeriodLabel">${el(formatAskTriggerLabel(askFourMonthState.from,askFourMonthState.to))}</span><span aria-hidden="true">📅</span></button></label><label>Search nama / NIK<input name="q" type="search" value="${el(askFourMonthState.q)}" placeholder="Cari nama atau NIK"></label><label>JOB<select name="job"><option value="">Semua JOB</option></select></label><label>Area / Site<select name="areaSite"><option value="">Semua area / site</option></select></label><label>Region<select name="region"><option value="">Semua region</option></select></label><label>Unit<select name="unit"><option value="">Semua unit</option></select></label><label>Urutkan<select name="sort"><option value="desc">Terbesar ke terkecil</option><option value="asc">Terkecil ke terbesar</option></select></label><button class="btn" type="button" id="askFourMonthClear">Clear</button></form><div id="askFourMonthResult" aria-live="polite"><p class="ak-empty luna-loading"><span class="luna-spinner" aria-hidden="true"></span><span>Memuat ranking…</span></p></div>
<dialog id="askPeriodDialog" class="ask-period-dialog" aria-labelledby="askPeriodDialogTitle">
 <div class="ask-period-head"><h4 id="askPeriodDialogTitle">Pilih Rentang Bulan ASK</h4><button type="button" class="ask-period-close" id="askPeriodClose" aria-label="Tutup">✕</button></div>
 <div class="ask-period-body">
  <div class="ask-period-yearbar"><button type="button" class="ask-period-yearbtn" id="askPeriodPrevYear" aria-label="Tahun sebelumnya">‹</button><strong id="askPeriodYearLabel">2026</strong><button type="button" class="ask-period-yearbtn" id="askPeriodNextYear" aria-label="Tahun berikutnya">›</button></div>
  <div class="ask-period-presets">
   <button type="button" class="ask-period-preset" data-preset="q1">Q1 (Jan–Mar)</button>
   <button type="button" class="ask-period-preset" data-preset="q2">Q2 (Apr–Jun)</button>
   <button type="button" class="ask-period-preset" data-preset="q3">Q3 (Jul–Sep)</button>
   <button type="button" class="ask-period-preset" data-preset="q4">Q4 (Okt–Des)</button>
   <button type="button" class="ask-period-preset" data-preset="all">Semua Tersedia</button>
  </div>
  <div class="ask-period-grid" id="askPeriodGrid"></div>
  <div class="ask-period-summary" id="askPeriodSummary">Klik bulan awal lalu bulan akhir, atau klik 1 bulan untuk mode MoM.</div>
 </div>
 <div class="ask-period-foot"><button type="button" class="btn" id="askPeriodCancel">Batal</button><button type="button" class="ask-period-apply" id="askPeriodApply">Terapkan</button></div>
</dialog>
</section>`}
let cachedZeroScoreReview=null;
function bindAskFourMonthRanking(){
 const form=document.getElementById('askFourMonthFilters'),mount=document.getElementById('askFourMonthResult'),tabs=[...document.querySelectorAll('[data-ask-four-channel]')],clearButton=document.getElementById('askFourMonthClear'),excelButton=document.getElementById('askFourMonthExcel');
 if(!form||!mount)return;
 let request=0;
 const select=(name,values,selected,all)=>{const field=form.elements[name];field.innerHTML=`<option value="">${all}</option>`+values.map(value=>`<option value="${el(value)}"${value===selected?' selected':''}>${el(value)}</option>`).join('')};
 const load=async()=>{
  const ticket=++request;
  tabs.forEach(tab=>{const active=tab.dataset.askFourChannel===askFourMonthState.channel;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',String(active))});
  mount.innerHTML='<p class="ak-empty luna-loading"><span class="luna-spinner" aria-hidden="true"></span><span>Memuat ranking…</span></p>';
  const jobReviewMode=askFourMonthState.status==='review'&&askFourMonthState.reviewCase==='job';
  const caseMode=askFourMonthState.status==='review'&&askFourMonthState.reviewCase==='location';
  const quadrantMode=askFourMonthState.status==='quadrantReview';
  const auditMode=jobReviewMode||askFourMonthState.status==='jobConfirmed'||quadrantMode;
  const confirmedAuditMode=askFourMonthState.status==='jobConfirmed';
  const params=new URLSearchParams(Object.entries(askFourMonthState).map(([key,value])=>[key,Array.isArray(value)?value.join(','):String(value)]));
  if(auditMode)params.set('status','active');
  if(caseMode){params.delete('employeeStatus');params.delete('inKpi')}
  if(askFourMonthState.to==='2026-12')params.set('to','2026-11');
  try{
   const auditParams=new URLSearchParams({from:askFourMonthState.from,to:askFourMonthState.to,q:askFourMonthState.q,channel:askFourMonthState.channel,areaSite:askFourMonthState.areaSite,region:askFourMonthState.region,unit:askFourMonthState.unit,transition:askFourMonthState.auditTransition,janMatch:askFourMonthState.auditJanMatch,confirmation:jobReviewMode?'pending':confirmedAuditMode?'confirmed':'',sortKey:jobReviewMode?askFourMonthState.auditSortKey:'',sortDir:jobReviewMode?askFourMonthState.auditSortDir:'asc',page:String(askFourMonthState.page),limit:String(askFourMonthState.limit)});
   if(confirmedAuditMode){auditParams.set('history','1');auditParams.set('historyType',askFourMonthState.historyType)}
   if(askFourMonthState.status==='quadrantReview'){auditParams.set('export','all');auditParams.set('limit','100')}
   const caseParams=new URLSearchParams({from:askFourMonthState.from,to:askFourMonthState.to,q:askFourMonthState.q,channel:askFourMonthState.channel,areaSite:askFourMonthState.areaSite,region:askFourMonthState.region,unit:askFourMonthState.unit,type:askFourMonthState.reviewCase,mappingDirection:askFourMonthState.mappingDirection||'',kpiImpact:askFourMonthState.mappingKpiImpact,view:askFourMonthState.mappingView,detail:askFourMonthState.caseDetail,confirmation:askFourMonthState.caseConfirmation,employeeStatus:askFourMonthState.employeeStatus,inKpi:askFourMonthState.inKpi,page:String(askFourMonthState.page),limit:String(askFourMonthState.limit)});
   const fetchRanking=()=>fetch('/api/local-ask-four-month-ranking?'+params).then(r=>r.ok?r:fetch('/api/local-ask-four-month-ranking?'+params));
   const [response,auditResponse,caseResponse,zeroData,monthlyResponse,reviewRecords]=await Promise.all([
    fetchRanking(),
    fetch('/api/local-ask-job-audit?'+auditParams),
    caseMode?fetch('/api/local-ask-review-cases?'+caseParams):Promise.resolve(null),
    cachedZeroScoreReview?Promise.resolve(cachedZeroScoreReview):fetch('/api/local-ask-zero-score-review').then(async r=>r.ok?(cachedZeroScoreReview=await r.json()):null).catch(()=>null),
    fetch('/api/local-ask-monthly-decisions?'+params),
    readAskTransferConfirmations().catch(()=>({}))
   ]);
   if(!response.ok)throw new Error('Ranking tidak tersedia');
   const data=await response.json();
   const monthlyData=monthlyResponse.ok?await monthlyResponse.json():{available:false,rows:[]};
   const monthlyRows=monthlyData.rows||[];
   const monthlyReviewCount=monthlyRows.filter(row=>row.needsReview).length;
   const monthlyConfirmedCount=monthlyRows.filter(row=>row.decision==='excluded').length;
   const afterMonthlySaved=payload=>{
     askFourMonthState.status=payload.decision.endsWith('_review')?'quadrantReview':payload.decision==='excluded'?'jobConfirmed':'active';askFourMonthState.page=1;
     localAskRequested=false;loadLocalAskReport();load();notify('Keputusan per bulan tersimpan. Perhitungan KPI diperbarui.');
   };
   const bindMonthly=()=>{
    mount.querySelectorAll('[data-monthly-nik]').forEach(button=>button.onclick=()=>openAskMonthlyDecision({nik:button.dataset.monthlyNik,name:button.dataset.monthlyName,month:button.dataset.monthlyMonth},monthlyRows,afterMonthlySaved));
    mount.querySelectorAll('[data-review-person]').forEach(button=>button.onclick=()=>{
     const month=button.closest('td')?.querySelector('.monthly-review-month')?.value;
     if(!month)return;
     const zero=button.dataset.reviewZero==='1',toMonth=zero&&month==='2026-01'?'2026-11':month;
     openAskMonthlyDecision({nik:button.dataset.reviewPerson,name:button.dataset.reviewName,month,toMonth,defaultReason:zero?'Perlu Review ASK':'Perlu review nilai ASK'},monthlyRows,afterMonthlySaved);
    });
    mount.querySelectorAll('[data-monthly-export]').forEach(button=>button.onclick=()=>csvDownload('ask-keputusan-bulanan',monthlyRows.filter(row=>button.dataset.monthlyExport==='review'?row.needsReview:row.decision==='excluded').map(row=>({NIK:row.nik,Nama:row.name,Bulan:row.month,Mulai:row.fromMonth,Sampai:row.toMonth,Nilai_ASK:row.score,Status:row.label,Masuk_KPI:row.inKpi?1:0,Keterangan:row.reason,Pemeriksa:row.confirmedBy,Waktu:row.confirmedAt}))));
   };
   const auditData=(auditResponse.ok?await auditResponse.json():null)||(monthlyData.available?{available:true,rows:[],months:data.months,options:{areas:[],units:[],transitions:[]},counts:{job:0,location:0},confirmationCounts:{confirmed:0},uniquePeople:0,total:0,start:0,end:0,page:1,pages:1}:null);
   const caseData=caseResponse?.ok?await caseResponse.json():null;
   if(ticket!==request||!mount.isConnected)return;
   if(quadrantMode&&!zeroData?.available&&!monthlyData.available)throw new Error('Review skor ASK 0 belum tersedia');
   if(!data.available){mount.innerHTML=`<p class="ak-empty">Ranking ASK belum tersedia. Bulan yang ada: ${el((data.availableMonths||[]).join(', ')||'belum ada')}.</p>`;return}
   const optionData=(quadrantMode&&zeroData?.options?zeroData:auditMode&&auditData?.options?auditData:caseMode&&caseData?.options?caseData:data);
   select('areaSite',[...new Set([...optionData.options.areas,...(data.options?.areas||[]),...monthlyRows.map(r=>r.areaSite).filter(Boolean)])],askFourMonthState.areaSite,'Semua area / site');
   select('region',[...new Set([...(optionData.options.regions||[]),...(data.options?.regions||[]),...monthlyRows.map(r=>r.region).filter(Boolean)])],askFourMonthState.region,'Semua region');
   select('unit',[...new Set([...optionData.options.units,...(data.options?.units||[]),...monthlyRows.map(r=>r.unit).filter(Boolean)])],askFourMonthState.unit,'Semua unit');
   select('job',data.options.jobs,askFourMonthState.job,'Semua JOB');
   form.elements.q.placeholder=auditMode&&!quadrantMode?'Cari nama, NIK, atau start date SIAD':'Cari nama atau NIK';
   form.elements.job.closest('label').hidden=auditMode||caseMode;
   form.elements.sort.closest('label').hidden=auditMode||caseMode;
   form.elements.sort.value=askFourMonthState.sort;
   const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
   const titleEl=document.getElementById('ask-four-month-title');
   const descEl=document.getElementById('ask-four-month-desc');
   const lastM=data.months[data.months.length-1];
   const lastFull=ASK_FULL_MONTHS[lastM]||lastM;
   const lastShort=ASK_SHORT_MONTHS[lastM]||lastM;
   if(titleEl)titleEl.textContent=confirmedAuditMode?'Sudah Terkonfirmasi':quadrantMode?'Review Nilai ASK':askFourMonthState.status==='review'?'Perlu Konfirmasi':formatAskRangeTitle(data.months);
   if(descEl)descEl.textContent=confirmedAuditMode?'Riwayat JOB dan CTP/Unit berdasarkan bulan SIAD, diurutkan dari konfirmasi terbaru.':quadrantMode
    ? 'Review nilai ASK per orang per bulan. Label Masuk KPI berarti nilai saat ini tetap dihitung; Tidak masuk KPI berarti nilai dikeluarkan dari perhitungan. Kasus skor nol dan perpindahan JOB tersedia di bagian berikutnya.' :caseMode
    ? 'Perpindahan CTP atau unit pertama terlihat pada snapshot SIAD setelah Januari, dibandingkan dengan riwayat ASK. Tanggal snapshot bukan tanggal efektif perpindahan.'
    : auditMode
    ? 'Perubahan JOB yang belum sesuai dengan JOB atau Job Name pada ASK. Bulan SIAD menunjukkan kapan JOB baru pertama terlihat; tanggal efektif perpindahan belum dapat dipastikan dari snapshot yang tersedia.'
    : askFourMonthState.status==='review'
    ? 'Skor ASK 0 pada bulan terakhir dan skor bulan sebelumnya tersedia. Status, JOB, dan Job Name dibandingkan dengan SIAD 30 November untuk pemeriksaan.'
    : data.singleMonth
    ? `Menampilkan Skor Akhir bulan ${lastFull} tanpa AVG, disertai perbandingan MoM terhadap ${data.previousMonth?(ASK_FULL_MONTHS[data.previousMonth]||data.previousMonth):'bulan sebelumnya'}.`
    : `ASK bulanan diambil dari kolom Skor Akhir. AVG adalah rata-rata nilai ASK di atas 0 pada rentang terpilih. Nilai 0 tetap tampil tetapi tidak menjadi pembagi. Pemeriksaan perpindahan JOB dan CTP/Unit tersedia di Perlu Konfirmasi.`;
   if(Array.isArray(data.availableMonths))availableAskMonths=(['job','location'].includes(askFourMonthState.reviewCase)&&askFourMonthState.status==='review'||confirmedAuditMode)?[...data.availableMonths,'2026-12']:data.availableMonths;
   const periodLbl=document.getElementById('askPeriodLabel');
   if(periodLbl)periodLbl.textContent=formatAskTriggerLabel(askFourMonthState.from,askFourMonthState.to);
   const activeFilters=[askFourMonthState.q,askFourMonthState.job,askFourMonthState.areaSite,askFourMonthState.unit,askFourMonthState.auditTransition,askFourMonthState.auditJanMatch,askFourMonthState.auditSortKey,askFourMonthState.reviewFilter].filter(Boolean).length+(askFourMonthState.sort!=='desc'?1:0)+(askFourMonthState.status!=='active'?1:0)+(askFourMonthState.reviewCase!=='job'?1:0)+(askFourMonthState.caseDetail?1:0)+(askFourMonthState.caseConfirmation!=='pending'?1:0)+(askFourMonthState.employeeStatus?1:0)+(askFourMonthState.inKpi?1:0);
   if(clearButton){clearButton.textContent=activeFilters?`Clear (${activeFilters})`:'Clear';clearButton.disabled=activeFilters===0}
   const pageSize=askFourMonthState.limit||100,start=(askFourMonthState.page-1)*pageSize+1,end=start+data.rows.length-1;
   const noKpiStatus=askFourMonthState.status==='inactive'||askFourMonthState.status==='excluded';
   const siadReviewStatus=askFourMonthState.status==='excluded';
   const confirmationStatus=askFourMonthState.status==='review'&&askFourMonthState.reviewCase==='scoreZero';
   const reviewByEvent=new Map(Object.values(reviewRecords||{}).filter(item=>item.decision==='review'&&!item.finalDecision).map(item=>[`${item.nik}|${item.eventId||''}`,item]));
   const quadrantReviewRows=askFourMonthState.status==='quadrantReview'?(auditData?.rows||[]).filter(row=>reviewByEvent.has(`${row.nik}|${row.id||''}`)):[];
   const zeroScoreReviewRows=quadrantMode?(zeroData?.rows||[]).filter(row=>
    (!askFourMonthState.channel||row.channel===askFourMonthState.channel)&&
    (!askFourMonthState.areaSite||row.areaSite===askFourMonthState.areaSite)&&
    (!askFourMonthState.region||row.region===askFourMonthState.region)&&
    (!askFourMonthState.unit||row.unit===askFourMonthState.unit)&&
    (!askFourMonthState.q||[row.name,row.nik].some(value=>String(value||'').toLocaleLowerCase('id').includes(askFourMonthState.q.toLocaleLowerCase('id'))))):[];
   const zeroPendingCount=(zeroData?.rows||[]).filter(row=>(zeroData?.months||[]).some(month=>!monthlyRows.some(item=>item.nik===row.nik&&item.month===month))).length;
   const monthlyReviewPeople=new Set(monthlyRows.filter(row=>row.needsReview).map(row=>row.nik)).size;
   const quadrantReviewCount=reviewByEvent.size+zeroPendingCount;
   const statusPills=`<div class="ask-status-pills" role="tablist" aria-label="Status ASK"><button type="button" role="tab" aria-selected="${askFourMonthState.status==='active'}" class="ask-status-pill${askFourMonthState.status==='active'?' is-active':''}" data-ask-four-status="active">ASK Ranking (${fmt.format(data.complete)})</button><button type="button" role="tab" aria-selected="${askFourMonthState.status==='inactive'}" class="ask-status-pill${askFourMonthState.status==='inactive'?' is-active':''}" data-ask-four-status="inactive">Tidak Aktif / Resign (${fmt.format(data.inactiveTotal??data.incomplete)})</button><button type="button" role="tab" aria-selected="${askFourMonthState.status==='review'}" class="ask-status-pill${askFourMonthState.status==='review'?' is-active':''}" data-ask-four-status="review">Perlu Konfirmasi</button><button type="button" role="tab" aria-selected="${confirmedAuditMode}" class="ask-status-pill${confirmedAuditMode?' is-active':''}" data-ask-four-status="jobConfirmed">Sudah Terkonfirmasi (${fmt.format((auditData?.confirmationCounts?.confirmed??0)+monthlyConfirmedCount)})</button><button type="button" role="tab" aria-selected="${askFourMonthState.status==='quadrantReview'}" class="ask-status-pill${askFourMonthState.status==='quadrantReview'?' is-active':''}" data-ask-four-status="quadrantReview">Review Nilai ASK (${quadrantReviewCount+monthlyReviewPeople})</button></div>`;
   const caseSelect=askFourMonthState.status==='review'?`<label class="ask-limit-select">Kategori Review <select id="askReviewCase" aria-label="Kategori review perlu konfirmasi"><option value="job"${askFourMonthState.reviewCase==='job'?' selected':''}>Perpindahan JOB</option><option value="location"${askFourMonthState.reviewCase==='location'?' selected':''}>Perpindahan CTP/Unit Name</option></select></label>`:'';
   const siadStatusSelect=noKpiStatus||confirmationStatus?`<label class="ask-limit-select">Status SIAD 30 Nov <select id="askFourEmployeeStatus" aria-label="Filter status SIAD 30 November"><option value=""${!askFourMonthState.employeeStatus?' selected':''}>Semua</option><option value="0"${askFourMonthState.employeeStatus==='0'?' selected':''}>0 · Tidak aktif</option><option value="1"${askFourMonthState.employeeStatus==='1'?' selected':''}>1 · Aktif</option></select></label>`:'';
   const kpiSelect=askFourMonthState.status==='inactive'?`<label class="ask-limit-select">Masuk KPI <select id="askFourInKpi" aria-label="Filter Masuk KPI"><option value=""${!askFourMonthState.inKpi?' selected':''}>Semua</option><option value="1"${askFourMonthState.inKpi==='1'?' selected':''}>1 · Masuk KPI</option><option value="0"${askFourMonthState.inKpi==='0'?' selected':''}>0 · Di luar KPI</option></select></label>`:'';
   const limitSelect=`<label class="ask-limit-select">Tampilkan <select id="askFourMonthLimit" aria-label="Jumlah baris per halaman">${[25,50,100].map(n=>`<option value="${n}"${n===pageSize?' selected':''}>${n}</option>`).join('')}</select> baris</label>`;
   const bindCaseSelect=()=>mount.querySelector('#askReviewCase')?.addEventListener('change',event=>{askFourMonthState.reviewCase=event.target.value;askFourMonthState.caseDetail='';askFourMonthState.caseConfirmation='pending';askFourMonthState.auditTransition='';askFourMonthState.employeeStatus='';askFourMonthState.inKpi='';askFourMonthState.mappingMatch='';askFourMonthState.page=1;askFourMonthState.areaSite='';askFourMonthState.region='';askFourMonthState.unit='';if(['job','location'].includes(askFourMonthState.reviewCase)&&askFourMonthState.to==='2026-11')askFourMonthState.to='2026-12';load()});
   if(caseMode){
    if(!caseData?.available)throw new Error('Kasus ASK belum tersedia');
    const locationCase=askFourMonthState.reviewCase==='location';
    if(locationCase){
     const show=value=>el(value===null||value===undefined||value===''?'—':value);
     const detailSelect=`<label class="ask-limit-select">Perubahan <select id="askCaseDetail" aria-label="Filter jenis perubahan"><option value="">Semua</option><option value="ctp"${askFourMonthState.caseDetail==='ctp'?' selected':''}>CTP</option><option value="unit"${askFourMonthState.caseDetail==='unit'?' selected':''}>Unit Name</option></select></label>`;
     const confirmationSelect=`<label class="ask-limit-select">Konfirmasi <select id="askCaseConfirmation"><option value="pending"${askFourMonthState.caseConfirmation==='pending'?' selected':''}>Belum dikonfirmasi</option><option value="confirmed"${askFourMonthState.caseConfirmation==='confirmed'?' selected':''}>Sudah dikonfirmasi</option><option value=""${askFourMonthState.caseConfirmation===''?' selected':''}>Semua</option></select></label>`;
     const headers=Object.keys(locationAuditRecord({},0));
     const rows=caseData.rows.map((row,index)=>{
      const record=locationAuditRecord(row,caseData.start+index);
      const cells=headers.map(key=>{
       const value=record[key];
       if(key==='Nama')return `<th scope="row">${show(value)}</th>`;
       if(key==='Pindah CTP/Unit Name')return `<td><strong>${show(value)}</strong></td>`;
       if(key==='Tanggal SIAD per Perpindahan')return `<td class="ask-location-history">${value.split(' | ').map(show).join('<br>')}</td>`;
       if(key==='Start Date Kontrak (SIAD)')return `<td>${show(askSiadStartDate(value))}</td>`;
       if(key==='CTP/Unit di ASK')return `<td class="ask-location-history">${value.split(' | ').map(show).join('<br>')}</td>`;
       if(key==='Usulan Bulan ASK')return `<td class="ask-location-history">${show(value)}</td>`;
       if(key==='Mulai CTP/Unit Baru di ASK Bulan')return `<td><select class="location-month" aria-label="Bulan mulai CTP atau unit baru ${show(row.name)}" ${row.confirmation?.decision==='no_move'?'disabled':''}><option value="">Pilih bulan</option>${ASK_TRANSFER_DECISION_MONTHS.map(m=>`<option value="${m}" ${m===(row.confirmation?.month||row.askStartMonth)?'selected':''}>${ASK_FULL_MONTHS[m]} 2026</option>`).join('')}</select></td>`;
       if(key==='Keputusan')return `<td><select class="location-decision" aria-label="Keputusan lokasi ${show(row.name)}"><option value="">Pilih keputusan</option><option value="move" ${row.confirmation?.decision==='move'?'selected':''}>Pindah</option><option value="no_move" ${row.confirmation?.decision==='no_move'?'selected':''}>Tidak pindah</option></select></td>`;
       if(key==='Alasan'||key==='Nama Pengonfirmasi')return `<td class="ask-location-confirm"><input class="${key==='Alasan'?'location-note':'location-confirmer'}" maxlength="${key==='Alasan'?500:100}" aria-label="${key} ${show(row.name)}" placeholder="${key}" value="${el(value)}">${key==='Nama Pengonfirmasi'?'<button class="btn location-save" type="button">Pratinjau</button>':''}</td>`;
       if(key.startsWith('ASK ')){
        const mismatch=row.askMismatchMonths.some(m=>key==='ASK '+ASK_SHORT_MONTHS[m]);
        return `<td class="is-num${mismatch?' location-mismatch':''}">${Number.isFinite(value)?fmt.format(value):'—'}</td>`;
       }
       return `<td>${show(value)}</td>`;
      });
      return `<tr data-location-id="${el(row.id)}">${cells.join('')}</tr>`;
     }).join('');
     mount.innerHTML=`<div class="ask-four-month-toolbar">${statusPills}<div class="ask-four-month-meta">${caseSelect}${detailSelect}${confirmationSelect}<span>${fmt.format(caseData.start)}–${fmt.format(caseData.end)} dari ${fmt.format(caseData.total)} kasus · ${fmt.format(caseData.uniquePeople)} orang unik</span>${limitSelect}</div></div><p class="ask-table-hint">Tanggal SIAD per Perpindahan menunjukkan kapan tiap unit baru pertama terlihat. Unit ASK baru berlaku pada bulan yang sama jika tanggalnya sampai 15, atau bulan berikutnya jika setelah 15. Tanggal ini adalah tanggal snapshot, bukan tanggal efektif mutasi. Start Date Kontrak (SIAD) ditampilkan terpisah. Bulan mulai ASK mengikuti konfirmasi. Skor yang disorot menandai bulan saat CTP atau unit ASK berbeda dari SIAD. Februari tidak dibandingkan karena data penempatannya tidak valid. Untuk Pindah, pilih bulan mulai ASK. Pindah memperbarui dashboard dan sheet final Excel clean mulai bulan pilihan hingga sebelum perpindahan berikutnya. Riwayat audit menunjukkan lokasi ASK sebelum koreksi.</p><div class="tablewrap ask-four-month-table is-many-months is-location-audit" tabindex="0" aria-label="Perpindahan CTP atau Unit menurut SIAD yang belum diikuti ASK"><table><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="${headers.length}">Tidak ada perpindahan SIAD yang belum diikuti ASK pada filter ini.</td></tr>`}</tbody></table></div><div class="ak-pagination"><button class="btn" type="button" data-ask-four-page="-1" ${caseData.page===1?'disabled':''}>← Sebelumnya</button><span>${fmt.format(caseData.start)}–${fmt.format(caseData.end)} dari ${fmt.format(caseData.total)}</span><button class="btn" type="button" data-ask-four-page="1" ${caseData.page>=caseData.pages?'disabled':''}>Berikutnya →</button></div>`;
     bindCaseSelect();
     for(const [id,key] of [['askCaseDetail','caseDetail'],['askCaseConfirmation','caseConfirmation']])mount.querySelector('#'+id)?.addEventListener('change',event=>{askFourMonthState[key]=event.target.value;askFourMonthState.page=1;load()});
     mount.querySelectorAll('.location-decision').forEach(select=>select.addEventListener('change',()=>{
      const field=select.closest('tr').querySelector('.location-month');
      field.disabled=select.value==='no_move';
      if(field.disabled)field.value='';
     }));
     mount.querySelectorAll('.location-save').forEach(button=>button.addEventListener('click',async()=>{
      const tr=button.closest('[data-location-id]');
      const field=name=>tr.querySelector('.location-'+name).value.trim();
      const decision=field('decision'),month=field('month'),confirmedBy=field('confirmer'),note=field('note');
      if(!decision||confirmedBy.length<2||!note||(decision==='move'&&!month)){
       notify('Pilih keputusan, isi alasan dan nama pengonfirmasi. Untuk Pindah, pilih juga bulan mulai ASK.');
       return;
      }
      button.disabled=true;
      try{
       const result=await reviewAskTransfer('location',{id:tr.dataset.locationId,decision,note,confirmedBy,month});
       if(!result){button.disabled=false;return}
       if(caseData.rows.length===1&&askFourMonthState.page>1&&askFourMonthState.caseConfirmation==='pending')askFourMonthState.page--;
       askFourMonthState.status='jobConfirmed';askFourMonthState.historyType='';askFourMonthState.page=1;
       localAskRequested=false;
       loadLocalAskReport();
       notify(result.incomplete?'Lokasi tersimpan. Cek area, regional atau model bisnis yang belum terpetakan.':result.files?'Lokasi diperbarui di dashboard dan '+result.files+' file Excel clean.':'Keputusan tersimpan. Tidak ada lokasi Excel yang perlu diubah.');
       load();
      }catch(error){button.disabled=false;notify(error.message)}
     }));
     mount.querySelectorAll('[data-ask-four-status]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.status=button.dataset.askFourStatus;if(askFourMonthState.status!=='review'&&askFourMonthState.to==='2026-12')askFourMonthState.to='2026-11';askFourMonthState.page=1;load()}));
     mount.querySelector('#askFourMonthLimit')?.addEventListener('change',event=>{askFourMonthState.limit=Number(event.target.value)||100;askFourMonthState.page=1;load()});
     mount.querySelectorAll('[data-ask-four-page]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.page+=Number(button.dataset.askFourPage);load()}));
     return;
    }
    const detailSelect=`<label class="ask-limit-select">Perubahan <select id="askCaseDetail" aria-label="Filter jenis perubahan"><option value="">Semua</option>${(locationCase?[['ctp','CTP'],['unit','Unit Name']]:[['job','JOB'],['jobName','Job Name']]).map(([value,label])=>`<option value="${value}"${askFourMonthState.caseDetail===value?' selected':''}>${label}</option>`).join('')}</select></label>`;
    const statusSelect=`<label class="ask-limit-select">Status SIAD bulan ini <select id="askCaseStatus"><option value="">Semua</option><option value="1"${askFourMonthState.employeeStatus==='1'?' selected':''}>1 · Aktif</option><option value="0"${askFourMonthState.employeeStatus==='0'?' selected':''}>0 · Tidak aktif</option></select></label>`;
    const kpiCaseSelect=`<label class="ask-limit-select">Masuk KPI <select id="askCaseKpi"><option value="">Semua</option><option value="1"${askFourMonthState.inKpi==='1'?' selected':''}>1 · Masuk KPI</option><option value="0"${askFourMonthState.inKpi==='0'?' selected':''}>0 · Di luar KPI</option></select></label>`;
    const headers=locationCase?['NO','NIK','Nama','Area / Site','Region','Bulan Sebelumnya','Bulan Saat Ini','CTP Sebelumnya','CTP Saat Ini','Unit Name Sebelumnya','Unit Name Saat Ini','Perubahan','Skor Akhir','Masuk KPI']
     :['NO','NIK','Nama','Area / Site','Region','Bulan ASK','CTP','Unit Name','JOB ASK','JOB SIAD','Cek JOB','Job Name ASK','Job Name SIAD','Cek Job Name','Skor Akhir','Masuk KPI'];
    const show=value=>el(value===null||value===undefined||value===''?'—':value);
    const rows=caseData.rows.map((row,index)=>`<tr><td>${caseData.start+index}</td><td>${show(row.nik)}</td><th scope="row">${show(row.name)}</th><td>${show(row.areaSite)}</td><td>${show(row.region)}</td>${locationCase
     ?`<td>${show(row.previousMonth)}</td><td>${show(row.month)}</td><td>${show(row.previousCtp)}</td><td>${show(row.channel)}</td><td>${show(row.previousUnit)}</td><td>${show(row.unit)}</td><td>${[row.ctpChanged?'CTP':'',row.unitChanged?'Unit Name':''].filter(Boolean).join(' + ')}</td>`
     :`<td>${show(row.month)}</td><td>${show(row.channel)}</td><td>${show(row.unit)}</td><td>${show(row.job)}</td><td>${show(row.siadJob)}</td><td>${row.jobMatch===false?'Tidak cocok':'Cocok'}</td><td>${show(row.jobName)}</td><td>${show(row.siadJobName)}</td><td>${row.jobNameMatch===false?'Tidak cocok':'Cocok'}</td>`}<td class="is-num">${Number.isFinite(Number(row.score))?fmt.format(Number(row.score)):'—'}</td><td class="is-num">${row.kpiIncluded?1:0}</td></tr>`).join('');
    mount.innerHTML=`<div class="ask-four-month-toolbar">${statusPills}<div class="ask-four-month-meta">${caseSelect}${detailSelect}${statusSelect}${kpiCaseSelect}<span>${fmt.format(caseData.start)}–${fmt.format(caseData.end)} dari ${fmt.format(caseData.total)} kasus</span>${limitSelect}</div></div><p class="ask-table-hint">${locationCase?'Perubahan terlihat pada ASK clean antarbulan. Periksa SIAD sebelum menentukan tanggal efektif dan dampak KPI.':'Kolom SIAD yang dibandingkan berasal dari bulan ASK yang sama. Perbedaan ini memerlukan pemeriksaan, bukan perubahan KPI otomatis.'}</p><div class="tablewrap ask-four-month-table is-many-months" tabindex="0" aria-label="${locationCase?'Perpindahan CTP atau Unit Name':'JOB atau Job Name berbeda dari SIAD'}"><table><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="${headers.length}">Tidak ada kasus yang cocok.</td></tr>`}</tbody></table></div><div class="ak-pagination"><button class="btn" type="button" data-ask-four-page="-1" ${caseData.page===1?'disabled':''}>← Sebelumnya</button><span>${fmt.format(caseData.start)}–${fmt.format(caseData.end)} dari ${fmt.format(caseData.total)}</span><button class="btn" type="button" data-ask-four-page="1" ${caseData.page>=caseData.pages?'disabled':''}>Berikutnya →</button></div>`;
    bindCaseSelect();
    for(const [id,key] of [['askCaseDetail','caseDetail'],['askCaseStatus','employeeStatus'],['askCaseKpi','inKpi']])mount.querySelector('#'+id)?.addEventListener('change',event=>{askFourMonthState[key]=event.target.value;askFourMonthState.page=1;load()});
    mount.querySelectorAll('[data-ask-four-status]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.status=button.dataset.askFourStatus;askFourMonthState.page=1;load()}));
    mount.querySelector('#askFourMonthLimit')?.addEventListener('change',event=>{askFourMonthState.limit=Number(event.target.value)||100;askFourMonthState.page=1;load()});
    mount.querySelectorAll('[data-ask-four-page]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.page+=Number(button.dataset.askFourPage);load()}));
    return;
   }
   if(auditMode){
    if(!auditData?.available)throw new Error('Audit JOB belum tersedia');
    if(confirmedAuditMode){
     const {counts,rows,total,start,end,page,pages}=auditData;
     const filters=[['','Semua',counts.job+counts.location],['job','Perpindahan JOB',counts.job],['location','Perpindahan CTP/Unit Name',counts.location]];
     const selectType=`<label class="ask-limit-select">Kategori Review <select id="askHistoryType">${filters.map(([v,label,n])=>`<option value="${v}" ${askFourMonthState.historyType===v?'selected':''}>${label} (${n})</option>`).join('')}</select></label>`;
     const columns=Object.keys(historyRecord({confirmation:{}},0));
     const body=rows.map((row,i)=>{
      const record=historyRecord(row,start+i);
      return `<tr>${Object.entries(record).map(([key,v],k)=>k===2?`<th scope="row">${el(v)}</th>`:key==='Bulan SIAD'?`<td class="ask-transfer-date"><strong>${el(row.month?ASK_FULL_MONTHS[row.month]+' 2026':'—')}</strong>${row.type==='location'?locationMovementDateLines(row).map(line=>`<br><small>${el(line)}</small>`).join(''):`<br><small>Start Date Kontrak: ${row.siadStartDate?el(askSiadStartDate(row.siadStartDate)):'<span class="ask-date-missing">tidak tersedia</span>'}</small>`}</td>`:`<td>${el(v||'—')}</td>`).join('')}${auditData.readOnly?'':`<td><button type="button" class="btn" data-undo="${i}">Batalkan Konfirmasi</button></td>`}</tr>`;
     }).join('');
     mount.innerHTML=`<div class="ask-four-month-toolbar">${statusPills}<div class="ask-four-month-meta">${selectType}<span>${start}–${end} dari ${total} keputusan · ${fmt.format(auditData.uniquePeople)} orang unik</span>${limitSelect}</div></div><p class="ask-table-hint">Start Date perpindahan CTP/Unit Name menunjukkan kapan unit baru pertama terlihat pada snapshot SIAD, bukan tanggal efektif mutasi. Start Date Kontrak pada perpindahan JOB ditampilkan terpisah.</p>
      ${askMonthlyDecisionPanel(monthlyRows,false)}<div class="tablewrap ask-four-month-table is-many-months is-history"><table><thead><tr>${[...columns,...(auditData.readOnly?[]:['Aksi'])].map(k=>`<th scope="col">${el(k)}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${columns.length+(auditData.readOnly?0:1)}">Belum ada konfirmasi pada filter ini.</td></tr>`}</tbody></table></div>
      <div class="ak-pagination"><button class="btn" data-page="-1" ${page<=1?'disabled':''}>← Sebelumnya</button><span>${page} / ${pages}</span><button class="btn" data-page="1" ${page>=pages?'disabled':''}>Berikutnya →</button></div>`;
     bindMonthly();
     mount.querySelector('#askHistoryType').onchange=e=>{askFourMonthState.historyType=e.target.value;askFourMonthState.page=1;load()};
     mount.querySelector('#askFourMonthLimit').onchange=e=>{askFourMonthState.limit=Number(e.target.value);askFourMonthState.page=1;load()};
     mount.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{askFourMonthState.page=page+Number(b.dataset.page);load()});
     mount.querySelectorAll('[data-ask-four-status]').forEach(b=>b.onclick=()=>{
      askFourMonthState.status=b.dataset.askFourStatus;askFourMonthState.page=1;askFourMonthState.caseConfirmation='pending';
      if(['active','inactive'].includes(askFourMonthState.status)&&askFourMonthState.to==='2026-12')askFourMonthState.to='2026-11';
      load();
     });
     mount.querySelectorAll('[data-undo]').forEach(b=>b.onclick=async()=>{
      const row=rows[Number(b.dataset.undo)],item=row.confirmation,info=historyRecord(row,0);
      if(!window.confirm(`Batalkan konfirmasi ${info['Kategori Review']} untuk ${row.name} (${row.nik})?\n${info.Perpindahan}\n${info.Review}\n\nDashboard dan Excel clean akan mengikuti keputusan yang tersisa. Kasus ini kembali ke Perlu Konfirmasi.`))return;
      b.disabled=true;
      try{
       const response=await fetch('/api/local-ask-transfer-confirmations',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:row.type,nik:row.nik,id:row.id,month:item.month,confirmedAt:item.confirmedAt})});
       if(!response.ok)throw new Error();
       askFourMonthState.reviewCase=row.type;askFourMonthState.caseConfirmation='pending';askFourMonthState.caseDetail='';askFourMonthState.auditTransition='';
       localAskRequested=false;loadLocalAskReport();load();notify('Konfirmasi dibatalkan. Keputusan lain tetap berlaku.');
      }catch{b.disabled=false;notify('Pembatalan gagal. Periksa Excel clean dan muat ulang riwayat.')}
     });
     return;
    }
    const directionSelect=`<label class="ask-limit-select">Perpindahan JOB <select id="askAuditTransition" aria-label="Filter perpindahan JOB"><option value=""${!askFourMonthState.auditTransition?' selected':''}>Semua perpindahan</option>${(auditData.options?.transitions||[]).map(item=>`<option value="${el(item.key)}"${askFourMonthState.auditTransition===item.key?' selected':''}>${el(item.label)} (${fmt.format(item.count)})</option>`).join('')}</select></label>`;
    const auditScoreMonths=auditData.months||[];
    const confirmations=await readAskTransferConfirmations();
    const auditHeaders=['NO','NIK','Nama','Area / Site','Region','Perpindahan JOB','Bulan SIAD / Start Date Kontrak','File SIAD','JOB Sebelumnya','Job Name Sebelumnya','JOB Baru (SIAD)','Job Name Baru (SIAD)','JOB ASK Bulan SIAD','Job Name ASK Bulan SIAD','Bulan ASK Belum Sesuai','ASK Terakhir vs SIAD','Status Employee SIAD',...auditScoreMonths.map(month=>`ASK ${ASK_SHORT_MONTHS[month]||month}`),'AVG','Mulai JOB Baru di ASK Bulan','Review','Keterangan','Dikonfirmasi oleh',confirmedAuditMode?'Waktu Konfirmasi':'Status Konfirmasi'];
    const auditSortFilter=askFourMonthState.status==='review'?`<label class="ask-limit-select">Urutkan AVG <select id="askAuditSortAvg" aria-label="Urutkan AVG kasus perpindahan JOB"><option value=""${askFourMonthState.auditSortKey!=='avg'?' selected':''}>Urutan awal</option><option value="desc"${askFourMonthState.auditSortKey==='avg'&&askFourMonthState.auditSortDir==='desc'?' selected':''}>Terbesar ke terkecil</option><option value="asc"${askFourMonthState.auditSortKey==='avg'&&askFourMonthState.auditSortDir==='asc'?' selected':''}>Terkecil ke terbesar</option></select></label>`:'';
    const auditToolbar=`<div class="ask-four-month-toolbar">${statusPills}<div class="ask-four-month-meta">${caseSelect}${directionSelect}${auditSortFilter}<span>${fmt.format(auditData.start)}–${fmt.format(auditData.end)} dari ${fmt.format(auditData.total)} kasus · ${fmt.format(auditData.uniquePeople)} orang unik</span>${limitSelect}</div></div>`;
    if(askFourMonthState.status==='quadrantReview'){
     const scoreMonths=auditData.months||[];
     const headers=['NO','NIK','Nama','Bulan mulai review ASK','Perpindahan JOB',...scoreMonths.map(m=>`ASK ${ASK_SHORT_MONTHS[m]||m}`),'Keterangan','Dikonfirmasi oleh (awal)','Review KPI','Mulai KPI','Dikonfirmasi oleh (akhir)','Aksi'];
     const reviewBody=quadrantReviewRows.map((row,i)=>{
      const item=reviewByEvent.get(`${row.nik}|${row.id||''}`);
      return `<tr><td>${i+1}</td><td>${el(row.nik)}</td><th scope="row">${el(row.name)}</th><td>${el(ASK_FULL_MONTHS[item.month]||item.month)} 2026</td><td><strong>${el(row.previousJob)} → ${el(row.currentJob)}</strong><br><small>${el(row.previousSiadJobName||'—')} → ${el(row.siadJobName||'—')}</small></td>${scoreMonths.map(m=>`<td class="is-num">${Number.isFinite(row.scores?.[m])?fmt.format(row.scores[m]):'—'}</td>`).join('')}<td>${el(item.reason)}</td><td>${el(item.confirmedBy)}</td><td>${item.finalDecision?`<strong>${item.finalDecision==='include'?'Masuk KPI':'Tidak masuk KPI'}</strong>`:`<select class="quadrant-final-decision" data-nik="${el(row.nik)}" data-month="${el(item.month)}" aria-label="Review KPI ${el(row.name)}"><option value="">Pilih hasil review</option><option value="include">Masuk KPI</option><option value="exclude">Tidak masuk KPI</option></select>`}</td><td>${item.finalDecision?`${el(ASK_FULL_MONTHS[item.finalMonth]||item.finalMonth)} 2026`:`<select class="quadrant-final-month" aria-label="Mulai KPI ${el(row.name)}"><option value="">Pilih bulan</option>${ASK_TRANSFER_DECISION_MONTHS.map(m=>`<option value="${m}"${m===item.month?' selected':''}>${ASK_FULL_MONTHS[m]} 2026</option>`).join('')}</select>`}</td><td>${item.finalDecision?el(item.finalConfirmedBy||'—'):`<input class="quadrant-final-confirmer" maxlength="100" placeholder="Nama" aria-label="Dikonfirmasi oleh (akhir) ${el(row.name)}"><button type="button" class="btn quadrant-final-save">Konfirmasi</button>`}</td><td><button type="button" class="btn quadrant-review-cancel" data-nik="${el(row.nik)}" data-month="${el(item.month)}" data-confirmed-at="${el(item.confirmedAt)}">Batalkan konfirmasi</button></td></tr>`;
     }).join('');
     const reviewMonths=(zeroData?.months||data.months||[]).filter(month=>!askFourMonthState.from||month>=askFourMonthState.from).filter(month=>!askFourMonthState.to||month<=askFourMonthState.to);
     const transferSection=reviewBody?`<h3>Review nilai dari perpindahan JOB · ${fmt.format(quadrantReviewRows.length)} kasus</h3><p class="ask-table-hint">Keputusan akhir dicatat untuk review. Nilai ASK tidak berubah.</p><div class="tablewrap ask-four-month-table is-many-months is-role-audit"><table><thead><tr>${headers.map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${reviewBody}</tbody></table></div>`:'';
     mount.innerHTML=`<div class="ask-four-month-toolbar">${statusPills}<div class="ask-four-month-meta"><span>${fmt.format(zeroPendingCount+quadrantReviewRows.length+monthlyReviewPeople)} kasus pada filter ini</span></div></div>${askMonthlyDecisionPanel(monthlyRows,true,zeroScoreReviewRows,reviewMonths)}${transferSection}`;
     bindMonthly();
     mount.querySelectorAll('.quadrant-review-cancel').forEach(button=>button.addEventListener('click',async()=>{
      if(!window.confirm('Batalkan konfirmasi review dan kembalikan kasus ke Perlu Konfirmasi?'))return;
      button.disabled=true;
      try{
       const response=await fetch('/api/local-ask-transfer-confirmations',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'job',nik:button.dataset.nik,month:button.dataset.month,confirmedAt:button.dataset.confirmedAt})});
       if(!response.ok)throw new Error();askFourMonthState.status='review';askFourMonthState.reviewCase='job';notify('Konfirmasi review dibatalkan.');load();
      }catch{button.disabled=false;notify('Pembatalan gagal. Coba lagi.')}
     }));
     mount.querySelectorAll('.quadrant-final-save').forEach(button=>button.addEventListener('click',async()=>{
      const cell=button.closest('td'),select=cell?.previousElementSibling?.previousElementSibling?.querySelector('select'),monthSelect=cell?.previousElementSibling?.querySelector('select'),confirmer=cell?.querySelector('input');
      if(!select?.value||!monthSelect?.value||!confirmer?.value.trim()){notify('Pilih hasil review dan bulan, lalu isi nama pengonfirmasi');return}
      button.disabled=true;
      try{
       const response=await fetch('/api/local-ask-quadrant-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nik:select.dataset.nik,month:select.dataset.month,finalDecision:select.value,finalMonth:monthSelect.value,finalConfirmedBy:confirmer.value.trim()})});
       if(!response.ok)throw new Error();
       notify('Keputusan KPI tersimpan dalam review.');load();
      }catch{button.disabled=false;notify('Keputusan gagal disimpan. Coba lagi.')}
     }));
     mount.querySelectorAll('[data-ask-four-status]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.status=button.dataset.askFourStatus;askFourMonthState.page=1;load()}));
     return;
    }
    const transferRow=(row,index)=>{
     const months=ASK_TRANSFER_DECISION_MONTHS;
     const saved=ASK_ALL_MONTHS_2026.map(([month])=>confirmations[`${row.nik}|${month}`]).filter(item=>item&&(item.eventId||'')===(row.id||''));
     const savedText=saved.length?saved.map(item=>`${item.decision==='keep'?'Konfirmasi tanpa perubahan':`${ASK_SHORT_MONTHS[item.month]||item.month}: ${item.decision==='include'?'Masuk KPI':'Tidak masuk KPI'}`} · ${item.confirmedBy} · ${item.reason} · ${new Date(item.confirmedAt).toLocaleString('id-ID')}`).join(' | '):'Belum dikonfirmasi';
     const decisionCells=`<td><select class="transfer-month" aria-label="Mulai JOB baru di ASK bulan ${el(row.name)}" ${row.month>'2026-11'?'disabled':''}><option value="">${row.month>'2026-11'?'Tidak berlaku':'Pilih bulan'}</option>${months.map(month=>`<option value="${month}">${ASK_FULL_MONTHS[month]||month} 2026</option>`).join('')}</select></td><td><select class="transfer-decision" aria-label="Review ${el(row.name)}"><option value="">Pilih hasil review</option>${row.month<='2026-11'?'<option value="include">Masuk KPI</option><option value="exclude">Tidak masuk KPI</option><option value="review">Belum masuk KPI, masih perlu review nilai ASK</option>':''}<option value="keep" ${row.month>'2026-11'?'selected':''}>Konfirmasi tanpa perubahan</option></select></td><td><input class="transfer-reason" type="text" maxlength="500" placeholder="Keterangan" aria-label="Keterangan ${el(row.name)}"></td><td><input class="transfer-confirmer" type="text" maxlength="100" placeholder="Nama" aria-label="Dikonfirmasi oleh ${el(row.name)}"><button type="button" class="btn transfer-save">Pratinjau</button></td><td class="ask-transition-note">${el(savedText)}</td>`;
     const movement=row.kind==='other'?(row.previousJob===row.currentJob?`Perubahan Job Name (${row.currentJob})`:`${row.previousJob} → ${row.currentJob}`):row.direction==='agent_to_non'?'Agent → Non Agent':'Non Agent → Agent';
     return `<tr data-transfer-nik="${el(row.nik)}" data-transfer-key="${el(`${row.nik}|${row.id||row.month}`)}" data-event-month="${el(row.month)}"${row.kind==='other'?` data-other-job-id="${el(row.id)}"`:''}><td>${auditData.start+index}</td><td>${el(row.nik)}</td><th scope="row">${el(row.name)}</th><td>${el(row.areaSite||'—')}</td><td>${el(row.region||'—')}</td><td><strong>${el(movement)}</strong><br><small>${el(row.previousSiadJobName||'—')} → ${el(row.siadJobName||'—')}</small></td><td class="ask-transfer-date"><strong>${el(ASK_FULL_MONTHS[row.month]||row.month)}</strong><br><small>Start Date Kontrak (SIAD): ${row.siadStartDate?el(askSiadStartDate(row.siadStartDate)):'<span class="ask-date-missing">tidak tersedia</span>'}</small></td><td>${el(row.siadFile||'—')}</td><td>${el(row.previousJob)}</td><td>${el(row.previousSiadJobName)}</td><td>${el(row.currentJob)}</td><td>${el(row.siadJobName)}</td><td>${el(row.askJobAtEvent||'—')}</td><td>${el(row.askJobNameAtEvent||'—')}</td><td>${el((row.askMismatchMonths||[]).map(m=>ASK_SHORT_MONTHS[m]||m).join(', ')||'—')}</td><td>${row.askLatestMonth?`${el(ASK_SHORT_MONTHS[row.askLatestMonth]||row.askLatestMonth)}: ${row.askLatestAligned?'Cocok':'Belum cocok'}`:'—'}</td><td>${el(row.employeeStatusForCase||row.siadStatus||'—')}</td>${auditScoreMonths.map(month=>`<td class="is-num">${Number.isFinite(row.scores?.[month])?fmt.format(row.scores[month]):'—'}</td>`).join('')}<td class="is-num ask-summary-score">${Number.isFinite(row.average)?fmt.format(row.average):'—'}</td>${decisionCells}</tr>`;
    };
    mount.innerHTML=`${auditToolbar}<p class="ask-table-hint">AVG menghitung skor ASK di atas 0 pada Periode Bulan terpilih; nilai 0 dan — tidak menjadi pembagi. Bulan pada tabel adalah saat JOB baru pertama terlihat di SIAD. Bulan ASK Belum Sesuai menampilkan bulan antara perpindahan ini dan perpindahan SIAD berikutnya ketika JOB atau Job Name ASK berbeda. ASK bulan terakhir dapat sudah cocok meski bulan sebelumnya masih perlu ditinjau. Start Date tepat di bawahnya diambil dari SIAD bulan itu; jika kosong, tanggal dicari pada snapshot berikutnya dengan Job Name yang sama. Start Date adalah tanggal kontrak yang tercatat, sehingga belum tentu tanggal efektif pindah JOB. Untuk mengubah JOB/KPI, pilih bulan mulai ASK. Untuk konfirmasi tanpa perubahan, biarkan bulan kosong.</p><div class="tablewrap ask-four-month-table is-many-months is-role-audit" tabindex="0" aria-label="Perpindahan JOB menurut SIAD"><table><thead><tr>${auditHeaders.map(label=>`<th scope="col">${el(label)}</th>`).join('')}</tr></thead><tbody>${auditData.rows.map(transferRow).join('')||`<tr><td colspan="${auditHeaders.length}">${confirmedAuditMode?'Belum ada perpindahan JOB yang dikonfirmasi pada periode dan filter ini.':'Tidak ada perpindahan JOB yang belum dikonfirmasi pada periode dan filter ini.'}</td></tr>`}</tbody></table></div><div class="ak-pagination"><button class="btn" type="button" data-ask-four-page="-1" ${auditData.page===1?'disabled':''}>← Sebelumnya</button><span>${fmt.format(auditData.start)}–${fmt.format(auditData.end)} dari ${fmt.format(auditData.total)}</span><button class="btn" type="button" data-ask-four-page="1" ${auditData.page>=auditData.pages?'disabled':''}>Berikutnya →</button></div>`;
    mount.querySelectorAll('[data-transfer-key]').forEach(row=>{
     const draft=askTransferSortDrafts.get(row.dataset.transferKey);
     if(!draft)return;
     row.querySelector('.transfer-decision').value=draft.decision;
     row.querySelector('.transfer-month').value=draft.month;
     row.querySelector('.transfer-month').disabled=draft.decision==='keep';
     row.querySelector('.transfer-reason').value=draft.reason;
     row.querySelector('.transfer-confirmer').value=draft.confirmer;
    });
    const updateAuditSort=dir=>{
     mount.querySelectorAll('[data-transfer-key]').forEach(row=>{
      askTransferSortDrafts.set(row.dataset.transferKey,{month:row.querySelector('.transfer-month').value,decision:row.querySelector('.transfer-decision').value,reason:row.querySelector('.transfer-reason').value,confirmer:row.querySelector('.transfer-confirmer').value});
     });
     askFourMonthState.auditSortKey=dir?'avg':'';
     askFourMonthState.auditSortDir=dir||'asc';
     askFourMonthState.page=1;
     load();
    };
    mount.querySelector('#askAuditSortAvg')?.addEventListener('change',event=>updateAuditSort(event.target.value));
    mount.querySelectorAll('.transfer-decision').forEach(select=>select.addEventListener('change',()=>{
     const month=select.closest('[data-transfer-nik]').querySelector('.transfer-month');
     month.disabled=select.value==='keep';
     if(month.disabled)month.value='';
    }));
    mount.querySelectorAll('.transfer-save').forEach(button=>button.addEventListener('click',async()=>{
     const tableRow=button.closest('[data-transfer-nik]');
     const nik=tableRow?.dataset.transferNik;
     const selectedMonth=tableRow?.querySelector('.transfer-month')?.value;
     const decision=tableRow?.querySelector('.transfer-decision')?.value;
     const month=decision==='keep'?tableRow?.dataset.eventMonth:selectedMonth;
     const reason=tableRow?.querySelector('.transfer-reason')?.value.trim();
     const confirmedBy=tableRow?.querySelector('.transfer-confirmer')?.value.trim();
     if(!nik||!month||!['include','exclude','keep','review'].includes(decision)||!reason||!confirmedBy){if(typeof notify==='function')notify('Pilih bulan dan review, lalu isi keterangan dan nama pengonfirmasi');return}
     button.disabled=true;
     try{
      const saved=await reviewAskTransfer('job',{nik,month,decision,reason,confirmedBy,eventId:tableRow.dataset.otherJobId||''});
      if(!saved)return;
      askTransferSortDrafts.delete(tableRow.dataset.transferKey);
      askFourMonthState.status=decision==='review'?'quadrantReview':'jobConfirmed';askFourMonthState.historyType='';askFourMonthState.page=1;if(!['keep','review'].includes(decision)){localAskRequested=false;loadLocalAskReport()}if(typeof notify==='function')notify(['keep','review'].includes(decision)?'Keputusan tersimpan tanpa mengubah nilai atau KPI.':saved.excelSync?.error?'KPI dashboard berubah, tetapi Excel gagal diperbarui: '+saved.excelSync.error:'Konfirmasi diterapkan ke KPI, kuadran, dan Excel clean');load()}catch(error){notify(error.message)}finally{button.disabled=false}
    }));
    bindCaseSelect();
    mount.querySelectorAll('[data-ask-four-status]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.status=button.dataset.askFourStatus;askFourMonthState.auditTransition='';askFourMonthState.auditJanMatch='';askFourMonthState.page=1;load()}));
    mount.querySelectorAll('[data-ask-jan-match]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.auditJanMatch=button.dataset.askJanMatch;askFourMonthState.page=1;load()}));
    mount.querySelector('#askAuditTransition')?.addEventListener('change',event=>{askFourMonthState.auditTransition=event.target.value;askFourMonthState.page=1;load()});
    mount.querySelector('#askFourMonthLimit')?.addEventListener('change',event=>{askFourMonthState.limit=Number(event.target.value)||100;askFourMonthState.page=1;load()});
    mount.querySelectorAll('[data-ask-four-page]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.page+=Number(button.dataset.askFourPage);load()}));
    return;
   }
   const activeReviewSelect=askFourMonthState.status==='active'?`<label class="ask-limit-select">Konfirmasi <select id="askFourReviewFilter" aria-label="Filter kebutuhan konfirmasi"><option value="">Semua</option><option value="pending"${askFourMonthState.reviewFilter==='pending'?' selected':''}>Masih perlu konfirmasi</option><option value="withoutPending"${askFourMonthState.reviewFilter==='withoutPending'?' selected':''}>Kecuali yang masih perlu konfirmasi</option></select></label>`:'';
   const toolbar=`<div class="ask-four-month-toolbar">${statusPills}<div class="ask-four-month-meta">${activeReviewSelect}${caseSelect}${siadStatusSelect}${kpiSelect}<span>${fmt.format(data.rows.length?start:0)}–${fmt.format(Math.max(end,0))} dari ${fmt.format(data.total)} orang unik</span>${limitSelect}</div></div>`;
   const monthHeaders=data.months.map(m=>`ASK ${ASK_SHORT_MONTHS[m]||m}`);
   const headers=['NO','NIK','Nama','JOB',...(askFourMonthState.status==='active'?['Job Name']:[]),'CTP','Area / Site','Region','Unit','Mitra Pengelola',...monthHeaders,...(noKpiStatus?['Status Employee SIAD','Masuk KPI',...(siadReviewStatus?['Job Name ASK','Job Name SIAD','Cocok SIAD','Start Date SIAD']:[]),'Ket']:confirmationStatus?['Status Employee SIAD','JOB SIAD 30 Nov','Unit Type SIAD','Job Name ASK','Job Name SIAD 30 Nov','Cocok JOB','Cocok Job Name','Hasil Cek','AVG']:['Status Employee SIAD',data.singleMonth?'MoM':'AVG','Rank']),...(monthlyData.available?['Review KPI per Bulan']:[])];
   const formatSiadStatus=val=>{
    const s=String(val??'').trim();
    if(s==='1')return '<span class="ask-chip good">Aktif</span>';
    if(s==='0')return '<span class="ask-chip warn">Tidak Aktif</span>';
    return '—';
   };
   const formatMom=row=>{
    if(!Number.isFinite(row.momDelta))return `<span title="${data.previousMonth?'Agent belum ada di bulan sebelumnya':'Data bulan sebelumnya belum tersedia'}">—</span>`;
    const d=row.momDelta;
    const sym=d>0.049?'▲':d<-0.049?'▼':'→';
    const cls=sym==='▲'?'is-up':sym==='▼'?'is-down':'';
    const prevLbl=ASK_SHORT_MONTHS[data.previousMonth]||data.previousMonth||'';
    return `<span class="canvas-ask-rank-move ${cls}" title="Skor ${el(prevLbl)}: ${fmt.format(row.previousScore)}">${sym} ${d>0?'+':''}${fmt.format(d)}</span>`;
   };
   const formatRank=rank=>rank>=1&&rank<=3?`<span class="ask-rank-badge rank-${rank}">${rank}</span>`:(rank??'—');
   const tableModeClass=data.months.length>=6?'is-many-months':'is-few-months';
   const cohortNote=askFourMonthState.status==='active'?'Masuk KPI mensyaratkan kpi_included = 1 pada bulan terakhir periode. AVG memakai bulan KPI = 1 dengan skor ASK di atas 0 dalam rentang; status SIAD 0 tetap dihitung bila KPI = 1. Orang dengan nilai perlu review pada rentang terpilih tampil di Review Nilai ASK. Nilai yang masuk KPI tetap dihitung; nomor ranking dapat melompat. Filter konfirmasi hanya menyaring tampilan.':askFourMonthState.status==='inactive'?'Tidak Aktif / Resign mengikuti status SIAD 0 pada akhir periode. Sebagian orang tetap masuk KPI sesuai flag bulanannya.':'';
  mount.innerHTML=`${toolbar}${cohortNote?`<p class="ask-table-hint">${cohortNote}</p>`:''}<p class="ask-table-hint">${noKpiStatus?'Geser tabel ke kanan untuk melihat skor, status KPI, dan keterangannya →':confirmationStatus?'Bandingkan JOB dan Job Name ASK bulan terakhir dengan SIAD 30 November. Perbedaan tanggal snapshot perlu ditinjau, bukan langsung dianggap kesalahan. Geser tabel ke kanan untuk hasil cek →':'Geser tabel ke kanan untuk melihat skor bulanan, AVG, dan Rank →'}</p><div class="tablewrap ask-four-month-table ${tableModeClass}" tabindex="0" aria-label="${el(formatAskRangeTitle(data.months))}"><table><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${data.rows.map((row,index)=>`<tr><td>${row.no??start+index}</td><td>${el(row.id)}</td><th scope="row">${el(row.name)}${row.pendingReview?.length?`<small class="ask-pending-mapping">Perlu konfirmasi · ${[...new Set(row.pendingReview.map(c=>c.type))].map(type=>`${type}: ${[...new Set(row.pendingReview.filter(c=>c.type===type).map(c=>ASK_SHORT_MONTHS[c.month]||c.month))].join(", ")}`).join("; ")}</small>`:""}</th><td>${el(row.job||'—')}</td>${askFourMonthState.status==='active'?`<td>${el(row.askJobName||'—')}</td>`:''}<td>${el(row.channel)}</td><td>${el(row.areaSite)}</td><td>${el(row.region||'—')}</td><td>${el(row.unit)}</td><td>${el(csrMitra(row))}</td>${data.months.map(month=>{const val=row.scores[month];const low=Number.isFinite(val)&&val<80;return `<td class="is-num${low?' is-low-score':''}">${Number.isFinite(val)?fmt.format(val):'—'}</td>`}).join('')}${noKpiStatus?`<td>${formatSiadStatus(row.employeeStatusForPeriod)}</td><td class="is-num">${row.inKpi===0?0:1}</td>${siadReviewStatus?`<td>${el(row.askJobName||'—')}</td><td>${el(row.siadJobName||'—')}</td><td>${row.jobNameMatch===true?'Cocok':row.jobNameMatch===false?'Tidak cocok':'Tidak tersedia'}</td><td>${el(askSiadStartDate(row.siadStartDate))}</td>`:''}<td>${el(askMissingKpiNote(row,data.months))}</td>`:confirmationStatus?`<td>${formatSiadStatus(row.employeeStatusForPeriod)}</td><td>${el(row.siadExpectedJob||'—')}</td><td>${el(row.siadUnitType||'—')}</td><td>${el(row.askJobName||'—')}</td><td>${el(row.siadJobName||'—')}</td><td>${askComparisonLabel(row.siadJobMatch)}</td><td>${askComparisonLabel(row.jobNameMatch)}</td><td>${row.reviewMatch==='match'?'Cocok':row.reviewMatch==='mismatch'?'Tidak cocok':'Data belum lengkap'}</td><td class="is-num ask-summary-score">${Number.isFinite(row.average)?fmt.format(row.average):'—'}</td>`:`<td>${formatSiadStatus(row.employeeStatusForPeriod)}</td><td class="is-num ask-summary-score${!data.singleMonth&&Number.isFinite(row.average)&&row.average<80?' is-low-score':''}">${data.singleMonth?formatMom(row):`<strong>${Number.isFinite(row.average)?fmt.format(row.average):'—'}</strong>`}</td><td class="ask-summary-rank">${formatRank(row.rank)}</td>`}${monthlyData.available?`<td><button type="button" class="btn" data-monthly-nik="${el(row.id)}" data-monthly-name="${el(row.name)}" data-monthly-month="${el(data.months.at(-1))}">Review KPI</button>${monthlyRows.filter(r=>r.nik===row.id).map(r=>`<small style="display:block">${el(r.month)}: ${el(r.label)} · ${el(r.reason)}</small>`).join('')}</td>`:''}</tr>`).join('')||`<tr><td colspan="${headers.length}">Tidak ada agent yang cocok.</td></tr>`}</tbody></table></div><div class="ak-pagination"><button class="btn" type="button" data-ask-four-page="-1" ${data.page===1?'disabled':''}>← Sebelumnya</button><span>${fmt.format(data.rows.length?start:0)}–${fmt.format(Math.max(end,0))} dari ${fmt.format(data.total)}</span><button class="btn" type="button" data-ask-four-page="1" ${data.page>=data.pages?'disabled':''}>Berikutnya →</button></div>`;
   bindMonthly();
   bindCaseSelect();
   mount.querySelector('#askFourReviewFilter')?.addEventListener('change',event=>{askFourMonthState.reviewFilter=event.target.value;askFourMonthState.page=1;load()});
   mount.querySelectorAll('[data-ask-four-status]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.status=button.dataset.askFourStatus;if(['review','jobConfirmed'].includes(askFourMonthState.status)){if(askFourMonthState.from==='2026-01'&&['2026-10','2026-11'].includes(askFourMonthState.to))askFourMonthState.to='2026-12';askFourMonthState.job='';askFourMonthState.areaSite='';askFourMonthState.region='';askFourMonthState.unit='';askFourMonthState.sort='desc'}askFourMonthState.employeeStatus='';askFourMonthState.inKpi='';askFourMonthState.mappingMatch='';askFourMonthState.auditTransition='';askFourMonthState.auditDirection='';askFourMonthState.auditJanMatch='';askFourMonthState.page=1;load()}));
   mount.querySelector('#askFourEmployeeStatus')?.addEventListener('change',event=>{askFourMonthState.employeeStatus=event.target.value;askFourMonthState.page=1;load()});
   mount.querySelector('#askFourInKpi')?.addEventListener('change',event=>{askFourMonthState.inKpi=event.target.value;askFourMonthState.page=1;load()});
   mount.querySelector('#askFourMonthLimit')?.addEventListener('change',e=>{askFourMonthState.limit=Number(e.target.value)||100;askFourMonthState.page=1;load()});
   mount.querySelectorAll('[data-ask-four-page]').forEach(button=>button.addEventListener('click',()=>{askFourMonthState.page+=Number(button.dataset.askFourPage);load()}));
  }catch(error){console.error('ASK ranking gagal dimuat:',error);if(ticket===request&&mount.isConnected)mount.innerHTML='<p class="ak-empty">Ranking belum dapat dimuat. Periksa sumber ASK dan coba lagi.</p>'}
 };
 let availableAskMonths=ASK_ALL_MONTHS_2026.map(([m])=>m);
 const dlg=document.getElementById('askPeriodDialog');
 const trigger=document.getElementById('askPeriodTrigger');
 const grid=document.getElementById('askPeriodGrid');
 const summaryBox=document.getElementById('askPeriodSummary');
 const yearLbl=document.getElementById('askPeriodYearLabel');
 let draftYear=Number(askFourMonthState.to.slice(0,4))||2026;
 let draftFrom=askFourMonthState.from,draftTo=askFourMonthState.to,pickStep=0;
 const monthNamesShort=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
 const renderPeriodGrid=()=>{
  if(!grid||!yearLbl)return;
  yearLbl.textContent=String(draftYear);
  const availSet=new Set(availableAskMonths);
  const years=[...new Set(availableAskMonths.map(m=>Number(m.slice(0,4))))];
  const minY=years.length?Math.min(...years):2026,maxY=years.length?Math.max(...years):2026;
  const prevBtn=document.getElementById('askPeriodPrevYear'),nextBtn=document.getElementById('askPeriodNextYear');
  if(prevBtn)prevBtn.disabled=draftYear<=minY;
  if(nextBtn)nextBtn.disabled=draftYear>=maxY;
  const [lo,hi]=draftFrom<=draftTo?[draftFrom,draftTo]:[draftTo,draftFrom];
  grid.innerHTML=monthNamesShort.map((lbl,i)=>{
   const ym=`${draftYear}-${String(i+1).padStart(2,'0')}`;
   const enabled=availSet.has(ym);
   const isEdge=ym===lo||ym===hi;
   const inRange=ym>lo&&ym<hi;
   return `<button type="button" class="ask-period-month${isEdge?' is-edge':inRange?' is-in-range':''}" data-ym="${ym}" ${enabled?'':'disabled'}>${lbl}</button>`;
  }).join('');
  grid.querySelectorAll('.ask-period-month').forEach(btn=>btn.addEventListener('click',()=>{
   const ym=btn.dataset.ym;
   if(pickStep===0){draftFrom=ym;draftTo=ym;pickStep=1;}
   else{draftTo=ym;if(draftFrom>draftTo)[draftFrom,draftTo]=[draftTo,draftFrom];pickStep=0;}
   renderPeriodGrid();
  }));
  if(summaryBox){
   const count=availableAskMonths.filter(m=>m>=lo&&m<=hi).length;
   const fName=ASK_FULL_MONTHS[lo]||lo,tName=ASK_FULL_MONTHS[hi]||hi;
   summaryBox.innerHTML=lo===hi
    ? `Terpilih: <strong>${fName} ${lo.slice(0,4)}</strong> · Mode <strong>1 Bulan + MoM</strong> (tanpa AVG)`
    : `Terpilih: <strong>${fName} – ${tName} ${hi.slice(0,4)}</strong> · Mode <strong>${count} Bulan + AVG</strong>`;
  }
 };
 trigger?.addEventListener('click',()=>{
  draftFrom=askFourMonthState.from;draftTo=askFourMonthState.to;
  draftYear=Number(draftTo.slice(0,4))||2026;pickStep=0;
  renderPeriodGrid();
  dlg?.showModal();
 });
 document.getElementById('askPeriodPrevYear')?.addEventListener('click',()=>{draftYear-=1;renderPeriodGrid()});
 document.getElementById('askPeriodNextYear')?.addEventListener('click',()=>{draftYear+=1;renderPeriodGrid()});
 document.getElementById('askPeriodClose')?.addEventListener('click',()=>dlg?.close());
 document.getElementById('askPeriodCancel')?.addEventListener('click',()=>dlg?.close());
 dlg?.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
 dlg?.querySelectorAll('[data-preset]').forEach(btn=>btn.addEventListener('click',()=>{
  const pName=btn.dataset.preset;
  const availInYear=availableAskMonths.filter(m=>m.startsWith(String(draftYear)+'-'));
  const clampRange=(a,b)=>{
   const sub=availInYear.filter(m=>m>=a&&m<=b);
   if(sub.length){draftFrom=sub[0];draftTo=sub[sub.length-1];}
  };
  if(pName==='q1')clampRange(`${draftYear}-01`,`${draftYear}-03`);
  else if(pName==='q2')clampRange(`${draftYear}-04`,`${draftYear}-06`);
  else if(pName==='q3')clampRange(`${draftYear}-07`,`${draftYear}-09`);
  else if(pName==='q4')clampRange(`${draftYear}-10`,`${draftYear}-12`);
  else if(pName==='all'&&availInYear.length){draftFrom=availInYear[0];draftTo=availInYear[availInYear.length-1];}
  pickStep=0;renderPeriodGrid();
 }));
 document.getElementById('askPeriodApply')?.addEventListener('click',()=>{
  const [lo,hi]=draftFrom<=draftTo?[draftFrom,draftTo]:[draftTo,draftFrom];
  askFourMonthState.from=lo;askFourMonthState.to=hi;askFourMonthState.page=1;
  dlg?.close();load();
 });
 const syncFilters=()=>{
  Object.assign(askFourMonthState,{q:form.elements.q.value.trim(),job:form.elements.job.value,areaSite:form.elements.areaSite.value,region:form.elements.region.value,unit:form.elements.unit.value,sort:form.elements.sort.value,page:1});
  load();
 };
 form.addEventListener('submit',event=>{event.preventDefault();syncFilters()});
 clearButton?.addEventListener('click',()=>{const audit=askFourMonthState.status==='review'||askFourMonthState.status==='jobConfirmed',to=audit?'2026-12':'2026-10',status=askFourMonthState.status;Object.assign(askFourMonthState,{from:'2026-01',to,q:'',channel:'',job:'',areaSite:'',region:'',unit:'',sort:'desc',status:audit?status:'active',reviewFilter:'',reviewCase:'job',historyType:'',mappingDirection:'',caseDetail:'',caseConfirmation:'pending',employeeStatus:'',inKpi:'',mappingMatch:'',auditTransition:'',auditDirection:'',auditJanMatch:'',auditSortKey:'',auditSortDir:'asc',page:1});const lbl=document.getElementById('askPeriodLabel');if(lbl)lbl.textContent=formatAskTriggerLabel('2026-01',to);form.elements.q.value='';form.elements.job.value='';form.elements.areaSite.value='';form.elements.region.value='';form.elements.unit.value='';form.elements.sort.value='desc';load()});
 excelButton?.addEventListener('click',async()=>{
  const previousText=excelButton.textContent;
  excelButton.disabled=true;
  excelButton.textContent='Menyiapkan Excel…';
  try{
   if(askFourMonthState.status==='jobConfirmed'||(askFourMonthState.status==='review'&&askFourMonthState.reviewCase==='job')){
    const confirmedExport=askFourMonthState.status==='jobConfirmed';
    const auditParams=new URLSearchParams({from:askFourMonthState.from,to:askFourMonthState.to,q:askFourMonthState.q,channel:askFourMonthState.channel,areaSite:askFourMonthState.areaSite,region:askFourMonthState.region,unit:askFourMonthState.unit,transition:askFourMonthState.auditTransition,janMatch:askFourMonthState.auditJanMatch,confirmation:confirmedExport?'confirmed':'pending',sortKey:confirmedExport?'':askFourMonthState.auditSortKey,sortDir:confirmedExport?'asc':askFourMonthState.auditSortDir,page:'1',limit:'100',export:'all'});
    if(confirmedExport){auditParams.set('history','1');auditParams.set('historyType',askFourMonthState.historyType)}
    const response=await fetch('/api/local-ask-job-audit?'+auditParams);
    if(!response.ok)throw new Error('Audit JOB tidak tersedia');
    const audit=await response.json();
    if(!audit.rows?.length){if(typeof notify==='function')notify('Tidak ada perbedaan JOB pada filter ini');return}
    if(confirmedExport){
     const rows=audit.rows.map((row,index)=>historyRecord(row,index+1));
     savePdfBlob(makeDashboardWorkbook([{name:'Sudah Terkonfirmasi',rows}]),'LUNA-Riwayat-Konfirmasi-ASK.xlsx');
     return;
    }
    const confirmations=await readAskTransferConfirmations();
    const rows=audit.rows.flatMap((row,index)=>{
     const months=ASK_TRANSFER_DECISION_MONTHS;
     const decisions=ASK_ALL_MONTHS_2026.map(([month])=>confirmations[`${row.nik}|${month}`]).filter(item=>item&&(item.eventId||'')===(row.id||''));
     const entries=decisions.length?decisions:[null];
     return entries.map(item=>{
      const record={NO:index+1,NIK:row.nik,Nama:row.name,'Perpindahan JOB':row.previousJob+' → '+row.currentJob,'Bulan SIAD':row.month,'File SIAD':row.siadFile||'—','Start Date Kontrak (SIAD)':row.siadStartDate||'—','Sumber Start Date':row.siadStartDateSource||row.siadFile||'—','JOB SIAD Sebelumnya':row.previousJob,'Job Name SIAD Sebelumnya':row.previousSiadJobName,'JOB Baru (SIAD)':row.currentJob,'Job Name Baru (SIAD)':row.siadJobName,'JOB ASK Bulan SIAD':row.askJobAtEvent||'—','Job Name ASK Bulan SIAD':row.askJobNameAtEvent||'—','Bulan ASK Belum Sesuai':(row.askMismatchMonths||[]).map(m=>ASK_SHORT_MONTHS[m]||m).join(', ')||'—','ASK Terakhir vs SIAD':row.askLatestMonth?`${ASK_SHORT_MONTHS[row.askLatestMonth]||row.askLatestMonth}: ${row.askLatestAligned?'Cocok':'Belum cocok'}`:'—','Status Employee SIAD':row.siadStatus||'—'};
      (audit.months||[]).forEach(month=>{record[`ASK ${ASK_SHORT_MONTHS[month]||month}`]=Number.isFinite(row.scores?.[month])?row.scores[month]:'—'});
      record.AVG=Number.isFinite(row.average)?row.average:'—';
      record['Mulai JOB Baru di ASK Bulan']=item?.decision==='keep'?'—':item?.month||'Belum dikonfirmasi';
      record.Review=item?.decision==='include'?'Masuk KPI':item?.decision==='exclude'?'Tidak masuk KPI':item?.decision==='keep'?'Konfirmasi tanpa perubahan':'Belum dikonfirmasi';
      record.Keterangan=item?.reason||'—';
      record['Dikonfirmasi oleh']=item?.confirmedBy||'—';
      record['Waktu Konfirmasi']=item?.confirmedAt||'—';
      return record;
     });
    });
    const exportTitle=confirmedExport?'Sudah Terkonfirmasi':'Perpindahan Jabatan';
    const blob=makeDashboardWorkbook([{name:exportTitle,rows},{name:'Scope',rows:[{Dari:askFourMonthState.from,Sampai:askFourMonthState.to,CTP:askFourMonthState.channel||'Semua','Perpindahan JOB':audit.options?.transitions?.find(item=>item.key===askFourMonthState.auditTransition)?.label||'Semua','Jumlah kejadian':audit.total,Catatan:'Start Date mengacu pada tanggal mulai kontrak SIAD. Bulan mulai ASK mengikuti keputusan pengonfirmasi.'}]}]);
    savePdfBlob(blob,`LUNA-${confirmedExport?'Sudah-Terkonfirmasi':'Perpindahan-Jabatan'}-${new Date().toISOString().slice(0,10)}.xlsx`);
    if(typeof notify==='function')notify('Excel audit JOB berhasil diunduh');
    return;
   }
   if(askFourMonthState.status==='review'&&askFourMonthState.reviewCase==='location'){
    const locationCase=askFourMonthState.reviewCase==='location';
    const caseParams=new URLSearchParams({from:askFourMonthState.from,to:askFourMonthState.to,q:askFourMonthState.q,channel:askFourMonthState.channel,areaSite:askFourMonthState.areaSite,region:askFourMonthState.region,unit:askFourMonthState.unit,type:askFourMonthState.reviewCase,mappingDirection:askFourMonthState.mappingDirection||'',detail:askFourMonthState.caseDetail,confirmation:askFourMonthState.caseConfirmation,employeeStatus:askFourMonthState.employeeStatus,inKpi:askFourMonthState.inKpi,page:'1',limit:'100',export:'all'});
    const response=await fetch('/api/local-ask-review-cases?'+caseParams);
    if(!response.ok)throw new Error('Kasus ASK tidak tersedia');
    const data=await response.json();
    if(!data.rows.length){if(typeof notify==='function')notify('Tidak ada kasus pada filter ini');return}
    const rows=data.rows.map((row,index)=>locationCase?locationAuditRecord(row,index+1):{NO:index+1,NIK:row.nik,Nama:row.name,'Bulan ASK':row.month,CTP:row.channel,'Unit Name':row.unit,'JOB ASK':row.job,'JOB SIAD':row.siadJob,'Cek JOB':row.jobMatch===false?'Tidak cocok':'Cocok','Job Name ASK':row.jobName,'Job Name SIAD':row.siadJobName,'Cek Job Name':row.jobNameMatch===false?'Tidak cocok':'Cocok','Skor Akhir':row.score,'Masuk KPI':row.kpiIncluded?1:0});
    const label=locationCase?'Perpindahan CTP Unit':'JOB Beda SIAD';
    savePdfBlob(makeDashboardWorkbook([{name:label,rows},{name:'Scope',rows:[{Dari:askFourMonthState.from,Sampai:askFourMonthState.to,CTP:askFourMonthState.channel||'Semua',Catatan:locationCase?'Start Date mengacu pada tanggal mulai kontrak SIAD. Bulan mulai ASK mengikuti keputusan pengonfirmasi. Riwayat ASK menunjukkan lokasi sebelum koreksi. Pindah memperbarui dashboard dan Excel clean.':'Perbedaan ASK clean dan SIAD pada bulan yang sama.'}]}]),`LUNA-${locationCase?'Perpindahan-CTP-Unit':'JOB-Beda-SIAD'}-${new Date().toISOString().slice(0,10)}.xlsx`);
    if(typeof notify==='function')notify('Excel kasus berhasil diunduh');
    return;
   }
   const formatRows=(rows,months,singleMonth,inactive=false,siadReview=false,confirmation=false)=>rows.map((row,index)=>{
    const item={NO:row.no??index+1,NIK:row.id,Nama:row.name,JOB:row.job||'—',...(!inactive&&!confirmation?{'Job Name':row.askJobName||'—'}:{}),CTP:row.channel,'Area / Site':row.areaSite,Region:row.region||'—',Unit:row.unit,'Mitra Pengelola':csrMitra(row)};
    months.forEach(month=>{item[`ASK ${ASK_SHORT_MONTHS[month]||month}`]=Number.isFinite(row.scores[month])?row.scores[month]:'—'});
    if(inactive){
     item['Status Employee']=row.employeeStatus||'—';item['Masuk KPI']=row.inKpi===0?0:1;
     if(siadReview){item['Job Name ASK']=row.askJobName||'—';item['Job Name SIAD']=row.siadJobName||'—';item['Cocok SIAD']=row.jobNameMatch===true?'Cocok':row.jobNameMatch===false?'Tidak cocok':'Tidak tersedia';item['Start Date SIAD']=askSiadStartDate(row.siadStartDate)}
     item.Ket=askMissingKpiNote(row,months);
    }
    else if(confirmation){
     item['Status SIAD 30 Nov']=row.employeeStatus||'—';
     item['JOB SIAD 30 Nov']=row.siadExpectedJob||'—';
     item['Unit Type SIAD']=row.siadUnitType||'—';
     item['Job Name ASK']=row.askJobName||'—';
     item['Job Name SIAD 30 Nov']=row.siadJobName||'—';
     item['Cocok JOB']=askComparisonLabel(row.siadJobMatch);
     item['Cocok Job Name']=askComparisonLabel(row.jobNameMatch);
     item['Hasil Cek']=row.reviewMatch==='match'?'Cocok':row.reviewMatch==='mismatch'?'Tidak cocok':'Data belum lengkap';
     item.AVG=Number.isFinite(row.average)?row.average:'—';
    }
    else {if(singleMonth)item.MoM=Number.isFinite(row.momDelta)?row.momDelta:'—';
    else item.AVG=Number.isFinite(row.average)?row.average:'—';
    item.Rank=row.rank??'—'}
    return item;
   });
   const params=new URLSearchParams(Object.entries(askFourMonthState).map(([key,value])=>[key,Array.isArray(value)?value.join(','):String(value)]));
   params.set('export','all');
   const response=await fetch('/api/local-ask-four-month-ranking?'+params);
   if(!response.ok)throw new Error('Ranking tidak tersedia');
   const data=await response.json();
   if(!data.available){
    if(typeof notify==='function')notify('Data ranking ASK belum tersedia');
    return;
   }
   const sheets=[];
   const lastMonthName=ASK_FULL_MONTHS[data.months[data.months.length-1]]||data.months[data.months.length-1];
   if(askFourMonthState.status==='inactive'){
    if(!data.rows.length){if(typeof notify==='function')notify('Tidak ada agent tanpa skor bulan terakhir pada filter ini');return}
    sheets.push({name:'Tanpa Skor Terakhir',rows:formatRows(data.rows,data.months,data.singleMonth,true)});
   }else if(askFourMonthState.status==='excluded'){
    if(!data.rows.length){if(typeof notify==='function')notify('Tidak ada agent dengan skor di luar KPI pada filter ini');return}
    sheets.push({name:'Skor di Luar KPI',rows:formatRows(data.rows,data.months,data.singleMonth,true,true)});
   }else if(askFourMonthState.status==='review'){
    if(!data.rows.length){if(typeof notify==='function')notify('Tidak ada agent yang perlu konfirmasi pada filter ini');return}
    sheets.push({name:'Perlu Konfirmasi',rows:formatRows(data.rows,data.months,data.singleMonth,false,false,true)});
   }else{
    if(!data.rows.length&&!data.incomplete&&!data.excluded&&!data.needsConfirmation){if(typeof notify==='function')notify('Tidak ada data ranking ASK untuk diunduh');return}
    if(data.rows.length)sheets.push({name:formatAskRangeTitle(data.months).slice(0,31),rows:formatRows(data.rows,data.months,data.singleMonth)});
    if(data.incomplete){
     const inactiveParams=new URLSearchParams(params);
     inactiveParams.set('status','inactive');
     const inactiveRes=await fetch('/api/local-ask-four-month-ranking?'+inactiveParams);
     if(inactiveRes.ok){
      const inactiveData=await inactiveRes.json();
      if(inactiveData.rows?.length)sheets.push({name:'Tanpa Skor Terakhir',rows:formatRows(inactiveData.rows,inactiveData.months,inactiveData.singleMonth,true)});
     }
    }
    if(data.excluded){
     const excludedParams=new URLSearchParams(params);
     excludedParams.set('status','excluded');
     const excludedRes=await fetch('/api/local-ask-four-month-ranking?'+excludedParams);
     if(excludedRes.ok){
      const excludedData=await excludedRes.json();
      if(excludedData.rows?.length)sheets.push({name:'Skor di Luar KPI',rows:formatRows(excludedData.rows,excludedData.months,excludedData.singleMonth,true,true)});
     }
    }
    if(data.needsConfirmation){
     const reviewParams=new URLSearchParams(params);
     reviewParams.set('status','review');
     const reviewRes=await fetch('/api/local-ask-four-month-ranking?'+reviewParams);
     if(reviewRes.ok){
      const reviewData=await reviewRes.json();
      if(reviewData.rows?.length)sheets.push({name:'Perlu Konfirmasi',rows:formatRows(reviewData.rows,reviewData.months,reviewData.singleMonth)});
     }
    }
   }
   sheets.push({name:'Scope',rows:[{
    Tampilan:askFourMonthState.status==='inactive'?`Status SIAD = 0 pada akhir periode (${lastMonthName})`:askFourMonthState.status==='excluded'?`Skor ${lastMonthName} di luar KPI`:askFourMonthState.status==='review'?'Perlu Konfirmasi':`Masuk KPI pada ${lastMonthName}; AVG dari bulan KPI = 1 dalam rentang`,
    CTP:askFourMonthState.channel||'All CTP',
    Pencarian:askFourMonthState.q||'Semua',
    JOB:askFourMonthState.job||'Semua JOB',
    Status_SIAD_30_Nov:['inactive','excluded'].includes(askFourMonthState.status)?(askFourMonthState.employeeStatus||'Semua'):'Tidak berlaku',
    Masuk_KPI:askFourMonthState.status==='inactive'?(askFourMonthState.inKpi||'Semua'):'Tidak berlaku',
    'Area / Site':askFourMonthState.areaSite||'Semua area / site',
    Region:askFourMonthState.region||'Semua region',
    Unit:askFourMonthState.unit||'Semua unit',
    'Urutkan AVG':askFourMonthState.sort==='asc'?'Terkecil ke terbesar':'Terbesar ke terkecil',
    Masuk_Rank_Aktif:data.complete,
    Tanpa_Skor_Bulan_Terakhir:data.incomplete,
    Skor_Ada_Di_Luar_KPI:data.excluded,
    Perlu_Konfirmasi:data.needsConfirmation,
    Generated:new Date().toISOString()
   }]});
   const blob=makeDashboardWorkbook(sheets);
   const stamp=new Date().toISOString().slice(0,10);
   savePdfBlob(blob,`LUNA-ASK-Ranking-${stamp}.xlsx`);
   if(typeof notify==='function')notify('Excel ranking ASK berhasil diunduh');
  }catch{
   if(typeof notify==='function')notify('Gagal mengunduh Excel ranking ASK');
  }finally{
   excelButton.disabled=false;
   excelButton.textContent=previousText;
  }
 });
 const selectChannel=button=>{Object.assign(askFourMonthState,{q:form.elements.q.value.trim(),channel:button.dataset.askFourChannel,job:'',areaSite:'',region:'',unit:'',auditTransition:'',sort:form.elements.sort.value,page:1});load()};
 tabs.forEach((button,index)=>{button.addEventListener('click',()=>selectChannel(button));button.addEventListener('keydown',event=>{const next={ArrowRight:(index+1)%tabs.length,ArrowLeft:(index+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[event.key];if(next===undefined)return;event.preventDefault();tabs[next].focus();selectChannel(tabs[next])})});
 let searchTimer;
 form.elements.q.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(syncFilters,350)});
 form.elements.q.addEventListener('search',()=>{clearTimeout(searchTimer);syncFilters()});
 form.elements.job.addEventListener('change',()=>form.requestSubmit());
 form.elements.areaSite.addEventListener('change',()=>{form.elements.region.value='';form.elements.unit.value='';form.elements.job.value='';form.requestSubmit()});
 form.elements.region.addEventListener('change',()=>{form.elements.unit.value='';form.elements.job.value='';form.requestSubmit()});
 form.elements.unit.addEventListener('change',()=>{form.elements.job.value='';form.requestSubmit()});
 form.elements.sort.addEventListener('change',()=>form.requestSubmit());
 load();
}
function askDashboard(xs){
 if (localAskReport) return localAskSlideTwo();
 const scoped=askScope(xs),s=askStats(scoped),prev=askPrior(),segments=[...new Set([...xs.map(askSegment),...(askSegmentFilter==='All'?[]:[askSegmentFilter])])],fmt=v=>v==null?'—':v.toFixed(1),invalid=s.all.length-s.excluded.length-s.n;
 const metric=(label,value,note,delta,color,comparison)=>`<article class="ak-kpi" style="--ak-accent:${color}"><div class="ak-kpi-head"><span>${label}</span><span class="ak-metric-icon">${askMetricIcon(label)}</span></div><strong>${value}</strong><p>${note}</p>${delta}${comparison||''}</article>`;
 const groups=key=>[...new Set(s.valid.map(key))].map(label=>({label,rows:s.valid.filter(a=>key(a)===label),prior:prev.valid.filter(a=>key(a)===label)}));
 const compare=items=>`<div class="ak-compare">${items.map(g=>{const cur=askStats(g.rows),old=askStats(g.prior);return `<div class="ak-group"><div class="ak-group-title"><strong>${el(g.label)}</strong><span>${cur.n} orang · ASK ${fmt(cur.score)}</span></div>${cur.high.map((h,i)=>`<div class="ak-bar-row"><span>${['Attitude','Skill','Knowledge'][i]}</span><div class="ak-track"><i style="width:${h.rate||0}%;background:${['#ed1639','#f18b25','#7059d9'][i]}"></i></div><b>${fmt(h.rate)}%</b></div>`).join('')}${askDelta(cur.score,old.score,'pts')}</div>`}).join('')||'<p class="ak-empty">Belum ada data pada cakupan ini.</p>'}</div>`;
 const rows=askDetailRows(xs),pages=Math.max(1,Math.ceil(rows.length/15)),currentPage=Math.min(askDetailPage,pages-1),detail=rows.slice(currentPage*15,(currentPage+1)*15);
 return `<section class="ak-dashboard" aria-label="ASK capability dashboard"><header class="ak-hero"><div><span class="ak-eyebrow">PEOPLE CAPABILITY / ASK</span><h2>Kenali potensi.<br>Fokuskan pengembangan.</h2><p>Attitude, Skill & Knowledge · High ≥80 · Skor akhir 40 / 30 / 30</p></div><div class="ak-hero-side"><span>PERIODE LAPORAN</span><strong>${el(reportFrom)} — ${el(reportTo)}</strong><small>${s.all.some(isShowcaseAgent)?'DATA DEMO · riwayat sintetis':'Data lokal · sesuai periode terpilih'}</small><button class="btn" data-ask-pdf>↓ Download ASK PDF</button></div></header>
 ${askContextFilters()}<div class="ak-toolbar"><label>Segmen<select id="askSegment"><option value="All">Semua segmen</option>${segments.map(g=>`<option ${askSegmentFilter===g?'selected':''}>${el(g)}</option>`).join('')}</select></label><p>${askPerformanceWindow}: ${askComparisonBounds().from} – ${askComparisonBounds().to}<br><small>Selisih tingkat High dalam percentage point (pp); skor dalam poin.</small></p></div>
 <section class="ak-coverage" aria-label="Cakupan penilaian ASK"><span class="ak-coverage-icon">${askMetricIcon('Orang dinilai')}</span><div><span>CAKUPAN PENILAIAN</span><h3><strong>${s.n.toLocaleString('id-ID')}</strong> orang dinilai</h3><p>${s.all.length} dalam cakupan · ${s.excluded.length} Non Kuadran · ${invalid} belum lengkap</p></div>${askDelta(s.n,prev.all.length?prev.n:null,'orang')}</section>
 <div class="ak-kpis">${s.high.map((h,i)=>metric('High '+['Attitude','Skill','Knowledge'][i],fmt(h.rate)+'%',`${h.count} dari ${s.n} orang mencapai ≥80`,askDelta(h.rate,prev.high[i].rate),['#ed1639','#f18b25','#7059d9'][i],askComparisonDetails(s,prev,i))).join('')}</div>
 <div class="ak-reading"><strong>Skor ASK rata-rata <b>${fmt(s.score)}</b> / 100</strong>${askDelta(s.score,prev.score,'pts')}<span>Persentase High menghitung orang yang mencapai 80, bukan rata-rata nilai.</span></div>
 ${askCharts(s)}
 <div class="ak-section-head"><div><span class="ak-eyebrow">01 / DISTRIBUSI KAPABILITAS</span><h3>Delapan kuadran, arah perbaikan yang jelas</h3><p>High Quadrant: minimal dua dimensi High. Low Quadrant: minimal dua dimensi Low. Klik kartu untuk detail agen.</p></div><button class="ak-link" data-ask-reset>Reset pilihan</button></div>
 ${askQuadrantGroups(s,prev)}
 <div class="ak-two"><article class="ak-panel"><div class="ak-section-head"><div><span class="ak-eyebrow">02 / SEGMEN</span><h3>Di kanal mana gap terbesar?</h3><p>Persentase High per dimensi · skala tetap 0–100%.</p></div></div>${compare(groups(askSegment))}</article><article class="ak-panel"><div class="ak-section-head"><div><span class="ak-eyebrow">03 / AREA & SITE</span><h3>Prioritas pengembangan wilayah</h3><p>Participants by Area / Site · mengikuti filter bersama.</p></div></div>${compare(groups(a=>a.ctp==='E-Care'?'E-Care · '+agentLocation(a):agentLocation(a)))}</article></div>
 <article class="ak-panel" id="askAgentDetail" tabindex="-1"><div class="ak-section-head"><div><span class="ak-eyebrow">04 / DETAIL AGEN</span><h3>${askQuadrantFilter==='All'?'Daftar prioritas pengembangan':el(askQuadrantFilter)}</h3><p>${rows.length} orang · skor terendah lebih dulu · klik nama untuk profil.</p></div><button class="btn" data-ask-export>↓ Export CSV</button></div><form id="askSearchForm" class="ak-search"><label>Cari nama, NIK, unit atau region<input name="search" value="${el(askDetailQuery)}" placeholder="Cari agen…"></label><button class="btn" type="submit">Cari</button></form><div class="tablewrap"><table><thead><tr><th>Agen / NIK</th><th scope="col">Mitra Pengelola</th><th>Segmen / Lokasi</th><th>Attitude</th><th>Skill</th><th>Knowledge</th><th>ASK / 100</th><th>Kuadran</th><th>Fokus pengembangan</th><th>Talent Pool</th></tr></thead><tbody>${detail.map(a=>{const r=askExcelLogic(a);return `<tr><td><button class="ak-link" data-agent="${el(a.id)}">${el(a.name)}</button><small class="ak-cell-sub">${el(a.nik||a.id)}</small></td><td>${el(csrMitra(a))}</td><td>${el(askSegment(a))}<small class="ak-cell-sub">${el(agentLocation(a))} · ${el(a.region)}</small></td>${['attitude','skill','knowledge'].map(k=>`<td><span class="ak-score ${a[k]>=80?'high':'low'}">${Number(a[k]).toFixed(1)}</span></td>`).join('')}<td><b>${r.score.toFixed(1)}</b></td><td>${r.quadrant}</td><td>${el(r.recommendation)}</td><td>${r.talent}</td></tr>`}).join('')||'<tr><td colspan="10" class="ak-empty">Tidak ada agen yang sesuai. Reset pilihan atau ubah periode.</td></tr>'}</tbody></table></div><div class="ak-pagination"><button class="btn" data-ask-page="${currentPage-1}" ${currentPage===0?'disabled':''}>← Sebelumnya</button><span>${currentPage+1} / ${pages}</span><button class="btn" data-ask-page="${currentPage+1}" ${currentPage>=pages-1?'disabled':''}>Berikutnya →</button></div></article>
 <details class="ak-method"><summary>Cara membaca metrik & sumber data</summary><p>High ≥80; Low &lt;80. Kuadran dihitung dari tiga dimensi secara terpisah. Skor akhir = 40% Attitude + 30% Skill + 30% Knowledge. Talent Pool: ≥80 Excellent, ≥70 Good, ≥60 Core, &lt;60 Growth Potential.</p><p>Non Agent dan CS SAR tidak masuk pembagi High/Low atau kuadran. Nilai kosong, tidak numerik, atau di luar 0–100 dikeluarkan sebagai belum lengkap. Model MOMO/TOMO hanya ditampilkan jika tercatat; model yang belum ada tidak ditebak.</p><p>File Excel pribadi belum diimpor. Data demo tetap berlabel dan perbandingan memakai snapshot demo bertanggal. Untuk data aktual, dibutuhkan riwayat bertanggal dan model bisnis yang sesuai. Periode beberapa bulan memakai snapshot terbaru per agen, bukan penjumlahan orang per bulan.</p></details></section>`;
}
function bindLocalAskDetails(){
 document.querySelectorAll('.ask-quadrant-drill').forEach(drill=>{
  const target = drill.querySelector('[data-ask-unit-query]');
  if (!target) return;
  drill.addEventListener('toggle',async ()=>{
   if (!drill.open || target.dataset.loaded) return;
   target.dataset.loaded = 'true';
   target.innerHTML = '<span class="luna-loading"><span class="luna-spinner" aria-hidden="true"></span><span>Memuat detail CSR…</span></span>';
   try {
    const response = await fetch('/api/local-ask-unit-details?'+target.dataset.askUnitQuery+'&activeAt='+encodeURIComponent(reportTo.slice(0,7)));
    if (response.status===404) {
     target.textContent = 'Detail CSR perlu diaktifkan di server lokal.';
     return;
    }
    if (!response.ok) throw new Error('ASK details unavailable');
    const rows = await response.json();
    const score = value => `${value.toLocaleString('id-ID')} · ${value>=80?'High':'Low'}`;
    target.innerHTML = rows.length
     ? `<h4>Detail CSR · ${rows.length} orang</h4><div class="tablewrap"><table><thead><tr>${['Nama CSR','Mitra Pengelola','Attitude','Skill','Knowledge','Bulan penilaian'].map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${el(row.name || 'Nama belum tersedia')}</th><td>${el(csrMitra(row))}</td>${row.scores.map(value=>`<td>${score(value)}</td>`).join('')}<td>${el(row.month)}</td></tr>`).join('')}</tbody></table></div>`
     : '<p>Tidak ada CSR pada pilihan ini.</p>';
   } catch {
    delete target.dataset.loaded;
    target.textContent = 'Detail CSR gagal dimuat. Tutup dan buka kembali kuadran untuk mencoba lagi.';
   }
  });
 });
}

function bindLocalAskReset() {
 document.getElementById('localAskReset')?.addEventListener('click',()=>{
  localAskMonth = undefined;
  localAskWindow = 'month';
  localAskChannel = '';
  localAskModel = '';
  Object.assign(localAskLocation,{area:'',region:'',unit:''});
  localAskQuadrantOrder = 'desc';
  render();
  document.getElementById('localAskReset')?.focus({preventScroll:true});
 });
}

function bindLocalAskHighTrend() {
 const chart = document.querySelector('.ask-report-trend');
 if (!chart) return;
 const points = [...chart.querySelectorAll('[data-ask-trend-point]')];
 const details = chart.querySelectorAll('[data-ask-trend-detail]');
 let active = points.find(point=>point.getAttribute('aria-pressed')==='true');
 for (const point of points) {
  const select = ()=>{
   if (point === active) return;
   active?.setAttribute('aria-pressed','false');
   point.setAttribute('aria-pressed','true');
   active = point;
   for (const detail of details) detail.hidden = detail.dataset.askTrendDetail !== point.dataset.askTrendPoint;
  };
  point.addEventListener('click',select);
  point.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse') select()});
  point.addEventListener('keydown',event=>{
   if (event.key !== 'Enter' && event.key !== ' ') return;
   event.preventDefault();
   select();
  });
 }
}

function bindAskDashboard(){bindLocalAskReset();bindLocalAskDetails();bindLocalAskHighTrend();bindAskFourMonthRanking();bindReportsTappingMissing();for(const [field,id] of [['area','localAskArea'],['region','localAskRegion'],['unit','localAskUnit']]){document.getElementById(id)?.addEventListener('change',event=>{localAskLocation[field]=event.target.value;if(field==='area')localAskLocation.region='';if(field!=='unit')localAskLocation.unit='';render();document.getElementById(id)?.focus({preventScroll:true})})}document.getElementById('localAskChannel')?.addEventListener('change',e=>{localAskChannel=e.target.value;localAskModel='';Object.assign(localAskLocation,{area:'',region:'',unit:''});render();document.getElementById('localAskChannel')?.focus({preventScroll:true})});document.getElementById('localAskModel')?.addEventListener('change',e=>{localAskModel=e.target.value;Object.assign(localAskLocation,{area:'',region:'',unit:''});render();document.getElementById('localAskModel')?.focus({preventScroll:true})});document.getElementById('localAskWindow')?.addEventListener('change',e=>{localAskWindow=e.target.value;render();document.getElementById('localAskWindow')?.focus({preventScroll:true})});document.getElementById('localAskQuadrantOrder')?.addEventListener('change',e=>{localAskQuadrantOrder=e.target.value;render();document.getElementById('localAskQuadrantOrder')?.focus({preventScroll:true})});document.getElementById('localAskMonth')?.addEventListener('change',e=>{localAskMonth=e.target.value;render()});document.querySelectorAll('[data-ask-pdf]').forEach(b=>b.onclick=askDownloadSummary);document.getElementById('askActivityCategory')?.addEventListener('change',e=>{category=e.target.value;askDetailPage=0;render()});document.getElementById('askPerformanceWindow')?.addEventListener('change',e=>{askPerformanceWindow=e.target.value;if(askPerformanceWindow==='YTD')reportFrom=reportTo.slice(0,4)+'-01-01';askDetailPage=0;render()});document.getElementById('askSegment')?.addEventListener('change',e=>{askSegmentFilter=e.target.value;askDetailPage=0;render()});document.querySelectorAll('[data-ask-quadrant]').forEach(b=>b.onclick=()=>{askQuadrantFilter=b.dataset.askQuadrant;askDetailPage=0;render();document.getElementById('askAgentDetail')?.focus({preventScroll:true});document.getElementById('askAgentDetail')?.scrollIntoView({behavior:'smooth',block:'start'})});document.querySelectorAll('[data-ask-reset]').forEach(b=>b.onclick=()=>{askQuadrantFilter='All';askSegmentFilter='All';askDetailQuery='';askDetailPage=0;render()});document.getElementById('askSearchForm')?.addEventListener('submit',e=>{e.preventDefault();askDetailQuery=e.target.elements.search.value.trim();askDetailPage=0;render()});document.querySelectorAll('.ak-pagination [data-ask-page]').forEach(b=>b.onclick=()=>{askDetailPage=Number(b.dataset.askPage);render()});document.querySelectorAll('[data-ask-export]').forEach(b=>b.onclick=()=>{const rows=askDetailRows(filtered());if(!rows.length){notify('Tidak ada data untuk diekspor');return}csvDownload('LUNA-ASK-'+reportFrom+'-'+reportTo,rows.map(a=>{const e=askExcelLogic(a);return {agent_id:a.id,name:a.name,segment:askSegment(a),location:agentLocation(a),region:a.region,attitude:a.attitude,skill:a.skill,knowledge:a.knowledge,weighted_ask:e.score,quadrant:e.quadrant,recommendation:e.recommendation,talent:e.talent,from:reportFrom,to:reportTo,comparison_window:askPerformanceWindow,comparison_from:askComparisonBounds().from,comparison_to:askComparisonBounds().to,source:isShowcaseAgent(a)?'Synthetic demo':'Local record'}}))})}

function askFilters(){return `<section class="ak-topfilters" aria-label="Filter ASK"><label>Channel / CTP<select id="ctp"><option>All CTPs</option>${CTPS.map(c=>`<option value="${c}" ${ctp===c?'selected':''}>${c==='Contact Center'?'Call Center':c}</option>`).join('')}</select></label><label>Area / Site<select id="ctpScope"><option value="All locations">All Areas / Sites</option>${locationOptions().map(l=>`<option ${ctpScope===l?'selected':''}>${el(l)}</option>`).join('')}</select></label><label>Region<select id="region"><option>All Regions</option>${(area==='All Areas'?ALL_REGIONS:REGIONS[area]||[]).map(r=>`<option ${region===r?'selected':''}>${el(r)}</option>`).join('')}</select></label><label>Cari agen / region<input id="search" value="${el(q)}" placeholder="Nama atau ID agen"></label><button class="btn" id="searchNow">Cari</button><button class="ak-link" id="resetFilters">Reset filter</button>${area!=='All Areas'||category!=='All Categories'?`<p class="ak-inherited">Filter lintas halaman: ${el(area)} · ${el(category)}. Reset filter untuk menghapus.</p>`:''}</section>`}

// Chart history follows the selected reporting boundaries, including custom ranges.
function askHistory(){
 const point=()=>{const stats=askStats(askScope(filtered()));return {from:reportFrom,to:reportTo,n:stats.n,score:stats.score}};
 return [...withAskPreviousPeriod(()=>[withAskPreviousPeriod(point),point()]),point()];
}
function askCharts(s){
 const history=askHistory(),last=history[2],previous=history[1];
 const x=i=>55+i*160,y=v=>190-v*1.5;
 const segments=[];for(let i=1;i<history.length;i++)if(history[i-1].score!=null&&history[i].score!=null)segments.push(`<path d="M ${x(i-1)} ${y(history[i-1].score)} L ${x(i)} ${y(history[i].score)}"/>`);
 const summary=history.map(p=>`${p.from} sampai ${p.to}: ${p.n} orang, skor ${p.score==null?'belum tersedia':p.score.toFixed(1)}`).join('; ');
 return `<div class="ak-chart-grid"><article class="ak-panel ak-highlow"><div class="ak-section-head"><div><span class="ak-eyebrow">KOMPOSISI DIMENSI</span><h3>Seberapa besar gap kapabilitas?</h3><p>Persentase orang dengan nilai High dan Low pada setiap dimensi.</p></div></div><div class="ak-chart-legend"><span><i style="background:#009c58"></i>High ≥80</span><span><i style="background:#ed1639"></i>Low &lt;80</span></div>${s.n?s.high.map((h,i)=>`<div class="ak-composition"><div><strong>${['Attitude','Skill','Knowledge'][i]}</strong><span><b>${h.rate.toFixed(1)}%</b> High</span></div><div class="ak-stack" role="img" aria-label="${['Attitude','Skill','Knowledge'][i]}: ${h.count} High (${h.rate.toFixed(1)}%), ${s.n-h.count} Low (${(100-h.rate).toFixed(1)}%)"><span style="width:${h.rate}%;background:#009c58" title="High: ${h.count} orang"></span><span style="width:${100-h.rate}%;background:#ed1639" title="Low: ${s.n-h.count} orang"></span></div><div class="ak-composition-foot"><span>${h.count} orang High</span><span>${s.n-h.count} orang Low · ${(100-h.rate).toFixed(1)}%</span></div></div>`).join(''):'<p class="ak-empty">Belum ada skor valid pada periode ini.</p>'}<p class="ak-chart-note">Pembagi sama untuk ketiga dimensi: ${s.n} orang dengan skor A/S/K lengkap. Jumlah per dimensi tidak dijumlahkan menjadi total orang.</p></article>
 <article class="ak-panel ak-trend"><div class="ak-section-head"><div><span class="ak-eyebrow">PERGERAKAN SKOR</span><h3>Bagaimana arah perkembangan ASK?</h3><p>Rata-rata skor ASK / 100 · garis putus-putus menunjukkan acuan 80.</p></div></div><div class="ak-trend-summary"><strong>${last.score==null?'—':last.score.toFixed(1)}<small> / 100</small></strong>${askDelta(last.score,previous.score,'pts')}</div><svg class="ak-trend-svg" viewBox="0 0 430 235" role="img" aria-label="${el(summary)}"><title>${el(summary)}</title>${[0,50,80,100].map(v=>`<line x1="40" x2="405" y1="${y(v)}" y2="${y(v)}" stroke="${v===80?'#c5a15a':'#e9eaf0'}" ${v===80?'stroke-dasharray="5 4"':''}/><text x="30" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}<g fill="none" stroke="#ed1639" stroke-width="3.5" stroke-linecap="round">${segments.join('')}</g>${history.map((p,i)=>`${p.score==null?'':`<circle cx="${x(i)}" cy="${y(p.score)}" r="5" fill="#ed1639" stroke="white" stroke-width="2"><title>${p.from} – ${p.to}: ${p.score.toFixed(1)} / 100 · ${p.n} orang</title></circle><text x="${x(i)}" y="${y(p.score)-13}" text-anchor="middle" class="ak-point-value">${p.score.toFixed(1)}</text>`}<text x="${x(i)}" y="215" text-anchor="middle">${p.from.slice(0,7)}</text>`).join('')}</svg><div class="ak-trend-periods">${history.map(p=>`<div><strong>${el(p.from)}<br>${el(p.to)}</strong><span>${p.n} orang${p.score==null?' · belum ada data':''}</span></div>`).join('')}</div><p class="ak-chart-note">Rentang pembanding ${askPerformanceWindow}: bergeser ${askWindowMonths()} bulan dengan filter yang sama. Populasi dapat berubah; grafik ini bukan bukti perpindahan individu. Titik kosong tidak disambungkan. Riwayat demo bersifat sintetis.</p></article></div>`;
}
function askQuadrantGuide(){
 const guide=ASK_QUADRANTS.map(([code,focus,A,S,K])=>{
  const {condition,note,tone}=ASK_QUADRANT_CONTEXT[code];
  const category=[A,S,K].filter(level=>level==='High').length>=2?'High':'Low';
  const level=(value,name)=>`<span class="ak-guide-level ${value==='High'?'high':'low'}" aria-label="${name} ${value}">${value}</span>`;
  return `<tr><td><span class="ak-guide-category ${category.toLowerCase()}">${category} Quadrant</span></td><th scope="row">${code}</th><td>${level(S,'Skill')}</td><td>${level(K,'Knowledge')}</td><td>${level(A,'Attitude')}</td><td>${el(condition)}</td><td>${el(focus)}</td><td><span class="ak-guide-note ${tone}">${el(note)}</span></td></tr>`;
 }).join('');
 return `<details class="ak-quadrant-guide" open><summary>Panduan kategori kuadran ASK</summary><p>Kombinasi High (≥80) dan Low (&lt;80) untuk Skill, Knowledge, dan Attitude. Kondisi, fokus, dan notes menjelaskan tindak lanjut tiap kategori.</p><div class="ak-quadrant-guide-scroll"><table><thead><tr><th scope="col">Kategori</th><th scope="col">Kode kuadran</th><th scope="col">Skill</th><th scope="col">Knowledge</th><th scope="col">Attitude</th><th scope="col">Kondisi</th><th scope="col">Fokus Pengembangan</th><th scope="col">Notes</th></tr></thead><tbody>${guide}</tbody></table></div></details>`;
}
function askQuadrantGroups(s,prev){
 const highCount=q=>q.slice(2).filter(level=>level==='High').length;
 const card=([label,action,A,S,K])=>{const count=s.valid.filter(a=>askExcelLogic(a).quadrant===label).length,old=prev.valid.filter(a=>askExcelLogic(a).quadrant===label).length,high=[A,S,K].filter(v=>v==='High').length;
 const context=ASK_QUADRANT_CONTEXT[label];
 return `<button class="ak-quadrant ak-q-tone-${high} ${askQuadrantFilter===label?'selected':''}" data-ask-quadrant="${label}" aria-pressed="${askQuadrantFilter===label}"><span class="ak-q-title">${label}</span><strong>${count}<small>${s.n?(count/s.n*100).toFixed(1):'—'}% dari total</small></strong><div class="ak-dimensions">${[A,S,K].map((v,j)=>`<span class="${v==='High'?'high':'low'}" aria-label="${['Attitude','Skill','Knowledge'][j]} ${v}">${['Attitude','Skill','Knowledge'][j]} ${v==='High'?'↑':'↓'}</span>`).join('')}</div><div class="ak-q-note"><span class="ak-q-classification">${el(context.note)}</span><p>${el(action)}</p><small class="ak-q-change">${prev.n?`${count-old>0?'↑ +':count-old<0?'↓ −':'→ '}${Math.abs(count-old)} orang vs sebelumnya`:'Belum ada pembanding'}</small></div></button>`};
 return `<div class="ak-quadrant-groups">${[true,false].map(isHigh=>{const qs=ASK_QUADRANTS.filter(q=>(highCount(q)>=2)===isHigh),labels=new Set(qs.map(q=>q[0])),count=s.valid.filter(a=>labels.has(askExcelLogic(a).quadrant)).length;
 return `<section class="ak-quadrant-group ${isHigh?'ak-high-group':'ak-low-group'}" aria-label="${isHigh?'High':'Low'} Quadrant"><header><div><span class="ak-group-marker"></span><h4>${isHigh?'High':'Low'} Quadrant</h4></div><strong>${count} orang <small>· ${s.n?(count/s.n*100).toFixed(1):'—'}%</small></strong><p>${isHigh?'Dua atau tiga aspek mencapai ≥80.':'Dua atau tiga aspek berada di bawah 80.'}</p></header><div class="ak-quadrants">${qs.map(card).join('')}</div></section>`}).join('')}</div><p class="ak-quadrant-key">Warna merangkum jumlah aspek High/Low. Panah pada kartu menunjukkan level aspek; perubahan bulanan ditampilkan terpisah di bagian bawah kartu.</p>${askQuadrantGuide()}`;
}

// Decorative icons belong only to ASK metric cards; labels remain the accessible names.
function askMetricIcon(label){
 const shapes=label==='Orang dinilai'?'<circle cx="12" cy="7" r="3"/><path d="M6.5 21v-3a5.5 5.5 0 0 1 11 0v3M3 21v-2a4 4 0 0 1 2-3.5M21 21v-2a4 4 0 0 0-2-3.5"/><path d="M5.5 5a2.5 2.5 0 1 0 0 5M18.5 5a2.5 2.5 0 1 1 0 5"/>':label==='High Attitude'?'<path d="M20.8 4.6a5 5 0 0 0-7.1 0L12 6.3l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 20.5l8.8-8.8a5 5 0 0 0 0-7.1Z"/><path d="m8.5 12 2.3 2.3 4.7-4.7"/>':label==='High Skill'?'<path d="M14 6a4.5 4.5 0 0 0-5.6 5.6L3 17a2.1 2.1 0 0 0 3 3l5.4-5.4A4.5 4.5 0 0 0 17 9l-3 1-2-2 2-2Z"/><path d="m17 3 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z"/>':'<path d="M12 6v15M3 4.5c3-1 6-.5 9 1.5 3-2 6-2.5 9-1.5v14c-3-1-6-.5-9 1.5-3-2-6-2.5-9-1.5v-14Z"/><path d="M6 8h2M6 11h2M16 8h2M16 11h2"/>';
 return `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shapes}</svg>`;
}

function askContextFilters(){return `<section class="ak-context-filters" aria-label="Kategori dan pembanding ASK"><label>Activity Category<select id="askActivityCategory">${['All Categories',...categories()].map(c=>`<option ${category===c?'selected':''}>${el(c)}</option>`).join('')}</select></label><label>Performance Window<select id="askPerformanceWindow">${['MoM','Quarter','Semester','YTD'].map(w=>`<option ${askPerformanceWindow===w?'selected':''}>${w}</option>`).join('')}</select></label><p>MoM: pembanding 1 bulan sebelumnya · Quarter: 3 bulan · Semester: 6 bulan · YTD: 1 Januari sampai To date, dibandingkan tahun lalu. Tidak ada data pembanding ditampilkan sebagai belum tersedia.</p></section>`}
function askComparisonDetails(current,previous,index){const c=current.high[index],p=previous.high[index],bounds=askComparisonBounds(),name=['Attitude','Skill','Knowledge'][index],valid=c.rate!=null&&p.rate!=null,delta=valid?c.rate-p.rate:null,relative=valid&&p.rate!==0?(delta/p.rate*100):null;
 return `<details class="ak-comparison-details"><summary>Comparison details</summary><div><p>${reportFrom}–${reportTo}<br>vs ${bounds.from}–${bounds.to} · ${askPerformanceWindow}</p><strong>HIGH ${name.toUpperCase()}</strong>${askDelta(c.rate,p.rate)}<p class="ak-comparison-values">${p.rate==null?'—':p.rate.toFixed(1)+'%'} → ${c.rate==null?'—':c.rate.toFixed(1)+'%'}<br>${p.count} / ${previous.n} orang → ${c.count} / ${current.n} orang</p><p>${!valid?'Belum ada data pembanding yang lengkap.':relative==null?(c.rate===0?'Perubahan relatif: 0%.':'Perubahan relatif belum terdefinisi karena nilai sebelumnya 0%.'):'Perubahan relatif: '+(relative>0?'+':'')+relative.toFixed(1)+'%. Selisih utama memakai percentage point (pp).'}</p></div></details>`}

function askDownloadSummary(){if(typeof printVisualReport==='function'&&printVisualReport('OmniKnow-ASK-'+reportFrom))return;const current=askStats(askScope(filtered())),prior=askPrior(),bounds=askComparisonBounds(),scope=exportScope().split(' | MoM:')[0];const lines=[scope,'ASK comparison: '+askPerformanceWindow+' | '+bounds.from+' to '+bounds.to,'Segment: '+askSegmentFilter,'Source: '+(current.all.some(isShowcaseAgent)?'Synthetic demo history':'Local dated records'),'Assessed: '+current.n+' | Non quadrant: '+current.excluded.length,'Weighted ASK: '+(current.score==null?'No data':current.score.toFixed(2))+' / 100',...current.high.map((h,i)=>['Attitude','Skill','Knowledge'][i]+' High: '+h.count+' / '+current.n+' ('+(h.rate==null?'No data':h.rate.toFixed(1)+'%')+') | Previous: '+(prior.high[i].rate==null?'No data':prior.high[i].rate.toFixed(1)+'%')+' | Change: '+(h.rate==null||prior.high[i].rate==null?'No previous data':(h.rate-prior.high[i].rate).toFixed(1)+' pp')),...ASK_QUADRANTS.map(([q])=>q+': '+current.valid.filter(a=>askExcelLogic(a).quadrant===q).length),'High >=80. Final ASK = 40% Attitude + 30% Skill + 30% Knowledge.'];savePdfBlob(makeDashboardPdf('ASK Capability Summary',lines,current.high.filter(h=>h.rate!=null).map((h,i)=>({label:['High Attitude','High Skill','High Knowledge'][i],value:h.rate,color:['#ed1639','#f18b25','#7059d9'][i]}))),'OmniKnow-ASK-'+reportFrom+'.pdf');notify('ASK PDF download requested')}

const tappingMissingState={from:'2026-07',to:'2026-10',mode:'consecutive',channel:'',q:'',job:'',areaSite:'',unit:'',page:1,limit:100};
function reportsTappingMissingPanel(){
 if(!dashboardHasLocalMap())return '';
 return `<section id="reportsTappingMissingSection" class="ak-dashboard ak-panel ask-four-month" aria-labelledby="tapping-missing-title">
  <div class="ak-section-head">
   <div>
    <span class="ak-eyebrow">AUDIT KELENGKAPAN TAPPING</span>
    <h3 id="tapping-missing-title">Tapping Kosong (${el(formatAskTriggerLabel(tappingMissingState.from,tappingMissingState.to))})</h3>
    <p id="tappingMissingDesc">Menampilkan CSR yang nilai tapping A, S, K nya kosong berturut-turut di semua bulan pada rentang bulan terpilih.</p>
   </div>
   <button class="btn" type="button" id="tappingMissingExcel">↓ Download Excel</button>
  </div>
  <div class="ask-four-month-tabs" role="tablist" aria-label="CTP tapping kosong">
   ${[['','All CTP'],['GraPARI','GraPARI'],['Call Center','Call Center'],['E-Care','E-Care']].map(([value,label])=>`<button type="button" role="tab" data-tapping-channel="${value}" aria-selected="${tappingMissingState.channel===value}" aria-controls="tappingMissingResult" class="${tappingMissingState.channel===value?'active':''}">${label}</button>`).join('')}
  </div>
  <form id="tappingMissingFilters" class="ask-four-month-filters">
   <label>Periode Bulan<button type="button" id="tappingPeriodTrigger" class="ask-period-trigger"><span id="tappingPeriodLabel">${el(formatAskTriggerLabel(tappingMissingState.from,tappingMissingState.to))}</span><span aria-hidden="true">📅</span></button></label>
   <label>Search nama / NIK<input name="q" type="search" value="${el(tappingMissingState.q)}" placeholder="Cari nama atau NIK"></label>
   <label>JOB<select name="job"><option value="">Semua JOB</option></select></label>
   <label>Area / Site<select name="areaSite"><option value="">Semua area / site</option></select></label>
   <label>Unit<select name="unit"><option value="">Semua unit</option></select></label>
   <button class="btn" type="button" id="tappingMissingClear">Clear</button>
  </form>
  <div id="tappingMissingResult" aria-live="polite"><p class="ak-empty luna-loading"><span class="luna-spinner" aria-hidden="true"></span><span>Memuat data tapping kosong…</span></p></div>
  <dialog id="tappingPeriodDialog" class="ask-period-dialog" aria-labelledby="tappingPeriodDialogTitle">
   <div class="ask-period-head"><h4 id="tappingPeriodDialogTitle">Pilih Rentang Bulan Tapping</h4><button type="button" class="ask-period-close" id="tappingPeriodClose" aria-label="Tutup">✕</button></div>
   <div class="ask-period-body">
    <div class="ask-period-yearbar"><button type="button" class="ask-period-yearbtn" id="tappingPeriodPrevYear" aria-label="Tahun sebelumnya">‹</button><strong id="tappingPeriodYearLabel">2026</strong><button type="button" class="ask-period-yearbtn" id="tappingPeriodNextYear" aria-label="Tahun berikutnya">›</button></div>
    <div class="ask-period-presets">
     <button type="button" class="ask-period-preset" data-tapping-preset="last4">4 Bulan Terakhir</button>
     <button type="button" class="ask-period-preset" data-tapping-preset="q1">Q1 (Jan–Mar)</button>
     <button type="button" class="ask-period-preset" data-tapping-preset="q2">Q2 (Apr–Jun)</button>
     <button type="button" class="ask-period-preset" data-tapping-preset="q3">Q3 (Jul–Sep)</button>
     <button type="button" class="ask-period-preset" data-tapping-preset="all">Semua Tersedia</button>
    </div>
    <div class="ask-period-grid" id="tappingPeriodGrid"></div>
    <div class="ask-period-summary" id="tappingPeriodSummary">Klik bulan awal lalu bulan akhir.</div>
   </div>
   <div class="ask-period-foot"><button type="button" class="btn" id="tappingPeriodCancel">Batal</button><button type="button" class="ask-period-apply" id="tappingPeriodApply">Terapkan</button></div>
  </dialog>
 </section>`;
}
function bindReportsTappingMissing(){
 const section=document.getElementById('reportsTappingMissingSection'),form=document.getElementById('tappingMissingFilters'),mount=document.getElementById('tappingMissingResult');
 if(!section||!form||!mount)return;
 const tabs=[...section.querySelectorAll('[data-tapping-channel]')],clearBtn=document.getElementById('tappingMissingClear'),excelBtn=document.getElementById('tappingMissingExcel');
 let request=0;
 let availableMonths=ASK_ALL_MONTHS_2026.map(([m])=>m);
 const setSelect=(name,values,selected,all)=>{const field=form.elements[name];if(!field)return;field.innerHTML=`<option value="">${all}</option>`+values.map(v=>`<option value="${el(v)}"${v===selected?' selected':''}>${el(v)}</option>`).join('')};
 const buildParams=(extra={})=>new URLSearchParams(Object.entries({...tappingMissingState,...extra}).map(([k,v])=>[k,String(v)]));
 const fmtStatus=val=>{
  if(!val)return '<span class="muted">—</span>';
  if(val==='Lengkap')return '<span class="ask-chip good">Lengkap</span>';
  return `<span class="ask-chip warn">${el(val)}</span>`;
 };
 const load=async()=>{
  const ticket=++request;
  tabs.forEach(t=>{const active=t.dataset.tappingChannel===tappingMissingState.channel;t.classList.toggle('active',active);t.setAttribute('aria-selected',String(active))});
  mount.innerHTML='<p class="ak-empty luna-loading"><span class="luna-spinner" aria-hidden="true"></span><span>Memuat data tapping kosong…</span></p>';
  try{
   const res=await fetch('/api/local-ask-tapping-missing?'+buildParams());
   if(!res.ok)throw new Error('Gagal memuat data');
   const data=await res.json();
   if(ticket!==request||!mount.isConnected)return;
   if(Array.isArray(data.availableMonths)&&data.availableMonths.length)availableMonths=data.availableMonths;
   if(!data.available){mount.innerHTML='<p class="ak-empty">Data ASK belum tersedia untuk rentang bulan ini.</p>';return}
   if(!data.hasTappingData){mount.innerHTML='<p class="ak-empty">Kolom nilai Tapping Attitude, Tapping Skill, dan Tapping Knowledge belum tersedia di snapshot ASK saat ini.</p>';return}
   setSelect('job',data.options.jobs,tappingMissingState.job,'Semua JOB');
   setSelect('areaSite',data.options.areas,tappingMissingState.areaSite,'Semua area / site');
   setSelect('unit',data.options.units,tappingMissingState.unit,'Semua unit');
   const titleEl=document.getElementById('tapping-missing-title');
   const descEl=document.getElementById('tappingMissingDesc');
   const periodLbl=document.getElementById('tappingPeriodLabel');
   const rangeLbl=formatAskTriggerLabel(data.months[0],data.months.at(-1));
   if(titleEl)titleEl.textContent=`Tapping Kosong (${rangeLbl})`;
   if(periodLbl)periodLbl.textContent=rangeLbl;
   if(descEl){
    descEl.textContent=tappingMissingState.mode==='consecutive'
     ? `Menampilkan CSR yang nilai tapping A, S, K nya kosong berturut-turut di semua bulan (${rangeLbl}).`
     : `Menampilkan CSR yang memiliki minimal 1 bulan tapping A, S, K kosong pada rentang ${rangeLbl}.`;
   }
   const activeCount=[tappingMissingState.q,tappingMissingState.job,tappingMissingState.areaSite,tappingMissingState.unit].filter(Boolean).length;
   if(clearBtn){clearBtn.textContent=activeCount?`Clear (${activeCount})`:'Clear';clearBtn.disabled=activeCount===0}
   const pageSize=tappingMissingState.limit||100,start=(data.page-1)*pageSize+1,end=start+data.rows.length-1;
   const limitSelect=`<label class="ask-limit-select">Tampilkan <select id="tappingMissingLimit" aria-label="Jumlah baris per halaman">${[25,50,100].map(n=>`<option value="${n}"${n===pageSize?' selected':''}>${n}</option>`).join('')}</select> baris</label>`;
   const toolbar=`<div class="ask-four-month-toolbar"><div></div><div class="ask-four-month-meta"><span>${data.rows.length?start:0}–${Math.max(end,0)} dari ${data.total.toLocaleString('id-ID')} agent</span>${limitSelect}</div></div>`;
   const monthHeaders=data.months.map(m=>`Tapping A, S, K ${ASK_SHORT_MONTHS[m]||m}`);
   const headers=['NO','NIK','Nama','JOB','CTP','Area / Site','Unit','Mitra Pengelola',...monthHeaders,'Total Kosong'];
   const tableModeClass=data.months.length>=4?'is-many-months':'is-few-months';
   mount.innerHTML=`${toolbar}<p class="ask-table-hint">Geser tabel ke kanan untuk melihat status tapping per bulan →</p><div class="tablewrap ask-four-month-table ${tableModeClass}" tabindex="0" aria-label="Tapping Kosong ${el(rangeLbl)}"><table><thead><tr>${headers.map((h,i)=>`<th scope="col"${i>=8&&i<8+monthHeaders.length?' style="text-align:center"':''}>${h}</th>`).join('')}</tr></thead><tbody>${data.rows.map(r=>`<tr><td>${r.no}</td><td>${el(r.id)}</td><th scope="row">${el(r.name)}</th><td>${el(r.job)}</td><td>${el(r.channel)}</td><td>${el(r.areaSite)}</td><td>${el(r.unit)}</td><td>${el(csrMitra(r))}</td>${data.months.map(m=>`<td style="text-align:center">${fmtStatus(r.statuses[m])}</td>`).join('')}<td class="is-num"><strong>${r.missingCount} / ${data.months.length} bln</strong></td></tr>`).join('')||`<tr><td colspan="${headers.length}">Tidak ada agent yang cocok dengan filter.</td></tr>`}</tbody></table></div><div class="ak-pagination"><button class="btn" type="button" data-tapping-page="-1" ${data.page<=1?'disabled':''}>← Sebelumnya</button><span>${data.rows.length?start:0}–${Math.max(end,0)} dari ${data.total.toLocaleString('id-ID')}</span><button class="btn" type="button" data-tapping-page="1" ${data.page>=data.pages?'disabled':''}>Berikutnya →</button></div>`;
   mount.querySelector('#tappingMissingLimit')?.addEventListener('change',e=>{tappingMissingState.limit=Number(e.target.value)||100;tappingMissingState.page=1;load()});
   mount.querySelectorAll('[data-tapping-page]').forEach(b=>b.addEventListener('click',()=>{tappingMissingState.page=Math.max(1,tappingMissingState.page+Number(b.dataset.tappingPage));load()}));
  }catch{if(ticket===request&&mount.isConnected)mount.innerHTML='<p class="ak-empty">Data tapping kosong belum dapat dimuat.</p>'}
 };
 const exportRows=async format=>{
  try{
   const res=await fetch('/api/local-ask-tapping-missing?'+buildParams({export:'all'}));
   if(!res.ok)throw new Error('Export gagal');
   const data=await res.json();
   if(!data.rows?.length){notify('Tidak ada data tapping kosong untuk diekspor');return}
   const mapped=data.rows.map(r=>{
    const item={NO:r.no,NIK:r.id,Nama:r.name,JOB:r.job,CTP:r.channel,'Area / Site':r.areaSite,Unit:r.unit};
    data.months.forEach(m=>{item[`Tapping A, S, K ${ASK_SHORT_MONTHS[m]||m}`]=r.statuses[m]||'Tidak terdaftar'});
    item['Total Kosong']=`${r.missingCount} / ${data.months.length} bln`;
    return item;
   });
   const filename=`LUNA-Tapping-Kosong-${data.months[0]}-${data.months.at(-1)}`;
   if(format==='csv'){csvDownload(filename,mapped);notify('CSV tapping kosong berhasil disiapkan');return}
   savePdfBlob(makeDashboardWorkbook([{name:'Tapping Kosong',rows:mapped}]),filename+'.xlsx');
   notify('Excel tapping kosong berhasil disiapkan');
  }catch{notify('Gagal mengekspor data tapping kosong')}
 };
 const dialog=document.getElementById('tappingPeriodDialog');
 const trigger=document.getElementById('tappingPeriodTrigger');
 if(dialog&&trigger){
  let pickFrom=tappingMissingState.from,pickTo=tappingMissingState.to,pickYear=Number(tappingMissingState.to.slice(0,4))||2026;
  const grid=document.getElementById('tappingPeriodGrid'),yearLbl=document.getElementById('tappingPeriodYearLabel'),summaryEl=document.getElementById('tappingPeriodSummary');
  const renderGrid=()=>{
   const availSet=new Set(availableMonths);
   if(yearLbl)yearLbl.textContent=String(pickYear);
   const a=pickFrom&&pickTo?(pickFrom<=pickTo?pickFrom:pickTo):pickFrom;
   const b=pickFrom&&pickTo?(pickFrom<=pickTo?pickTo:pickFrom):pickFrom;
   if(grid){
    grid.innerHTML=Array.from({length:12},(_,i)=>{
     const m=`${pickYear}-${String(i+1).padStart(2,'0')}`;
     const lbl=ASK_SHORT_MONTHS[m]||m;
     const avail=availSet.has(m);
     const isEdge=a===m||b===m,inRange=a&&b&&m>=a&&m<=b;
     const cls=`ask-period-month${isEdge?' is-edge':inRange?' is-in-range':''}`;
     return `<button type="button" class="${cls}" data-tap-cell="${m}" ${avail?'':'disabled'}>${lbl}</button>`;
    }).join('');
    grid.querySelectorAll('[data-tap-cell]').forEach(btn=>btn.addEventListener('click',()=>{
     const m=btn.dataset.tapCell;
     if(!pickFrom||(pickFrom&&pickTo&&pickFrom!==pickTo)){pickFrom=m;pickTo=m}
     else if(m<pickFrom){pickTo=pickFrom;pickFrom=m}
     else{pickTo=m}
     renderGrid();
    }));
   }
   if(summaryEl){
    const count=a&&b?availableMonths.filter(m=>m>=a&&m<=b).length:0;
    summaryEl.textContent=a&&b?`${formatAskTriggerLabel(a,b)} · ${count} bulan dipilih`:'Klik bulan awal lalu bulan akhir.';
   }
  };
  trigger.addEventListener('click',()=>{
   pickFrom=tappingMissingState.from;pickTo=tappingMissingState.to;pickYear=Number(tappingMissingState.to.slice(0,4))||2026;
   renderGrid();
   if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  });
  const closeDialog=()=>{if(typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open')};
  document.getElementById('tappingPeriodClose')?.addEventListener('click',closeDialog);
  document.getElementById('tappingPeriodCancel')?.addEventListener('click',closeDialog);
  document.getElementById('tappingPeriodPrevYear')?.addEventListener('click',()=>{pickYear--;renderGrid()});
  document.getElementById('tappingPeriodNextYear')?.addEventListener('click',()=>{pickYear++;renderGrid()});
  dialog.querySelectorAll('[data-tapping-preset]').forEach(btn=>btn.addEventListener('click',()=>{
   const p=btn.dataset.tappingPreset;
   if(p==='last4'){const last4=availableMonths.slice(-4);pickFrom=last4[0];pickTo=last4.at(-1)}
   else if(p==='q1'){pickFrom=`${pickYear}-01`;pickTo=`${pickYear}-03`}
   else if(p==='q2'){pickFrom=`${pickYear}-04`;pickTo=`${pickYear}-06`}
   else if(p==='q3'){pickFrom=`${pickYear}-07`;pickTo=`${pickYear}-09`}
   else if(p==='all'){pickFrom=availableMonths[0];pickTo=availableMonths.at(-1)}
   renderGrid();
  }));
  document.getElementById('tappingPeriodApply')?.addEventListener('click',()=>{
   if(pickFrom&&pickTo){
    tappingMissingState.from=pickFrom<=pickTo?pickFrom:pickTo;
    tappingMissingState.to=pickFrom<=pickTo?pickTo:pickFrom;
    tappingMissingState.page=1;
    closeDialog();
    load();
   }
  });
 }
 tabs.forEach(t=>t.addEventListener('click',()=>{tappingMissingState.channel=t.dataset.tappingChannel;tappingMissingState.areaSite='';tappingMissingState.unit='';tappingMissingState.page=1;load()}));
 let searchTimer;
 form.elements.q?.addEventListener('input',e=>{tappingMissingState.q=e.target.value;tappingMissingState.page=1;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(mount.isConnected)load()},250)});
 form.elements.job?.addEventListener('change',e=>{tappingMissingState.job=e.target.value;tappingMissingState.page=1;load()});
 form.elements.areaSite?.addEventListener('change',e=>{tappingMissingState.areaSite=e.target.value;tappingMissingState.unit='';tappingMissingState.page=1;load()});
 form.elements.unit?.addEventListener('change',e=>{tappingMissingState.unit=e.target.value;tappingMissingState.page=1;load()});
 clearBtn?.addEventListener('click',()=>{Object.assign(tappingMissingState,{q:'',job:'',areaSite:'',unit:'',page:1});form.elements.q.value='';load()});
 excelBtn?.addEventListener('click',()=>exportRows('xlsx'));
 load();
}
