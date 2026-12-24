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
    const fictionalAskRows = [
      { periode_date: '2026-10-01', nik_siad: 'FICTIONAL-1', employee_name: 'Fictional One', mitra_pengelola: 'PT Mitra Fiksi', job: 'Agent', ctp: 'Call Center', kuadran_ask: 'HAHAKO (HA)', attitude: 85, skill: 85, knowledge: 85, skor_akhir: 85, kpi_included: true },
      { periode_date: '2026-10-01', nik_siad: 'FICTIONAL-2', employee_name: 'Fictional Two', job: 'Agent', ctp: 'Call Center', kuadran_ask: 'HAHAKO (HA)', attitude: 85, skill: 85, knowledge: 85, skor_akhir: 85, kpi_included: false },
      { periode_date: '2026-10-01', nik_siad: 'FICTIONAL-2', employee_name: 'Fictional Two Duplicate', job: 'Agent', ctp: 'Call Center', kuadran_ask: 'HAHAKO (HA)', attitude: 80, skill: 80, knowledge: 80, skor_akhir: 80, kpi_included: false },
      { periode_date: '2026-10-01', nik_siad: 'FICTIONAL-4', employee_name: 'Fictional CS SAR', job: 'CS SAR', ctp: 'Call Center', kuadran_ask: 'HAHAKO (HA)', attitude: 85, skill: 85, knowledge: 85, skor_akhir: 85, kpi_included: true },
      { periode_date: '2026-10-01', nik_siad: 'FICTIONAL-5', employee_name: 'Fictional Non Agent', job: 'Non Agent', ctp: 'Call Center', kuadran_ask: 'HAHAKO (HA)', attitude: 85, skill: 85, knowledge: 85, skor_akhir: 85, kpi_included: true },
      { periode_date: '2026-10-01', nik_siad: 'FICTIONAL-6', employee_name: 'Fictional Inactive Zero', job: 'Agent', ctp: 'Call Center', kuadran_ask: 'Non Kuadran', attitude: 0, skill: 0, knowledge: 0, skor_akhir: 0, kpi_included: false, employee_status_siad: '0', catatan_validasi: 'Status SIAD 0 dan Skor Akhir 0, tidak masuk KPI.' },
      { periode_date: '2026-11-01', nik_siad: 'FICTIONAL-3', employee_name: 'Fictional Three', job: 'Agent', ctp: 'Call Center', kuadran_ask: 'HAHAKO (HA)', attitude: 85, skill: 85, knowledge: 85, skor_akhir: 85, kpi_included: true }
    ];
    globalThis.fetch = async url => {
      const requested = new URL(url);
      const table=requested.pathname.split('/').pop();
      requestedTables.push(table);
      if(table==='ask_monthly_confirmations')return Response.json([]);
      if(table==='ask_siad_status_snapshots')return Response.json([
        {snapshot_month:'2026-11',statuses:{'FICTIONAL-6':'0'}}
      ]);
      if(table==='cms_uploaded_months')return Response.json([{bulan:'2026-10'},{bulan:'2026-11'}]);
      assert.equal(table,'ask_employees');
      assert.match(requested.searchParams.get('select') || '', /kpi_included/);
      assert.match(requested.searchParams.get('select') || '', /mitra_pengelola/);
      return new Response(JSON.stringify(fictionalAskRows), { status: 200, headers: { 'content-range': '0-3/4' } });
    };
    const askOnly = await reportData(new Request('https://preview.example.test/api/local-ask-summary'), { root });
    assert.equal(askOnly.status, 200);
    const liveSummary = await askOnly.json();
    assert.equal(liveSummary['2026-10'].groups['Call In'].total, 3);
    assert.equal(liveSummary['2026-10'].excluded, 3);
    const exportedAsk = await reportData(new Request('https://preview.example.test/api/local-ask-drilldown?from=2026-10-01&to=2026-11-30&view=roster&export=all'), { root });
    assert.equal(exportedAsk.status, 200);
    const exportedRows = (await exportedAsk.json()).rows;
    assert.equal(exportedRows.length, 7);
    assert.equal(exportedRows.find(row => row.id === 'FICTIONAL-1').mitraPengelola, 'PT Mitra Fiksi');
    assert.equal(exportedRows.find(row => row.id === 'FICTIONAL-3').mitraPengelola, '');
    assert.equal(exportedRows.filter(row => row.kpiStatus === 'KPI').length, 4);
    assert.equal(exportedRows.filter(row => row.kpiStatus !== 'KPI').length, 3);
    assert.equal(exportedRows.filter(row => row.id === 'FICTIONAL-2').length, 2);
    assert.equal(exportedRows.find(row => row.id === 'FICTIONAL-6').score, 0);
    const inactive=await reportData(new Request('https://preview.example.test/api/local-ask-four-month-ranking?from=2026-10&to=2026-11&status=inactive'),{root});
    assert.equal(inactive.status,200);
    assert.equal((await inactive.json()).rows.find(row=>row.id==='FICTIONAL-6')?.employeeStatus,'0');
    assert.ok(requestedTables.includes('ask_employees'));
    assert.ok(requestedTables.includes('ask_siad_status_snapshots'));
  } finally {
    globalThis.fetch = originalFetch;
  }
} finally {
  await rm(directory, { recursive: true, force: true });
  for (const key of Object.keys(process.env)) if (!(key in old)) delete process.env[key];
  Object.assign(process.env, old);
}
console.log('PASS: CMS credentials preserve fictional snapshots by default; ASK-only live mode leaves Learning on its snapshot.');
