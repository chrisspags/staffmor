import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { orderTitle } from './team-usage.mjs';
import { PROJECTORS, collapseLabel } from './turn-frame.mjs';
import { stepRowText } from './step-target.mjs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const MINI = process.env.STAFFMOR_CLIS_MINI || '';
const RUNNER = process.env.STAFFMOR_CLIS_RUNNER || process.env.STAFFMOR_RUNNER_DIR || '';
const SEATS = ['code', 'primary', 'data', 'design', 'growth'];
const CODEX_SLOTS = ['codex1', 'codex2'];
const STALL_MIN = 20;
const DAY = 24 * 3600 * 1000;
const SESS = process.env.STAFFMOR_CLIS_MUSE_SESS || path.join(os.homedir(), '.local/share/customcli/sessions');

function customcliSessions(t) {
  const out = [];
  for (const back of [0, 1]) {
    const d = new Date(t - back * DAY), dir = path.join(SESS, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
    for (const n of list(dir)) {
      const f = path.join(dir, n, 'session.jsonl'); let born = 0, head = '';
      try { const st = fs.statSync(f); born = st.birthtimeMs || st.mtimeMs; const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(65536); const k = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd); head = b.toString('utf8', 0, k); } catch { continue; }
      out.push({ file: f, born, ws: (/"workspace_root":"([^"]+)"/.exec(head) || [])[1] || '', head });
    }
  }
  return out;
}

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const list = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const iso = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
const run = (cmd, args, ms = 8000) => new Promise((res) => { try { execFile(cmd, args, { timeout: ms, maxBuffer: 8 << 20 }, (e, out, err) => res({ ok: !e, out: String(out || ''), err: String(err || (e && e.message) || '') })); } catch (e) { res({ ok: false, out: '', err: String(e && e.message || e) }); } });

function tailOf(file, bytes = 16384) {
  let fd;
  try {
    fd = fs.openSync(file, 'r'); const size = fs.fstatSync(fd).size, n = Math.min(size, bytes), b = Buffer.alloc(n);
    fs.readSync(fd, b, 0, n, size - n);
    const lines = b.toString('utf8').split('\n'); if (size > n) lines.shift();
    return lines;
  } catch { return []; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}
function readable(lines) {
  const out = [];
  for (const l of lines) {
    const t = l.trim(); if (!t) continue;
    if (t[0] !== '{') { out.push(t); continue; }
    try {
      const j = JSON.parse(t), parts = [];
      const walk = (v, k) => { if (typeof v === 'string') { if (['text', 'result', 'response', 'content', 'message'].includes(k) && v.trim()) parts.push(v.trim()); } else if (v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) walk(vv, Array.isArray(v) ? k : kk); };
      walk(j, ''); for (const p of parts) out.push(...p.split('\n').map((x) => x.trim()).filter(Boolean));
    } catch { out.push(t); }
  }
  return out;
}
const clip = (s, n = 240) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const etimeMs = (e) => { const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(String(e).trim()); return m ? ((+(m[1] || 0) * 24 + +(m[2] || 0)) * 60 + +m[3]) * 60000 + +m[4] * 1000 : 0; };
function field(order, name) {
  const t = (read(order) || '').split('\n').slice(0, 12); const re = new RegExp('^' + name + ':\\s*(.*)$', 'i');
  for (const l of t) { const m = re.exec(l.replace(/\r$/, '')); if (m) return m[1].trim(); } return '';
}
function handbacks(lane) {
  if (!lane) return [];
  const dir = path.join(lane, 'out');
  return list(dir).filter((n) => /^HANDOFF.*\.md$/.test(n)).map((n) => ({ n, f: path.join(dir, n), ms: mtime(path.join(dir, n)) })).sort((a, b) => b.ms - a.ms).map(({ n, f, ms }) => {
    const lines = (read(f) || '').split('\n'); const r = lines.find((l) => /^\W*RESULT:/.test(l)) || lines.find((l) => l.trim()) || '';
    return { name: n, at: iso(ms), result: clip(r.replace(/^[#>*\s]+/, ''), 300), file: f };
  });
}
const labelFile = (label) => label.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 120) + '.json';
const idOf = (label) => labelFile(label).slice(0, -5);

export function clisReader({ mini = MINI, runner = RUNNER, now = () => Date.now() } = {}) {
  const tools = mini ? path.join(mini, 'staffmor-tools') : '';
  const bouncerDir = mini ? path.join(mini, 'bouncer') : '';
  const queueDir = mini ? path.join(mini, 'seat-queue') : '';
  let cache = null, cacheAt = 0, pending = null;
  const MAX_MEMO = 250;
  const memo = new Map(), orderMemo = new Map();
  const orderField = (order, name) => {
    if (!order) return '';
    let o = orderMemo.get(order);
    if (!o) {
      o = {};
      orderMemo.set(order, o);
      if (orderMemo.size > MAX_MEMO) orderMemo.delete(orderMemo.keys().next().value);
    }
    if (!(name in o)) o[name] = field(order, name);
    return o[name];
  };

  async function collect() {
    const t = now();
    const problems = [];
    let state = {};
    if (bouncerDir) {
      try { state = JSON.parse(read(path.join(bouncerDir, 'state.json')) || '{}'); } catch (e) { problems.push('bouncer state.json: ' + e.message); }
    }
    const guests = Object.values(state.guests || {});
    const records = tools ? list(path.join(tools, 'runs')).filter((n) => n.endsWith('.json')).map((n) => { try { return JSON.parse(read(path.join(tools, 'runs', n))); } catch { return null; } }).filter((r) => r && r.label) : [];
    const ps = await run('/bin/ps', ['-axo', 'pid=,ppid=,etime=,args=']);
    if (!ps.ok) problems.push('ps: ' + clip(ps.err, 200));
    const procs = ps.out.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: +m[1], ppid: +m[2], ms: etimeMs(m[3]), args: m[4] }));
    const byPid = new Map(procs.map((p) => [p.pid, p]));
    const cwdOf = new Map();
    const needCwd = guests.filter((g) => g.pid && !records.some((r) => r.pid === g.pid)).map((g) => g.pid);
    if (needCwd.length) {
      const l = await run('/usr/sbin/lsof', ['-a', '-d', 'cwd', '-Fn', '-p', needCwd.join(',')]);
      let pid = 0; for (const x of l.out.split('\n')) { if (x[0] === 'p') pid = +x.slice(1); else if (x[0] === 'n' && pid) cwdOf.set(pid, x.slice(1)); }
    }
    const jobs = [];
    const sessions = customcliSessions(t);
    const sessionOf = (lane, label, startMs) => sessions.filter((x) => x.ws === lane && x.born >= startMs - 5000 && (!label || x.head.includes(label))).sort((a, b) => a.born - b.born)[0] || sessions.filter((x) => x.ws === lane && x.born >= startMs - 5000).sort((a, b) => a.born - b.born)[0];
    const launched = new Map();
    if (queueDir) {
      for (const l of tailOf(path.join(queueDir, 'launches.log'), 1 << 20)) {
        const m = /LAUNCH (\S+) pid \d+ (\S+\.md) -> (.+)\/out\/launch-\S+\.log$/.exec(l); if (m) launched.set(m[1] + '/' + m[2], m[3]);
      }
    }
    let dirs = null; const workDirs = () => dirs || (dirs = mini ? list(mini) : []);
    const add = (j) => { j.id = idOf(j.label); if (!jobs.some((x) => x.id === j.id)) jobs.push(j); return j; };

    for (const p of procs) {
      let m = /(?:^|\/)run-on-seat\.sh (\S+) (.+\.md(?:\.running)?)$/.exec(p.args);
      if (m && !/runrec\.py/.test(p.args) && SEATS.concat(['api', 'personal']).includes(m[1])) {
        const seat = m[1], order = m[2], rawBase = path.basename(order), base = rawBase.replace(/\.md(?:\.running)?$/, ''), lane = path.dirname(order);
        const label = seat + '/' + base.replace(/^ORDER-/, '');
        const rec = records.find((r) => r.label === label && r.ended == null);
        const jf = runner ? list(path.join(runner, 'jobs', seat)).filter((n) => n.endsWith('-' + rawBase + '.json') || n.endsWith('-' + base + '.json') || n.endsWith('-' + base + '.md.running.json')).sort().pop() : null;
        const job = jf && runner ? path.join(runner, 'jobs', seat, jf) : null;
        const log = path.join(lane, 'out', 'launch-' + seat + '.log');
        const model = field(order, 'model') || ((read(log) || '').match(/^MODEL (\S+)/m) || [])[1] || 'claude-opus-5-5';
        add({ label, kind: 'claude', seat, model, lane, order, log, stream: job ? [job + '.last', job + '.err', job, log] : [log], pid: p.pid, startedMs: rec ? rec.started * 1000 : t - p.ms, limit: Number(field(order, 'limit')) || null, record: Boolean(rec), state: 'running' });
        continue;
      }
      m = /codex-slot\.sh (.+\.md) (codex\d) /.exec(p.args + ' ');
      if (m && !/runrec\.py/.test(p.args)) {
        const order = m[1], lane = path.dirname(order);
        add({ label: m[2] + '/' + path.basename(order, '.md').replace(/^ORDER-/, ''), kind: 'codex', seat: m[2], model: 'contributor (GPT)', lane, order, log: path.join(lane, 'out', 'launch-' + m[2] + '.log'), stream: [path.join(lane, 'out', 'launch-' + m[2] + '.log')], pid: p.pid, startedMs: t - p.ms, limit: Number(field(order, 'limit')) || null, record: false, state: 'running' });
      }
    }
    for (const r of records.filter((r) => r.ended == null)) {
      if (jobs.some((j) => j.id === idOf(r.label))) continue;
      let alive = false; try { process.kill(r.runner || r.pid, 0); alive = true; } catch (e) { alive = e && e.code === 'EPERM'; }
      if (!alive) continue;
      const kind = r.label.split('/')[0];
      add({ label: r.label, kind: ['customcli', 'gemini', 'worker'].includes(kind) ? kind : 'claude', seat: r.seat, model: r.model, lane: r.lane, order: r.order, log: r.log, stream: [r.log], pid: r.pid, startedMs: r.started * 1000, limit: r.limit, record: true, state: 'running' });
    }
    for (const g of guests) {
      const kind = String(g.label || '').split('/')[0], b = { state: g.state === 'in' ? 'in' : 'in line', cores: g.cores, mem: g.mem, usedGb: g.used_gb, why: g.state === 'in' ? '' : clip(g.why, 200), since: iso((g.since || g.arrived) * 1000) };
      const own = jobs.find((j) => j.label === g.label);
      if (own) { own.bouncer = b; continue; }
      if (['customcli', 'gemini', 'worker'].includes(kind)) {
        const lane = cwdOf.get(g.pid) || '';
        const pa = (byPid.get(g.child) || byPid.get(g.pid) || {}).args || '';
        let order = (/--prompt-file (.+?\.md)(?: --|$)/.exec(pa) || /Read (\/.+?\.md), whole/.exec(pa) || [])[1] || '';
        if (!order && lane) { const r = /Read (\S+\.md) in this folder/.exec(pa); if (r) order = path.join(lane, r[1]); }
        const short = String(g.label).slice(kind.length + 1);
        const log = lane ? path.join(lane, 'out', kind === 'customcli' ? 'customcli-run-' + short + '.log' : kind === 'gemini' ? 'gemini-run-' + short + '.log' : 'agy-stream.ndjson') : '';
        const model = kind === 'gemini' ? ((/--model (\S+)/.exec(pa) || [])[1] || 'gemini-2.5-pro') : kind === 'worker' ? 'gemini-pro-orchestrator-worker' : 'customcli';
        const sess = kind === 'customcli' && lane ? sessionOf(lane, short, (g.since || g.arrived) * 1000) : null;
        const extra = lane && kind === 'customcli' ? [path.join(lane, 'out', 'customcliwatch-' + short + '.log')].concat(sess ? [sess.file] : []) : lane && kind === 'gemini' ? [path.join(lane, 'out', 'geminiwatch-' + short + '.log')] : [];
        add({ label: g.label, kind, seat: kind, model, lane, order, log, stream: log ? [log, ...extra] : [], pid: g.pid, startedMs: (g.since || g.arrived) * 1000, limit: order ? Number(field(order, 'limit')) || null : null, record: false, state: b.state === 'in' ? 'running' : 'in line', bouncer: b });
        continue;
      }
      const parent = jobs.find((j) => j.kind === 'claude' && j.seat === kind);
      if (parent) { (parent.steps = parent.steps || []).push({ label: g.label, ...b }); continue; }
      add({ label: g.label, kind: 'step', seat: kind, model: '', lane: '', order: '', log: '', stream: [], pid: g.pid, startedMs: (g.since || g.arrived) * 1000, limit: null, record: false, state: b.state === 'in' ? 'running' : 'in line', bouncer: b });
    }
    const done = [];
    for (const r of records.filter((r) => r.ended != null && t - r.ended * 1000 < DAY)) {
      const kind = r.label.split('/')[0];
      done.push({ label: r.label, kind: ['customcli', 'gemini', 'worker'].includes(kind) ? kind : 'claude', seat: r.seat, model: r.model, lane: r.lane, order: r.order, log: r.log, stream: [r.log], startedMs: r.started * 1000, endedMs: r.ended * 1000, exit: r.exit, limit: r.limit, record: true });
    }
    if (runner) {
      for (const seat of SEATS.concat(['api'])) {
        const since = new Date(t - 2 * DAY), floor = since.getFullYear() * 10000 + (since.getMonth() + 1) * 100 + since.getDate();
        for (const n of list(path.join(runner, 'jobs', seat)).filter((x) => /^\d{8}-\d{6}-.+\.json$/.test(x) && +x.slice(0, 8) >= floor)) {
          const f = path.join(runner, 'jobs', seat, n), ms = mtime(f);
          if (t - ms > DAY || fs.existsSync(f + '.pid') && jobs.some((j) => j.kind === 'claude' && j.seat === seat && n.endsWith('-' + path.basename(j.order, '.md') + '.json'))) continue;
          const base = n.replace(/^\d{8}-\d{6}-/, '').replace(/\.json$/, ''), label = seat + '/' + base.replace(/^ORDER-/, '').replace(/\.md\.running$/, '');
          if (done.some((d) => d.label === label)) continue;
          const s = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(n);
          let res = null; try { res = JSON.parse(read(f) || 'null'); } catch {}
          if (!res && !fs.existsSync(f + '.err')) continue;
          const err = (read(f + '.err') || '').split('\n').filter((l) => /^END/.test(l)).pop() || '';
          const exit = res ? (res.is_error ? 1 : 0) : /exit (\d+)|^END-LIMIT/.test(err) ? Number((/exit (\d+)/.exec(err) || [, 124])[1]) : null;
          if (!res && exit == null) continue;
          const lane = launched.get(seat + '/' + base + '.md') || '', order = lane ? path.join(lane, base + '.md') : '';
          done.push({ label, kind: 'claude', seat, model: order ? orderField(order, 'model') || 'claude-opus-5-5' : '', lane, order, log: f + '.err', stream: [f + '.last'], startedMs: s ? new Date(+s[1], +s[2] - 1, +s[3], +s[4], +s[5], +s[6]).getTime() : null, endedMs: ms, exit, limit: null, record: false, final: res && typeof res.result === 'string' ? res.result : '' });
        }
      }
    }
    const door = bouncerDir ? tailOf(path.join(bouncerDir, 'door.log'), 3 << 20) : [];
    for (const l of door) {
      const m = /^(\S+) leave id=\S+ label="((?:customcli|gemini|worker)\/[^"]+)" how=(\S+).*? rc=(-?\d+) ran=(\d+)s/.exec(l);
      if (!m) continue;
      const end = Date.parse(m[1]); if (!(t - end < DAY)) continue;
      if (done.some((d) => d.label === m[2]) || jobs.some((j) => j.label === m[2])) continue;
      const kind = m[2].split('/')[0], short = m[2].slice(kind.length + 1), startMs = end - +m[5] * 1000;
      const sess = kind === 'customcli' ? sessions.filter((x) => x.ws && x.head.includes(short) && Math.abs(x.born - startMs) < 600000)[0] : null;
      const tag = short.replace(/^\d{4}/, '').toLowerCase(), day = (/^\d{4}/.exec(short) || [''])[0];
      const lane = sess ? sess.ws : tag ? (mini ? workDirs().filter((n) => n.toLowerCase().includes(kind) && n.toLowerCase().includes(tag) && (!day || n.includes(day))).map((n) => path.join(mini, n)).find((d) => fs.existsSync(path.join(d, 'ORDER-' + short + '.md'))) || '' : '') : '';
      const order = lane ? [path.join(lane, 'ORDER-' + short + '.md'), path.join(lane, 'ORDER.md')].find((f) => fs.existsSync(f)) || '' : '';
      done.push({ label: m[2], kind, seat: kind, model: kind === 'customcli' ? 'customcli' : kind === 'gemini' ? 'gemini-2.5-pro' : 'gemini-pro-orchestrator-worker', lane, order, log: lane ? path.join(lane, 'out', kind + '-run-' + short + '.log') : '', stream: sess ? [sess.file] : [], startedMs: startMs, endedMs: end, exit: +m[4], limit: null, record: false, how: m[3] });
    }
    for (const d of done) add({ ...d, state: d.exit === 0 ? 'done' : d.exit == null ? 'ended' : 'failed' });

    const full = new Map();
    const memoNext = new Map();
    for (const j of jobs) {
      const running = j.state === 'running' || j.state === 'in line';
      const key = j.id + '@' + j.endedMs;
      if (!running && memo.has(key)) { const m = memo.get(key); memoNext.set(key, m); full.set(j.id, { ...j, handbacks: m.handbacks }); Object.assign(j, m.fields); for (const k of ['stream', 'log', 'lane', 'order', 'startedMs', 'endedMs', 'how', 'pid', 'record']) delete j[k]; continue; }
      const hb = handbacks(j.lane);
      const mine = hb.filter((h) => !j.startedMs || Date.parse(h.at) >= j.startedMs - 60000);
      const laneOut = (j.kind === 'gemini' || j.kind === 'claude') && j.lane ? list(path.join(j.lane, 'out')).flatMap((n) => {
        const p = path.join(j.lane, 'out', n);
        const ms = mtime(p);
        return [ms, ...list(p).slice(0, 40).map((sub) => mtime(path.join(p, sub)))];
      }) : [];
      const streamMtimes = j.stream.flatMap((f) => [mtime(f), f.endsWith('.json') ? mtime(f + '.last') : 0, f.endsWith('.json') ? mtime(f + '.err') : 0]);
      const lastWrite = Math.max(0, ...streamMtimes, j.log ? mtime(j.log) : 0, j.log && j.log.endsWith('.json') ? mtime(j.log + '.last') : 0, ...mine.map((h) => Date.parse(h.at) || 0), ...laneOut);
      let final = '';
      if (!running) {
        const said = (mine[0] && /^\W*RESULT:/.test(mine[0].result) ? mine[0].result : '') || (j.final ? j.final.split('\n').map((x) => x.trim()).find((x) => /^\W*RESULT:/.test(x)) || '' : '');
        const v = /RESULT:\s*(NOT[\s_-]+(?:DONE|READY)|FAIL\w*|DONE|READY|FROZEN)\b/i.exec(said);
        if (said) j.state = !v ? 'ended' : /^(NOT|FAIL)/i.test(v[1]) ? 'failed' : 'done';
        else if (j.exit != null && j.exit !== 0) j.state = 'failed';
        else if (j.exit === 0) j.state = 'ended';
        final = said || (mine[0] ? mine[0].result : '');
        if (!final && j.final) final = j.final.split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
        if (!final) final = readable(j.stream.flatMap((f) => tailOf(f, 8192))).pop() || '';
        if (!said && j.exit != null) final = (j.exit != null ? 'exit ' + j.exit + ', ' : '') + 'no hand-back' + (final ? ': ' + final : '');
      }
      full.set(j.id, { ...j, handbacks: hb });
      j.title = j.order ? orderTitle(j.order) : '';
      j.result = mine[0] ? mine[0].result : '';
      j.final = clip(final, 300);
      j.minutes = Math.max(0, Math.round(((j.endedMs || t) - (j.startedMs || t)) / 60000));
      j.quietMin = running && lastWrite ? Math.max(0, Math.round((t - lastWrite) / 60000)) : null;
      j.stalled = running && j.state === 'running' && j.quietMin != null && j.quietMin >= STALL_MIN;
      j.startedAt = iso(j.startedMs); j.endedAt = iso(j.endedMs);
      j.steps = (j.steps || []).length ? j.steps : undefined;
      if (!running) memoNext.set(key, { handbacks: hb, fields: { state: j.state, title: j.title, result: j.result, final: j.final, minutes: j.minutes, quietMin: null, stalled: false, startedAt: j.startedAt, endedAt: j.endedAt } });
      for (const k of ['stream', 'log', 'lane', 'order', 'startedMs', 'endedMs', 'how', 'pid', 'record']) delete j[k];
    }
    memo.clear();
    let keptMemo = 0;
    for (const [k, v] of memoNext) {
      if (keptMemo++ >= MAX_MEMO) break;
      memo.set(k, v);
    }
    const rank = { running: 0, 'in line': 1, failed: 2, ended: 3, done: 4 };
    jobs.sort((a, b) => (rank[a.state] - rank[b.state]) || (a.state === 'running' || a.state === 'in line' ? Date.parse(a.startedAt) - Date.parse(b.startedAt) : Date.parse(b.endedAt) - Date.parse(a.endedAt)));

    const busySeat = (s) => jobs.find((j) => j.state === 'running' && j.seat === s && (j.kind === 'claude' || j.kind === 'codex'));
    const cliSeats = SEATS.map((s) => ({ id: s, kind: 'Claude CLI', model: 'claude-opus-5-5', job: (busySeat(s) || {}).label || null }))
      .concat(CODEX_SLOTS.map((s) => ({ id: s, kind: 'contributor slot', model: 'GPT', job: (busySeat(s) || {}).label || null })))
      .concat([{ id: 'customcli', kind: 'contributor', model: 'customcli', cap: 3 }, { id: 'gemini', kind: 'Gemini', model: 'gemini-2.5-pro' }, { id: 'worker', kind: 'contributor', model: 'gemini-pro-orchestrator-worker' }]
        .map((s) => ({ ...s, job: null, running: jobs.filter((j) => j.kind === s.id && (j.state === 'running' || j.state === 'in line')).length })));
    const q = queueDir ? (read(path.join(queueDir, 'queue.txt')) || '').split('\n').filter(Boolean).map((l) => { const [o, a] = l.split('\t'); return { order: path.basename(o), title: fs.existsSync(o) ? orderTitle(o) : path.basename(o), accounts: a || 'any' }; }) : [];
    const pr = queueDir ? (read(path.join(queueDir, 'PRIORITY')) || '').split('\n') : [];
    const pidf = queueDir ? Number(String(read(path.join(queueDir, 'dispatcher.pid')) || '').trim()) : 0;
    let dispatcher = false; if (pidf > 1) try { process.kill(pidf, 0); dispatcher = true; } catch (e) { dispatcher = e && e.code === 'EPERM'; }
    const paused = queueDir ? read(path.join(queueDir, 'PAUSED')) : null;
    const launches = queueDir ? tailOf(path.join(queueDir, 'launches.log'), 32768).filter((l) => /LAUNCH|SKIP|STOP|WARN|CODEX/.test(l)).slice(-6).map((l) => clip(l.replace(/ -> .*$/, ''), 160)) : [];
    let rules = {};
    if (bouncerDir) {
      try { rules = JSON.parse(read(path.join(bouncerDir, 'rules.json')) || '{}'); } catch (e) { problems.push('bouncer rules.json: ' + e.message); }
    }
    const nbaUntil = Number(rules.nba_first_end) * 1000;
    const st = bouncerDir ? await run('/usr/bin/python3', ['-I', path.join(bouncerDir, 'bouncer.py'), 'status']) : { ok: true, out: '', err: '' };
    if (bouncerDir && !st.ok) problems.push('bouncer.py status: ' + clip(st.err, 200));
    const room = st.out.split('\n').filter((l) => /^(room|memory):/.test(l)).map((l) => clip(l, 200));
    const today = new Date(t); const day = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    const rulings = queueDir ? (read(path.join(queueDir, 'RULINGS.md')) || '').split('\n').filter((l) => l.startsWith(day)).map((l) => { const p = l.split(' | '); return { at: (p[0] || '').slice(11), seat: p[1] || '', lane: p[2] || '', text: clip(p.slice(3).join(' | '), 400) }; }).reverse() : [];
    const how = {
      seats: cliSeats,
      queue: { waiting: q, paused: paused ? clip(paused, 120) : null, dispatcher, priority: pr[0] ? { tiers: pr[0].trim(), why: clip(((/"([^"]+)"/.exec(pr[1] || '') || [])[1]) || pr[1] || '', 200) } : null, launches,
        rules: ['One job per seat', 'Money orders before internal', pr[0] ? 'Order: ' + pr[0].trim() + ', then the rest' : 'Order: as added', 'contributor slots: no deploy, commit, Chrome, extension or review orders', 'Twin halves on different kinds of model'] },
      bouncer: { budget: '16 of 18 cores', floor: '1.0 GB free (2.5 GB when swap is 70%+)', room, inside: guests.filter((g) => g.state === 'in').length,
        line: guests.filter((g) => g.state !== 'in').map((g) => ({ label: g.label, cores: g.cores, mem: g.mem, why: clip(g.why, 200), waitMin: Math.round((t - (g.line_since || g.arrived) * 1000) / 60000) })),
        nbaFirst: nbaUntil > t ? { until: iso(nbaUntil), labels: (rules.nba_first_prefixes || []).length } : null },
      launch: [{ k: 'limit', v: '5–480 min, in the first 12 lines' }, { k: 'stop if', v: 'required' }, { k: 'customcli-not', v: 'chrome, commit, deploy, lab, review, overflow or extension' }, { k: 'foreground', v: 'Stay in session; nothing left in the background' }],
      rulings,
    };
    return { at: iso(t), jobs, how, problems, full };
  }

  async function fresh() {
    if (cache && now() - cacheAt < 5000) return cache;
    if (!pending) pending = collect().then((c) => { cache = c; cacheAt = now(); return c; }).finally(() => { pending = null; });
    return cache || pending;
  }
  return {
    async snapshot() { const c = await fresh(); return { at: c.at, jobs: c.jobs, how: c.how, problems: c.problems }; },
    async job(id) {
      const c = await fresh(); const j = c.full.get(id); if (!j) return null;
      const order = j.order ? (read(j.order) || '').split('\n').slice(0, 80).join('\n') : '';
      const hb = j.handbacks.slice(0, 4).map((h) => ({ name: h.name, at: h.at, lines: (read(h.file) || '').split('\n').filter((l) => l.trim()).slice(0, 12).map((l) => clip(l, 400)) }));
      const tail = readable(j.stream.flatMap((f) => tailOf(f, 24576))).slice(-30).map((l) => clip(l, 400));
      const projector = { claude: PROJECTORS.claude, codex: PROJECTORS.codex, customcli: PROJECTORS.customcli, gemini: PROJECTORS.agy, worker: PROJECTORS.agy }[j.kind] || null;
      let frames = projector ? projector(j.stream.flatMap((f) => tailOf(f, 1 << 18))) : [];
      if (!frames.some((f) => f.steps.length || f.narration.some((n) => n.text))) frames = [{ runtime: j.kind, key: id, at: iso(j.startedMs), narration: tail.map((text) => ({ kind: 'text', text, at: null })), steps: [], tasks: null, done: j.state !== 'running', stopped: null }];
      const f = frames[frames.length - 1];
      const card = { runtime: f.runtime, at: f.at || iso(j.startedMs), done: f.done, collapse: collapseLabel(f.steps),
        steps: f.steps.map((s) => ({ label: stepRowText(s.name, s.target), name: s.name, target: s.target || '', detail: s.detail || '', ok: s.ok, at: s.at })),
        narration: f.narration.filter((n) => n.text).slice(-5).map((n) => ({ kind: n.kind, text: clip(n.text, 400), at: n.at })),
        links: { order: j.order ? path.basename(j.order) : '', handbacks: hb.map((x) => x.name) } };
      return { id, label: j.label, order, orderName: j.order ? path.basename(j.order) : '', handbacks: hb, tail, steps: j.steps || [], card };
    },
  };
}

export function clisView(opts = {}) {
  let worker = null, seq = 0; const waits = new Map();
  const fail = (why) => { for (const w of waits.values()) w.j(new Error(why)); waits.clear(); worker = null; };
  const start = () => {
    worker = new Worker(new URL(import.meta.url), { workerData: { clisReader: true, mini: opts.mini, runner: opts.runner } });
    worker.unref();
    worker.on('message', ({ id, ok, value, error }) => { const w = waits.get(id); if (!w) return; waits.delete(id); clearTimeout(w.timer); ok ? w.r(value) : w.j(new Error(error)); });
    worker.on('error', (e) => fail('The CLIs reader stopped: ' + (e && e.message || e)));
    worker.on('exit', (code) => { if (waits.size) fail('The CLIs reader exited with code ' + code + '.'); worker = null; });
  };
  const ask = (op, arg) => new Promise((r, j) => {
    if (!worker) start();
    const id = ++seq, w = worker;
    const timer = setTimeout(() => { waits.delete(id); j(new Error('The CLIs read took over 90 s (the shared volume is slow); the reader was restarted.')); w.terminate().catch(() => {}); if (worker === w) worker = null; }, 90000);
    timer.unref();
    waits.set(id, { r, j, timer });
    worker.postMessage({ id, op, arg });
  });
  const warm = opts.warm === false ? null : setTimeout(() => ask('snapshot').catch(() => {}), 30000);
  if (warm) warm.unref();
  return { snapshot: () => ask('snapshot'), job: (id) => ask('job', id), close: () => { clearTimeout(warm); if (worker) worker.terminate(); } };
}

if (!isMainThread && workerData && workerData.clisReader === true && parentPort) {
  const reader = clisReader({ mini: workerData.mini || undefined, runner: workerData.runner || undefined });
  parentPort.on('message', async ({ id, op, arg }) => {
    try { parentPort.postMessage({ id, ok: true, value: op === 'job' ? await reader.job(arg) : await reader.snapshot() }); }
    catch (e) { parentPort.postMessage({ id, ok: false, error: String(e && e.message || e) }); }
  });
}
