const TABLE_META = {
  ask_employees: { label: 'ASK Employees', pk: 'id', defaultMode: 'replace_period', desc: 'Master karyawan & skor ASK (PK: generated string UUID). Mode Replace per Bulan otomatis mencegah data ganda di bulan yang sama.' },
  training_online: { label: 'Training Online', pk: 'id', defaultMode: 'replace', desc: 'Gunakan file lengkap yang memuat semua baris yang ingin tetap disimpan.' },
  training_offline: { label: 'Training Offline', pk: 'id', defaultMode: 'replace', desc: 'Gunakan file lengkap yang memuat semua baris yang ingin tetap disimpan.' },
  bad_tickets_grapari: { label: 'Bad Ticket GraPARI', pk: 'id', defaultMode: 'replace', desc: 'Gunakan file lengkap yang memuat semua baris yang ingin tetap disimpan.' },
  bad_tickets_non_grapari: { label: 'Bad Ticket Non-GraPARI', pk: 'id', defaultMode: 'replace', desc: 'Gunakan file lengkap yang memuat semua baris yang ingin tetap disimpan.' },
  bad_tickets_mobile: { label: 'Bad Ticket Mobile', pk: 'id', defaultMode: 'replace', desc: 'Gunakan file lengkap yang memuat semua baris yang ingin tetap disimpan.' },
  unit_mapping_snapshots: { label: 'Mapping GraPARI', pk: null, defaultMode: 'replace_snapshot', desc: 'Pilih sheet List GraPARI Update dari workbook final atau CSV dengan header tabel. Satu upload mengganti seluruh snapshot pada tanggal yang dipilih.' }
};

const REQUIRED_UPLOAD_COLUMNS = {
  ask_employees: ['periode_date', 'nik_siad', 'notes_qa', 'kpi_included'],
  training_online: ['tanggal', 'nik_siad'],
  training_offline: ['tanggal', 'nik_siad'],
  bad_tickets_grapari: ['periode_input', 'kategori_bad_tiket'],
  bad_tickets_non_grapari: ['periode_input', 'kategori_bad_tiket'],
  bad_tickets_mobile: ['bulan', 'bad_ticket'],
  unit_mapping_snapshots: ['unit_id_siad', 'unit_name', 'ctp', 'area', 'regional', 'snapshot_date', 'source_date', 'source_file']
};

const MAPPING_EXCEL_HEADERS = ['grapari', 'nama_lama', 'new_name_grapari_2026', 'branch', 'area', 'region', 'bisnis_model', 'mitra_pengelola', 'unit_id_siad'];
const MAPPING_COLUMNS = ['snapshot_date', 'unit_id_siad', 'unit_name', 'ctp', 'area', 'regional', 'business_model', 'mitra_pengelola', 'branch', 'bu_code', 'grapari_source_name', 'previous_name', 'source_date', 'source_file'];

const NUMERIC_COLS = new Set(['to_1', 'to_2', 'to_3', 'ifest', 'to_ifest', 'tapping_attitude', 'tapping_skill', 'tapping_knowledge', 'tnps_people', 'attitude', 'skill', 'knowledge', 'skor_akhir']);
const INT_COLS = new Set(['unit_id', 'no', 'batch', 'nilai_pre_test', 'nilai_post_test']);
const DATE_COLS = new Set(['periode_date', 'tanggal', 'create_date']);
const BOOLEAN_COLS = new Set(['kpi_included']);
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

let activeTable = 'ask_employees';
let currentPage = 1;
let currentSearch = '';
let currentRows = [];
let parsedUploadRows = [];
let currentWorkbook = null;
let editingPkVal = null;
let uploadInProgress = false;
let mappingRawRows = [];
let mappingSourceFile = '';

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
  if (BOOLEAN_COLS.has(col)) {
    if (['1', 'true'].includes(s.toLowerCase())) return true;
    if (['0', 'false'].includes(s.toLowerCase())) return false;
    return null;
  }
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

