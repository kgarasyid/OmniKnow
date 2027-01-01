import {readMonthlyDecisions,prepareMonthlyDecision,applyMonthlyDecisions,monthlyDecisionReport} from './ask-monthly-decisions.mjs';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { handleSurveyRequest } from '../api/survey-feed.js';
import { localLearningReport } from './local-learning.mjs';
import { hardSkillReport } from './hard-skill-report.mjs';
import { askUnitDetails, localAskDrilldown } from './local-ask-drilldown.mjs';
import { askFourMonthRanking } from './ask-four-month-ranking.mjs';
import { askZeroScoreReviewCases } from './ask-zero-score-review.mjs';
import { askAgentRoleAudit, markAlreadyAlignedJobEvents } from './ask-agent-role-audit.mjs';
import { buildAskReviewCases, askReviewCases } from './ask-review-cases.mjs';
import {locationEvents,planLocation} from './ask-location-sync.mjs';
import {askLocationTransferAudit} from './ask-location-transfer-audit.mjs';
import {buildOtherJobTransfers} from './ask-other-job-transfers.mjs';
import {readLocationConfirmations,saveLocationConfirmation} from './ask-location-confirmations.mjs';
import {previewResult,jobPreview,locationPreview} from './ask-transfer-preview.mjs';
import {applyMapping,planMapping,mappingValues} from './ask-mapping-sync.mjs';
import {mappingCases,mappingReport,mappingDecisions,saveMapping} from './ask-mapping-review.mjs';
import {confirmedHistory} from './ask-confirmed-history.mjs';
import { validateTransferConfirmation, readTransferConfirmations, saveTransferConfirmation, deleteTransferConfirmation, finalizeTransferReview } from './ask-transfer-confirmations.mjs';
import { fillMissingSiadStartDates } from './ask-siad-start-date.mjs';
import { applyAskTransferKpiOverrides } from './ask-transfer-kpi-overrides.mjs';
import { askTappingMissing } from './ask-tapping-missing.mjs';
import { trainingResults } from '../server/training-results.mjs';
import { handleCmsRequest } from '../server/cms.mjs';
import { reportData } from '../server/report-data.mjs';
import { getSupabaseConfig, buildAskSummaryAndPlacements } from '../server/supabase-data.mjs';
import {fetchAskExcelSyncData,planAskExcelSync} from './ask-excel-sync.mjs';

const supabaseReportsRequested = process.env.SUPABASE_REPORTS_ENABLED === 'true' || process.env.SUPABASE_ASK_REPORTS_ENABLED === 'true';
if (supabaseReportsRequested && !getSupabaseConfig()) {
  throw new Error('Supabase reports requested: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local before starting npm run dev.');
}

const args = process.argv.slice(2);
const isPreview = args.includes('--dist');
const trainingResultsDemo = args.includes('--training-results-demo');
const portIndex = args.indexOf('--port');
const port = Number(portIndex >= 0 ? args[portIndex + 1] : process.env.PORT || (isPreview ? 4173 : 5173));
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Provide a port from 1 to 65535.');
const entry = new URL(isPreview ? '../dist/index.html' : '../index.html', import.meta.url);
try { await readFile(entry); } catch { throw new Error(isPreview ? 'Build first: npm run build' : 'Missing index.html'); }

const askDirectoryIndex = args.indexOf('--ask-dir');
const explicitAskDirectory = askDirectoryIndex >= 0 ? args[askDirectoryIndex + 1] : null;
if (askDirectoryIndex >= 0 && !explicitAskDirectory) throw new Error('Provide a directory after --ask-dir.');
const cleanAskDirectory = new URL('../private-data/ask-clean-2026/', import.meta.url);
const fullAskDirectory = new URL('../private-data/ask-raw-2026/', import.meta.url);
const bundledAskDirectory = new URL('../private-data/ask/', import.meta.url);
const hasCleanAskDirectory = !isPreview && !explicitAskDirectory &&
  await stat(cleanAskDirectory).then(info => info.isDirectory(), () => false);
const hasFullAskDirectory = !isPreview && !explicitAskDirectory &&
  await stat(fullAskDirectory).then(info => info.isDirectory(), () => false);
const hasBundledAskDirectory = !isPreview && !explicitAskDirectory &&
  await stat(bundledAskDirectory).then(info => info.isDirectory(), () => false);
const askDirectory = explicitAskDirectory || (hasCleanAskDirectory ? fileURLToPath(cleanAskDirectory) :
  hasFullAskDirectory ? fileURLToPath(fullAskDirectory) :
  hasBundledAskDirectory ? fileURLToPath(bundledAskDirectory) : null);
const askDetailsEnabled = !args.includes('--no-ask-details') && !isPreview;
let cleanAskRows = null;
const askData = askDirectory
  ? (hasCleanAskDirectory
      ? promisify(execFile)('python3', ['-B', fileURLToPath(new URL('./read-clean-ask.py', import.meta.url)), askDirectory],
          { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 })
          .then(({stdout}) => {
            cleanAskRows=JSON.parse(stdout);
            return buildAskSummaryAndPlacements(cleanAskRows, null).ask;
          })
      : promisify(execFile)('python3', ['-B', fileURLToPath(new URL('./read-ask-summary.py', import.meta.url)), askDirectory,
          ...(askDetailsEnabled ? ['--details'] : [])],
          { timeout: 120_000, maxBuffer: 32 * 1024 * 1024 })
          .then(({stdout}) => {
            const data = JSON.parse(stdout);
            return askDetailsEnabled ? data : {summary:data};
          }))
      .catch(error => { console.error('Could not read local ASK data:', error.message); return null; })
  : null;

const siadSnapshot = new URL('../private-data/data siad/SIAD 30NOV2026 clean.xlsx', import.meta.url);
const siadStatus = !isPreview && await stat(siadSnapshot).then(info => info.isFile(), () => false)
  ? promisify(execFile)('python3', ['-B', fileURLToPath(new URL('./read-siad-status.py', import.meta.url)), fileURLToPath(siadSnapshot)],
      { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 })
      .then(({stdout}) => JSON.parse(stdout))
      .catch(error => { console.error('Could not read local SIAD status:', error.message); return null; })
  : null;
const askIdentityOverrides = !isPreview
  ? await readFile(new URL('../private-data/ask-ranking-identity-overrides.json', import.meta.url), 'utf8')
      .then(source => JSON.parse(source), () => [])
  : [];
if (!Array.isArray(askIdentityOverrides)) throw new Error('ASK ranking identity overrides must be an array.');
const askRoleAuditData = !isPreview
  ? await readFile(new URL('../private-data/ask-job-transfers-2026.json', import.meta.url), 'utf8')
      .then(source => JSON.parse(source), () => null)
  : null;
const askLocationSiadData = !isPreview
  ? await readFile(new URL('../private-data/ask-siad-location-history-2026.json', import.meta.url), 'utf8')
      .then(source => JSON.parse(source), () => null)
  : null;
