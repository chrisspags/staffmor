import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_TEAM_MEMORY_DIR = '';
export const PAPERCUT_MAX = 400;
export const ALLOWED_LAND_INTO = new Set(['skill', 'tool', 'rule', 'test', 'fix']);

const STOP = new Set(
  'a an the to of in on for and or but is was it its it\'s this that with by at as be got get gets i we my our no not'.split(' ')
);

export const SECRET_PATTERNS = [
  ['sk_live_/sk_test_', /sk_(?:live|test)_\w/],
  ['ghp_', /\bghp_\w/],
  ['github_pat_', /github_pat_\w/],
  ['xox', /\bxox[a-z]-\w/],
  ['private-key block', /PRIVATE[ ]KEY/],
  ['Bearer token', /Bearer\s+[A-Za-z0-9._~+/=-]{20,}/],
  ['nfp_', /\bnfp_[A-Za-z0-9]{20,}/],
  ['dop_v1_', /\bdop_v1_[a-f0-9]{20,}/],
  ['sk-ant-/sk-proj-', /\bsk-(?:ant|proj)-[A-Za-z0-9_-]{20,}/],
  ['rk_live_/rk_test_', /\brk_(?:live|test)_\w/],
  ['whsec_', /\bwhsec_\w{10,}/],
  ['AKIA', /\bAKIA[0-9A-Z]{16}\b/],
];

export function secretHit(text) {
  const clean = String(text || '').replace(/\x00/g, '');
  for (const [label, rx] of SECRET_PATTERNS) {
    if (rx.test(clean)) return label;
  }
  return null;
}

