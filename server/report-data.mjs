import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {localLearningReport} from '../scripts/local-learning.mjs';
import {hardSkillReport} from '../scripts/hard-skill-report.mjs';
import {askUnitDetails,localAskDrilldown} from '../scripts/local-ask-drilldown.mjs';
import {askFourMonthRanking} from '../scripts/ask-four-month-ranking.mjs';
import {askTappingMissing} from '../scripts/ask-tapping-missing.mjs';
import {getSupabaseConfig, getSupabaseDatasets, getSupabaseAskDashboard, getSupabaseAskRankingSource, getSupabaseAskTappingSource, getSupabaseAskMapSummary} from './supabase-data.mjs';
import {getGrapariMapping} from './grapari-mapping.mjs';
import {askDecisionRecords} from './ask-confirmations.mjs';
import {askSiadStatuses} from './ask-review-context.mjs';

const reportPaths=new Set(['/api/local-learning','/api/local-hard-skill','/api/local-ask-summary','/api/local-ask-map','/api/local-ask-unit-details','/api/local-ask-drilldown','/api/local-ask-four-month-ranking','/api/local-ask-tapping-missing','/api/local-grapari','/api/local-grapari-locations']);
const cache=new Map();
const grapariMappingCache=new Map();
const renderedReports=new WeakMap();
const MAX_RENDERED_QUERIES=32;
function renderedReport(source,key,render){
 let reports=renderedReports.get(source);
 if(!reports){reports=new Map();renderedReports.set(source,reports)}
 if(reports.has(key))return reports.get(key);
 const data=render();
 if(data==null)return null;
 const body=JSON.stringify(data);
 if(reports.size>=MAX_RENDERED_QUERIES)reports.delete(reports.keys().next().value);
 reports.set(key,body);
 return body;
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
     from:url.searchParams.get('from'),to:url.searchParams.get('to'),fallbackAsk:await read('ask').catch(()=>null)
    });
    headers['X-Ask-Months']=result.months.join(',');
    body=JSON.stringify(result.summary);
   } else if(cfg && path==='/api/local-ask-four-month-ranking' && url.searchParams.has('from') && url.searchParams.has('to') && !url.searchParams.has('months')) {
    let from=url.searchParams.get('from'),to=url.searchParams.get('to');
    if(from>to)[from,to]=[to,from];
    const [source,statuses,decisions]=await Promise.all([
     getSupabaseAskRankingSource(cfg,{from,to,fallbackAsk:await read('ask').catch(()=>null)}),
     askSiadStatuses(cfg),askDecisionRecords(cfg)
    ]);
    data=askFourMonthRanking(source.ask,url.searchParams,null,[],false,statuses,null,decisions);
    if(data)data.availableMonths=source.availableMonths;
   } else if(cfg && path==='/api/local-ask-tapping-missing' && url.searchParams.has('from') && url.searchParams.has('to')) {
    let from=url.searchParams.get('from'),to=url.searchParams.get('to');
    if(from>to)[from,to]=[to,from];
    const source=await getSupabaseAskTappingSource(cfg,{from,to,fallbackAsk:await read('ask').catch(()=>null)});
    data=askTappingMissing(source.ask,url.searchParams);
    if(data)data.availableMonths=source.availableMonths;
   } else {
   const ask=cfg?(await getSupabaseDatasets(cfg,{fallbackAsk:await read('ask').catch(()=>null),kind:'ask'})).ask:await read('ask');
   if(path.endsWith('summary'))body=renderedReport(ask,'summary',()=>ask.summary);
   else data=path.endsWith('unit-details')?askUnitDetails(ask,url.searchParams):path.endsWith('four-month-ranking')?askFourMonthRanking(ask,url.searchParams,null,[],false,cfg?await askSiadStatuses(cfg):null,null,cfg?await askDecisionRecords(cfg):{}):path.endsWith('tapping-missing')?askTappingMissing(ask,url.searchParams):localAskDrilldown(ask,url.searchParams);
   }
  } else {
   const cfg=reportSupabaseConfig('learning');
   const learning=cfg?(await getSupabaseDatasets(cfg,{fallbackAsk:await read('ask').catch(()=>null),fallbackLearning:await read('learning').catch(()=>null)})).learning:await read('learning');
   body=renderedReport(learning,path+'?'+url.searchParams.toString(),()=>path.endsWith('hard-skill')?hardSkillReport(learning,url.searchParams):localLearningReport(learning,url.searchParams));
  }
  return data==null&&body==null?Response.json({error:'Invalid report scope'},{status:400,headers}):new Response(request.method==='HEAD'?null:body??JSON.stringify(data),{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
 }catch(err){console.error('reportData error:',err);return Response.json({error:'Reporting snapshot unavailable'},{status:503,headers})}
}
