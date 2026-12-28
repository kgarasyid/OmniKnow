import { reportAreaFilter } from './report-area.mjs';

const channels = new Set(['GraPARI', 'Call Center', 'E-Care']);
const dimensions = ['attitude', 'skill', 'knowledge'];
const segments = new Set(['Walk In Mitra','Walk In TOMO','Call In','E-Care','GraPARI model belum tercatat']);
const nameOrders = new Set(['name-asc','name-desc','score-asc','score-desc']);
const pageSize = 20;
const collator = new Intl.Collator('id', {numeric:true, sensitivity:'base'});
const isMonth = value => /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value ?? '');
const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const isQuadrant = value => /^(?:(?:HAHAKO|HALOKO|LOHAKO|LOLOKO) \((?:HA|LA)\)|BELUM TERSEDIA)$/.test(value ?? '');
const QUADRANT_BY_KEY = { HHH:'HAHAKO (HA)', HHL:'HALOKO (HA)', HLL:'LOLOKO (HA)', LHH:'HAHAKO (LA)', LLL:'LOLOKO (LA)', LHL:'HALOKO (LA)', HLH:'LOHAKO (HA)', LLH:'LOHAKO (LA)' };
const avgQuadrantLabel = (att, ski, kno) => QUADRANT_BY_KEY[(att >= 80 ? 'H' : 'L') + (ski >= 80 ? 'H' : 'L') + (kno >= 80 ? 'H' : 'L')];
const normalize = value => String(value ?? '').trim().toLowerCase();
const rosterAreaSite = row => {
  if (row.channel==='GraPARI') return row.area || 'Area belum tercatat';
  const key = value=>normalize(value).replace(/[^a-z0-9]/g,'');
  const unit = key(row.unit), region = key(row.region);
  const sites = [
    {label:'Site 1 · Bandung',city:'bandung',aliases:['site1','bandung','jabar','jawabarat','contactcenter1']},
    {label:'Site 2 · Semarang',city:'semarang',aliases:['site2','semarang','jateng','jawatengah','jatengdiy','contactcenter2']},
  ];
  return sites.find(site=>unit.endsWith(site.city) || site.aliases.includes(region))?.label || 'Site belum tercatat';
};


function monthsInScope(placements, from, to) {
  return Object.keys(placements).filter(month => month >= from && month <= to).sort();
}

function latestPlacements(placements, months) {
  const latest = new Map();
  for (const month of months) {
    for (const [id, placement] of Object.entries(placements[month])) latest.set(id, {id, placement, month});
  }
  return Array.from(latest.values());
}

