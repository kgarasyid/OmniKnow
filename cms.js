const TABLE_META = {
  ask_employees: { label: 'ASK Employees', pk: 'id', defaultMode: 'replace_period', desc: 'Master karyawan & skor ASK (PK: generated string UUID). Mode Replace per Bulan otomatis mencegah data ganda di bulan yang sama.' },
  training_online: { label: 'Training Online', pk: 'id', defaultMode: 'replace', desc: 'Peserta training metode Online (PK: id). Gunakan Replace All untuk update file bulanan.' },
  training_offline: { label: 'Training Offline', pk: 'id', defaultMode: 'replace', desc: 'Peserta training metode Offline (PK: id). Gunakan Replace All untuk update file bulanan.' },
  bad_tickets_grapari: { label: 'Bad Ticket GraPARI', pk: 'id', defaultMode: 'replace', desc: 'Raw All Grapari (PK: id). Gunakan Replace All untuk update file bulanan.' },
  bad_tickets_non_grapari: { label: 'Bad Ticket Non-GraPARI', pk: 'id', defaultMode: 'replace', desc: 'All CTP non-GraPARI (PK: id). Gunakan Replace All untuk update file bulanan.' },
  bad_tickets_mobile: { label: 'Bad Ticket Mobile', pk: 'id', defaultMode: 'replace', desc: 'Data Bad Ticket Mobile 2026 (PK: id). Gunakan Replace All untuk update file bulanan.' }
};

const NUMERIC_COLS = new Set(['to_1', 'to_2', 'to_3', 'ifest', 'to_ifest', 'tapping_attitude', 'tapping_skill', 'tapping_knowledge', 'tnps_people', 'attitude', 'skill', 'knowledge', 'skor_akhir']);
const INT_COLS = new Set(['unit_id', 'no', 'batch', 'nilai_pre_test', 'nilai_post_test']);
const DATE_COLS = new Set(['periode_date', 'tanggal', 'create_date']);
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

let activeTable = 'ask_employees';
let currentPage = 1;
let currentSearch = '';
let currentRows = [];
let parsedUploadRows = [];
let currentWorkbook = null;
let editingPkVal = null;

const $ = id => document.getElementById(id);
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

function normalizeColName(name) {
  const s = String(name || '')
    .replace(/\uFEFF/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (/^to_[123]_[a-z]+$/.test(s)) return s.slice(0, 4);
  if (/^ifest_[a-z]+$/.test(s)) return 'ifest';
  return s;
}

function cleanStr(val) {
  return String(val ?? '')
    .replace(/[\u202a-\u202e\u200e\u200f\uFEFF]/g, '')
    .trim();
}

function excelSerialToIso(val) {
  const s = cleanStr(val);
  if (!s) return null;
  const num = Number(s);
  if (!Number.isFinite(num) || num < 32874 || num > 73051) return s;
  const d = new Date(EXCEL_EPOCH_MS + Math.round(num * 86400000));
  const iso = d.toISOString();
  return Math.abs(num - Math.round(num)) < 1e-6 ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
}

function cleanCellValue(col, rawVal) {
  const s = cleanStr(rawVal);
  if (!s) return null;
  if (DATE_COLS.has(col)) return excelSerialToIso(s);
  if (INT_COLS.has(col)) {
    if (['X', '-', 'N/A', 'NA'].includes(s.toUpperCase())) return null;
    const n = Number(s.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n) : null;
  }
  if (NUMERIC_COLS.has(col)) {
    if (s.includes(',') && s.includes('.')) return Number(s.replace(/\./g, '').replace(',', '.'));
    if (/^\d+,\d+$/.test(s)) return Number(s.replace(',', '.'));
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return s;
}

function parseCsvText(text) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], next = s[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { cell += ch; }
    } else {
      if (ch === '"') { inQuotes = true; }
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\r' && next === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
      else if (ch === '\n' || ch === '\r') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else { cell += ch; }
    }
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function matrixToObjects(matrix) {
  if (!matrix.length) return [];
  const rawHeaders = matrix[0];
  const cols = rawHeaders.map((h, idx) => ({ idx, key: normalizeColName(h) })).filter(c => c.key !== '');
  const out = [];
  for (let r = 1; r < matrix.length; r++) {
    const rawRow = matrix[r] || [];
    const obj = {};
    let hasValue = false;
    for (const { idx, key } of cols) {
      const val = cleanCellValue(key, rawRow[idx]);
      if (val !== null && val !== '') hasValue = true;
      obj[key] = val;
    }
    if (hasValue) out.push(obj);
  }
  return out;
}

async function ensureXlsxLib() {
  if (window.XLSX) return window.XLSX;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Gagal memuat library Excel (SheetJS). Gunakan file .csv jika sedang offline.'));
    document.head.appendChild(s);
  });
  return window.XLSX;
}

