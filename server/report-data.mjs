import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync,gzipSync} from 'node:zlib';
import {localLearningReport} from '../scripts/local-learning.mjs';
import {hardSkillReport} from '../scripts/hard-skill-report.mjs';
import {askUnitDetails,localAskDrilldown} from '../scripts/local-ask-drilldown.mjs';
import {askFourMonthRanking} from '../scripts/ask-four-month-ranking.mjs';
import {askTappingMissing} from '../scripts/ask-tapping-missing.mjs';
import {getSupabaseConfig, getSupabaseDatasets, getSupabaseAskSummary, getSupabaseAskDashboard, getSupabaseAskRankingSource, getSupabaseAskTappingSource, getSupabaseAskMapSummary, readReportSnapshot, writeReportSnapshot} from './supabase-data.mjs';
import {getGrapariMapping} from './grapari-mapping.mjs';
import {askDecisionRecords} from './ask-confirmations.mjs';
import {askSiadStatuses} from './ask-review-context.mjs';

const reportPaths=new Set(['/api/local-learning','/api/local-hard-skill','/api/local-ask-summary','/api/local-ask-map','/api/local-ask-unit-details','/api/local-ask-drilldown','/api/local-ask-four-month-ranking','/api/local-ask-tapping-missing','/api/local-grapari','/api/local-grapari-locations']);
const cache=new Map();
const grapariMappingCache=new Map();
const renderedReports=new WeakMap();
const MAX_RENDERED_QUERIES=32;
const snapKey=(prefix,query)=>`${prefix}:${createHash('sha256').update(query).digest('hex').slice(0,32)}`;
function attachSiadPeriodStatus(ranked,statuses){
 if(!ranked?.rows||!statuses)return ranked;
 const periodEnd=ranked.months?.at(-1);
 const lookupMonth=periodEnd==='2026-02'?'2026-03':periodEnd;
 const map=statuses.get(lookupMonth)||statuses.get(periodEnd);
 if(!map)return ranked;
 for(const row of ranked.rows){
  if(row.employeeStatusForPeriod==null)row.employeeStatusForPeriod=map.get(String(row.id))??row.employeeStatus??'';
 }
 return ranked;
}
function renderedReport(source,key,render){
 let reports=renderedReports.get(source);
 if(!reports){reports=new Map();renderedReports.set(source,reports)}
 if(reports.has(key))return reports.get(key);
 const data=render();
 if(data==null)return null;
 const entry={text:JSON.stringify(data),gz:null};
 if(reports.size>=MAX_RENDERED_QUERIES)reports.delete(reports.keys().next().value);
 reports.set(key,entry);
 return entry;
}
function slimAskSummary(summary){
 if(!summary||typeof summary!=='object')return summary;
 const out={};
 for(const [month,entry] of Object.entries(summary)){
  if(!entry||typeof entry!=='object'){out[month]=entry;continue}
  const {rankingExtras,excludedPlacements,activeRoster,...rest}=entry;
  out[month]=rest;
 }
 return out;
}
function cachedGrapariMapping(cfg){
 const key=cfg.url+'|'+cfg.key;
 const cached=grapariMappingCache.get(key);
 if(cached&&Date.now()-cached.ts<60_000)return cached.pending;
 const pending=getGrapariMapping(cfg).catch(error=>{
  if(grapariMappingCache.get(key)?.pending===pending)grapariMappingCache.delete(key);
  throw error;
 });
 if(grapariMappingCache.size>=2)grapariMappingCache.delete(grapariMappingCache.keys().next().value);
 grapariMappingCache.set(key,{ts:Date.now(),pending});
 return pending;
}
const reportSupabaseConfig=kind=>(process.env.SUPABASE_REPORTS_ENABLED==='true'||(kind==='ask'&&process.env.SUPABASE_ASK_REPORTS_ENABLED==='true'))?getSupabaseConfig():null;

