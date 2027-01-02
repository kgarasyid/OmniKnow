import { reportAreaFilter, reportLocationFilter } from './report-area.mjs';

const series = [
  {key: 'offlineBadTicket', label: 'Offline Bad Ticket', method: 'Offline'},
  {key: 'onlineBadTicket', label: 'Online Bad Ticket', method: 'Online'},
  {key: 'onlineAcsIBooster', label: 'Online ACS iBooster', method: 'Online'},
  {key: 'other', label: 'Materi dan metode lainnya', method: ''},
];

const collator = new Intl.Collator('id-ID', {numeric: true});
const keyOf = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const slugOf = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const monthOf = row => row.date.slice(0, 7);

function location(row) {
  const {channel, area, site} = row;
  const contactCenter = channel === 'Call Center' || (channel !== 'GraPARI' && Boolean(site));
  const prefix = contactCenter ? 'cc' : {GraPARI:'grapari', 'E-Care':'ecare'}[channel] || 'other';
  const label = (contactCenter ? site : area) || 'Lokasi belum tercatat';
  return {key: prefix + ':' + slugOf(label), label, channel: contactCenter ? 'Contact Center' : channel || 'CTP belum tercatat'};
}

function groupBy(rows, select) {
  const groups = new Map();
  for (const row of rows) {
    const key = select(row);
    const members = groups.get(key);
    if (members) members.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

function timelineBucket(key, rows) {
  const bySeries = {offlineBadTicket: 0, onlineBadTicket: 0, onlineAcsIBooster: 0, other: 0};
  const online = rows.filter(row => row.method === 'Online').length;
  const offline = rows.filter(row => row.method === 'Offline').length;
  for (const {method, material} of rows) {
    const topic = keyOf(material);
    const key = topic === 'badticket' && method === 'Offline' ? 'offlineBadTicket' :
      topic === 'badticket' && method === 'Online' ? 'onlineBadTicket' :
      topic === 'acsibooster' && method === 'Online' ? 'onlineAcsIBooster' : 'other';
    bySeries[key]++;
  }
  return {key, attendance: rows.length, online, offline, bySeries};
}

function participation(rows) {
  return {
    attendance: rows.length,
    participants: new Set(rows.map(row => row.id)).size,
    sessions: new Set(rows.map(row => JSON.stringify(row.session))).size,
  };
}

function methodBreakdown(rows) {
  return Object.fromEntries(['Offline', 'Online'].map(method => [
    method, participation(rows.filter(row => row.method === method)),
  ]));
}

function dates(rows) {
  if (!rows.length) return null;
  const values = rows.map(row => row.date).sort();
  return {from: values[0], to: values.at(-1)};
}

function trainingBreakdowns(rows) {
  const byLocation = members => [...groupBy(members, row => location(row).key).values()]
    .map(entries => ({...location(entries[0]), ...participation(entries)}))
    .sort((a,b) => collator.compare(a.label,b.label));
  const byMaterial = members => [...groupBy(members, row => row.material || 'Materi belum tercatat')]
    .map(([label,entries]) => ({
      label,...participation(entries),dates:dates(entries),
      channels:['GraPARI','Call Center','E-Care'].flatMap(ch => {
        const subset = entries.filter(row => row.channel === ch);
        return subset.length ? [{channel:ch,...participation(subset)}] : [];
      }),
    }))
    .sort((a,b) => b.attendance-a.attendance || collator.compare(a.label,b.label));
  const offline = rows.filter(row => row.method === 'Offline');
  const offlineLocations = [...groupBy(offline, row => row.channel+':'+location(row).key).values()]
    .map(entries => ({...location(entries[0]), channel:entries[0].channel,
      label:entries[0].channel==='GraPARI' ? location(entries[0]).label : entries[0].channel+' · '+location(entries[0]).label,
      ...participation(entries)}))
    .sort((a,b) => collator.compare(a.channel,b.channel) || collator.compare(a.label,b.label));
  const online = rows.filter(row => row.method === 'Online');
  const refreshmentPrograms = online.filter(row => ['badticket','acsibooster'].includes(keyOf(row.material)));
  const contact = online.filter(row => row.channel === 'Call Center' || row.channel === 'E-Care');
  const channelSummary = channels => {
    const members = contact.filter(row => channels.includes(row.channel) && keyOf(row.material) === 'badticket');
    return {...participation(members), locations:byLocation(members), dates:dates(members)};
  };
  const roles = [...groupBy(offline, row => row.function || 'Fungsi belum tercatat')]
    .map(([label,entries]) => ({label, participants:participation(entries).participants}))
    .sort((a,b) => b.participants-a.participants || collator.compare(a.label,b.label));
  return {
    bootcamp:{...participation(offline), locations:offlineLocations, roles, materials:byMaterial(offline)},
    refreshment:{...participation(online), materials:byMaterial(online), programs:participation(refreshmentPrograms),
      contact:{...participation(contact), locations:byLocation(contact)}},
    contactCenter:channelSummary(['Call Center','E-Care']),
    callCenter:channelSummary(['Call Center']),
    eCare:channelSummary(['E-Care']),
  };
}

function monthsBetween(from, to) {
  const months = [];
  const cursor = new Date(from.slice(0, 7) + '-01');
  const end = to.slice(0, 7);
  while (cursor.toISOString().slice(0, 7) <= end) {
    const month = cursor.toISOString().slice(0, 7);
    months.push(month);
    if (month === end) break;
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

function previousMonth(month) {
  const previous = new Date(month + '-01');
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  return previous.toISOString().slice(0, 7);
}

function badTicketReport(data, query, months, reportArea) {
  const rows = data.badTickets || [];
  const regionKey = value => {
    const key = keyOf(value);
    return {jawabarat:'jabar', jawatengah:'jatengdiy', jateng:'jatengdiy', jawatimur:'jatim',
      jakartadanbanten:'jakartabanten', eastjakarta:'easternjabotabek', easternjabodetabek:'easternjabotabek'}[key] || key;
  };
  const unitKey = value => keyOf(value).replace(/^(contactcenter|callcenter)/,'cc');
  const channel = query.get('channel');
  const area = keyOf(query.get('area'));
  const region = regionKey(query.get('region'));
  const regions = query.getAll('geoRegion').map(regionKey).filter(Boolean);
  const unit = unitKey(query.get('unit'));
  const regionGroup = key => ['centraljakarta','westjakarta'].includes(key) ? 'jakartabanten' : key;
  const mobileMonths = new Set(Object.keys(data.mobileTicketDates || {}));
  const prior = previousMonth(months[0]);
  const sum = members => members.reduce((total,row) => total + row.count, 0);
  const breakdown = (members, labelOf) => [...groupBy(members,labelOf)]
    .map(([label,entries]) => ({label,count:sum(entries)}))
    .sort((a,b) => b.count-a.count || collator.compare(a.label,b.label));
  const matchesLocation = row => {
    const key = regionKey(row.region);
    return reportArea.matches(row) &&
      (!area || [keyOf(row.area), keyOf(row.site), keyOf(row.site?.split(' · ')[0])].includes(area)) &&
      (!region || region === key || (region === 'jakartabanten' && region === regionGroup(key))) &&
      (!regions.length || regions.includes(regionGroup(key))) &&
      (!unit || unit === unitKey(row.unit));
  };
  const inPeriod = row => row.month >= months[0] && row.month <= months.at(-1);
  const monthCounts = (members, coverage) => months.map(month => ({month,
    count:coverage.has(month) ? sum(members.filter(row => row.month === month)) : null,
  }));
  const topAgents = (members, limit = 5, extras = () => ({})) => [...groupBy(members,row => row.agent)]
    .map(([agent,entries]) => ({
      label:entries.find(row => row.name)?.name || `SIAD ••••${agent.slice(-4)}`,
      count:sum(entries),
      location:[...new Set(entries.map(row => row.site || row.unit).filter(Boolean))].join(' · '),
      ...extras(entries),
    }))
    .sort((a,b) => b.count-a.count || collator.compare(a.label,b.label) || collator.compare(a.location,b.location))
    .slice(0,limit);

  const slides = data.badTicketSlides;
  const slideMonths = slides?.months || [];
  const intersectsSlides = slideMonths.some(month => months.includes(month));
  const locationRestricted = Boolean(area || region || regions.length || unit);
  const grapariAreas = ['Area 1','Area 2','Area 3','Area 4'];
  const regionLabel = row => {
    const key = regionKey(row.region);
    if (key===region && regionGroup(key)!==key) return row.region;
    return ({
      easternjabotabek:'Eastern Jabotabek', jakartabanten:'Jakarta Banten', jabar:'Jawa Barat',
      jatengdiy:'Jateng', jatim:'Jatim', balinusra:'BaliNusra', papuamaluku:'PapuaMaluku',
    })[regionGroup(key)] || row.region || 'Region belum tercatat';
  };
  const ticketServices = ['Fixed','Mobile'];
  const agentRanking = channel ? {months,prior:months.length===1?prior:null,Fixed:[],Mobile:[]} : {
   months,prior:months.length===1?prior:null,
   ...Object.fromEntries(ticketServices.map(service => {
    const members = (data.badTicketAgents || []).filter(row => row.service === service && row.agent &&
      ['GraPARI','Call Center','E-Care'].includes(row.channel) && inPeriod(row) && matchesLocation(row));
    const priorMembers = months.length===1 ? (data.badTicketAgents || []).filter(row =>
      row.service===service && row.agent && row.month===prior && matchesLocation(row)) : [];
    const priorByAgent = groupBy(priorMembers,row => JSON.stringify([row.channel,row.agent]));
    const covered = (name,month) => service==='Mobile' && mobileMonths.has(month) ||
      rows.some(row => row.service===service && row.channel===name && row.month===month);
    const rankRows = [...groupBy(members,row => JSON.stringify([row.channel,row.agent])).values()]
      .map(entries => {
        const place = [...entries].sort((a,b) => b.count-a.count || b.month.localeCompare(a.month))[0];
        const key=JSON.stringify([place.channel,place.agent]);
        return {
          nik:place.agent, name:entries.find(row => row.name)?.name || 'Nama belum tercatat',
          channel:place.channel, area:place.area || place.site?.split(' · ')[0] || '', region:place.region || '',
          unitSite:place.unit || place.site || '', count:sum(entries),
          monthly:months.map(month=>({month,count:covered(place.channel,month)?sum(entries.filter(row=>row.month===month)):null})),
          previous:months.length===1 && covered(place.channel,prior)?sum(priorByAgent.get(key)||[]):null,
        };
      })
      .sort((a,b) => b.count-a.count || collator.compare(a.name,b.name) || collator.compare(a.nik,b.nik));
    return [service,rankRows];
   }))};
  const contactSiteLabels = ['Site 1 · Bandung','Site 2 · Semarang'];
  const siteLabel = row => row.site || 'Site belum tercatat';
  const locationTotals = (members, service, channelName) => {
    const serviceRows = members.filter(row => row.service === service);
    const currentRows = serviceRows.filter(inPeriod);
    const previousRows = months.length === 1 ? serviceRows.filter(row => row.month === prior) : [];
    const coverage = new Set([...serviceRows.map(row => row.month), ...(service === 'Mobile' ? mobileMonths : [])]);
    const labelOf = row => channelName === 'GraPARI' ? row.area || 'Area belum tercatat' : siteLabel(row);
    const labels = channelName === 'GraPARI' ? [...grapariAreas] : [];
    for (const row of [...currentRows,...previousRows]) {
      const label = labelOf(row);
      if (!labels.includes(label)) labels.push(label);
    }
    return labels.map(label => ({label,
      count:sum(currentRows.filter(row => labelOf(row) === label)),
      monthly:monthCounts(serviceRows.filter(row => labelOf(row) === label),coverage),
      prior:months.length === 1 && serviceRows.some(row => row.month === prior)
        ? sum(previousRows.filter(row => labelOf(row) === label)) : null,
    }));
  };
  const serviceSummary = (members, coverage) => {
    const coveredMonths = months.filter(month => coverage.has(month));
    return {
      months:coveredMonths,
      monthly:monthCounts(members,coverage),
      count:coveredMonths.length ? sum(members.filter(inPeriod)) : null,
      prior:months.length === 1 && coverage.has(prior)
        ? sum(members.filter(row => row.month === prior)) : null,
    };
  };
  const sitePerformance = (all, scoped, agents) => {
    const sites = [...new Set(scoped.map(row => row.site).filter(Boolean))]
      .sort((a,b) => (contactSiteLabels.includes(b)-contactSiteLabels.includes(a)) || collator.compare(a,b));
    return ticketServices.map(name => {
      const local = all.filter(row => row.service === name);
      const coverage = new Set([...local.map(row => row.month), ...(name === 'Mobile' ? mobileMonths : [])]);
      const members = scoped.filter(row => row.service === name);
      const summary = serviceSummary(members,coverage);
      if (!agents) return {name,...summary};
      const current = members.filter(inPeriod);
      const serviceAgents = agents.filter(row=>row.service===name);
      const identifiable = new Set(serviceAgents.map(row=>row.agent)).size;
      return {
        name,...summary,
        agentCount:identifiable || (summary.count===0 ? 0 : null),
        agents:topAgents(serviceAgents,Math.max(1,serviceAgents.length),entries=>({
          site:entries.find(r=>r.site)?.site || '',
        })),
        symptoms:breakdown(current.filter(row=>row.symptom),row=>row.symptom).slice(0,5),
        source:'Workbook Bad Ticket '+name,
        sites:sites.map(label => {
          const entries = members.filter(row => siteLabel(row) === label);
          const key = ['bandung','semarang'][contactSiteLabels.indexOf(label)] || slugOf(label);
          return {key,label,...serviceSummary(entries,coverage),
            months:monthCounts(entries,coverage).filter(row => row.count !== null)};
        }),
      };
    });
  };
  const serviceReport = (service, all, agents, summaryOnly) => {
    const local = all.filter(row => row.service === service);
    const localMonths = new Set([...local.map(row => row.month), ...(service === 'Mobile' ? mobileMonths : [])]);
    const slide = slides?.[service.toLowerCase()];
    const referenceRegions = unit || regionGroup(region)!==region ? [] : slide?.regions || [];
    const referenceRows = referenceRegions.flatMap(([area,region,...counts]) =>
      slideMonths.flatMap((month,index) => localMonths.has(month) ? [] : [{
        channel:'GraPARI',area,region,month,count:counts[index],
      }]));
    const localRows = local.filter(row => inPeriod(row) && matchesLocation(row));
    const pptRows = referenceRows.filter(row => inPeriod(row) && matchesLocation(row));
    const current = [...localRows,...pptRows];
    const coverage = new Set([...localMonths,...referenceRows.map(row => row.month)]);
    const previous = months.length===1 && coverage.has(prior)
      ? [...local,...referenceRows].filter(row=>row.month===prior && matchesLocation(row)) : null;
    const summary = {service,count:sum(current),months:monthCounts(current,coverage),prior:previous ? sum(previous) : null};
    if (summaryOnly) return summary;
    const serviceAgents = agents.filter(row => row.service === service);
    const tables = (members, earlier, monthsCovered, labelOf, details=()=>({})) => {
      const groups = groupBy(members,labelOf);
      const previousGroups = earlier ? groupBy(earlier,labelOf) : null;
      const labels = new Set([...groups.keys(),...(previousGroups?.keys() || [])]);
      return [...labels].map(label=>{
        const rows = groups.get(label) || [];
        const before = previousGroups ? previousGroups.get(label) || [] : null;
        return {label,count:sum(rows),months:monthCounts(rows,monthsCovered),
          prior:before ? sum(before) : null,...details(rows,before)};
      }).sort((a,b)=>b.count-a.count || (b.prior||0)-(a.prior||0) || collator.compare(a.label,b.label));
    };
    const unitLabel = row => row.unit || row.site || 'Unit / Site belum tercatat';
    const showLocalPrior = previous!==null && localMonths.has(prior);
    const regionRows = tables(current,previous,coverage,regionLabel,(rows,before)=>({
      units:tables(rows.filter(row=>localMonths.has(row.month)),showLocalPrior ? before : null,localMonths,unitLabel,
        (tickets,earlier)=>({categories:tables(tickets,earlier,localMonths,row=>row.category || 'Kategori belum tercatat')})),
    }));
    const rankUnits = members => breakdown(members.filter(row => row.unit),row => row.unit).slice(0,10).map(row => {
      const units = members.filter(item => item.unit === row.label);
      return {...row, area:units[0].area, region:units[0].region,
        category:breakdown(units,row => row.category)[0]?.label};
    });
    const fullScope = !locationRestricted && grapariAreas.every(area => reportArea.matches({channel:'GraPARI',area}));
    const showReference = fullScope && intersectsSlides;
    const selectedAreas = locationRestricted ? new Set(current.map(row => row.area)) :
      new Set(grapariAreas.filter(area => reportArea.matches({channel:'GraPARI',area})));
    return {...summary,
      priorFromPpt:previous!==null && !localMonths.has(prior),
      localMonths:months.filter(month => localMonths.has(month)),
      pptMonths:months.filter(month => !localMonths.has(month) && referenceRows.some(row => row.month === month)),
      areas:tables(current,previous,coverage,row=>row.area || 'Area lain'), regions:regionRows,
      unitsByArea:grapariAreas.filter(area => selectedAreas.has(area))
        .map(area => ({area,rows:rankUnits(localRows.filter(row => row.area === area))})),
      unitCategories:rankUnits(localRows),
      suspects:topAgents(serviceAgents,10,entries => ({
        area:entries[0].area,region:entries[0].region,nik:entries[0].agent,
        categories:breakdown(entries,row => row.category || 'Kategori belum tercatat'),
        label:entries.find(row => row.name)?.name || 'Nama belum tercatat',
      })),
      agents:topAgents(serviceAgents,Math.max(1,serviceAgents.length),entries => ({
        area:entries[0].area,
        region:entries[0].region,
        categories:breakdown(entries,row => row.category || 'Kategori belum tercatat'),
      })),
      suspectCount:new Set(serviceAgents.map(row => row.agent)).size,
      symptoms:breakdown(localRows.filter(row => row.symptom),row => row.symptom).slice(0,10),
      reference:showReference ? slide : undefined,
    };
  };
  const tickets = ['GraPARI','Call Center','E-Care'].filter(name =>
    (!channel || channel === name) && reportArea.includesChannel(name)).map(name => {
    const all = rows.filter(row => row.channel === name);
    const covered = new Set([...all.map(row => row.month), ...mobileMonths]);
    const knownServices = month => {
      const services = new Set(all.filter(row => row.month === month).map(row => row.service).filter(Boolean));
      if (mobileMonths.has(month)) services.add('Mobile');
      return [...services].sort();
    };
    const workbookServices = [...new Set(months.flatMap(knownServices))];
    const previousAvailable = months.length === 1 && covered.has(prior);
    const priorScopeDiffers = previousAvailable && knownServices(prior).join() !== workbookServices.join();
    const scoped = all.filter(matchesLocation);
    const current = scoped.filter(inPeriod);
    const priorRows = previousAvailable && !priorScopeDiffers ? scoped.filter(row => row.month === prior) : null;
    const deepDive = channel === name;
    const agents = deepDive ? (data.badTicketAgents || []).filter(row =>
      row.channel === name && inPeriod(row) && matchesLocation(row)) : [];
    const postTraining = agents.filter(row => row.after);
    const categories = breakdown(current,row => row.category).slice(0,5);
    const callCenterSlides = slides?.callCenter;
    const contactServices = name === 'GraPARI' ? [] : sitePerformance(all,scoped,deepDive ? agents : null);
    const localServices = contactServices.filter(service => service.count != null);
    const siteDetails = () => {
      const workbookRows = current.filter(row => row.service === 'Fixed');
      const workbookAgents = postTraining.filter(row => row.service === 'Fixed');
      const workbookMonths = new Set(months.filter(month => knownServices(month).includes('Fixed')));
      const workbookCategories = breakdown(workbookRows,row => row.category).slice(0,5);
      const currentMonth = months.at(-1);
      const comparisonMonth = previousMonth(currentMonth);
      const comparisonAvailable = knownServices(comparisonMonth).includes('Fixed');
      const comparisonRows = scoped.filter(row => row.service === 'Fixed' && row.month === comparisonMonth);
      const comparisonAgents = (data.badTicketAgents || []).filter(row => row.channel === name &&
        row.service === 'Fixed' && row.month === comparisonMonth && row.after && matchesLocation(row));
      const rankingsByService = ticketServices.map(service => {
        const serviceRows = current.filter(row => row.service === service);
        const serviceAgents = agents.filter(row => row.service === service);
        const serviceTotal = sum(serviceRows);
        const coveredMonths = new Set(months.filter(month => knownServices(month).includes(service)));
        const hasComparison = knownServices(comparisonMonth).includes(service);
        const earlierRows = hasComparison ? scoped.filter(row => row.service === service && row.month === comparisonMonth) : [];
        const earlierAgents = hasComparison ? (data.badTicketAgents || []).filter(row =>
          row.channel === name && row.service === service && row.month === comparisonMonth && matchesLocation(row)) : [];
        const movement = (members,earlier,select) => ({
          months:monthCounts(members,coveredMonths),
          momCurrent:sum(members.filter(row => row.month === currentMonth)),
          momPrior:hasComparison ? sum(earlier.filter(select)) : null,
        });
        return {name:service,
          categories:breakdown(serviceRows,row => row.category || 'Kategori belum tercatat').slice(0,5)
            .map(row => ({...row,share:serviceTotal ? 100*row.count/serviceTotal : 0,...movement(serviceRows.filter(item =>
              (item.category || 'Kategori belum tercatat') === row.label),earlierRows,
              item => (item.category || 'Kategori belum tercatat') === row.label)})),
          agents:topAgents(serviceAgents,5,entries => ({
            categoryMonths:[...new Set([...months,...(hasComparison ? [comparisonMonth] : [])])].map(month => ({
              month,categories:breakdown((months.includes(month) ? entries : earlierAgents.filter(row => row.agent === entries[0].agent))
                .filter(row => row.month === month),row => row.category || 'Kategori belum tercatat'),
            })),
            ...movement(entries,earlierAgents,item => item.agent === entries[0].agent),
          })),
        };
      });
      const monthMovement = (label,selected,earlier) => ({
        momCurrent:sum(selected.filter(row => row.month === currentMonth && row.category === label)),
        momPrior:comparisonAvailable ? sum(earlier.filter(row => row.category === label)) : null,
      });
      const tierSites = [...new Set(current.map(row => row.site).filter(Boolean))].sort(collator.compare);
      const siteTotals = tierSites.map(site=>
        [...groupBy(agents.filter(row=>siteLabel(row)===site),row=>row.agent).values()].map(sum));
      const byTier = (min,max) => siteTotals.map(counts=>
        counts.length ? counts.filter(count=>count>=min && count<=max).length : null);
      return {
        tableComparison:{current:currentMonth,previous:comparisonMonth},
        rankingsByService,
        categoryMonths:workbookCategories.map(row=>({...row,
          months:monthCounts(workbookRows.filter(item=>item.category===row.label),workbookMonths),
          ...monthMovement(row.label,workbookRows,comparisonRows)})),
        afterTrainingAgents:topAgents(workbookAgents,5,entries=>({
          months:monthCounts(entries,workbookMonths),
          momCurrent:sum(entries.filter(row=>row.month===currentMonth)),
          momPrior:comparisonAvailable ? sum(comparisonAgents.filter(row=>row.agent===entries[0].agent)) : null,
        })),
        tierSites,
        tiers:siteTotals.some(counts=>counts.length) ? [
          ['Tier 3','11+','Prioritaskan review',...byTier(11,Infinity)],
          ['Tier 2','3–10','Review kasus berulang',...byTier(3,10)],
          ['Tier 1','1–2','Pantau temuan',...byTier(1,2)],
        ] : [],
      };
    };
    return {
      channel:name,
      count:sum(current),
      months:months.map(month => ({
        month, count:covered.has(month) ? sum(current.filter(row => row.month === month)) : null,
      })),
      prior:priorRows ? sum(priorRows) : null,
      priorScopeDiffers,
      workbookServices,
      locations:breakdown(current,row => row.site || row.area || 'Lokasi belum tercatat'),
      categories,
      ...(deepDive ? {
        symptoms:breakdown(current.filter(row => row.symptom),row => row.symptom).slice(0,5),
        regions:breakdown(current.filter(row => row.region),row => row.region),
        units:breakdown(current.filter(row => row.unit),row => row.unit).slice(0,10),
        agents:topAgents(postTraining.length ? postTraining : agents),
        agentsAfterTraining:postTraining.length > 0,
        agentCoverage:{
          withSiad:sum(agents),
          matched:sum(agents.filter(row => row.matched || row.after)),
          afterTraining:sum(postTraining),
        },
      } : {}),
      ...(!channel ? {
        categoryDetails:[...groupBy(current,row=>JSON.stringify([row.month,row.service,row.category]))]
          .map(([,entries])=>({month:entries[0].month,service:entries[0].service,
            category:entries[0].category || 'Kategori belum tercatat',count:sum(entries),
            prior:previousAvailable && knownServices(prior).includes(entries[0].service)
              ? sum(scoped.filter(row=>row.month===prior && row.service===entries[0].service && row.category===entries[0].category)) : null}))
          .sort((a,b)=>a.month.localeCompare(b.month) || collator.compare(a.service,b.service) ||
            b.count-a.count || collator.compare(a.category,b.category)),
        serviceTotals:(name === 'GraPARI' ? ticketServices.map(service => {
          const {count,months,prior} = serviceReport(service,all,agents,true);
          const covered = months.filter(row => row.count !== null).map(row => row.month);
          return {name:service,count:covered.length ? count : null,months:covered,monthly:months,prior};
        }) : contactServices).map(service => ({...service,
          locationTotals:locationTotals(scoped,service.name,name)})),
      } : name === 'GraPARI' ? {
        services:ticketServices.map(service => serviceReport(service,all,agents)),
      } : {
        performance:{months:months.filter(month => localServices.some(service => service.months.includes(month))),services:localServices},
      }),
      ...(deepDive && name !== 'GraPARI' ? siteDetails() : {}),
      ...(channel === 'Call Center' && name === channel && !locationRestricted && intersectsSlides ? {
        documentation:callCenterSlides?.documentation,
      } : {}),
    };
  });
  return {tickets,agentRanking};
}

function nationalPerformance(data, query, months, reportArea) {
  const source = data.hardSkillPerformance;
  const areas = ['Area 1','Area 2','Area 3','Area 4'];
  const hasLocalFilter = query.get('unit') || query.get('region') || query.getAll('geoRegion').some(Boolean);
  const selection = areas.map((label,index)=>({label,index})).filter(({label})=>
    !hasLocalFilter && reportArea.matches({channel:'GraPARI',area:label}) &&
    (!query.get('area') || keyOf(query.get('area'))===keyOf(label)));
  const prior = months.length===1 ? previousMonth(months[0]) : '';
  const series = (items, read) => items.map(item=>({
    label:item.label,
    values:months.map(month=>read(source?.[month],item) ?? null),
    prior:read(source?.[prior],item) ?? null,
  }));
  const areaRates = key => series(selection,(month,{index})=>month?.[key]?.[index]);
  const ticketMonths = [...months, ...(prior ? [prior] : [])];
  const grapari = (data.badTickets || []).filter(row => row.channel === 'GraPARI' && ticketMonths.includes(row.month));
  const ticketSeries = (service,key) => {
    const workbook = groupBy(grapari.filter(row => row.service === service),row => row.month);
    const sources = {workbook:[], reference:[]};
    const counts = new Map();
    for (const month of ticketMonths) {
      if (workbook.has(month) || (service === 'Mobile' && data.mobileTicketDates?.[month])) {
        const totals = [0,0,0,0,0];
        for (const row of workbook.get(month) || []) {
          const index = areas.findIndex(area => keyOf(area) === keyOf(row.area));
          totals[index < 0 ? areas.length : index] += row.count;
        }
        counts.set(month,totals);
        sources.workbook.push(month);
      } else if (source?.[month]?.[key]?.length === areas.length &&
        source[month][key].every(count => Number.isSafeInteger(count) && count >= 0)) {
        counts.set(month,source[month][key]);
        sources.reference.push(month);
      }
    }
    const showOther = selection.length === areas.length && !query.getAll('reportArea').length &&
      [...counts.values()].some(values => values[areas.length] > 0);
    const value = (month,index) => {
      const values = counts.get(month);
      if (!values) return null;
      const count = values[index] || 0;
      const total = values.reduce((sum,amount) => sum + amount,0);
      return {count,rate:total ? 100*count/total : null};
    };
    const selected = showOther ? [...selection,{label:'Area lain',index:areas.length}] : selection;
    return {sources,rows:selected.map(({label,index}) => ({
      label, values:months.map(month => value(month,index)), prior:value(prior,index),
    }))};
  };
  const fixed = ticketSeries('Fixed','badTicketFixed');
  const mobile = ticketSeries('Mobile','badTicketMobile');
  return {
    months,
    tnps:areaRates('tnps'),
    badTicketFixed:fixed.rows,
    badTicketMobile:mobile.rows,
    ticketSources:{Fixed:fixed.sources,Mobile:mobile.sources},
  };
}

function evaluation(rows) {
  const pairs = rows.filter(row => Number.isFinite(row.pre) && Number.isFinite(row.post));
  const mean = key => pairs.length ? pairs.reduce((sum,row) => sum + row[key],0) / pairs.length : null;
  return {
    pairs: pairs.length, pre: mean('pre'), post: mean('post'),
    surveySubmitted: rows.filter(row => row.surveySubmitted === true).length,
    surveyRecorded: rows.some(row => typeof row.surveySubmitted === 'boolean'),
  };
}

function trainingImpactReport(data, query, reportArea, from, to) {
  if (!Array.isArray(data.trainingImpact)) return null;
  const method = query.get('method');
  const material = keyOf(query.get('material'));
  const cohort = data.trainingImpact.filter(reportLocationFilter(query, reportArea))
    .filter(row => row.date >= from && row.date <= to &&
      (!method || row.method === method) && (!material || keyOf(row.material) === material) &&
      (!query.get('place') || query.get('place') === location(row).key));
  const summarize = members => {
  const services = ['Fixed', 'Mobile'].map(name => {
    const complete = members.map(row => row.services?.[name]).filter(row => row?.complete);
    const afterCategories = new Map();
    for (const row of complete) {
      for (const [label, count] of Object.entries(row.afterCategories || {})) {
        afterCategories.set(label, (afterCategories.get(label) || 0) + count);
      }
    }
    return {
      name, participants:complete.length,
      before:complete.reduce((total,row) => total + row.before, 0),
      after:complete.reduce((total,row) => total + row.after, 0),
      improved:complete.filter(row => row.after < row.before).length,
      unchanged:complete.filter(row => row.after === row.before).length,
      increased:complete.filter(row => row.after > row.before).length,
      afterCategories:[...afterCategories].map(([label,count]) => ({label,count}))
        .sort((a,b) => b.count-a.count || collator.compare(a.label,b.label)).slice(0,5),
    };
  });
  return {participants:members.length, comparison:'previous-vs-training-month', services};
  };
  return {...summarize(cohort), scopeChannel:query.get('channel') || 'Semua CTP', from, to,
    byChannel:['GraPARI','Call Center','E-Care']
    .filter(channel => !query.get('channel') || query.get('channel') === channel)
    .map(channel => ({channel,...summarize(cohort.filter(row => row.channel === channel))})),
    participantDetails:cohort.map(row => ({
      id:row.id || '', name:row.name || row.id || 'Peserta tanpa nama',
      date:row.date, channel:row.channel, method:row.method || '',
      job:row.function || '', areaSite:row.area || row.site || '',
      region:row.region || '', unit:row.unit || '',
      services:['Fixed','Mobile'].map(name => {
        const service = row.services?.[name];
        return {name,complete:service?.complete === true,before:service?.before ?? null,after:service?.after ?? null,
          monthly:service?.monthly || null,coverage:service?.coverage || null};
      }),
    })).sort((a,b) => collator.compare(a.name,b.name) || a.id.localeCompare(b.id)),
  };
}

const VOC_EMPTY_COMMENTS = new Set(['', '-', '.', ',', 'tidak ada', 'tdk ada', 'ga ada', 'gak ada', 'no', 'none', 'ok', 'oke', 'good', 'baik', 'pass', 'mantap', 'cukup']);
const VOC_TOPIC_RULES = [
  ['Demo & Praktik Aplikasi (ACS/DSC)', /\b(praktek|praktik|demo|trial|aplikasi|acs|acsis|dsc|simulasi)\b/i],
  ['Tampilan PPT / Font Kecil', /\b(font|kecil|buram|terbaca|slide|ppt|tampilan|gambar|zoom|layar|monitor)\b/i],
  ['Real Case & Diskusi', /\b(case|kasus|diskusi|tanya jawab|fgd|bedah|studi)\b/i],
  ['Durasi, Jadwal & Offline', /\b(durasi|lama|waktu|pagi|siang|offline|online|hari|isoma|jadwal)\b/i],
  ['Akses Akun & Teknis', /\b(akun|user|akses|putus|jaringan|wifi|suara|colokan|ruangan|panas)\b/i],
  ['Ice Breaking & Interaksi', /\b(game|games|ice breaking|interaktif|monoton|semangat|ngantuk|boring)\b/i],
];
const VOC_NEGATIVE_CUES = /\b(kurang|terlalu cepat|terlalu kecil|buram|tidak jelas|tdk jelas|belum bisa|belum punya|membosankan|monoton|ngantuk|boring|putus|panas|kendala|bingung|terburu|susah|error|lambat|jelek|tidak bisa)\b/i;
const VOC_CONSTRUCTIVE_CUES = /\b(saran|masukan|perlu|ditambah|diperbanyak|diperbesar|diadakan|semoga|mohon|sebaiknya|lebih|butuh|harapan|harapannya|kedepan|kedepannya)\b/i;

export function isConstructiveVoc(comment) {
  const norm = String(comment || '').trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return norm.length > 2 && !VOC_EMPTY_COMMENTS.has(norm);
}

export function classifyVocTopics(comment) {
  if (!isConstructiveVoc(comment)) return [];
  return VOC_TOPIC_RULES.filter(([, pattern]) => pattern.test(comment)).map(([label]) => label);
}

export function classifyVocSentiment(row) {
  const avg = Number(row.avgScore);
  const comment = String(row.comment || '');
  const hasNegativeCue = VOC_NEGATIVE_CUES.test(comment);
  const hasConstructiveCue = VOC_CONSTRUCTIVE_CUES.test(comment) || classifyVocTopics(comment).length > 0;
  if ((Number.isFinite(avg) && avg <= 3.5) || (Number.isFinite(avg) && avg < 4.5 && hasNegativeCue)) return 'negative';
  if (Number.isFinite(avg) && avg >= 4.5 && !hasNegativeCue && !hasConstructiveCue) return 'positive';
  if (Number.isFinite(avg) && avg >= 4.5 && (hasNegativeCue || hasConstructiveCue)) return 'neutral';
  return Number.isFinite(avg) && avg >= 4 ? 'positive' : 'neutral';
}

function normalizeVocUnit(unit, channel = '') {
  const clean = String(unit || '').trim().replace(/\s+/g, ' ');
  if (!clean || /^\d+$/.test(clean) || /^08\d{6,}$/.test(clean) || clean.includes('@')) return '';
  if (channel === 'GraPARI') {
    if (!/\bgrapari\b/i.test(clean)) return '';
    return clean.replace(/\bgrapari\b/gi, 'GraPARI');
  }
  if (/^site\b/i.test(clean) || /\bgrapari\b/i.test(clean)) {
    return clean.replace(/\bgrapari\b/gi, 'GraPARI').replace(/^site\b/i, 'SITE');
  }
  return '';
}

function summarizeVocGroup(rows, priorRows, keyFn) {
  const meanOf = (list, key) => {
    const vals = list.map(row => row[key]).filter(Number.isFinite);
    return vals.length ? vals.reduce((sum, v) => sum + v, 0) / vals.length : null;
  };
  const groupStats = (list) => {
    const map = new Map();
    for (const row of list) {
      const label = keyFn(row);
      if (!label) continue;
      if (!map.has(label)) map.set(label, []);
      map.get(label).push(row);
    }
    return map;
  };
  const currentMap = groupStats(rows);
  const priorMap = groupStats(priorRows);
  return [...currentMap.entries()].map(([label, list]) => {
    const priorList = priorMap.get(label) || [];
    const sentiment = {positive: 0, neutral: 0, negative: 0};
    for (const row of list) sentiment[classifyVocSentiment(row)] += 1;
    const priorSentiment = {positive: 0, neutral: 0, negative: 0};
    for (const row of priorList) priorSentiment[classifyVocSentiment(row)] += 1;
    return {
      label,
      responses: list.length,
      avgScore: meanOf(list, 'avgScore'),
      positive: sentiment.positive,
      neutral: sentiment.neutral,
      negative: sentiment.negative,
      priorResponses: priorList.length,
      priorAvgScore: meanOf(priorList, 'avgScore'),
      priorPositive: priorSentiment.positive,
      priorNegative: priorSentiment.negative,
    };
  }).sort((a, b) => b.responses - a.responses || collator.compare(a.label, b.label));
}

function vocSummary(rows, priorRows) {
  const meanOf = (list, key) => {
    const vals = list.map(row => row[key]).filter(Number.isFinite);
    return vals.length ? vals.reduce((sum, v) => sum + v, 0) / vals.length : null;
  };
  const sentiment = {positive: 0, neutral: 0, negative: 0};
  const topicCounts = new Map();
  const starCounts = {1: 0, 2: 0, 3: 0, 4: 0, 5: 0};
  const priority = {negative: 0, neutral: 1, positive: 2};
  const items = rows.map(row => {
    const sent = classifyVocSentiment(row);
    const topics = classifyVocTopics(row.comment);
    const constructive = isConstructiveVoc(row.comment);
    sentiment[sent] += 1;
    if (Number.isFinite(row.avgScore)) {
      const star = Math.max(1, Math.min(5, Math.round(row.avgScore)));
      starCounts[star] += 1;
    }
    for (const topic of topics) topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1);
    return {
      date: row.date,
      method: row.method,
      channel: row.channel || '',
      area: row.area || '',
      region: row.region || '',
      unit: row.unit || '',
      program: row.program || '',
      materialScore: row.materialScore ?? null,
      speakerScore: row.speakerScore ?? null,
      usefulnessScore: row.usefulnessScore ?? null,
      avgScore: row.avgScore ?? null,
      sentiment: sent,
      topics,
      constructive,
      highlight: row.highlight || '',
      comment: row.comment || '',
    };
  }).sort((a, b) =>
    Number(b.constructive) - Number(a.constructive) ||
    priority[a.sentiment] - priority[b.sentiment] ||
    b.date.localeCompare(a.date));
  const topics = [...topicCounts.entries()]
    .map(([topic, count]) => ({topic, count}))
    .sort((a, b) => b.count - a.count || collator.compare(a.topic, b.topic))
    .slice(0, 6);
  const starDistribution = [5, 4, 3, 2, 1].map(star => ({star, count: starCounts[star]}));
  const unitRows = summarizeVocGroup(rows, priorRows, row => normalizeVocUnit(row.unit, row.channel) || row.region || row.area);
  const rankedUnitRows = summarizeVocGroup(rows, priorRows, row => normalizeVocUnit(row.unit, row.channel));
  const topUnits = [...rankedUnitRows]
    .filter(u => Number.isFinite(u.avgScore))
    .sort((a, b) => b.avgScore - a.avgScore || b.responses - a.responses || collator.compare(a.label, b.label))
    .slice(0, 5);
  const bottomUnits = [...rankedUnitRows]
    .filter(u => Number.isFinite(u.avgScore))
    .sort((a, b) => a.avgScore - b.avgScore || b.responses - a.responses || collator.compare(a.label, b.label))
    .slice(0, 5);
  const byLevel = {
    ctp: summarizeVocGroup(rows, priorRows, row => row.channel || 'Lainnya'),
    area: summarizeVocGroup(rows, priorRows, row => row.area || 'Tanpa Area'),
    region: summarizeVocGroup(rows, priorRows, row => row.region || 'Tanpa Region'),
    site: unitRows.slice(0, 20),
  };
  const positiveExamples = items
    .filter(i => i.sentiment === 'positive' && (i.constructive || i.highlight))
    .sort((a, b) => (b.avgScore ?? 0) - (a.avgScore ?? 0) || b.date.localeCompare(a.date))
    .slice(0, 4);
  const negativeExamples = items
    .filter(i => i.sentiment === 'negative' && (i.constructive || i.comment))
    .sort((a, b) => (a.avgScore ?? 5) - (b.avgScore ?? 5) || b.date.localeCompare(a.date))
    .slice(0, 4);
  return {
    responses: rows.length,
    onlineResponses: rows.filter(row => row.method === 'Online').length,
    offlineResponses: rows.filter(row => row.method === 'Offline').length,
    averages: {
      material: meanOf(rows, 'materialScore'),
      speaker: meanOf(rows, 'speakerScore'),
      usefulness: meanOf(rows, 'usefulnessScore'),
      overall: meanOf(rows, 'avgScore'),
    },
    priorResponses: priorRows.length,
    priorOverall: meanOf(priorRows, 'avgScore'),
    priorSentiment: {
      positive: priorRows.filter(row => classifyVocSentiment(row) === 'positive').length,
      neutral: priorRows.filter(row => classifyVocSentiment(row) === 'neutral').length,
      negative: priorRows.filter(row => classifyVocSentiment(row) === 'negative').length,
    },
    sentiment,
    starDistribution,
    topUnits,
    bottomUnits,
    byLevel,
    positiveExamples,
    negativeExamples,
    topics,
    items: items.slice(0, 80),
  };
}

function details(rows) {
  const groups = groupBy(rows, row => JSON.stringify([
    row.date, row.batch, row.material, row.title, row.method, row.function, row.region, row.unit, row.channel, location(row).key,
  ]));
  return [...groups.values()].map(matches => {
    const {date, batch, material, title, method, function: role, region, unit, channel} = matches[0];
    const place = location(matches[0]);
    return {date, batch, material, title, method, function: role, region, unit, place: place.key,
      placeLabel: place.label, channel: channel || place.channel, attendance: matches.length};
  }).sort((a,b) => a.date.localeCompare(b.date) || collator.compare(a.method,b.method) ||
    collator.compare(a.material,b.material) || collator.compare(a.batch,b.batch));
}

export function hardSkillReport(data, query) {
  const from = query.get('from');
  const to = query.get('to');
  if (!isDay(from) || !isDay(to) || from > to) return null;

  const rows = data.hardSkill || [];
  const reportArea = reportAreaFilter(query);
  const method = query.get('method');
  const material = keyOf(query.get('material'));
  const place = query.get('place');
  const selectedPeriod = row => row.date >= from && row.date <= to;
  const scope = rows.filter(reportLocationFilter(query, reportArea));
  const filtered = scope.filter(row =>
    (!method || row.method === method) &&
    (!material || material === keyOf(row.material)) &&
    (!place || place === location(row).key));
  const current = filtered.filter(selectedPeriod);
  const periodRows = scope.filter(selectedPeriod);
  const allMonths = new Set(rows.map(monthOf));
  const byMonth = groupBy(filtered, monthOf);
  const currentMonths = groupBy(current, monthOf);
  const months = monthsBetween(from, to);
  const monthly = months.map(key => timelineBucket(key, currentMonths.get(key) || []));
  const daily = [...groupBy(current, row => row.date)].sort(([a],[b]) => a.localeCompare(b))
    .map(([key, members]) => timelineBucket(key, members));
  const comparisons = Object.fromEntries(monthly.map(bucket => {
    const prior = previousMonth(bucket.key);
    return [bucket.key, {
      current: allMonths.has(bucket.key) ? bucket : null,
      previous: allMonths.has(prior) ? timelineBucket(prior, byMonth.get(prior) || []) : null,
    }];
  }));
  const methods = methodBreakdown(current);
  const priorMonth = months.length === 1 ? previousMonth(months[0]) : null;
  const priorRows = byMonth.get(priorMonth) || [];
  const hasPriorMonth = allMonths.has(priorMonth);
  const groups = [...groupBy(current, row => location(row).key).values()]
    .map(members => ({...location(members[0]), attendance: members.length}))
    .sort((a,b) => collator.compare(a.channel,b.channel) || collator.compare(a.label,b.label));
  const mobileTicketThrough = months.map(month => data.mobileTicketDates?.[month]).filter(day => {
    if (!day) return false;
    const lastOfMonth = new Date(day + 'T00:00:00Z');
    lastOfMonth.setUTCMonth(lastOfMonth.getUTCMonth()+1,0);
    return day < lastOfMonth.toISOString().slice(0,10);
  }).at(-1) || null;

  const options = {
    methods: [...new Set(periodRows.map(row => row.method).filter(Boolean))].sort(collator.compare),
    materials: [...new Set(periodRows.map(row => row.material).filter(Boolean))].sort(collator.compare),
    places: [...new Map(periodRows.map(location).map(choice => [choice.key, choice])).values()]
      .sort((a,b) => collator.compare(a.channel,b.channel) || collator.compare(a.label,b.label)),
  };
  const vocSource = (data.voc || [])
    .filter(reportLocationFilter(query, reportArea))
    .filter(row => (!method || row.method === method) && (!material || material === keyOf(row.program)));
  const vocCurrent = vocSource.filter(selectedPeriod);
  const vocPrior = hasPriorMonth ? vocSource.filter(row => monthOf(row) === priorMonth) : [];
  const badTicket = badTicketReport(data, query, months, reportArea);
  return {
    months: [...allMonths].sort(),
    options,
    totals: {...participation(current), online:methods.Online.attendance, offline:methods.Offline.attendance},
    methods,
    priorParticipation:hasPriorMonth ?
      {totals:participation(priorRows), methods:methodBreakdown(priorRows)} : null,
    dates: dates(current),
    periodDates: dates(periodRows),
    series: series.filter(item => item.key !== 'other' || monthly.some(bucket => bucket.bySeries.other)),
    timeline: {months: monthly, days: daily},
    comparisons,
    groups,
    trainingBreakdowns:trainingBreakdowns(current),
    priorTrainingBreakdowns:hasPriorMonth ? trainingBreakdowns(priorRows) : null,
    details: details(current),
    evaluation: evaluation(current),
    badTicketEvaluation: evaluation(current.filter(row => keyOf(row.material) === 'badticket')),
    badTicketEvaluationByChannel: ['GraPARI','Call Center','E-Care']
      .filter(channel => !query.get('channel') || query.get('channel') === channel)
      .map(channel => {
        const members = current.filter(row => row.channel === channel && keyOf(row.material) === 'badticket');
        return {channel, attendance:members.length, participants:new Set(members.map(row => row.id)).size, ...evaluation(members)};
      }),
    trainingImpact: trainingImpactReport(data, query, reportArea, from, to),
    voc: vocSummary(vocCurrent, vocPrior),
    badTickets:badTicket.tickets,
    badTicketAgentRanking:badTicket.agentRanking,
    mobileTicketThrough,
    ...(!query.get('channel') || query.get('channel') === 'GraPARI' ? {performanceAnalytics:nationalPerformance(data,query,months,reportArea)} : {}),
  };
}