function renderTabs(counts = {}) {
  const nav = $('tableTabs');
  nav.innerHTML = '';
  for (const [key, meta] of Object.entries(TABLE_META)) {
    const btn = document.createElement('button');
    btn.className = `tab-btn${key === activeTable ? ' active' : ''}`;
    const info = counts[key];
    const countText = info && info.exists ? info.count.toLocaleString('id-ID') : '—';
    btn.innerHTML = `<span>${meta.label}</span><span class="tab-count">${countText}</span>`;
    btn.onclick = () => switchTable(key);
    nav.appendChild(btn);
  }
}

async function loadStatus() {
  const banner = $('statusBanner');
  try {
    const res = await fetch('/api/cms/status');
    const data = await res.json();
    if (!data.configured) {
      banner.className = 'banner banner-warn';
      banner.textContent = 'Supabase belum terhubung: set SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di environment Vercel / lokal, lalu jalankan database/003_training_cms_tables.sql di SQL Editor.';
      renderTabs({});
      return false;
    }
    banner.className = 'banner banner-ok';
    banner.textContent = 'Terhubung ke Supabase. Pilih tabel di bawah untuk upload Excel/CSV atau edit baris.';
    renderTabs(data.tables);
    return true;
  } catch (err) {
    banner.className = 'banner banner-err';
    banner.textContent = `Gagal memeriksa status CMS: ${err.message}`;
    return false;
  }
}

async function loadMonths() {
  const bar = $('monthsBar');
  try {
    const res = await fetch(`/api/cms/months?table=${encodeURIComponent(activeTable)}`);
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.months) || !data.months.length) {
      bar.classList.add('hidden');
      return;
    }
    bar.innerHTML = '<span class="months-title">Bulan sudah ter-upload:</span>' +
      data.months.map(m => `<span class="month-pill">${escapeHtml(m.bulan)} (${Number(m.jumlah).toLocaleString('id-ID')})</span>`).join('');
    bar.classList.remove('hidden');
  } catch {
    bar.classList.add('hidden');
  }
}

function switchTable(table) {
  activeTable = table;
  currentPage = 1;
  parsedUploadRows = [];
  $('fileInput').value = '';
  $('sheetPickerWrap').classList.add('hidden');
  $('previewWrap').classList.add('hidden');
  $('uploadBtn').disabled = true;
  $('activeTableTitle').textContent = table;
  $('activeTableDesc').textContent = TABLE_META[table].desc;
  $('uploadMode').value = TABLE_META[table].defaultMode;
  loadStatus();
  loadMonths();
  loadRows();
}

