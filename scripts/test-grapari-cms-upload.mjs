import assert from 'node:assert/strict';
import { handleCmsRequest } from '../server/cms.mjs';

const env = { SUPABASE_URL: 'https://fictional.supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'fictional-key' };
const row = id => ({
  snapshot_date: '2026-12-15', unit_id_siad: id, unit_name: `GraPARI Fiksi ${id}`,
  ctp: 'GraPARI', area: 'Area 1', regional: 'Regional Fiksi', business_model: 'MOMO',
  mitra_pengelola: 'PT Fiksi', branch: 'Cabang Fiksi', bu_code: null,
  grapari_source_name: `GraPARI Fiksi ${id}`, previous_name: `GraPARI Fiksi ${id}`,
  source_date: '2026-12-15', source_file: 'fictional-mapping.xlsx'
});
const request = rows => new Request('https://preview.example.test/api/cms/upload', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ table: 'unit_mapping_snapshots', mode: 'replace_snapshot', batchIndex: 0, rows })
});
let calls = 0;
const fetcher = async (url, options) => {
  calls++;
  assert.equal(url, `${env.SUPABASE_URL}/rest/v1/rpc/cms_replace_grapari_mapping`);
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
  const body = JSON.parse(options.body);
  assert.equal(body.p_snapshot_date, '2026-12-15');
  assert.deepEqual(body.p_rows, [row('SYN-001'), row('SYN-002')]);
  return new Response('2', { status: 200 });
};
const accepted = await handleCmsRequest(request([row('SYN-001'), row('SYN-002')]), { env, fetcher });
assert.equal(accepted.status, 200);
assert.equal((await accepted.json()).inserted, 2);
assert.equal(calls, 1);
const duplicate = await handleCmsRequest(request([row('SYN-001'), row('SYN-001')]), { env, fetcher });
assert.equal(duplicate.status, 400);
assert.equal(calls, 1);
console.log('PASS: GraPARI CMS sends one snapshot RPC and rejects duplicate Unit IDs.');