const otherJobConfirmationPath=new URL('../private-data/ask-other-job-confirmations-2026.json',import.meta.url);
const hiddenJobAuditIds=new Set(await readFile(new URL('../private-data/ask-hidden-job-audit-2026.json',import.meta.url),'utf8')
 .then(source=>JSON.parse(source).ids||[],error=>error.code==='ENOENT'?[]:Promise.reject(error)));
const hiddenLocationAuditNiks=new Set(await readFile(new URL('../private-data/ask-hidden-location-audit-2026.json',import.meta.url),'utf8')
 .then(source=>JSON.parse(source).niks||[],error=>error.code==='ENOENT'?[]:Promise.reject(error)));
const visibleLocationEvents=(rows,siad,records)=>locationEvents(rows,siad,records).filter(row=>!hiddenLocationAuditNiks.has(row.nik));
let activeMapping=await mappingDecisions();
const siadStatusByMonth=new Map((askLocationSiadData?.snapshots||[]).map(snapshot=>[
 snapshot.date.slice(0,7),
 new Map(snapshot.rows.filter(row=>!snapshot.ambiguousNiks?.includes(row.nik)).map(row=>[String(row.nik),row.employeeStatus]))
]));
function employeeStatusForMonth(nik,month){
 const source=month==='2026-02'?'2026-03':month;
 return siadStatusByMonth.get(source)?.get(String(nik))||'';
}

const zeroScoreKpiExclusions=JSON.parse(await readFile(new URL('../private-data/ask-zero-score-kpi-exclusions-2026.json',import.meta.url),'utf8').catch(()=>'{"months":[],"niks":[]}'));
const zeroScoreExcludedMonths=new Set(zeroScoreKpiExclusions.months||[]);
const zeroScoreExcludedNiks=new Set((zeroScoreKpiExclusions.niks||[]).map(String));
let monthlyKpiDecisions=await readMonthlyDecisions();
function applyDecisions(rows,records,events){
 const result=applyLegacyDecisions(rows,records,events);
 const mapped=applyMapping(result.rows,activeMapping);
 const monthly=applyMonthlyDecisions(mapped,monthlyKpiDecisions);
 return {...monthly,appliedRows:result.appliedRows+Object.values(activeMapping).filter(record=>record.after).length+monthly.appliedRows};
}
function applyLegacyDecisions(rows,records,events){
 const result=applyAskTransferKpiOverrides(rows,records,events);
 if(!zeroScoreExcludedMonths.size||!zeroScoreExcludedNiks.size)return result;
 return {...result,rows:result.rows.map(row=>{
  if(!zeroScoreExcludedNiks.has(String(row.nik_siad))||!zeroScoreExcludedMonths.has(String(row.periode_date).slice(0,7)))return row;
  return {...row,kpi_included:false,ask_transfer_kpi_override:false,kuadran_ask:'Non Kuadran',validasi_kpi:'Tidak Masuk KPI',catatan_validasi:'Keputusan Manda: nilai ASK 0 Jan–Nov 2026; penilaian belum lengkap; tidak masuk KPI'};
 })};
}
async function commitMappings(recordsToChange,remove=false){
 const next={...activeMapping};
 for(const record of recordsToChange){
  if(remove)delete next[record.id];
  else next[record.id]=record;
 }
 const originals=new Map(recordsToChange.map(record=>[record.id,record.original]));
 const baseline=cleanAskRows.map(row=>{
  const id=String(row.nik_siad)+'|'+String(row.periode_date).slice(0,7);
  return originals.has(id)?{...row,...originals.get(id)}:row;
 });
 const jobs=await readTransferConfirmations();
 const effective=applyMonthlyDecisions(applyMapping(applyLegacyDecisions(baseline,jobs,askRoleAuditData.rows).rows,next),monthlyKpiDecisions).rows;
 const ids=new Set(recordsToChange.map(record=>record.id));
 const updates=effective.filter(row=>ids.has(String(row.nik_siad)+'|'+String(row.periode_date).slice(0,7)))
  .map(row=>({nik:String(row.nik_siad),month:String(row.periode_date).slice(0,7),...mappingValues(row)}));
 if(updates.length!==ids.size)throw new Error('Baris ASK berubah. Muat ulang pratinjau.');
 await writeAskUpdates({mappingRecords:next,updates});
 cleanAskRows=baseline;
 activeMapping=next;
 locationBase=buildAskSummaryAndPlacements(baseline,null).ask;
 effectiveAskCache={key:null,data:null,pending:null};
}
let effectiveAskCache={key:null,data:null,pending:null};
const jobValues=r=>({job:r.job,kpi_included:r.kpi_included,kuadran_ask:r.kuadran_ask,validasi_kpi:r.validasi_kpi,catatan_validasi:r.catatan_validasi});
async function jobOriginals(nik,month,records){
 const saved=Object.values(records).filter(d=>d.nik===nik);
 const originals=Object.assign({},...saved.map(d=>d.original||{}));
 const missing=[];
 for(const row of cleanAskRows){
  const m=row.periode_date.slice(0,7);
  if(String(row.nik_siad)!==nik||m<month||originals[m])continue;
  if(String(row.catatan_validasi).includes('Konfirmasi perpindahan:'))missing.push(m);
  else originals[m]=jobValues(row);
 }
 if(missing.length){
  const child=spawn('python3',['-B',fileURLToPath(new URL('./read-ask-job-original.py',import.meta.url)),askDirectory]);
  const output=new Promise((resolve,reject)=>{
   let data='';
   child.stdout.on('data',part=>data+=part);
   child.on('error',reject);
   child.on('close',code=>code?reject(new Error('Backup unavailable')):resolve(data));
  });
  child.stdin.end(JSON.stringify({nik,months:missing}));
  Object.assign(originals,JSON.parse(await output));
  if(missing.some(m=>!originals[m]))throw new Error('Missing original JOB values');
 }
 return originals;
}
async function commitJob(record,records,remove=false){
 const {nik,month}=record,key=nik+'|'+month;
 const original=await jobOriginals(nik,month,records);
 const next={...records,[key]:{...record,original}};
 if(remove)delete next[key];
 const baseline=cleanAskRows.map(row=>{
  const m=row.periode_date.slice(0,7);
  return String(row.nik_siad)===nik&&original[m]?{...row,...original[m]}:row;
 });
 const effective=applyDecisions(baseline,next,askRoleAuditData.rows).rows;
 const updates=effective.filter(row=>String(row.nik_siad)===nik&&row.periode_date.slice(0,7)>=month)
  .map(row=>({nik,month:row.periode_date.slice(0,7),...jobValues(row)}));
 const base=buildAskSummaryAndPlacements(baseline,null).ask;
 const sync=await writeAskUpdates({updates,jobRecords:next});
 cleanAskRows=baseline;
 locationBase=base;
 effectiveAskCache={key:null,data:null,pending:null};
 return sync;
}
async function cancelDecision(input){
 if(input.type==='mapping'){
  const record=activeMapping[input.id];
  if(!record||record.confirmedAt!==input.confirmedAt)return {error:'Keputusan berubah. Muat ulang riwayat.'};
  if(!record.original)return {error:'Keputusan lama perlu dikonfirmasi ulang.'};
  const group=record.groupId
   ? Object.values(activeMapping).filter(item=>item.groupId===record.groupId)
   : [record];
  await commitMappings(group,true);return {removed:true};
 }
 const location=input.type==='location';
 const records=location?await readLocationConfirmations():await readTransferConfirmations();
 const key=location?input.id:input.nik+'|'+input.month;
 const record=records[key];
 if(!record||record.confirmedAt!==input.confirmedAt)return {error:'Keputusan berubah. Muat ulang riwayat.'};
 if(!location&&['keep','review'].includes(record.decision))return {removed:await deleteTransferConfirmation(record)};
 if(!location)return {removed:true,excelSync:await commitJob(record,records,true)};
 const plan=await planLocation({...record,decision:'no_move',note:record.note||'Pembatalan'},cleanAskRows,askLocationSiadData,records);
 delete plan.records[key];
 const base=buildAskSummaryAndPlacements(plan.rows,null).ask;
 const excelSync=await writeAskUpdates({updates:plan.updates,locationRecords:plan.records});
 cleanAskRows=plan.rows;
 locationBase=base;
 effectiveAskCache={key:null,data:null,pending:null};
 return {removed:true,excelSync};
}
let excelQueue=Promise.resolve();
function serializeExcel(action){
  const task=excelQueue.then(action);
  excelQueue=task.catch(()=>{});
  return task;
}
function writeAskUpdates(payload){
  return new Promise((resolve,reject)=>{
    const child=spawn('python3',['-B',fileURLToPath(new URL('./write-ask-transfer-excel.py',import.meta.url)),askDirectory],
      {stdio:['pipe','pipe','pipe']});
    let output='',error='';
    child.stdout.on('data',chunk=>{output+=chunk;if(output.length>100000)child.kill()});
    child.stderr.on('data',chunk=>{error+=chunk;if(error.length>100000)child.kill()});
    child.on('error',reject);
    child.on('close',code=>{
      if(code!==0)return reject(new Error(error||`Excel sync exited ${code}`));
      try{resolve(JSON.parse(output))}catch(cause){reject(cause)}
    });
    child.stdin.end(JSON.stringify(payload));
  });
}
// The local server can update its private Excel files while a web confirmation updates Supabase.
// A failed pass leaves the decision file and workbooks unchanged and is retried next minute.
if(!isPreview&&hasCleanAskDirectory&&supabaseReportsRequested){
 const cfg=getSupabaseConfig();
 async function syncSupabaseExcel(){
  try{
   await askData;
   if(!cleanAskRows)return;
   await serializeExcel(async()=>{
    const remote=await fetchAskExcelSyncData(cfg,monthlyKpiDecisions);
    const plan=planAskExcelSync(remote.records,monthlyKpiDecisions,remote.rows,cleanAskRows);
    if(plan.conflicts.length)console.warn(`ASK Excel sync: ${plan.conflicts.length} rows need manual review (newer local decision, missing or duplicate row, or mismatched score).`);
    if(!plan.updates.length)return;
    const result=await writeAskUpdates({updates:plan.updates,monthlyRecords:plan.records});
    monthlyKpiDecisions=plan.records;
    effectiveAskCache={key:null,data:null,pending:null};
    console.info(`ASK Excel sync: ${plan.updates.length} decisions, ${result.files} workbooks updated.`);
   });
  }catch(error){console.error('ASK Excel sync failed; will retry:',error.message)}
 }
 void syncSupabaseExcel();
 const timer=setInterval(syncSupabaseExcel,60_000);
 timer.unref();
}
let locationBase=null;
async function effectiveLocalAskData(activeAt=''){
  const base=locationBase||await askData;
  if(!base||!cleanAskRows||!askRoleAuditData)return base;
  const confirmations=await readTransferConfirmations();
  const key=JSON.stringify([confirmations,activeMapping,activeAt,monthlyKpiDecisions]);
  if(effectiveAskCache.key===key){
    if(effectiveAskCache.data)return effectiveAskCache.data;
    if(effectiveAskCache.pending)return effectiveAskCache.pending;
  }
  const pending=Promise.resolve().then(()=>{
    const {rows,appliedRows}=applyDecisions(cleanAskRows,confirmations,askRoleAuditData.rows);
    if(activeAt){
      const eligibleAtEnd=new Set(rows.filter(row=>String(row.periode_date).slice(0,7)===activeAt&&row.kpi_included===true).map(row=>String(row.nik_siad)));
      const included=rows.filter(row=>eligibleAtEnd.has(String(row.nik_siad))&&row.kpi_included===true);
      const ask=buildAskSummaryAndPlacements(included,null).ask;
      for(const [month,summary] of Object.entries(ask.summary)){
        summary.activeRoster=[...new Set([
          ...Object.keys(ask.placements?.[month]||{}),
          ...Object.keys(summary.rankingExtras||{})
        ])];
      }
      return ask;
    }
    return appliedRows?buildAskSummaryAndPlacements(rows,null).ask:base;
  });
  effectiveAskCache={key,data:null,pending};
  try{
    const data=await pending;
    if(effectiveAskCache.key===key)effectiveAskCache={key,data,pending:null};
    return data;
  }catch(error){
    if(effectiveAskCache.key===key)effectiveAskCache={key:null,data:null,pending:null};
    throw error;
  }
}

