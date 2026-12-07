export function hearerSetting(store) {
  try {
    const v = store.db.prepare("SELECT v FROM quiet_meta WHERE k = 'hearers'").get()?.v;
    if (!v) return [];
    const ids = JSON.parse(v);
    if (!Array.isArray(ids)) return [];
    return [...new Set(ids.filter((x) => typeof x === 'string'))];
  } catch { return []; }
}
export function firstHearers(store, seatId) {
  const setting = hearerSetting(store).filter((id) => store.seat(id)?.enabled);
  if (setting.length) return setting;
  const seen = new Set();
  let seat = seatId ? store.seat(seatId) : null;
  while (seat && seat.reportsTo && !seen.has(seat.reportsTo)) {
    seen.add(seat.reportsTo);
    const mgr = store.seat(seat.reportsTo);
    if (mgr && mgr.enabled) return [mgr.id];
    seat = mgr;
  }
  return [];
}
export function teamHearers(store) {
  const setting = hearerSetting(store).filter((id) => store.seat(id)?.enabled);
  if (setting.length) return setting;
  const out = [];
  try {
    for (const r of store.db.prepare('SELECT DISTINCT reports_to AS id FROM seats WHERE reports_to IS NOT NULL AND enabled = 1').all()) {
      if (r.id && store.seat(r.id)?.enabled && !out.includes(r.id)) out.push(r.id);
    }
  } catch {   }
  return out;
}
export function hearerNames(store, ids) {
  return (ids || []).map((id) => store.seat(id)?.name || null).filter(Boolean);
}
export function nameList(names) {
  const n = (names || []).filter(Boolean);
  return n.length <= 1 ? (n[0] || '') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
}
export function hearerLead(store, ids) {
  const names = hearerNames(store, ids);
  return names.length ? names.join(', ') + ': ' : '';
}
