import { invalidateReportCache, invalidateSupabaseSnapshots } from './supabase-data.mjs';
const TABLES = {
  ask_employees: { pk: 'id', searchCols: ['nik_siad', 'employee_name', 'unit_name', 'regional', 'area'] },
  training_online: { pk: 'id', searchCols: ['nik_siad', 'nama', 'area', 'fungsi_kerja'] },
  training_offline: { pk: 'id', searchCols: ['nik_siad', 'nama', 'unit_grapari', 'regional', 'area'] },
  bad_tickets_grapari: { pk: 'id', searchCols: ['ticket_id', 'siad_creator', 'unit_name_creator', 'kategori_bad_tiket'] },
  bad_tickets_non_grapari: { pk: 'id', searchCols: ['ticket_id', 'siad_creator', 'unit_name_creator', 'kategori_bad_tiket'] },
  bad_tickets_mobile: { pk: 'id', searchCols: ['case_id', 'creator', 'unit_name', 'bad_ticket', 'area'] },
  unit_mapping_snapshots: { pk: null, searchCols: ['unit_id_siad', 'unit_name', 'regional', 'area'] }
};

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Type': 'application/json; charset=utf-8'
};

function getSupabaseConfig(env = process.env) {
  const url = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY || '';
  return url && key ? { url, key } : null;
}

function sbHeaders(cfg, extra = {}) {
  return {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: BASE_HEADERS });
}

function parseContentRangeTotal(header) {
  if (!header) return null;
  const part = header.split('/')[1];
  const n = Number(part);
  return Number.isFinite(n) ? n : null;
}