function mappingRows(rows, sourceFile) {
  if (!rows.length) return [];
  const columns = new Set(Object.keys(rows[0]));
  if (MAPPING_EXCEL_HEADERS.every(column => columns.has(column))) {
    const date = $('mappingDate').value;
    return rows.map(row => ({
      snapshot_date: date, unit_id_siad: row.unit_id_siad, unit_name: row.new_name_grapari_2026,
      ctp: 'GraPARI', area: row.area, regional: row.region, business_model: row.bisnis_model,
      mitra_pengelola: row.mitra_pengelola, branch: row.branch, bu_code: row.bu_code ?? null,
      grapari_source_name: row.grapari, previous_name: row.nama_lama,
      source_date: date, source_file: sourceFile
    }));
  }
  return rows;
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
    btn.disabled = uploadInProgress;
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
  if (uploadInProgress) return;
  activeTable = table;
  currentPage = 1;
  parsedUploadRows = [];
  mappingRawRows = [];
  $('fileInput').value = '';
  $('sheetPickerWrap').classList.add('hidden');
  $('reviewWrap').classList.add('hidden');
  $('impactWrap').classList.add('hidden');
  $('uploadResult').classList.add('hidden');
  $('selectedFileName').textContent = 'Belum ada file dipilih';
  $('confirmUpload').checked = false;
  $('uploadBtn').disabled = true;
  $('activeTableTitle').textContent = TABLE_META[table].label;
  $('activeTableDesc').textContent = TABLE_META[table].desc;
  $('uploadMode').querySelector('[value="replace_period"]').disabled = table !== 'ask_employees';
  for (const option of $('uploadMode').options) option.disabled = table === 'unit_mapping_snapshots' ? option.value !== 'replace_snapshot' : option.value === 'replace_snapshot' || (option.value === 'replace_period' && table !== 'ask_employees');
  $('uploadMode').value = TABLE_META[table].defaultMode;
  $('mappingDateWrap').classList.toggle('hidden', table !== 'unit_mapping_snapshots');
  renderUploadSteps(1);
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
  const thead = `<thead><tr>${pk ? '<th>Aksi</th>' : ''}${cols.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>`;
  const tbody = rows.map((row, idx) => {
    const cells = cols.map(c => `<td title="${escapeHtml(row[c])}">${escapeHtml(row[c])}</td>`).join('');
    return `<tr>${pk ? `<td><button class="btn btn-ghost btn-sm" data-edit="${idx}">Edit</button> <button class="btn btn-danger btn-sm" data-del="${idx}">Hapus</button></td>` : ''}${cells}</tr>`;
  }).join('');
  tableEl.innerHTML = thead + `<tbody>${tbody}</tbody>`;
  tableEl.querySelectorAll('[data-edit]').forEach(btn => btn.onclick = () => openEditModal(rows[Number(btn.dataset.edit)], pk));
  tableEl.querySelectorAll('[data-del]').forEach(btn => btn.onclick = () => deleteRow(rows[Number(btn.dataset.del)][pk]));
}