async function loadRows() {
  const tableEl = $('dataTable');
  tableEl.innerHTML = '<tr><td>Memuat data...</td></tr>';
  try {
    const qs = new URLSearchParams({ table: activeTable, page: currentPage, limit: 25, q: currentSearch });
    const res = await fetch(`/api/cms/rows?${qs.toString()}`);
    const data = await res.json();
    if (!res.ok) {
      tableEl.innerHTML = `<tr><td>Error: ${escapeHtml(data.error || res.status)}</td></tr>`;
      return;
    }
    currentRows = data.rows || [];
    renderDataTable(currentRows, data.pk);
    const totalPages = Math.max(1, Math.ceil((data.total || 0) / data.limit));
    $('pageInfo').textContent = `Halaman ${data.page} dari ${totalPages} (Total ${(data.total || 0).toLocaleString('id-ID')} baris)`;
    $('prevPage').disabled = data.page <= 1;
    $('nextPage').disabled = data.page >= totalPages;
  } catch (err) {
    tableEl.innerHTML = `<tr><td>Gagal memuat data: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderDataTable(rows, pk) {
  const tableEl = $('dataTable');
  if (!rows.length) {
    tableEl.innerHTML = '<tr><td class="muted">Belum ada data di tabel ini.</td></tr>';
    return;
  }
  const cols = Object.keys(rows[0]).slice(0, 10);
  const thead = `<thead><tr><th>Aksi</th>${cols.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>`;
  const tbody = rows.map((row, idx) => {
    const cells = cols.map(c => `<td title="${escapeHtml(row[c])}">${escapeHtml(row[c])}</td>`).join('');
    return `<tr><td><button class="btn btn-ghost btn-sm" data-edit="${idx}">Edit</button> <button class="btn btn-danger btn-sm" data-del="${idx}">Hapus</button></td>${cells}</tr>`;
  }).join('');
  tableEl.innerHTML = thead + `<tbody>${tbody}</tbody>`;
  tableEl.querySelectorAll('[data-edit]').forEach(btn => btn.onclick = () => openEditModal(rows[Number(btn.dataset.edit)], pk));
  tableEl.querySelectorAll('[data-del]').forEach(btn => btn.onclick = () => deleteRow(rows[Number(btn.dataset.del)][pk]));
}

function renderPreview(rows) {
  $('previewMeta').textContent = `Siap upload: ${rows.length.toLocaleString('id-ID')} baris (menampilkan 5 baris pertama)`;
  const cols = rows.length ? Object.keys(rows[0]).slice(0, 10) : [];
  const head = `<thead><tr>${cols.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>`;
  const body = rows.slice(0, 5).map(r => `<tr>${cols.map(c => `<td>${escapeHtml(r[c])}</td>`).join('')}</tr>`).join('');
  $('previewTable').innerHTML = head + `<tbody>${body}</tbody>`;
  $('previewWrap').classList.remove('hidden');
  $('uploadBtn').disabled = rows.length === 0;
}

function loadSheetFromWorkbook(sheetName) {
  const sheet = currentWorkbook.Sheets[sheetName];
  const matrix = window.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
  parsedUploadRows = matrixToObjects(matrix);
  renderPreview(parsedUploadRows);
}

$('fileInput').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  $('sheetPickerWrap').classList.add('hidden');
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    parsedUploadRows = matrixToObjects(parseCsvText(text));
    renderPreview(parsedUploadRows);
  } else {
    try {
      const XLSX = await ensureXlsxLib();
      const buf = await file.arrayBuffer();
      currentWorkbook = XLSX.read(buf, { type: 'array' });
      const sel = $('sheetSelect');
      sel.innerHTML = currentWorkbook.SheetNames.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
      if (currentWorkbook.SheetNames.length > 1) $('sheetPickerWrap').classList.remove('hidden');
      loadSheetFromWorkbook(currentWorkbook.SheetNames[0]);
    } catch (err) {
      alert(err.message);
    }
  }
});

$('sheetSelect').addEventListener('change', e => loadSheetFromWorkbook(e.target.value));

$('uploadBtn').addEventListener('click', async () => {
  if (!parsedUploadRows.length) return;
  const mode = $('uploadMode').value;
  if (mode === 'replace' && !confirm(`Timpa seluruh isi tabel ${activeTable} dengan ${parsedUploadRows.length.toLocaleString('id-ID')} baris baru?`)) return;

  $('uploadBtn').disabled = true;
  $('progressWrap').classList.remove('hidden');
  const MAX_ROWS = 250;
  const MAX_BYTES = 2 * 1024 * 1024;
  const basePeriods = mode === 'replace_period' ? [...new Set(parsedUploadRows.map(r => r.periode_date).filter(Boolean))] : [];
  const batches = [];
  let cur = [];
  let curBytes = 0;
  for (const row of parsedUploadRows) {
    const rowBytes = JSON.stringify(row).length + 2;
    if (cur.length >= MAX_ROWS || (cur.length > 0 && curBytes + rowBytes > MAX_BYTES)) {
      batches.push(cur);
      cur = [];
      curBytes = 0;
    }
    cur.push(row);
    curBytes += rowBytes;
  }
  if (cur.length) batches.push(cur);

  let sent = 0;
  try {
    for (let i = 0; i < batches.length; i++) {
      const chunk = batches[i];
      const res = await fetch('/api/cms/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-OmniKnow-CMS': '1' },
        body: JSON.stringify({ table: activeTable, mode, batchIndex: i, rows: chunk, periods: i === 0 ? basePeriods : [] })
      });
      const rawText = await res.text();
      let data = {};
      try { data = JSON.parse(rawText); } catch { data = { error: rawText || `HTTP ${res.status}` }; }
      if (!res.ok) throw new Error(data.error || `Batch ${i + 1} gagal (HTTP ${res.status})`);
      sent += chunk.length;
      const pct = Math.round((sent / parsedUploadRows.length) * 100);
      $('progressFill').style.width = `${pct}%`;
      $('progressText').textContent = `${pct}% (${sent.toLocaleString('id-ID')} / ${parsedUploadRows.length.toLocaleString('id-ID')})`;
    }
    alert(`Berhasil mengunggah ${parsedUploadRows.length.toLocaleString('id-ID')} baris ke ${activeTable}.`);
    await loadStatus();
    await loadMonths();
    await loadRows();
  } catch (err) {
    alert(`Upload gagal: ${err.message}`);
  } finally {
    $('uploadBtn').disabled = false;
  }
});

function openEditModal(row, pk) {
  editingPkVal = row[pk];
  const wrap = $('editFields');
  wrap.innerHTML = '';
  for (const [k, v] of Object.entries(row)) {
    if (k === pk) continue;
    const div = document.createElement('div');
    div.className = 'field-row';
    div.innerHTML = `<label>${escapeHtml(k)}</label><input type="text" name="${escapeHtml(k)}" value="${escapeHtml(v)}">`;
    wrap.appendChild(div);
  }
  $('editModal').showModal();
}

$('closeModal').onclick = () => $('editModal').close();
$('saveEditBtn').onclick = async () => {
  const patch = {};
  $('editFields').querySelectorAll('input').forEach(inp => {
    patch[inp.name] = inp.value === '' ? null : inp.value;
  });
  const res = await fetch('/api/cms/row', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'X-OmniKnow-CMS': '1' },
    body: JSON.stringify({ table: activeTable, pkVal: editingPkVal, patch })
  });
  const data = await res.json();
  if (!res.ok) return alert(`Gagal menyimpan: ${data.error}`);
  $('editModal').close();
  loadRows();
};

async function deleteRow(pkVal) {
  if (!confirm(`Hapus baris dengan PK=${pkVal}?`)) return;
  const res = await fetch('/api/cms/row', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', 'X-OmniKnow-CMS': '1' },
    body: JSON.stringify({ table: activeTable, pkVal })
  });
  const data = await res.json();
  if (!res.ok) return alert(`Gagal menghapus: ${data.error}`);
  await loadStatus();
  await loadRows();
}

$('searchInput').addEventListener('input', e => {
  currentSearch = e.target.value;
  currentPage = 1;
  loadRows();
});
$('refreshBtn').onclick = () => { loadStatus(); loadRows(); };
$('prevPage').onclick = () => { if (currentPage > 1) { currentPage--; loadRows(); } };
$('nextPage').onclick = () => { currentPage++; loadRows(); };

switchTable('ask_employees');
