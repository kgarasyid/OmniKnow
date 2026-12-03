import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { reportData } from '../server/report-data.mjs';

const old = { ...process.env };
const directory = await mkdtemp(join(tmpdir(), 'omniknow-report-source-'));
const summary = { '2026-10': { groups: { Fictional: { total: 1 } } } };
try {
  await writeFile(join(directory, 'ask.json.gz'), gzipSync(JSON.stringify({ summary })));
  process.env.SUPABASE_URL = 'https://fictional.supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fictional-key';
  delete process.env.SUPABASE_REPORTS_ENABLED;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('Report unexpectedly requested Supabase'); };
  try {
    const root = pathToFileURL(directory + '/');
    const response = await reportData(new Request('https://preview.example.test/api/local-ask-summary'), { root });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), summary);
  } finally {
    globalThis.fetch = originalFetch;
  }
} finally {
  await rm(directory, { recursive: true, force: true });
  for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key];
  Object.assign(process.env, old);
}
console.log('PASS: CMS credentials do not switch dashboard reports away from fictional snapshots by default.');
