import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {reportData} from '../server/report-data.mjs';
import {buildAskSummaryAndPlacements,invalidateReportCache} from '../server/supabase-data.mjs';

const directory=await mkdtemp(join(tmpdir(),'omniknow-map-scope-'));
const originalFetch=globalThis.fetch;
const old={...process.env};
const base={periode_date:'2026-10-01',nik_siad:'FICTIONAL-1',job:'Agent',ctp:'GraPARI',business_model:'MOMO',area:'Area 1',regional:'Fictional Region',unit_id:'F1',unit_name:'Fictional Unit',kpi_included:true,attitude:80,skill:80,knowledge:80};
const rows=[
 {...base},
 {...base,nik_siad:'FICTIONAL-2',business_model:'TOMO'},
 {...base,nik_siad:'FICTIONAL-3',kpi_included:false},
 {...base,nik_siad:'FICTIONAL-4',ctp:'Call Center',business_model:'',area:'',unit_id:'F2',unit_name:'Fictional Call Center'},
 {...base,nik_siad:'FICTIONAL-5',periode_date:'2026-11-01'}
];
try {
 const staticLocation=JSON.stringify(['GraPARI','Area 1','Fictional Region','F1','Fictional Unit']);
 await writeFile(join(directory,'ask.json.gz'),gzipSync(JSON.stringify({summary:{'2026-10':{csrLocations:{[staticLocation]:{'Walk In Mitra':1}}}},placements:{}})));
 process.env.SUPABASE_URL='https://fictional.supabase.test';
 process.env.SUPABASE_SERVICE_ROLE_KEY='fictional-key';
 process.env.SUPABASE_ASK_REPORTS_ENABLED='true';
 let reads=0;
 globalThis.fetch=async rawUrl=>{
  const url=new URL(rawUrl);
  assert.equal(url.pathname,'/rest/v1/ask_employees');
  assert.deepEqual(url.searchParams.getAll('periode_date'),['gte.2026-10-01','lt.2026-11-01']);
  const columns=url.searchParams.get('select').split(',');
  assert.deepEqual(columns,['periode_date','nik_siad','job','ctp','business_model','area','regional','unit_id','unit_name','kpi_included']);
  reads++;
  return new Response(JSON.stringify(rows.slice(0,4)),{headers:{'content-range':'0-3/4'}});
 };
 const root=pathToFileURL(directory+'/');
 const request=new Request('https://preview.example.test/api/local-ask-map?month=2026-10');
 const response=await reportData(request,{root});
 assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'private, max-age=60');
 const actual=await response.json();
 const full=buildAskSummaryAndPlacements(rows.slice(0,4),null).ask.summary['2026-10'];
 assert.deepEqual(actual['2026-10'].csrLocations,full.csrLocations);
 await reportData(request,{root});
 assert.equal(reads,1,'reopening the map should reuse the monthly source');
 assert.equal((await reportData(new Request('https://preview.example.test/api/local-ask-map?month=2026-13'),{root})).status,400);
 invalidateReportCache();
 await reportData(request,{root});
 assert.equal(reads,2,'ASK cache invalidation should refresh the map source');
 process.env.SUPABASE_ASK_REPORTS_ENABLED='false';
 const staticResponse=await reportData(request,{root});
 assert.deepEqual((await staticResponse.json())['2026-10'].csrLocations,{[staticLocation]:{'Walk In Mitra':1}});
 console.log('PASS: map reads one month with location fields, preserves CSR counts and reuses its source.');
} finally {
 globalThis.fetch=originalFetch;
 invalidateReportCache();
 for(const key of Object.keys(process.env))if(!(key in old))delete process.env[key];
 Object.assign(process.env,old);
 await rm(directory,{recursive:true,force:true});
}