function validMonth(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

function validateUpload(rows, table, mode) {
  const errors = [];
  if (!rows.length) errors.push('File tidak memiliki baris data.');
  const columns = new Set(Object.keys(rows[0] || {}));
  const missing = REQUIRED_UPLOAD_COLUMNS[table].filter(column => !columns.has(column));
  if (missing.length) errors.push(`Kolom wajib tidak ada: ${missing.join(', ')}.`);
  const periods = [...new Set(rows.map(row => String(row.periode_date || '').slice(0, 7)))];
  if (table === 'unit_mapping_snapshots') {
    if (mode !== 'replace_snapshot') errors.push('Mapping GraPARI harus memakai mode ganti snapshot.');
    if (rows.some(row => MAPPING_COLUMNS.some(column => !Object.hasOwn(row, column)))) errors.push('Header mapping tidak lengkap. Pilih sheet List GraPARI Update atau CSV dengan header tabel.');
    if (rows.some(row => !row.unit_id_siad || !row.unit_name || !row.area || !row.regional || row.ctp !== 'GraPARI' || !row.source_file || !validMonth(row.snapshot_date) || !validMonth(row.source_date))) errors.push('Unit ID, nama, Area, Regional, CTP, dan tanggal wajib valid pada semua baris.');
    if (new Set(rows.map(row => String(row.unit_id_siad))).size !== rows.length) errors.push('Ada Unit ID SIAD duplikat.');
    if (new Set(rows.map(row => row.snapshot_date)).size !== 1) errors.push('Semua baris harus memakai satu tanggal snapshot.');
    if (rows.length >= 1000) errors.push('Maksimum 999 unit per snapshot.');
  }
  if (table === 'ask_employees' && rows.some(row => row.kpi_included !== true && row.kpi_included !== false)) {
    errors.push('Semua baris ASK harus memiliki kpi_included bernilai 1 atau 0.');
  }
  if (mode === 'replace_period') {
    if (table !== 'ask_employees') errors.push('Ganti per bulan hanya tersedia untuk ASK.');
    if (rows.some(row => !validMonth(row.periode_date))) errors.push('Semua baris ASK harus memiliki periode_date yang valid (YYYY-MM-DD).');
    if (periods.length !== 1) errors.push('Satu file ASK harus berisi tepat satu bulan.');
  }
  return { errors, periods };
}

function renderUploadSteps(active) {
  document.querySelectorAll('.upload-steps li').forEach((step, index) => {
    step.classList.toggle('is-active', index + 1 === active);
    step.classList.toggle('is-done', index + 1 < active);
  });
}

function renderUploadReview() {
  if (!parsedUploadRows.length) {
    $('reviewWrap').classList.add('hidden');
    $('impactWrap').classList.add('hidden');
    $('uploadBtn').disabled = true;
    renderUploadSteps(1);
    return;
  }
  const mode = $('uploadMode').value;
  const { errors, periods } = validateUpload(parsedUploadRows, activeTable, mode);
  const count = parsedUploadRows.length.toLocaleString('id-ID');
  $('reviewWrap').classList.remove('hidden');
  $('impactWrap').classList.remove('hidden');
  $('validationCard').classList.toggle('has-errors', errors.length > 0);
  $('validationSummary').textContent = errors.length ? `${errors.length} masalah perlu diperbaiki` : `${count} baris siap diunggah`;
  $('validationList').innerHTML = errors.length
    ? errors.map(error => `<li>${escapeHtml(error)}</li>`).join('')
    : `<li>Kolom wajib ditemukan</li><li>${mode === 'replace_period' ? `Periode ${escapeHtml(periods[0])} pada semua baris` : 'File sudah dipratinjau; periksa apakah seluruh data yang diperlukan sudah tercakup'}</li>`;
  if (mode === 'replace_snapshot') {
    $('impactTitle').textContent = `Mengganti snapshot GraPARI ${parsedUploadRows[0]?.snapshot_date || ''}`;
    $('impactDetail').textContent = 'Snapshot tanggal lain tetap tersimpan. Upload dilakukan dalam satu transaksi.';
  } else if (mode === 'replace_period') {
    $('impactTitle').textContent = periods.length === 1 ? `Mengganti ASK bulan ${periods[0]} saja` : 'Periksa periode ASK';
    $('impactDetail').textContent = 'Bulan ASK lain tidak dipilih untuk diganti.';
  } else if (mode === 'replace') {
    $('impactTitle').textContent = `Mengganti seluruh tabel ${TABLE_META[activeTable].label}`;
    $('impactDetail').textContent = 'Semua baris lama akan dihapus sebelum file lengkap ini diunggah.';
  } else {
    $('impactTitle').textContent = `Menambahkan ${count} baris ke ${TABLE_META[activeTable].label}`;
    $('impactDetail').textContent = 'Baris lama tetap ada; data yang sama dapat menjadi duplikat.';
  }
  $('confirmLabel').textContent = mode === 'replace_snapshot'
    ? 'Saya memastikan ini daftar lengkap GraPARI aktif untuk tanggal snapshot ini.'
    : mode === 'replace'
    ? 'Saya memastikan file ini berisi seluruh data yang ingin disimpan.'
    : 'Saya sudah memeriksa file, periode, dan dampak upload.';
  $('uploadBtn').disabled = uploadInProgress || errors.length > 0 || !$('confirmUpload').checked;
  renderUploadSteps(errors.length ? 2 : $('confirmUpload').checked ? 3 : 2);
}

function renderPreview(rows) {
  $('previewMeta').textContent = `${rows.length.toLocaleString('id-ID')} baris · menampilkan 5 baris pertama`;
  const cols = rows.length ? Object.keys(rows[0]).slice(0, 10) : [];
  const head = `<thead><tr>${cols.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>`;
  const body = rows.slice(0, 5).map(r => `<tr>${cols.map(c => `<td>${escapeHtml(r[c])}</td>`).join('')}</tr>`).join('');
  $('previewTable').innerHTML = head + `<tbody>${body}</tbody>`;
  $('confirmUpload').checked = false;
  $('uploadResult').classList.add('hidden');
  renderUploadReview();
}

function loadSheetFromWorkbook(sheetName) {
  const sheet = currentWorkbook.Sheets[sheetName];
  const matrix = window.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
  mappingRawRows = matrixToObjects(matrix);
  parsedUploadRows = activeTable === 'unit_mapping_snapshots' ? mappingRows(mappingRawRows, mappingSourceFile) : mappingRawRows;
  renderPreview(parsedUploadRows);
}

$('fileInput').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) {
    parsedUploadRows = [];
    $('selectedFileName').textContent = 'Belum ada file dipilih';
    renderUploadReview();
    return;
  }
  $('selectedFileName').textContent = file.name;
  mappingSourceFile = file.name;
  $('sheetPickerWrap').classList.add('hidden');
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    mappingRawRows = matrixToObjects(parseCsvText(text));
    parsedUploadRows = activeTable === 'unit_mapping_snapshots' ? mappingRows(mappingRawRows, mappingSourceFile) : mappingRawRows;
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
      parsedUploadRows = [];
      $('uploadResult').textContent = err.message;
      $('uploadResult').className = 'upload-result is-error';
      renderUploadReview();
    }
  }
});