const localGrapariMapping = !isPreview
  ? promisify(execFile)('python3', ['-B', fileURLToPath(new URL('./read-grapari-map.py', import.meta.url))],
      { timeout: 30000, maxBuffer: 1024 * 1024 })
      .then(({stdout}) => JSON.parse(stdout)).catch(() => null)
  : null;

async function learningDirectory(source) {
  const option = '--' + source + '-dir';
  const index = args.indexOf(option);
  if (index >= 0) {
    if (!args[index + 1] || args[index + 1].startsWith('--')) throw new Error('Provide a directory after ' + option);
    return args[index + 1];
  }
  if (source === 'training') {
    const cleaned = new URL('../private-data/data training dan bad ticket cleaning/', import.meta.url);
    const workbook = new URL('DATA TRAINING CLEAN FINAL.xlsx', cleaned);
    if (await stat(workbook).then(info => info.isFile(), () => false)) return fileURLToPath(cleaned);
  }
  const bundled = new URL('../private-data/' + source + '/', import.meta.url);
  return await stat(bundled).then(info => info.isDirectory(), () => false) ? fileURLToPath(bundled) : '';
}

const [trainingDirectory, tryoutDirectory] = isPreview ? ['', ''] :
  await Promise.all([learningDirectory('training'), learningDirectory('tryout')]);
const learningData = trainingDirectory || tryoutDirectory
  ? promisify(execFile)('python3', ['-B', fileURLToPath(new URL('./read-local-learning.py', import.meta.url)),
      trainingDirectory, tryoutDirectory, askDirectory || ''], {timeout:120_000, maxBuffer:16 * 1024 * 1024})
      .then(({stdout}) => JSON.parse(stdout))
      .catch(() => {
        console.error('Could not read the local Training or Tryout workbooks. Check the input folders and workbook formats.');
        return null;
      })
  : null;

