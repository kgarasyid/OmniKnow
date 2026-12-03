import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { reportData } from '../server/report-data.mjs';
import { getSupabaseDatasets, invalidateReportCache } from '../server/supabase-data.mjs';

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

    invalidateReportCache();
    const rows = {
      ask_employees: [{ periode_date: '2026-10-01', nik_siad: 'FIC-001', employee_name: 'Fictional CSR', job: 'CSR', ctp: 'GraPARI', business_model: 'MOMO', area: 'Area 1', regional: 'Fictional Region', unit_name: 'Fictional Unit', attitude: 80, skill: 85, knowledge: 90, to_1: 0, to_2: 85, to_3: null, ifest: 100 }],
      training_online: [{ nik_siad: 'FIC-001', tanggal: '2026-10-12', training: 'Fictional Training', jenis_training: 'Hard Skill', nilai_pre_test: 60, nilai_post_test: 75 }],
      training_offline: [],
      bad_tickets_grapari: [{ periode_input: 'OKT 2026', source_bad_ticket: 'Mobile', siad_creator: 'FIC-001', unit_name_creator: 'Fictional Unit', kategori_bad_tiket: 'Fictional Category' }],
      bad_tickets_non_grapari: [
        { periode_input: 'OKT 2026', source_bad_ticket: 'C4 AREA', klasifikasi_unit_creator: 'CALL CENTER', kategori_bad_tiket: 'Fictional Category' },
        { periode_input: 'OKT 2026', source_bad_ticket: 'C4 AREA', klasifikasi_unit_creator: 'E CARE', kategori_bad_tiket: 'Fictional Category' },
        { periode_input: 'OKT 2026', source_bad_ticket: 'C4 AREA', klasifikasi_unit_creator: 'REGIONAL OFFICE', kategori_bad_tiket: 'Fictional Category' }
      ]
    };
    const fetcher = async url => {
      const table = new URL(url).pathname.split('/').at(-1);
      const data = rows[table];
      assert.ok(data, `Unexpected table ${table}`);
      return Response.json(data, { headers: { 'content-range': `0-${Math.max(0, data.length - 1)}/${data.length}` } });
    };
    const dataset = await getSupabaseDatasets({ url: 'https://fictional.supabase.test', key: 'fictional-key' }, {
      fallbackLearning: { tryout: [{ id: 'OLD-001', date: '2026-10-02', score: 99 }], hasTryout: true, badTicketSlides: { months: ['2026-11'] }, mobileTicketDates: { '2026-11': '2026-11-30' } },
      fetcher
    });
    assert.deepEqual(dataset.ask.summary['2026-10'].tryoutScores['TO 1'], { count: 1, sum: 0, high: 0, mid: 0, low: 1 });
    assert.equal(dataset.ask.summary['2026-10'].tryoutScores['TO 2'].sum, 85);
    assert.equal(dataset.ask.summary['2026-10'].tryoutScores.iFest.sum, 100);
    assert.equal(dataset.learning.training.length, 1);
    assert.equal(dataset.learning.badTickets.reduce((sum, row) => sum + row.count, 0), 3);
    assert.deepEqual(new Set(dataset.learning.badTickets.map(row => row.channel)), new Set(['GraPARI', 'Call Center', 'E-Care']));
    assert.deepEqual(dataset.learning.tryout, []);
    assert.equal(dataset.learning.hasTryout, false);
    assert.equal(dataset.learning.badTicketSlides, undefined);
    assert.equal(dataset.learning.mobileTicketDates, undefined);
    invalidateReportCache();
    process.env.SUPABASE_REPORTS_ENABLED = 'true';
    globalThis.fetch = fetcher;
    const liveLearning = await reportData(new Request('https://preview.example.test/api/local-learning?from=2026-10-01&to=2026-10-31'), { root });
    assert.equal(liveLearning.status, 200);
    assert.equal((await liveLearning.json()).training.attendance, 1);
    const liveHardSkill = await reportData(new Request('https://preview.example.test/api/local-hard-skill?from=2026-10-01&to=2026-10-31'), { root });
    assert.equal(liveHardSkill.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
} finally {
  await rm(directory, { recursive: true, force: true });
  for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key];
  Object.assign(process.env, old);
}
console.log('PASS: CMS credentials preserve fictional snapshots by default; ASK-only live mode leaves Learning on its snapshot.');
