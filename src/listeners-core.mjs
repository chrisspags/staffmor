
export const LISTENER_KINDS = ['file', 'process', 'url', 'office', 'time'];

const CONDITIONS = {
  file: ['appears', 'changes', 'stable'],
  process: ['exits'],
  url: ['down', 'up', 'changes'],
  office: ['matches'],
  time: ['at'],
};
const DEFAULT_CONDITION = { file: 'appears', process: 'exits', url: 'down', office: 'matches', time: 'at' };

function bad(message, code) {
  const e = new Error(message);
  e.code = code || 'BAD_LISTENER';
  return e;
}

export function isDeniedPath(p) {
  const s = String(p || '');
  const parts = s.split('/').filter(Boolean);
  const base = parts[parts.length - 1] || '';
  if (parts.includes('access') || parts.includes('.staffmor') || parts.includes('secrets')) return true;
  if (/\.header$/i.test(base) || base === '.env' || /\.env\./i.test(base)) return true;
  if (/^(auth|credentials?)(\.|$)/i.test(base)) return true;
  return false;
}

export function isPrivateUrl(urlString) {
  let u;
  try { u = new URL(urlString); } catch { return false; }
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h === 'metadata.google.internal' || h === 'metadata') return true;
  if (h === '::1' || h === '0:0:0:0:0:0:0:1') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 127 || a === 10 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

export function urlBackoffMs(failures) {
  const n = Math.max(1, Math.floor(Number(failures) || 1));
  return Math.min(300000, 30000 * 2 ** (n - 1));
}

