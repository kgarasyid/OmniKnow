const MONTHS_ID = {
  jan: '01', feb: '02', mar: '03', apr: '04', mei: '05', may: '05',
  jun: '06', jul: '07', agu: '08', ags: '08', agt: '08', aug: '08',
  sep: '09', okt: '10', oct: '10', nov: '11', des: '12', dec: '12'
};

const CACHE = { ask: null, learning: null, roster: null, askTs: 0, learningTs: 0, askPending: null, learningPending: null, askDecisionVersion: null, askVersionCheckedAt: 0, cfgKey: '' };
const ASK_RANGE_CACHE = new Map();
const ASK_RANK_CACHE = new Map();
const ASK_TAPPING_CACHE = new Map();
const ASK_MAP_CACHE = new Map();
const CACHE_TTL_MS = 5 * 60_000;
const VERSION_CHECK_TTL_MS = 5_000;
const PAGE_FETCH_CONCURRENCY = 20;
const EXCLUDED_ASK_JOBS = new Set(['non agent', 'cs sar']);
const ASK_SELECT = 'periode_date,nik_siad,employee_name,job,job_name,ctp,business_model,kuadran_ask,area,regional,unit_id,unit_name,mitra_pengelola,attitude,skill,knowledge,to_1,to_2,to_3,ifest,tapping_attitude,tapping_skill,tapping_knowledge,skor_akhir,talent_pool,kpi_included,start_date_siad,end_date_siad,employee_status_siad,job_siad,job_name_siad,cek_job,cek_job_name,validasi_kpi,catatan_validasi,sumber_siad';
const ASK_RANK_SELECT = 'periode_date,nik_siad,employee_name,job,job_name,ctp,business_model,kuadran_ask,area,regional,unit_id,unit_name,mitra_pengelola,attitude,skill,knowledge,skor_akhir,talent_pool,kpi_included,employee_status_siad,catatan_validasi';
const ASK_TAPPING_SELECT = ASK_RANK_SELECT + ',tapping_attitude,tapping_skill,tapping_knowledge';
const ASK_MAP_SELECT = 'periode_date,nik_siad,job,ctp,business_model,area,regional,unit_id,unit_name,kpi_included';
const ASK_ROSTER_SELECT = 'nik_siad,employee_name,ctp,business_model,area,regional,unit_id,unit_name';

function buildRosterFromRows(rows) {
  const roster = new Map();
  for (const r of rows) {
    const agent = String(r.nik_siad || '').trim();
    if (!agent) continue;
    const { channel, mappedCtp } = mapSegmentAndChannel(r);
    if (!mappedCtp) continue;
    const area = channel === 'GraPARI' ? (String(r.area || '').trim() || 'Area belum tersedia') : '';
    const region = String(r.regional || '').trim() || 'Region belum tersedia';
    const unitId = r.unit_id != null ? String(r.unit_id).trim() : '';
    const unitName = String(r.unit_name || '').trim() || 'Unit belum tersedia';
    roster.set(agent, {
      name: String(r.employee_name || '').trim(),
      channel,
      area,
      region,
      unit: unitName,
      unitId,
      model: String(r.business_model || '').trim()
    });
  }
  return roster;
}

function askKpiIncluded(row) {
  if (typeof row.ask_transfer_kpi_override === 'boolean') return row.ask_transfer_kpi_override;
  const value = row.kpi_included;
  if (value === true || value === 1 || value === '1') return true;
  if (value === false || value === 0 || value === '0') return false;
  return !EXCLUDED_ASK_JOBS.has(String(row.job || '').trim().toLowerCase());
}

const cacheInvalidationListeners = new Set();
export function onReportCacheInvalidate(fn) {
  cacheInvalidationListeners.add(fn);
}

export function invalidateAskCache() {
  ASK_RANGE_CACHE.clear();
  ASK_RANK_CACHE.clear();
  ASK_TAPPING_CACHE.clear();
  ASK_MAP_CACHE.clear();
  CACHE.ask = null;
  CACHE.roster = null;
  CACHE.askTs = 0;
  CACHE.askPending = null;
  CACHE.askDecisionVersion = null;
  CACHE.askVersionCheckedAt = 0;
  for (const fn of cacheInvalidationListeners) fn('ask');
}

export function invalidateReportCache() {
  ASK_RANGE_CACHE.clear();
  ASK_RANK_CACHE.clear();
  ASK_TAPPING_CACHE.clear();
  ASK_MAP_CACHE.clear();
  CACHE.ask = null;
  CACHE.learning = null;
  CACHE.roster = null;
  CACHE.askTs = 0;
  CACHE.learningTs = 0;
  CACHE.askPending = null;
  CACHE.learningPending = null;
  CACHE.askDecisionVersion = null;
  CACHE.askVersionCheckedAt = 0;
  for (const fn of cacheInvalidationListeners) fn('all');
}

function snapshotsEnabled(cfg, fetcher = fetch) {
  if (process.env.SUPABASE_REPORT_SNAPSHOTS === 'false') return false;
  if (fetcher !== globalThis.fetch) return false;
  try {
    return !/\.(test|example|invalid|local)$/i.test(new URL(cfg.url).hostname);
  } catch {
    return false;
  }
}