export function slug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function papercutSummary(text) {
  const words = (String(text || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => !STOP.has(w));
  return words.slice(0, 6).join('-').slice(0, 60).replace(/^-+|-+$/g, '') || 'unspecified';
}

export function localTimestampMicros(date = new Date()) {
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const micros = String(date.getMilliseconds() * 1000 + Math.floor(Math.random() * 1000)).padStart(6, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${micros}`;
}

export function resolveTeamMemoryDir(override) {
  return override || process.env.STAFFMOR_TEAM_MEMORY_DIR || DEFAULT_TEAM_MEMORY_DIR;
}

async function readJsonlAsync(filePath) {
  let raw;
  try {
    raw = await fsp.readFile(filePath, 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === 'object') out.push(obj);
    } catch {
    }
  }
  return out;
}

async function appendJsonlAsync(filePath, record) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.appendFile(filePath, JSON.stringify(record) + '\n', 'utf8');
}

function validateField(name, value, { required = false } = {}) {
  const str = typeof value === 'string' ? value.trim() : '';
  if (required && !str) {
    const err = new Error(`Field "${name}" is required.`);
    err.status = 400;
    err.code = 'INVALID_PAPERCUT';
    throw err;
  }
  if (str.length > PAPERCUT_MAX) {
    const err = new Error(`Field "${name}" is ${str.length} characters; max is ${PAPERCUT_MAX} (say what happened, never paste prompts, files, or output).`);
    err.status = 400;
    err.code = 'PAPERCUT_TOO_LONG';
    throw err;
  }
  const hit = secretHit(str);
  if (hit) {
    const err = new Error(`Refused: "${name}" holds a credential-like string (${hit}). Nothing was recorded.`);
    err.status = 400;
    err.code = 'PAPERCUT_SECRET';
    throw err;
  }
  return str;
}

export async function readPapercuts({ memoryDir, tool = null } = {}) {
  const root = resolveTeamMemoryDir(memoryDir);
  const available = Boolean(root) && fs.existsSync(root);
  const recordsDir = root ? path.join(root, 'records') : '';
  const [reports, allLandings] = available
    ? await Promise.all([
        readJsonlAsync(path.join(recordsDir, 'papercuts.jsonl')),
        readJsonlAsync(path.join(recordsDir, 'landings.jsonl')),
      ])
    : [[], []];

  const landedByKey = new Map();
  const latestLandingObj = new Map();
  const papercutLandings = [];
  for (const l of allLandings) {
    if (typeof l.key === 'string' && l.key.includes('/')) {
      papercutLandings.push(l);
      const prev = landedByKey.get(l.key) || '';
      if ((l.ts || '') >= prev) {
        landedByKey.set(l.key, l.ts || '');
        latestLandingObj.set(l.key, l);
      }
    }
  }

  const toolFilter = tool ? slug(tool) : '';
  const grouped = new Map();
  const allKeys = new Set();
  const allTools = new Set();

  for (const r of reports) {
    if (!r || typeof r.key !== 'string' || !r.key) continue;
    allKeys.add(r.key);
    const rTool = slug(r.tool || r.key.split('/')[0]);
    if (rTool) allTools.add(rTool);
    const landedTs = landedByKey.get(r.key) || '';
    if ((r.ts || '') <= landedTs) continue;
    if (toolFilter && rTool !== toolFilter) continue;
    if (!grouped.has(rTool)) grouped.set(rTool, new Map());
    const byKey = grouped.get(rTool);
    if (!byKey.has(r.key)) byKey.set(r.key, []);
    byKey.get(r.key).push(r);
  }

  const tools = [];
  let openCount = 0;
  let dueToLandCount = 0;

  for (const [tName, keyMap] of grouped.entries()) {
    const items = [];
    for (const [key, list] of keyMap.entries()) {
      const sorted = [...list].sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || '')));
      const latest = sorted[sorted.length - 1];
      const first = sorted[0];
      const seats = [...new Set(sorted.map((x) => String(x.seat || '').trim()).filter(Boolean))];
      const fixes = [...new Set(sorted.map((x) => String(x.fix || '').trim()).filter(Boolean))];
      const prevLanding = latestLandingObj.get(key) || null;
      const dueToLand = sorted.length >= 2 || Boolean(prevLanding);
      openCount++;
      if (dueToLand) dueToLandCount++;
      items.push({
        key,
        tool: tName,
        hits: sorted.length,
        dueToLand,
        reopened: Boolean(prevLanding),
        lastLanding: prevLanding ? { ts: prevLanding.ts, into: prevLanding.into, ref: prevLanding.ref, by: prevLanding.by } : null,
        firstTs: first.ts || '',
        lastTs: latest.ts || '',
        seats,
        tried: latest.tried || '',
        expected: latest.expected || '',
        got: latest.got || '',
        fixes,
        reports: sorted.map((x) => ({
          ts: x.ts || '',
          seat: x.seat || '',
          tried: x.tried || '',
          expected: x.expected || '',
          got: x.got || '',
          fix: x.fix || '',
        })),
      });
    }
    items.sort((a, b) => b.hits - a.hits || b.lastTs.localeCompare(a.lastTs));
    const totalReports = items.reduce((acc, it) => acc + it.hits, 0);
    const lastTs = items.reduce((acc, it) => (it.lastTs > acc ? it.lastTs : acc), '');
    const seats = [...new Set(items.flatMap((it) => it.seats))];
    tools.push({
      tool: tName,
      totalReports,
      openCount: items.length,
      dueCount: items.filter((it) => it.dueToLand).length,
      lastTs,
      seats,
      items,
    });
  }

  tools.sort((a, b) => b.totalReports - a.totalReports || b.lastTs.localeCompare(a.lastTs));

  const recentLandings = [...papercutLandings]
    .sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')))
    .slice(0, 20)
    .map((l) => ({
      key: l.key,
      tool: slug(String(l.key).split('/')[0]),
      ts: l.ts || '',
      into: l.into || '',
      ref: l.ref || '',
      by: l.by || '',
    }));

  return {
    available,
    store: '1124PC',
    summary: {
      totalReports: reports.length,
      uniqueKeys: allKeys.size,
      toolsCount: allTools.size,
      openCount,
      dueToLandCount,
      landedCount: papercutLandings.length,
    },
    tools,
    recentLandings,
  };
}

export async function recordPapercut({ memoryDir, seat, tool, tried, expected, got, fix = '', summary = '', nowDate = null } = {}) {
  const root = resolveTeamMemoryDir(memoryDir);
  if (!root) {
    const err = new Error('Team memory directory is not configured (set STAFFMOR_TEAM_MEMORY_DIR).');
    err.status = 503;
    err.code = 'TEAM_MEMORY_UNCONFIGURED';
    throw err;
  }
  const recordsDir = path.join(root, 'records');
  const cleanSeat = validateField('seat', seat || 'owner', { required: true });
  const rawTool = validateField('tool', tool, { required: true });
  const cleanTried = validateField('tried', tried, { required: true });
  const cleanExpected = validateField('expected', expected, { required: true });
  const cleanGot = validateField('got', got, { required: true });
  const cleanFix = validateField('fix', fix || '', { required: false });
  const cleanSummary = validateField('summary', summary || '', { required: false });

  const toolSlug = slug(rawTool);
  if (!toolSlug) {
    const err = new Error('Field "tool" must contain letters or digits.');
    err.status = 400;
    err.code = 'INVALID_PAPERCUT';
    throw err;
  }

  const sumSlug = cleanSummary && slug(cleanSummary) ? slug(cleanSummary).slice(0, 60).replace(/^-+|-+$/g, '') : papercutSummary(cleanGot);
  const key = `${toolSlug}/${sumSlug}`;
  const ts = localTimestampMicros(nowDate || new Date());
  const record = {
    ts,
    kind: 'papercut',
    seat: cleanSeat,
    tool: toolSlug,
    key,
    tried: cleanTried,
    expected: cleanExpected,
    got: cleanGot,
    fix: cleanFix,
  };

  await appendJsonlAsync(path.join(recordsDir, 'papercuts.jsonl'), record);

  const [reports, landings] = await Promise.all([
    readJsonlAsync(path.join(recordsDir, 'papercuts.jsonl')),
    readJsonlAsync(path.join(recordsDir, 'landings.jsonl')),
  ]);
  const prevLandings = landings.filter((l) => l.key === key);
  const lastLanding = prevLandings.length ? prevLandings[prevLandings.length - 1] : null;
  const since = lastLanding ? lastLanding.ts || '' : '';
  const hits = reports.filter((r) => r.key === key && String(r.ts || '') > since).length;
  const reopened = Boolean(lastLanding);
  const dueToLand = hits >= 2 || reopened;

  let message;
  if (reopened) {
    message = `Recorded. Papercut '${key}' was already landed (${lastLanding.into}: ${lastLanding.ref}) and happened again — reopened.`;
  } else if (hits >= 2) {
    message = `Recorded. Papercut '${key}' has now been hit ${hits} times — due to land in the tool, a skill, or a test.`;
  } else {
    message = `Recorded. First time for papercut '${key}'.`;
  }

  return { record, key, hits, dueToLand, reopened, lastLanding, message };
}

export async function landPapercut({ memoryDir, key, into, ref, by = 'owner', nowDate = null } = {}) {
  const root = resolveTeamMemoryDir(memoryDir);
  if (!root) {
    const err = new Error('Team memory directory is not configured (set STAFFMOR_TEAM_MEMORY_DIR).');
    err.status = 503;
    err.code = 'TEAM_MEMORY_UNCONFIGURED';
    throw err;
  }
  const recordsDir = path.join(root, 'records');
  const cleanKey = validateField('key', key, { required: true });
  if (!cleanKey.includes('/')) {
    const err = new Error('Papercut key must have the form <tool>/<summary>.');
    err.status = 400;
    err.code = 'INVALID_PAPERCUT_KEY';
    throw err;
  }
  const cleanInto = validateField('into', into, { required: true }).toLowerCase();
  if (!ALLOWED_LAND_INTO.has(cleanInto)) {
    const err = new Error(`Field "into" must be one of: ${[...ALLOWED_LAND_INTO].join(', ')}.`);
    err.status = 400;
    err.code = 'INVALID_LAND_INTO';
    throw err;
  }
  const cleanRef = validateField('ref', ref, { required: true });
  const cleanBy = validateField('by', by || 'owner', { required: true });

  const reports = await readJsonlAsync(path.join(recordsDir, 'papercuts.jsonl'));
  if (!reports.some((r) => r && r.key === cleanKey)) {
    const err = new Error(`No papercut found with key "${cleanKey}".`);
    err.status = 404;
    err.code = 'PAPERCUT_NOT_FOUND';
    throw err;
  }

  const landing = {
    key: cleanKey,
    ts: localTimestampMicros(nowDate || new Date()),
    into: cleanInto,
    ref: cleanRef,
    by: cleanBy,
    retire: [],
    kind: 'papercut',
  };
  await appendJsonlAsync(path.join(recordsDir, 'landings.jsonl'), landing);
  return { landing, message: `Landed papercut '${cleanKey}' as ${cleanInto}: ${cleanRef}` };
}