export function askUnitDetails(data, query) {
  const from = query.get('from');
  const to = query.get('to');
  const quadrant = query.get('quadrant');
  const segment = query.get('segment');
  let location;
  try { location = JSON.parse(query.get('unit')); } catch { return null; }
  if (!Array.isArray(location) || location.length !== 5 || !location.every(field => typeof field === 'string') ||
      !isMonth(from) || !isMonth(to) || from > to || !isQuadrant(quadrant)) return null;
  const key = JSON.stringify(location);
  const months = monthsInScope(data.placements, from, to);
  if (!months.some(month => Object.hasOwn(data.summary[month].locations, key))) return null;
  return latestPlacements(data.placements, months).filter(({placement:[group, label, assigned]}) =>
    label === quadrant && JSON.stringify(assigned) === key && (!segment || segment === group))
    .map(({placement, month}) => ({name:placement[3], scores:placement[4], segment:placement[0], month, mitraPengelola:String(placement[11] ?? '').trim()}))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export function localAskDrilldown(data, query) {
  const from = query.get('from');
  const to = query.get('to');
  const view = query.get('view');
  const channel = query.get('channel');
  const quadrant = query.get('quadrant');
  const dimension = dimensions.indexOf(query.get('dimension'));
  const level = query.get('level');
  const band = query.get('band');
  const segment = query.get('segment');
  const sort = query.get('sort') ?? 'name-asc';
  const offsetValue = query.get('offset') ?? '0';
  const offset = Number(offsetValue);
  const exportAll = view === 'roster' && query.get('export') === 'all';
  if (!isDay(from) || !isDay(to) || from > to || (channel && !channels.has(channel)) ||
      !['ranking', 'quadrant', 'quadrant-summary', 'dimension', 'roster', 'tryout', 'talent'].includes(view) ||
      (!['ranking', 'quadrant-summary'].includes(view) && (!/^\d+$/.test(offsetValue) || !Number.isSafeInteger(offset) || !nameOrders.has(sort))) ||
      (view === 'quadrant' && !isQuadrant(quadrant)) ||
      (view === 'dimension' && (dimension<0 || !['high','low'].includes(level) || (segment && !segments.has(segment)))) ||
      (view === 'talent' && !['excellent','good','core','growth','unclassified'].includes(band))) return null;
  let locationRegions = [];
  if (view==='dimension' && query.has('locationRegions')) {
    try { locationRegions = JSON.parse(query.get('locationRegions')); } catch { return null; }
    if (!Array.isArray(locationRegions) || !locationRegions.every(item=>typeof item==='string')) return null;
  }
  const locationRegionSet = new Set(locationRegions.map(normalize));
  const locationArea = view==='dimension' ? normalize(query.get('locationArea')) : '';
  const startMonth = from.slice(0, 7);
  const endMonth = to.slice(0, 7);
  const monthNumber = value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
  if (monthNumber(endMonth) - monthNumber(startMonth) >= 12) return null;

  const area = normalize(query.get('area'));
  const reportArea = reportAreaFilter(query);
  const region = normalize(query.get('region'));
  const unit = normalize(query.get('unit'));
  const unitId = query.get('unitId')?.trim();
  const geoRegions = new Set(query.getAll('geoRegion').map(normalize).filter(Boolean));
  const nameQuery = view !== 'ranking' ? normalize(query.get('q')) : '';
  const months = monthsInScope(data.placements, startMonth, endMonth);
  const byName = (a, b) => collator.compare(a.name, b.name) || collator.compare(a.channel, b.channel) ||
    collator.compare(a.area, b.area) || collator.compare(a.region, b.region) || collator.compare(a.unit, b.unit);
  if (view === 'quadrant-summary' || (view === 'quadrant' && query.get('mode') === 'avg' && months.length > 1)) {
    const lastMonth = months[months.length - 1];
    const activeEntries = lastMonth ? Object.entries(data.placements[lastMonth] || {}) : [];
    const activeIds = new Set();
    const latestMeta = new Map();
    for (const [id, placement] of activeEntries) {
      const [rowSegment, , [rowChannel, rowArea, rowRegion, rowUnitId, rowUnit], name] = placement;
      if ((channel && channel !== rowChannel) || !reportArea.matches({channel:rowChannel,area:rowArea}) ||
          (area && area !== normalize(rowArea)) ||
          (region && region !== normalize(rowRegion)) || (geoRegions.size && !geoRegions.has(normalize(rowRegion))) ||
          (unitId ? unitId !== String(rowUnitId ?? '').trim() : unit && unit !== normalize(rowUnit))) continue;
      activeIds.add(id);
      latestMeta.set(id, {
        id, segment: rowSegment, name: String(name ?? '').trim() || '—',
        channel: rowChannel, area: rowArea,
        areaSite: rosterAreaSite({channel:rowChannel,area:rowArea,region:rowRegion,unit:rowUnit}),
        region: rowRegion, unit: rowUnit, mitraPengelola:String(placement[11] ?? '').trim()
      });
    }
    const sums = new Map();
    for (const m of months) {
      for (const [id, placement] of Object.entries(data.placements[m] || {})) {
        if (!activeIds.has(id)) continue;
        const scores = placement[4];
        if (!Array.isArray(scores) || scores.length !== 3 || !scores.every(s => Number.isFinite(s) && s >= 0 && s <= 100)) continue;
        const cur = sums.get(id) || { a: 0, s: 0, k: 0, n: 0 };
        cur.a += scores[0]; cur.s += scores[1]; cur.k += scores[2]; cur.n += 1;
        sums.set(id, cur);
      }
    }
    if (view === 'quadrant-summary') {
      const quadrants = {};
      const bySegment = {};
      let total = 0;
      for (const [id, cur] of sums) {
        const meta = latestMeta.get(id);
        const label = avgQuadrantLabel(cur.a / cur.n, cur.s / cur.n, cur.k / cur.n);
        quadrants[label] = (quadrants[label] || 0) + 1;
        if (meta.segment) {
          bySegment[meta.segment] ??= {};
          bySegment[meta.segment][label] = (bySegment[meta.segment][label] || 0) + 1;
        }
        total += 1;
      }
      return { quadrants, bySegment, total, activeMonth: lastMonth || null, months };
    }
    const matching = [];
    for (const [id, cur] of sums) {
      const meta = latestMeta.get(id);
      const avgA = cur.a / cur.n, avgS = cur.s / cur.n, avgK = cur.k / cur.n;
      const label = avgQuadrantLabel(avgA, avgS, avgK);
      if (label !== quadrant) continue;
      if (nameQuery && !normalize(meta.name).includes(nameQuery) && !normalize(id).includes(nameQuery)) continue;
      const score = Number(((avgA * 4 + avgS * 3 + avgK * 3) / 10).toFixed(12));
      matching.push({
        id, name: meta.name, score, channel: meta.channel, area: meta.area,
        areaSite: meta.areaSite, region: meta.region, unit: meta.unit, mitraPengelola:meta.mitraPengelola
      });
    }
    const order = sort === 'name-desc' ? (a, b) => byName(b, a)
      : sort === 'score-desc' ? (a, b) => b.score - a.score || byName(a, b)
      : sort === 'score-asc' ? (a, b) => a.score - b.score || byName(a, b) : byName;
    const sorted = matching.toSorted(order);
    return { total: sorted.length, offset, rows: sorted.slice(offset, offset + pageSize) };
  }
  const rowsForMonths = selectedMonths => (view==='dimension'
    ? selectedMonths.flatMap(month=>Object.entries(data.placements[month]).map(([id,placement])=>({id,placement,month})))
    : ['roster','ranking'].includes(view)
    ? selectedMonths.flatMap(month=>[
        ...Object.entries(data.placements[month]||{}).map(([id,placement])=>({id,placement,month,isExcluded:false})),
        ...Object.entries(data.summary?.[month]?.rankingExtras||{}).map(([id,placement])=>({id,placement,month,isExcluded:false})),
        ...(exportAll ? Object.entries(data.summary?.[month]?.excludedPlacements||{}).map(([id,placement])=>({id,placement,month,isExcluded:true})) : []),
      ])
    : latestPlacements(data.placements, selectedMonths)).flatMap(({
    id,month,isExcluded,
    placement:[rowSegment, label, [rowChannel, rowArea, rowRegion, rowUnitId, rowUnit], name, scores, talent, tryoutMap, jobTitle, sourceFinal, , sourceNik, mitraPengelola],
  }) => {
    if ((channel && channel !== rowChannel) || !reportArea.matches({channel:rowChannel,area:rowArea}) ||
        (area && area !== normalize(rowArea)) ||
        (region && region !== normalize(rowRegion)) || (geoRegions.size && !geoRegions.has(normalize(rowRegion))) ||
        (unitId ? unitId !== String(rowUnitId ?? '').trim() : unit && unit !== normalize(rowUnit)) ||
        (view === 'quadrant' && label !== quadrant) || (view === 'talent' && talent !== band) ||
        (view!=='ranking' && nameQuery && !normalize(name).includes(nameQuery) && !normalize(id).includes(nameQuery))) return [];
    if (view === 'tryout') {
      const reqSession = query.get('session') || 'ALL';
      const reqBand = query.get('band') || '';
      const allEntries = Object.entries(tryoutMap || {}).filter(([, val]) => Number.isFinite(val) && val >= 0 && val <= 100);
      const entries = allEntries.filter(([sess]) => reqSession === 'ALL' || sess === reqSession);
      if (!entries.length) return [];
      const avgTryout = Number((entries.reduce((s, [, v]) => s + v, 0) / entries.length).toFixed(2));
      const toIfest = Number((allEntries.reduce((s, [, v]) => s + v, 0) / allEntries.length).toFixed(2));
      const band = avgTryout >= 80 ? 'high' : avgTryout >= 70 ? 'mid' : 'low';
      if (reqBand && band !== reqBand) return [];
      return [{
        id, name: String(name ?? '').trim() || '—',
        score: avgTryout, tryoutScore: avgTryout, toIfest, band, mitraPengelola:String(mitraPengelola ?? '').trim(),
        to1: tryoutMap?.['TO 1'] ?? null,
        to2: tryoutMap?.['TO 2'] ?? null,
        to3: tryoutMap?.['TO 3'] ?? null,
        ifest: tryoutMap?.['iFest'] ?? null,
        session: reqSession === 'ALL' ? entries.map(([s]) => s).join(', ') : reqSession,
        channel: rowChannel, area: rowArea, region: rowRegion, unit: rowUnit,
      }];
    }
    const hasScores = Array.isArray(scores) && scores.length === 3 && scores.every(score => Number.isFinite(score) && score >= 0 && score <= 100);
    if (!hasScores && !isExcluded) return [];
    if (view==='dimension' && ((segment && rowSegment!==segment) || (locationArea && locationArea!==normalize(rowArea)) ||
        (locationRegionSet.size && !locationRegionSet.has(normalize(rowRegion))) ||
        (scores[dimension]>=80)!==(level==='high'))) return [];
    const [attitude, skill, knowledge] = hasScores ? scores : [null, null, null];
    // Preserve tied scores despite floating-point differences in the weighted sum.
    const score = hasScores ? Number(((attitude * 4 + skill * 3 + knowledge * 3) / 10).toFixed(12)) : null;
    const finalScore = ['talent','roster','ranking'].includes(view) && typeof sourceFinal==='number' && Number.isFinite(sourceFinal) ? sourceFinal : score;
    const row = {name:String(name ?? '').trim() || '—', score:finalScore,
      ...(['roster','ranking'].includes(view)?{job:String(jobTitle ?? '').trim() || '—'}:{}),
      ...(exportAll ? {kpiStatus: isExcluded ? (String(jobTitle ?? '').trim() || 'Excluded') : 'KPI'} : {}),
      channel:rowChannel, area:rowArea, areaSite:rosterAreaSite({channel:rowChannel,area:rowArea,region:rowRegion,unit:rowUnit}), region:rowRegion, unit:rowUnit,
      mitraPengelola:String(mitraPengelola ?? '').trim()};
    const nik = sourceNik == null ? id : sourceNik;
    if (view==='dimension') return [{...row,id:nik,month,dimensionScore:scores[dimension]}];
    if (view==='talent') return [{...row,id:nik,month}];
    return [{...row,id:nik,...(['ranking','roster'].includes(view)?{attitude,skill,knowledge}:{})}];
  });
  const rankingMonths = months;
  const isMultiMonthRanking = ['ranking','roster'].includes(view) && months.length > 1 && !exportAll;
  let rows = rowsForMonths(isMultiMonthRanking ? [rankingMonths[rankingMonths.length - 1]] : months);
  if (isMultiMonthRanking) {
    const history = new Map();
    for (const m of rankingMonths) {
      for (const r of rowsForMonths(monthsInScope(data.placements, m, m))) {
        const cur = history.get(r.id) || { a: 0, s: 0, k: 0, sc: 0, n: 0, scores: {} };
        cur.a += r.attitude; cur.s += r.skill; cur.k += r.knowledge; cur.sc += r.score; cur.n += 1;
        cur.scores[m] = r.score;
        history.set(r.id, cur);
      }
    }
    rows = rows.map(row => {
      const cur = history.get(row.id);
      if (!cur || !cur.n) return { ...row, threeMonthAvg: row.score, threeMonthCount: 1, ...(view==='roster'?{scores:{[rankingMonths[rankingMonths.length-1]]:row.score}}:{}) };
      const attitude = Number((cur.a / cur.n).toFixed(12));
      const skill = Number((cur.s / cur.n).toFixed(12));
      const knowledge = Number((cur.k / cur.n).toFixed(12));
      const avgScore = Number((cur.sc / cur.n).toFixed(['roster','ranking'].includes(view)?2:12));
      return { ...row, attitude, skill, knowledge, score: avgScore, threeMonthAvg: avgScore, threeMonthCount: cur.n, ...(view==='roster'?{scores:cur.scores}:{}) };
    });
  }
  if (view === 'ranking') {
    const minimumMonths = query.get('minMonths') === '3' ? 3 : query.get('minMonths') === '2' ? 2 : 1;
    if (minimumMonths > 1 && !months.includes(endMonth)) rows = [];
    const limitedHistoryRows = minimumMonths > 1
      ? rows.filter(row => (row.threeMonthCount ?? 1) < minimumMonths)
      : [];
    if (minimumMonths > 1) rows = rows.filter(row => (row.threeMonthCount ?? 1) >= minimumMonths);
    const limitedHistory = records => ({
      total: records.length,
      rows: records.toSorted(byName).map(({id,name,channel,areaSite,unit,score,threeMonthCount}) =>
        ({id,name,channel,areaSite,unit,score,threeMonthCount})),
    });
    const requestedLimit = query.get('limit');
    const limit = requestedLimit === '5' ? 5 : requestedLimit === '10' ? 10 : !channel ? 10 : 5;
    let comparison;
    let previousRows = [];
    if (query.get('compare') === 'previous' && startMonth === endMonth) {
      const previousDate = new Date(startMonth + '-01T00:00:00Z');
      previousDate.setUTCMonth(previousDate.getUTCMonth() - 1);
      const month = previousDate.toISOString().slice(0, 7);
      previousRows = rowsForMonths(monthsInScope(data.placements, month, month));
      comparison = {month, available:previousRows.length > 0};
    }
    const rankScore = row => Number((row.score ?? 0).toFixed(2));
    const assignRanks = (sorted, direction) => {
      let priorScore = null;
      let currentRank = 0;
      return sorted.map(row => {
        const s = rankScore(row);
        if (s !== priorScore) {
          priorScore = s;
          currentRank += 1;
        }
        return { ...row, score: s, rank: currentRank };
      });
    };
    const sortByRule = (direction, current = rows, previous = previousRows) => {
      const prevSorted = previous.toSorted((a, b) => direction * (rankScore(a) - rankScore(b)) || byName(a, b) || collator.compare(a.id, b.id));
      const previousRanks = new Map(assignRanks(prevSorted, direction).map(({ id, rank }) => [id, rank]));
      const previousScores = new Map(previous.map(({ id, score }) => [id, score]));
      const enriched = current.map(row => comparison
        ? { ...row, previousRank: previousRanks.get(row.id) ?? null, previousScore: previousScores.get(row.id) ?? null } : row);
      const sorted = enriched.toSorted((a, b) =>
        direction * (rankScore(a) - rankScore(b)) ||
        ((b.threeMonthCount ?? 0) - (a.threeMonthCount ?? 0)) ||
        byName(a, b) ||
        collator.compare(a.id, b.id)
      );
      return assignRanks(sorted, direction);
    };
    const ranking = (direction, current = rows, previous = previousRows, take = limit) =>
      sortByRule(direction, current, previous).slice(0, take);
    const tieExtras = (direction, current = rows, previous = previousRows, take = limit) => {
      const sorted = sortByRule(direction, current, previous);
      if (sorted.length <= take) return [];
      const cutoffScore = rankScore(sorted[take - 1]);
      return sorted.slice(take).filter(r => rankScore(r) === cutoffScore);
    };
    const result = {
      total: rows.length,
      ...(minimumMonths > 1 ? {limitedHistory:limitedHistory(limitedHistoryRows)} : {}),
      ...(isMultiMonthRanking ? { multiMonth: true, monthCount: rankingMonths.length, periodRange: [rankingMonths[0], rankingMonths[rankingMonths.length - 1]] } : {}),
      top: ranking(-1),
      topPerfectExtras: tieExtras(-1),
      bottomTieExtras: tieExtras(1),
      ...(comparison ? {comparison} : {}),
    };
    if (query.get('bottomBy') === 'ctp') {
      const rankingsByCtp = [...channels].flatMap(channel=>{
        const current = rows.filter(row=>row.channel===channel);
        const limited = limitedHistoryRows.filter(row=>row.channel===channel);
        if (!current.length && !limited.length) return [];
        const previous = previousRows.filter(row=>row.channel===channel);
        return [{channel,total:current.length,top:ranking(-1,current,previous),topPerfectExtras:tieExtras(-1,current,previous),bottom:ranking(1,current,previous),bottomTieExtras:tieExtras(1,current,previous),
          ...(minimumMonths > 1 ? {limitedHistory:limitedHistory(limited)} : {}),
          ...(comparison ? {comparison:{...comparison,available:previous.length>0}} : {})}];
      });
      return {...result,rankingsByCtp};
    }
    if (query.get('bottomBy') === 'location') {
      const locationFor = row => {
        if (row.channel==='GraPARI') return row.area || 'Area belum tercatat';
        const unit = normalize(row.unit).replace(/[^a-z0-9]/g,'');
        if (unit==='ccbandung') return 'CC Bandung';
        if (unit==='ccsemarang') return 'CC Semarang';
        if (unit==='ecarebandung') return 'E-Care Bandung';
        if (unit==='ecaresemarang') return 'E-Care Semarang';
        return row.unit || row.channel || 'Lokasi belum tercatat';
      };
      const preferred = ['Area 1','Area 2','Area 3','Area 4','CC Bandung','CC Semarang','E-Care Bandung','E-Care Semarang'];
      const locations = [...new Set(rows.map(locationFor))].toSorted((a,b)=>{
        const left = preferred.indexOf(a), right = preferred.indexOf(b);
        return (left<0?Number.MAX_SAFE_INTEGER:left)-(right<0?Number.MAX_SAFE_INTEGER:right) || collator.compare(a,b);
      });
      const rankingsByLocation = locations.map(location=>{
        const current = rows.filter(row=>locationFor(row)===location);
        const previous = previousRows.filter(row=>locationFor(row)===location);
        return {location,total:current.length,top:ranking(-1,current,previous),topPerfectExtras:tieExtras(-1,current,previous),bottom:ranking(1,current,previous),bottomTieExtras:tieExtras(1,current,previous),
          ...(comparison ? {comparison:{...comparison,available:previous.length>0}} : {})};
      });
      return {...result,rankingsByLocation};
    }
    if (query.get('bottomBy') !== 'area') return {...result,bottom:ranking(1)};
    const bottomByArea = [1,2,3,4].flatMap(number=>{
      const label = 'Area '+number;
      const matches = row=>row.channel==='GraPARI' && normalize(row.area)===normalize(label);
      const current = rows.filter(matches);
      if (!current.length) return [];
      const previous = previousRows.filter(matches);
      return [{area:label, total:current.length, rows:ranking(1,current,previous),
        ...(comparison ? {comparison:{...comparison,available:previous.length>0}} : {})}];
    });
    return {...result,bottomByArea};
  }
  let listRows = rows;
  let options;
  let comparison;
  if (['roster','tryout'].includes(view) && startMonth===endMonth && query.get('compare')==='previous') {
    const previousDate = new Date(startMonth+'-01T00:00:00Z');
    previousDate.setUTCMonth(previousDate.getUTCMonth()-1);
    const month = previousDate.toISOString().slice(0,7);
    const previousRows = rowsForMonths(monthsInScope(data.placements,month,month));
    const previousScores = new Map(previousRows.map(row=>[row.id,row.score]));
    comparison = {month,available:previousRows.length>0};
    listRows = rows.map(row=>({...row,previousScore:previousScores.get(row.id) ?? null}));
  }
  const listArea = normalize(query.get('listArea'));
  const listUnit = normalize(query.get('listUnit'));
  const listJob = normalize(query.get('listJob'));
  const rosterRows = listRows.map(row=>({...row,areaSite:rosterAreaSite(row)}));
  const areaRows = rosterRows.filter(row=>!listArea || normalize(row.areaSite)===listArea);
  const values = (records,key)=>[...new Set(records.map(row=>row[key]).filter(Boolean))].sort(collator.compare);
  const unitRows = areaRows.filter(row=>!listUnit || normalize(row.unit)===listUnit);
  options = {areas:values(rosterRows,'areaSite'),units:values(areaRows,'unit'),jobs:values(unitRows,'job').filter(v=>v!=='—')};
  listRows = unitRows.filter(row=>!listJob || normalize(row.job)===listJob);
  if (view === 'roster') {
    const rankScore = r => Number((r.score ?? 0).toFixed(2));
    const rankedAll = listRows.filter(r => !r.kpiStatus || r.kpiStatus === 'KPI').toSorted((a, b) => rankScore(b) - rankScore(a) || collator.compare(a.id ?? '', b.id ?? ''));
    const ranks = new Map();
    let priorScore, priorRank = 0;
    for (const r of rankedAll) {
      const s = rankScore(r);
      if (s !== priorScore) { priorScore = s; priorRank += 1; }
      ranks.set(r.id, priorRank);
    }
    listRows = listRows.map(r => ({
      ...r,
      score: typeof r.score === 'number' ? rankScore(r) : null,
      rank: (!r.kpiStatus || r.kpiStatus === 'KPI') ? (ranks.get(r.id) ?? null) : null,
    }));
  }
  const direction = sort.endsWith('-desc') ? -1 : 1;
  const byScore = sort.startsWith('score-');
  const sortRows = (a,b)=>{
    const scoreA = view==='dimension' ? a.dimensionScore : a.score;
    const scoreB = view==='dimension' ? b.dimensionScore : b.score;
    const order = byScore
      ? (view==='roster' ? direction*(scoreA-scoreB) || collator.compare(a.id ?? '', b.id ?? '') : direction*(scoreA-scoreB) || ((b.threeMonthCount ?? 0) - (a.threeMonthCount ?? 0)) || byName(a,b))
      : direction*byName(a,b);
    return order || collator.compare(a.month ?? '',b.month ?? '') || collator.compare(a.id ?? '',b.id ?? '');
  };
  return {
    total: listRows.length,
    offset,
    ...(view==='roster' ? { currentMonth: months[months.length - 1] || startMonth, months } : {}),
    ...(isMultiMonthRanking ? { multiMonth: true, monthCount: months.length, periodRange: [months[0], months[months.length - 1]] } : {}),
    ...(options?{options}:{}),
    ...(comparison?{comparison}:{}),
    rows: listRows.sort(sortRows).slice(offset,exportAll?undefined:offset+pageSize),
  };
}
