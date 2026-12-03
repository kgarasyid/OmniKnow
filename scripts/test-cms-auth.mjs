import assert from 'node:assert/strict';
import { gateway } from '../server/gateway.mjs';

const old = { ...process.env };
const origin = 'https://preview.example.test';
const password = 'fictional-preview-password-32-characters';
const basic = 'Basic ' + Buffer.from('admin:' + password).toString('base64');
const request = (path, method = 'GET', headers = {}, body) =>
  new Request(origin + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
const noNetwork = () => { throw new Error('Unauthenticated request reached Supabase'); };

try {
  delete process.env.AUTH_MODE;
  delete process.env.CMS_ADMIN_PASSWORD;
  process.env.SUPABASE_URL = 'https://fictional.supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fictional-key';

  for (const path of ['/cms', '/cms.html', '/api/cms/rows?table=ask_employees']) {
    assert.equal((await gateway(request(path), { fetcher: noNetwork })).status, 503);
  }
  assert.equal((await gateway(request('/api/cms/upload', 'POST', { 'Content-Type': 'application/json' }, { table: 'ask_employees', rows: [{ nik_siad: 'SYN-0001' }] }), { fetcher: noNetwork })).status, 503);

  process.env.CMS_ADMIN_PASSWORD = password;
  for (const path of ['/cms', '/cms.html', '/api/cms/rows?table=ask_employees']) {
    const denied = await gateway(request(path), { fetcher: noNetwork });
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get('www-authenticate'), /^Basic /);
  }
  assert.equal((await gateway(request('/cms', 'GET', { Authorization: 'Basic ' + Buffer.from('admin:wrong').toString('base64') }), { fetcher: noNetwork })).status, 401);
  assert.equal((await gateway(request('/cms', 'GET', { Authorization: basic }), { root: new URL('../', import.meta.url) })).status, 200);

  const payload = { table: 'ask_employees', rows: [{ nik_siad: 'SYN-0001' }] };
  const post = headers => gateway(request('/api/cms/upload', 'POST', { 'Content-Type': 'application/json', ...headers }, payload), { fetcher: noNetwork });
  assert.equal((await post({ Authorization: basic })).status, 403);
  assert.equal((await post({ Authorization: basic, 'X-OmniKnow-CMS': '1', Origin: 'https://other.example.test' })).status, 403);

  let sent = 0;
  const fakeSupabase = async (_url, options) => {
    sent++;
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.apikey, 'fictional-key');
    return new Response(null, { status: 201 });
  };
  const accepted = await gateway(request('/api/cms/upload', 'POST', { Authorization: basic, 'Content-Type': 'application/json', 'X-OmniKnow-CMS': '1', Origin: origin }, payload), { fetcher: fakeSupabase });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).inserted, 1);
  assert.equal(sent, 1);
} finally {
  for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key];
  Object.assign(process.env, old);
}

console.log('PASS: CMS denies anonymous reads and writes, rejects cross-origin writes, and accepts authenticated fictional requests.');