export async function readReportSnapshot(cfg, kind, expectedVersion, fetcher = fetch) {
  if (!snapshotsEnabled(cfg, fetcher)) return null;
  try {
    const res = await fetcher(`${cfg.url}/rest/v1/report_snapshots?select=payload,source_version&kind=eq.${encodeURIComponent(kind)}&limit=1`, {
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) return null;
    const row = (await res.json())[0];
    if (!row || !row.payload) return null;
    if (expectedVersion != null && row.source_version !== expectedVersion) return null;
    return row.payload;
  } catch {
    return null;
  }
}

export async function writeReportSnapshot(cfg, kind, payload, sourceVersion = '', fetcher = fetch) {
  if (!snapshotsEnabled(cfg, fetcher) || payload == null) return;
  try {
    const res = await fetcher(`${cfg.url}/rest/v1/report_snapshots?on_conflict=kind`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify({ kind, payload, source_version: sourceVersion, updated_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) console.warn(`writeReportSnapshot(${kind}) failed:`, res.status);
  } catch (err) {
    console.warn(`writeReportSnapshot(${kind}) error:`, err?.message || err);
  }
}

function slimAskSummaryPayload(summary) {
  if (!summary || typeof summary !== 'object') return summary;
  const out = {};
  for (const [month, entry] of Object.entries(summary)) {
    if (!entry || typeof entry !== 'object') { out[month] = entry; continue; }
    const { rankingExtras, excludedPlacements, activeRoster, ...rest } = entry;
    out[month] = rest;
  }
  return out;
}

export async function invalidateSupabaseSnapshots(cfg, kinds = ['ask_summary', 'learning'], fetcher = fetch) {
  if (!cfg || !snapshotsEnabled(cfg, fetcher) || !kinds.length) return;
  try {
    const list = kinds.map(k => encodeURIComponent(k)).join(',');
    const reqs = [
      fetcher(`${cfg.url}/rest/v1/report_snapshots?kind=in.(${list})`, {
        method: 'DELETE',
        headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
        signal: AbortSignal.timeout(5000)
      })
    ];
    if (kinds.includes('ask_summary')) {
      for (const prefix of ['rank:*', 'dash:*', 'drill:*', 'map:*']) {
        reqs.push(fetcher(`${cfg.url}/rest/v1/report_snapshots?kind=like.${prefix}`, {
          method: 'DELETE',
          headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
          signal: AbortSignal.timeout(5000)
        }));
      }
    }
    await Promise.all(reqs);
  } catch {
    // Best-effort cache invalidation.
  }
}

export function getSupabaseConfig(env = process.env) {
  const url = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY || '';
  return url && key ? { url, key } : null;
}

async function fetchAllRows(cfg, table, selectCols, fetcher = fetch, filters = '') {
  const headers = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    Prefer: 'count=exact'
  };
  const pageSize = 1000;
  const base = `${cfg.url}/rest/v1/${table}?select=${encodeURIComponent(selectCols)}${filters ? '&' + filters : ''}&order=id.asc`;
  const firstRes = await fetcher(`${base}&limit=${pageSize}&offset=0`, {
    headers,
    signal: AbortSignal.timeout(20000)
  });
  if (!firstRes.ok) throw new Error(`Supabase ${table} error: ${firstRes.status}`);
  const firstRows = await firstRes.json();
  const range = firstRes.headers.get('content-range') || '';
  const total = Number(range.split('/')[1]);
  if (!Number.isFinite(total) || total <= pageSize) return firstRows;

  const offsets = [];
  for (let off = pageSize; off < total; off += pageSize) offsets.push(off);
  const all = [...firstRows];
  for (let i = 0; i < offsets.length; i += PAGE_FETCH_CONCURRENCY) {
    const batch = offsets.slice(i, i + PAGE_FETCH_CONCURRENCY);
    const pages = await Promise.all(
      batch.map(async off => {
        const res = await fetcher(`${base}&limit=${pageSize}&offset=${off}`, {
          headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
          signal: AbortSignal.timeout(20000)
        });
        if (!res.ok) throw new Error(`Supabase ${table} offset ${off}: ${res.status}`);
        return res.json();
      })
    );
    for (const rows of pages) all.push(...rows);
  }
  return all;
}

function locKeys(loc) {
  return [
    JSON.stringify(loc.slice(0, 2)),
    JSON.stringify(loc.slice(0, 3)),
    JSON.stringify(loc.slice(0, 5))
  ];
}

function emptyGroup() {
  return { total: 0, scoreSum: 0, dimensionSums: [0, 0, 0], high: [0, 0, 0], quadrants: {}, talentPool: {} };
}

function mapTalentBand(rawBand, finalScore) {
  const s = String(rawBand || '').toLowerCase();
  if (s.includes('excellent')) return 'excellent';
  if (s.includes('good')) return 'good';
  if (s.includes('core')) return 'core';
  if (s.includes('growth')) return 'growth';
  if (finalScore >= 90) return 'excellent';
  if (finalScore >= 80) return 'good';
  if (finalScore >= 70) return 'core';
  return 'growth';
}

function mapSegmentAndChannel(row) {
  const ctp = String(row.ctp || '').trim().toLowerCase();
  const model = String(row.business_model || '').trim().toLowerCase();
  let segment = null;
  if (ctp === 'grapari') {
    if (model === 'momo') segment = 'Walk In Mitra';
    else if (model === 'tomo') segment = 'Walk In TOMO';
  } else if (ctp === 'call center') segment = 'Call In';
  else if (ctp === 'ecare' || ctp === 'e-care') segment = 'E-Care';

  const channel = ctp === 'grapari' ? 'GraPARI' : ctp === 'call center' ? 'Call Center' : 'E-Care';
  const mappedCtp = ctp === 'grapari' || ctp === 'call center' || ctp === 'ecare' || ctp === 'e-care';
  const csrBucket = segment || (ctp === 'grapari' ? 'GraPARI model belum tercatat' : 'CTP belum terpetakan');
  return { segment, channel, mappedCtp, csrBucket };
}

export function buildAskSummaryAndPlacements(rows, fallbackAsk) {
  const byMonth = new Map();
  for (const r of rows) {
    const m = String(r.periode_date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(m)) continue;
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(r);
  }

  const summary = {};
  const placements = {};
  const roster = new Map();
  const sortedMonths = [...byMonth.keys()].sort();

  for (const month of sortedMonths) {
    const monthRows = byMonth.get(month);
    const fbSummary = fallbackAsk?.summary?.[month] || {};
    const groups = {};
    const locations = {};
    const csrCounts = { 'Walk In Mitra': 0, 'Walk In TOMO': 0, 'Call In': 0, 'E-Care': 0, 'GraPARI model belum tercatat': 0, 'CTP belum terpetakan': 0 };
    const csrLocations = {};
    const tryoutScores = {};
    const tryoutLocations = {};
    const rankingExtras = {};
    const excludedPlacements = {};
    const latestQuadrants = { quarter: {} };
    const latestLocationQuadrants = { quarter: {} };
    const latestTalentPool = {};
    const latestLocationTalentPool = {};
    const monthPlacements = {};
    let excluded = 0, incomplete = 0, unassigned = 0;

    for (const [rowIndex, r] of monthRows.entries()) {
      const agent = String(r.nik_siad || '').trim();
      const job = String(r.job || '').trim();
      if (!askKpiIncluded(r)) {
        excluded++;
        const { segment, channel, mappedCtp } = mapSegmentAndChannel(r);
        if (mappedCtp) {
          const area = channel === 'GraPARI' ? (String(r.area || '').trim() || 'Area belum tersedia') : '';
          const region = String(r.regional || '').trim() || 'Region belum tersedia';
          const unitId = r.unit_id != null ? String(r.unit_id).trim() : '';
          const unitName = String(r.unit_name || '').trim() || 'Unit belum tersedia';
          const scores = ['attitude', 'skill', 'knowledge'].map(col => r[col] == null || r[col] === '' ? null : Number(r[col]));
          const validScores = scores.every(score => score !== null && Number.isFinite(score) && score >= 0 && score <= 100) ? scores : [];
          const finalScore = r.skor_akhir == null || r.skor_akhir === '' ? null : Number(r.skor_akhir);
          excludedPlacements[`${agent || 'no-nik'}:${rowIndex}`] = [
            segment, String(r.kuadran_ask || '').trim().toUpperCase() || 'BELUM TERSEDIA',
            [channel, area, region, unitId, unitName], String(r.employee_name || '').trim(),
            validScores, 'unclassified', null, job,
            Number.isFinite(finalScore) && finalScore >= 0 && finalScore <= 100 ? finalScore : null,
            null, agent, String(r.mitra_pengelola || '').trim(), String(r.job_name || '').trim(),
            false, String(r.catatan_validasi || ''), String(r.employee_status_siad ?? '')
          ];
        }
        continue;
      }
      if (!agent) continue;

      const { segment, channel, mappedCtp, csrBucket } = mapSegmentAndChannel(r);
      csrCounts[csrBucket] = (csrCounts[csrBucket] || 0) + 1;
      const area = channel === 'GraPARI' ? (String(r.area || '').trim() || 'Area belum tersedia') : '';
      const region = String(r.regional || '').trim() || 'Region belum tersedia';
      const unitId = r.unit_id != null ? String(r.unit_id).trim() : '';
      const unitName = String(r.unit_name || '').trim() || 'Unit belum tersedia';
      const loc = [channel, area, region, unitId, unitName];
      const keys = mappedCtp ? locKeys(loc) : [];

      if (keys.length) {
        roster.set(agent, {
          name: String(r.employee_name || '').trim(),
          channel,
          area,
          region,
          unit: unitName,
          unitId,
          model: String(r.business_model || '').trim()
        });
        for (const k of keys) {
          csrLocations[k] ??= {};
          csrLocations[k][csrBucket] = (csrLocations[k][csrBucket] || 0) + 1;
        }
      }

      const agentTryout = {};
      for (const [col, label] of [['to_1', 'TO 1'], ['to_2', 'TO 2'], ['to_3', 'TO 3'], ['ifest', 'iFest']]) {
        const val = r[col];
        if (val == null || val === '') continue;
        const score = Number(val);
        if (!Number.isFinite(score) || score < 0 || score > 100) continue;
        agentTryout[label] = score;
        const band = score >= 80 ? 'high' : score >= 60 ? 'mid' : 'low';
        for (const bucket of [tryoutScores, ...keys.map(k => (tryoutLocations[k] ??= {}))]) {
          const g = (bucket[label] ??= { count: 0, sum: 0, high: 0, mid: 0, low: 0 });
          g.count += 1;
          g.sum += score;
          g[band] += 1;
        }
      }

      const parseTapping = rawVal => {
        if (rawVal == null || rawVal === '') return null;
        const n = Number(rawVal);
        return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
      };
      const tappingScores = [
        parseTapping(r.tapping_attitude),
        parseTapping(r.tapping_skill),
        parseTapping(r.tapping_knowledge)
      ];

      const quadrantRaw = String(r.kuadran_ask || '').trim();
      if (quadrantRaw.toLowerCase() === 'non kuadran') {
        excluded++;
        const sf = Number(r.skor_akhir);
        if (job.toLowerCase() === 'cs sar' && mappedCtp && Number.isFinite(sf) && sf >= 0 && sf <= 100) {
          rankingExtras[agent] = [null, 'BELUM TERSEDIA', loc, String(r.employee_name || ''), [0, 0, 0], 'unclassified', agentTryout, job, sf, tappingScores, agent, String(r.mitra_pengelola || '').trim(), String(r.job_name || '').trim(), true, String(r.catatan_validasi || ''), String(r.employee_status_siad ?? '')];
        }
        continue;
      }

      const att = Number(r.attitude), ski = Number(r.skill), kno = Number(r.knowledge);
      if (![att, ski, kno].every(v => Number.isFinite(v) && v >= 0 && v <= 100)) {
        incomplete++;
        continue;
      }
      const scores = [att, ski, kno];
      const weighted = (att * 4 + ski * 3 + kno * 3) / 10;
      const skorAkhir = r.skor_akhir != null && Number.isFinite(Number(r.skor_akhir)) ? Number(r.skor_akhir) : weighted;

      if (!segment) {
        unassigned++;
        if (mappedCtp) {
          rankingExtras[agent] = [null, 'BELUM TERSEDIA', loc, String(r.employee_name || ''), scores, 'unclassified', agentTryout, job, skorAkhir, tappingScores, agent, String(r.mitra_pengelola || '').trim(), String(r.job_name || '').trim(), true, String(r.catatan_validasi || ''), String(r.employee_status_siad ?? '')];
        }
        continue;
      }

      let label = quadrantRaw.toUpperCase();
      if (!/^(?:HAHAKO|HALOKO|LOHAKO|LOLOKO) \((?:HA|LA)\)$/.test(label)) label = 'BELUM TERSEDIA';
      const talent = mapTalentBand(r.talent_pool, skorAkhir);

      monthPlacements[agent] = [segment, label, loc, String(r.employee_name || ''), scores, talent, agentTryout, job, skorAkhir, tappingScores, agent, String(r.mitra_pengelola || '').trim(), String(r.job_name || '').trim(), askKpiIncluded(r), String(r.catatan_validasi || ''), String(r.employee_status_siad ?? ''), r.ask_transfer_kpi_override === true];

      const g = (groups[segment] ??= emptyGroup());
      g.total += 1;
      g.scoreSum += weighted;
      for (let i = 0; i < 3; i++) {
        g.dimensionSums[i] += scores[i];
        if (scores[i] >= 80) g.high[i] += 1;
      }
      g.quadrants[label] = (g.quadrants[label] || 0) + 1;
      g.talentPool[talent] = (g.talentPool[talent] || 0) + 1;

      latestQuadrants.quarter[segment] ??= {};
      latestQuadrants.quarter[segment][label] = (latestQuadrants.quarter[segment][label] || 0) + 1;
      latestTalentPool[segment] ??= {};
      latestTalentPool[segment][talent] = (latestTalentPool[segment][talent] || 0) + 1;

      for (const k of keys) {
        const lg = ((locations[k] ??= {})[segment] ??= emptyGroup());
        lg.total += 1;
        lg.scoreSum += weighted;
        for (let i = 0; i < 3; i++) {
          lg.dimensionSums[i] += scores[i];
          if (scores[i] >= 80) lg.high[i] += 1;
        }
        lg.quadrants[label] = (lg.quadrants[label] || 0) + 1;
        lg.talentPool[talent] = (lg.talentPool[talent] || 0) + 1;

        latestLocationQuadrants.quarter[k] ??= {};
        latestLocationQuadrants.quarter[k][segment] ??= {};
        latestLocationQuadrants.quarter[k][segment][label] = (latestLocationQuadrants.quarter[k][segment][label] || 0) + 1;

        latestLocationTalentPool[k] ??= {};
        latestLocationTalentPool[k][segment] ??= {};
        latestLocationTalentPool[k][segment][talent] = (latestLocationTalentPool[k][segment][talent] || 0) + 1;
      }
    }

    summary[month] = {
      groups,
      locations,
      csrCounts,
      csrLocations,
      tryoutScores,
      tryoutLocations,
      tappingParameters: fbSummary.tappingParameters || {},
      excluded,
      incomplete,
      unassigned,
      rankingExtras,
      excludedPlacements,
      latestQuadrants,
      latestLocationQuadrants,
      latestTalentPool,
      latestLocationTalentPool
    };
    placements[month] = monthPlacements;
  }

  return { ask: { summary, placements }, roster };
}

export function buildAskMapSummary(rows) {
  const csrLocations = {};
  for (const row of rows) {
    if (!askKpiIncluded(row) || !String(row.nik_siad || '').trim()) continue;
    const {channel,mappedCtp,csrBucket} = mapSegmentAndChannel(row);
    if (!mappedCtp) continue;
    const area = channel === 'GraPARI' ? (String(row.area || '').trim() || 'Area belum tersedia') : '';
    const region = String(row.regional || '').trim() || 'Region belum tersedia';
    const unitId = row.unit_id != null ? String(row.unit_id).trim() : '';
    const unitName = String(row.unit_name || '').trim() || 'Unit belum tersedia';
    const keys = locKeys([channel,area,region,unitId,unitName]);
    for (const key of keys) {
      const counts = (csrLocations[key] ??= {});
      counts[csrBucket] = (counts[csrBucket] || 0) + 1;
    }
  }
  return {csrLocations};
}

export async function getSupabaseAskMapSummary(cfg, {month,fetcher=fetch}={}) {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month || '')) throw new Error('Invalid ASK map month');
  const key = `${cfg.url}|${month}`;
  const cached = ASK_MAP_CACHE.get(key);
  if (cached && Date.now()-cached.ts < CACHE_TTL_MS) return cached.pending;
  const mapSnapKey = `map:${month}`;
  const after = new Date(`${month}-01T00:00:00Z`);
  after.setUTCMonth(after.getUTCMonth()+1);
  const filters = new URLSearchParams();
  filters.append('periode_date',`gte.${month}-01`);
  filters.append('periode_date',`lt.${after.toISOString().slice(0,10)}`);
  const pending = (async () => {
    const snap = await readReportSnapshot(cfg, mapSnapKey, null, fetcher);
    if (snap) return snap;
    const rows = await fetchAllRows(cfg,'ask_employees',ASK_MAP_SELECT,fetcher,filters.toString());
    const result = rows.length ? buildAskMapSummary(rows) : null;
    if (result) await writeReportSnapshot(cfg, mapSnapKey, result, '', fetcher);
    return result;
  })().catch(error => {
    if (ASK_MAP_CACHE.get(key)?.pending === pending) ASK_MAP_CACHE.delete(key);
    throw error;
  });
  if (ASK_MAP_CACHE.size >= 4) ASK_MAP_CACHE.delete(ASK_MAP_CACHE.keys().next().value);
  ASK_MAP_CACHE.set(key,{ts:Date.now(),pending});
  return pending;
}

