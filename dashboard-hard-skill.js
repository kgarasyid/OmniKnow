const HARD_SKILL_SERIES = {
 offlineBadTicket:'is-offline', onlineBadTicket:'is-online-bad', onlineAcsIBooster:'is-online-acs', other:'is-other',
};
const hardSkillSelection = {bucket:'',breakdown:''};
const hardSkillResults = new Map();
let hardSkillLastQuery = '';
let hardSkillSessionsOpen = false;
let hardSkillEvaluationOpen = false;
const hardSkillTicketOpen = new Set(['contact-performance','ecare-performance']);
let hardSkillGrapariService = 'Fixed';
let hardSkillInlineChannel = 'GraPARI';
const hardSkillGrapariDrills = new Map();
let hardSkillNavigateToTickets = false;
let hardSkillVocSentiment = 'all';
let hardSkillVocConstructiveOnly = true;
let hardSkillVocLevel = 'ctp';
let hardSkillMethodFilter = 'all';
let hardSkillActiveTab = 'bad-ticket';
const hardSkillImpactFilters = Object.fromEntries(['Offline','Online'].map(method=>[method,{q:'',job:'',areaSite:'',region:'',unit:''}]));
let hardSkillNationalRankService = 'Fixed';
const hardSkillNationalRankFilters = Object.fromEntries(['Fixed','Mobile'].map(service=>[service,{q:'',channel:'',area:'',region:'',unitSite:''}]));

const hardSkillNumber = new Intl.NumberFormat('id-ID');
const hardSkillScore = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
const hardSkillDateFormat = new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const HARD_SKILL_OFFLINE_ICON = 'm2 9 10-5 10 5-10 5-10-5Zm4 2v5l6 3 6-3v-5m4-2v6';
const HARD_SKILL_ONLINE_ICON = 'M3 5h18v12H3zM8 21h8m-4-4v4m-2-13 5 3-5 3Z';
const HARD_SKILL_LOCATION_ICON = 'M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z';
const HARD_SKILL_TICKET_ICON = 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4Zm12 3v1m0 4v1';
const HARD_SKILL_BOOK_ICON = 'M12 5v15M3 4h5l4 2 4-2h5v14h-5l-4 2-4-2H3z';
const HARD_SKILL_CHART_ICON = 'M3 3v17h18M8 15v-4m5 4V7m5 8V5';

function hardSkillIconLabel(label,icon) {
 return icon ? `<span class="hard-skill-label">${dashboardChannelIcon(icon)}${el(label)}</span>` : el(label);
}

const hardSkillDate = key=>new Date((key.length===7?key+'-01':key)+'T00:00:00Z');
const hardSkillMonthLabel = key=>dashboardTrialFormatMonth(key);
const hardSkillCount = (value,unit)=>`${hardSkillNumber.format(value)} ${unit}`;
const hardSkillShare = (value,total)=>`${hardSkillScore.format(total?100*value/total:0)}%`;

function hardSkillPeriod() {
 return [reportFrom.slice(0,7),reportTo.slice(0,7)];
}

function hardSkillMoM() {
 const [start,end] = hardSkillPeriod();
 if (start!==end || dashboardTrialWindow==='ytd') return null;
 const prior = hardSkillDate(end);
 prior.setUTCMonth(prior.getUTCMonth()-1);
 const previous = prior.toISOString().slice(0,7);
 return {current:end,previous,label:dashboardCompareMonths(end,previous)};
}

function hardSkillDateCoverage(dates) {
 if (!dates) return '';
 const {from,to} = dates;
 const start = hardSkillDate(from);
 const end = hardSkillDate(to);
 if (from===to) return hardSkillDateFormat.format(end);
 return from.slice(0,7)===to.slice(0,7) ? `${start.getUTCDate()}–${hardSkillDateFormat.format(end)}` : hardSkillDateFormat.formatRange(start,end);
}

function resetHardSkillDrilldown() {
 Object.assign(hardSkillSelection,{bucket:'',breakdown:''});
 hardSkillSessionsOpen = false;
 hardSkillMethodFilter = 'all';
}

function hardSkillMovement(value,prior,unit,{lowerIsBetter=false,compact=false}={}) {
 const change = dashboardMoMChange(value,prior,{lowerIsBetter});
 if (!change) return '';
 const amount = hardSkillScore.format(change.amount);
 const priorValue = unit==='pp' ? `${hardSkillScore.format(prior)}%` : `${hardSkillScore.format(prior)} ${unit}`;
 const direction = `${change.direction} ${amount} ${unit==='pp'?'poin persentase':unit}`;
 return `<small class="hard-skill-change" title="Sebelumnya ${priorValue}"><b class="dashboard-mom-value ${change.tone}" aria-label="${direction}">${change.symbol} ${amount}${compact?'':` ${unit}`}</b></small>`;
}

function hardSkillKpis({totals,methods,priorParticipation,trainingBreakdowns,priorTrainingBreakdowns},showMoM) {
 const {attendance,participants,sessions} = totals;
 const {Offline,Online} = methods;
 const prior = showMoM ? priorParticipation : null;
 const national = ctp==='All CTPs';
 const bootcamp = trainingBreakdowns.bootcamp;
 const refreshment = trainingBreakdowns.refreshment.programs || trainingBreakdowns.refreshment;
 const priorPrograms = showMoM ? priorTrainingBreakdowns : null;
 const bootcampSessions = national ? bootcamp.sessions : Offline.sessions;
 const otherSessions = sessions-bootcampSessions-Online.sessions;
 const split = `${bootcampSessions} Bootcamp · ${Online.sessions} Refreshment${otherSessions>0?` · ${otherSessions} sesi lain`:''}`;
 const icons = [
  '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m5 9v-2a4 4 0 0 0-3-4"/>',
  `<path d="${HARD_SKILL_OFFLINE_ICON}"/>`,
  `<path d="${HARD_SKILL_ONLINE_ICON}"/>`,
 ];
 const metrics = national ? [
  ['Total Sesi',sessions,'sesi',split,prior?.totals.sessions],
  ['Total Kehadiran',attendance,'kehadiran',`${hardSkillNumber.format(participants)} peserta`,prior?.totals.attendance],
  ['Peserta Bootcamp Hard Skill Mobile & Fixed',bootcamp.participants,'peserta','Offline',priorPrograms?.bootcamp.participants],
  ['Peserta Refreshment Bad Ticket & ACS iBooster',refreshment.participants,'peserta','Online',priorPrograms?.refreshment.programs?.participants],
 ] : [
  ['Total sesi',sessions,'sesi',`${Offline.sessions} Bootcamp · ${Online.sessions} Refreshment`,prior?.totals.sessions],
  ['Total kehadiran',attendance,'kehadiran',`${hardSkillNumber.format(participants)} peserta`,prior?.totals.attendance],
  ['Bootcamp · Offline',Offline.participants,'peserta',hardSkillCount(Offline.attendance,'kehadiran'),prior?.methods.Offline.participants],
  ['Refreshment · Online',Online.participants,'peserta',hardSkillCount(Online.attendance,'kehadiran'),prior?.methods.Online.participants],
 ];
 return `<section class="hard-skill-kpi-group" aria-labelledby="hard-skill-kpi-title">
 <h4 id="hard-skill-kpi-title">${hardSkillIconLabel('Ringkasan Operasional Sesi & Metode',HARD_SKILL_CHART_ICON)}</h4>
 <div class="hard-skill-kpis">${metrics.map(([label,value,unit,note,previous],index)=>{
  const lowerIsBetter = unit==='peserta';
  const tone = dashboardMoMChange(value,previous,{lowerIsBetter})?.tone || '';
  return `<article class="hard-skill-kpi"><h4><svg class="hard-skill-kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[index]}</svg>${el(label)}</h4>
   <div class="hard-skill-kpi-measure"><strong class="dashboard-mom-value ${tone}">${hardSkillNumber.format(value)} <span>${unit}</span></strong>
    ${hardSkillMovement(value,previous,unit,{compact:true,lowerIsBetter})}</div><small>${el(note)}</small>
  </article>`;
 }).join('')}</div>
 <p class="hard-skill-kpi-note">Peserta yang mengikuti kedua metode dihitung sekali pada Total peserta.</p></section>`;
}

function hardSkillChart(report,active) {
 const buckets = report.timeline.months;
 const maximum = Math.max(1,...buckets.map(bucket=>bucket.attendance));
 const magnitude = 10**Math.floor(Math.log10(maximum));
 const scale = Math.ceil(maximum/magnitude)*magnitude;
 const classes = key=>HARD_SKILL_SERIES[key] || 'is-other';
 return `<section class="hard-skill-panel"><header><h4>Kehadiran per bulan</h4>
  <p>Pilih bulan untuk melihat perubahan dan rincian sesi.</p></header>
  <div class="hard-skill-legend" aria-label="Materi dan metode">${report.series.map(({key,label})=>`<span class="${classes(key)}">${el(label)}</span>`).join('')}</div>
  <div class="hard-skill-chart"><div class="hard-skill-chart-columns" style="--columns:${buckets.length}">${buckets.map(({key,attendance,bySeries})=>{
   const label = `${hardSkillMonthLabel(key)}, ${hardSkillCount(attendance,'kehadiran')}`;
   const title = report.series.map(series=>`${series.label} ${hardSkillNumber.format(bySeries[series.key] || 0)}`).join(' · ');
   return `<button type="button" id="hard-skill-bucket-${key}" class="hard-skill-chart-column${key===active?' is-active':''}" data-hard-skill-bucket="${key}"
    aria-pressed="${hardSkillSelection.bucket===key}" aria-label="${el(label)}" title="${el(title)}">
    <strong class="hard-skill-chart-total">${hardSkillNumber.format(attendance)}</strong>
    <span class="hard-skill-chart-stack" aria-hidden="true">${report.series.map(({key})=>
     bySeries[key]?`<i class="${classes(key)}" style="--height:${100*bySeries[key]/scale}%"></i>`:'').join('')}</span>
    <span class="hard-skill-chart-label">${dashboardTrialShortMonth.format(hardSkillDate(key))}</span></button>`;
  }).join('')}</div></div>
  ${active?`<p class="hard-skill-selection">${el(hardSkillMonthLabel(active))} · ${hardSkillCount(buckets.find(bucket=>bucket.key===active)?.attendance || 0,'kehadiran')}</p>`:''}
 </section>`;
}

function hardSkillSiteLabel(label) {
 return {'Site 1':'Site 1 Bandung','Site 2':'Site 2 Semarang'}[label] || label;
}

function hardSkillBreakdownButton(id,{label,participants,sessions,attendance},filters,{note='',previous,preferParticipants=false,icon,channels}={}) {
 const scope = JSON.stringify({label,...filters});
 const unique = preferParticipants || attendance===participants;
 const unit = unique?'peserta':'kehadiran';
 const count = unique?participants:attendance;
 const prior = previous ? (unique?previous.participants:previous.attendance) ?? 0 : null;
 const tone = dashboardMoMChange(count,prior,{lowerIsBetter:unique})?.tone || '';
 const channelTags = channels?.length ? `<span class="hard-skill-channel-tags">${channels.map(({channel:ch,participants:p,sessions:s})=>
  `<span class="hard-skill-channel-tag" data-channel="${el(ch)}"><span class="hard-skill-channel-name">${dashboardChannelIcon(DASH_CHANNELS.find(item=>item.label===ch)?.icon)}${el(ch)}</span><span class="hard-skill-tag-metrics"><span><b>${hardSkillNumber.format(p)}</b> <small>peserta</small></span><span><b>${hardSkillNumber.format(s)}</b> <small>sesi</small></span></span></span>`).join('')}</span>` : '';
 return `<button type="button" id="${el(id)}" class="hard-skill-summary-item" data-hard-skill-breakdown="${el(scope)}" data-breakdown-channel="${el(filters.channels?.[0] || '')}"
  aria-pressed="${hardSkillSelection.breakdown===scope}" aria-controls="hard-skill-session-details">
  <strong>${hardSkillIconLabel(label,icon)}</strong><span class="hard-skill-summary-headline"><b class="dashboard-mom-value ${tone}">${hardSkillCount(count,unit)}</b>
   ${hardSkillMovement(count,prior,unit,{compact:true,lowerIsBetter:unique})} <b class="hard-skill-session-count">${hardSkillCount(sessions,'sesi')}</b></span>
  ${attendance!==participants?`<small>${unique?hardSkillCount(attendance,'kehadiran'):hardSkillCount(participants,'peserta')}</small>`:''}
  ${note?`<small>${el(note)}</small>`:''}
  ${channelTags}
 </button>`;
}

const HARD_SKILL_TOPIC_KEY = 'luna-bootcamp-topic-v1';
const HARD_SKILL_TOPIC_DEFAULT = 'SOP Bad Ticket, 360 Diagnosis, Root Cause Analysis, Stuck Order, studi kasus, dan praktik penanganan.';
let hardSkillTopicValue;
let hardSkillTopicDraft;
let hardSkillTopicEditing = false;
function hardSkillReadTopic() {
 if (hardSkillTopicValue === undefined) {
  try { hardSkillTopicValue = localStorage.getItem(HARD_SKILL_TOPIC_KEY) ?? HARD_SKILL_TOPIC_DEFAULT; }
  catch { hardSkillTopicValue = HARD_SKILL_TOPIC_DEFAULT; }
 }
 return hardSkillTopicValue;
}
function hardSkillSaveTopic(value) {
 hardSkillTopicValue = value.trim();
 hardSkillTopicDraft = undefined;
 hardSkillTopicEditing = false;
 try { localStorage.setItem(HARD_SKILL_TOPIC_KEY,hardSkillTopicValue); return true; }
 catch { return false; }
}
function hardSkillTopicEditor() {
 const value = hardSkillReadTopic();
 return `<div class="hard-skill-topic" data-bootcamp-topic>
  <div class="hard-skill-topic-heading"><strong>${hardSkillIconLabel('Materi',HARD_SKILL_BOOK_ICON)}</strong><small>Catatan manual · dapat diedit</small></div>
  <p class="hard-skill-topic-value">${value ? el(value) : '<span>Belum diisi</span>'}</p>
  <details data-topic-editor ${hardSkillTopicEditing?'open':''}><summary>Edit materi</summary>
   <form data-topic-form><label>Materi<textarea name="topic" rows="4" maxlength="3000" placeholder="Tulis materi bootcamp; boleh dikosongkan.">${el(hardSkillTopicDraft ?? value)}</textarea></label>
    <p>Berlaku untuk kartu Bootcamp Bad Ticket pada semua filter. Tersimpan di browser ini.</p>
    <div class="hard-skill-topic-actions"><button type="submit" class="btn small">Simpan</button><button type="button" class="btn small" data-topic-cancel>Batal</button></div>
   </form>
  </details>
 </div>`;
}

