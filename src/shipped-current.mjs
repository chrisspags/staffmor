import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
export const FAST_SHIP_DIR = () => process.env.STAFFMOR_FASTSHIP_DIR || path.join(os.homedir(), '.local/share/Staffmor-release/fast-ship/queue');
const MAX_SHIP_SUMMARY_CACHE = 500;
const shipSummaryCache = new Map();
const SHIP_BOILER = [/^pins on the preview/i, /^open hand-backs not in this release/i];
export function shipAskSummary(text) {
  if (!text) return null;
  const raw = String(text).split(/\r?\n/);
  const hasList = /what changes\s*:/i.test(text) || raw.some(l => /^\s*-\s+/.test(l));
  const first = raw[0] || '';
  const fm = first.match(/^Ship .+?\(head [^)]+\)\s*:\s*(.+)$/);
  const firstRemainder = fm && !/^preview\s*:/i.test(fm[1].trim()) ? fm[1].trim() : null;
  if (!hasList && !firstRemainder) return null;
  const kept = [];
  raw.forEach((line, i) => {
    let l = line.trim(); if (!l) return;
    if (i === 0) { const m = l.match(/^Ship .+?\(head [^)]+\)\s*:\s*(.*)$/); if (m) { l = m[1].trim(); if (!l) return; } else if (/^Ship .+?\(head [^)]+\)/.test(l)) return; }
    if (SHIP_BOILER.some(r => r.test(l))) return;
    l = l.replace(/Preview:\s*https?:\/\/\S+\.?/gi, '').trim();
    l = l.replace(/Default:.*$/i, '').replace(/Approve\s*=.*$/i, '').trim();
    l = l.replace(/^Ship [^?\n]+\?\s*/, '').trim(); if (!l) return;
    if (/^preview\s*:/i.test(l) || /^approve\s*=/i.test(l)) return;
    l = l.replace(/^what changes\s*:\s*/i, '').trim(); if (!l) return;
    kept.push(l);
  });
  return kept.length ? kept.join('\n') : null;
}
const shipFirstSentence = s => { const x = String(s).trim(); const m = x.match(/^[\s\S]*?[.!?](?=\s|$)/); return (m ? m[0] : x).trim(); };
const SHIP_BOOKKEEPING = [/^content \S+ over \S+/, /^carry \S+ over /];
const shipIsBookkeeping = s => SHIP_BOOKKEEPING.some(r => r.test(s)) || s.replace(/\.$/, '').endsWith('build stamps from the page (fast-ship)');
const execFileAsync = (file, args, opts) => new Promise((resolve, reject) => execFile(file, args, opts, (e, stdout) => e ? reject(e) : resolve(stdout)));
async function mapLimit(list, limit, fn) { const out = new Array(list.length); let i = 0; await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => { while (i < list.length) { const at = i++; out[at] = await fn(list[at], at); } })); return out; }
export async function shipCommitSummaryAsync(dir, id, { execGit = execFileAsync } = {}) {
  let d; try { d = JSON.parse(await fs.promises.readFile(path.join(dir, id + '.json'), 'utf8')); } catch { return null; }
  const repo = d && d.repo, head = d && d.head, live = (d && d.pre && d.pre.live_commit) || (d && d.base);
  if (!repo || !head || !live) return null;
  try {
    const out = await execGit('git', ['-C', String(repo), 'log', '--format=%s', String(live) + '..' + String(head)], { encoding: 'utf8', timeout: 3000 });
    const subs = String(out).split('\n').map(s => s.trim()).filter(s => s && !/^merge\b/i.test(s) && !shipIsBookkeeping(s)).slice(0, 6).map(shipFirstSentence).filter(Boolean);
    return subs.length ? subs.join('\n') : null;
  } catch (e) { console.error('shipped summary git failed for ' + id + ': ' + String((e && e.stderr) || (e && e.message) || e).trim().split('\n')[0]); return null; }
}
export async function resolveShipSummaryAsync(dir, id, line, opts = {}) {
  if (shipSummaryCache.has(id)) return shipSummaryCache.get(id);
  let summary = null;
  try { summary = shipAskSummary(JSON.parse(await fs.promises.readFile(path.join(dir, id + '.ask.json'), 'utf8')).text); } catch {   }
  if (!summary) summary = await shipCommitSummaryAsync(dir, id, opts);
  if (!summary && line) summary = String(line);
  shipSummaryCache.set(id, summary);
  if (shipSummaryCache.size > MAX_SHIP_SUMMARY_CACHE) shipSummaryCache.delete(shipSummaryCache.keys().next().value);
  return summary;
}
export async function readFastShipQueueAsync(dir = FAST_SHIP_DIR(), opts = {}) {
  let names = [];
  try { names = await fs.promises.readdir(dir); } catch (e) { if (opts.strict) throw e; return []; }
  const files = names.filter(n => n.endsWith('.result.json'));
  const rows = await mapLimit(files, 2, async (name) => {
    try {
      const d = JSON.parse(await fs.promises.readFile(path.join(dir, name), 'utf8'));
      if (d && d.state === 'shipped') { const id = d.id || name.replace(/\.result\.json$/, ''); return { id, version: d.version || null, sport: d.sport || null, at: d.at || d.shippedAt || null, deployId: d.deploy_id || null, head: d.head || null, summary: await resolveShipSummaryAsync(dir, id, d.line, opts) }; }
    } catch {   }
    return null;
  });
  return rows.filter(Boolean);
}
export function approvedShipItems(rows = []) {
  return (rows || []).filter(r => r && (r.clearedBy === 'owner-approve' || r.cleared_by === 'owner-approve') && (r.kind === 'ask' || r.kind == null)).map(r => {
    const text = String(r.text || r.body || '');
    const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const title = lines[0] || 'Approved ask';
    const rest = lines.slice(1).join('\n');
    const when = r.clearedAt || r.cleared_at || null;
    const attachments = Array.isArray(r.attachments) && r.attachments.length ? r.attachments : undefined;
    const speakerSeatId = r.speakerSeatId || r.speaker_seat_id || null;
    return {
      id: 'approve:' + (r.id || title),
      itemId: r.id || null,
      what: title,
      when,
      createdAt: r.createdAt || r.created_at || null,
      approvedAt: when,
      by: r.speaker || r.seatName || r.by || 'Staffmor',
      ...(speakerSeatId ? { speakerSeatId } : {}),
      source: 'approve',
      summary: rest || null,
      title,
      ...(attachments ? { attachments } : {}),
    };
  });
}
export function buildShipped({ doneTasks = [], fastShip = [], priorityWork = [], ownerItems = [], approved = [] } = {}) {
  const items = [];
  for (const r of fastShip) items.push({ id: 'ship:' + r.id, what: (r.sport ? r.sport + ' ' : '') + (r.version || r.id), when: r.at, by: 'Release', liveBuild: r.deployId || r.head || null, source: 'fast-ship', summary: r.summary || null });
  for (const a of [...approvedShipItems(ownerItems), ...approvedShipItems(approved)]) items.push(a);
  for (const t of doneTasks) items.push({ id: 'task:' + t.id, what: t.title || 'Finished task', when: t.completedAt, by: t.assigneeName || 'Staffmor', liveBuild: null, source: 'office-task' });
  for (const p of priorityWork) if (p.status === 'shipped') items.push({ id: 'priority:' + p.id, what: p.title, when: p.updatedAt || p.createdAt, by: p.seatName || 'Staffmor', liveBuild: null, source: 'priority' });
  const seen = new Set();
  return items
    .filter(i => i.when && Number.isFinite(Date.parse(i.when)) && !seen.has(i.id) && seen.add(i.id))
    .sort((a, b) => Date.parse(b.when) - Date.parse(a.when) || ((b.source === 'approve' ? 1 : 0) - (a.source === 'approve' ? 1 : 0)));
}
export function createShippedBuilder({ dir = FAST_SHIP_DIR(), cacheFile = path.join(dir, '.shipped-cache.json'), loadExtra = async () => ({}), extraStamp = null, execGit } = {}) {
  let items = [], fastItems = null, fullDone = false, building = null, extraBusy = null, timer = null, cacheLoaded = null, lastStamp = Symbol('none'), again = false;
  const order = (a, b) => Date.parse(b.when) - Date.parse(a.when) || ((b.source === 'approve' ? 1 : 0) - (a.source === 'approve' ? 1 : 0));
  const compose = (extra) => { const seen = new Set(); return [...(fastItems || []), ...buildShipped({ ...extra, fastShip: [] })].filter(i => i && i.when && Number.isFinite(Date.parse(i.when)) && !seen.has(i.id) && seen.add(i.id)).sort(order); };
  async function loadCache() { if (!cacheLoaded) cacheLoaded = (async () => { try { const cached = JSON.parse(await fs.promises.readFile(cacheFile, 'utf8')); if (Array.isArray(cached.items)) { if (fastItems === null) fastItems = cached.items.filter(i => i && i.source === 'fast-ship'); if (!items.length) items = cached.items; } } catch {   } })(); return cacheLoaded; }
  async function refreshExtra() {
    if (extraBusy) return extraBusy;
    extraBusy = (async () => { const stamp = extraStamp ? extraStamp() : null; let extra; try { extra = await loadExtra(); } catch (e) { console.error('shipped: approvals read failed (' + (e && e.message) + '); kept the last list and will read again'); return items; } items = compose(extra); lastStamp = stamp; return items; })().finally(() => { extraBusy = null; });
    return extraBusy;
  }
  async function refresh() {
    if (building) { again = true; return building; }
    building = (async () => {
      let queue;
      try { queue = await readFastShipQueueAsync(dir, { execGit, strict: true }); }
      catch (e) { console.error('shipped: release folder ' + dir + ' not read (' + (e && e.message) + '); kept the last list and its cache'); fullDone = true; return items; }
      fastItems = buildShipped({ fastShip: queue || [] });
      if (extraBusy) await extraBusy.catch(() => {});
      await refreshExtra();
      fullDone = true;
      try { await fs.promises.writeFile(cacheFile, JSON.stringify({ at: new Date().toISOString(), items }), { mode: 0o600 }); } catch {   }
      return items;
    })().finally(() => { building = null; if (again) { again = false; refresh().catch(() => {}); } });
    return building;
  }
  const stale = () => !extraStamp || extraStamp() !== lastStamp;
  async function current() {
    await loadCache();
    if (!building && !fullDone) refresh().catch(() => {});
    if (fastItems === null && building) { let t; await Promise.race([building.catch(() => {}), new Promise(r => { t = setTimeout(r, 1500); t.unref?.(); })]); clearTimeout(t); }
    if (stale()) await refreshExtra();
    return items;
  }
  const cacheName = path.basename(cacheFile);
  return {
    get() { loadCache().then(() => { if (!building && !fullDone) refresh().catch(() => {}); if (stale()) refreshExtra().catch(() => {}); }); return items; },
    current,
    async start() { await loadCache(); refresh().catch(() => {}); this.watch(); return items; },
    refresh,
    schedule() { if (timer) return; timer = setTimeout(() => { timer = null; refresh().catch(() => {}); }, 250); timer.unref?.(); },
    watch() { try { const w = fs.watch(dir, (_event, name) => { if (name && (String(name) === cacheName || String(name).startsWith('.'))) return; this.schedule(); }); w.on?.('error', () => {}); w.unref?.(); return w; } catch { return null; } },
  };
}