function parsePeriodeInput(val) {
  const m = String(val || '').trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (!m) return '';
  const mon = MONTHS_ID[m[1].toLowerCase()];
  return mon ? `${m[2]}-${mon}` : '';
}

function inferMaterial(title, file) {
  const s = `${title || ''} ${file || ''}`.toLowerCase();
  if (s.includes('bad ticket')) return 'Bad Ticket';
  if (s.includes('product')) return 'Product';
  return String(title || 'Training').trim();
}

function buildLearningFromSupabase(trOnline, trOffline, btGrapari, btNonGrapari, btMobile, roster, fallbackLearning) {
  const training = [];
  const hardSkill = [];
  const agentFirstTrainingDate = new Map();

  for (const [rows, defaultMethod] of [[trOnline, 'Online'], [trOffline, 'Offline']]) {
    for (const r of rows) {
      const id = String(r.nik_siad || '').trim();
      const date = String(r.tanggal || '').slice(0, 10);
      if (!id || !date) continue;
      if (!agentFirstTrainingDate.has(id) || date < agentFirstTrainingDate.get(id)) {
        agentFirstTrainingDate.set(id, date);
      }

      const info = roster.get(id);
      const rawArea = String(r.area || '').trim();
      const channel = info?.channel || (rawArea.toLowerCase().includes('contact center')
        ? (String(r.unit_type || '').toLowerCase().includes('ecare') ? 'E-Care' : 'Call Center')
        : 'GraPARI');
      const area = channel === 'GraPARI' ? (rawArea || info?.area || '') : '';
      const region = String(r.regional || '').trim() || info?.region || '';
      const unit = String(r.unit_grapari || '').trim() || info?.unit || '';
      const model = info?.model || '';
      const unitId = info?.unitId || '';
      const title = String(r.training || '').trim() || 'Training';
      const batch = r.batch != null ? String(r.batch) : '';
      const method = String(r.metode || defaultMethod).trim();
      const material = inferMaterial(r.training, r.file);
      const pre = r.nilai_pre_test != null ? Number(r.nilai_pre_test) : null;
      const post = r.nilai_post_test != null ? Number(r.nilai_post_test) : null;

      training.push({
        id, date,
        session: [date, title.toLowerCase(), batch, method.toLowerCase()],
        title,
        type: String(r.jenis_training || 'Hard Skill').trim(),
        program: material,
        channel, area, region, unit, pre, post, model, unitId
      });

      hardSkill.push({
        id, date,
        session: [date, title.toLowerCase(), method.toLowerCase(), batch],
        name: String(r.nama || info?.name || '').trim(),
        material, title, batch, method, channel, area,
        site: '', region, unit,
        function: String(r.fungsi_kerja || '').trim(),
        surveySubmitted: String(r.submit_survey || '').trim().toUpperCase() === 'V',
        pre, post, model, unitId
      });
    }
  }

  const btMap = new Map();
  const btAgentMap = new Map();

  const recordBadTicket = ({ month, channel, area, region, unit, site, category, symptom, service, agent, createMonth }) => {
    if (!month) return;
    const btKey = `${month}|${channel}|${area}|${region}|${unit}|${site}|${category}|${symptom}|${service}`;
    let btEntry = btMap.get(btKey);
    if (!btEntry) {
      btEntry = { month, channel, area, region, unit, site, category, symptom, service, count: 0 };
      btMap.set(btKey, btEntry);
    }
    btEntry.count += 1;

    if (agent) {
      const info = roster.get(agent);
      const trainDate = agentFirstTrainingDate.get(agent);
      const matched = Boolean(trainDate);
      const after = matched && createMonth ? createMonth > trainDate.slice(0, 7) : false;
      const agKey = `${month}|${channel}|${area}|${region}|${unit}|${site}|${agent}|${service}|${after}`;
      let agEntry = btAgentMap.get(agKey);
      if (!agEntry) {
        agEntry = {
          month, channel, area, region, unit, site,
          agent, name: info?.name || '', matched, after, service, count: 0
        };
        btAgentMap.set(agKey, agEntry);
      }
      agEntry.count += 1;
    }
  };

  for (const [rows, isGrapari] of [[btGrapari, true], [btNonGrapari, false]]) {
    for (const r of rows) {
      const month = parsePeriodeInput(r.periode_input);
      if (!month) continue;
      const agent = String(r.siad_creator || '').trim();
      const info = roster.get(agent);
      const klas = String(r.klasifikasi_unit_creator || '').toLowerCase();
      const channel = isGrapari ? 'GraPARI' : (klas.includes('care') ? 'E-Care' : 'Call Center');
      const area = isGrapari ? (String(r.area || '').trim() || info?.area || '') : '';
      const region = isGrapari ? (String(r.region || '').trim() || info?.region || '') : (info?.region || '');
      const unit = String(r.unit_name_creator || '').trim() || info?.unit || '';
      const category = String(r.kategori_bad_tiket || '').trim() || 'Lainnya';
      const symptom = String(r.kip_symptomp || '').trim();
      const src = String(r.source_bad_ticket || '').toLowerCase();
      const service = src.includes('mobile') ? 'Mobile' : 'Fixed';
      recordBadTicket({
        month, channel, area, region, unit, site: '', category, symptom, service,
        agent, createMonth: String(r.create_date || '').slice(0, 7)
      });
    }
  }

  for (const r of btMobile || []) {
    const month = String(r.bulan || '').trim().slice(0, 7);
    if (!month) continue;
    const agent = String(r.creator || '').trim();
    const info = roster.get(agent);
    const channel = String(r.ctp || '').trim() || 'GraPARI';
    const area = channel === 'GraPARI' ? (String(r.area || '').trim() || info?.area || '') : '';
    const region = String(r.regional || '').trim() || info?.region || '';
    const unit = String(r.unit_name || '').trim() || info?.unit || '';
    const site = String(r.site || '').trim();
    const category = String(r.bad_ticket || '').trim() || 'Lainnya';
    const symptom = String(r.case_type_3 || '').trim();
    const createMonth = String(r.created_date || r.tgl_tiket || '').trim().slice(0, 7);
    recordBadTicket({
      month, channel, area, region, unit, site, category, symptom, service: 'Mobile',
      agent, createMonth
    });
  }

  return {
    ...(fallbackLearning || {}),
    training,
    hardSkill,
    badTickets: [...btMap.values()],
    badTicketAgents: [...btAgentMap.values()],
    hasTraining: training.length > 0,
    hasTryout: Boolean(fallbackLearning?.tryout?.length)
  };
}

