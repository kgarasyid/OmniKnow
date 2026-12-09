import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { classifyVocSentiment, classifyVocTopics, isConstructiveVoc } from './hard-skill-report.mjs';

export const VOC_SHEET_SOURCES = [
  {
    sourceKey: 'offline_grapari',
    label: 'Offline GraPARI',
    sheetId: '1ACokMRBWzE34kcJ4Mh171OTIBXoI1gyVnD1RVgAL7_Q',
    gid: '1464808962',
    deliveryMethod: 'Offline',
    defaultCtp: 'GraPARI',
  },
  {
    sourceKey: 'offline_cc',
    label: 'Offline Call Center & E-Care',
    sheetId: '1KB7fELGB8uV4vcLe4klra_w3A9MCtCTl1oOsjXotXS0',
    gid: '408813338',
    deliveryMethod: 'Offline',
    defaultCtp: 'Call Center',
  },
];

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const input = String(text || '').replace(/^\ufeff/, '');
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    if (row.some((v) => v.trim() !== '')) rows.push(row);
  }
  return rows;
}

function parseTimestamp(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!match) return null;
  const day = match[1].padStart(2, '0');
  const month = match[2].padStart(2, '0');
  const year = match[3];
  const hh = (match[4] || '00').padStart(2, '0');
  const mm = (match[5] || '00').padStart(2, '0');
  const ss = (match[6] || '00').padStart(2, '0');
  const reportDate = `${year}-${month}-${day}`;
  const reportMonth = `${year}-${month}-01`;
  const submittedAt = `${reportDate}T${hh}:${mm}:${ss}+07:00`;
  return { submittedAt, reportDate, reportMonth };
}

