import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {runInNewContext,Script} from 'node:vm';
import {reportData} from '../server/report-data.mjs';

const prior={...process.env};
const originalFetch=globalThis.fetch;
const directory=await mkdtemp(join(tmpdir(),'omniknow-grapari-map-'));
try {
  const root=pathToFileURL(directory+'/');
  const staticDirectory={'Area 1':{'Fictional Region':['GraPARI Old Fictional']}};
  await writeFile(join(directory,'grapari-units.json.gz'),gzipSync(JSON.stringify(staticDirectory)));
  const request=()=>new Request('https://fictional.example.test/api/local-grapari');
  delete process.env.SUPABASE_GRAPARI_MAP_ENABLED;
  assert.deepEqual(await (await reportData(request(),{root})).json(),staticDirectory);

  process.env.SUPABASE_GRAPARI_MAP_ENABLED='true';
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const oldError=console.error;
  console.error=()=>{};
  try { assert.equal((await reportData(request(),{root})).status,503); }
  finally { console.error=oldError; }

  process.env.SUPABASE_URL='https://fictional.supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY='fictional-server-key';
  const rows=[
    {snapshot_date:'2026-12-13',unit_id_siad:'F1',unit_name:'GraPARI New Fictional',area:'Area 1',regional:'Fictional Region'},
    {snapshot_date:'2026-12-13',unit_id_siad:'F2',unit_name:'GraPARI Second Fictional',area:'Area 2',regional:'Another Region'}
  ];
  const queries=[];
  globalThis.fetch=async (url,options)=>{
    const parsed=new URL(url);
    queries.push(parsed.searchParams);
    assert.equal(parsed.pathname,'/rest/v1/unit_mapping_snapshots');
    assert.equal(options.headers.Authorization,'Bearer fictional-server-key');
    return Response.json(queries.length===1?[{snapshot_date:'2026-12-13'}]:rows);
  };
  const response=await reportData(request(),{root});
  assert.equal(response.status,200);
  const mapping=await response.json();
  assert.equal(mapping.snapshotDate,'2026-12-13');
  assert.deepEqual(mapping.units.map(row=>row.id),['F1','F2']);
  assert.equal(queries[1].get('snapshot_date'),'eq.2026-12-13');
  assert.equal(JSON.stringify(mapping).includes('fictional-server-key'),false);

  const html=await readFile(new URL('../grapari-map.html',import.meta.url),'utf8');
  new Script(html.split('<script>')[1].split('</script>')[0]);
  const start=html.indexOf('function directoryFromSnapshot(');
  const end=html.indexOf('function clearMapMarkers(',start);
  assert.ok(start>0&&end>start);
  const mapped=runInNewContext(`${html.slice(start,end)}; directoryFromSnapshot(snapshot,workbook)`,{
    snapshot:mapping,
    workbook:[
      {id:'F1',unit:'GraPARI Old Fictional',area:'Area 1',region:'Fictional Region',count:7},
      {id:'F1',unit:'GraPARI Older Fictional',area:'Area 1',region:'Fictional Region',count:2},
      {id:'F3',unit:'GraPARI ASK Only',area:'Area 1',region:'Fictional Region',count:3}
    ],
    mapAreaIncluded:()=>true,
    normalizeUnit:value=>String(value||'').toLowerCase()
  });
  assert.equal(mapped['Area 1']['Fictional Region'].length,1);
  assert.equal(mapped['Area 1']['Fictional Region'][0].unit,'GraPARI New Fictional');
  assert.equal(mapped['Area 1']['Fictional Region'][0].count,9);
  assert.equal(mapped['Area 2']['Another Region'][0].count,null);

  const controlsStart=html.indexOf('const areas = Object.values(directory);',html.indexOf('Promise.all([directoryRequest'));
  const controlsEnd=html.indexOf('const regional =',controlsStart);
  assert.ok(controlsStart>0&&controlsEnd>controlsStart);
  const buttons=['','Area 1','Area 2','Area 3','Area 4'].map(area=>({
    dataset:{area},disabled:true,textContent:area||'All Area',
    setAttribute(name,value){this[name]=value},
    addEventListener(name,listener){this[name]=listener},
  }));
  const shown=[];
  const selected=[];
  const mapContext={
    directory:{'Area 1':{'Fictional Region':[{}]}},areaButtons:buttons,
    countUnits:regions=>Object.values(regions).flat().length,
    mapNumber:{format:String},resetNationalSearch:()=>{},
    showMap:area=>shown.push(area),sendMapScope:area=>selected.push(area),
  };
  runInNewContext(html.slice(controlsStart,controlsEnd),mapContext);
  assert.ok(buttons.every(button=>!button.disabled),'Other area buttons must remain available after selecting Area 1');
  const clickStart=html.indexOf("for (const button of areaButtons) button.addEventListener('click',");
  const clickEnd=html.indexOf("document.querySelector('.controls')",clickStart);
  assert.ok(clickStart>0&&clickEnd>clickStart);
  runInNewContext(html.slice(clickStart,clickEnd),mapContext);
  buttons[2].click();
  assert.deepEqual(selected,['Area 2']);
  assert.deepEqual(shown,[],'An excluded area should switch scope before drawing the refreshed map');
  assert.equal(buttons[2]['aria-pressed'],'true');
} finally {
  globalThis.fetch=originalFetch;
  await rm(directory,{recursive:true,force:true});
  for(const key of Object.keys(process.env))if(!(key in prior))delete process.env[key];
  Object.assign(process.env,prior);
}
console.log('PASS: fictional GraPARI mapping joins ASK by Unit ID; Area 2 stays selectable after Area 1.');