function jsonResponse(request, response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  response.end(request.method === 'HEAD' ? undefined : JSON.stringify(data));
}

// Serve only the application. Repository files and local credentials are never exposed.
const server = createServer(async (request, response) => {
  if(request.url?.split('?')[0]==='/api/local-ask-monthly-decisions'){
    const {host,origin,'sec-fetch-site':site}=request.headers;
    if(isPreview||!['localhost:'+port,'127.0.0.1:'+port].includes(host)||(origin&&origin!=='http://'+host)||(site&&!['same-origin','none'].includes(site))||(request.method==='POST'&&origin!=='http://'+host))return jsonResponse(request,response,403,{error:'Local access only'});
    try{
      await askData;
      if(!cleanAskRows||!askRoleAuditData)return jsonResponse(request,response,503,{error:'Review bulanan memerlukan sumber ASK clean lokal.'});
      if(request.method==='POST'){
        let body='';for await(const chunk of request){body+=chunk;if(body.length>4096)return jsonResponse(request,response,413,{error:'Too large'})}
        const result=await serializeExcel(async()=>{
          const {records,updates}=prepareMonthlyDecision(JSON.parse(body),cleanAskRows,monthlyKpiDecisions);
          const jobs=await readTransferConfirmations();
          const baseline=applyMapping(applyLegacyDecisions(cleanAskRows,jobs,askRoleAuditData.rows).rows,activeMapping);
          const effective=applyMonthlyDecisions(baseline,records).rows;
          const keys=new Set(updates.map(({nik,month})=>`${nik}|${month}`));
          const monthlyUpdates=effective.filter(row=>keys.has(`${row.nik_siad}|${String(row.periode_date).slice(0,7)}`))
            .map(row=>({nik:String(row.nik_siad),month:String(row.periode_date).slice(0,7),
              kpi_included:row.kpi_included,kuadran_ask:row.kuadran_ask,
              validasi_kpi:row.validasi_kpi,catatan_validasi:row.catatan_validasi}));
          if(monthlyUpdates.length!==keys.size)throw new Error('Baris ASK berubah. Muat ulang data.');
          const excelSync=await writeAskUpdates({updates:monthlyUpdates,monthlyRecords:records});
          monthlyKpiDecisions=records;
          effectiveAskCache={key:null,data:null,pending:null};
          return {saved:true,excelSync};
        });
        return jsonResponse(request,response,200,result);
      }
      if(request.method!=='GET')return jsonResponse(request,response,405,{error:'Method not allowed'});
      const query=new URL(request.url,'http://localhost').searchParams;
      return jsonResponse(request,response,200,{available:true,rows:monthlyDecisionReport(cleanAskRows,monthlyKpiDecisions,query)});
    }catch(error){return jsonResponse(request,response,400,{error:error.message})}
  }

  if(request.url==='/api/local-ask-mapping-confirmations'&&request.method==='POST'){
    const {host,origin,'sec-fetch-site':site}=request.headers;
    if(isPreview||!['localhost:'+port,'127.0.0.1:'+port].includes(host)||origin!=='http://'+host||(site&&site!=='same-origin'))return jsonResponse(request,response,403,{error:'Local access only'});
    try{
      let body='';for await(const chunk of request){body+=chunk;if(body.length>4096)return jsonResponse(request,response,413,{})}
      await askData;
      const input=JSON.parse(body);
      const result=await serializeExcel(async()=>{
       const records=await readTransferConfirmations();
       const effective=applyDecisions(cleanAskRows,records,askRoleAuditData.rows).rows;
       const cases=mappingCases(effective,askLocationSiadData);
       const event=activeMapping[input.id]?.event||cases.find(r=>r.id===input.id);
       if(!event)return {error:'Kasus mapping tidak ditemukan.'};
       if((input.fromMonth&&input.fromMonth!==event.month||input.toMonth&&input.toMonth!==event.month)&&!(input.decision==='mapping'&&event.job==='CS SAR'&&event.expectedJob==='CS'))
        return {error:'Penerapan bulan berikutnya hanya untuk kasus CS SAR → CS.'};
       const fromMonth=input.fromMonth||event.month;
       const toMonth=input.toMonth||event.month;
       if(!/^2026-(0[1-9]|1[01])$/.test(fromMonth)||!/^2026-(0[1-9]|1[01])$/.test(toMonth)||fromMonth<event.month||toMonth<fromMonth)
        return {error:'Rentang bulan ASK tidak valid.'};
       let targets=[event];
       if(fromMonth!==event.month||toMonth!==event.month){
        const person=effective.filter(row=>String(row.nik_siad)===event.nik&&String(row.periode_date).slice(0,7)>=fromMonth&&String(row.periode_date).slice(0,7)<=toMonth)
         .sort((a,b)=>a.periode_date.localeCompare(b.periode_date));
        const byMonth=new Map(cases.filter(item=>item.nik===event.nik).map(item=>[item.month,item]));
        targets=[];
        for(const row of person){
         const month=String(row.periode_date).slice(0,7);
         const item=byMonth.get(month);
         if(!item||item.job!==event.job||item.expectedJob!==event.expectedJob||activeMapping[item.id])break;
         targets.push(item);
        }
       }
       if(!targets.length||targets[0].month!==fromMonth)return {error:'Bulan mulai tidak memiliki kasus yang sama. Pilih bulan lain.'};
       if(targets.some(item=>effective.some(row=>String(row.nik_siad)===item.nik&&row.periode_date.slice(0,7)===item.month&&row.ask_manual_job_decision)))return {error:'Bulan ini memiliki keputusan JOB/KPI manual. Ubah atau batalkan keputusan tersebut terlebih dahulu; mapping tidak dapat menimpanya.'};
       const plans=targets.map(item=>planMapping(input,item,effective,activeMapping[item.id]));
       const summary={...plans[0].summary,months:plans.flatMap(plan=>plan.summary.months)};
       const review=previewResult(input,summary);
       if(review)return review;
       const groupId=targets.length>1?event.id+'|'+Date.now():null;
       await commitMappings(plans.map(plan=>({...plan.record,id:plan.record.nik+'|'+plan.record.month,groupId})));
       return {saved:true};
      });
      return jsonResponse(request,response,result.error?400:200,result);
    }catch{return jsonResponse(request,response,500,{error:'Keputusan gagal disimpan.'})}
  }
  if(request.url === '/api/local-ask-other-job-confirmations' && request.method === 'POST'){
    const hosts=[`127.0.0.1:${port}`,`localhost:${port}`];
    const {host,origin,'sec-fetch-site':site}=request.headers;
    if(isPreview||!askLocationSiadData||!hosts.includes(host)||origin!==`http://${host}`||(site&&site!=='same-origin'))
      return jsonResponse(request,response,403,{error:'Local access only'});
    try{
      let body='';
      for await(const chunk of request){body+=chunk;if(body.length>4096)return jsonResponse(request,response,413,{error:'Too large'})}
      await askData;
      if(!cleanAskRows)return jsonResponse(request,response,503,{error:'Clean ASK workbook unavailable'});
      const events=buildOtherJobTransfers(cleanAskRows,askLocationSiadData,{},askRoleAuditData?.rows||[]);
      const saved=await saveLocationConfirmation(JSON.parse(body),events,otherJobConfirmationPath);
      return jsonResponse(request,response,saved?200:400,saved||{error:'Invalid confirmation'});
    }catch(error){console.error('Could not save other JOB confirmation:',error);return jsonResponse(request,response,500,{error:'Could not save confirmation'})}
  }
  if (request.url === '/api/local-ask-location-confirmations' && request.method === 'POST') {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (isPreview || !askLocationSiadData || !hosts.includes(host) || origin !== `http://${host}` || (site && site !== 'same-origin'))
      return jsonResponse(request,response,403,{error:'Local access only'});
    try{
      let body='';
      for await(const chunk of request){body+=chunk;if(body.length>4096)return jsonResponse(request,response,413,{error:'Too large'})}
      await askData;
      if(!cleanAskRows)return jsonResponse(request,response,503,{error:'Clean ASK workbook unavailable'});
      const input=JSON.parse(body);
      if(hiddenLocationAuditNiks.has(String(input.id||'').split('|')[0]))
        return jsonResponse(request,response,400,{error:'Kasus ini dikeluarkan dari daftar konfirmasi.'});
      const result=await serializeExcel(async()=>{
        let plan;
        const records=await readLocationConfirmations();
        try{plan=await planLocation(input,cleanAskRows,askLocationSiadData,records)}
        catch(error){return {error:error.message}}
        const review=previewResult(input,locationPreview(cleanAskRows,plan,records[input.id]));
        if(review)return review;
        const base=buildAskSummaryAndPlacements(plan.rows,null).ask;
        const excelSync=await writeAskUpdates({updates:plan.updates,locationRecords:plan.records});
        cleanAskRows=plan.rows;
        locationBase=base;
        effectiveAskCache={key:null,data:null,pending:null};
        return {id:plan.record.id,month:plan.record.month,decision:plan.record.decision,files:excelSync.files,incomplete:plan.updates.some(r=>!r.area||!r.regional||!r.business_model)};
      });
      return jsonResponse(request,response,result.error?400:200,result);
    }catch(error){console.error('Could not save ASK location confirmation:',error);return jsonResponse(request,response,500,{error:'Could not save confirmation'})}
  }
  if (request.url === '/api/local-ask-transfer-confirmations' && request.method === 'POST') {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (isPreview || !askRoleAuditData || !hosts.includes(host) || origin !== `http://${host}` || (site && site !== 'same-origin')) {
      return jsonResponse(request,response,403,{error:'Local access only'});
    }
    try {
      let body='';
      for await (const chunk of request) {
        body+=chunk;
        if (body.length>4096)return jsonResponse(request,response,413,{error:'Too large'});
      }
      await askData;
      const input=JSON.parse(body);
      const result=await serializeExcel(async()=>{
        const legacy=askRoleAuditData.rows;
        const events=input.eventId?buildOtherJobTransfers(cleanAskRows,askLocationSiadData,{},legacy):legacy;
        const record=validateTransferConfirmation(input,events);
        if(!record)return {error:'Pilih keputusan, isi alasan minimal 3 karakter dan nama minimal 2 karakter.'};
        const event=events.find(r=>r.nik===record.nik&&r.id===record.eventId);
        if(!event||event.currentJob==='Belum terpetakan')return {error:'JOB tujuan belum terpetakan.'};
        const records=await readTransferConfirmations();
        const activeRecords=Object.fromEntries(Object.entries(records).filter(([,item])=>
          !(item?.decision==='reopened'&&item.nik===record.nik&&
            (item.eventId||'')===(record.eventId||''))));
        if(activeRecords[record.nik+'|'+record.month])return {error:'Sudah ada keputusan untuk NIK dan bulan ASK ini.'};
        const summary=['keep','review'].includes(record.decision)
          ? {nik:record.nik,name:event.name,source:event.month,target:event.currentJob,months:[]}
          : jobPreview(cleanAskRows,legacy,activeRecords,record,event);
        if(!['keep','review'].includes(record.decision)&&!summary.months.length)return {error:'Tidak ada baris ASK terdampak untuk bulan pilihan.'};
        const review=previewResult(input,summary);
        if(review)return review;
        if(['keep','review'].includes(record.decision))return {...await saveTransferConfirmation(input,events),excelSync:{files:[]}};
        return {...record,excelSync:await commitJob(record,activeRecords)};
      });
      return jsonResponse(request,response,result.error?400:200,result);
    } catch {
      return jsonResponse(request,response,500,{error:'Could not save confirmation'});
    }
  }
  if(request.url==='/api/local-ask-transfer-confirmations'&&request.method==='DELETE'){
    const hosts=[`127.0.0.1:${port}`,`localhost:${port}`],{host,origin,'sec-fetch-site':site}=request.headers;
    if(isPreview||!askRoleAuditData||!hosts.includes(host)||origin!==`http://${host}`||(site&&site!=='same-origin'))return jsonResponse(request,response,403,{error:'Local access only'});
    try{
      let body='';for await(const chunk of request){body+=chunk;if(body.length>4096)return jsonResponse(request,response,413,{error:'Too large'})}
      await askData;
      const result=await serializeExcel(()=>cancelDecision(JSON.parse(body)));
      return jsonResponse(request,response,result.error?409:200,result);
    }catch{return jsonResponse(request,response,400,{error:'Invalid cancellation'})}
  }
  if (request.url === '/api/survey-feed' && request.method === 'POST') {
    let body = ''; for await (const chunk of request) { body += chunk; if(body.length>4096){response.writeHead(413);return response.end('Too large');} }
    const result = await handleSurveyRequest(new Request(`http://127.0.0.1:${port}/api/survey-feed`, {method:'POST',headers:request.headers,body}));
    response.writeHead(result.status,Object.fromEntries(result.headers));return response.end(await result.text());
  }
  let url;
  try {
    url = new URL(request.url, 'http://localhost');
  } catch {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    return response.end('Bad request');
  }
  const path = url.pathname;
  if (path === '/local-training-oct-nov-2026') {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (isPreview || !hosts.includes(host) || (site && site !== 'same-origin' && site !== 'none') ||
        (origin && origin !== `http://${host}`)) {
      response.writeHead(403, {'Content-Type':'text/plain; charset=utf-8'});
      return response.end('Local access only');
    }
    const report = await readFile(new URL('../private-data/reports/training-bad-ticket-oct-nov-2026.html', import.meta.url)).catch(() => null);
    if (!report) {
      response.writeHead(503, {'Content-Type':'text/plain; charset=utf-8'});
      return response.end('Run python3 -B private-data/reports/generate_oct_nov_followup.py first');
    }
    response.writeHead(200, {'Content-Type':'text/html; charset=utf-8', 'Content-Length':report.length,
      'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'});
    return response.end(request.method === 'HEAD' ? undefined : report);
  }

  if(path==='/api/local-ask-quadrant-review'&&request.method==='POST'){
    const hosts=[`127.0.0.1:${port}`,`localhost:${port}`];
    const {host,origin,'sec-fetch-site':site}=request.headers;
    if(isPreview||!hosts.includes(host)||origin!==`http://${host}`||(site&&site!=='same-origin'))return jsonResponse(request,response,403,{error:'Local access only'});
    try{
      let body='';for await(const chunk of request){body+=chunk;if(body.length>1024)return jsonResponse(request,response,413,{error:'Too large'})}
      const input=JSON.parse(body);
      const result=await finalizeTransferReview(input);
      return jsonResponse(request,response,result?200:400,result||{error:'Kasus review atau keputusan tidak valid'});
    }catch{return jsonResponse(request,response,500,{error:'Could not save review'})}
  }
  if (!['GET', 'HEAD'].includes(request.method) && !String(request.url || '').startsWith('/api/cms/')) {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    return response.end('Method not allowed');
  }
  if (path === '/api/local-ask-transfer-confirmations') {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (isPreview || !hosts.includes(host) || (site && site !== 'same-origin' && site !== 'none') ||
        (origin && origin !== `http://${host}`))return jsonResponse(request,response,403,{error:'Local access only'});
    try{return jsonResponse(request,response,200,await readTransferConfirmations())}
    catch{return jsonResponse(request,response,500,{error:'Could not read confirmations'})}
  }
  if(path === '/api/local-ask-other-job-confirmations'){
    const hosts=[`127.0.0.1:${port}`,`localhost:${port}`];
    const {host,origin,'sec-fetch-site':site}=request.headers;
    if(isPreview||!hosts.includes(host)||(site&&site!=='same-origin'&&site!=='none')||(origin&&origin!==`http://${host}`))
      return jsonResponse(request,response,403,{error:'Local access only'});
    try{return jsonResponse(request,response,200,await readLocationConfirmations(otherJobConfirmationPath))}
    catch{return jsonResponse(request,response,500,{error:'Could not read confirmations'})}
  }
  if(path === '/api/local-ask-location-confirmations'){
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if(isPreview||!hosts.includes(host)||(site&&site!=='same-origin'&&site!=='none')||(origin&&origin!==`http://${host}`))
      return jsonResponse(request,response,403,{error:'Local access only'});
    try{return jsonResponse(request,response,200,await readLocationConfirmations())}
    catch{return jsonResponse(request,response,500,{error:'Could not read confirmations'})}
  }
  if (path === '/ask-preparation-report' || path === '/ask-preparation-cases' || path === '/ask-cleaning-review') {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (isPreview || !hosts.includes(host) || (site && site !== 'same-origin' && site !== 'none') ||
        (origin && origin !== `http://${host}`)) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return response.end('Local access only');
    }
    const month = url.searchParams.get('month') || '2026-01';
    if (path === '/ask-cleaning-review' && !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      return response.end('Invalid month');
    }
    const reportFile = path === '/ask-preparation-cases' ? 'cases.html' : 'report.html';
    const report = path === '/ask-cleaning-review'
      ? await readFile(new URL(`../private-data/ask-cleaning-review/${month}.html`, import.meta.url)).catch(() => null)
      : await readFile(new URL(`../private-data/ask-pre-dashboard-2026/${reportFile}`, import.meta.url)).catch(() => null);
    if (!report) {
      response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      return response.end(path === '/ask-cleaning-review'
        ? `Run python3 -B scripts/ask-cleaning-review.py ${month} first`
        : 'Run python3 -B scripts/report-ask-pre-dashboard.py first');
    }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': report.length,
      'Cache-Control': 'no-store' });
    return response.end(request.method === 'HEAD' ? undefined : report);
  }
  if (path.startsWith('/api/cms/')) {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const req = new Request(url, { method: request.method, headers: request.headers, body: ['GET','HEAD'].includes(request.method) ? undefined : body });
    const res = await handleCmsRequest(req);
    const out = Buffer.from(await res.arrayBuffer());
    response.writeHead(res.status, { ...Object.fromEntries(res.headers.entries()), 'Content-Length': out.length });
    return response.end(request.method === 'HEAD' ? undefined : out);
  }
  if (getSupabaseConfig() && (path === '/api/local-learning' || path === '/api/local-hard-skill' || path.startsWith('/api/local-ask-'))) {
    const sbRes = await reportData(new Request(url, { method: request.method, headers: request.headers }));
    if (sbRes) {
      const out = Buffer.from(await sbRes.arrayBuffer());
      response.writeHead(sbRes.status, { ...Object.fromEntries(sbRes.headers.entries()), 'Content-Length': out.length });
      return response.end(request.method === 'HEAD' ? undefined : out);
    }
  }
  if (path === '/api/training-results') {
    const demoResults = [
      {synthetic:true,name:'Demo Agent Alpha',score:92,result:'Pass',submittedAt:'2026-11-26T02:00:00Z'},
      {synthetic:true,name:'Demo Agent Beta',score:72,result:'Needs improvement',submittedAt:'2026-11-26T01:30:00Z'}
    ];
    const result = await trainingResults(new Request(url, {method:request.method}), trainingResultsDemo ? {
      apiKey:'fictional-local-preview',
      fetcher:async () => Response.json({version:1,synthetic:true,results:demoResults})
    } : {});
    if (trainingResultsDemo && result.ok && request.method !== 'HEAD') {
      return jsonResponse(request,response,result.status,{...await result.json(),preview:'fictional'});
    }
    response.writeHead(result.status,Object.fromEntries(result.headers));
    return response.end(Buffer.from(await result.arrayBuffer()));
  }
  if (!learningData && ['/api/local-learning','/api/local-hard-skill','/local-hard-skill-documentation.png'].includes(path)) {
    const snapRes = await reportData(new Request(url, { method: request.method, headers: request.headers }));
    if (snapRes) {
      const out = Buffer.from(await snapRes.arrayBuffer());
      response.writeHead(snapRes.status, { ...Object.fromEntries(snapRes.headers.entries()), 'Content-Length': out.length });
      return response.end(request.method === 'HEAD' ? undefined : out);
    }
  }
  if (learningData && ['/api/local-learning','/api/local-hard-skill','/local-hard-skill-documentation.png'].includes(path)) {
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host) ||
        (site && site !== 'same-origin' && site !== 'none') || (origin && origin !== `http://${host}`)) {
      return jsonResponse(request, response, 403, {error:'Local access only'});
    }
    if (path === '/local-hard-skill-documentation.png') {
      const image = await readFile(new URL('../private-data/call-center-training-slide.png', import.meta.url)).catch(() => null);
      if (!image) return jsonResponse(request, response, 404, {error:'Documentation unavailable'});
      response.writeHead(200, {'Content-Type':'image/png','Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store'});
      return response.end(request.method === 'HEAD' ? undefined : image);
    }
    const data = await learningData;
    if (!data) return jsonResponse(request, response, 503, {error:'Local learning workbooks unavailable'});
    let reportDataInput = data;
    if (path === '/api/local-hard-skill' && !(data.voc && data.voc.length)) {
      const syncedVoc = await readFile(new URL('../private-data/voc-sheets-sync.json', import.meta.url), 'utf8').then(JSON.parse).catch(() => null);
      if (syncedVoc?.rows?.length) {
        reportDataInput = {
          ...data,
          voc: syncedVoc.rows.map(r => ({
            date: r.report_date,
            method: r.delivery_method,
            channel: r.ctp,
            area: r.area,
            region: r.region,
            unit: r.site_or_unit,
            program: r.program_name,
            materialScore: r.material_score,
            speakerScore: r.speaker_score,
            usefulnessScore: r.usefulness_score,
            avgScore: r.overall_score,
            highlight: r.useful_insight,
            comment: r.comment_text,
          })),
        };
      }
    }
    const report = path === '/api/local-hard-skill' ? hardSkillReport(reportDataInput, url.searchParams) : localLearningReport(data, url.searchParams);
    return jsonResponse(request, response, report ? 200 : 400, report ?? {error:'Invalid period'});
  }
  if (['/local-grapari-map', '/api/local-grapari', '/api/local-grapari-locations'].includes(path)) {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const site = request.headers['sec-fetch-site'];
    if (!hosts.includes(request.headers.host) || (site && site !== 'same-origin' && site !== 'none')) {
      return jsonResponse(request, response, 403, {error:'Local access only'});
    }
    const localMapData = path === '/api/local-grapari' ? 'grapari-units.json' : path === '/api/local-grapari-locations' ? 'grapari-locations.json' : null;
    try {
      if (path === '/api/local-grapari' && process.env.SUPABASE_GRAPARI_MAP_ENABLED === 'true') {
        const sbRes = await reportData(new Request(url, { method: request.method, headers: request.headers }));
        const out = Buffer.from(await sbRes.arrayBuffer());
        response.writeHead(sbRes.status, { ...Object.fromEntries(sbRes.headers.entries()), 'Content-Length': out.length });
        return response.end(request.method === 'HEAD' ? undefined : out);
      }
      if (path === '/api/local-grapari' && localGrapariMapping) {
        const mapping = await localGrapariMapping;
        if (mapping) return jsonResponse(request, response, 200, mapping);
      }
      if (localMapData) {
        const data = JSON.parse(await readFile(new URL('../private-data/' + localMapData, import.meta.url), 'utf8'));
        return jsonResponse(request, response, 200, data);
      }
      const html = await readFile(new URL('../grapari-map.html', import.meta.url));
      response.writeHead(200, {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store'});
      return response.end(request.method === 'HEAD' ? undefined : html);
    } catch {
      return jsonResponse(request, response, 404, {error:'Local GraPARI file unavailable'});
    }
  }
  if (askData && path === '/api/local-ask-summary') {
    const data = await effectiveLocalAskData(url.searchParams.get('activeAt')||'');
    return jsonResponse(request,response,data ? 200 : 503,data?.summary ?? {error:'ASK workbook unavailable'});
  }
  if(askData&&path==='/api/local-ask-zero-score-review'){
    const hosts=[`127.0.0.1:${port}`,`localhost:${port}`];
    const {host,origin,'sec-fetch-site':site}=request.headers;
    if(!hosts.includes(host)||(site&&site!=='same-origin'&&site!=='none')||
       (origin&&origin!==`http://${host}`))return jsonResponse(request,response,403,{error:'Local access only'});
    const data=await effectiveLocalAskData();
    if(!data)return jsonResponse(request,response,503,{error:'ASK workbook unavailable'});
    const query=new URLSearchParams({from:'2026-01',to:'2026-11',status:'excluded',export:'all'});
    const ranking=askFourMonthRanking(data,query,await siadStatus,askIdentityOverrides,false,siadStatusByMonth);
    const report=ranking?.available?askZeroScoreReviewCases(ranking.rows,false):null;
    if(report)for(const row of report.rows)row.employeeStatus=employeeStatusForMonth(row.nik,'2026-11');
    return jsonResponse(request,response,report?200:503,report||{error:'ASK Januari–November unavailable'});
  }
  if (askData && askRoleAuditData && path === '/api/local-ask-job-audit') {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (!hosts.includes(host) || (site && site !== 'same-origin' && site !== 'none') || (origin && origin !== `http://${host}`)) {
      return jsonResponse(request,response,403,{error:'Local access only'});
    }
    await askData;
    const confirmations=await readTransferConfirmations();
    const otherRows=cleanAskRows&&askLocationSiadData
      ? buildOtherJobTransfers(cleanAskRows,askLocationSiadData,await readLocationConfirmations(otherJobConfirmationPath),askRoleAuditData.rows):[];
    for(const row of otherRows)row.confirmation=confirmations[`${row.nik}|${row.month}`]||null;
    const combinedRows=markAlreadyAlignedJobEvents(fillMissingSiadStartDates([...askRoleAuditData.rows,...otherRows].filter(row=>!hiddenJobAuditIds.has(row.id)),askLocationSiadData).sort((a,b)=>a.month.localeCompare(b.month)||String(a.name).localeCompare(String(b.name),'id')||String(a.nik).localeCompare(String(b.nik))),applyDecisions(cleanAskRows,confirmations,askRoleAuditData.rows).rows);
    const locations=await readLocationConfirmations();
    const report=url.searchParams.get('history')==='1'
      ? confirmedHistory(combinedRows,visibleLocationEvents(cleanAskRows,askLocationSiadData,locations),confirmations,url.searchParams,{},cleanAskRows)
      : askAgentRoleAudit({...askRoleAuditData,rows:combinedRows},url.searchParams,confirmations);
    if(report?.rows)for(const row of report.rows)row.employeeStatusForCase=employeeStatusForMonth(row.nik,row.month);
    if(report&&!url.searchParams.has('history')){
      const scope=new URLSearchParams(url.searchParams);
      scope.delete('transition');
      scope.delete('janMatch');
      const all=confirmedHistory(combinedRows,Object.keys(locations).length?visibleLocationEvents(cleanAskRows,askLocationSiadData,locations):[],confirmations,scope,{},cleanAskRows);
      report.confirmationCounts=all.confirmationCounts;
    }
    return jsonResponse(request,response,report ? 200 : 400,report ?? {error:'Invalid ASK scope'});
  }
  if (askData && path === '/api/local-ask-review-cases') {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (!hosts.includes(host) || (site && site !== 'same-origin' && site !== 'none') || (origin && origin !== `http://${host}`)) {
      return jsonResponse(request,response,403,{error:'Local access only'});
    }
    await askData;
    if(!cleanAskRows)return jsonResponse(request,response,503,{error:'Clean ASK workbook unavailable'});
    const confirmations=await readTransferConfirmations();
    const effectiveRows=applyDecisions(cleanAskRows,confirmations,askRoleAuditData?.rows||[]).rows;
    if(url.searchParams.get('type')==='mapping'){
      const otherJobTransfers=askRoleAuditData&&askLocationSiadData?buildOtherJobTransfers(cleanAskRows,askLocationSiadData,await readLocationConfirmations(otherJobConfirmationPath),askRoleAuditData.rows):[];
      const report=mappingReport([...mappingCases(effectiveRows,askLocationSiadData,activeMapping).filter(r=>!activeMapping[r.id]?.event),...Object.values(activeMapping).filter(r=>r.event).map(r=>({...r.event,confirmation:r}))],url.searchParams,effectiveRows,askLocationSiadData,[...(askRoleAuditData?.rows||[]),...otherJobTransfers]);
      for(const row of report.rows)row.employeeStatusForCase=employeeStatusForMonth(row.nik,row.month);
      return jsonResponse(request,response,200,report);
    }
    const locationCase=url.searchParams.get('type')==='location';
    if(locationCase&&!askLocationSiadData)return jsonResponse(request,response,503,{error:'SIAD location history unavailable'});
    const report=locationCase
      ? askLocationTransferAudit(visibleLocationEvents(effectiveRows,askLocationSiadData,await readLocationConfirmations()),url.searchParams)
      : askReviewCases(buildAskReviewCases(effectiveRows),url.searchParams);
    if(report?.rows)for(const row of report.rows)row.employeeStatusForCase=employeeStatusForMonth(row.nik,row.month);
    return jsonResponse(request,response,report?200:400,report??{error:'Invalid ASK review scope'});
  }
  if (askData && askDetailsEnabled && ['/api/local-ask-unit-details', '/api/local-ask-drilldown', '/api/local-ask-four-month-ranking', '/api/local-ask-tapping-missing'].includes(path)) {
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    const {host, origin, 'sec-fetch-site':site} = request.headers;
    if (!hosts.includes(host) || (site && site !== 'same-origin' && site !== 'none') || (origin && origin !== `http://${host}`)) {
      return jsonResponse(request,response,403,{error:'Local access only'});
    }
    const data = await effectiveLocalAskData(url.searchParams.get('activeAt')||'');
    if (!data) return jsonResponse(request,response,503,{error:'ASK workbook unavailable'});
    let pendingByNik=null;
    if(path==='/api/local-ask-four-month-ranking'&&cleanAskRows&&askLocationSiadData&&askRoleAuditData){
      const confirmations=await readTransferConfirmations();
      const effective=applyDecisions(cleanAskRows,confirmations,askRoleAuditData.rows).rows;
      const scope=new URLSearchParams({from:url.searchParams.get('from')||'2026-01',to:url.searchParams.get('to')||'2026-11',confirmation:'pending',export:'all'});
      pendingByNik=new Map();
      const add=(item,type)=>{
        const nik=String(item.nik||'');
        if(!nik)return;
        const cases=pendingByNik.get(nik)||[];
        cases.push({type,month:item.month});
        pendingByNik.set(nik,cases);
      };
      const other=buildOtherJobTransfers(effective,askLocationSiadData,await readLocationConfirmations(otherJobConfirmationPath),askRoleAuditData.rows);
      const jobs=askAgentRoleAudit({...askRoleAuditData,rows:markAlreadyAlignedJobEvents([...askRoleAuditData.rows,...other].filter(row=>!hiddenJobAuditIds.has(row.id)),effective)},scope,confirmations);
      for(const item of jobs?.rows||[])add(item,'Perpindahan JOB');
      const locations=askLocationTransferAudit(visibleLocationEvents(effective,askLocationSiadData,await readLocationConfirmations()),scope);
      for(const item of locations?.rows||[])add(item,'Perpindahan CTP/Unit');
    }
    const report = path === '/api/local-ask-unit-details'
      ? askUnitDetails(data,url.searchParams) : path === '/api/local-ask-four-month-ranking'
      ? askFourMonthRanking(data,url.searchParams,await siadStatus,askIdentityOverrides,false,siadStatusByMonth,pendingByNik,monthlyKpiDecisions) : path === '/api/local-ask-tapping-missing'
      ? askTappingMissing(data,url.searchParams) : localAskDrilldown(data,url.searchParams);
    if(path==='/api/local-ask-four-month-ranking'&&report?.rows){
      const periodEnd=report.months?.at(-1);
      for(const row of report.rows)row.employeeStatusForPeriod=employeeStatusForMonth(row.id,periodEnd);
    }
    return jsonResponse(request,response,report ? 200 : 400,report ?? {error:'Invalid ASK scope'});
  }
  const assets = {'/dashboard-period.js':'text/javascript; charset=utf-8','/dashboard-insights.js':'text/javascript; charset=utf-8','/dashboard-downloads.js':'text/javascript; charset=utf-8','/survey-monitor.js':'text/javascript; charset=utf-8','/survey-feed-template.gs':'text/plain; charset=utf-8','/dashboard-workspace.js':'text/javascript; charset=utf-8','/dashboard-workspace.css':'text/css; charset=utf-8','/help.html':'text/html; charset=utf-8','/help.js':'text/javascript; charset=utf-8'};
  assets['/login-illustration.jpg'] = 'image/jpeg';
  assets['/login-illustration-hd.png'] = 'image/png';
  if (!isPreview) {
    assets['/ringkasan-ask.html'] = 'text/html; charset=utf-8';
  }
  assets['/logo/luna-logo.png'] = 'image/png';
  assets['/logo/luna-avatar-chatbot.png'] = 'image/png';
  assets['/logo/luna-wordmark.svg'] = 'image/svg+xml';
  assets['/logo/luna-wordmark-light.svg'] = 'image/svg+xml';
  assets['/manrope.woff2'] = 'font/woff2';
  assets['/manrope-OFL.txt'] = 'text/plain; charset=utf-8';
  assets['/dashboard-hard-skill.js'] = 'text/javascript; charset=utf-8';
  assets['/training-results.html'] = 'text/html; charset=utf-8';
  assets['/cms.html'] = 'text/html; charset=utf-8';
  assets['/cms.js'] = 'text/javascript; charset=utf-8';
  assets['/cms.css'] = 'text/css; charset=utf-8';
  if (path === '/cms') assets['/cms'] = 'text/html; charset=utf-8';
  if (path !== '/' && path !== '/index.html' && !assets[path]) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return response.end('Not found');
  }
  try {
    const resolvedPath = path === '/cms' ? '/cms.html' : path;
  if (path === '/cms') assets['/cms'] = 'text/html; charset=utf-8';
  const served = await readFile(assets[resolvedPath] ? new URL('.' + resolvedPath, new URL(isPreview ? '../dist/' : '../', import.meta.url)) : entry);
    response.writeHead(200, {
      'Content-Type': assets[path] || 'text/html; charset=utf-8',
      'Content-Length': served.length,
      'Cache-Control': 'no-store'
    });
    response.end(request.method === 'HEAD' ? undefined : served);
  } catch {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Could not read index.html');
  }
});
server.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => console.log(`LUNA ${isPreview ? 'build preview' : 'development'}: http://127.0.0.1:${port}\nRefresh your browser after editing. Ctrl+C stops the server.`));