function toScore(value) {
  const n = Number(String(value ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
}

function normalizeCtp(raw, fallback) {
  const value = String(raw || '').trim().toLowerCase();
  if (!value) return fallback;
  if (value.includes('ecare') || value.includes('e-care')) return 'E-Care';
  if (value.includes('call') || value === 'cc') return 'Call Center';
  if (value.includes('grapari')) return 'GraPARI';
  return fallback;
}

function pickColumn(record, ...prefixes) {
  const keys = Object.keys(record);
  for (const prefix of prefixes) {
    const p = prefix.toLowerCase();
    const hit = keys.find((k) => k.toLowerCase().trim() === p) || keys.find((k) => k.toLowerCase().trim().startsWith(p));
    if (hit) return String(record[hit] ?? '').trim();
  }
  return '';
}

function normalizeVocRow(source, record) {
  const tsRaw = pickColumn(record, 'Timestamp');
  const parsedTs = parseTimestamp(tsRaw);
  if (!parsedTs) return null;

  const email = pickColumn(record, 'Email Address', 'Email').toLowerCase();
  const area = source.sourceKey === 'offline_grapari' ? pickColumn(record, 'Area') : '';
  const region = source.sourceKey === 'offline_grapari' ? pickColumn(record, 'Regional') : '';
  const siteOrUnit = source.sourceKey === 'offline_grapari'
    ? pickColumn(record, 'Nama GraPARI')
    : pickColumn(record, 'Lokasi Kerja');
  const ctp = source.sourceKey === 'offline_grapari'
    ? 'GraPARI'
    : normalizeCtp(pickColumn(record, 'Unit Kerja'), source.defaultCtp);

  const materialScore = toScore(pickColumn(record, '1.'));
  const speakerScore = toScore(pickColumn(record, '2.'));
  const usefulnessScore = toScore(pickColumn(record, '3.'));
  const scores = [materialScore, speakerScore, usefulnessScore].filter((n) => n !== null);
  const overallScore = scores.length
    ? Number((scores.reduce((sum, n) => sum + n, 0) / scores.length).toFixed(2))
    : null;
  const starBucket = overallScore !== null ? Math.max(1, Math.min(5, Math.round(overallScore))) : null;

  const usefulInsight = pickColumn(record, '4.');
  const commentText = pickColumn(record, '5.');
  const sentiment = classifyVocSentiment({ avgScore: overallScore, comment: commentText });
  const isConstructive = isConstructiveVoc(commentText);
  const topics = classifyVocTopics(commentText);

  const rowHash = createHash('sha256')
    .update(JSON.stringify([source.sourceKey, tsRaw, email, ctp, area, region, siteOrUnit, materialScore, speakerScore, usefulnessScore, usefulInsight, commentText]))
    .digest('hex');

  return {
    source_key: source.sourceKey,
    source_sheet_id: source.sheetId,
    source_gid: source.gid,
    source_row_hash: rowHash,
    submitted_at: parsedTs.submittedAt,
    report_date: parsedTs.reportDate,
    report_month: parsedTs.reportMonth,
    delivery_method: source.deliveryMethod,
    ctp,
    area,
    region,
    site_or_unit: siteOrUnit,
    program_name: 'Hard Skill Training',
    respondent_email: email,
    material_score: materialScore,
    speaker_score: speakerScore,
    usefulness_score: usefulnessScore,
    overall_score: overallScore,
    star_bucket: starBucket,
    sentiment,
    is_constructive: isConstructive,
    topics,
    useful_insight: usefulInsight,
    comment_text: commentText,
    raw_payload: record,
  };
}

export async function fetchVocSheets({ sources = VOC_SHEET_SOURCES, fetcher = fetch } = {}) {
  const rows = [];
  const stats = [];
  for (const source of sources) {
    const url = `https://docs.google.com/spreadsheets/d/${source.sheetId}/export?format=csv&gid=${source.gid}`;
    const res = await fetcher(url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`Failed to fetch ${source.sourceKey}: HTTP ${res.status}`);
    const csv = await res.text();
    const matrix = parseCsv(csv);
    const headers = matrix[0] || [];
    let parsedCount = 0;
    let skippedCount = 0;
    for (let i = 1; i < matrix.length; i += 1) {
      const vals = matrix[i];
      const record = Object.fromEntries(headers.map((h, idx) => [h, vals[idx] ?? '']));
      const normalized = normalizeVocRow(source, record);
      if (normalized) {
        rows.push(normalized);
        parsedCount += 1;
      } else {
        skippedCount += 1;
      }
    }
    stats.push({ sourceKey: source.sourceKey, label: source.label, parsedCount, skippedCount });
  }
  return { rows, stats };
}

export async function upsertVocToSupabase(rows, { url, serviceKey, fetcher = fetch } = {}) {
  if (!url || !serviceKey) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for --supabase');
  const endpoint = `${url.replace(/\/$/, '')}/rest/v1/voc_participant_responses?on_conflict=source_key,source_row_hash`;
  const chunkSize = 200;
  let uploaded = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const res = await fetcher(endpoint, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Supabase upsert failed (${res.status}): ${detail}`);
    }
    uploaded += chunk.length;
  }
  return uploaded;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = new Set(process.argv.slice(2));
  const outIdx = process.argv.indexOf('--out');
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : null;
  const { rows, stats } = await fetchVocSheets();
  const byCtp = {};
  const byMonth = {};
  const bySentiment = { positive: 0, neutral: 0, negative: 0 };
  for (const r of rows) {
    byCtp[r.ctp] = (byCtp[r.ctp] || 0) + 1;
    byMonth[r.report_month] = (byMonth[r.report_month] || 0) + 1;
    bySentiment[r.sentiment] = (bySentiment[r.sentiment] || 0) + 1;
  }
  if (outPath) {
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, JSON.stringify({ syncedAt: new Date().toISOString(), stats, rows }, null, 2));
  }
  let uploaded = 0;
  if (args.has('--supabase')) {
    uploaded = await upsertVocToSupabase(rows, {
      url: process.env.SUPABASE_URL,
      serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    });
  }
  console.log(JSON.stringify({ totalRows: rows.length, stats, byCtp, byMonth, bySentiment, uploaded, outPath }, null, 2));
}
