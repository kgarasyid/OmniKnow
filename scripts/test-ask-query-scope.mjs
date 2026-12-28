import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {reportData} from '../server/report-data.mjs';
import {buildAskSummaryAndPlacements,invalidateReportCache} from '../server/supabase-data.mjs';

const directory=await mkdtemp(join(tmpdir(),'omniknow-ask-scope-'));
const old={...process.env};
const originalFetch=globalThis.fetch;
const rows=[
 {periode_date:'2026-09-01',nik_siad:'FICTIONAL-1',employee_name:'Fictional One',job:'Agent',ctp:'Call Center',attitude:70,skill:80,knowledge:90,skor_akhir:79,kuadran_ask:'HAHAKO (HA)',kpi_included:true},
 {periode_date:'2026-10-01',nik_siad:'FICTIONAL-1',employee_name:'Fictional One',job:'Agent',ctp:'Call Center',attitude:80,skill:85,knowledge:90,skor_akhir:84,kuadran_ask:'HAHAKO (HA)',kpi_included:true},
 {periode_date:'2026-11-01',nik_siad:'FICTIONAL-2',employee_name:'Fictional Two',job:'Agent',ctp:'Call Center',attitude:90,skill:90,knowledge:90,skor_akhir:90,kuadran_ask:'HAHAKO (HA)',kpi_included:true}
];
try{
 await writeFile(join(directory,'ask.json.gz'),gzipSync(JSON.stringify({summary:{}})));
 process.env.SUPABASE_URL='https://fictional.supabase.test';
 process.env.SUPABASE_SERVICE_ROLE_KEY='fictional-key';
 process.env.SUPABASE_ASK_REPORTS_ENABLED='true';
 let scopedReads=0;
 globalThis.fetch=async (url,options={})=>{
  const request=new URL(url);
  if(request.pathname.endsWith('/ask_monthly_confirmations'))return Response.json([]);
  if(request.pathname.endsWith('/rpc/cms_uploaded_months'))return Response.json(rows.map(row=>({bulan:row.periode_date.slice(0,7)})));
  assert.equal(request.pathname,'/rest/v1/ask_employees');
  scopedReads++;
  assert.deepEqual(request.searchParams.getAll('periode_date'),['gte.2026-09-01','lt.2026-11-01']);
  assert.equal(request.searchParams.get('offset'),'0');
  return new Response(JSON.stringify(rows.slice(0,2)),{headers:{'content-range':'0-1/2'}});
 };
 const root=pathToFileURL(directory+'/');
 const request=()=>new Request('https://preview.example.test/api/local-ask-summary?activeAt=2026-10&from=2026-09&to=2026-10');
 const first=await reportData(request(),{root});
 assert.equal(first.status,200);
 assert.equal(first.headers.get('X-Ask-Months'),'2026-09,2026-10,2026-11');
 assert.deepEqual(await first.json(),buildAskSummaryAndPlacements(rows.slice(0,2),null).ask.summary);
 await reportData(request(),{root});
 assert.equal(scopedReads,1,'repeat requests should reuse the scoped dataset');
 invalidateReportCache();
 await reportData(request(),{root});
 assert.equal(scopedReads,2,'an ASK change should invalidate the scoped dataset');
 console.log('PASS: scoped ASK query preserves the existing monthly calculation, lists available months, and invalidates on change.');
}finally{
 globalThis.fetch=originalFetch;
 invalidateReportCache();
 for(const key of Object.keys(process.env))if(!(key in old))delete process.env[key];
 Object.assign(process.env,old);
 await rm(directory,{recursive:true,force:true});
}
