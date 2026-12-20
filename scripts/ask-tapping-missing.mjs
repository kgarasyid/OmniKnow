const collator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
const norm = value => String(value ?? '').trim().toLocaleLowerCase('id');
const site = (channel, area, region, unit) => {
  if (channel === 'GraPARI') return area || 'Area belum tercatat';
  const location = norm(`${region} ${unit}`);
  if (/bandung|jabar/.test(location)) return 'Site 1 · Bandung';
  if (/semarang|jateng/.test(location)) return 'Site 2 · Semarang';
  return 'Site belum tercatat';
};

function formatMissingStatus(tapping) {
  const [a, s, k] = tapping;
  const miss = [
    a == null || !Number.isFinite(a) ? 'A' : '',
    s == null || !Number.isFinite(s) ? 'S' : '',
    k == null || !Number.isFinite(k) ? 'K' : '',
  ].filter(Boolean);
  if (!miss.length) return { status: 'Lengkap', missing: false };
  if (miss.length === 3) return { status: 'Kosong', missing: true };
  return { status: `${miss.join(', ')} kosong`, missing: true };
}

export function askTappingMissing(data, query) {
  const availableMonths = Object.keys(data?.placements || {}).sort();
  if (!availableMonths.length) {
    return { available: false, availableMonths: [], months: [], hasTappingData: false, total: 0, consecutiveCount: 0, anyCount: 0, page: 1, pages: 1, rows: [], options: { areas: [], units: [], jobs: [] } };
  }

  let from = query.get('from') || '';
  let to = query.get('to') || '';
  let months;
  if (from || to) {
    if (!from) from = to;
    if (!to) to = from;
    if (from > to) [from, to] = [to, from];
    months = availableMonths.filter(m => m >= from && m <= to);
    if (!months.length) {
      return { available: false, availableMonths, months: [], hasTappingData: false, total: 0, consecutiveCount: 0, anyCount: 0, page: 1, pages: 1, rows: [], options: { areas: [], units: [], jobs: [] } };
    }
  } else {
    months = availableMonths.slice(-4);
  }

  const search = norm(query.get('q'));
  const channel = query.get('channel') || '';
  const job = query.get('job') || '';
  const areaSite = query.get('areaSite') || '';
  const unit = query.get('unit') || '';
  const mode = query.get('mode') || 'consecutive';
  const exportAll = query.get('export') === 'all';
  const page = Number(query.get('page') || '1');
  const limit = Number(query.get('limit') || '100');
  if (
    !['', 'GraPARI', 'Call Center', 'E-Care'].includes(channel) ||
    !['consecutive', 'any'].includes(mode) ||
    !Number.isSafeInteger(page) || page < 1 ||
    !Number.isSafeInteger(limit) || limit < 1
  ) return null;

  let hasTappingData = false;
  const agents = new Map();

  for (const month of months) {
    for (const [id, placement] of [
      ...Object.entries(data.placements[month] || {}),
      ...Object.entries(data.summary?.[month]?.rankingExtras || {}),
    ]) {
      const tapping = placement[9];
      if (!Array.isArray(tapping)) continue;
      hasTappingData = true;
      const [, , [ctp, area, region, unitId, unitName], name, , , , jobTitle] = placement;
      const row = agents.get(id) || {
        id,
        name: String(name ?? '').trim() || '—',
        job: String(jobTitle ?? '').trim() || '—',
        channel: ctp || '—',
        areaSite: site(ctp, area, region, unitName),
        unit: unitName || '—',
        unitId: unitId || '',
        statuses: {},
        missingCount: 0,
        presentCount: 0,
      };
      Object.assign(row, {
        name: String(name ?? '').trim() || row.name,
        mitraPengelola: String(placement[11] ?? '').trim(),
        job: String(jobTitle ?? '').trim() || row.job,
        channel: ctp || row.channel,
        areaSite: site(ctp, area, region, unitName),
        unit: unitName || row.unit,
        unitId: unitId || row.unitId,
      });
      const { status, missing } = formatMissingStatus(tapping);
      row.statuses[month] = status;
      row.presentCount += 1;
      if (missing) row.missingCount += 1;
      agents.set(id, row);
    }
  }

  const allWithAnyMissing = [...agents.values()].filter(r => r.missingCount > 0);
  const inChannel = row => !channel || row.channel === channel;
  const inArea = row => !areaSite || row.areaSite === areaSite;
  const inJob = row => !job || row.job === job;
  const inUnit = row => !unit || row.unit === unit;
  const inSearch = row => !search || norm(`${row.name} ${row.id}`).includes(search);

  const areas = [...new Set(allWithAnyMissing.filter(inChannel).map(r => r.areaSite))].sort(collator.compare);
  const units = [...new Set(allWithAnyMissing.filter(r => inChannel(r) && inArea(r)).map(r => r.unit))].sort(collator.compare);
  const jobs = [...new Set(allWithAnyMissing.filter(inChannel).map(r => r.job).filter(v => v && v !== '—'))].sort(collator.compare);

  const scoped = allWithAnyMissing.filter(r => inChannel(r) && inArea(r) && inUnit(r) && inJob(r) && inSearch(r));
  const isConsecutive = r => r.presentCount === months.length && r.missingCount === months.length;
  const consecutiveCount = scoped.filter(isConsecutive).length;
  const anyCount = scoped.length;

  const filtered = scoped
    .filter(r => mode === 'consecutive' ? isConsecutive(r) : r.missingCount > 0)
    .sort((a, b) =>
      b.missingCount - a.missingCount ||
      collator.compare(a.channel, b.channel) ||
      collator.compare(a.areaSite, b.areaSite) ||
      collator.compare(a.unit, b.unit) ||
      collator.compare(a.name, b.name) ||
      collator.compare(a.id, b.id)
    )
    .map((row, index) => ({ no: index + 1, ...row }));

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  const rows = exportAll ? filtered : filtered.slice((safePage - 1) * limit, safePage * limit);

  return {
    available: true,
    hasTappingData,
    availableMonths,
    months,
    total,
    consecutiveCount,
    anyCount,
    page: exportAll ? 1 : safePage,
    pages: exportAll ? 1 : pages,
    rows,
    options: { areas, units, jobs },
  };
}
