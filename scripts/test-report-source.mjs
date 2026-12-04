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
  await writeFile(join(directory, 'learning.json.gz'), gzipSync(JSON.stringify({ training: [], hardSkill: [], tryout: [], badTickets: [], hasTraining: false, hasTryout: false })));
  process.env.SUPABASE_URL = 'https://fictional.supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fictional-key';
  delete process.env.SUPABASE_REPORTS_ENABLED;
  delete process.env.SUPABASE_ASK_REPORTS_ENABLED;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('Report unexpectedly requested Supabase'); };
  try {
    const root = pathToFileURL(directory + '/');
    const response = await reportData(new Request('https://preview.example.test/api/local-ask-summary'), { root });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), summary);

    process.env.SUPABASE_ASK_REPORTS_ENABLED = 'true';
    const learning = await reportData(new Request('https://preview.example.test/api/local-learning?from=2026-10-01&to=2026-10-31'), { root });
    assert.equal(learning.status, 200);
    let askedSupabase = false;
    globalThis.fetch = () => { askedSupabase = true; throw new Error('Fictional Supabase unavailable'); };
    const oldError = console.error;
    console.error = () => {};
    try {
      const liveAsk = await reportData(new Request('https://preview.example.test/api/local-ask-summary'), { root });
      assert.equal(liveAsk.status, 503);
      assert.equal(askedSupabase, true);
    } finally {
      console.error = oldError;
    }

    const requestedTables = [];
    globalThis.fetch = async url => {
      requestedTables.push(new URL(url).pathname.split('/').pop());
      return new Response('[]', { status: 200, headers: { 'content-range': '0-0/0' } });
    };
    const askOnly = await reportData(new Request('https://preview.example.test/api/local-ask-summary'), { root });
    assert.equal(askOnly.status, 200);
    assert.deepEqual(requestedTables, ['ask_employees']);
  } finally {
    globalThis.fetch = originalFetch;
  }
} finally {
  await rm(directory, { recursive: true, force: true });
  for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key];
  Object.assign(process.env, old);
}
console.log('PASS: CMS credentials preserve fictional snapshots by default; ASK-only live mode leaves Learning on its snapshot.');
