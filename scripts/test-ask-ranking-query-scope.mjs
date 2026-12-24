import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {reportData} from '../server/report-data.mjs';
import {askFourMonthRanking} from './ask-four-month-ranking.mjs';
import {buildAskSummaryAndPlacements,invalidateReportCache} from '../server/supabase-data.mjs';

const directory=await mkdtemp(join(tmpdir(),'omniknow-ranking-scope-'));
const old={...process.env};
const originalFetch=globalThis.fetch;
const base={nik_siad:'FICTIONAL-1',employee_name:'Fictional One',job:'Agent',job_name:'Agent',ctp:'Call Center',regional:'Fictional Region',unit_name:'Fictional Unit',kuadran_ask:'HAHAKO (HA)',attitude:80,skill:80,knowledge:80,kpi_included:true};
const rows=[
 {...base,periode_date:'2026-09-01',skor_akhir:70},
 {...base,periode_date:'2026-10-01',skor_akhir:85},
 {...base,periode_date:'2026-11-01',skor_akhir:90}
];
try{
 await writeFile(join(directory,'ask.json.gz'),gzipSync(JSON.stringify({summary:{},placements:{}})));
 process.env.SUPABASE_URL='https://fictional.supabase.test';
 process.env.SUPABASE_SERVICE_ROLE_KEY='fictional-key';
 process.env.SUPABASE_ASK_REPORTS_ENABLED='true';
 let scopedReads=0;
 let expectedRange=['gte.2026-09-01','lt.2026-11-01'];
 globalThis.fetch=async url=>{
  const request=new URL(url);
  if(request.pathname.endsWith('/ask_monthly_confirmations'))return Response.json([]);
  if(request.pathname.endsWith('/rpc/cms_uploaded_months'))return Response.json(rows.map(row=>({bulan:row.periode_date.slice(0,7)})));
  if(request.pathname.endsWith('/ask_siad_status_snapshots'))return Response.json([]);
  if(request.pathname.endsWith('/ask_employees')){
   scopedReads++;
   assert.deepEqual(request.searchParams.getAll('periode_date'),expectedRange);
   assert(!request.searchParams.get('select').includes('tapping_attitude'));
   const filtered=expectedRange[0]==='gte.2026-01-01'?rows:rows.slice(0,2);
   return new Response(JSON.stringify(filtered),{headers:{'content-range':`0-${filtered.length-1}/${filtered.length}`}});
  }
  throw new Error(`Unexpected request: ${request.pathname}`);
 };
 const query=new URLSearchParams({from:'2026-10',to:'2026-10'});
 const request=()=>new Request(`https://preview.example.test/api/local-ask-four-month-ranking?${query}`);
 const root=pathToFileURL(directory+'/');
 const response=await reportData(request(),{root});
 assert.equal(response.status,200);
 const actual=await response.json();
 const expected=askFourMonthRanking(buildAskSummaryAndPlacements(rows.slice(0,2),null).ask,query);
 assert.equal(actual.rows[0].momDelta,expected.rows[0].momDelta);
 assert.equal(actual.rows[0].average,expected.rows[0].average);
 assert.equal(actual.total,expected.total);
 assert.deepEqual(actual.availableMonths,['2026-09','2026-10','2026-11']);
 await reportData(request(),{root});
 assert.equal(scopedReads,1,'repeat ranking requests should reuse the scoped dataset');
 invalidateReportCache();
 await reportData(request(),{root});
 assert.equal(scopedReads,2,'ASK updates should invalidate the ranking dataset');
 invalidateReportCache();
 expectedRange=['gte.2026-01-01','lt.2026-12-01'];
 const year=await reportData(new Request('https://preview.example.test/api/local-ask-four-month-ranking?from=2026-01&to=2026-11'),{root});
 assert.equal(year.status,200);
 assert.equal(scopedReads,3);
 const review=await reportData(new Request('https://preview.example.test/api/local-ask-four-month-ranking?from=2026-01&to=2026-12'),{root});
 assert.equal(review.status,200);
 assert.equal(scopedReads,3,'switching to a tab that includes an unavailable month should reuse the year source');
 console.log('PASS: ranking reads selected months plus MoM month with narrower columns and preserves ranking output.');
}finally{
 globalThis.fetch=originalFetch;
 invalidateReportCache();
 for(const key of Object.keys(process.env))if(!(key in old))delete process.env[key];
 Object.assign(process.env,old);
 await rm(directory,{recursive:true,force:true});
}