$('sheetSelect').addEventListener('change', e => loadSheetFromWorkbook(e.target.value));
$('uploadMode').addEventListener('change', () => {
  $('confirmUpload').checked = false;
  renderUploadReview();
});
$('mappingDate').addEventListener('change', () => {
  if (activeTable === 'unit_mapping_snapshots' && mappingRawRows.length) {
    parsedUploadRows = mappingRows(mappingRawRows, mappingSourceFile);
    renderPreview(parsedUploadRows);
  }
});
$('confirmUpload').addEventListener('change', renderUploadReview);

$('uploadBtn').addEventListener('click', async () => {
  if (!parsedUploadRows.length || !$('confirmUpload').checked || uploadInProgress) return;
  const mode = $('uploadMode').value;
  const table = activeTable;
  if (validateUpload(parsedUploadRows, table, mode).errors.length) return;

  uploadInProgress = true;
  $('uploadBtn').disabled = true;
  $('fileInput').disabled = true;
  $('uploadMode').disabled = true;
  $('sheetSelect').disabled = true;
  $('confirmUpload').disabled = true;
  document.querySelectorAll('.tab-btn').forEach(button => { button.disabled = true; });
  $('uploadResult').classList.add('hidden');
  $('progressWrap').classList.remove('hidden');
  $('progressFill').style.width = '0%';
  $('progressText').textContent = 'Mengunggah 0%';
  const MAX_ROWS = table === 'unit_mapping_snapshots' ? 999 : 250;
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
        body: JSON.stringify({ table, mode, batchIndex: i, rows: chunk, periods: i === 0 ? basePeriods : [] })
      });
      const rawText = await res.text();
      let data = {};
      try { data = JSON.parse(rawText); } catch { data = { error: rawText || `HTTP ${res.status}` }; }
      if (!res.ok) throw new Error(data.error || `Batch ${i + 1} gagal (HTTP ${res.status})`);
      sent += chunk.length;
      const pct = Math.round((sent / parsedUploadRows.length) * 100);
      $('progressFill').style.width = `${pct}%`;
      $('progressText').textContent = `Mengunggah ${pct}% (${sent.toLocaleString('id-ID')} / ${parsedUploadRows.length.toLocaleString('id-ID')})`;
    }
    $('uploadResult').textContent = `Selesai: ${sent.toLocaleString('id-ID')} baris berhasil dikirim ke ${TABLE_META[table].label}. Periksa jumlah baris pada tabel di bawah.`;
    $('uploadResult').className = 'upload-result is-success';
    renderUploadSteps(4);
    await loadStatus();
    await loadMonths();
    await loadRows();
  } catch (err) {
    $('uploadResult').textContent = `Upload gagal: ${err.message}. Data lama atau baru mungkin sudah berubah sebagian. Periksa isi tabel sebelum mencoba lagi.`;
    $('uploadResult').className = 'upload-result is-error';
    await loadStatus();
    await loadRows();
  } finally {
    uploadInProgress = false;
    $('fileInput').disabled = false;
    $('uploadMode').disabled = false;
    $('sheetSelect').disabled = false;
    $('confirmUpload').disabled = false;
    document.querySelectorAll('.tab-btn').forEach(button => { button.disabled = false; });
    $('confirmUpload').checked = false;
    $('uploadBtn').disabled = true;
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