export async function reportData(request,{root=new URL('../deployment-data/',import.meta.url)}={}) {
 const url=new URL(request.url),path=url.pathname;
 if(!reportPaths.has(path)&&path!=='/local-hard-skill-documentation.png')return null;
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
 if(path==='/api/local-ask-map'||path==='/api/local-grapari')headers['Cache-Control']='private, max-age=60';
 if(path==='/api/local-learning'||path==='/api/local-hard-skill')headers['Cache-Control']='private, max-age=300';
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers});
 const read=async name=>{
  const key=new URL(name+'.json.gz',root).href;
  if(!cache.has(key))cache.set(key,readFile(new URL(key)).then(bytes=>JSON.parse(gunzipSync(bytes))).catch(error=>{cache.delete(key);throw error}));
  return cache.get(key);
 };
 try {
  if(path==='/local-hard-skill-documentation.png')return new Response(request.method==='HEAD'?null:await readFile(new URL('call-center-training-slide.png',root)),{headers:{...headers,'Content-Type':'image/png'}});
  let data,body;
  if(path==='/api/local-grapari'){
   if(process.env.SUPABASE_GRAPARI_MAP_ENABLED==='true'){
    const cfg=getSupabaseConfig();
    if(!cfg)throw new Error('Supabase GraPARI map credentials are not configured');
    data=await cachedGrapariMapping(cfg);
   }else data=await read('grapari-units');
  }
  else if(path==='/api/local-grapari-locations')data=await read('grapari-locations');
  else if(path.startsWith('/api/local-ask-')) {
   const cfg=reportSupabaseConfig('ask');
   if(path==='/api/local-ask-map') {
    const month=url.searchParams.get('month');
    if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month||''))return Response.json({error:'Invalid map month'},{status:400,headers});
    const summary=cfg?await getSupabaseAskMapSummary(cfg,{month}):(await read('ask')).summary?.[month];
    data=summary?{[month]:{csrLocations:summary.csrLocations||{},passLocations:summary.passLocations||{}}}:{};
   } else if(cfg && path==='/api/local-ask-summary' && url.searchParams.has('from') && url.searchParams.has('to')) {
    const result=await getSupabaseAskDashboard(cfg,{
     from:url.searchParams.get('from'),to:url.searchParams.get('to'),fallbackAsk:()=>read('ask').catch(()=>null)
    });
    headers['X-Ask-Months']=result.months.join(',');
    body=renderedReport(result,'summary:'+url.searchParams.get('from')+':'+url.searchParams.get('to'),()=>slimAskSummary(result.summary));
   } else if(cfg && path==='/api/local-ask-drilldown' && url.searchParams.has('from') && url.searchParams.has('to') && url.searchParams.get('view')!=='tryout') {
    let from=url.searchParams.get('from').slice(0,7),to=url.searchParams.get('to').slice(0,7);
    if(from>to)[from,to]=[to,from];
    if(url.searchParams.get('compare')==='previous'&&from<to){
     const prev=new Date(`${from}-01T00:00:00Z`);prev.setUTCMonth(prev.getUTCMonth()-1);
     from=prev.toISOString().slice(0,7);
    }
    const drillSnapKey=snapKey('drill',url.searchParams.toString());
    const cachedDrill=await readReportSnapshot(cfg,drillSnapKey,null);
    if(cachedDrill){
     body={text:JSON.stringify(cachedDrill),gz:null};
    }else{
     const source=await getSupabaseAskRankingSource(cfg,{from,to,fallbackAsk:()=>read('ask').catch(()=>null)});
     const drill=localAskDrilldown(source.ask,url.searchParams);
     if(drill)await writeReportSnapshot(cfg,drillSnapKey,drill,source.version||'');
     body=renderedReport(source.ask,path+'?'+url.searchParams.toString(),()=>drill);
    }
   } else if(cfg && path==='/api/local-ask-four-month-ranking' && url.searchParams.has('from') && url.searchParams.has('to') && !url.searchParams.has('months')) {
    let from=url.searchParams.get('from'),to=url.searchParams.get('to');
    if(from>to)[from,to]=[to,from];
    const rankSnapKey=snapKey('rank:v2',url.searchParams.toString());
    const cachedRank=await readReportSnapshot(cfg,rankSnapKey,null);
    if(cachedRank){
     body={text:JSON.stringify(cachedRank),gz:null};
    }else{
     const [source,statuses,decisions]=await Promise.all([
      getSupabaseAskRankingSource(cfg,{from,to,fallbackAsk:()=>read('ask').catch(()=>null)}),
      askSiadStatuses(cfg),askDecisionRecords(cfg)
     ]);
     const ranked=attachSiadPeriodStatus(askFourMonthRanking(source.ask,url.searchParams,null,[],false,statuses,null,decisions),statuses);
     if(ranked)ranked.availableMonths=source.availableMonths;
     if(ranked)await writeReportSnapshot(cfg,rankSnapKey,ranked,source.version||'');
     body=renderedReport(source.ask,path+'?'+url.searchParams.toString()+'#d='+Object.keys(decisions).length,()=>ranked);
    }
   } else if(cfg && path==='/api/local-ask-tapping-missing' && url.searchParams.has('from') && url.searchParams.has('to')) {
    let from=url.searchParams.get('from'),to=url.searchParams.get('to');
    if(from>to)[from,to]=[to,from];
    const source=await getSupabaseAskTappingSource(cfg,{from,to,fallbackAsk:()=>read('ask').catch(()=>null)});
    body=renderedReport(source.ask,path+'?'+url.searchParams.toString(),()=>{
     const missing=askTappingMissing(source.ask,url.searchParams);
     if(missing)missing.availableMonths=source.availableMonths;
     return missing;
    });
   } else if(cfg && path==='/api/local-ask-summary') {
    const summary=await getSupabaseAskSummary(cfg,{fallbackAsk:()=>read('ask').catch(()=>null)});
    body=renderedReport(summary,'summary',()=>slimAskSummary(summary));
   } else {
    const isRanking=path.endsWith('four-month-ranking');
    const [datasets,siadStatuses,decisions]=await Promise.all([
     cfg?getSupabaseDatasets(cfg,{fallbackAsk:()=>read('ask').catch(()=>null),kind:'ask'}):read('ask').then(ask=>({ask})),
     isRanking&&cfg?askSiadStatuses(cfg):Promise.resolve(null),
     isRanking&&cfg?askDecisionRecords(cfg):Promise.resolve({})
    ]);
    const ask=datasets.ask;
    if(path.endsWith('summary'))body=renderedReport(ask,'summary',()=>slimAskSummary(ask.summary));
    else if(isRanking)body=renderedReport(ask,path+'?'+url.searchParams.toString()+'#d='+Object.keys(decisions).length,()=>attachSiadPeriodStatus(askFourMonthRanking(ask,url.searchParams,null,[],false,siadStatuses,null,decisions),siadStatuses));
    else body=renderedReport(ask,path+'?'+url.searchParams.toString(),()=>path.endsWith('unit-details')?askUnitDetails(ask,url.searchParams):path.endsWith('tapping-missing')?askTappingMissing(ask,url.searchParams):localAskDrilldown(ask,url.searchParams));
   }
  } else {
   const cfg=reportSupabaseConfig('learning');
   const learning=cfg?(await getSupabaseDatasets(cfg,{fallbackAsk:()=>read('ask').catch(()=>null),fallbackLearning:()=>read('learning').catch(()=>null),kind:'learning'})).learning:await read('learning');
   body=renderedReport(learning,path+'?'+url.searchParams.toString(),()=>path.endsWith('hard-skill')?hardSkillReport(learning,url.searchParams):localLearningReport(learning,url.searchParams));
  }
  if(data==null&&body==null)return Response.json({error:'Invalid report scope'},{status:400,headers});
  const text=body?body.text:JSON.stringify(data);
  const acceptsGzip=/\bgzip\b/i.test(request.headers.get('accept-encoding')||'');
  if(acceptsGzip&&text.length>1024){
   const gz=body?(body.gz??=gzipSync(text)):gzipSync(text);
   return new Response(request.method==='HEAD'?null:gz,{headers:{...headers,'Content-Type':'application/json; charset=utf-8','Content-Encoding':'gzip','Vary':'Accept-Encoding'}});
  }
  return new Response(request.method==='HEAD'?null:text,{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
 }catch(err){console.error('reportData error:',err);return Response.json({error:'Reporting snapshot unavailable'},{status:503,headers})}
}
