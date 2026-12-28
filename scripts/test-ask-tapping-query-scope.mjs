import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {reportData} from '../server/report-data.mjs';
import {askTappingMissing} from './ask-tapping-missing.mjs';
import {buildAskSummaryAndPlacements,invalidateReportCache} from '../server/supabase-data.mjs';

const directory=await mkdtemp(join(tmpdir(),'omniknow-tapping-scope-'));
const old={...process.env};
const originalFetch=globalThis.fetch;
const base={nik_siad:'FICTIONAL-1',employee_name:'Fictional One',job:'Agent',job_name:'Agent',ctp:'Call Center',regional:'Fictional Region',unit_name:'Fictional Unit',kuadran_ask:'HAHAKO (HA)',attitude:80,skill:80,knowledge:80,skor_akhir:80,kpi_included:true};
const rows=[
 {...base,periode_date:'2026-09-01',tapping_attitude:null,tapping_skill:null,tapping_knowledge:null},
 {...base,periode_date:'2026-10-01',tapping_attitude:null,tapping_skill:75,tapping_knowledge:null},
 {...base,periode_date:'2026-11-01',tapping_attitude:80,tapping_skill:80,tapping_knowledge:80}
];
try{
 await writeFile(join(directory,'ask.json.gz'),gzipSync(JSON.stringify({summary:{},placements:{}})));
 process.env.SUPABASE_URL='https://fictional.supabase.test';
 process.env.SUPABASE_SERVICE_ROLE_KEY='fictional-key';
 process.env.SUPABASE_ASK_REPORTS_ENABLED='true';
 let dataReads=0;
 globalThis.fetch=async url=>{
  const request=new URL(url);
  if(request.pathname.endsWith('/ask_monthly_confirmations'))return Response.json([]);
  if(request.pathname.endsWith('/rpc/cms_uploaded_months'))return Response.json(rows.map(row=>({bulan:row.periode_date.slice(0,7)})));
  assert.equal(request.pathname,'/rest/v1/ask_employees');
  dataReads++;
  assert.deepEqual(request.searchParams.getAll('periode_date'),['gte.2026-09-01','lt.2026-11-01']);
  assert(request.searchParams.get('select').includes('tapping_attitude'));
  assert(!request.searchParams.get('select').includes('to_1'));
  return new Response(JSON.stringify(rows.slice(0,2)),{headers:{'content-range':'0-1/2'}});
 };
 const root=pathToFileURL(directory+'/');
 const baseUrl='https://preview.example.test/api/local-ask-tapping-missing?from=2026-09&to=2026-10';
 const query=new URLSearchParams('from=2026-09&to=2026-10');
 const response=await reportData(new Request(baseUrl),{root});
 assert.equal(response.status,200);
 const actual=await response.json();
 const expected=askTappingMissing(buildAskSummaryAndPlacements(rows.slice(0,2),null).ask,query);
 assert.equal(actual.total,expected.total);
 assert.deepEqual(actual.rows,expected.rows);
 assert.deepEqual(actual.availableMonths,['2026-09','2026-10','2026-11']);
 const exported=await reportData(new Request(baseUrl+'&export=all'),{root});
 assert.equal(exported.status,200);
 assert.deepEqual((await exported.json()).rows,actual.rows);
 assert.equal(dataReads,1,'tapping page and export should share one scoped source');
 invalidateReportCache();
 await reportData(new Request(baseUrl),{root});
 assert.equal(dataReads,2,'ASK changes should invalidate the tapping source');
 console.log('PASS: Tapping reads selected months with only needed columns and reuses data for export.');
}finally{
 globalThis.fetch=originalFetch;
 invalidateReportCache();
 for(const key of Object.keys(process.env))if(!(key in old))delete process.env[key];
 Object.assign(process.env,old);
 await rm(directory,{recursive:true,force:true});
}