export async function getSupabaseAskDashboard(cfg, { from, to, fallbackAsk = null, fetcher = fetch } = {}) {
  const valid = month => /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month);
  if (!valid(from) || !valid(to) || from > to) {
    throw new Error('Invalid ASK dashboard month range');
  }
  const now = Date.now();
  const dashSnapKey = `dash:${from}:${to}`;
  const needVersionCheck = !CACHE.ask || now - CACHE.askVersionCheckedAt >= VERSION_CHECK_TTL_MS;
  const [versionResponse, dashSnapRow] = await Promise.all([
    needVersionCheck ? fetcher(`${cfg.url}/rest/v1/ask_monthly_confirmations?select=confirmed_at&order=confirmed_at.desc&limit=1`, {
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
      signal: AbortSignal.timeout(10000)
    }) : Promise.resolve(null),
    readReportSnapshot(cfg, dashSnapKey, null, fetcher)
  ]);
  let versionChanged = false;
  if (versionResponse) {
    if (!versionResponse.ok) throw new Error(`Supabase ASK decision version: ${versionResponse.status}`);
    const version = (await versionResponse.json())[0]?.confirmed_at || '';
    CACHE.askVersionCheckedAt = Date.now();
    if (CACHE.askDecisionVersion !== version) {
      versionChanged = true;
      invalidateAskCache();
      ASK_SUMMARY_SNAP_CACHE.summary = null;
      ASK_SUMMARY_SNAP_CACHE.ts = 0;
      CACHE.askDecisionVersion = version;
    }
  }
  if (ASK_SUMMARY_SNAP_CACHE.summary && Date.now() - ASK_SUMMARY_SNAP_CACHE.ts < CACHE_TTL_MS && ASK_SUMMARY_SNAP_CACHE.version === CACHE.askDecisionVersion) {
    return { summary: ASK_SUMMARY_SNAP_CACHE.summary, months: Object.keys(ASK_SUMMARY_SNAP_CACHE.summary).sort() };
  }
  if (!versionChanged && dashSnapRow && dashSnapRow.summary) {
    return dashSnapRow;
  }
  const snap = await readReportSnapshot(cfg, 'ask_summary', CACHE.askDecisionVersion, fetcher);
  if (snap) {
    ASK_SUMMARY_SNAP_CACHE.summary = snap;
    ASK_SUMMARY_SNAP_CACHE.ts = Date.now();
    ASK_SUMMARY_SNAP_CACHE.version = CACHE.askDecisionVersion;
    return { summary: snap, months: Object.keys(snap).sort() };
  }
  const key = `${cfg.url}|${from}|${to}`;
  const cached = ASK_RANGE_CACHE.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached.pending;
  const after = new Date(`${to}-01T00:00:00Z`);
  after.setUTCMonth(after.getUTCMonth() + 1);
  const filters = new URLSearchParams();
  filters.append('periode_date', `gte.${from}-01`);
  filters.append('periode_date', `lt.${after.toISOString().slice(0,10)}`);
  const monthsRequest = fetcher(`${cfg.url}/rest/v1/rpc/cms_uploaded_months`, {
    method: 'POST',
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({p_table:'ask_employees'}),
    signal: AbortSignal.timeout(10000)
  });
  const pending = Promise.all([
    fetchAllRows(cfg, 'ask_employees', ASK_SELECT, fetcher, filters.toString()),
    monthsRequest,
    typeof fallbackAsk === 'function' ? fallbackAsk() : fallbackAsk
  ]).then(async ([rows, monthsResponse, fbAsk]) => {
    const ask = buildAskSummaryAndPlacements(rows, fbAsk).ask;
    const reportedMonths = monthsResponse.ok ? (await monthsResponse.json()).map(item => item.bulan) : Object.keys(fbAsk?.summary || {});
    const result = {summary:slimAskSummaryPayload(ask.summary), months:[...new Set([...reportedMonths,...Object.keys(ask.summary)])].sort()};
    await writeReportSnapshot(cfg, dashSnapKey, result, CACHE.askDecisionVersion || '', fetcher);
    return result;
  }).catch(error => {
    if (ASK_RANGE_CACHE.get(key)?.pending === pending) ASK_RANGE_CACHE.delete(key);
    throw error;
  });
  ASK_RANGE_CACHE.set(key, {ts:Date.now(),pending});
  return pending;
}