export async function handleCmsRequest(request, { fetcher = fetch, env = process.env } = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const cfg = getSupabaseConfig(env);

  if (path === '/api/cms/status') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    if (!cfg) {
      return json({
        configured: false,
        tables: Object.fromEntries(Object.keys(TABLES).map(t => [t, null])),
        message: 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diset di environment.'
      });
    }
    const entries = await Promise.all(
      Object.keys(TABLES).map(async table => {
        try {
          const res = await fetcher(`${cfg.url}/rest/v1/${table}?select=*&limit=1`, {
            method: 'HEAD',
            headers: sbHeaders(cfg, { Prefer: 'count=exact' }),
            signal: AbortSignal.timeout(10000)
          });
          if (!res.ok) return [table, { exists: false, count: 0, status: res.status }];
          return [table, { exists: true, count: parseContentRangeTotal(res.headers.get('content-range')) ?? 0 }];
        } catch {
          return [table, { exists: false, count: 0 }];
        }
      })
    );
    return json({ configured: true, tables: Object.fromEntries(entries) });
  }

  if (!cfg) return json({ error: 'Supabase belum dikonfigurasi (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).' }, 503);

  if (path === '/api/cms/months') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const table = url.searchParams.get('table') || '';
    if (!TABLES[table]) return json({ error: 'Tabel tidak valid.' }, 400);
    if (table === 'unit_mapping_snapshots') return json({ table, months: [] });
    const res = await fetcher(`${cfg.url}/rest/v1/rpc/cms_uploaded_months`, {
      method: 'POST',
      headers: sbHeaders(cfg),
      body: JSON.stringify({ p_table: table }),
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) return json({ error: await res.text() }, res.status);
    return json({ table, months: await res.json() });
  }

  if (path === '/api/cms/rows') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const table = url.searchParams.get('table') || '';
    const meta = TABLES[table];
    if (!meta) return json({ error: 'Tabel tidak valid.' }, 400);

    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const limit = Math.min(100, Math.max(10, Number(url.searchParams.get('limit') || 25)));
    const offset = (page - 1) * limit;
    const q = (url.searchParams.get('q') || '').trim().replace(/[,()*]/g, '');

    const params = new URLSearchParams({
      select: '*',
      order: table === 'unit_mapping_snapshots' ? 'snapshot_date.desc,unit_id_siad.asc' : `${meta.pk}.desc`,
      limit: String(limit),
      offset: String(offset)
    });
    if (q) {
      params.set('or', `(${meta.searchCols.map(c => `${c}.ilike.*${q}*`).join(',')})`);
    }

    const res = await fetcher(`${cfg.url}/rest/v1/${table}?${params.toString()}`, {
      headers: sbHeaders(cfg, { Prefer: 'count=exact' }),
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) return json({ error: await res.text() }, res.status);
    const rows = await res.json();
    const total = parseContentRangeTotal(res.headers.get('content-range')) ?? rows.length;
    return json({ table, pk: meta.pk, page, limit, total, rows });
  }

  if (path === '/api/cms/upload') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    const body = await request.json();
    const { table, mode = 'append', batchIndex = 0, rows, periods = [] } = body || {};
    const meta = TABLES[table];
    if (!meta) return json({ error: 'Tabel tidak valid.' }, 400);
    if (!Array.isArray(rows) || !rows.length) return json({ error: 'Data rows kosong.' }, 400);

    if (table === 'unit_mapping_snapshots') {
      if (mode !== 'replace_snapshot' || batchIndex !== 0 || rows.length >= 1000) return json({ error: 'Upload mapping harus satu snapshot lengkap.' }, 400);
      const required = ['snapshot_date', 'unit_id_siad', 'unit_name', 'ctp', 'area', 'regional', 'source_date', 'source_file'];
      const date = rows[0]?.snapshot_date;
      const ids = new Set();
      for (const row of rows) {
        if (!row || typeof row !== 'object' || Object.keys(row).some(key => !['snapshot_date', 'unit_id_siad', 'unit_name', 'ctp', 'area', 'regional', 'business_model', 'mitra_pengelola', 'branch', 'bu_code', 'grapari_source_name', 'previous_name', 'source_date', 'source_file'].includes(key)) || required.some(key => !row[key]) || row.ctp !== 'GraPARI' || row.snapshot_date !== date || ids.has(String(row.unit_id_siad))) return json({ error: 'Data mapping tidak lengkap atau Unit ID duplikat.' }, 400);
        ids.add(String(row.unit_id_siad));
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'Tanggal snapshot tidak valid.' }, 400);
      const result = await fetcher(`${cfg.url}/rest/v1/rpc/cms_replace_grapari_mapping`, {
        method: 'POST', headers: sbHeaders(cfg),
        body: JSON.stringify({ p_snapshot_date: date, p_rows: rows }),
        signal: AbortSignal.timeout(30000)
      });
      if (!result.ok) return json({ error: `Gagal menyimpan snapshot: ${await result.text()}` }, result.status);
      invalidateReportCache();
      return json({ ok: true, inserted: rows.length, batchIndex: 0 });
    }

    if (mode === 'replace_period' && batchIndex === 0 && table === 'ask_employees') {
      const targetPeriods = [...new Set((Array.isArray(periods) && periods.length ? periods : rows.map(r => r?.periode_date)).filter(Boolean))];
      if (targetPeriods.length) {
        const delRes = await fetcher(`${cfg.url}/rest/v1/ask_employees?periode_date=in.(${targetPeriods.map(p => encodeURIComponent(p)).join(',')})`, {
          method: 'DELETE',
          headers: sbHeaders(cfg),
          signal: AbortSignal.timeout(30000)
        });
        if (!delRes.ok) return json({ error: `Gagal membersihkan periode lama: ${await delRes.text()}` }, delRes.status);
      }
    }

    if (mode === 'replace' && batchIndex === 0) {
      const delRes = await fetcher(`${cfg.url}/rest/v1/${table}?${meta.pk}=not.is.null`, {
        method: 'DELETE',
        headers: sbHeaders(cfg),
        signal: AbortSignal.timeout(30000)
      });
      if (!delRes.ok) return json({ error: `Gagal mengosongkan tabel: ${await delRes.text()}` }, delRes.status);
    }

    const prefer = mode === 'upsert' && meta.pk === 'nik_siad'
      ? 'resolution=merge-duplicates,return=minimal'
      : 'return=minimal';
    const qs = mode === 'upsert' && meta.pk === 'nik_siad' ? `?on_conflict=${meta.pk}` : '';

    const insRes = await fetcher(`${cfg.url}/rest/v1/${table}${qs}`, {
      method: 'POST',
      headers: sbHeaders(cfg, { Prefer: prefer }),
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(30000)
    });
    if (!insRes.ok) return json({ error: `Gagal insert batch ${batchIndex + 1}: ${await insRes.text()}` }, insRes.status);
    invalidateReportCache();
    await invalidateSupabaseSnapshots(cfg, table === 'ask_employees' ? ['ask_summary', 'learning'] : ['learning'], fetcher);
    return json({ ok: true, inserted: rows.length, batchIndex });
  }

  if (path === '/api/cms/row') {
    const body = await request.json();
    const { table, pkVal, patch } = body || {};
    const meta = TABLES[table];
    if (!meta || pkVal == null || pkVal === '') return json({ error: 'Parameter tabel/PK tidak valid.' }, 400);
    if (table === 'unit_mapping_snapshots') return json({ error: 'Edit per baris mapping tidak tersedia.' }, 400);

    if (request.method === 'PATCH') {
      if (!patch || typeof patch !== 'object') return json({ error: 'Payload patch tidak valid.' }, 400);
      const cleanPatch = { ...patch };
      delete cleanPatch[meta.pk];
      const res = await fetcher(`${cfg.url}/rest/v1/${table}?${meta.pk}=eq.${encodeURIComponent(String(pkVal))}`, {
        method: 'PATCH',
        headers: sbHeaders(cfg, { Prefer: 'return=representation' }),
        body: JSON.stringify(cleanPatch),
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) return json({ error: await res.text() }, res.status);
      invalidateReportCache();
      await invalidateSupabaseSnapshots(cfg, table === 'ask_employees' ? ['ask_summary', 'learning'] : ['learning'], fetcher);
      return json({ ok: true, row: (await res.json())[0] || null });
    }

    if (request.method === 'DELETE') {
      const res = await fetcher(`${cfg.url}/rest/v1/${table}?${meta.pk}=eq.${encodeURIComponent(String(pkVal))}`, {
        method: 'DELETE',
        headers: sbHeaders(cfg),
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) return json({ error: await res.text() }, res.status);
      invalidateReportCache();
      await invalidateSupabaseSnapshots(cfg, table === 'ask_employees' ? ['ask_summary', 'learning'] : ['learning'], fetcher);
      return json({ ok: true });
    }

    return json({ error: 'Method not allowed' }, 405);
  }

  return json({ error: 'Not found' }, 404);
}