function hardSkillTrainingHighlights(report) {
 const {totals,methods,trainingBreakdowns} = report;
 const cards = [
  {label:'Sesi',value:totals.sessions,split:`<span><b>${hardSkillNumber.format(methods.Offline.sessions)}</b> Offline</span><span><b>${hardSkillNumber.format(methods.Online.sessions)}</b> Online</span>`,icon:'M12 6v6l4 2M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z'},
  {label:'Peserta Offline + Online',value:totals.participants,detail:`${hardSkillNumber.format(totals.attendance)} kehadiran`,icon:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.87M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-1a4 4 0 0 0-2.5-7.72'},
  {label:'Peserta Bootcamp · Offline',value:trainingBreakdowns.bootcamp.participants,detail:`${hardSkillNumber.format(trainingBreakdowns.bootcamp.attendance)} kehadiran · ${hardSkillNumber.format(trainingBreakdowns.bootcamp.sessions)} sesi`,icon:HARD_SKILL_OFFLINE_ICON},
  {label:'Peserta Refreshment · Online',value:trainingBreakdowns.refreshment.participants,detail:`${hardSkillNumber.format(trainingBreakdowns.refreshment.attendance)} kehadiran · ${hardSkillNumber.format(trainingBreakdowns.refreshment.sessions)} sesi`,icon:HARD_SKILL_ONLINE_ICON},
 ];
 return `<section class="hard-skill-training-highlights" aria-label="Ringkasan Performance Training">
  ${cards.map(card=>`<article class="hard-skill-training-highlight">
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${card.icon}"/></svg>
   <div>${card.split ? `<strong>${hardSkillNumber.format(card.value)}</strong><span>${el(card.label)}</span><div class="hard-skill-session-split">${card.split}</div>` : `<strong>${hardSkillNumber.format(card.value)}</strong><span>${el(card.label)}</span><small>${el(card.detail)}</small>`}</div>
  </article>`).join('')}
  <p class="hard-skill-training-highlights-note">Peserta Offline + Online dihitung per orang; yang ikut kedua metode dihitung sekali pada gabungannya. Kehadiran dihitung setiap kali mengikuti sesi.</p>
 </section>`;
}

function hardSkillTrainingSummary({bootcamp,refreshment,contactCenter,callCenter,eCare},channel,prior,kpisHtml='') {
 const national = ctp==='All CTPs';
 const groupPanel = (title,channel,body,icon=HARD_SKILL_ONLINE_ICON)=>`<section class="hard-skill-summary-panel" data-report-channel="${el(channel)}">
  <header><span class="hard-skill-summary-icon">${dashboardChannelIcon(icon)}</span><h4>${el(title)}</h4><span class="hard-skill-method-badge">${icon===HARD_SKILL_OFFLINE_ICON?'Offline':'Online'}</span></header><div class="hard-skill-summary-body">${body}</div>
 </section>`;
 const priorEntry = (groups,key,value)=>groups ? groups.find(group=>group[key]===value) || {} : null;
 const locations = (groups,prefix,filters,priorLocations)=>`<div class="hard-skill-summary-items">${groups.map((group,index)=>
  hardSkillBreakdownButton(`hard-skill-${prefix}-${index}`,{...group,label:hardSkillSiteLabel(group.label)},
   {...filters,place:group.key},{previous:priorEntry(priorLocations,'key',group.key),preferParticipants:national,
    icon:HARD_SKILL_LOCATION_ICON})).join('')}</div>`;
 const fact = (label,description,icon)=>`<p class="hard-skill-summary-fact"><strong>${hardSkillIconLabel(label,icon)}</strong> ${el(description)}</p>`;
 const emptyEntry = (label,icon)=>`<div class="hard-skill-summary-program"><strong>${hardSkillIconLabel(label,icon)}</strong><span>Belum ada sesi dalam filter</span></div>`;
 if (national) {
  const areas = ['Area 1','Area 2','Area 3','Area 4'];
  const buildingIcon = DASH_CHANNELS.find(item=>item.label==='GraPARI').icon;
  const supportIcon = DASH_CHANNELS.find(item=>item.label==='Call Center').icon;
  const activeAreas = bootcamp.locations.filter(group => group.participants || group.attendance);
  const offline = groupPanel('Bootcamp Hard Skill',channel,
   `<div class="hard-skill-summary-items">${activeAreas.length ? activeAreas.map((group,index)=>
    hardSkillBreakdownButton(`hard-skill-bootcamp-${index}`,group,
     {method:'Offline',channels:[group.channel],place:group.key},
     {previous:priorEntry(prior?.bootcamp.locations,'label',group.label),preferParticipants:true,icon:DASH_CHANNELS.find(item=>item.label===group.channel)?.icon || buildingIcon})
   ).join('') : emptyEntry('Lokasi',buildingIcon)}</div>
   <div class="hard-skill-summary-facts">
    ${fact('Fungsi Kerja',bootcamp.roles.map(({label,participants})=>`${label} [${hardSkillNumber.format(participants)}]`).join(' · ') || 'Belum ada data',DASHBOARD_CSR_ICON_PATH)}
   </div>`+
   (bootcamp.materials.some(({label})=>label==='Bad Ticket')?
    hardSkillTopicEditor():''),
   HARD_SKILL_OFFLINE_ICON);
  const online = groupPanel('Refreshment Training',channel,
   `<div class="hard-skill-summary-programs">${[['Bad Ticket','Bad Ticket',HARD_SKILL_TICKET_ICON],['ACS iBooster','Aplikasi ACS',HARD_SKILL_ONLINE_ICON]].map(([material,label,icon],index)=>{
    const group = refreshment.materials.find(item=>item.label===material);
    return group ? hardSkillBreakdownButton(`hard-skill-online-${index}`,{...group,label},{method:'Online',material},{
     note:hardSkillDateCoverage(group.dates),previous:priorEntry(prior?.refreshment.materials,'label',material),preferParticipants:true,icon,channels:group.channels})
     : emptyEntry(label,icon);
   }).join('')}</div>`);
  return `<div class="hard-skill-training-summary">${offline}${online}</div>`;
 }
 const offline = bootcamp.attendance ? groupPanel('Bootcamp Hard Skill',channel,
  locations(bootcamp.locations,'bootcamp',{method:'Offline',channels:[channel]},prior?.bootcamp.locations)+
  fact('Peserta per fungsi',bootcamp.roles.map(({label,participants})=>`${label} (${hardSkillNumber.format(participants)})`).join(' · '),DASHBOARD_CSR_ICON_PATH)+
  (bootcamp.materials.some(({label})=>label==='Bad Ticket') ?
   hardSkillTopicEditor() : ''),
  HARD_SKILL_OFFLINE_ICON
 ) : '';
 const singleContact = channel==='Call Center' ? callCenter : channel==='E-Care' ? eCare : null;
 const materials = refreshment.materials.filter(group=>!singleContact || group.label!=='Bad Ticket');
 const online = materials.length ?
  groupPanel(singleContact?'Refreshment · Materi Lain':'Refreshment Training',channel,`<div class="hard-skill-summary-programs">${materials.map((group,index)=>
   hardSkillBreakdownButton(`hard-skill-online-${index}`,group,{method:'Online',material:group.label},
    {note:hardSkillDateCoverage(group.dates),previous:priorEntry(prior?.refreshment.materials,'label',group.label),icon:group.label==='Bad Ticket'?HARD_SKILL_TICKET_ICON:HARD_SKILL_ONLINE_ICON})).join('')}
   ${!singleContact && refreshment.contact.attendance?`<div class="hard-skill-summary-program"><strong>Contact Center &amp; E-Care</strong>
    <span>${hardSkillCount(refreshment.contact.attendance,'kehadiran')} dalam rekap Online · ${hardSkillCount(refreshment.contact.participants,'peserta')}</span>
    <small>${el(refreshment.contact.locations.map(group=>`${hardSkillSiteLabel(group.label)} ${hardSkillCount(group.attendance,'kehadiran')}`).join(' · '))}</small></div>`:''}
   </div>`) : '';
 const contact = singleContact || contactCenter;
 const priorContact = !singleContact ? prior?.contactCenter : channel==='E-Care' ? prior?.eCare : prior?.callCenter;
 const contactChannel = channel==='E-Care'?'E-Care':'Call Center';
 const contactTitle = channel==='E-Care'?'Refreshment · E-Care':channel==='Call Center'?'Refreshment · Call Center':'Refreshment · Contact Center';
 const contactPanel = contact.attendance?groupPanel(contactTitle,contactChannel,
  locations(contact.locations,'contact',{method:'Online',channels:singleContact?[channel]:['Call Center','E-Care'],material:'Bad Ticket'},priorContact?.locations)+
  fact('Total peserta',`${hardSkillCount(contact.participants,'peserta')} · ${hardSkillCount(contact.attendance,'kehadiran')}`,DASHBOARD_CSR_ICON_PATH)+fact('Materi','Bad Ticket',HARD_SKILL_TICKET_ICON)):'';
 const panels = singleContact ? [contactPanel,online].filter(Boolean) : [offline,online,contactPanel].filter(Boolean);
 if (singleContact && kpisHtml && contactPanel) {
  return `<div class="hard-skill-national-top">${kpisHtml}${contactPanel}</div>${online?`<div class="hard-skill-training-summary">${online}</div>`:''}`;
 }
 return (kpisHtml || '') + (panels.length?`<div class="hard-skill-training-summary">${panels.join('')}</div>`:'');
}

function hardSkillDetails(report) {
 const {bucket,breakdown} = hardSkillSelection;
 const selected = breakdown ? JSON.parse(breakdown) : {};
 const rows = report.details.filter(row=>(!bucket || row.date.slice(0,7)===bucket) &&
  (hardSkillMethodFilter==='all' || row.method===hardSkillMethodFilter) &&
  (!selected.place || row.place===selected.place) && (!selected.method || row.method===selected.method) &&
  (!selected.material || row.material===selected.material) && (!selected.channels || selected.channels.includes(row.channel)));
 const label = [bucket?hardSkillMonthLabel(bucket):'',hardSkillMethodFilter!=='all'?hardSkillMethodFilter:'',selected.label].filter(Boolean).join(' · ');
 const count = rows.reduce((total,row)=>total+row.attendance,0);
 const methodTabs = [['all','Semua Metode'],['Offline','Bootcamp Offline'],['Online','Refreshment Online']].map(([key,text])=>
  `<button type="button" class="hard-skill-method-pill${hardSkillMethodFilter===key?' is-active':''}" data-hard-skill-method="${key}" aria-pressed="${hardSkillMethodFilter===key}">${text}</button>`).join('');
 const columns = [
  ['Tanggal',row=>hardSkillDateFormat.format(hardSkillDate(row.date))],['Batch',row=>row.batch],['Materi',row=>row.title || row.material],
  ['Metode',row=>row.method],['Fungsi kerja',row=>row.function],['Area/Site',row=>row.placeLabel],
  ...(rows.some(row=>row.region)?[['Regional',row=>row.region]]:[]),...(rows.some(row=>row.unit)?[['Unit',row=>row.unit]]:[]),
  ['Kehadiran',row=>hardSkillNumber.format(row.attendance)],
 ];
 return `<details class="hard-skill-evaluation" id="hard-skill-session-details" data-hard-skill-details${hardSkillSessionsOpen?' open':''}>
  <summary id="hard-skill-detail-summary">Rincian sesi · ${label?`${el(label)} · `:''}${hardSkillCount(count,'kehadiran')}</summary>
  <div class="hard-skill-session-toolbar" role="group" aria-label="Filter metode sesi">${methodTabs}</div>
  ${rows.length?`<div class="hard-skill-table-wrap" tabindex="0" role="region" aria-label="Tabel rincian sesi"><table class="hard-skill-table">
   <thead><tr>${columns.map(([name])=>`<th scope="col">${name}</th>`).join('')}</tr></thead>
   <tbody>${rows.map(row=>`<tr>${columns.map(([,read])=>`<td>${el(read(row) || '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:
   '<p class="hard-skill-empty">Data sesi belum tersedia untuk pilihan ini.</p>'}</details>`;
}

function hardSkillEvaluation() {
 const learning = dashboardLearningReport();
 const deepDive = dashboardTestDeepDive(learning?.training,learning?.testBreakdown);
 return deepDive ? `<section class="hard-skill-evaluation hard-skill-evaluation--deep-dive">${deepDive}</section>` : '';
}

const HARD_SKILL_VOC_SENTIMENT_LABELS = {
 positive: 'Positif',
 neutral: 'Saran / Netral',
 negative: 'Perlu Perhatian',
};

function hardSkillVocRowsHtml(voc) {
 const items = (voc?.items || []).filter(item =>
  (hardSkillVocSentiment === 'all' || item.sentiment === hardSkillVocSentiment) &&
  (!hardSkillVocConstructiveOnly || item.constructive)
 );
 if (!items.length) {
  return '<tr><td colspan="7">Tidak ada masukan peserta yang cocok dengan filter ini.</td></tr>';
 }
 return items.map(item => {
  const locationParts = [item.unit, item.region || item.area, item.channel].filter(Boolean);
  const text = item.comment || item.highlight || '—';
  const tags = item.topics?.length ? `<div class="hard-skill-voc-tags">${item.topics.map(t => `<span>${el(t)}</span>`).join('')}</div>` : '';
  return `<tr>
   <td>${el(item.date)}</td>
   <td>${el(item.method)}</td>
   <td>${el(locationParts.join(' · ') || 'Nasional')}</td>
   <td>${el(item.program || '—')}</td>
   <td class="is-num"><strong>${item.avgScore == null ? '—' : hardSkillScore.format(item.avgScore)}</strong></td>
   <td><span class="hard-skill-voc-badge is-${el(item.sentiment)}">${el(HARD_SKILL_VOC_SENTIMENT_LABELS[item.sentiment] || item.sentiment)}</span></td>
   <td class="hard-skill-voc-comment">${el(text)}${tags}</td>
  </tr>`;
 }).join('');
}

function hardSkillVocBreakdownRowsHtml(voc, showMoM) {
 const rows = voc?.byLevel?.[hardSkillVocLevel] || [];
 if (!rows.length) {
  return '<tr><td colspan="7">Belum ada data pada pengelompokan ini.</td></tr>';
 }
 return rows.map(row => {
  const total = row.responses || 1;
  const posPct = Math.round((row.positive / total) * 1000) / 10;
  const netPct = Math.round((row.neutral / total) * 1000) / 10;
  const negPct = Math.round((row.negative / total) * 1000) / 10;
  const mom = showMoM && Number.isFinite(row.avgScore) && Number.isFinite(row.priorAvgScore)
   ? hardSkillMovement(row.avgScore, row.priorAvgScore, 'pts')
   : '<span class="hard-skill-voc-muted">—</span>';
  return `<tr>
   <td><strong>${el(row.label)}</strong></td>
   <td class="is-num">${hardSkillNumber.format(row.responses)}</td>
   <td class="is-num"><strong>${Number.isFinite(row.avgScore) ? hardSkillScore.format(row.avgScore) : '—'}</strong></td>
   <td class="is-num"><span class="hard-skill-voc-num is-positive">${hardSkillNumber.format(row.positive)} <small>(${posPct}%)</small></span></td>
   <td class="is-num"><span class="hard-skill-voc-num is-neutral">${hardSkillNumber.format(row.neutral)} <small>(${netPct}%)</small></span></td>
   <td class="is-num"><span class="hard-skill-voc-num is-negative">${hardSkillNumber.format(row.negative)} <small>(${negPct}%)</small></span></td>
   <td><div class="hard-skill-voc-minibar" aria-hidden="true"><span style="width:${posPct}%;background:#1B4F8A"></span><span style="width:${netPct}%;background:#6B7280"></span><span style="width:${negPct}%;background:#C8202E"></span></div>${mom}</td>
  </tr>`;
 }).join('');
}

function hardSkillVocPieChartHtml(sentBuckets, total) {
 if (!total) return '';
 const r = 42, c = 2 * Math.PI * r;
 let offset = 0;
 const segments = sentBuckets.map(([, label, count, color]) => {
  const pct = count / total;
  const len = pct * c;
  const seg = count ? `<circle cx="56" cy="56" r="${r}" fill="none" stroke="${color}" stroke-width="22" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 56 56)"><title>${el(label)}: ${count} (${hardSkillShare(count, total)})</title></circle>` : '';
  offset += len;
  return seg;
 }).join('');
 return `<div class="hard-skill-voc-pie-wrap">
  <svg class="hard-skill-voc-pie" viewBox="0 0 112 112" role="img" aria-label="${sentBuckets.map(([, label, n]) => `${label} ${n}`).join(', ')}">
   <circle cx="56" cy="56" r="${r}" fill="none" stroke="#edf0f5" stroke-width="22"/>
   ${segments}
   <text x="56" y="53" text-anchor="middle" class="hard-skill-voc-pie-total">${hardSkillNumber.format(total)}</text>
   <text x="56" y="67" text-anchor="middle" class="hard-skill-voc-pie-sub">Respon</text>
  </svg>
  <ul class="hard-skill-voc-sentiment-list">
   ${sentBuckets.map(([, label, n, color]) => `<li>
    <span><i style="background:${color}"></i>${el(label)}</span>
    <strong>${hardSkillNumber.format(n)} <small>(${hardSkillShare(n, total)})</small></strong>
   </li>`).join('')}
  </ul>
 </div>`;
}

function hardSkillVocStarsHtml(score) {
 if (!Number.isFinite(score)) return '';
 const filled = Math.max(0, Math.min(5, Math.round(score)));
 return `<span class="hard-skill-voc-star-icons" aria-label="${filled} dari 5 bintang">${'★'.repeat(filled)}${'☆'.repeat(5 - filled)}</span>`;
}

function hardSkillVocRankTableHtml(rows, emptyText, scoreTone) {
 if (!rows?.length) return `<p class="hard-skill-empty">${el(emptyText)}</p>`;
 return `<table class="hard-skill-voc-rank-table">
  <thead><tr><th scope="col" class="is-no">No</th><th scope="col">Unit / Site</th><th scope="col" class="is-num">Responden</th><th scope="col" class="is-num">Skor</th></tr></thead>
  <tbody>${rows.map((u, idx) => `<tr>
   <td class="is-no">${idx + 1}</td>
   <td>${el(u.label)}</td>
   <td class="is-num">${hardSkillNumber.format(u.responses)}</td>
   <td class="is-num"><strong class="hard-skill-voc-score is-${scoreTone}">${hardSkillScore.format(u.avgScore)}</strong></td>
  </tr>`).join('')}</tbody>
 </table>`;
}

function hardSkillVocExamplesHtml(items, emptyText, tone) {
 if (!items?.length) return `<p class="hard-skill-empty">${el(emptyText)}</p>`;
 return `<ul class="hard-skill-voc-example-list">${items.map(item => {
  const loc = [item.unit, item.region || item.area, item.channel].filter(Boolean).join(' · ') || 'Nasional';
  const text = item.comment || item.highlight || '—';
  const score = Number.isFinite(item.avgScore) ? `${hardSkillScore.format(item.avgScore)} / 5` : '—';
  return `<li class="is-${tone}">
   <div class="hard-skill-voc-example-head"><strong>${el(loc)}</strong><span class="hard-skill-voc-badge is-${tone}">${el(score)}</span></div>
   <p>“${el(text)}”</p>
   <small>${el(item.date)}${item.method ? ` · ${el(item.method)}` : ''}</small>
  </li>`;
 }).join('')}</ul>`;
}

function hardSkillVocSection(voc, period, showMoM) {
 if (!voc) return '';
 const total = voc.responses || 0;
 const {averages = {}, sentiment = {}, topics = [], starDistribution = [], topUnits = [], bottomUnits = [], positiveExamples = [], negativeExamples = []} = voc;
 const fmtRating = value => Number.isFinite(value) ? hardSkillScore.format(value) : '—';
 const momHtml = showMoM && Number.isFinite(averages.overall) && Number.isFinite(voc.priorOverall)
  ? hardSkillMovement(averages.overall, voc.priorOverall, 'pts')
  : '';
 if (!total) {
  return `<section class="hard-skill-analytics hard-skill-voc" aria-labelledby="hard-skill-voc-title">
   <header><h4 id="hard-skill-voc-title">${hardSkillIconLabel('VOC Participants', HARD_SKILL_CHART_ICON)}</h4><p>${el(period)} · Belum ada respon survey pada cakupan ini.</p></header>
  </section>`;
 }
 const sentBuckets = [
  ['positive', 'Positif', sentiment.positive || 0, '#1B4F8A'],
  ['neutral', 'Saran / Netral', sentiment.neutral || 0, '#6B7280'],
  ['negative', 'Perlu Perhatian', sentiment.negative || 0, '#C8202E'],
 ];
 const maxTopic = Math.max(1, ...topics.map(t => t.count));
 const maxStar = Math.max(1, ...starDistribution.map(s => s.count));
 const vocIcons = [
  '<path d="M12 3l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6L3.3 9.4l6-.9z"/>',
  '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21zM4 5.5V21"/>',
  '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  '<path d="M9 12l2 2 4-4"/><rect x="3" y="4" width="18" height="16" rx="2"/>',
 ];
 const ratingCards = [
  ['Skor Keseluruhan', averages.overall, `${hardSkillNumber.format(total)} responden (${voc.onlineResponses || 0} Online · ${voc.offlineResponses || 0} Offline)`, momHtml, hardSkillVocStarsHtml(averages.overall)],
  ['Materi Training', averages.material, 'Penilaian materi keseluruhan', '', ''],
  ['Narasumber', averages.speaker, 'Penyampaian oleh narasumber', '', ''],
  ['Manfaat Kerja', averages.usefulness, 'Dukungan pekerjaan sehari-hari', '', ''],
 ];
 return `<section class="hard-skill-analytics hard-skill-voc" aria-labelledby="hard-skill-voc-title">
  <header class="hard-skill-voc-header">
   <div>
    <h4 id="hard-skill-voc-title">${hardSkillIconLabel('VOC Participants', HARD_SKILL_CHART_ICON)}</h4>
    <p>${el(period)} · ${hardSkillNumber.format(total)} responden survey peserta</p>
   </div>
   <div class="hard-skill-voc-summary-pills">
    <span class="hard-skill-voc-badge is-positive">Positif ${hardSkillShare(sentiment.positive || 0, total)}</span>
    <span class="hard-skill-voc-badge is-neutral">Netral ${hardSkillShare(sentiment.neutral || 0, total)}</span>
    <span class="hard-skill-voc-badge is-negative">Negatif ${hardSkillShare(sentiment.negative || 0, total)}</span>
   </div>
  </header>
  <div class="hard-skill-kpis">${ratingCards.map(([label, val, note, mom, stars], idx) => `<article class="hard-skill-kpi">
   <h4><svg class="hard-skill-kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${vocIcons[idx]}</svg>${el(label)}</h4>
   <div class="hard-skill-kpi-measure"><strong>${fmtRating(val)} <span>/5</span></strong>${stars}${mom}</div>
   <p class="hard-skill-kpi-note">${el(note)}</p>
  </article>`).join('')}</div>
  <div class="hard-skill-analytics-grid hard-skill-voc-two-col">
   <article class="hard-skill-panel hard-skill-analytics-card">
    <header><h5>${hardSkillIconLabel('Sentimen Peserta', HARD_SKILL_CHART_ICON)}</h5><p>Gabungan rating kepuasan (1–5) dan isi komentar</p></header>
    <div class="hard-skill-voc-card-body">
     ${hardSkillVocPieChartHtml(sentBuckets, total)}
    </div>
   </article>
   <article class="hard-skill-panel hard-skill-analytics-card">
    <header><h5>${hardSkillIconLabel('Distribusi Rating (1–5)', HARD_SKILL_CHART_ICON)}</h5><p>Sebaran skor rata-rata peserta</p></header>
    <div class="hard-skill-voc-card-body">
     <div class="hard-skill-voc-stars">${starDistribution.map(s => `<div class="hard-skill-voc-star-row">
      <span>${s.star} ★</span>
      <div class="hard-skill-voc-star-track"><span style="width:${100 * s.count / maxStar}%"></span></div>
      <strong>${hardSkillNumber.format(s.count)} <small>(${hardSkillShare(s.count, total)})</small></strong>
     </div>`).join('')}</div>
    </div>
   </article>
  </div>
  <div class="hard-skill-analytics-grid hard-skill-voc-two-col hard-skill-voc-ranks-grid">
   <article class="hard-skill-panel hard-skill-analytics-card hard-skill-voc-rank-card is-top">
    <header><h5>${hardSkillIconLabel('Top 5 Unit / Site', HARD_SKILL_CHART_ICON)}</h5><p>Skor rata-rata tertinggi pada cakupan ini</p></header>
    <div class="hard-skill-voc-card-body hard-skill-voc-card-body--table">
     ${hardSkillVocRankTableHtml(topUnits, 'Belum ada data unit/site.', 'positive')}
    </div>
   </article>
   <article class="hard-skill-panel hard-skill-analytics-card hard-skill-voc-rank-card is-bottom">
    <header><h5>${hardSkillIconLabel('Bottom 5 Unit / Site', HARD_SKILL_LOCATION_ICON)}</h5><p>Skor rata-rata terendah untuk prioritas tindak lanjut</p></header>
    <div class="hard-skill-voc-card-body hard-skill-voc-card-body--table">
     ${hardSkillVocRankTableHtml(bottomUnits, 'Belum ada data unit/site.', 'negative')}
    </div>
   </article>
  </div>
  <article class="hard-skill-panel hard-skill-analytics-card hard-skill-voc-breakdown">
   <header class="hard-skill-voc-breakdown-head">
    <div><h5>${hardSkillIconLabel('Sentimen per CTP, Area, Region & Site', HARD_SKILL_CHART_ICON)}</h5><p>Jumlah sentimen peserta beserta pergerakan MoM skor</p></div>
    <div class="hard-skill-voc-pills" role="group" aria-label="Level pengelompokan VOC">
     ${[['ctp', 'Per CTP'], ['area', 'Per Area'], ['region', 'Per Region'], ['site', 'Per Site / Unit']].map(([key, label]) =>
      `<button type="button" class="hard-skill-voc-pill${hardSkillVocLevel === key ? ' is-active' : ''}" data-hard-skill-voc-level="${key}" aria-pressed="${hardSkillVocLevel === key}">${el(label)}</button>`
     ).join('')}
    </div>
   </header>
   <div class="hard-skill-voc-card-body hard-skill-voc-card-body--table">
    <div class="hard-skill-analytics-table-wrap">
     <table class="hard-skill-analytics-table" aria-label="Sentimen VOC per CTP, Area, Region, dan Site">
      <thead><tr><th scope="col">Kelompok</th><th scope="col" class="is-num">Responden</th><th scope="col" class="is-num">Skor</th><th scope="col" class="is-num">Positif</th><th scope="col" class="is-num">Netral</th><th scope="col" class="is-num">Negatif</th><th scope="col">Proporsi &amp; MoM</th></tr></thead>
      <tbody data-hard-skill-voc-level-tbody>${hardSkillVocBreakdownRowsHtml(voc, showMoM)}</tbody>
     </table>
    </div>
   </div>
  </article>
  <div class="hard-skill-analytics-grid hard-skill-voc-two-col hard-skill-voc-examples">
   <article class="hard-skill-panel hard-skill-analytics-card">
    <header><h5>${hardSkillIconLabel('Contoh VOC Positif', HARD_SKILL_CHART_ICON)}</h5><p>Apresiasi &amp; insight positif peserta</p></header>
    <div class="hard-skill-voc-card-body">
     ${hardSkillVocExamplesHtml(positiveExamples, 'Belum ada contoh VOC positif pada periode ini.', 'positive')}
    </div>
   </article>
   <article class="hard-skill-panel hard-skill-analytics-card">
    <header><h5>${hardSkillIconLabel('Contoh VOC Negatif / Perlu Perhatian', HARD_SKILL_TICKET_ICON)}</h5><p>Masukan kritis untuk perbaikan training berikutnya</p></header>
    <div class="hard-skill-voc-card-body">
     ${hardSkillVocExamplesHtml(negativeExamples, 'Tidak ada VOC negatif pada periode ini.', 'negative')}
    </div>
   </article>
  </div>
  <article class="hard-skill-panel hard-skill-analytics-card" style="margin-top:14px">
   <header><h5>${hardSkillIconLabel('Top Tema Masukan (VOC)', HARD_SKILL_TICKET_ICON)}</h5><p>Topik perbaikan yang paling sering muncul</p></header>
   <div class="hard-skill-voc-card-body">
    ${topics.length ? hardSkillReportBars(topics.map(t => ({label: t.topic, count: t.count})), maxTopic, 'masukan')
     : '<p class="hard-skill-empty">Belum ada tema masukan spesifik pada periode ini.</p>'}
   </div>
  </article>
  <details class="hard-skill-national-details hard-skill-voc-details" open>
   <summary>Daftar Masukan Peserta <span>${hardSkillNumber.format((voc.items || []).length)} entri</span></summary>
   <div class="hard-skill-national-details-body">
    <div class="hard-skill-voc-filters">
     <div class="hard-skill-voc-pills" role="group" aria-label="Filter sentimen VOC">
      ${[['all', 'Semua'], ['negative', 'Perlu Perhatian'], ['neutral', 'Saran / Netral'], ['positive', 'Positif']].map(([key, label]) =>
       `<button type="button" class="hard-skill-voc-pill${hardSkillVocSentiment === key ? ' is-active' : ''}" data-hard-skill-voc-sentiment="${key}" aria-pressed="${hardSkillVocSentiment === key}">${el(label)}</button>`
      ).join('')}
     </div>
     <label class="hard-skill-voc-check">
      <input type="checkbox" data-hard-skill-voc-constructive ${hardSkillVocConstructiveOnly ? 'checked' : ''}>
      Hanya masukan konstruktif
     </label>
    </div>
    <div class="hard-skill-analytics-table-wrap">
     <table class="hard-skill-analytics-table hard-skill-voc-table" aria-label="Daftar VOC peserta training">
      <thead><tr><th scope="col">Tanggal</th><th scope="col">Metode</th><th scope="col">Lokasi / Unit</th><th scope="col">Materi</th><th scope="col">Skor</th><th scope="col">Sentimen</th><th scope="col">Masukan / VOC</th></tr></thead>
      <tbody data-hard-skill-voc-tbody>${hardSkillVocRowsHtml(voc)}</tbody>
     </table>
    </div>
   </div>
  </details>
 </section>`;
}

function hardSkillReportBars(rows,max,unit,format=hardSkillNumber) {
 return `<ul class="hard-skill-report-bars">${rows.map(({label,count})=>`<li>
  <span>${el(label)}</span><strong>${count==null?'Belum ada data':`${format.format(count)} ${unit}`}</strong>
  ${count!=null?`<span class="hard-skill-area-track" aria-hidden="true"><i style="--width:${100*count/max}%"></i></span>`:''}
 </li>`).join('')}</ul>`;
}

function hardSkillTicketCount(count,prior,unit,comparison,scopeDiffers=false) {
 const current = hardSkillCount(count,unit);
 if (!comparison) return `<strong>${current}</strong>`;
 const currentMonth = el(hardSkillMonthLabel(comparison.current));
 const previousMonth = el(hardSkillMonthLabel(comparison.previous));
 return `<span class="hard-skill-ticket-comparison">${prior==null
  ? `<strong>${currentMonth} ${current}</strong><small>${scopeDiffers?'Cakupan Fixed dan Mobile berbeda dari '+previousMonth:'Data pembanding '+previousMonth+' belum tersedia'}</small>`
  : `<span>${previousMonth} ${hardSkillCount(prior,unit)}</span><span aria-hidden="true">→</span>
     <strong>${currentMonth} ${current}</strong>${hardSkillMovement(count,prior,unit,{lowerIsBetter:true})}`}</span>`;
}

const hardSkillSiteAgentDrills = new Map();

function hardSkillTicketService({name,count,prior,sites=[],source,symptoms=[],agents=[]},months,comparison,channelKey='') {
 const topSymptom = symptoms[0];
 const showMoM = Boolean(comparison && months.length===1);
 const chartMonths = showMoM ? [comparison.previous,...months] : months;
 const valueAt = (site,month,index)=>showMoM && index===0 ? site.prior : site.months.find(entry=>entry.month===month)?.count ?? 0;
 const largestCount = Math.max(1,...sites.flatMap(site=>chartMonths.map((month,index)=>valueAt(site,month,index) ?? 0)));
 const monthlyGroups = chartMonths.map((month,index)=> {
  const label = hardSkillMonthLabel(month);
  return `<div class="hard-skill-ticket-month">
   <div class="hard-skill-ticket-month-bars">${sites.map(site=>{
    const raw = valueAt(site,month,index);
    const value = Number.isFinite(raw) ? raw : 0;
    const tip = Number.isFinite(raw) ? hardSkillCount(raw,'tiket') : 'Data belum tersedia';
    return `<div class="hard-skill-ticket-column" data-site="${site.key}" style="--ticket-height:${100*value/largestCount}%" title="${el(label+' · '+site.label)} · ${tip}">
     <b>${Number.isFinite(raw)?hardSkillNumber.format(raw):'—'}</b><i></i>
    </div>`;
   }).join('')}</div><small>${el(label)}</small>
  </div>`;
 }).join('');
 const drillKey = `${channelKey}:${name}`;
 const drill = hardSkillSiteAgentDrills.get(drillKey) || {};
 const selectedSite = drill.site || '';
 const siteSort = drill.sort==='asc' ? 'asc' : 'desc';
 const siteAgents = selectedSite ? agents
  .filter(row=>(row.site || row.location)===selectedSite)
  .sort((a,b)=>(siteSort==='asc'?a.count-b.count:b.count-a.count) || a.label.localeCompare(b.label,'id-ID')) : [];
 const agentList = selectedSite ? `<div class="hard-skill-gra-agent-list">
  <div class="hard-skill-gra-agent-head">
   <strong>Agen · ${el(selectedSite)} (${hardSkillNumber.format(siteAgents.length)})</strong>
   <div>
    <button type="button" class="hard-skill-gra-link" data-hard-skill-site-sort="${el(drillKey)}">${siteSort==='asc'?'Terkecil → Terbesar ↑':'Terbesar → Terkecil ↓'}</button>
    <button type="button" class="hard-skill-gra-link" data-hard-skill-site-agent="${el(selectedSite)}" data-hard-skill-site-key="${el(drillKey)}">Tutup ✕</button>
   </div>
  </div>
  ${siteAgents.length?`<div class="hard-skill-slide-table-wrap" tabindex="0"><table class="hard-skill-slide-table">
   <thead><tr><th scope="col">No</th><th scope="col">Nama</th><th scope="col">Tiket</th></tr></thead>
   <tbody>${siteAgents.map((row,index)=>`<tr><td>${index+1}</td><th scope="row">${el(row.label)}</th><td>${hardSkillNumber.format(row.count)}</td></tr>`).join('')}</tbody>
  </table></div>`:'<p class="hard-skill-slide-empty">Belum ada data nama agen untuk site ini.</p>'}
 </div>` : '';
 return `<section class="hard-skill-ticket-service" data-hard-skill-service-card="${el(drillKey)}">
  <header><div><h6>Bad Ticket ${el(name)}</h6>${source? `<small>${el(source)}</small>`:''}</div>
   ${count!=null ? hardSkillTicketCount(count,prior,'tiket',comparison) : ''}</header>
  ${sites.length ? `<div class="hard-skill-ticket-service-body">
   <div class="hard-skill-ticket-chart" aria-hidden="true">
    <div class="hard-skill-ticket-key">${sites.map(({key,label})=>`<span data-site="${key}">${el(label)}</span>`).join('')}</div>
    <div class="hard-skill-ticket-months" style="--ticket-months:${chartMonths.length}">${monthlyGroups}</div>
   </div>
   <div class="hard-skill-ticket-site-detail">
    <div class="hard-skill-ticket-site-cards">${sites.map(({key,label,count:siteTotal,prior:sitePrior,months:siteMonths})=>{
     const siteMoM = comparison && Number.isFinite(sitePrior) ? hardSkillMovement(siteTotal,sitePrior,'tiket',{lowerIsBetter:true,compact:true}) : '';
     const isSelected = selectedSite===label;
     const cardBody = `<h6>${el(label)}</h6><p><strong>${hardSkillCount(siteTotal,'tiket')}</strong>${sites.length>1?` · ${hardSkillShare(siteTotal,count)}`:''}${siteMoM?` ${siteMoM}`:''}</p>
      ${showMoM?`<dl><div><dt>${el(hardSkillMonthLabel(comparison.previous))}</dt><dd>${Number.isFinite(sitePrior)?hardSkillNumber.format(sitePrior):'—'}</dd></div><div><dt>${el(hardSkillMonthLabel(months[0]))}</dt><dd>${hardSkillNumber.format(siteTotal)}</dd></div></dl>`
       :siteMonths.length>1?`<dl>${siteMonths.map(({month,count})=>`<div><dt>${el(hardSkillMonthLabel(month))}</dt><dd>${hardSkillNumber.format(count)}</dd></div>`).join('')}</dl>`:''}
      ${agents.length?'<small class="hard-skill-site-click-hint">Klik untuk lihat agen</small>':''}`;
     return agents.length
      ? `<button type="button" class="hard-skill-ticket-site-btn" data-site="${key}" data-hard-skill-site-agent="${el(label)}" data-hard-skill-site-key="${el(drillKey)}" aria-pressed="${isSelected}">${cardBody}</button>`
      : `<article data-site="${key}">${cardBody}</article>`;
    }).join('')}</div>
    ${agentList}
    <dl class="hard-skill-ticket-facts">
     <div><dt>KIP Symptom teratas</dt><dd>${topSymptom?`${el(topSymptom.label)} · ${hardSkillCount(topSymptom.count,'tiket')}`:'—'}</dd></div>
    </dl>
   </div>
  </div>` : `<p class="hard-skill-slide-empty">${count==null?'Data belum tersedia untuk filter ini.':'Tidak ada tiket di lokasi ini.'}</p>`}
 </section>`;
}

function hardSkillTicketPerformance({services=[]}={},comparison,channelKey='') {
 return `<section class="hard-skill-ticket-performance">
  ${['Fixed','Mobile'].map(name=>{
   const service = services.find(item=>item.name===name) || {name};
   return hardSkillTicketService(service,service.months || [],comparison,channelKey);
  }).join('')}
 </section>`;
}

function hardSkillTicketAgentRanking({agents,agentsAfterTraining,agentCoverage}) {
 if (!agents) return '';
 const heading = 'Top 5 Agen dengan Bad Ticket';
 return `<section class="hard-skill-ticket-wide hard-skill-ticket-agent-ranking">
  <h5>${agentsAfterTraining?heading+' Setelah Training':'Bad Ticket Setelah Training'}</h5>
  ${agentCoverage?.withSiad?`<p>Dari <strong>${hardSkillCount(agentCoverage.withSiad,'temuan tiket dengan SIAD')}</strong>,
   ${hardSkillCount(agentCoverage.matched,'temuan tiket')} bisa dicocokkan ke peserta dan punya tanggal pembuatan yang terbaca.
   <strong>${hardSkillCount(agentCoverage.afterTraining,'temuan tiket')}</strong> dibuat setelah kehadiran pertama di training Bad Ticket pada kanal yang sama.</p>`:''}
  ${agentsAfterTraining?'':'<p>Belum ada tiket yang terverifikasi terjadi setelah training untuk filter ini.</p>'}
  ${agents.length?`${agentsAfterTraining?'':`<h5>${heading} · Semua Agen Tercatat</h5>`}
   <div class="hard-skill-table-wrap"><table class="hard-skill-table" aria-label="${heading}${agentsAfterTraining?' Setelah Training':''}">
    <thead><tr><th scope="col">Agen</th><th scope="col">Unit / Site</th><th scope="col">Jumlah Bad Ticket</th></tr></thead>
    <tbody>${agents.map(({label,location,count})=>`<tr><td>${el(label)}</td><td>${el(location || 'Belum tercatat')}</td>
     <td>${hardSkillNumber.format(count)}</td></tr>`).join('')}</tbody>
   </table></div>`:''}
 </section>`;
}

const hardSkillPptPeriod = 'Referensi PPT · Agustus–Oktober 2026';
const hardSkillWorkbookSource = 'Workbook Bad Ticket';

function hardSkillMobileCoverage(report) {
 const cutoff = report?.mobileTicketThrough;
 return cutoff ? `<p>Tanggal tiket Mobile terakhir di workbook · ${el(hardSkillDateFormat.format(hardSkillDate(cutoff)))}</p>` : '';
}

function hardSkillSlideDisclosure(id,title,subline,body) {
 return `<details class="hard-skill-slide" data-hard-skill-ticket="${id}"${hardSkillTicketOpen.has(id)?' open':''}>
  <summary id="hard-skill-slide-${id}"><span><strong>${el(title)}</strong><small>${el(subline)}</small></span></summary>
  <div class="hard-skill-slide-body">${body}</div></details>`;
}

const hardSkillSlideValue = value => value==null?'—':value?.html || (typeof value==='number'?hardSkillNumber.format(value):el(value));

function hardSkillSlideTable(title,headers,rows,{source='',alignRows=false,emptyText='Data belum tersedia untuk filter ini.'}={}) {
 const tableRole = name=>alignRows?` role="${name}"`:'';
 return `<section class="hard-skill-slide-card"${alignRows?' data-aligned-ranks':''}><header><h5>${el(title)}</h5>${source?`<small>${el(source)}</small>`:''}</header>
  ${rows.length?`<div class="hard-skill-slide-table-wrap" tabindex="0" role="region" aria-label="${el(title)}"><table class="hard-skill-slide-table"${tableRole('table')}>
   <thead${tableRole('rowgroup')}><tr${tableRole('row')}>${headers.map(label=>`<th scope="col"${tableRole('columnheader')}>${el(label)}</th>`).join('')}</tr></thead>
   <tbody${tableRole('rowgroup')}>${rows.map(row=>`<tr${tableRole('row')}><th scope="row"${tableRole('rowheader')}>${hardSkillSlideValue(row[0])}</th>
    ${row.slice(1).map(value=>`<td${tableRole('cell')}>${hardSkillSlideValue(value)}</td>`).join('')}</tr>`).join('')}</tbody>
   </table></div>`:`<p class="hard-skill-slide-empty">${el(emptyText)}</p>`}</section>`;
}

function hardSkillSitePerformanceNotes(ticket,comparison) {
 if (!ticket) return '';
 const services = ticket.performance?.services || [];
 const leader = ticket.locations?.[0];
 const category = ticket.categoryMonths?.[0] || ticket.categories?.[0];
 const increases = comparison ? services.filter(({prior,count})=>prior!=null && count>prior) : [];
 const tierThree = ticket.tiers?.[0]?.slice(3).reduce((total,count)=>total+(count || 0),0);
 const summaryItems = [
  ...services.filter(s=>s.count!=null).map(({name,count})=>({
   icon:HARD_SKILL_TICKET_ICON,
   label:`Bad Ticket ${name}`,
   text:`Mencatat ${hardSkillCount(count,'tiket')} pada periode ini.`,
  })),
  leader?.count ? {
   icon:HARD_SKILL_LOCATION_ICON,
   label:'Site Tertinggi',
   text:`${leader.label} mencatat volume tertinggi (${hardSkillCount(leader.count,'tiket')}).`,
  } : null,
 ];
 const painItems = [
  ...increases.map(service=>({
   icon:HARD_SKILL_TICKET_ICON,
   label:`Kenaikan ${service.name}`,
   text:`Naik ${hardSkillCount(service.count-service.prior,'tiket')} dibanding bulan sebelumnya.`,
  })),
  category?.count ? {
   icon:HARD_SKILL_CHART_ICON,
   label:'Kategori Terbanyak',
   text:`${category.label} menjadi kategori terbanyak (${hardSkillCount(category.count,'tiket')}).`,
  } : null,
 ];
 const actionItems = [
  {
   icon:HARD_SKILL_ONLINE_ICON,
   label:'Fokus Refreshment',
   text:category?.count ? `Tinjau sampel tiket kategori ${category.label} untuk menentukan fokus refreshment.` : 'Tinjau sampel tiket pada site dengan volume tertinggi.',
  },
  ...(tierThree ? [{
   icon:HARD_SKILL_LOCATION_ICON,
   label:'Prioritas Tier 3',
   text:'Prioritaskan review berulang untuk agen di Tier 3.',
  }] : []),
  {
   icon:HARD_SKILL_CHART_ICON,
   label:'Monitoring Bulanan',
   text:'Pantau tren MoM Bad Ticket pada site terkait setelah sesi refreshment.',
  },
 ];
 if (!summaryItems.length && !painItems.length) return '';
 return hardSkillExecutiveCards(`Executive Training · ${ticket.channel}`,summaryItems,painItems,actionItems);
}

function hardSkillCategoryCount(label,period,count,categories=[]) {
 if (count==null || !categories.length) return count;
 return {html:`<button type="button" class="hard-skill-agent-count" data-hard-skill-category-popup aria-haspopup="dialog" aria-label="${el(`Rincian kategori ${label}, ${period}: ${count} tiket`)}">${hardSkillNumber.format(count)}</button>
  <template><header><div><h3>Rincian kategori Bad Ticket</h3><p>${el(label)} · ${el(period)}</p></div><button type="button" data-category-popup-close autofocus aria-label="Tutup rincian">✕</button></header>
  <dl>${categories.map(category=>`<div><dt>${el(category.label)}</dt><dd>${hardSkillNumber.format(category.count)}</dd></div>`).join('')}</dl>
  <footer>Total tiket <strong>${hardSkillNumber.format(count)}</strong></footer></template>`};
}

function hardSkillSitePerformance(ticket,period,comparison,inline=false) {
 const monthHeaders = ticket.months.map(({month})=>dashboardShortMonth(month));
 const headers = [...monthHeaders,'MoM'];
 const movement = row=>({html:hardSkillMovement(row.momCurrent,row.momPrior,'tiket',{lowerIsBetter:true,compact:true}) || '—'});
 const services = ['Fixed','Mobile'].map(name => ticket.rankingsByService?.find(row => row.name===name) || {name,categories:[],agents:[]});
 const agentCount = (row,month,count) => hardSkillCategoryCount(row.label,dashboardShortMonth(month),count,
  row.categoryMonths?.find(item=>item.month===month)?.categories || []);
 const categories = services.map(({name,categories=[]}) => hardSkillSlideTable(`Top 5 Kategori Bad Ticket ${name}`,['Kategori',...headers],
  categories.map(row=>[row.label,...row.months.map(month=>month.count),movement(row)]),
  {source:`Workbook Bad Ticket ${name}`,emptyText:`Belum ada kategori Bad Ticket ${name} pada periode ini.`})).join('');
 const agents = services.map(({name,agents=[]}) => hardSkillSlideTable(`Top 5 Agen Bad Ticket Terbanyak ${name}`,['Agen','Site',...headers],
  agents.map(row=>[row.label,row.location,...row.months.map(month=>agentCount(row,month.month,month.count)),movement(row)]),
  {source:`Klik jumlah tiket untuk melihat rincian kategori · ${name}`,emptyText:`Belum ada data agen dengan SIAD pada Bad Ticket ${name} untuk periode ini.`})).join('');
 if (inline) {
  return `<div class="hard-skill-inline-site-performance">
   <div class="hard-skill-site-performance">${hardSkillTicketPerformance(ticket.performance,comparison,ticket.channel)}</div>
   <div class="hard-skill-site-only-tables">${categories}${agents}</div>
  </div>`;
 }
 const id = ticket.channel==='Call Center' ? 'contact-performance' : 'ecare-performance';
 return hardSkillSlideDisclosure(id,`${ticket.channel} Bad Ticket Performance`,comparison?.label || period,`
  <div class="hard-skill-site-performance">${hardSkillTicketPerformance(ticket.performance,comparison,ticket.channel)}</div>
  <div class="hard-skill-site-only-tables">${categories}${agents}</div>`);
}

function hardSkillGrapariScope() {
 const filters = new URLSearchParams(localLearningQuery());
 const areas = filters.get('area') || filters.getAll('reportArea').filter(label=>label.startsWith('Area ')).join(', ');
 return [areas,area==='All Areas'?'':area,filters.get('region'),filters.get('unit')].filter(Boolean).join(' · ') || 'Nasional';
}

function hardSkillGrapariAreaChart(areas,months,group='area',comparison=null,selectedArea='') {
 if (!areas.length || !months.length) return '';
 const ordered = [...areas].sort((a,b)=>a.label.localeCompare(b.label,'id-ID',{numeric:true}));
 const showComparison = Boolean(comparison && months.length===1 && ordered.some(row=>Number.isFinite(row.prior)));
 const seriesMonths = showComparison ? [{month:comparison.previous,prior:true},...months.map(({month})=>({month}))] : months.map(({month})=>({month}));
 const valueFor = (row,entry)=>entry.prior ? row.prior : row.months.find(item=>item.month===entry.month)?.count;
 const largest = Math.max(1,...ordered.flatMap(row=>seriesMonths.map(entry=>valueFor(row,entry) ?? 0)));
 const groupWidth = Math.max(48,seriesMonths.length*22-3);
 return `<div class="hard-skill-gra-chart" role="region" aria-label="Grafik volume tiket per ${group}" tabindex="0">
  <ul class="hard-skill-gra-plot" style="--area-count:${ordered.length};--series-count:${seriesMonths.length};--group-width:${groupWidth}px">
   ${ordered.map(row=>{
    const current = row.months.find(item=>item.month===months[0].month)?.count;
    const mom = showComparison ? hardSkillMovement(current,row.prior,'tiket',{lowerIsBetter:true,compact:true}) : '';
    const active = selectedArea===row.label;
    const bars = `<ul class="hard-skill-gra-plot-bars">${seriesMonths.map(entry=>{
     const count = valueFor(row,entry) ?? 0;
     const label = `${hardSkillMonthLabel(entry.month)} · ${hardSkillCount(count,'tiket')}`;
     return `<li title="${el(label)}" aria-label="${el(label)}" style="--bar-height:${100*count/largest}%"><b>${hardSkillNumber.format(count)}</b><i aria-hidden="true"></i></li>`;
    }).join('')}</ul>
    ${seriesMonths.length>1?`<div class="hard-skill-gra-plot-months" aria-hidden="true">${seriesMonths.map(({month})=>
     `<span>${el(dashboardTrialShortMonth.format(hardSkillDate(month)))}</span>`).join('')}</div>`:''}
    <strong>${el(row.label)}</strong>${mom?`<small class="hard-skill-gra-plot-mom">${mom}</small>`:''}`;
    return `<li class="hard-skill-gra-plot-group">
    ${group==='area'?`<button type="button" class="hard-skill-gra-area-btn" data-hard-skill-gra-area="${el(row.label)}" aria-pressed="${active}" title="Lihat daftar agen ${el(row.label)}">${bars}</button>`:bars}
   </li>`;
   }).join('')}
  </ul>
 </div>`;
}

function hardSkillGrapariDistribution({title,group,rows,total,source,action,back},comparison,ascending) {
 const dateColumns = comparison ? [comparison.previous,comparison.current] : total.months.map(({month})=>month);
 const includeYear = dateColumns[0].slice(0,4)!==dateColumns.at(-1).slice(0,4);
 const columnLabels = dateColumns.map(month=>includeYear?hardSkillMonthLabel(month):dashboardTrialShortMonth.format(hardSkillDate(month)));
 const values = row => comparison ? [row.prior,row.months[0].count] : row.months.map(({count})=>count);
 const largest = Math.max(1,...rows.flatMap(row=>values(row).filter(Number.isFinite)));
 const sorted = [...rows].sort((a,b)=>(ascending?a.count-b.count:b.count-a.count) || a.label.localeCompare(b.label,'id-ID',{numeric:true}));
 const rowMarkup = (row,summary=false)=>{
  const monthly = values(row);
  const heat = value=>!summary && Number.isFinite(value)?` data-heat="${Math.ceil(5*value/largest)}"`:'';
  const change = comparison ? hardSkillMovement(row.months[0].count,row.prior,'tiket',{lowerIsBetter:true,compact:true}) || '—' : '';
  const label = !summary && action
   ? `<button type="button" class="hard-skill-gra-link" data-hard-skill-gra-drill="${action}" data-location="${el(row.label)}">${el(row.label)} <span aria-hidden="true">›</span></button>`
   : el(row.label);
  return `<tr><th scope="row">${label}
   <details class="hard-skill-gra-periods"><summary>Rincian bulan</summary>
    <dl>${monthly.map((value,index)=>`<div${heat(value)}><dt>${el(columnLabels[index])}</dt><dd>${hardSkillSlideValue(value)}</dd></div>`).join('')}</dl>
   </details>
  </th>${monthly.map(value=>`<td class="hard-skill-gra-month-cell"${heat(value)}>${hardSkillSlideValue(value)}</td>`).join('')}
   ${comparison?`<td class="hard-skill-gra-mom">${change}</td>`:''}
   <td class="hard-skill-gra-qty">${hardSkillSlideValue(row.months.some(month=>month.count!=null)?row.count:null)}</td></tr>`;
 };
 return `<section class="hard-skill-slide-card hard-skill-slide-heatmap"${dateColumns.length>4?' data-many-months':''}>
  <header><h5>${el(title)}</h5><small>${el(source)}</small></header>
  <div class="hard-skill-gra-table-tools">
   ${back?`<button type="button" class="hard-skill-gra-link" data-hard-skill-gra-drill="back"><span aria-hidden="true">‹</span> ${el(back)}</button>`:''}
   ${rows.length?'<div class="hard-skill-heat-key"><span>Tiket sedikit</span><i aria-hidden="true"></i><span>Tiket banyak</span></div>':''}
  </div>
  ${rows.length?`<div class="hard-skill-slide-table-wrap" tabindex="0" role="region" aria-label="${el(title)}">
   <table class="hard-skill-slide-table"><thead><tr><th scope="col">${el(group)}</th>
    ${columnLabels.map(label=>`<th scope="col" class="hard-skill-gra-month-cell">${el(label)}</th>`).join('')}
    ${comparison?`<th scope="col" class="hard-skill-gra-mom">${el(dashboardShortComparison(comparison.previous))}</th>`:''}
    <th scope="col" class="hard-skill-gra-qty" aria-sort="${ascending?'ascending':'descending'}">
     <button type="button" class="hard-skill-gra-link" data-hard-skill-gra-drill="sort" aria-label="Urutkan Qty dari ${ascending?'terbesar':'terkecil'}">
      Qty <span aria-hidden="true">${ascending?'↑':'↓'}</span></button></th>
   </tr></thead><tbody>${sorted.map(row=>rowMarkup(row)).join('')}</tbody>
   <tfoot>${rowMarkup({...total,label:'Grand Total'},true)}</tfoot></table></div>`
   :`<p class="hard-skill-slide-empty" tabindex="-1" data-hard-skill-gra-empty>${back?'Rincian workbook belum tersedia untuk pilihan ini.':'Data belum tersedia untuk filter ini.'}</p>`}
 </section>`;
}

function hardSkillGrapariOverview(report,comparison) {
 const {service,months,prior,priorFromPpt,localMonths,pptMonths,areas,regions} = report;
 const path = hardSkillGrapariDrills.get(service);
 const selectedRegion = regions.find(row=>row.label===path?.region);
 const selectedUnit = selectedRegion?.units?.find(row=>row.label===path?.unit);
 const active = selectedUnit || selectedRegion || report;
 const covered = active.months.filter(month=>month.count!=null);
 const referenceMonths = [...(priorFromPpt && comparison ? [comparison.previous] : []),...pptMonths];
 const hasWorkbook = localMonths.length || (comparison && prior!=null && !priorFromPpt);
 const source = referenceMonths.length
  ? [hasWorkbook?'Workbook lokal':'',`PPT · ${referenceMonths.map(hardSkillMonthLabel).join(' · ')}`].filter(Boolean).join(' + ')
  : 'Workbook lokal';
 const table = selectedUnit
  ? {title:`Bad Ticket per Kategori · ${selectedUnit.label}`,group:'Kategori',rows:selectedUnit.categories || [],total:selectedUnit,back:selectedRegion.label}
  : selectedRegion
   ? {title:`Unit / Site · ${selectedRegion.label}`,group:'Unit / Site',rows:selectedRegion.units || [],action:'unit',back:'Semua region'}
   : {title:'Bad Ticket Distribution per Region',group:'Region',rows:regions,total:report,action:'region'};
 if (!table.total) {
  const sumOf = select=>table.rows.reduce((sum,row)=>sum+(select(row) || 0),0);
  table.total = {
   count:sumOf(row=>row.count),
   months:months.map(({month},index)=>({month,count:localMonths.includes(month)?sumOf(row=>row.months[index].count):null})),
   prior:prior!=null && !priorFromPpt ? sumOf(row=>row.prior) : null,
  };
 }
 table.source = selectedRegion ? hardSkillWorkbookSource : source;
 const graphicalRows = selectedRegion ? [active] : areas;
 const change = comparison && covered.length ? hardSkillMovement(active.count,active.prior,'tiket',{lowerIsBetter:true}) : '';
 const scope = active.label || hardSkillGrapariScope();
 const selectedArea = !selectedRegion && path?.area ? path.area : '';
 const areaSort = path?.areaSort==='asc' ? 'asc' : 'desc';
 const areaAgents = selectedArea ? (report.agents || [])
  .filter(row=>row.area===selectedArea)
  .sort((a,b)=>(areaSort==='asc'?a.count-b.count:b.count-a.count) || a.label.localeCompare(b.label,'id-ID')) : [];
 const areaList = selectedArea ? `<div class="hard-skill-gra-agent-list">
  <div class="hard-skill-gra-agent-head">
   <strong>Agen · ${el(selectedArea)} (${hardSkillNumber.format(areaAgents.length)})</strong>
   <div>
    <button type="button" class="hard-skill-gra-link" data-hard-skill-gra-area-sort aria-label="Urutkan jumlah tiket">${areaSort==='asc'?'Terkecil → Terbesar ↑':'Terbesar → Terkecil ↓'}</button>
    <button type="button" class="hard-skill-gra-link" data-hard-skill-gra-area="${el(selectedArea)}">Tutup ✕</button>
   </div>
  </div>
  ${areaAgents.length?`<div class="hard-skill-slide-table-wrap" tabindex="0"><table class="hard-skill-slide-table">
   <thead><tr><th scope="col">No</th><th scope="col">Nama</th><th scope="col">Unit</th><th scope="col">Tiket</th></tr></thead>
   <tbody>${areaAgents.map((row,index)=>`<tr><td>${index+1}</td><th scope="row">${el(row.label)}</th><td>${el(row.location || '—')}</td><td>${hardSkillSlideValue(hardSkillCategoryCount(row.label,report.months.map(item=>hardSkillMonthLabel(item.month)).join(' · '),row.count,row.categories))}</td></tr>`).join('')}</tbody>
  </table></div>`:'<p class="hard-skill-slide-empty">Belum ada data nama agen untuk area ini.</p>'}
 </div>` : '';
 return `<section class="hard-skill-slide-card"><header><h5>Total Ticket · ${el(scope)}</h5><small>${el(selectedUnit?hardSkillWorkbookSource:source)}</small></header>
  <div class="hard-skill-gra-total-body">
   <div class="hard-skill-gra-total-line">
    <strong>${covered.length?hardSkillCount(active.count,'tiket'):'—'}</strong>
    ${change?`<span>${change} <small>vs ${el(hardSkillMonthLabel(comparison.previous))}</small></span>`:''}
   </div>
   ${covered.length && graphicalRows.length?`<h6>Volume tiket ${selectedRegion?'':'<small class="hard-skill-gra-hint">· klik area untuk lihat nama</small>'}</h6>${hardSkillGrapariAreaChart(graphicalRows,covered,selectedUnit?'unit':selectedRegion?'region':'area',comparison,selectedArea)}${areaList}`:''}
   ${covered.length?'':'<p class="hard-skill-slide-empty">Data periode ini belum tersedia.</p>'}
  </div></section>${hardSkillGrapariDistribution(table,comparison,Boolean(path?.ascending))}`;
}

function hardSkillGrapariRankGrid(cards,className,alignFirstPair=false,alignRows=true) {
 const rowCount = cards[0]?.rows.length || 0;
 const matching = group=>group.length>1 && rowCount>0 && group.every(card=>card.rows.length===rowCount);
 const alignedCount = alignRows ? matching(cards) ? cards.length : alignFirstPair && matching(cards.slice(0,2)) ? 2 : 0 : 0;
 return `<div class="hard-skill-gra-ranks ${className}"${alignedCount?` data-align-ranks="${alignedCount}" style="--rank-rows:${rowCount}"`:''}>
  ${cards.map(({title,headers,rows,source},index)=>hardSkillSlideTable(title,['No',...headers],
   rows.map((row,rank)=>[rank+1,...row]),{source,alignRows:index<alignedCount})).join('')}
 </div>`;
}

function hardSkillGrapariTicketBody(report,comparison) {
 const {service,months,prior,areas,unitsByArea,unitCategories,suspects,suspectCount,symptoms,reference} = report;
 const suspectPeriod=months.map(item=>hardSkillMonthLabel(item.month)).join(' – ');
 if (!months.some(month=>month.count!=null) && !(comparison && prior!=null) && !reference?.units) {
  return '<p class="hard-skill-slide-empty">Data belum tersedia untuk filter ini.</p>';
 }
 const hasLocalUnits = unitsByArea.some(({rows})=>rows.length);
 const areaTotals = new Map((areas || []).map(row=>[row.label,row.count]));
 const unitGroups = (hasLocalUnits || !reference?.units ? unitsByArea.map(({area,rows})=>({
  area, rows:rows.map(row=>[row.label,row.region,row.count]),
 })) : reference.units.map((rows,index)=>({area:`Area ${index+1}`,rows})))
  .sort((a,b)=>a.area.localeCompare(b.area,'id-ID',{numeric:true}));
 const unitTables = unitGroups.map(({area,rows})=>{
  const source = hasLocalUnits?hardSkillWorkbookSource:reference?.units?hardSkillPptPeriod:'';
  return {title:`Top 10 GraPARI Bad-Ticket ${area}`,headers:['Unit Name','Region','Qty'],rows,
   source:areaTotals.has(area)?`${source} · Total ${area}: ${hardSkillNumber.format(areaTotals.get(area))} Bad Ticket`:source};
 });
 const ranked = (title,headers,local,ppt)=>({
  title,headers,rows:local.length?local:ppt || [],
  source:local.length?hardSkillWorkbookSource:ppt?.length?hardSkillPptPeriod:'',
 });
 const rankings = [
  ranked('Top 10 GraPARI Bad Ticket Category',['GraPARI','Top Category each GraPARI','Area','Region','Qty'],
   unitCategories.map(row=>[row.label,row.category,row.area,row.region || '—',row.count]),
   reference?.categories?.map(row=>[row[0],row[1],row[2],'—',row[3]])),
  {...ranked(`Top 10 dari ${hardSkillNumber.format(suspectCount || 0)} Agent Suspected Bad-Ticket`,
   ['NIK','Agent CSR','GraPARI','Area','Region','Qty'],
   suspects.map(row=>[row.nik,row.label,row.location,row.area,row.region || '—',hardSkillCategoryCount(row.label,suspectPeriod,row.count,row.categories)]),[]),
   source:suspectPeriod?`${hardSkillWorkbookSource} · ${suspectPeriod}`:hardSkillWorkbookSource},
  ranked('Top 10 KIP Symptom',['KIP Symptom','Qty'],symptoms.map(row=>[row.label,row.count]),reference?.symptoms),
 ];
 return `<div class="hard-skill-slide-gra-overview" data-hard-skill-gra-distribution="${el(service)}">${hardSkillGrapariOverview(report,comparison)}</div>
   ${hardSkillGrapariRankGrid(unitTables,'hard-skill-slide-unit-grid')}
   ${hardSkillGrapariRankGrid(rankings,'hard-skill-gra-rankings',false,false)}`;
}

function hardSkillGrapariTicketTabs(reports,period,comparison) {
 const services = ['Fixed','Mobile'];
 const tabId = service=>`hard-skill-gra-tab-${service.toLowerCase()}`;
 const panelId = service=>`hard-skill-gra-panel-${service.toLowerCase()}`;
 return `<div class="hard-skill-gra-tabs" role="tablist" aria-label="Layanan Bad Ticket GraPARI">
  ${services.map(service=>{
   const selected = service===hardSkillGrapariService;
   return `<button type="button" id="${tabId(service)}" role="tab" aria-selected="${selected}" aria-controls="${panelId(service)}"
    tabindex="${selected?0:-1}" data-hard-skill-gra-service="${service}">${service}</button>`;
  }).join('')}
 </div>
 ${services.map(service=>{
  const report = reports.find(item=>item.service===service);
  return `<section class="hard-skill-slide hard-skill-gra-report" id="${panelId(service)}" role="tabpanel" aria-labelledby="${tabId(service)}" tabindex="0"${service===hardSkillGrapariService?'':' hidden'}>
   <header class="hard-skill-gra-heading"><h5>Performance Bad Ticket ${service} GraPARI</h5><small>${el(period)}</small></header>
   ${service==='Mobile'?'<p class="hard-skill-ticket-count-note">KPI Mobile GraPARI tidak menghitung Region Headquarter, UNK, atau baris tanpa Area 1–4 pada file clean.</p>':''}
   <div class="hard-skill-slide-body">${report ? hardSkillGrapariTicketBody(report,comparison) : '<p class="hard-skill-slide-empty">Data belum tersedia untuk filter ini.</p>'}</div>
  </section>`;
 }).join('')}`;
}

function hardSkillBadTickets(reports,period,comparison,trainingReport) {
 if (!reports?.length || ctp==='All CTPs') return '';
 const displayedPeriod = el(comparison?.label || period);
 const active = reports[0];
 const slides = active.channel==='GraPARI' ? hardSkillGrapariTicketTabs(active.services || [],period,comparison)
  : '';
 const sitePerformance = active.channel==='GraPARI' ? '' : hardSkillSitePerformance(active,period,comparison,true);
 return `<section class="hard-skill-panel hard-skill-tickets" tabindex="-1"><header><h4>Performa Bad Ticket · ${el(dashboardChannelLabel())}</h4>
  <p>${displayedPeriod}</p>${hardSkillMobileCoverage(trainingReport)}</header>
  <div class="hard-skill-inline-panel" data-report-channel="${el(active.channel)}">${sitePerformance}${slides}</div>
 </section>`;
}

function hardSkillExecutiveCards(title,summaryItems,painItems,actionItems) {
 const card = (heading,items,tone,icon)=>`<article class="hard-skill-panel is-${tone}"><header><h5>${hardSkillIconLabel(heading,icon)}</h5></header><ol class="hard-skill-highlight-list">${items.filter(Boolean).map(({icon:itemIcon,label,text})=>`<li><span class="hard-skill-highlight-icon">${dashboardChannelIcon(itemIcon)}</span><div><strong>${el(label)}</strong><span>${el(text)}</span></div></li>`).join('')}</ol></article>`;
 return `<section class="hard-skill-highlights hard-skill-exec-summary"><h4>${hardSkillIconLabel(title,HARD_SKILL_CHART_ICON)}</h4>
  <div class="hard-skill-exec-cols">${card('Summary',summaryItems,'summary','M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z')}
  ${card('Pain Points',painItems,'pain','M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z')}
  ${card('Action Plan / Recommendation',actionItems,'action','M4 12h15m-6-6 6 6-6 6')}</div></section>`;
}

function hardSkillGrapariNotes(report) {
 const bootcamp = report.trainingBreakdowns.bootcamp;
 const refreshment = report.trainingBreakdowns.refreshment.programs || report.trainingBreakdowns.refreshment;
 const leastReached = [...bootcamp.locations].sort((a,b)=>a.participants-b.participants)[0];
 const prior = report.priorTrainingBreakdowns?.bootcamp?.participants;
 const summaryItems = [
  {icon:HARD_SKILL_ONLINE_ICON,label:'Jangkauan Training',text:`${hardSkillCount(report.totals.sessions,'sesi')} menjangkau ${hardSkillCount(report.totals.participants,'peserta')} di GraPARI.`},
  {icon:HARD_SKILL_OFFLINE_ICON,label:'Bootcamp Offline',text:hardSkillCount(bootcamp.participants,'peserta')},
  {icon:HARD_SKILL_ONLINE_ICON,label:'Refreshment Online',text:hardSkillCount(refreshment.participants,'peserta')},
 ];
 const painItems = [
  leastReached ? {icon:HARD_SKILL_LOCATION_ICON,label:'Cakupan Bootcamp',text:`Peserta paling sedikit di ${leastReached.label} (${hardSkillCount(leastReached.participants,'peserta')}).`} : null,
  Number.isFinite(prior) && bootcamp.participants<prior ? {icon:HARD_SKILL_CHART_ICON,label:'Perubahan Peserta',text:`Peserta Bootcamp turun ${hardSkillCount(prior-bootcamp.participants,'orang')} dari bulan sebelumnya.`} : null,
 ];
 const actionItems = [
  {icon:HARD_SKILL_LOCATION_ICON,label:'Pemerataan Peserta',text:leastReached?`Tinjau kebutuhan sesi lanjutan di ${leastReached.label}.`:'Tinjau area yang belum terjangkau Bootcamp.'},
  {icon:HARD_SKILL_CHART_ICON,label:'Evaluasi Hasil',text:'Pantau kehadiran dan hasil evaluasi peserta setelah sesi training.'},
 ];
 return hardSkillExecutiveCards('Executive Training · GraPARI',summaryItems,painItems,actionItems);
}

function hardSkillHighlights(report,comparison) {
 const {bootcamp,refreshment} = report.trainingBreakdowns;
 const programs = refreshment.programs || refreshment;
 const reached = bootcamp.locations.reduce((largest,area)=>!largest || area.participants>largest.participants ? area : largest,null);
 const uncovered = bootcamp.locations.reduce((smallest,area)=>!smallest || area.participants<smallest.participants ? area : smallest,null);
 const audit = comparison ? ['badTicketFixed','badTicketMobile'].flatMap((key,index)=>
  (report.performanceAnalytics?.[key] || []).map(row=>({
   label:row.label,
   service:index===0?'Fixed':'Mobile',
   increase:row.values[0] && row.prior ? row.values[0].count-row.prior.count : 0,
  }))).filter(row=>row.increase>0).sort((a,b)=>b.increase-a.increase)[0] : null;
 const summaryItems = [
  {
   icon:HARD_SKILL_ONLINE_ICON,
   label:'Total Jangkauan',
   text:`${hardSkillCount(report.totals.sessions,'sesi')} menjangkau ${hardSkillCount(report.totals.participants,'peserta')} (${hardSkillCount(report.totals.attendance,'kehadiran')}).`,
  },
  {
   icon:HARD_SKILL_OFFLINE_ICON,
   label:'Bootcamp Offline',
   text:reached ? `${hardSkillCount(bootcamp.participants,'peserta')} · Partisipasi tertinggi di ${reached.label} (${hardSkillCount(reached.participants,'peserta')}).`
    : 'Belum ada sesi Bootcamp dalam filter ini.',
  },
  {
   icon:HARD_SKILL_TICKET_ICON,
   label:'Refreshment Online',
   text:`Bad Ticket & Aplikasi ACS menjangkau ${hardSkillCount(programs.participants,'peserta')}.`,
  },
 ];
 const painItems = [
  {
   icon:HARD_SKILL_LOCATION_ICON,
   label:'Cakupan Area Bootcamp',
   text:uncovered ? `Jangkauan terkecil di antara area aktif tercatat di ${uncovered.label} (${hardSkillCount(uncovered.participants,'peserta')}).`
    : 'Belum ada area aktif Bootcamp pada periode ini.',
  },
  {
   icon:HARD_SKILL_TICKET_ICON,
   label:'Tekanan Bad Ticket',
   text:audit ? `Bad Ticket ${audit.service} di ${audit.label} naik +${hardSkillNumber.format(audit.increase)} tiket dibanding bulan lalu.`
    : 'Temuan masih terpusat pada kategori teratas di Top 5 Bad Ticket per layanan.',
  },
 ];
 const actionItems = [
  {
   icon:HARD_SKILL_LOCATION_ICON,
   label:'Fokus Area Bootcamp',
   text:uncovered ? `Tinjau kebutuhan refreshment atau jadwal Bootcamp lanjutan di ${uncovered.label}.`
    : 'Cek ketersediaan jadwal Bootcamp untuk periode berikutnya.',
  },
  {
   icon:HARD_SKILL_TICKET_ICON,
   label:'Investigasi Bad Ticket',
   text:audit ? `Telusuri penyebab kenaikan Bad Ticket ${audit.service} di ${audit.label}.`
    : 'Tinjau kategori temuan terbanyak di Top 5 Bad Ticket Fixed dan Mobile.',
  },
  {
   icon:HARD_SKILL_CHART_ICON,
   label:'Monitoring Pasca-Training',
   text:'Pantau pergerakan Bad Ticket bulan berikutnya khusus untuk peserta yang mengikuti training.',
  },
 ];
 return hardSkillExecutiveCards('Executive Training',summaryItems,painItems,actionItems);
}

function hardSkillAnalyticsPanel(title,source,body,icon='',extraClass='') {
 return `<article class="hard-skill-panel hard-skill-analytics-card${extraClass?` ${extraClass}`:''}">
  <header><h5>${icon?hardSkillIconLabel(title,icon):el(title)}</h5><p>${el(source)}</p></header>${body}</article>`;
}

function hardSkillGrapariAnalytics(report,period,comparison) {
 const metrics = report?.performanceAnalytics;
 const months = metrics?.months || [];
 const unavailable = '<p>Data belum tersedia untuk periode dan cakupan ini.</p>';
 const rows = (series,metric,group,read,format,lowerIsBetter=false)=>{
  const available = (series || []).filter(row=>row.values.some(value=>value!=null) || (comparison && row.prior!=null));
  if (!available.length) return unavailable;
  const columns = comparison ? [comparison.previous,comparison.current] : months;
  const monthHeading = month=>{
   const date = hardSkillDate(month);
   const label = dashboardTrialShortMonth.format(date);
   return comparison && comparison.previous.slice(0,4)!==comparison.current.slice(0,4) ? `${label} ${date.getUTCFullYear()}` : label;
  };
  return `<div class="hard-skill-analytics-table-wrap"><table class="hard-skill-analytics-table" aria-label="${el(metric)} per bulan">
   <thead><tr><th scope="col">${group}</th>${columns.map(month=>`<th scope="col" title="${el(hardSkillMonthLabel(month))}">${el(metric)} ${el(monthHeading(month))}</th>`).join('')}
    ${comparison?`<th scope="col">${el(dashboardShortComparison(comparison.previous))}</th>`:''}</tr></thead>
   <tbody>${available.map(({label,values,prior})=>{
   const previous = read(prior);
   const current = read(values[0]);
   const cells = comparison ? [prior,values[0]] : values;
   const movement = Number.isFinite(previous)&&Number.isFinite(current) ? hardSkillMovement(current,previous,'pp',{lowerIsBetter}) : '';
   return `<tr><th scope="row">${el(label)}</th>${cells.map(value=>`<td>${format(value)}</td>`).join('')}
    ${comparison?`<td>${movement || '<span aria-label="Pembanding belum tersedia" title="Pembanding belum tersedia">—</span>'}</td>`:''}</tr>`;
  }).join('')}</tbody></table></div>`;
 };
 const rate = value=>Number.isFinite(value)?`${hardSkillScore.format(value)}%`:'—';
 const ticketRate = value=>value?`${rate(value.rate)}<small>${hardSkillCount(value.count,'tiket')}</small>`:'—';
 const ticketSource = service => {
  const {workbook=[],reference=[]} = metrics?.ticketSources?.[service] || {};
  const labels = [workbook.length ? `Workbook Bad Ticket ${service}` : '',
   reference.length ? `Referensi PPT (${[...reference].sort().map(hardSkillMonthLabel).join(' · ')})` : ''].filter(Boolean);
  return ['Porsi dari total GraPARI',...labels].join(' · ');
 };
 return `<section class="hard-skill-analytics" aria-labelledby="hard-skill-analytics-title">
  <header><h4 id="hard-skill-analytics-title">Performance Bad Ticket</h4>
   <p>${el(comparison?.label || period)}</p>${hardSkillMobileCoverage(report)}</header>
  <div class="hard-skill-analytics-grid">
   ${hardSkillAnalyticsPanel('Bad Ticket Fixed · GraPARI',ticketSource('Fixed'),rows(metrics?.badTicketFixed,'Fixed','Area',value=>value?.rate,ticketRate,true))}
   ${hardSkillAnalyticsPanel('Bad Ticket Mobile · GraPARI',ticketSource('Mobile'),rows(metrics?.badTicketMobile,'Mobile','Area',value=>value?.rate,ticketRate,true))}
  </div>
 </section>`;
}

function hardSkillNationalDetailRows(report) {
 return (report.badTickets || []).flatMap(({channel,categoryDetails=[]})=>categoryDetails.map(row=>({
  month:row.month,channel,service:row.service,category:row.category,count:row.count,prior:row.prior,
 }))).sort((a,b)=>b.count-a.count || a.category.localeCompare(b.category,'id-ID'));
}

function hardSkillDonutWithLabels(areas,total,channel) {
 const cx=140,cy=108,radius=48,outer=63,elbow=74,circumference=2*Math.PI*radius;
 const palettes={
  GraPARI:['#820027','#d10037','#f36b59','#efb34c'],
  'Call Center':['#075d3c','#45b87a'],
  'E-Care':['#174e8a','#5ab0e4'],
 };
 const color=index=>palettes[channel]?.[index] || `color-mix(in srgb,var(--hard-skill-chart-accent) ${Math.max(35,100-index*22)}%,white)`;
 let offset=0;
 const slices=areas.flatMap((area,index)=>{
  if (!total || !area.count) return [];
  const start=offset/total;
  offset+=area.count;
  const end=offset/total;
  const angle=Math.PI*2*(start+end)/2;
  return [{area,index,start,end,angle,side:Math.sin(angle)>=0?'right':'left',
   x1:cx+outer*Math.sin(angle),y1:cy-outer*Math.cos(angle),
   x2:cx+elbow*Math.sin(angle),y2:cy-elbow*Math.cos(angle)}];
 });
 for (const side of ['left','right']) {
  const labels=slices.filter(slice=>slice.side===side).sort((a,b)=>a.y2-b.y2);
  let previous=-2;
  for (const slice of labels) {
   slice.labelY=Math.max(30,Math.min(190,slice.y2),previous+32);
   previous=slice.labelY;
  }
  if (labels.at(-1)?.labelY>190) {
   labels[labels.length-1].labelY=190;
   for (let index=labels.length-2;index>=0;index--)
    labels[index].labelY=Math.min(labels[index].labelY,labels[index+1].labelY-32);
  }
 }
 const rings=slices.map(slice=>`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke-width="25"
  stroke-dasharray="${((slice.end-slice.start)*circumference).toFixed(2)} ${circumference.toFixed(2)}"
  stroke-dashoffset="${(-slice.start*circumference).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"
  style="stroke:${color(slice.index)}"/>`).join('');
 const dividers=slices.length>1?slices.map(slice=>{
  const angle=2*Math.PI*slice.start;
  const point=distance=>({x:(cx+distance*Math.sin(angle)).toFixed(1),y:(cy-distance*Math.cos(angle)).toFixed(1)});
  const inner=point(radius-13),outerEdge=point(radius+13);
  return `<line x1="${inner.x}" y1="${inner.y}" x2="${outerEdge.x}" y2="${outerEdge.y}" stroke="#fff" stroke-width="2.5" aria-hidden="true"/>`;
 }).join(''):'';
 const callouts=slices.map(slice=>{
  const right=slice.side==='right';
  const lineX=right?211:69,labelX=right?216:64,anchor=right?'start':'end';
  const shortLabel=slice.area.label.split(' · ')[0];
  return `<path d="M ${slice.x1.toFixed(1)} ${slice.y1.toFixed(1)} L ${slice.x2.toFixed(1)} ${slice.y2.toFixed(1)} L ${lineX} ${slice.labelY.toFixed(1)}"
   fill="none" stroke-width="1.5" style="stroke:${color(slice.index)}"/>
   <text x="${labelX}" y="${(slice.labelY-3).toFixed(1)}" text-anchor="${anchor}" class="hard-skill-donut-callout">
    <tspan x="${labelX}">${el(shortLabel)}</tspan><tspan x="${labelX}" dy="13" class="hard-skill-donut-callout-value">${hardSkillNumber.format(slice.area.count)} · ${hardSkillShare(slice.area.count,total)}</tspan>
   </text>`;
 }).join('');
 return `<svg class="hard-skill-donut-svg" viewBox="0 0 280 220" role="img"
  aria-label="${el(areas.map(area=>`${area.label}: ${area.count} Bad Ticket, ${hardSkillShare(area.count,total)}`).join('; '))}">
  <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#e5eaf0" stroke-width="25"/>
  ${rings}${dividers}${callouts}<text x="${cx}" y="${cy-2}" text-anchor="middle" class="hard-skill-donut-center">${hardSkillNumber.format(total)}</text>
  <text x="${cx}" y="${cy+14}" text-anchor="middle" class="hard-skill-donut-center-caption">temuan</text>
 </svg>`;
}

function hardSkillNationalAreaStackChart(tickets,service,channel) {
 const summary = tickets.find(row=>row.channel===channel)?.serviceTotals?.find(row=>row.name===service);
 if (summary?.count==null) return '';
 const names = channel==='GraPARI' ? ['Area 1','Area 2','Area 3','Area 4'] : [
  'Site 1 · Bandung','Site 2 · Semarang',
  ...(summary.locationTotals || []).map(row=>row.label).filter(label=>label!=='Site belum tercatat' && !['Site 1 · Bandung','Site 2 · Semarang'].includes(label)),
 ];
 const areas = names.map(label=>({
  label,count:summary.locationTotals?.find(row=>row.label===label)?.count || 0,
 }));
 const total = areas.reduce((sum,row)=>sum+row.count,0);
 const locationType = channel==='GraPARI'?'Area':'Site';
 return `<article class="hard-skill-area-stack-card" data-report-channel="${el(channel)}">
  <header><h5>${el(channel)} per ${locationType}</h5></header>
  <div class="hard-skill-area-stack-body">${hardSkillDonutWithLabels(areas,total,channel)}
  </div></article>`;
}

function hardSkillNationalLocationCharts(tickets,service,months) {
 if (months.length!==1) return '';
 const channels = ['GraPARI','Call Center','E-Care'].filter(channel=>
  tickets.find(row=>row.channel===channel)?.serviceTotals?.find(row=>row.name===service)?.count!=null);
 if (!channels.length) return '';
 return `<section class="hard-skill-location-chart-stack is-donut" aria-label="Sebaran Bad Ticket ${el(service)} per Area dan Site">
  <header class="hard-skill-location-chart-heading"><h5>Sebaran Bad Ticket ${el(service)} per Area / Site</h5>
   <p>Proporsi lokasi tercatat pada tiap CTP.</p></header>
  <div class="hard-skill-location-chart-grid">${channels.map(channel=>hardSkillNationalAreaStackChart(tickets,service,channel)).join('')}</div>
 </section>`;
}

function hardSkillInlineChannelQuery(channel) {
 const params = new URLSearchParams(localLearningQuery());
 params.set('channel',channel);
 return params.toString();
}

function hardSkillDisplayedTicket(channel) {
 const query = ctp==='All CTPs' ? hardSkillInlineChannelQuery(channel) : localLearningQuery();
 return hardSkillResults.get(query)?.report?.badTickets?.find(item=>item.channel===channel);
}

function hardSkillInlineChannelPanel(tickets,period,comparison) {
 const channels = ['GraPARI','Call Center','E-Care'].filter(channel=>tickets.some(ticket=>ticket.channel===channel));
 if (!channels.length) return '';
 const selected = channels.includes(hardSkillInlineChannel) ? hardSkillInlineChannel : channels[0];
 const tabId = channel=>`hard-skill-inline-tab-${channel.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`;
 const result = hardSkillResults.get(hardSkillInlineChannelQuery(selected));
 const ticket = result?.report?.badTickets?.find(item=>item.channel===selected);
 const content = !ticket
  ? result?.status==='error'
   ? '<div class="hard-skill-inline-error"><p class="hard-skill-empty" role="status">Rincian performa belum dapat dimuat.</p><button type="button" class="btn" data-hard-skill-inline-retry>Coba lagi</button></div>'
   : '<p class="hard-skill-empty" role="status">Memuat rincian performa…</p>'
  : selected==='GraPARI'
   ? hardSkillGrapariTicketTabs(ticket.services || [],period,comparison)
   : hardSkillSitePerformance(ticket,period,comparison,true);
 return `<section class="hard-skill-inline-channel" aria-labelledby="hard-skill-inline-title">
  <h5 id="hard-skill-inline-title">Rincian performa per CTP</h5>
  <div class="hard-skill-inline-tabs" role="tablist" aria-label="Pilih CTP untuk rincian performa">${channels.map(channel=>{
   const active=channel===selected;
   const meta=DASH_CHANNELS.find(item=>item.label===channel);
   return `<button type="button" id="${tabId(channel)}" role="tab" data-hard-skill-channel="${el(channel)}" data-report-channel="${el(channel)}"
    aria-controls="hard-skill-inline-panel" aria-selected="${active}" tabindex="${active?0:-1}">${meta?.icon?dashboardChannelIcon(meta.icon):''}${el(channel)}</button>`;
  }).join('')}</div>
  <div id="hard-skill-inline-panel" class="hard-skill-inline-panel" data-report-channel="${el(selected)}" role="tabpanel" aria-labelledby="${tabId(selected)}">${content}</div>
 </section>`;
}

function hardSkillDisplayAgentName(value) {
 const name=String(value || '').trim().replace(/\s+/g,' ');
 if (!name || name==='Nama belum tercatat' || name!==name.toLocaleUpperCase('id-ID')) return name;
 return name.toLocaleLowerCase('id-ID').replace(/(^|[\s'-])\p{L}/gu,part=>part.toLocaleUpperCase('id-ID'));
}

function hardSkillNationalAgentRanking(ranking) {
 const service=hardSkillNationalRankService;
 const source=ranking?.[service] || [];
 const months=ranking?.months || [];
 const monthRange=months.length>1;
 const shortMonth=month=>new Intl.DateTimeFormat('id-ID',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-01T00:00:00Z`));
 const mom=row=>{
  if (row.previous==null || row.monthly?.[0]?.count==null) return '—';
  const change=row.monthly[0].count-row.previous;
  const mark=change>0?'▲':change<0?'▼':'→';
  return `<span class="${change>0?'is-down':change<0?'is-up':''}" title="${el(hardSkillMonthLabel(ranking.prior))}: ${hardSkillNumber.format(row.previous)} tiket">${mark} ${hardSkillNumber.format(Math.abs(change))}</span>`;
 };
 const filters=hardSkillNationalRankFilters[service];
 for (const key of ['channel','area','region','unitSite']) {
  if (filters[key] && !source.some(row=>row[key]===filters[key])) filters[key]='';
 }
 const search=filters.q.trim().toLocaleLowerCase('id-ID');
 const rows=source.filter(row=>(!search || `${row.name} ${row.nik}`.toLocaleLowerCase('id-ID').includes(search)) &&
  ['channel','area','region','unitSite'].every(key=>!filters[key] || row[key]===filters[key]))
  .sort((a,b)=>b.count-a.count || String(a.name).localeCompare(String(b.name),'id-ID') || String(a.nik).localeCompare(String(b.nik),'id-ID'));
 const selectFilter=(key,label)=>{
  const values=[...new Set(source.map(row=>row[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id-ID'));
  return `<label>${label}<select data-hard-skill-national-rank-filter="${key}"><option value="">Semua ${label}</option>${values.map(value=>`<option value="${el(value)}"${filters[key]===value?' selected':''}>${el(value)}</option>`).join('')}</select></label>`;
 };
 return `<section class="hard-skill-national-ranking" data-hard-skill-national-ranking aria-labelledby="hard-skill-national-ranking-title">
  <header><h5 id="hard-skill-national-ranking-title">Rank All CTP · Bad Ticket</h5><p>Seluruh agen dengan NIK SIAD pada periode dan lokasi terpilih; setiap baris temuan dihitung.</p></header>
  <div class="hard-skill-inline-tabs" role="tablist" aria-label="Layanan peringkat Bad Ticket">${['Fixed','Mobile'].map(name=>
   `<button type="button" id="hard-skill-national-rank-${name.toLowerCase()}" role="tab" data-hard-skill-national-rank-service="${name}" aria-controls="hard-skill-national-ranking-panel" aria-selected="${service===name}" tabindex="${service===name?0:-1}">${name}</button>`).join('')}</div>
  <div id="hard-skill-national-ranking-panel" role="tabpanel" aria-labelledby="hard-skill-national-rank-${service.toLowerCase()}">
   <div class="hard-skill-impact-filters">
    <label>Nama / NIK<input id="hardSkillNationalRankSearch" type="search" data-hard-skill-national-rank-filter="q" value="${el(filters.q)}" placeholder="Cari nama atau NIK"></label>
    ${selectFilter('channel','CTP')}${selectFilter('area','Area')}${selectFilter('region','Region')}${selectFilter('unitSite','Unit / Site')}
   </div>
   <p>${hardSkillCount(rows.length,'agen')} · urutan Bad Ticket terbanyak ke paling sedikit.${monthRange?' Total menjumlahkan bulan yang tampil.':' MoM membandingkan dengan bulan sebelumnya.'}</p>
   ${rows.length?`<div class="hard-skill-table-wrap"><table class="hard-skill-table hard-skill-national-rank-table" aria-label="Peringkat seluruh CTP Bad Ticket ${service}">
    <thead><tr><th scope="col" rowspan="2">Rank</th><th scope="col" rowspan="2">NIK</th><th scope="col" rowspan="2">Nama</th><th scope="col" rowspan="2">CTP</th><th scope="col" rowspan="2">Area</th><th scope="col" rowspan="2">Region</th><th scope="col" rowspan="2">Unit / Site</th><th scope="colgroup" colspan="${monthRange?months.length+1:2}">Bad Ticket</th></tr>
    <tr>${monthRange?`${months.map(month=>`<th scope="col">${el(shortMonth(month))}</th>`).join('')}<th scope="col">Total</th>`:`<th scope="col">${el(shortMonth(months[0]))}</th><th scope="col">vs ${el(shortMonth(ranking.prior))} (MoM)</th>`}</tr></thead>
    <tbody>${rows.map((row,index)=>`<tr><td class="is-num">${hardSkillNumber.format(index+1)}</td><td>${el(row.nik)}</td><td><strong>${el(hardSkillDisplayAgentName(row.name))}</strong></td><td>${el(row.channel)}</td><td>${el(row.area || '—')}</td><td>${el(row.region || '—')}</td><td>${el(row.unitSite || '—')}</td>${monthRange?`${months.map((month,i)=>`<td class="is-num">${row.monthly?.[i]?.count==null?'—':hardSkillNumber.format(row.monthly[i].count)}</td>`).join('')}<td class="is-num"><strong>${hardSkillNumber.format(row.count)}</strong></td>`:`<td class="is-num"><strong>${hardSkillNumber.format(row.count)}</strong></td><td class="is-num">${mom(row)}</td>`}</tr>`).join('')}</tbody>
   </table></div>`:'<p class="hard-skill-empty">Tidak ada agen yang cocok dengan filter.</p>'}
  </div>
 </section>`;
}

function hardSkillNationalAnalytics(report,period,comparison) {
 const tickets = report.badTickets || [];
 if (!tickets.length) return '';
 const selectedMonths = (tickets[0]?.months || []).map(row=>row.month);
 const monthRange = selectedMonths.length>1;
 const spansYears = selectedMonths[0]?.slice(0,4)!==selectedMonths.at(-1)?.slice(0,4);
 const monthLine = comparison?.label || period;
 const table = (name,label,columns,rows,minWidth=0)=>`<div class="hard-skill-analytics-table-wrap">
  <table class="hard-skill-analytics-table" aria-label="${el(name)}"${minWidth?` style="min-width:${minWidth}px"`:''}>
   <thead><tr><th scope="col">${label}</th>${columns.map(value=>`<th scope="col">${el(value)}</th>`).join('')}</tr></thead>
   <tbody>${rows}</tbody>
  </table></div>`;
 const gridBody = ['Fixed','Mobile'].map(service=>{
  const title = `Bad Ticket ${service}`;
  const volume = table(title,'CTP',[
   ...(monthRange ? [...selectedMonths.map(month=>dashboardShortMonth(month)+(spansYears?' '+month.slice(2,4):'')),'Total Bad Ticket']
    : ['Jumlah Bad Ticket',...(comparison?[dashboardShortComparison(comparison.previous)]:[])]),
  ],tickets.map(({channel,serviceTotals=[],months})=>{
   const summary = serviceTotals.find(item=>item.name===service);
   const partial = !monthRange && summary?.months.length && summary.months.length<months.length;
   const coverage = partial ? `<small>${el(summary.months.map(hardSkillMonthLabel).join(' · '))}</small>` : '';
   const monthly = new Map((summary?.monthly || []).map(row=>[row.month,row.count]));
   return `<tr><th scope="row" data-report-channel="${el(channel)}"><span class="hard-skill-metric-channel">
    ${dashboardChannelIcon(DASH_CHANNELS.find(item=>item.label===channel)?.icon)}${el(channel)}</span></th>
    ${monthRange?selectedMonths.map(month=>`<td>${monthly.get(month)==null?'<small>—</small>':hardSkillNumber.format(monthly.get(month))}</td>`).join(''):''}
    <td>${summary?.count!=null?`<strong>${hardSkillNumber.format(summary.count)}</strong>${coverage}`:'<small>Data belum tersedia</small>'}</td>
    ${!monthRange&&comparison?`<td>${hardSkillMovement(summary?.count,summary?.prior,'tiket',{lowerIsBetter:true,compact:true}) || '—'}</td>`:''}</tr>`;
  }).join(''),monthRange?220+selectedMonths.length*90:0);
  const categoryTotals = new Map();
  for (const {channel,categoryDetails=[]} of tickets) {
   const channelCounts = new Map();
   for (const row of categoryDetails) {
    if (row.service !== service || !row.category || !row.count) continue;
    channelCounts.set(row.category,(channelCounts.get(row.category) || 0)+row.count);
   }
   for (const [label,count] of channelCounts) {
    const entry = categoryTotals.get(label) || {label,count:0,channels:[]};
    entry.count += count;
    entry.channels.push({channel,count});
    categoryTotals.set(label,entry);
   }
  }
  const topCategories = [...categoryTotals.values()]
   .sort((a,b)=>b.count-a.count || a.label.localeCompare(b.label,'id-ID'))
   .slice(0,5);
  const largest = topCategories[0]?.count || 0;
  const ranking = `<section class="hard-skill-service-ranking" aria-label="Top 5 kategori Bad Ticket ${service}">
   <h6>Top 5 kategori <small>Gabungan 3 CTP · ${monthRange?'total rentang':'periode terpilih'}</small></h6>
   ${topCategories.length?`<ol>${topCategories.map((row,index)=>`<li>
    <div class="hard-skill-service-rank-main"><span class="hard-skill-service-rank-number">${index+1}</span>
     <span class="hard-skill-service-rank-label">${el(row.label)}</span><strong>${hardSkillNumber.format(row.count)}</strong></div>
    <div class="hard-skill-service-rank-track"><span style="width:${Math.max(3,Math.round(100*row.count/largest))}%"></span></div>
    <div class="hard-skill-service-channel-list" role="group" aria-label="Kontribusi per CTP">${row.channels.map(({channel,count})=>
     `<span class="hard-skill-service-channel" data-channel="${el(channel)}">${el(channel)} <strong>${hardSkillNumber.format(count)}</strong></span>`).join('')}</div>
   </li>`).join('')}</ol>`:'<p>Data kategori belum tersedia untuk layanan ini.</p>'}
  </section>`;
  const card = hardSkillAnalyticsPanel(title,'Jumlah temuan per CTP · tiap baris dihitung',
   `<div class="hard-skill-service-body">${volume}${ranking}</div>`,HARD_SKILL_TICKET_ICON,
   `hard-skill-service-card is-${service.toLowerCase()}`);
  const chart = hardSkillNationalLocationCharts(tickets,service,selectedMonths);
  return `<div class="hard-skill-service-pair${chart?' has-chart':''}">${card}${chart}</div>`;
 }).join('');
 return `<section class="hard-skill-analytics hard-skill-tickets${monthRange?' has-month-range':''}" tabindex="-1" aria-labelledby="hard-skill-analytics-title">
  <header><h4 id="hard-skill-analytics-title">${hardSkillIconLabel('Performance Bad Ticket',HARD_SKILL_TICKET_ICON)}</h4><p>${el(monthLine)}</p>
   ${hardSkillMobileCoverage(report)}</header>
  <div class="hard-skill-analytics-grid">${gridBody}</div>
  <p class="hard-skill-ticket-count-note">Jumlah temuan tiket mengikuti baris Bad Ticket pada workbook sesuai periode dan CTP. ID tiket tidak dideduplikasi pada hitungan ini.</p>
  <p class="hard-skill-ticket-count-note">KPI Mobile GraPARI mengecualikan Region Headquarter, UNK, dan baris tanpa Area 1–4 pada file clean.</p>
  ${hardSkillNationalAgentRanking(report.badTicketAgentRanking)}
  ${hardSkillInlineChannelPanel(tickets,period,comparison)}
 </section>`;
}

function hardSkillChannelOverview(report) {
 const learning = typeof dashboardLearningReport === 'function' ? dashboardLearningReport() : null;
 const groups = learning?.groups || [];
 const tickets = report?.badTickets || [];
 if (!groups.length && !tickets.length) return '';

 const ticketByChannel = new Map();
 for (const item of tickets) {
  const total = (item.serviceTotals || []).reduce((sum, s) => sum + (Number(s.count) || 0), 0)
   || (item.categories || []).reduce((sum, c) => sum + (Number(c.count) || 0), 0);
  ticketByChannel.set(item.channel, total);
 }

 const rows = groups.map(group => {
  const label = group.label;
  const chMeta = DASH_CHANNELS.find(item => item.label === label || item.value === group.channel);
  const participants = group.training?.attendance || 0;
  const hardCount = group.training?.hard || 0;
  const regularCount = group.training?.regular || 0;
  const pre = group.training?.pairPre;
  const post = group.training?.pairPost;
  const hasPairs = Boolean(group.training?.pairs && Number.isFinite(pre) && Number.isFinite(post));
  const gain = hasPairs ? (Math.round(post * 10) - Math.round(pre * 10)) / 10 : null;
  const ticketTotal = ticketByChannel.get(label);
  const postTone = !Number.isFinite(post) ? '' : post >= 80 ? 'is-up' : 'is-down';
  return `<tr>
   <th scope="row"><span class="hard-skill-metric-channel">${chMeta?.icon ? dashboardChannelIcon(chMeta.icon) : ''}${el(label)}</span></th>
   <td><strong>${hardSkillNumber.format(participants)}</strong> <small>(${hardSkillNumber.format(hardCount)} Hard · ${hardSkillNumber.format(regularCount)} Reg)</small></td>
   <td class="${postTone}">${hasPairs ? `${hardSkillScore.format(pre)} → <strong>${hardSkillScore.format(post)}</strong> <small>(${gain >= 0 ? '+' : ''}${hardSkillScore.format(gain)})</small>` : '—'}</td>
   <td>${ticketTotal != null ? `<strong>${hardSkillNumber.format(ticketTotal)}</strong>` : '—'}</td>
  </tr>`;
 });

 if (!rows.length) return '';
 return `<section class="hard-skill-channel-overview" data-training-section="channels" aria-labelledby="hard-skill-channel-title">
  <header class="hard-skill-section-head">
   <h4 id="hard-skill-channel-title">${hardSkillIconLabel('Ringkasan per Channel', HARD_SKILL_CHART_ICON)}</h4>
   <p>Perbandingan peserta training, hasil Pre→Post reguler, dan volume Bad Ticket antar CTP.</p>
  </header>
  <div class="hard-skill-table-wrap">
   <table class="hard-skill-table hard-skill-channel-table">
    <thead><tr><th scope="col">Channel</th><th scope="col">Peserta Training</th><th scope="col">Evaluasi Pre → Post</th><th scope="col">Bad Ticket</th></tr></thead>
    <tbody>${rows.join('')}</tbody>
   </table>
  </div>
 </section>`;
}

function hardSkillPairedChart({title, subtitle, rows, labels, maximum, unit, score = false}) {
 const format = score ? hardSkillScore : hardSkillNumber;
 const ticks = [0, maximum/2, maximum];
 return `<figure class="hard-skill-paired-chart">
  <figcaption><strong>${el(title)}</strong><span>${el(subtitle)}</span></figcaption>
  <div class="hard-skill-paired-legend"><span><i class="before"></i>${el(labels[0])}</span><span><i class="after"></i>${el(labels[1])}</span></div>
  <div class="hard-skill-paired-axis" aria-hidden="true">${ticks.map(value=>`<span>${hardSkillScore.format(value)}</span>`).join('')}</div>
  <div class="hard-skill-paired-groups">${rows.map(row => {
   const available = row.n > 0 && Number.isFinite(row.before) && Number.isFinite(row.after);
   const delta = available ? row.after-row.before : null;
   const change = !available ? '' : score ? `${delta>0?'+':''}${hardSkillScore.format(delta)} poin` :
    row.before ? `${delta>0?'+':''}${hardSkillScore.format(100*delta/row.before)}%` : 'Persentase tidak tersedia (awal 0)';
   return `<div class="hard-skill-paired-group"><div class="hard-skill-paired-heading"><strong>${el(row.channel)}</strong><span class="${available?(score?(delta>0?'is-up':delta<0?'is-down':''):(delta<0?'is-up':delta>0?'is-down':'')):''}">${el(change)}</span></div>
    <p>${el(row.note)}</p>
    ${available ? [row.before,row.after].map((value,index)=>`<div class="hard-skill-paired-row">
     <span class="hard-skill-paired-label">${el(labels[index])}</span>
     <div class="hard-skill-paired-track" aria-hidden="true"><span class="${index?'after':'before'}" style="width:${Math.max(0,Math.min(100,100*value/maximum))}%"></span></div>
     <strong>${format.format(value)}<span class="sr-only"> ${el(unit)}</span></strong>
    </div>`).join('') : `<div class="hard-skill-paired-empty">${score?'Belum ada pasangan nilai':'Rentang sebelum–sesudah belum tercakup'}</div>`}
   </div>`;
  }).join('')}</div>
  <p class="hard-skill-paired-scale">Skala 0–${hardSkillScore.format(maximum)} ${el(unit)}${score?' · Nilai lebih tinggi menunjukkan hasil tes lebih baik.':' · Jumlah temuan, belum disesuaikan dengan volume tiket yang ditangani.'}</p>
 </figure>`;
}

function hardSkillLearningByChannel(rows) {
 if (!rows?.length) return '';
 const chart = hardSkillPairedChart({title:'Perbandingan nilai per CTP',subtitle:'Rata-rata peserta dengan nilai pre-test dan post-test lengkap',labels:['Pre-test','Post-test'],maximum:100,unit:'poin',score:true,
  rows:rows.map(row=>({channel:row.channel,n:row.pairs,before:row.pre,after:row.post,note:`${hardSkillNumber.format(row.pairs)} pasangan nilai · ${row.attendance ? hardSkillScore.format(100*row.pairs/row.attendance)+'% cakupan' : 'belum ada kehadiran'}`}))});
 return `<div class="hard-skill-learning-ctp">
  ${chart}
  <div class="hard-skill-learning-detail">
   <div class="hard-skill-learning-detail-head"><div><h4>Rincian hasil per CTP</h4><p>Nilai rata-rata dihitung dari pasangan pre-test dan post-test pada sesi yang sama.</p></div></div>
   <div class="hard-skill-table-wrap"><table class="hard-skill-table hard-skill-learning-table">
    <caption class="sr-only">Rincian nilai pre-test dan post-test materi Bad Ticket per CTP</caption>
    <thead><tr><th scope="col">CTP</th><th scope="col">Peserta</th><th scope="col">Kehadiran</th><th scope="col">Nilai lengkap</th><th scope="col">Cakupan</th><th scope="col">Pre-test</th><th scope="col">Post-test</th><th scope="col">Selisih</th></tr></thead>
    <tbody>${rows.map(row => {
     const gain = row.pairs ? row.post-row.pre : null;
     const channelIcon = DASH_CHANNELS.find(item=>item.label===row.channel)?.icon;
     return `<tr><th scope="row"><span class="hard-skill-metric-channel">${channelIcon ? dashboardChannelIcon(channelIcon) : ''}${el(row.channel)}</span></th>
      <td>${hardSkillNumber.format(row.participants)}</td><td>${hardSkillNumber.format(row.attendance)}</td><td><strong>${hardSkillNumber.format(row.pairs)}</strong> pasangan</td>
      <td>${row.attendance ? hardSkillScore.format(100*row.pairs/row.attendance)+'%' : '—'}</td>
      <td>${row.pairs ? hardSkillScore.format(row.pre) : '—'}</td><td>${row.pairs ? hardSkillScore.format(row.post) : '—'}</td>
      <td><span class="hard-skill-learning-delta ${gain>0?'is-up':gain<0?'is-down':''}">${gain===null?'—':(gain>0?'+':'')+hardSkillScore.format(gain)+' poin'}</span></td></tr>`;
    }).join('')}</tbody></table></div>
   <p class="hard-skill-impact-note">Cakupan = nilai lengkap ÷ kehadiran. Peserta yang mengikuti beberapa sesi dapat muncul lebih dari sekali dalam kehadiran dan pasangan nilai. Nilai yang tidak tersedia tidak dihitung sebagai nol.</p>
  </div>
 </div>`;
}

function hardSkillImpactByChannel(impact) {
 if (!impact?.byChannel?.length) return '';
 const values = impact.byChannel.flatMap(channel=>channel.services.filter(service=>service.participants>0).flatMap(service=>[service.before,service.after])).filter(Number.isFinite);
 const peak = Math.max(1,...values);
 const step = 10 ** Math.floor(Math.log10(peak));
 const maximum = Math.ceil(peak/step)*step;
 const dateLabel=value=>value?new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z')):'';
 const periodLabel=impact.from&&impact.to?`${dateLabel(impact.from)} – ${dateLabel(impact.to)}`:'Periode tidak diketahui';
 const bar=(label,value,tone)=>`<div class="hard-skill-impact-column"><strong>${hardSkillNumber.format(value)}</strong><div class="hard-skill-impact-column-track"><i class="${tone}" style="height:${Math.max(value?4:0,100*value/maximum)}%"></i></div><span>${label}</span></div>`;
 const charts=impact.byChannel.filter(channel=>channel.participants>0).map(channel=>`<article class="hard-skill-impact-chart">
  <header><h5>${el(channel.channel)}</h5><span>${hardSkillCount(channel.participants,'peserta training')}</span></header>
  ${channel.services.map(service=>{
   if (!service.participants) return `<section class="hard-skill-impact-service"><h6>Bad Ticket ${el(service.name)}</h6><p>Jendela data 30 hari belum tercakup.</p></section>`;
   const delta=service.after-service.before;
   const pct=service.before?100*delta/service.before:null;
   const tone=delta<0?'is-down':delta>0?'is-up':'is-same';
   const direction=delta<0?'Turun':delta>0?'Naik':'Tetap';
   return `<section class="hard-skill-impact-service"><h6>Bad Ticket ${el(service.name)} <small>${hardSkillNumber.format(service.participants)} peserta tercakup</small></h6>
    <div class="hard-skill-impact-column-chart" role="img" aria-label="${el(channel.channel)} ${el(service.name)}: ${service.before} temuan sebelum, ${service.after} temuan sesudah training">
     ${bar('Sebelum',service.before,'before')}${bar('Sesudah',service.after,tone)}</div>
    <p class="hard-skill-impact-change ${tone}">${direction} ${hardSkillNumber.format(Math.abs(delta))} temuan${pct===null?' · persentase tidak tersedia (awal 0)':` · ${hardSkillScore.format(Math.abs(pct))}%`}</p>
   </section>`;
  }).join('')}</article>`).join('');
 return `<p class="hard-skill-impact-chart-context"><strong>CTP: ${el(impact.scopeChannel||'Semua CTP')}</strong> · Periode training ${el(periodLabel)}<br>Setiap batang membandingkan total bulan sebelum training dengan bulan training. Skala semua grafik sama: 0–${hardSkillNumber.format(maximum)} temuan.</p>
 <div class="hard-skill-impact-chart-grid">${charts}</div><div class="hard-skill-table-wrap"><table class="hard-skill-table">
  <caption>Temuan Bad Ticket sebelum–sesudah training per CTP</caption>
  <thead><tr><th scope="col">CTP</th><th scope="col">Layanan</th><th scope="col">Peserta tercakup / kohort</th><th scope="col">Bulan sebelumnya</th><th scope="col">Bulan training</th><th scope="col">Perubahan</th></tr></thead>
  <tbody>${impact.byChannel.flatMap(channel => channel.services.map(service => {
   const delta = service.after-service.before;
   const percent = service.before ? 100*delta/service.before : null;
   return `<tr><th scope="row">${el(channel.channel)}</th><td>${el(service.name)}</td>
    <td>${hardSkillNumber.format(service.participants)} / ${hardSkillNumber.format(channel.participants)}</td>
    <td>${service.participants ? hardSkillNumber.format(service.before) : '—'}</td><td>${service.participants ? hardSkillNumber.format(service.after) : '—'}</td>
    <td class="${service.participants && delta<0?'is-up':service.participants && delta>0?'is-down':''}">${!service.participants?'Belum tercakup':percent===null?'— (awal 0)':(percent>0?'+':'')+hardSkillScore.format(percent)+'%'}</td></tr>`;
  })).join('')}</tbody></table></div>
  <p class="hard-skill-impact-note">Kohort mengikuti tanggal kehadiran pertama yang tercatat pada training Bad Ticket, per NIK + CTP + metode. Peserta yang mengikuti Online dan Offline masuk ke kedua daftar sesuai tanggal masing-masing. Rentang tiket diperiksa per layanan dan CTP. Angka menghitung baris temuan; satu tiket bisa memiliki lebih dari satu temuan. Nol berarti tidak ditemukan temuan dalam sumber, bukan bukti seluruh tiket bebas kesalahan.</p>`;
}

function hardSkillImpactParticipantTable(impact) {
 const participants = impact.participantDetails || [];
 if (!participants.length) return '';
 const months=[];
 if (impact.from && impact.to) {
  const cursor=new Date(`${impact.from.slice(0,7)}-01T00:00:00Z`);
  const end=impact.to.slice(0,7);
  if (impact.from.slice(0,7)===end) cursor.setUTCMonth(cursor.getUTCMonth()-1);
  while (cursor.toISOString().slice(0,7)<=end) {
   months.push(cursor.toISOString().slice(0,7));
   cursor.setUTCMonth(cursor.getUTCMonth()+1);
  }
 }
 const monthLabel=value=>new Intl.DateTimeFormat('id-ID',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${value}-01T00:00:00Z`));
 const ticketCounts=row=>['Fixed','Mobile'].map(name=>row.services.find(service=>service.name===name));
 const serviceMonth=(service,row,month)=>{
  if (service?.monthly && service.coverage) {
   const start=`${month}-01`;
   const end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
   return service.coverage.from<=start && service.coverage.to>=end ? Number(service.monthly[month] || 0) : null;
  }
  const trainingMonth=row.date?.slice(0,7);
  const prior=trainingMonth ? new Date(Date.UTC(Number(trainingMonth.slice(0,4)),Number(trainingMonth.slice(5,7))-2,1)).toISOString().slice(0,7) : '';
  if (!service?.complete) return null;
  if (month===trainingMonth) return service.after;
  if (month===prior) return service.before;
  return null;
 };
 const monthFor=(row,month)=>{
  const values=ticketCounts(row).map(service=>serviceMonth(service,row,month));
  return values.every(Number.isFinite) ? values.reduce((sum,value)=>sum+value,0) : null;
 };
 const totalFor=row=>{
  const values=months.map(month=>monthFor(row,month));
  return values.length && values.every(Number.isFinite) ? values.reduce((sum,value)=>sum+value,0) : null;
 };
 const filterKeys=['job','areaSite','region','unit'];
 const methodTable=(method,title)=>{
  const source=participants.filter(row=>String(row.method).toLowerCase()===method.toLowerCase());
  const filters=hardSkillImpactFilters[method];
  for (const key of filterKeys) {
   if (filters[key] && !source.some(row=>row[key]===filters[key])) filters[key]='';
  }
  const search=filters.q.trim().toLocaleLowerCase('id-ID');
  const filtered=source.filter(row=>totalFor(row)!==null && (!search || `${row.name} ${row.id}`.toLocaleLowerCase('id-ID').includes(search))
   && filterKeys.every(key=>!filters[key] || row[key]===filters[key]));
  const selectFilter=(key,label)=>{
   const values=[...new Set(source.map(row=>row[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id-ID'));
   return `<label>${label}<select data-hard-skill-impact-filter="${key}"><option value="">Semua ${label}</option>${values.map(value=>`<option value="${el(value)}"${value===filters[key]?' selected':''}>${el(value)}</option>`).join('')}</select></label>`;
  };
  const ranked=filtered.sort((a,b)=>totalFor(b)-totalFor(a) || String(a.name).localeCompare(String(b.name),'id-ID')).slice(0,5);
  return `<section class="hard-skill-impact-method-group" data-hard-skill-impact-method="${method}"><header><h5>${title}</h5><span>${method} · ${hardSkillCount(source.length,'peserta')}</span></header>
  <div class="hard-skill-impact-filters">
   <label>Nama / NIK<input id="hardSkillImpactSearch${method}" type="search" data-hard-skill-impact-filter="q" value="${el(filters.q)}" placeholder="Cari nama atau NIK"></label>
   ${selectFilter('job','JOB')}${selectFilter('areaSite','Area / Site')}${selectFilter('region','Region')}${selectFilter('unit','Unit Name')}
  </div><p>Menampilkan ${hardSkillCount(ranked.length,'peserta')} dengan Total Bad Ticket tertinggi dari ${hardSkillCount(filtered.length,'peserta')} yang tercakup.</p>
  ${ranked.length?`<div class="hard-skill-table-wrap"><table class="hard-skill-table hard-skill-impact-rank-table" aria-label="Top 5 Most Bad Ticket After Training ${title}">
   <thead><tr><th scope="col" rowspan="2">No</th><th scope="col" rowspan="2">NIK</th><th scope="col" rowspan="2">Nama</th><th scope="col" rowspan="2">JOB</th><th scope="col" rowspan="2">CTP</th><th scope="col" rowspan="2">Area / Site</th><th scope="col" rowspan="2">Region</th><th scope="col" rowspan="2">Unit</th><th scope="colgroup" colspan="${months.length+1}">Bad Ticket</th></tr>
   <tr>${months.map(month=>`<th scope="col">${el(monthLabel(month))}</th>`).join('')}<th scope="col">Total</th></tr></thead>
   <tbody>${ranked.map((row,index)=>{
    const total=totalFor(row);
    return `<tr><td class="is-num">${hardSkillNumber.format(index+1)}</td><td>${el(row.id || '—')}</td><td><strong>${el(row.name)}</strong></td>
     <td>${el(row.job || '—')}</td><td>${el(row.channel || '—')}</td><td>${el(row.areaSite || '—')}</td><td>${el(row.region || '—')}</td><td>${el(row.unit || '—')}</td>
     ${months.map(month=>{const value=monthFor(row,month);return `<td class="is-num">${value===null?'—':hardSkillNumber.format(value)}</td>`}).join('')}<td class="is-num"><strong>${total===null?'—':hardSkillNumber.format(total)}</strong></td></tr>`;
   }).join('')}</tbody>
  </table></div>`:`<p class="hard-skill-empty">Tidak ada peserta ${method} dengan Total Bad Ticket lengkap yang cocok dengan filter.</p>`}</section>`;
 };
 return `<div class="hard-skill-impact-roster" data-hard-skill-impact-roster><p>Top 5 diurutkan dari kolom Total, yaitu jumlah Bad Ticket Fixed + Mobile pada bulan-bulan yang tampil. Bulan dengan cakupan sumber belum lengkap tidak masuk peringkat.</p>
  ${methodTable('Offline','Bootcamp Hard Skill')}
  ${methodTable('Online','Refreshment Training')}</div>`;
}

function hardSkillTrainingImpact(impact) {
 if (!impact) return `<p class="hard-skill-empty">Analisis sebelum–sesudah belum tersedia pada sumber data ini.</p>`;
 if (!impact.participants) return `<p class="hard-skill-empty">Tidak ada peserta training Bad Ticket pada filter ini.</p>`;
 const dateLabel=value=>value?new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z')):'';
 const period=impact.from&&impact.to?`${dateLabel(impact.from)} – ${dateLabel(impact.to)}`:'periode terpilih';
 return `<section class="hard-skill-impact" aria-labelledby="hard-skill-impact-title">
  <header><h4 id="hard-skill-impact-title">Top 5 Most Bad Ticket After Training</h4>
   <p>${hardSkillCount(impact.participants,'peserta')} · Training ${el(period)} · ${el(impact.scopeChannel||'Semua CTP')}</p></header>
  ${hardSkillImpactParticipantTable(impact)}
  <p class="hard-skill-impact-note">NIK peserta dicocokkan dengan creator SIAD tiket. Bulan training mencakup tanggal sebelum dan sesudah hari training. Peringkat menunjukkan jumlah temuan yang tercatat, bukan tingkat kesalahan per total tiket.</p>
 </section>`;
}

function hardSkillBadTicketLearning(evaluation) {
 if (!evaluation?.pairs) return `<p class="hard-skill-empty">Belum ada pasangan nilai pre-test dan post-test Bad Ticket pada filter ini.</p>`;
 const gain = evaluation.post-evaluation.pre;
 return `<div class="hard-skill-learning-result">
  <div><span>Pasangan nilai</span><strong>${hardSkillNumber.format(evaluation.pairs)}</strong></div>
  <div><span>Rata-rata pre-test</span><strong>${hardSkillScore.format(evaluation.pre)}</strong></div>
  <div><span>Rata-rata post-test</span><strong>${hardSkillScore.format(evaluation.post)}</strong></div>
  <div><span>Perubahan</span><strong class="${gain>0?'is-up':gain<0?'is-down':''}">${gain>0?'+':''}${hardSkillScore.format(gain)} poin</strong></div>
 </div>`;
}

function hardSkillTrainingWorkbookSheets(report) {
 const period = dashboardTrialPeriodLabel();
 const learning = typeof dashboardLearningReport === 'function' ? dashboardLearningReport() : null;
 const groups = learning?.groups || [];
 const summaryRows = [
  ['Periode', period],
  ['Channel', dashboardChannelLabel()],
  ['Lokasi', dashboardLocationLabel()],
  ['Total Sesi', report?.totals?.sessions ?? 0],
  ['Total Peserta', report?.totals?.participants ?? 0],
  ['Total Kehadiran', report?.totals?.attendance ?? 0],
  ['Bootcamp Offline (Peserta)', report?.methods?.Offline?.participants ?? 0],
  ['Refreshment Online (Peserta)', report?.methods?.Online?.participants ?? 0],
  ['Rata-rata Pre-test Reguler', learning?.training?.pairPre ?? ''],
  ['Rata-rata Post-test Reguler', learning?.training?.pairPost ?? ''],
 ];
 const channelRows = groups.map(g => [
  g.label,
  g.training?.attendance ?? 0,
  g.training?.hard ?? 0,
  g.training?.regular ?? 0,
  g.training?.pairPre ?? '',
  g.training?.pairPost ?? '',
 ]);
 const sessionRows = (report?.details || []).map(row => [
  row.date || '',
  row.batch || '',
  row.title || row.material || '',
  row.method || '',
  row.function || '',
  row.placeLabel || '',
  row.region || '',
  row.unit || '',
  row.attendance ?? 0,
 ]);
 const ticketRows = hardSkillNationalDetailRows(report || {}).map(row => [
  hardSkillMonthLabel(row.month),
  row.channel,
  row.service,
  row.category,
  row.count,
  row.prior ?? '',
 ]);
 return [
  {name: 'Pre Post per CTP', headers: ['CTP','Peserta','Kehadiran','Pasangan nilai','Pre-test','Post-test','Gain poin'], rows: (report?.badTicketEvaluationByChannel || []).map(r => [r.channel,r.participants,r.attendance,r.pairs,r.pre ?? '',r.post ?? '',r.pairs ? r.post-r.pre : ''])},
  {name: 'Dampak per CTP', headers: ['CTP','Layanan','Kohort','Peserta tercakup','Temuan sebelum','Temuan sesudah','Perubahan persen'], rows: (report?.trainingImpact?.byChannel || []).flatMap(c => c.services.map(r => [c.channel,r.name,c.participants,r.participants,r.participants ? r.before : '',r.participants ? r.after : '',r.participants && r.before ? 100*(r.after-r.before)/r.before : '']))},
  {name: 'Ringkasan', headers: ['Metrik', 'Nilai'], rows: summaryRows},
  ...(channelRows.length ? [{name: 'Per Channel', headers: ['Channel', 'Peserta Training', 'Hard Skill', 'Reguler', 'Pre-test', 'Post-test'], rows: channelRows}] : []),
  ...(sessionRows.length ? [{name: 'Rincian Sesi', headers: ['Tanggal', 'Batch', 'Materi', 'Metode', 'Fungsi Kerja', 'Area/Site', 'Regional', 'Unit', 'Kehadiran'], rows: sessionRows}] : []),
  ...(ticketRows.length ? [{name: 'Bad Ticket', headers: ['Periode', 'CTP', 'Layanan', 'Kategori', 'Tiket', 'Periode Sebelumnya'], rows: ticketRows}] : []),
 ];
}

function jumpToHardSkillSection(target) {
 const panel = document.querySelector('details[data-learning-disclosure="hard"]');
 if (!panel) return;
 dashboardLearningOpen.add('hard');
 panel.open = true;
 if (target === 'sessions') {
  hardSkillSessionsOpen = true;
  const detailsEl = panel.querySelector('#hard-skill-session-details');
  if (detailsEl) detailsEl.open = true;
 }
 if (target === 'evaluation') {
  hardSkillEvaluationOpen = true;
  const evalEl = panel.querySelector('[data-hard-skill-eval]');
  if (evalEl) evalEl.open = true;
 }
 const tab = target==='bad-tickets' || target==='overview' ? 'bad-ticket' : 'training';
 if (hardSkillActiveTab!==tab) {
  const tabButton = panel.querySelector(`[data-hard-skill-view="${tab}"]`);
  if (tabButton) tabButton.click();
  else hardSkillActiveTab = tab;
 }
 const elTarget = panel.querySelector(`[data-training-section="${target}"]`)
  || (target === 'overview' ? panel.querySelector('.hard-skill-hero') : null);
 if (elTarget) {
  elTarget.scrollIntoView({behavior: 'smooth', block: 'start'});
 }
}

function dashboardHardSkillBody() {
 const comparison = hardSkillMoM();
 const showMoM = Boolean(comparison);
 const national = ctp==='All CTPs';
 const period = dashboardTrialPeriodLabel();
 const result = hardSkillResults.get(localLearningQuery());
 const report = result?.report;
 const coverage = hardSkillDateCoverage(report?.dates || report?.periodDates);
 const scope = [dashboardChannelLabel(),dashboardLocationLabel(),comparison?.label || period].filter(Boolean).join(' · ');
 const exportBtn = report ? `<button type="button" class="btn hard-skill-export-btn" data-training-export-excel>
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
  Export Excel
 </button>` : '';
 const header = `<header class="hard-skill-hero" data-training-section="overview"><div><h3>${hardSkillActiveTab==='training'?'Performance Training':'Performance Bad Ticket'} · ${el(dashboardChannelLabel())}</h3>
  <p>${el(scope)}${coverage?` · Data ${el(coverage)}`:''}</p></div>${exportBtn}</header>`;
 const tickets = hardSkillBadTickets(report?.badTickets,period,comparison,report);
 const analytics = !report ? '' : national ? hardSkillNationalAnalytics(report,period,comparison) : '';
 let body;
 if (!report) {
  const message = result?.status==='error'?'Rekap Hard Skill belum dapat dimuat.':'Memuat rekap Hard Skill…';
  body = `<p class="hard-skill-empty" role="status">${message}</p>`;
 } else {
  const prePostHtml = report.totals.attendance ? hardSkillEvaluation() : '';
  const ticketInner = national ? analytics : tickets + analytics;
  const ticketHtml = ticketInner ? `<section class="hard-skill-story-block" data-training-section="bad-tickets">
   ${ticketInner}</section>` : '';
  const trainingHtml = `<section class="hard-skill-story-block" data-training-section="training">
   <header class="hard-skill-story-head hard-skill-training-head"><h3>${hardSkillIconLabel('Performance Training',HARD_SKILL_OFFLINE_ICON)}</h3><p>Ringkasan peserta, sesi, dan materi berdasarkan periode serta CTP yang dipilih.</p></header>
   ${hardSkillTrainingHighlights(report)}
   ${report.totals.attendance?hardSkillTrainingSummary(report.trainingBreakdowns,dashboardChannelLabel(),showMoM?report.priorTrainingBreakdowns:null,''):
    `<p class="hard-skill-empty" role="status">${dashboardTrialWindow==='current'&&!report.periodDates?'Data bulan ini belum tersedia':'Data Hard Skill belum tersedia untuk filter ini.'}</p>`}
   ${report.totals.attendance?`<div data-training-section="sessions">${hardSkillDetails(report)}</div>`:''}
   ${prePostHtml?`<section class="hard-skill-story-block" data-training-section="evaluation">${prePostHtml}</section>`:''}
  </section>`;
  const impactHtml = `<section class="hard-skill-story-block" data-training-section="impact">
   <header class="hard-skill-story-head"><h3>4. Top 5 Most Bad Ticket After Training</h3><p>Lima peserta per metode dengan Total Bad Ticket tertinggi pada bulan-bulan yang tampil.</p></header>
   ${hardSkillTrainingImpact(report.trainingImpact)}</section>`;
  const localFollowup = typeof location!=='undefined' && ['127.0.0.1','localhost'].includes(location.hostname)
   ? `<section class="hard-skill-story-block hard-skill-october-followup" data-training-section="october-followup">
      <header class="hard-skill-story-head"><h3>5. Peserta Training Oktober · Bad Ticket Oktober–November</h3>
       <p>Analisis khusus seluruh CTP untuk Oktober–November 2026. Angka di bawah tidak mengikuti filter periode dan CTP dashboard.</p></header>
      <iframe title="Daftar peserta training Oktober dan temuan Bad Ticket Oktober–November" src="/local-training-oct-nov-2026" loading="lazy"></iframe>
     </section>` : '';
  body = `<div id="hard-skill-bad-ticket-panel" role="tabpanel" aria-labelledby="hard-skill-bad-ticket-tab" ${hardSkillActiveTab==='bad-ticket'?'':'hidden'}>${ticketHtml}</div>
   <div id="hard-skill-training-panel" role="tabpanel" aria-labelledby="hard-skill-training-tab" ${hardSkillActiveTab==='training'?'':'hidden'}>${trainingHtml}${impactHtml}${localFollowup}</div>`;
 }
 return `<div class="hard-skill-report" data-report-channel="${el(dashboardChannelLabel())}">
  <div class="hard-skill-view-tabs" role="tablist" aria-label="Jenis performance">
   <button type="button" id="hard-skill-bad-ticket-tab" role="tab" data-hard-skill-view="bad-ticket" aria-controls="hard-skill-bad-ticket-panel" aria-selected="${hardSkillActiveTab==='bad-ticket'}" tabindex="${hardSkillActiveTab==='bad-ticket'?0:-1}">Performance Bad Ticket</button>
   <button type="button" id="hard-skill-training-tab" role="tab" data-hard-skill-view="training" aria-controls="hard-skill-training-panel" aria-selected="${hardSkillActiveTab==='training'}" tabindex="${hardSkillActiveTab==='training'?0:-1}">Performance Training</button>
  </div>${header}${body}</div>`;
}

function dashboardHardSkillSection(scope) {
 if (ctp==='All CTPs') {
  const comparison = hardSkillMoM();
  const period = `Periode: ${comparison?.label || dashboardTrialPeriodLabel()}`;
  return dashboardLearningDisclosure('hard','Performance Bad Ticket & Training',period,'<div data-hard-skill-mount></div>');
 }
 return dashboardLearningDisclosure('hard','Performance Bad Ticket & Training',scope,'<div data-hard-skill-mount></div>');
}

function openDashboardBadTickets() {
 const panel = document.querySelector('details[data-learning-disclosure="hard"]');
 if (!panel) return;
 dashboardLearningOpen.add('hard');
 panel.querySelector('[data-hard-skill-view="bad-ticket"]')?.click();
 const tickets = panel.querySelector('.hard-skill-tickets');
 hardSkillNavigateToTickets = !tickets;
 panel.open = true;
 const target = tickets || panel.querySelector('summary');
 target?.focus({preventScroll:true});
 target?.scrollIntoView({block:'start'});
}

function bindDashboardHardSkill() {
 const panel = document.querySelector('details[data-learning-disclosure="hard"]');
 const mount = panel?.querySelector('[data-hard-skill-mount]');
 if (!mount) return;
 const redraw = (focusId='')=>{
  const scroll = mount.querySelector('.hard-skill-chart')?.scrollLeft || 0;
  mount.innerHTML = dashboardHardSkillBody();
  if (typeof bindTryoutAnalytics === 'function') bindTryoutAnalytics(mount);
  alignNumericTableCells(mount);
  const chart = mount.querySelector('.hard-skill-chart');
  if (chart) chart.scrollLeft = scroll;
  if (focusId) document.getElementById(focusId)?.focus({preventScroll:true});
  const tickets = mount.querySelector('.hard-skill-tickets');
  if (hardSkillNavigateToTickets && (tickets || !hardSkillResults.get(localLearningQuery())?.pending)) {
   hardSkillNavigateToTickets = false;
   const target = tickets || panel.querySelector('summary');
   target?.focus({preventScroll:true});
   target?.scrollIntoView({block:'start'});
  }
  const currentReport = hardSkillResults.get(localLearningQuery())?.report;
  if (currentReport && typeof refreshTrainingExecutiveSummary === 'function') {
   refreshTrainingExecutiveSummary(currentReport);
  }
 };
 const updateImpactRoster=(focusMethod='')=>{
  const report=hardSkillResults.get(localLearningQuery())?.report;
  const roster=mount.querySelector('[data-hard-skill-impact-roster]');
  if (!roster || !report?.trainingImpact) return;
  roster.outerHTML=hardSkillImpactParticipantTable(report.trainingImpact);
  if (focusMethod) {
   const input=mount.querySelector(`#hardSkillImpactSearch${focusMethod}`);
   input?.focus({preventScroll:true});
   input?.setSelectionRange(input.value.length,input.value.length);
  }
 };
 const updateNationalRanking=(focus='')=>{
  const report=hardSkillResults.get(localLearningQuery())?.report;
  const ranking=mount.querySelector('[data-hard-skill-national-ranking]');
  if (!ranking || !report) return;
  ranking.outerHTML=hardSkillNationalAgentRanking(report.badTicketAgentRanking);
  if (focus==='q') {
   const input=mount.querySelector('#hardSkillNationalRankSearch');
   input?.focus({preventScroll:true});
   input?.setSelectionRange(input.value.length,input.value.length);
  } else if (focus) {
   mount.querySelector(`[data-hard-skill-national-rank-filter="${focus}"]`)?.focus({preventScroll:true});
  }
 };
 const loadInlineChannel = async (channel=hardSkillInlineChannel,retry=false)=>{
  if (!panel.open || ctp!=='All CTPs') return;
  const baseQuery = localLearningQuery();
  const query = hardSkillInlineChannelQuery(channel);
  if (retry && hardSkillResults.get(query)?.status==='error') hardSkillResults.delete(query);
  const stored = hardSkillResults.get(query);
  let pending = stored?.pending;
  if (!pending && !stored?.report && stored?.status!=='error') {
   pending = fetch('/api/local-hard-skill?'+query).then(async response=>{
    if (!response.ok) throw Error('Hard Skill channel report unavailable');
    hardSkillResults.set(query,{report:await response.json()});
   }).catch(()=>hardSkillResults.set(query,{status:'error'}));
   hardSkillResults.set(query,{pending});
   if (retry) redraw();
  }
  if (pending) {
   await pending;
   if (panel.isConnected && panel.open && ctp==='All CTPs' && localLearningQuery()===baseQuery && hardSkillInlineChannel===channel) {
    redraw(mount.contains(document.activeElement)?document.activeElement.id:'');
   }
  }
 };
 const load = async ()=>{
  if (!panel.open) return;
  const query = localLearningQuery();
  if (query!==hardSkillLastQuery) {
   hardSkillLastQuery = query;
   resetHardSkillDrilldown();
   for (const path of hardSkillGrapariDrills.values()) {
    path.region = '';
    path.unit = '';
   }
  }
  const stored = hardSkillResults.get(query);
  let pending = stored?.pending;
  if (!pending && !stored?.report) {
   pending = fetch('/api/local-hard-skill?'+query).then(async response=>{
    if (!response.ok) throw Error('Hard Skill report unavailable');
    hardSkillResults.set(query,{report:await response.json()});
   }).catch(()=>hardSkillResults.set(query,{status:'error'}));
   hardSkillResults.set(query,{pending});
  }
  redraw();
  if (pending) {
   await pending;
   if (panel.isConnected && panel.open && localLearningQuery()===query) {
    redraw(mount.contains(document.activeElement)?document.activeElement.id:'');
   }
  }
  if (panel.isConnected && panel.open && ctp==='All CTPs' && localLearningQuery()===query && hardSkillResults.get(query)?.report) void loadInlineChannel();
 };
 panel.addEventListener('toggle',()=>{if(panel.isConnected) load();});
 mount.addEventListener('toggle',event=>{
  if (!event.target.isConnected) return;
  if (event.target.matches('[data-hard-skill-details]')) hardSkillSessionsOpen = event.target.open;
  if (event.target.matches('[data-hard-skill-eval]')) hardSkillEvaluationOpen = event.target.open;
  const ticket = event.target.dataset.hardSkillTicket;
  if (ticket) {
   if (event.target.open) hardSkillTicketOpen.add(ticket);
   else hardSkillTicketOpen.delete(ticket);
  }
 },true);
 mount.addEventListener('keydown',event=>{
  const slice = event.target.closest('[data-test-movement]');
  if (slice && (event.key==='Enter' || event.key===' ')) {
   event.preventDefault();
   setTestDeepDiveMovement(slice.dataset.testMovement);
   redraw();
   return;
  }
  const tab = event.target.closest('[data-hard-skill-gra-service],[data-hard-skill-channel],[data-hard-skill-view],[data-hard-skill-national-rank-service]');
  if (!tab) return;
  const targets = {
   ArrowLeft:tab.previousElementSibling || tab.parentElement.lastElementChild,
   ArrowRight:tab.nextElementSibling || tab.parentElement.firstElementChild,
   Home:tab.parentElement.firstElementChild,
   End:tab.parentElement.lastElementChild,
  };
  const next = targets[event.key];
  if (!next) return;
  event.preventDefault();
  next.click();
  if (!next.hasAttribute('data-hard-skill-channel')) next.focus();
 });
 mount.addEventListener('input',event=>{
  if (event.target.matches('[data-test-detail-filter="q"]')) {
   testDeepDiveFilters.q=event.target.value;
   redraw('test-detail-q');
   return;
  }
  if (event.target.matches('[data-hard-skill-impact-filter="q"]')) {
   const method=event.target.closest('[data-hard-skill-impact-method]')?.dataset.hardSkillImpactMethod;
   if (!method) return;
   hardSkillImpactFilters[method].q=event.target.value;
   updateImpactRoster(method);
   return;
  }
  if (event.target.matches('[data-hard-skill-national-rank-filter="q"]')) {
   hardSkillNationalRankFilters[hardSkillNationalRankService].q=event.target.value;
   updateNationalRanking('q');
   return;
  }
  if (event.target.matches('[data-topic-form] textarea')) {
   hardSkillTopicDraft = event.target.value;
   hardSkillTopicEditing = true;
  }
 });
 mount.addEventListener('submit',event=>{
  if (!event.target.matches('[data-topic-form]')) return;
  event.preventDefault();
  const stored = hardSkillSaveTopic(event.target.elements.topic.value);
  mount.querySelectorAll('[data-bootcamp-topic]').forEach(card=>{card.outerHTML=hardSkillTopicEditor();});
  mount.querySelector('[data-topic-editor] summary')?.focus({preventScroll:true});
  notify(stored?'Materi disimpan di browser ini.':'Penyimpanan browser tidak tersedia. Materi hanya tersimpan selama sesi ini.');
 });
 mount.addEventListener('change',event=>{
  const testDetailFilter=event.target.closest('[data-test-detail-filter]');
  if (testDetailFilter && testDetailFilter.dataset.testDetailFilter!=='q') {
   testDeepDiveFilters[testDetailFilter.dataset.testDetailFilter]=testDetailFilter.value;
   redraw();
   return;
  }
  if (event.target.matches('[data-test-detail-order]')) {
   setTestDeepDiveOrder(event.target.value);
   redraw();
   return;
  }
  const impactFilter=event.target.closest('[data-hard-skill-impact-filter]');
  if (impactFilter && impactFilter.dataset.hardSkillImpactFilter!=='q') {
   const method=impactFilter.closest('[data-hard-skill-impact-method]')?.dataset.hardSkillImpactMethod;
   if (!method) return;
   hardSkillImpactFilters[method][impactFilter.dataset.hardSkillImpactFilter]=impactFilter.value;
   updateImpactRoster();
   return;
  }
  const nationalRankFilter=event.target.closest('[data-hard-skill-national-rank-filter]');
  if (nationalRankFilter && nationalRankFilter.dataset.hardSkillNationalRankFilter!=='q') {
   const key=nationalRankFilter.dataset.hardSkillNationalRankFilter;
   hardSkillNationalRankFilters[hardSkillNationalRankService][key]=nationalRankFilter.value;
   updateNationalRanking(key);
   return;
  }
  const constructiveToggle = event.target.closest('[data-hard-skill-voc-constructive]');
  if (constructiveToggle) {
   hardSkillVocConstructiveOnly = constructiveToggle.checked;
   const report = hardSkillResults.get(localLearningQuery())?.report;
   const tbody = mount.querySelector('[data-hard-skill-voc-tbody]');
   if (tbody && report?.voc) tbody.innerHTML = hardSkillVocRowsHtml(report.voc);
  }
 });
 mount.addEventListener('click',event=>{
  if (event.target.closest('[data-test-detail-reset]')) {
   for (const key of Object.keys(testDeepDiveFilters)) testDeepDiveFilters[key]='';
   testDeepDiveSortKey='delta';
   testDeepDiveSortDir='desc';
   redraw();
   return;
  }
  const view = event.target.closest('[data-hard-skill-view]');
  if (view) { hardSkillActiveTab = view.dataset.hardSkillView; redraw(view.id); return; }
  const nationalRankTab=event.target.closest('[data-hard-skill-national-rank-service]');
  if (nationalRankTab) {
   hardSkillNationalRankService=nationalRankTab.dataset.hardSkillNationalRankService;
   updateNationalRanking();
   mount.querySelector(`#hard-skill-national-rank-${hardSkillNationalRankService.toLowerCase()}`)?.focus({preventScroll:true});
   return;
  }
  if (event.target.closest('[data-topic-cancel]')) {
   hardSkillTopicDraft = undefined;
   hardSkillTopicEditing = false;
   const card = event.target.closest('[data-bootcamp-topic]');
   card.outerHTML = hardSkillTopicEditor();
   mount.querySelector('[data-topic-editor] summary')?.focus({preventScroll:true});
   return;
  }
  const categoryButton = event.target.closest('[data-hard-skill-category-popup]');
  if (categoryButton) {
   const content = categoryButton.nextElementSibling;
   if (!(content instanceof HTMLTemplateElement)) return;
   const dialog = document.createElement('dialog');
   dialog.className = 'hard-skill-category-dialog';
   dialog.setAttribute('aria-label',categoryButton.getAttribute('aria-label'));
   dialog.append(content.content.cloneNode(true));
   dialog.querySelector('[data-category-popup-close]').addEventListener('click',()=>dialog.close());
   dialog.addEventListener('click',event=>{
    const rect = dialog.getBoundingClientRect();
    if (event.target===dialog && (event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom)) dialog.close();
   });
   dialog.addEventListener('close',()=>{dialog.remove();if(categoryButton.isConnected) categoryButton.focus();},{once:true});
   document.body.append(dialog);
   dialog.showModal();
   return;
  }
  const methodBtn = event.target.closest('[data-hard-skill-method]');
  if (methodBtn) {
   hardSkillMethodFilter = methodBtn.dataset.hardSkillMethod || 'all';
   hardSkillSessionsOpen = true;
   redraw();
   return;
  }
  const jumpBtn = event.target.closest('[data-training-jump]');
  if (jumpBtn) {
   jumpToHardSkillSection(jumpBtn.dataset.trainingJump);
   return;
  }
  if (event.target.closest('[data-training-export-excel]')) {
   const report = hardSkillResults.get(localLearningQuery())?.report;
   if (!report) {
    notify('Data Performance Training belum siap untuk diexport.');
    return;
   }
   savePdfBlob(makeDashboardWorkbook(hardSkillTrainingWorkbookSheets(report)),
    `LUNA-Performance-Training-${reportFrom.slice(0,7)}-${reportTo.slice(0,7)}.xlsx`);
   notify('Excel Performance Training berhasil disiapkan.');
   return;
  }
  const vocLevelBtn = event.target.closest('[data-hard-skill-voc-level]');
  if (vocLevelBtn) {
   hardSkillVocLevel = vocLevelBtn.dataset.hardSkillVocLevel;
   for (const pill of vocLevelBtn.parentElement.children) {
    const active = pill === vocLevelBtn;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
   }
   const report = hardSkillResults.get(localLearningQuery())?.report;
   const tbody = mount.querySelector('[data-hard-skill-voc-level-tbody]');
   if (tbody && report?.voc) tbody.innerHTML = hardSkillVocBreakdownRowsHtml(report.voc, Boolean(hardSkillMoM()));
   return;
  }
  const vocSentimentBtn = event.target.closest('[data-hard-skill-voc-sentiment]');
  if (vocSentimentBtn) {
   hardSkillVocSentiment = vocSentimentBtn.dataset.hardSkillVocSentiment;
   for (const pill of vocSentimentBtn.parentElement.children) {
    const active = pill === vocSentimentBtn;
    pill.classList.toggle('is-active', active);
    pill.setAttribute('aria-pressed', String(active));
   }
   const report = hardSkillResults.get(localLearningQuery())?.report;
   const tbody = mount.querySelector('[data-hard-skill-voc-tbody]');
   if (tbody && report?.voc) tbody.innerHTML = hardSkillVocRowsHtml(report.voc);
   return;
  }
  const testMethod = event.target.closest('[data-test-method]');
  if (testMethod) {
   setTestDeepDiveMethod(testMethod.dataset.testMethod);
   redraw();
   return;
  }
  const testProgram = event.target.closest('[data-test-program]');
  if (testProgram) {
   setTestDeepDiveProgram(testProgram.dataset.testProgram);
   redraw();
   return;
  }
  const testMovement = event.target.closest('[data-test-movement]');
  if (testMovement) {
   setTestDeepDiveMovement(testMovement.dataset.testMovement);
   redraw();
   return;
  }
  const testSort = event.target.closest('[data-test-sort]');
  if (testSort) {
   setTestDeepDiveSort(testSort.dataset.testSort);
   redraw();
   return;
  }
  const channelButton = event.target.closest('[data-hard-skill-channel]');
  if (channelButton) {
   hardSkillInlineChannel = channelButton.dataset.hardSkillChannel;
   if (hardSkillInlineChannel==='Call Center') hardSkillTicketOpen.add('contact-performance');
   if (hardSkillInlineChannel==='E-Care') hardSkillTicketOpen.add('ecare-performance');
   redraw();
   mount.querySelector(`[data-hard-skill-channel="${hardSkillInlineChannel}"]`)?.focus({preventScroll:true});
   void loadInlineChannel(hardSkillInlineChannel,true);
   return;
  }
  if (event.target.closest('[data-hard-skill-inline-retry]')) {
   void loadInlineChannel(hardSkillInlineChannel,true);
   return;
  }
  const serviceTab = event.target.closest('[data-hard-skill-gra-service]');
  if (serviceTab) {
   hardSkillGrapariService = serviceTab.dataset.hardSkillGraService;
   for (const tab of serviceTab.parentElement.children) {
    const selected = tab===serviceTab;
    tab.setAttribute('aria-selected',selected);
    tab.tabIndex = selected?0:-1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
   }
   return;
  }
  const siteAgentButton = event.target.closest('[data-hard-skill-site-agent],[data-hard-skill-site-sort]');
  if (siteAgentButton) {
   const drillKey = siteAgentButton.dataset.hardSkillSiteKey || siteAgentButton.dataset.hardSkillSiteSort;
   const [channelName,serviceName] = (drillKey || '').split(':');
   const card = siteAgentButton.closest('[data-hard-skill-service-card]');
   const ticket = hardSkillDisplayedTicket(channelName);
   const service = ticket?.performance?.services?.find(item=>item.name===serviceName);
   if (!card || !service) return;
   const drill = hardSkillSiteAgentDrills.get(drillKey) || {};
   if (siteAgentButton.hasAttribute('data-hard-skill-site-sort')) {
    drill.sort = drill.sort==='asc' ? 'desc' : 'asc';
   } else {
    const clicked = siteAgentButton.dataset.hardSkillSiteAgent;
    drill.site = drill.site===clicked ? '' : clicked;
   }
   hardSkillSiteAgentDrills.set(drillKey,drill);
   card.outerHTML = hardSkillTicketService(service,service.months || [],hardSkillMoM(),channelName);
   return;
  }
  const areaButton = event.target.closest('[data-hard-skill-gra-area],[data-hard-skill-gra-area-sort]');
  if (areaButton) {
   const overview = areaButton.closest('[data-hard-skill-gra-distribution]');
   const service = overview?.dataset.hardSkillGraDistribution;
   const report = hardSkillDisplayedTicket('GraPARI')?.services?.find(item=>item.service===service);
   if (!report) return;
   const path = hardSkillGrapariDrills.get(service) || {};
   if (areaButton.hasAttribute('data-hard-skill-gra-area-sort')) {
    path.areaSort = path.areaSort==='asc' ? 'desc' : 'asc';
   } else {
    const clicked = areaButton.dataset.hardSkillGraArea;
    path.area = path.area===clicked ? '' : clicked;
   }
   hardSkillGrapariDrills.set(service,path);
   overview.innerHTML = hardSkillGrapariOverview(report,hardSkillMoM());
   alignNumericTableCells(overview);
   return;
  }
  const drillButton = event.target.closest('[data-hard-skill-gra-drill]');
  if (drillButton) {
   const overview = drillButton.closest('[data-hard-skill-gra-distribution]');
   const service = overview.dataset.hardSkillGraDistribution;
   const report = hardSkillDisplayedTicket('GraPARI')?.services?.find(item=>item.service===service);
   if (!report) return;
   const path = hardSkillGrapariDrills.get(service) || {};
   const action = drillButton.dataset.hardSkillGraDrill;
   if (action==='region') path.region = drillButton.dataset.location;
   if (action==='unit') path.unit = drillButton.dataset.location;
   if (action==='sort') path.ascending = !path.ascending;
   if (action==='back') {
    if (path.unit) path.unit = '';
    else path.region = '';
   }
   hardSkillGrapariDrills.set(service,path);
   overview.innerHTML = hardSkillGrapariOverview(report,hardSkillMoM());
   alignNumericTableCells(overview);
   const next = action==='sort' ? 'sort' : path.region ? 'back' : 'region';
   (overview.querySelector(`[data-hard-skill-gra-drill="${next}"]`) || overview.querySelector('[data-hard-skill-gra-empty]'))?.focus();
   return;
  }
  const button = event.target.closest('[data-hard-skill-bucket],[data-hard-skill-breakdown]');
  if (!button) return;
  const field = button.dataset.hardSkillBucket?'bucket':'breakdown';
  const selected = button.dataset.hardSkillBucket || button.dataset.hardSkillBreakdown;
  resetHardSkillDrilldown();
  hardSkillSelection[field] = button.getAttribute('aria-pressed')==='true'?'':selected;
  hardSkillSessionsOpen = true;
  redraw(button.id);
 });
 load();
}

if (!document.documentElement.dataset.trainingJumpBound) {
 document.documentElement.dataset.trainingJumpBound = '1';
 document.addEventListener('click', event => {
  const jumpBtn = event.target.closest('[data-training-jump]');
  if (!jumpBtn || jumpBtn.closest('[data-hard-skill-mount]')) return;
  jumpToHardSkillSection(jumpBtn.dataset.trainingJump);
 });
}