export function isHealthListener(listener) {
  if (!listener || listener.kind !== 'url') return false;
  const u = String((listener.target && (listener.target.url || listener.target.value)) || '');
  if (/\/health(\?|#|$|\/)/.test(u) || /bridge/i.test(u)) return true;
  return listener.target && (listener.target.watches === 'bridge' || listener.target.watches === 'office');
}

export function insideRoots(p, roots) {
  const norm = (s) => {
    const parts = [];
    for (const seg of String(s).split('/')) {
      if (seg === '' || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    return '/' + parts.join('/');
  };
  const np = norm(p);
  return roots.some((r) => {
    const nr = norm(r);
    return np === nr || np.startsWith(nr + '/');
  });
}

export function validateListener(input, { readableRoots = null, customerBuild = false, allowLoopback = false } = {}) {
  if (!input || typeof input !== 'object') throw bad('A listener is an object with seat, kind and target.');
  const kind = input.kind;
  if (!LISTENER_KINDS.includes(kind)) throw bad('Unknown listener kind ' + JSON.stringify(kind) + '. Kind is one of: ' + LISTENER_KINDS.join(', ') + '.', 'UNKNOWN_KIND');
  if (typeof input.seat !== 'string' || !input.seat.trim()) throw bad('A listener names the seat to tell (seat).');
  if (input.target == null || (typeof input.target === 'string' && !input.target.trim())) throw bad('A listener names what to watch (target).');
  const target = typeof input.target === 'string' ? { value: input.target } : { ...input.target };
  let condition = input.condition || DEFAULT_CONDITION[kind];
  if (kind === 'file') {
    const p = target.path || target.value;
    const base = typeof p === 'string' ? p.split('/').pop() : '';
    const handback = /^HANDOFF/i.test(base || '') || target.handback === true || input.launcherStyle === true;
    if (handback && !input.condition) condition = 'stable';
    if (handback) target.handback = true;
  }
  if (!CONDITIONS[kind].includes(condition)) throw bad('For a ' + kind + ' listener, condition is one of: ' + CONDITIONS[kind].join(', ') + ' (got ' + JSON.stringify(input.condition) + ').', 'UNKNOWN_CONDITION');
  const checkReadable = (p, what) => {
    if (typeof p !== 'string' || !p.startsWith('/')) throw bad('A ' + what + ' target is an absolute path.', 'BAD_TARGET');
    if (isDeniedPath(p)) throw bad('That path is denied for listeners (credential material): ' + p, 'DENIED_PATH');
    if (readableRoots && !insideRoots(p, readableRoots)) throw bad('That path is outside the readable roots for this seat: ' + p, 'OUTSIDE_ROOTS');
  };
  if (kind === 'file') {
    const p = target.path || target.value;
    checkReadable(p, 'file listener');
    target.path = p;
  }
  if (kind === 'process') {
    const hasPid = Number.isInteger(target.pid) && target.pid > 0;
    const hasMatch = typeof target.match === 'string' && target.match.trim().length > 0;
    if (!hasPid && !hasMatch && typeof target.value === 'string' && /^\d+$/.test(target.value)) target.pid = Number(target.value);
    else if (!hasPid && !hasMatch && typeof target.value === 'string') target.match = target.value;
    if (!Number.isInteger(target.pid) && !target.match) throw bad('A process listener target names a pid or a command-line match.', 'BAD_TARGET');
    if (target.log != null) checkReadable(target.log, 'process log');
    const exitPath = target.exitPath || target.exitCodePath;
    if (exitPath != null) checkReadable(exitPath, 'process exit-code sidecar');
  }
  if (kind === 'url') {
    const u = target.url || target.value;
    let parsed;
    try { parsed = new URL(u); } catch { throw bad('A url listener target is a url (got ' + JSON.stringify(u) + ').', 'BAD_TARGET'); }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw bad('A url listener watches an http(s) url.', 'BAD_TARGET');
    if (customerBuild && !allowLoopback && isPrivateUrl(parsed.href)) throw bad('That url is refused in the customer build (loopback/link-local/metadata/private address): ' + parsed.href, 'SSRF_BLOCKED');
    target.url = parsed.href;
  }
  if (kind === 'time') {
    const at = target.at ?? target.value;
    const ms = typeof at === 'number' ? at : Date.parse(at);
    if (!Number.isFinite(ms)) throw bad('A time listener target names a moment (ISO time or epoch ms).', 'BAD_TARGET');
    target.atMs = ms;
  }
  if (kind === 'office' && target.contains != null && typeof target.contains !== 'string') throw bad('An office listener filter (contains) is text.', 'BAD_TARGET');
  return {
    id: typeof input.id === 'string' && input.id ? input.id : null,
    seat: input.seat.trim(),
    kind,
    target,
    condition,
    message: typeof input.message === 'string' ? input.message : '',
    until: input.until ?? null,
    once: input.once == null ? kind !== 'url' && kind !== 'office' : Boolean(input.once),
    createdBy: typeof input.createdBy === 'string' ? input.createdBy : input.seat.trim(),
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : null,
  };
}

export function stableKey(listener, phase = 'alert') {
  const t = listener.target || {};
  const what = t.path || t.url || (t.pid != null ? 'pid:' + t.pid : null) || t.match || (t.atMs != null ? 'at:' + t.atMs : null) || t.channel || 'office';
  return listener.kind + ':' + what + ':' + listener.condition + (phase === 'recovery' ? '-ok' : '');
}
const baseKey = (listener) => stableKey(listener, 'alert');

function label(listener) {
  const t = listener.target;
  if (listener.kind === 'file') return 'File ' + t.path;
  if (listener.kind === 'process') return t.pid != null ? 'Process ' + t.pid : 'Process matching ' + JSON.stringify(t.match);
  if (listener.kind === 'url') return 'Page ' + t.url;
  if (listener.kind === 'office') return 'Office message' + (t.channel ? ' in ' + t.channel : '');
  return 'Time ' + new Date(t.atMs).toISOString();
}
const say = (listener, what, evidenceText) => (listener.message ? listener.message + ' — ' : '') + what + (evidenceText ? ' (' + evidenceText + ')' : '');

export function evaluate(listener, observation, prev) {
  const obs = observation || {};
  const p = prev || null;
  const none = (next) => ({ fire: false, fires: [], text: null, evidence: null, next });
  const one = (phase, text, evidence, next) => {
    const fire = { key: stableKey(listener, phase), baseKey: baseKey(listener), phase, text, evidence };
    return { fire: true, fires: [fire], text, evidence, next };
  };

  if (listener.kind === 'file') {
    const cur = { exists: Boolean(obs.exists), size: obs.size ?? null, mtimeMs: obs.mtimeMs ?? null, stableSinceMs: null, stableForMs: null };
    if (cur.exists && p && p.exists && p.size === cur.size && p.mtimeMs === cur.mtimeMs) {
      cur.stableSinceMs = p.stableSinceMs ?? obs.nowMs ?? null;
      cur.stableForMs = p.stableForMs ?? null;
    } else if (cur.exists) {
      cur.stableSinceMs = obs.nowMs ?? null;
    }
    if (!cur.exists) return none(cur);
    if (listener.condition === 'appears') {
      if (p && p.exists) return none(cur);
      const ev = { path: listener.target.path, size: cur.size };
      return one('alert', say(listener, label(listener) + ' appeared', 'size ' + cur.size + ' bytes'), ev, cur);
    }
    if (listener.condition === 'changes') {
      if (!p || !p.exists) return none(cur);
      if (p.size === cur.size && p.mtimeMs === cur.mtimeMs) return none(cur);
      const ev = { path: listener.target.path, size: cur.size, wasSize: p.size };
      return one('alert', say(listener, label(listener) + ' changed', 'size ' + p.size + ' -> ' + cur.size + ' bytes'), ev, cur);
    }
    if (!cur.size) return none(cur);
    const needMs = (listener.target.stableSec ?? 30) * 1000;
    const stamp = cur.size + ':' + cur.mtimeMs;
    if (cur.stableSinceMs == null || obs.nowMs == null || obs.nowMs - cur.stableSinceMs < needMs) return none(cur);
    if (p && p.stableForMs === stamp) return none(cur);
    cur.stableForMs = stamp;
    const ev = { path: listener.target.path, size: cur.size, stableSec: Math.round((obs.nowMs - cur.stableSinceMs) / 1000) };
    return one('alert', say(listener, label(listener) + ' stopped changing', 'unchanged for ' + ev.stableSec + ' s, size ' + cur.size + ' bytes'), ev, cur);
  }

  if (listener.kind === 'process') {
    const cur = { alive: Boolean(obs.alive) };
    if (obs.alive) return none(cur);
    const ev = { exitCode: obs.exitCode ?? null, logTail: obs.logTail ?? null, pid: listener.target.pid ?? null, match: listener.target.match ?? null, startMismatch: Boolean(obs.startMismatch) };
    const bits = [];
    if (ev.startMismatch) bits.push('pid start time changed (pid reused; the watched process has exited)');
    if (ev.exitCode != null) bits.push('exit code ' + ev.exitCode);
    else bits.push('exit code not observable (no exit-code sidecar was readable for this process)');
    if (ev.logTail) bits.push('last log: ' + String(ev.logTail).split('\n').filter(Boolean).slice(-1)[0]);
    return one('alert', say(listener, label(listener) + ' exited', bits.join('; ')), ev, cur);
  }

  if (listener.kind === 'url') {
    const cur = { ok: Boolean(obs.ok), status: obs.status ?? null, bodyHash: obs.bodyHash ?? null };
    if (listener.condition === 'changes') {
      if (!p) return none(cur);
      if (p.status === cur.status && p.bodyHash === cur.bodyHash) return none(cur);
      const ev = { url: listener.target.url, status: cur.status, wasStatus: p.status };
      return one('alert', say(listener, label(listener) + ' changed', 'status ' + p.status + ' -> ' + cur.status), ev, cur);
    }
    if (listener.condition === 'up') {
      if (!cur.ok || !p || p.ok) return none(cur);
      const ev = { url: listener.target.url, status: cur.status };
      return one('recovery', say(listener, label(listener) + ' is back', 'status ' + cur.status), ev, cur);
    }
    if (!cur.ok) {
      const failures = ((p && p.failures) || 0) + 1;
      const ev = { url: listener.target.url, status: cur.status, error: obs.error || null };
      const why = obs.error ? obs.error : 'status ' + cur.status;
      return one('alert', say(listener, label(listener) + ' is not answering', why), ev, { ...cur, down: true, failures, nextDelayMs: urlBackoffMs(failures) });
    }
    if (p && p.down) {
      const ev = { url: listener.target.url, status: cur.status };
      return one('recovery', say(listener, label(listener) + ' is answering again', 'status ' + cur.status), ev, { ...cur, down: false, failures: 0, nextDelayMs: 0 });
    }
    return none({ ...cur, down: false, failures: 0, nextDelayMs: 0 });
  }

  if (listener.kind === 'office') {
    const seen = new Set(p && Array.isArray(p.seenIds) ? p.seenIds : []);
    const messages = Array.isArray(obs.messages) ? obs.messages : [];
    const next = { seenIds: [...seen, ...messages.map((m) => m.id)].slice(-200) };
    if (!p) return none(next);
    const needle = listener.target.contains ? listener.target.contains.toLowerCase() : null;
    const channel = listener.target.channel || null;
    const isOwnNotice = (m) => m.author === 'staffmor' || (m.listenerId != null && String(m.listenerId) === String(listener.id)) || (typeof m.clientId === 'string' && m.clientId.startsWith('listener:'));
    const hits = messages.filter((m) => !seen.has(m.id) && !isOwnNotice(m) && (!channel || m.channel === channel) && (!needle || String(m.text || '').toLowerCase().includes(needle)));
    if (!hits.length) return none(next);
    const fires = hits.map((m) => ({
      key: baseKey(listener) + ':' + m.id,
      baseKey: baseKey(listener),
      phase: 'alert',
      text: say(listener, label(listener) + ' matched', JSON.stringify(String(m.text || '').slice(0, 120))),
      evidence: { messageId: m.id, channel: m.channel ?? null, text: String(m.text || '').slice(0, 500) },
    }));
    return { fire: true, fires, text: fires[0].text, evidence: fires[0].evidence, next };
  }

  if (listener.kind === 'time') {
    const cur = { fired: Boolean(p && p.fired) };
    if (cur.fired || obs.nowMs == null || obs.nowMs < listener.target.atMs) return none(cur);
    cur.fired = true;
    const ev = { at: new Date(listener.target.atMs).toISOString() };
    return one('alert', say(listener, 'Time reached: ' + ev.at, ''), ev, cur);
  }

  throw bad('Unknown listener kind ' + JSON.stringify(listener.kind) + '.', 'UNKNOWN_KIND');
}

export function dedupe(fires, state) {
  const alerted = new Set(!state ? [] : state.alerted instanceof Set ? state.alerted : Array.isArray(state.alerted) ? state.alerted : Object.keys(state.alerted || {}));
  return (fires || []).filter((f) => (f.phase === 'recovery' ? alerted.has(f.baseKey) : !alerted.has(f.key)));
}

export function settle(state, delivered) {
  const alerted = new Set(!state ? [] : state.alerted instanceof Set ? state.alerted : Array.isArray(state.alerted) ? state.alerted : Object.keys(state.alerted || {}));
  for (const f of delivered || []) {
    if (f.phase === 'recovery') alerted.delete(f.baseKey);
    else alerted.add(f.key);
  }
  return { alerted: [...alerted] };
}

export function expired(listener, nowMs) {
  return listener.until != null && Number.isFinite(Date.parse(listener.until)) ? nowMs > Date.parse(listener.until) : listener.until != null && typeof listener.until === 'number' ? nowMs > listener.until : false;
}