async function getSupabaseAskPeriodSource(cfg, { from, to, fallbackAsk = null, fetcher = fetch, kind } = {}) {
  const valid = month => /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month);
  if (!valid(from) || !valid(to) || from > to) throw new Error('Invalid ASK report month range');
  const cache = kind === 'tapping' ? ASK_TAPPING_CACHE : ASK_RANK_CACHE;
  const select = kind === 'tapping' ? ASK_TAPPING_SELECT : ASK_RANK_SELECT;
  const now = Date.now();
  if (!CACHE.ask || now - CACHE.askVersionCheckedAt >= VERSION_CHECK_TTL_MS) {
    const versionResponse = await fetcher(`${cfg.url}/rest/v1/ask_monthly_confirmations?select=confirmed_at&order=confirmed_at.desc&limit=1`, {
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` }, signal: AbortSignal.timeout(10000)
    });
    if (!versionResponse.ok) throw new Error(`Supabase ASK decision version: ${versionResponse.status}`);
    const version = (await versionResponse.json())[0]?.confirmed_at || '';
    CACHE.askVersionCheckedAt = Date.now();
    if (CACHE.askDecisionVersion !== version) {
      invalidateAskCache();
      CACHE.askDecisionVersion = version;
    }
  }
  const first = new Date(`${from}-01T00:00:00Z`);
  if (kind === 'ranking' && from === to) first.setUTCMonth(first.getUTCMonth() - 1);
  const fetchedFrom = first.toISOString().slice(0,7);
  const key = `${cfg.url}|${fetchedFrom}|${to}`;
  for (const [cacheKey, entry] of cache) if (now - entry.ts >= CACHE_TTL_MS) cache.delete(cacheKey);
  const cached = cache.get(key);
  if (cached) return cached.pending;
  for (const candidate of cache.values()) {
    if (candidate.url !== cfg.url || candidate.from > fetchedFrom) continue;
    if (candidate.to >= to) return candidate.pending;
    if (candidate.result && candidate.to >= (candidate.result.availableMonths.at(-1) || '') && to > candidate.to) return candidate.pending;
  }
  const after = new Date(`${to}-01T00:00:00Z`);
  after.setUTCMonth(after.getUTCMonth() + 1);
  const fetchPeriodRows = async () => {
    if (!snapshotsEnabled(cfg, fetcher) || fetchedFrom === to) {
      const filters = new URLSearchParams();
      filters.append('periode_date', `gte.${first.toISOString().slice(0,10)}`);
      filters.append('periode_date', `lt.${after.toISOString().slice(0,10)}`);
      return fetchAllRows(cfg, 'ask_employees', select, fetcher, filters.toString());
    }
    const monthFilters = [];
    for (let cur = new Date(first); cur < after; cur.setUTCMonth(cur.getUTCMonth() + 1)) {
      const mStart = cur.toISOString().slice(0, 10);
      const next = new Date(cur);
      next.setUTCMonth(next.getUTCMonth() + 1);
      const mEnd = next.toISOString().slice(0, 10);
      const f = new URLSearchParams();
      f.append('periode_date', `gte.${mStart}`);
      f.append('periode_date', `lt.${mEnd}`);
      monthFilters.push(f.toString());
    }
    const monthPages = await Promise.all(monthFilters.map(f => fetchAllRows(cfg, 'ask_employees', select, fetcher, f)));
    return monthPages.flat();
  };
  const monthsRequest = fetcher(`${cfg.url}/rest/v1/rpc/cms_uploaded_months`, {
    method: 'POST',
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({p_table:'ask_employees'}), signal: AbortSignal.timeout(10000)
  });
  const pending = Promise.all([
    fetchPeriodRows(), monthsRequest,
    typeof fallbackAsk === 'function' ? fallbackAsk() : fallbackAsk
  ]).then(async ([rows, monthsResponse, fbAsk]) => {
    const ask = buildAskSummaryAndPlacements(rows, fbAsk).ask;
    const months = monthsResponse.ok ? (await monthsResponse.json()).map(item => item.bulan) : Object.keys(fbAsk?.placements || {});
    return {ask, availableMonths:[...new Set([...months,...Object.keys(ask.placements)])].sort(), version: CACHE.askDecisionVersion || ''};
  }).catch(error => {
    if (cache.get(key)?.pending === pending) cache.delete(key);
    throw error;
  });
  if (cache.size >= 4) cache.delete(cache.keys().next().value);
  const entry = {ts:now,url:cfg.url,from:fetchedFrom,to,pending,result:null};
  pending.then(result => { entry.result = result; }, () => {});
  cache.set(key, entry);
  return pending;
}

export const getSupabaseAskRankingSource = (cfg, options) => getSupabaseAskPeriodSource(cfg, {...options,kind:'ranking'});
export const getSupabaseAskTappingSource = (cfg, options) => getSupabaseAskPeriodSource(cfg, {...options,kind:'tapping'});

export async function getSupabaseDatasets(cfg, { fallbackAsk = null, fallbackLearning = null, fetcher = fetch, kind = 'all' } = {}) {
  const trSelect = 'nik_siad,nama,unit_grapari,regional,area,unit_type,fungsi_kerja,batch,nilai_pre_test,nilai_post_test,submit_survey,training,file,tanggal,jenis_training,metode';
  const btGrapariSelect = 'periode_input,source_bad_ticket,kip_symptomp,siad_creator,unit_name_creator,klasifikasi_unit_creator,area,region,create_date,kategori_bad_tiket';
  const btNonGrapariSelect = 'periode_input,source_bad_ticket,kip_symptomp,siad_creator,unit_name_creator,klasifikasi_unit_creator,create_date,kategori_bad_tiket';
  const btMobileSelect = 'case_type_3,tgl_tiket,created_date,bad_ticket,creator,unit_name,regional,ctp,bulan,site,area';

  const cfgKey = `${cfg.url}|${cfg.key}`;
  if (CACHE.cfgKey !== cfgKey) {
    invalidateReportCache();
    CACHE.cfgKey = cfgKey;
  }

  const loadAsk = async () => {
    const now = Date.now();
    const askWarm = Boolean(CACHE.ask && now - CACHE.askTs < CACHE_TTL_MS);
    if (!askWarm || now - CACHE.askVersionCheckedAt >= VERSION_CHECK_TTL_MS) {
      // A small version lookup makes a confirmation visible across serverless instances.
      const versionResponse = await fetcher(`${cfg.url}/rest/v1/ask_monthly_confirmations?select=confirmed_at&order=confirmed_at.desc&limit=1`, {
        headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
        signal: AbortSignal.timeout(10000)
      });
      if (!versionResponse.ok) throw new Error(`Supabase ASK decision version: ${versionResponse.status}`);
      const version = (await versionResponse.json())[0]?.confirmed_at || '';
      CACHE.askVersionCheckedAt = Date.now();
      if (CACHE.askDecisionVersion !== version) {
        invalidateAskCache();
        CACHE.askDecisionVersion = version;
      }
    }
    if (CACHE.ask && Date.now() - CACHE.askTs < CACHE_TTL_MS) return Promise.resolve({ ask: CACHE.ask, roster: CACHE.roster });
    if (!CACHE.askPending) {
      CACHE.askPending = Promise.all([
        fetchAllRows(cfg, 'ask_employees', ASK_SELECT, fetcher),
        typeof fallbackAsk === 'function' ? fallbackAsk() : fallbackAsk
      ])
        .then(([rows, fbAsk]) => buildAskSummaryAndPlacements(rows, fbAsk))
        .then(result => {
          CACHE.ask = result.ask;
          CACHE.roster = result.roster;
          CACHE.askTs = Date.now();
          return result;
        })
        .finally(() => { CACHE.askPending = null; });
    }
    return CACHE.askPending;
  };

  if (kind === 'ask') {
    const { ask } = await loadAsk();
    return { ask, learning: null };
  }

  const loadRoster = async () => {
    if (CACHE.roster && Date.now() - CACHE.askTs < CACHE_TTL_MS) return CACHE.roster;
    if (CACHE.askPending) return (await CACHE.askPending).roster;
    const rows = await fetchAllRows(cfg, 'ask_employees', ASK_ROSTER_SELECT, fetcher);
    const roster = buildRosterFromRows(rows);
    CACHE.roster = roster;
    return roster;
  };

  if (!CACHE.learning || Date.now() - CACHE.learningTs >= CACHE_TTL_MS) {
    if (!CACHE.learningPending) {
      CACHE.learningPending = (async () => {
        if (kind === 'learning') {
          const snap = await readReportSnapshot(cfg, 'learning', null, fetcher);
          if (snap) {
            CACHE.learning = snap;
            CACHE.learningTs = Date.now();
            return CACHE.learning;
          }
        }
        const [roster, trOnline, trOffline, btGrapari, btNonGrapari, btMobile, fbLearning] = await Promise.all([
          kind === 'learning' ? loadRoster() : loadAsk().then(res => res.roster),
          fetchAllRows(cfg, 'training_online', trSelect, fetcher),
          fetchAllRows(cfg, 'training_offline', trSelect, fetcher),
          fetchAllRows(cfg, 'bad_tickets_grapari', btGrapariSelect, fetcher),
          fetchAllRows(cfg, 'bad_tickets_non_grapari', btNonGrapariSelect, fetcher),
          fetchAllRows(cfg, 'bad_tickets_mobile', btMobileSelect, fetcher),
          typeof fallbackLearning === 'function' ? fallbackLearning() : fallbackLearning
        ]);
        CACHE.learning = buildLearningFromSupabase(trOnline, trOffline, btGrapari, btNonGrapari, btMobile, roster, fbLearning);
        CACHE.learningTs = Date.now();
        void writeReportSnapshot(cfg, 'learning', CACHE.learning, '', fetcher);
        return CACHE.learning;
      })().finally(() => { CACHE.learningPending = null; });
    }
    await CACHE.learningPending;
  }
  return { ask: kind === 'learning' ? null : (await loadAsk()).ask, learning: CACHE.learning };
}

const ASK_SUMMARY_SNAP_CACHE = { summary: null, ts: 0, version: null, pending: null };

export async function getSupabaseAskSummary(cfg, { fallbackAsk = null, fetcher = fetch } = {}) {
  const cfgKey = `${cfg.url}|${cfg.key}`;
  if (CACHE.cfgKey !== cfgKey) {
    invalidateReportCache();
    ASK_SUMMARY_SNAP_CACHE.summary = null;
    ASK_SUMMARY_SNAP_CACHE.ts = 0;
    ASK_SUMMARY_SNAP_CACHE.version = null;
    CACHE.cfgKey = cfgKey;
  }
  if (CACHE.ask && Date.now() - CACHE.askTs < CACHE_TTL_MS) {
    return CACHE.ask.summary;
  }
  const now = Date.now();
  if (ASK_SUMMARY_SNAP_CACHE.summary && now - ASK_SUMMARY_SNAP_CACHE.ts < CACHE_TTL_MS && now - CACHE.askVersionCheckedAt < VERSION_CHECK_TTL_MS) {
    return ASK_SUMMARY_SNAP_CACHE.summary;
  }
  const versionResponse = await fetcher(`${cfg.url}/rest/v1/ask_monthly_confirmations?select=confirmed_at&order=confirmed_at.desc&limit=1`, {
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` },
    signal: AbortSignal.timeout(10000)
  });
  if (!versionResponse.ok) throw new Error(`Supabase ASK decision version: ${versionResponse.status}`);
  const version = (await versionResponse.json())[0]?.confirmed_at || '';
  CACHE.askVersionCheckedAt = Date.now();
  if (CACHE.askDecisionVersion !== version) {
    invalidateAskCache();
    ASK_SUMMARY_SNAP_CACHE.summary = null;
    ASK_SUMMARY_SNAP_CACHE.ts = 0;
    CACHE.askDecisionVersion = version;
  }
  if (ASK_SUMMARY_SNAP_CACHE.summary && Date.now() - ASK_SUMMARY_SNAP_CACHE.ts < CACHE_TTL_MS && ASK_SUMMARY_SNAP_CACHE.version === version) {
    return ASK_SUMMARY_SNAP_CACHE.summary;
  }
  if (!ASK_SUMMARY_SNAP_CACHE.pending) {
    ASK_SUMMARY_SNAP_CACHE.pending = (async () => {
      const snap = await readReportSnapshot(cfg, 'ask_summary', version, fetcher);
      if (snap) {
        ASK_SUMMARY_SNAP_CACHE.summary = snap;
        ASK_SUMMARY_SNAP_CACHE.ts = Date.now();
        ASK_SUMMARY_SNAP_CACHE.version = version;
        return snap;
      }
      const { ask } = await getSupabaseDatasets(cfg, { fallbackAsk, kind: 'ask', fetcher });
      const slim = slimAskSummaryPayload(ask.summary);
      void writeReportSnapshot(cfg, 'ask_summary', slim, version, fetcher);
      ASK_SUMMARY_SNAP_CACHE.summary = slim;
      ASK_SUMMARY_SNAP_CACHE.ts = Date.now();
      ASK_SUMMARY_SNAP_CACHE.version = version;
      return slim;
    })().finally(() => { ASK_SUMMARY_SNAP_CACHE.pending = null; });
  }
  return ASK_SUMMARY_SNAP_CACHE.pending;
}
