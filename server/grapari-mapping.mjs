// Read only the latest complete GraPARI mapping snapshot. Keep the service key server-side.
export async function getGrapariMapping(cfg, fetcher = fetch) {
  const headers = { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` };
  const read = async query => {
    const response = await fetcher(`${cfg.url}/rest/v1/unit_mapping_snapshots?${query}`, {
      headers,
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error(`GraPARI mapping unavailable: ${response.status}`);
    return response.json();
  };
  const latest = await read('select=snapshot_date&ctp=eq.GraPARI&order=snapshot_date.desc&limit=1');
  const snapshotDate = latest[0]?.snapshot_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate || '')) throw new Error('GraPARI mapping snapshot is empty');
  const query = new URLSearchParams({
    select: 'snapshot_date,unit_id_siad,unit_name,area,regional',
    snapshot_date: `eq.${snapshotDate}`,
    ctp: 'eq.GraPARI',
    order: 'unit_id_siad.asc',
    limit: '1000'
  });
  const rows = await read(query.toString());
  const ids = new Set();
  for (const row of rows) {
    if (row.snapshot_date !== snapshotDate || !row.unit_id_siad || !row.unit_name || !row.area || !row.regional || ids.has(row.unit_id_siad)) {
      throw new Error('GraPARI mapping snapshot has invalid or duplicate units');
    }
    ids.add(row.unit_id_siad);
  }
  if (!rows.length || rows.length >= 1000) throw new Error('GraPARI mapping snapshot is empty or exceeds one page');
  return { snapshotDate, units: rows.map(row => ({
    id: row.unit_id_siad,
    unit: row.unit_name,
    area: row.area,
    region: row.regional
  })) };
}
