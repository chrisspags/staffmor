import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { InputError, obj } from './validate.mjs';
import { isGoogleConnector, seatKey, seatWorkspaceFor } from './seat-auto.mjs';
import { AG_QUEUE_DIR, enqueueSidecarSend, provisionSeat } from './seat-auto-files.mjs';
import { clearCommsHealthCache } from './comms-health.mjs';
import { updateRegistry } from '../tools/owned-registry.mjs';

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const UUID_CI_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const CODEX_FILE_UUID_RE = /(?:^|-)([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.jsonl$/i;
const VALID_KINDS = new Set(['claude', 'google-antigravity', 'chatgpt']);
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SCAN_FILES = 25;
const MAX_SMALL_JSON_BYTES = 1024 * 1024;
const AG_HEAD_BYTES = 16 * 1024;
const CODEX_HEAD_BYTES = 32 * 1024;

const SECRET_RE = /\b(?:Bearer\s+[A-Za-z0-9._~+/=-]{8,}|sk-[A-Za-z0-9_-]{12,}|stk_[A-Za-z0-9_-]{8,}|sjb_[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|(?:api[_-]?key|access[_-]?token|password|passwd|secret)\s*[:=]\s*\S+)/gi;

function redactSnippet(text) {
  return String(text ?? '').replace(SECRET_RE, '[redacted]');
}

function cleanTitle(raw, maxLen = 80) {
  const s = redactSnippet(raw)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  return s.length > maxLen ? s.slice(0, maxLen).trimEnd() : s;
}

function isUuid(v) {
  return typeof v === 'string' && UUID_RE.test(v);
}

function isDesktopId(v) {
  return typeof v === 'string' && v.startsWith('local_') && UUID_RE.test(v.slice(6));
}

function normalizeCwd(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024 || trimmed.includes('\0')) return null;
  if (!trimmed.startsWith('/')) return null;
  const segments = trimmed.split('/');
  if (segments.includes('..')) return null;
  const stripped = trimmed.replace(/\/+$/, '');
  return stripped || '/';
}

function configuredExtraCwdRoots(extraCwdRoots) {
  const raw = Array.isArray(extraCwdRoots)
    ? extraCwdRoots
    : String(process.env.STAFFMOR_EXTRA_CWD_ROOTS || '').split(':');
  return raw
    .map((s) => String(s || '').trim())
    .filter((s) => s.startsWith('/') && !s.split('/').includes('..'))
    .map((s) => (s.endsWith('/') ? s : s + '/'));
}

function isAllowedCwd(raw, home = os.homedir(), extraCwdRoots) {
  const cwd = normalizeCwd(raw);
  if (!cwd || cwd === '/') return false;
  const normHome = typeof home === 'string' && home.startsWith('/') ? home.replace(/\/+$/, '') : '';
  const underHome = Boolean(normHome && (cwd === normHome || cwd.startsWith(normHome + '/')));
  const underExtra = configuredExtraCwdRoots(extraCwdRoots).some((prefix) => cwd.startsWith(prefix) && cwd.length > prefix.length);
  return underHome || underExtra;
}

function defaultPidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === 'EPERM';
  }
}

function isTempPath(p) {
  if (!p || typeof p !== 'string') return false;
  const resolved = path.resolve(p);
  const tmp = path.resolve(os.tmpdir());
  return (
    resolved === tmp
    || resolved.startsWith(tmp + '/')
    || resolved.startsWith('/tmp/')
    || resolved.startsWith('/private/tmp/')
    || resolved.startsWith('/var/folders/')
    || resolved.startsWith('/private/var/folders/')
  );
}

function allowHostScanFor(dataDir) {
  if (!dataDir || typeof dataDir !== 'string') return !process.env.NODE_TEST_CONTEXT;
  const resolved = path.resolve(dataDir);
  if (resolved.includes('staffmor')) return true;
  if (isTempPath(resolved)) return false;
  return true;
}

function resolveConfiguredPath(optVal, envVal, fallback) {
  if (optVal !== undefined) {
    return typeof optVal === 'string' && optVal.trim() ? optVal.trim() : null;
  }
  if (typeof envVal === 'string') {
    const trimmed = envVal.trim();
    if (trimmed === 'off' || trimmed === 'none') return null;
    if (trimmed) return trimmed;
  }
  return fallback;
}

export function DEFAULT_DYNAMIC_ROUTES_FILE(dataDir) {
  const envVal = process.env.STAFFMOR_DYNAMIC_ROUTES_FILE;
  if (typeof envVal === 'string') {
    const trimmed = envVal.trim();
    if (trimmed === 'off' || trimmed === 'none') return null;
    if (trimmed) return trimmed;
  }
  return dataDir ? path.resolve(dataDir, '..', 'bridge', 'dynamic-routes.json') : null;
}

function readJsonSafe(filePath, maxBytes = MAX_SMALL_JSON_BYTES) {
  if (!filePath || typeof filePath !== 'string') return null;
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size <= 0 || st.size > maxBytes) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function readHeadUtf8(filePath, maxBytes) {
  let fd = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.allocUnsafe(maxBytes);
    const n = fs.readSync(fd, buf, 0, maxBytes, 0);
    return n > 0 ? buf.subarray(0, n).toString('utf8') : '';
  } catch {
    return '';
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {}
}

function withFileLock(targetPath, fn) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const lockPath = targetPath + '.lock';
  let lockFd = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      lockFd = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeSync(lockFd, String(process.pid) + '\n');
      break;
    } catch (e) {
      if (!e || e.code !== 'EEXIST') throw e;
      try {
        const st = fs.statSync(lockPath);
        if (Date.now() - st.mtimeMs > 10_000) {
          const stale = lockPath + '.stale-' + process.pid + '-' + Date.now();
          try { fs.renameSync(lockPath, stale); fs.unlinkSync(stale); } catch {}
        }
      } catch {}
      sleepSync(10);
    }
  }
  if (lockFd === null) {
    throw new InputError('Session binding file is busy; retry in a moment.', { status: 409, code: 'BINDING_LOCK_BUSY' });
  }
  try {
    return fn();
  } finally {
    try { fs.closeSync(lockFd); } catch {}
    try { fs.unlinkSync(lockPath); } catch {}
  }
}

function writeJsonAtomic(filePath, payload, mode = 0o600) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'wx', mode);
    fs.writeFileSync(fd, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    try { fs.chmodSync(tmp, mode); } catch {}
    fs.renameSync(tmp, filePath);
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {}
  }
}

function readEnabledSeats(store) {
  try {
    if (store?.db?.prepare) {
      return store.db
        .prepare('SELECT id, name, platform, enabled FROM seats WHERE enabled = 1 ORDER BY position')
        .all()
        .filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string');
    }
  } catch {
  }
  try {
    const snap = typeof store?.snapshot === 'function' ? store.snapshot({ totals: false }) : null;
    if (Array.isArray(snap?.seats)) {
      return snap.seats.filter((s) => s && s.enabled && typeof s.id === 'string' && typeof s.name === 'string');
    }
  } catch {
  }
  return [];
}

function resolvePaths(store, opts = {}, { forWrite = false } = {}) {
  const dataDir = opts.dataDir !== undefined ? opts.dataDir : (store?.dataDir ?? null);
  const home = typeof opts.home === 'string' && opts.home.trim() ? opts.home.trim() : os.homedir();
  const hostScan = allowHostScanFor(dataDir);

  const bridgeConfigFile = resolveConfiguredPath(
    opts.bridgeConfigFile,
    process.env.STAFFMOR_BRIDGE_CONFIG_FILE,
    dataDir ? path.resolve(dataDir, '..', 'bridge', 'bridge.json') : null,
  );
  const dynamicRoutesFile = opts.dynamicRoutesFile !== undefined
    ? (typeof opts.dynamicRoutesFile === 'string' && opts.dynamicRoutesFile.trim() ? opts.dynamicRoutesFile.trim() : null)
    : DEFAULT_DYNAMIC_ROUTES_FILE(dataDir);
  const ownedFile = resolveConfiguredPath(
    opts.ownedFile,
    process.env.STAFFMOR_OWNED_FILE,
    dataDir ? path.resolve(dataDir, '..', 'bridge', 'owned.json') : null,
  );
  const agQueueEnv = typeof process.env.STAFFMOR_AG_QUEUE === 'string' && process.env.STAFFMOR_AG_QUEUE.trim()
    ? process.env.STAFFMOR_AG_QUEUE.trim()
    : null;
  const seatChatsFallback = agQueueEnv
    ? path.join(agQueueEnv, 'seat-chats.json')
    : (hostScan
      ? path.join(home, '.local', 'share', 'staffmor', 'tools', 'state', 'antigravity', 'seat-chats.json')
      : (forWrite && dataDir ? path.resolve(dataDir, '..', 'antigravity', 'seat-chats.json') : null));
  const seatChatsFile = resolveConfiguredPath(
    opts.seatChatsFile,
    process.env.STAFFMOR_SEAT_CHATS_FILE,
    seatChatsFallback,
  );
  const agActivityFile = resolveConfiguredPath(
    opts.agActivityFile,
    process.env.STAFFMOR_AG_ACTIVITY_FILE ?? process.env.STAFFMOR_ANTIGRAVITY_ACTIVITY_FILE,
    dataDir ? path.join(dataDir, 'antigravity-seat-activity.json') : null,
  );
  const claudeSessionsDir = resolveConfiguredPath(
    opts.claudeSessionsDir,
    process.env.STAFFMOR_CLAUDE_SESSIONS_DIR,
    hostScan ? path.join(home, '.claude', 'sessions') : null,
  );
  const agBrainRoot = resolveConfiguredPath(
    opts.agBrainRoot,
    process.env.STAFFMOR_AG_BRAIN_ROOT,
    hostScan ? path.join(home, '.gemini', 'antigravity', 'brain') : null,
  );
  const codexSessionsDir = resolveConfiguredPath(
    opts.codexSessionsDir,
    process.env.STAFFMOR_CODEX_SESSIONS_DIR,
    hostScan ? path.join(home, '.codex', 'sessions') : null,
  );

  return {
    dataDir,
    home,
    hostScan,
    bridgeConfigFile,
    dynamicRoutesFile,
    ownedFile,
    seatChatsFile,
    agActivityFile,
    claudeSessionsDir,
    agBrainRoot,
    codexSessionsDir,
  };
}

function collectClaimedSessions(store, paths) {
  const claimedClaudeSessions = new Set();
  const claimedClaudeDesktops = new Set();
  const claimedCodexThreads = new Set();
  const claimedAgConvs = new Set();

  const hasStore = Boolean(store && (store.db || typeof store.snapshot === 'function'));
  const enabledSeats = hasStore ? readEnabledSeats(store) : [];
  const enabledSeatIds = new Set(enabledSeats.map((s) => s.id));
  const enabledSeatNames = new Set(enabledSeats.map((s) => s.name.trim().toLowerCase()));
  const enabledSeatKeys = new Set(enabledSeats.map((s) => seatKey(s.name)).filter(Boolean));
  const seatActive = (seatId) => !hasStore || enabledSeatIds.has(seatId);
  const storeId = typeof store?.id === 'string' && store.id ? store.id : null;

  const bridgeCfg = readJsonSafe(paths.bridgeConfigFile);
  if (bridgeCfg && Array.isArray(bridgeCfg.officeClaudeRoutes)) {
    const orgMatch = !storeId || !bridgeCfg.orgId || bridgeCfg.orgId === storeId;
    if (orgMatch) {
      for (const r of bridgeCfg.officeClaudeRoutes) {
        if (!r || typeof r !== 'object') continue;
        if (typeof r.sessionId === 'string' && r.sessionId.trim()) claimedClaudeSessions.add(r.sessionId.trim());
        if (typeof r.nativeDesktopId === 'string' && r.nativeDesktopId.trim()) claimedClaudeDesktops.add(r.nativeDesktopId.trim());
      }
    }
  }

  const dynCfg = readJsonSafe(paths.dynamicRoutesFile);
  if (dynCfg && Array.isArray(dynCfg.claudeRoutes)) {
    for (const r of dynCfg.claudeRoutes) {
      if (!r || typeof r !== 'object' || r.enabled === false) continue;
      if (storeId && r.orgId && r.orgId !== storeId) continue;
      if (typeof r.seatId === 'string' && !seatActive(r.seatId)) continue;
      if (typeof r.sessionId === 'string' && r.sessionId.trim()) claimedClaudeSessions.add(r.sessionId.trim());
      if (typeof r.nativeDesktopId === 'string' && r.nativeDesktopId.trim()) claimedClaudeDesktops.add(r.nativeDesktopId.trim());
    }
  }

  const owned = readJsonSafe(paths.ownedFile);
  if (owned && owned.sessions && typeof owned.sessions === 'object' && !Array.isArray(owned.sessions)) {
    for (const [seatId, entry] of Object.entries(owned.sessions)) {
      if (!entry || typeof entry !== 'object' || entry.stop) continue;
      if (seatId !== 'staffmor' && !seatActive(seatId)) continue;
      if (typeof entry.threadId === 'string' && entry.threadId.trim()) {
        claimedCodexThreads.add(entry.threadId.trim().toLowerCase());
      }
    }
  }

  const seatChats = readJsonSafe(paths.seatChatsFile);
  if (seatChats && !Array.isArray(seatChats)) {
    for (const [k, convId] of Object.entries(seatChats)) {
      if (typeof convId !== 'string' || !convId.trim()) continue;
      const kl = k.trim().toLowerCase();
      if (!hasStore || enabledSeatKeys.has(kl) || enabledSeatNames.has(kl) || enabledSeatIds.has(k)) {
        claimedAgConvs.add(convId.trim().toLowerCase());
      }
    }
  }

  const agAct = readJsonSafe(paths.agActivityFile);
  if (agAct && agAct.seats && typeof agAct.seats === 'object' && !Array.isArray(agAct.seats)) {
    for (const [seatId, entry] of Object.entries(agAct.seats)) {
      if (!entry || typeof entry !== 'object' || entry.retired === true) continue;
      if (!seatActive(seatId)) continue;
      const cid = typeof entry.conversationId === 'string'
        ? entry.conversationId.trim()
        : (typeof entry.sessionId === 'string' ? entry.sessionId.trim() : '');
      if (cid) claimedAgConvs.add(cid.toLowerCase());
    }
  }

  return {
    claimedClaudeSessions,
    claimedClaudeDesktops,
    claimedCodexThreads,
    claimedAgConvs,
  };
}

function scanClaudeSessions({ claudeSessionsDir, home, pidAlive, claimedClaudeSessions, claimedClaudeDesktops }) {
  if (!claudeSessionsDir) return [];
  let names;
  try {
    names = fs.readdirSync(claudeSessionsDir);
  } catch {
    return [];
  }

  const bySession = new Map();
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const r = readJsonSafe(path.join(claudeSessionsDir, name), 256 * 1024);
    if (!r || Array.isArray(r)) continue;
    if (r.entrypoint !== 'claude-desktop') continue;
    if (!isUuid(r.sessionId) || !isDesktopId(r.hostSessionId)) continue;
    const pid = Number.isSafeInteger(r.pid) && r.pid > 0
      ? r.pid
      : (/^\d+\.json$/.test(name) ? Number(name.slice(0, -5)) : null);
    if (!pid || !pidAlive(pid)) continue;
    if (!isAllowedCwd(r.cwd, home)) continue;
    if (claimedClaudeSessions.has(r.sessionId) || claimedClaudeDesktops.has(r.hostSessionId)) continue;

    const normCwd = normalizeCwd(r.cwd);
    const folderLabel = path.basename(normCwd);
    const title = cleanTitle(r.name || folderLabel, 80) || folderLabel;
    const startedAt = r.startedAt || null;
    const sortTs = Number(r.updatedAt || r.startedAt || 0) || 0;
    const entry = {
      kind: 'claude',
      id: r.sessionId,
      sessionId: r.sessionId,
      nativeDesktopId: r.hostSessionId,
      cwd: normCwd,
      title,
      folderLabel,
      startedAt,
      live: true,
      _sortTs: sortTs,
    };
    const prev = bySession.get(r.sessionId);
    if (!prev || entry._sortTs >= prev._sortTs) {
      bySession.set(r.sessionId, entry);
    }
  }

  return [...bySession.values()]
    .sort((a, b) => b._sortTs - a._sortTs || a.title.localeCompare(b.title))
    .map(({ _sortTs, ...item }) => item);
}

function extractAgTitle(head, convId) {
  const fallback = convId.slice(0, 8);
  if (!head) return fallback;

  const lines = head.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      if (!r || r.type !== 'USER_INPUT') continue;
      if (r.source && r.source !== 'USER_EXPLICIT') continue;
      const content = typeof r.content === 'string' ? r.content : '';
      const m = content.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
      const raw = m
        ? m[1]
        : content
            .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g, '')
            .replace(/<EPHEMERAL_MESSAGE>[\s\S]*?<\/EPHEMERAL_MESSAGE>/g, '')
            .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/g, '')
            .replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/g, '');
      const title = cleanTitle(raw, 80);
      if (title) return title;
    } catch {
    }
  }

  const rawMatch = head.match(/<USER_REQUEST>(?:\\n|\s)*([\s\S]*?)(?:<\/USER_REQUEST>|$)/);
  if (rawMatch) {
    const unescaped = rawMatch[1]
      .replace(/\\n/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
    const title = cleanTitle(unescaped, 80);
    if (title) return title;
  }

  return fallback;
}

function isTopLevelAgTranscript(head) {
  if (!head) return false;
  let sawFirst = false;
  let firstWasSystem = false;
  for (const line of head.split('\n')) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      if (!r || typeof r !== 'object') continue;
      if (!sawFirst) {
        sawFirst = true;
        if (r.source === 'SYSTEM' || r.type === 'SYSTEM_MESSAGE') firstWasSystem = true;
      }
      if (r.type === 'USER_INPUT' && (!r.source || r.source === 'USER_EXPLICIT')) {
        return true;
      }
    } catch {
      break;
    }
  }
  return !firstWasSystem && /<USER_REQUEST>/.test(head);
}

function scanAntigravitySessions({ agBrainRoot, nowMs, claimedAgConvs }) {
  if (!agBrainRoot) return [];
  let entries;
  try {
    entries = fs.readdirSync(agBrainRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  const cutoffMs = nowMs - SEVEN_DAYS_MS;
  const candidates = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const convId = ent.name;
    if (!UUID_CI_RE.test(convId)) continue;
    if (claimedAgConvs.has(convId.toLowerCase())) continue;
    const transcriptPath = path.join(agBrainRoot, convId, '.system_generated', 'logs', 'transcript.jsonl');
    let st;
    try {
      st = fs.statSync(transcriptPath);
    } catch {
      continue;
    }
    if (!st.isFile() || st.mtimeMs < cutoffMs) continue;
    candidates.push({ convId, transcriptPath, mtimeMs: st.mtimeMs });
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const out = [];
  for (const c of candidates) {
    const head = readHeadUtf8(c.transcriptPath, AG_HEAD_BYTES);
    if (!isTopLevelAgTranscript(head)) continue;
    const title = extractAgTitle(head, c.convId);
    out.push({
      kind: 'google-antigravity',
      id: c.convId,
      conversationId: c.convId,
      title,
      updatedAt: new Date(c.mtimeMs).toISOString(),
    });
    if (out.length >= MAX_SCAN_FILES) break;
  }
  return out;
}

const CODEX_SKIP_RE = /^\s*(?:#\s*AGENTS\.md\b|<environment_context>|<INSTRUCTIONS>|<permissions instructions>|<user_instructions>|<collaboration_mode>|<skills_instructions>|<turn_aborted>|AGENTS\.md instructions)/i;

function isCodexBoilerplate(text) {
  if (!text || typeof text !== 'string') return true;
  if (CODEX_SKIP_RE.test(text)) return true;
  if (text.includes('Original authenticated Staffmor routing context')) return true;
  return false;
}

function extractCodexMeta(head, threadId) {
  let cwd = null;
  let title = '';
  if (head) {
    for (const line of head.split('\n')) {
      if (!line.trim()) continue;
      let r;
      try { r = JSON.parse(line); } catch { continue; }
      if (!r || typeof r !== 'object') continue;
      const p = r.payload;
      if (!cwd && (r.type === 'session_meta' || r.type === 'turn_context') && typeof p?.cwd === 'string' && p.cwd.trim()) {
        cwd = normalizeCwd(p.cwd);
      }
      if (!title && r.type === 'event_msg' && p?.type === 'user_message' && typeof p.message === 'string') {
        if (!isCodexBoilerplate(p.message)) {
          title = cleanTitle(p.message, 80);
        }
      }
      if (!title && r.type === 'response_item' && p?.type === 'message' && p.role === 'user') {
        const blocks = Array.isArray(p.content) ? p.content : [];
        for (const b of blocks) {
          if (!b || typeof b.text !== 'string') continue;
          if (b.type !== 'input_text' && b.type !== 'text') continue;
          if (isCodexBoilerplate(b.text)) continue;
          const candidate = cleanTitle(b.text, 80);
          if (candidate) {
            title = candidate;
            break;
          }
        }
      }
      if (cwd && title) break;
    }
  }
  if (!title) {
    title = (cwd ? path.basename(cwd) : '') || threadId.slice(0, 8);
  }
  return { cwd, title };
}

function scanCodexSessions({ codexSessionsDir, nowMs, claimedCodexThreads }) {
  if (!codexSessionsDir) return [];
  const cutoffMs = nowMs - SEVEN_DAYS_MS;
  const candidates = [];

  const walk = (dir, depth) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (depth < 4) walk(full, depth + 1);
        continue;
      }
      if (!ent.isFile() || !ent.name.endsWith('.jsonl')) continue;
      const m = CODEX_FILE_UUID_RE.exec(ent.name);
      if (!m) continue;
      const threadId = m[1].toLowerCase();
      if (claimedCodexThreads.has(threadId)) continue;
      let st;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (!st.isFile() || st.mtimeMs < cutoffMs) continue;
      candidates.push({ threadId, filePath: full, mtimeMs: st.mtimeMs });
    }
  };

  walk(codexSessionsDir, 0);
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const seenThreads = new Set();
  const out = [];
  for (const c of candidates) {
    if (seenThreads.has(c.threadId)) continue;
    seenThreads.add(c.threadId);
    const head = readHeadUtf8(c.filePath, CODEX_HEAD_BYTES);
    const { cwd, title } = extractCodexMeta(head, c.threadId);
    out.push({
      kind: 'chatgpt',
      id: c.threadId,
      threadId: c.threadId,
      cwd,
      title,
      updatedAt: new Date(c.mtimeMs).toISOString(),
    });
    if (out.length >= MAX_SCAN_FILES) break;
  }
  return out;
}

export function discoverUnclaimedDesktopSessions(store, opts = {}) {
  const nowMs = (() => {
    if (typeof opts?.nowMs === 'number' && Number.isFinite(opts.nowMs)) return opts.nowMs;
    try {
      if (typeof store?.clock === 'function') {
        const t = store.clock().getTime();
        if (Number.isFinite(t)) return t;
      }
    } catch {}
    return Date.now();
  })();

  try {
    const paths = resolvePaths(store, opts, { forWrite: false });
    const pidAlive = typeof opts?.pidAlive === 'function' ? opts.pidAlive : defaultPidAlive;
    const claimed = collectClaimedSessions(store, paths);

    let claude = [];
    let chatgpt = [];
    let ag = [];
    try {
      claude = scanClaudeSessions({
        claudeSessionsDir: paths.claudeSessionsDir,
        home: paths.home,
        pidAlive,
        claimedClaudeSessions: claimed.claimedClaudeSessions,
        claimedClaudeDesktops: claimed.claimedClaudeDesktops,
      });
    } catch { claude = []; }
    try {
      chatgpt = scanCodexSessions({
        codexSessionsDir: paths.codexSessionsDir,
        nowMs,
        claimedCodexThreads: claimed.claimedCodexThreads,
      });
    } catch { chatgpt = []; }
    try {
      ag = scanAntigravitySessions({
        agBrainRoot: paths.agBrainRoot,
        nowMs,
        claimedAgConvs: claimed.claimedAgConvs,
      });
    } catch { ag = []; }

    return {
      claude,
      chatgpt,
      'google-antigravity': ag,
      observedAt: new Date(nowMs).toISOString(),
    };
  } catch {
    return {
      claude: [],
      chatgpt: [],
      'google-antigravity': [],
      observedAt: new Date(nowMs).toISOString(),
    };
  }
}

function parseBindingPayload(binding, home) {
  obj(
    binding,
    'The desktop session binding',
    ['kind', 'sessionId', 'nativeDesktopId', 'cwd', 'conversationId', 'threadId', 'id', 'title', 'folderLabel', 'startedAt', 'updatedAt', 'live'],
    ['kind'],
  );
  const kind = binding.kind;
  if (typeof kind !== 'string' || !VALID_KINDS.has(kind)) {
    throw new InputError('Desktop session kind must be one of: claude, google-antigravity, chatgpt.');
  }
  if (kind === 'claude') {
    const sessionId = typeof binding.sessionId === 'string' ? binding.sessionId.trim() : '';
    const nativeDesktopId = typeof binding.nativeDesktopId === 'string' ? binding.nativeDesktopId.trim() : '';
    const cwd = normalizeCwd(binding.cwd);
    if (!isUuid(sessionId)) {
      throw new InputError('Claude desktop session binding requires a valid UUID "sessionId".');
    }
    if (!isDesktopId(nativeDesktopId)) {
      throw new InputError('Claude desktop session binding requires a valid "nativeDesktopId" (local_<uuid>).');
    }
    if (!cwd || !isAllowedCwd(binding.cwd, home)) {
      throw new InputError('Claude desktop session "cwd" must be inside your home folder or a configured workspace root with no "..".');
    }
    return { kind, sessionId, nativeDesktopId, cwd };
  }
  if (kind === 'google-antigravity') {
    const conversationId = typeof binding.conversationId === 'string' ? binding.conversationId.trim() : '';
    if (!conversationId || conversationId.includes('/') || conversationId.includes('..') || !isUuid(conversationId)) {
      throw new InputError('Antigravity binding requires a valid UUID "conversationId".');
    }
    return { kind, conversationId };
  }
  const threadId = typeof binding.threadId === 'string' ? binding.threadId.trim() : '';
  const cwd = normalizeCwd(binding.cwd);
  if (!isUuid(threadId)) {
    throw new InputError('ChatGPT / Codex binding requires a valid UUID "threadId".');
  }
  if (!cwd || !isAllowedCwd(binding.cwd, home)) {
    throw new InputError('ChatGPT / Codex binding "cwd" must be inside your home folder or a configured workspace root with no "..".');
  }
  return { kind, threadId, cwd };
}

function assertNoClaudeConflict({ bridgeConfigFile, dynamicRoutesFile, seatId, sessionId, nativeDesktopId, storeId }) {
  const bridgeCfg = readJsonSafe(bridgeConfigFile);
  if (bridgeCfg && Array.isArray(bridgeCfg.officeClaudeRoutes)) {
    const orgMatch = !storeId || !bridgeCfg.orgId || bridgeCfg.orgId === storeId;
    if (orgMatch) {
      for (const r of bridgeCfg.officeClaudeRoutes) {
        if (!r || typeof r !== 'object') continue;
        if (seatId && r.seatId === seatId) continue;
        if (r.sessionId === sessionId || r.nativeDesktopId === nativeDesktopId) {
          throw new InputError('That Claude Desktop session is already linked to another seat.', { status: 409, code: 'SESSION_CONFLICT' });
        }
      }
    }
  }
  const dynCfg = readJsonSafe(dynamicRoutesFile);
  if (dynCfg && Array.isArray(dynCfg.claudeRoutes)) {
    for (const r of dynCfg.claudeRoutes) {
      if (!r || typeof r !== 'object' || r.enabled === false) continue;
      if (storeId && r.orgId && r.orgId !== storeId) continue;
      if (seatId && r.seatId === seatId) continue;
      if (r.sessionId === sessionId || r.nativeDesktopId === nativeDesktopId) {
        throw new InputError('That Claude Desktop session is already linked to another seat.', { status: 409, code: 'SESSION_CONFLICT' });
      }
    }
  }
}

function assertNoAgConflict({ seatChatsFile, seatId, seatName, key, conversationId }) {
  const chats = readJsonSafe(seatChatsFile);
  if (!chats || Array.isArray(chats)) return;
  const ownNameLower = typeof seatName === 'string' ? seatName.trim().toLowerCase() : null;
  for (const [k, v] of Object.entries(chats)) {
    if (typeof v !== 'string' || v.trim() !== conversationId) continue;
    const kl = k.trim().toLowerCase();
    if ((key && kl === key) || (ownNameLower && kl === ownNameLower) || (seatId && k === seatId)) continue;
    throw new InputError('That Antigravity conversation is already linked to another seat.', { status: 409, code: 'SESSION_CONFLICT' });
  }
}

function assertNoCodexConflict({ ownedFile, seatId, threadId }) {
  const reg = readJsonSafe(ownedFile);
  if (!reg || !reg.sessions || typeof reg.sessions !== 'object' || Array.isArray(reg.sessions)) return;
  for (const [otherSeatId, entry] of Object.entries(reg.sessions)) {
    if (seatId && otherSeatId === seatId) continue;
    if (!entry || typeof entry !== 'object' || entry.stop) continue;
    if (entry.threadId === threadId) {
      throw new InputError('That ChatGPT / Codex thread is already linked to another seat.', { status: 409, code: 'SESSION_CONFLICT' });
    }
  }
}

export function validateDesktopSessionBinding(store, binding, opts = {}) {
  const paths = resolvePaths(store, opts, { forWrite: true });
  const parsed = parseBindingPayload(binding, paths.home);
  const storeId = typeof store?.id === 'string' && store.id ? store.id : null;
  const seatId = opts.seatId || null;
  const seatName = opts.seatName || null;

  if (parsed.kind === 'claude') {
    assertNoClaudeConflict({
      bridgeConfigFile: paths.bridgeConfigFile,
      dynamicRoutesFile: paths.dynamicRoutesFile,
      seatId,
      sessionId: parsed.sessionId,
      nativeDesktopId: parsed.nativeDesktopId,
      storeId,
    });
  } else if (parsed.kind === 'google-antigravity') {
    assertNoAgConflict({
      seatChatsFile: paths.seatChatsFile,
      seatId,
      seatName,
      key: seatName ? seatKey(seatName) : null,
      conversationId: parsed.conversationId,
    });
  } else if (parsed.kind === 'chatgpt') {
    assertNoCodexConflict({
      ownedFile: paths.ownedFile,
      seatId,
      threadId: parsed.threadId,
    });
  }
  return parsed;
}

export function bindDesktopSessionToSeat(store, seatId, binding, opts = {}) {
  const seat = store.requireSeat(seatId);
  if (!seat.enabled) {
    throw new InputError('Restore this seat before linking a desktop session.', { status: 409, code: 'SEAT_DISABLED' });
  }
  const paths = resolvePaths(store, opts, { forWrite: true });
  const parsed = parseBindingPayload(binding, paths.home);
  const nowIso = (() => {
    try {
      if (typeof store?.clock === 'function') return store.clock().toISOString();
    } catch {}
    return new Date().toISOString();
  })();
  const storeId = typeof store?.id === 'string' && store.id ? store.id : null;

  if (parsed.kind === 'claude') {
    if (!paths.dynamicRoutesFile) {
      throw new InputError('Dynamic routes path is not configured for this office.', { status: 500, code: 'DYNAMIC_ROUTES_UNAVAILABLE' });
    }
    withFileLock(paths.dynamicRoutesFile, () => {
      assertNoClaudeConflict({
        bridgeConfigFile: paths.bridgeConfigFile,
        dynamicRoutesFile: paths.dynamicRoutesFile,
        seatId: seat.id,
        sessionId: parsed.sessionId,
        nativeDesktopId: parsed.nativeDesktopId,
        storeId,
      });
      const existing = readJsonSafe(paths.dynamicRoutesFile);
      const priorRoutes = Array.isArray(existing?.claudeRoutes) ? existing.claudeRoutes : [];
      const kept = priorRoutes.filter((r) => r && typeof r === 'object' && r.seatId !== seat.id);
      const nextRoute = {
        version: 2,
        enabled: true,
        orgId: storeId,
        seatId: seat.id,
        sessionId: parsed.sessionId,
        nativeDesktopId: parsed.nativeDesktopId,
        cwd: parsed.cwd,
        boundAt: nowIso,
      };
      writeJsonAtomic(
        paths.dynamicRoutesFile,
        { version: 1, claudeRoutes: [...kept, nextRoute], updatedAt: nowIso },
        0o600,
      );
    });
    clearCommsHealthCache(store);
    return {
      ok: true,
      seatId: seat.id,
      seatName: seat.name,
      kind: 'claude',
      bound: true,
      sessionId: parsed.sessionId,
      nativeDesktopId: parsed.nativeDesktopId,
      cwd: parsed.cwd,
      message: `Linked ${seat.name} to Claude Desktop session.`,
    };
  }

  if (parsed.kind === 'google-antigravity') {
    const key = seatKey(seat.name);
    if (!key) {
      throw new InputError('Seat name cannot be mapped to an Antigravity key.');
    }
    if (!paths.seatChatsFile) {
      throw new InputError('Antigravity seat-chats path is not configured for this office.', { status: 500, code: 'SEAT_CHATS_UNAVAILABLE' });
    }
    withFileLock(paths.seatChatsFile, () => {
      assertNoAgConflict({
        seatChatsFile: paths.seatChatsFile,
        seatId: seat.id,
        seatName: seat.name,
        key,
        conversationId: parsed.conversationId,
      });
      let mode = 0o600;
      let existing = {};
      try {
        if (fs.existsSync(paths.seatChatsFile)) {
          mode = fs.statSync(paths.seatChatsFile).mode & 0o777;
          const parsedFile = JSON.parse(fs.readFileSync(paths.seatChatsFile, 'utf8'));
          if (parsedFile && typeof parsedFile === 'object' && !Array.isArray(parsedFile)) {
            existing = parsedFile;
          }
        }
      } catch {
        existing = {};
      }
      const next = {
        ...existing,
        [key]: parsed.conversationId,
        [seat.name]: parsed.conversationId,
      };
      writeJsonAtomic(paths.seatChatsFile, next, mode);
    });

    const full = typeof store.withConnector === 'function' ? store.withConnector(seat, { full: true }) : seat;
    const explicitProvision = Boolean(
      opts.seatsJson !== undefined
      || opts.mcpConfig !== undefined
      || opts.queueDir !== undefined
      || process.env.STAFFMOR_SEATS_JSON
      || process.env.STAFFMOR_MCP_CONFIG
      || paths.hostScan,
    );
    if (explicitProvision && opts.provision !== false) {
      const workspace = opts.workspace || full.connector?.workspace || seatWorkspaceFor(full.name, paths.home);
      const qDir = opts.queueDir !== undefined
        ? opts.queueDir
        : (paths.seatChatsFile ? path.dirname(paths.seatChatsFile) : AG_QUEUE_DIR());
      provisionSeat(
        {
          seatId: full.id,
          name: full.name,
          workspace,
          platform: 'google',
          connector: full.connector || null,
        },
        {
          home: paths.home,
          ...(opts.seatsJson !== undefined ? { seatsJson: opts.seatsJson } : {}),
          ...(opts.mcpConfig !== undefined ? { mcpConfig: opts.mcpConfig } : {}),
          queueDir: qDir,
          ...(opts.toolsDir !== undefined ? { toolsDir: opts.toolsDir } : {}),
          bootstrapChat: false,
        },
      );
    }

    return {
      ok: true,
      seatId: seat.id,
      seatName: seat.name,
      kind: 'google-antigravity',
      bound: true,
      conversationId: parsed.conversationId,
      message: `Linked ${seat.name} to Antigravity conversation.`,
    };
  }

  if (!paths.ownedFile) {
    throw new InputError('Owned Codex session registry path is not configured for this office.', { status: 500, code: 'OWNED_FILE_UNAVAILABLE' });
  }
  try {
    updateRegistry(paths.ownedFile, (reg) => {
      for (const [otherSeatId, entry] of Object.entries(reg.sessions || {})) {
        if (otherSeatId === seat.id) continue;
        if (!entry || typeof entry !== 'object' || entry.stop) continue;
        if (entry.threadId === parsed.threadId) {
          throw new InputError('That ChatGPT / Codex thread is already linked to another seat.', { status: 409, code: 'SESSION_CONFLICT' });
        }
      }
      const prev = reg.sessions[seat.id] && typeof reg.sessions[seat.id] === 'object' ? reg.sessions[seat.id] : {};
      const next = {
        ...prev,
        threadId: parsed.threadId,
        name: seat.name,
        cwd: parsed.cwd,
        sandbox: 'workspace-write',
        network: true,
        writableRoots: [],
        policy: { type: 'workspaceWrite', networkAccess: true },
        createdAt: prev.createdAt || nowIso,
      };
      delete next.stop;
      reg.sessions[seat.id] = next;
    });
  } catch (e) {
    if (e instanceof InputError) throw e;
    if (e && e.code === 'REGISTRY_BUSY') {
      throw new InputError('The Codex session registry is busy; retry in a moment.', { status: 409, code: 'REGISTRY_BUSY' });
    }
    throw e;
  }

  return {
    ok: true,
    seatId: seat.id,
    seatName: seat.name,
    kind: 'chatgpt',
    bound: true,
    threadId: parsed.threadId,
    cwd: parsed.cwd,
    message: `Linked ${seat.name} to ChatGPT / Codex session.`,
  };
}

export function readBoundDesktopSession(store, seatId, opts = {}) {
  try {
    if (!store || !seatId) return null;
    const rawSeat = typeof store.seat === 'function' ? store.seat(seatId) : null;
    if (!rawSeat) return null;
    const seat = typeof store.withConnector === 'function' ? store.withConnector(rawSeat, { full: true }) : rawSeat;
    const paths = resolvePaths(store, opts, { forWrite: false });
    const storeId = typeof store?.id === 'string' && store.id ? store.id : null;

    if (seat.platform === 'claude') {
      const bridgeCfg = readJsonSafe(paths.bridgeConfigFile);
      if (bridgeCfg && Array.isArray(bridgeCfg.officeClaudeRoutes) && (!storeId || !bridgeCfg.orgId || bridgeCfg.orgId === storeId)) {
        const hit = bridgeCfg.officeClaudeRoutes.find((r) =>
          r
          && typeof r === 'object'
          && r.enabled === true
          && r.seatId === seat.id
          && (!storeId || !r.orgId || r.orgId === storeId)
          && isUuid(r.sessionId)
          && isDesktopId(r.nativeDesktopId),
        );
        if (hit) {
          return {
            kind: 'claude',
            source: 'bridge',
            bound: true,
            enabled: true,
            sessionId: hit.sessionId,
            nativeDesktopId: hit.nativeDesktopId,
            cwd: normalizeCwd(hit.cwd) || null,
          };
        }
      }
      const dynCfg = readJsonSafe(paths.dynamicRoutesFile);
      if (dynCfg && Array.isArray(dynCfg.claudeRoutes)) {
        const hit = dynCfg.claudeRoutes.find((r) =>
          r
          && typeof r === 'object'
          && r.enabled === true
          && r.seatId === seat.id
          && (!storeId || !r.orgId || r.orgId === storeId)
          && isUuid(r.sessionId)
          && isDesktopId(r.nativeDesktopId),
        );
        if (hit) {
          return {
            kind: 'claude',
            source: 'dynamic-routes',
            bound: true,
            enabled: true,
            sessionId: hit.sessionId,
            nativeDesktopId: hit.nativeDesktopId,
            cwd: normalizeCwd(hit.cwd) || null,
            boundAt: hit.boundAt || null,
          };
        }
      }
      return null;
    }

    if (seat.platform === 'chatgpt') {
      const owned = readJsonSafe(paths.ownedFile);
      const entry = owned?.sessions && typeof owned.sessions === 'object' && !Array.isArray(owned.sessions)
        ? owned.sessions[seat.id]
        : null;
      if (entry && typeof entry === 'object' && !entry.stop && typeof entry.threadId === 'string' && entry.threadId.trim()) {
        return {
          kind: 'chatgpt',
          source: 'owned',
          bound: true,
          enabled: true,
          threadId: entry.threadId.trim(),
          cwd: normalizeCwd(entry.cwd) || null,
          boundAt: entry.boundAt || entry.createdAt || null,
        };
      }
      return null;
    }

    if (seat.platform === 'connector' && isGoogleConnector(seat.connector)) {
      const chats = readJsonSafe(paths.seatChatsFile);
      const key = seatKey(seat.name);
      const cid = chats && !Array.isArray(chats)
        ? ((key && chats[key]) || chats[seat.name] || chats[seat.id] || null)
        : null;
      if (typeof cid === 'string' && cid.trim()) {
        return {
          kind: 'google-antigravity',
          source: 'seat-chats',
          bound: true,
          enabled: true,
          conversationId: cid.trim(),
        };
      }
      return null;
    }

    return null;
  } catch {
    return null;
  }
}

export function enrichOnboardingWithBinding(onboarding, boundSession) {
  if (!onboarding || typeof onboarding !== 'object' || !boundSession || boundSession.bound !== true) {
    return onboarding;
  }
  if (boundSession.source !== 'dynamic-routes' && boundSession.source !== 'owned') {
    return onboarding;
  }
  const prevMissing = Array.isArray(onboarding.missing) ? onboarding.missing : [];
  const missing = prevMissing.filter((item) => item !== 'seats.json or bridge route');
  const routeKind = boundSession.kind === 'claude' ? 'claude-desktop' : 'codex';
  const bridgeRoute = onboarding.bridgeRoute || {
    kind: routeKind,
    registered: true,
    enabled: boundSession.enabled !== false,
    source: boundSession.source,
  };
  const platformLabel = boundSession.kind === 'claude' ? 'Claude' : 'ChatGPT';
  const summary = !onboarding.enabled
    ? onboarding.summary
    : missing.length === 0
      ? (onboarding.activityLive
        ? `${onboarding.name} (${platformLabel}) is ready and live (${onboarding.activity?.label || onboarding.activity?.state}).`
        : `${onboarding.name} (${platformLabel}) is configured and ready (awaiting first check-in).`)
      : `${onboarding.name} (${platformLabel}) needs setup: ${missing.join(', ')}.`;

  return {
    ...onboarding,
    bridgeRoute,
    routeRegistered: true,
    checks: {
      ...(onboarding.checks || {}),
      routeRegistered: true,
    },
    missing,
    ready: missing.length === 0,
    summary,
  };
}

export function buildOnboardingPrompt({
  seat,
  org = null,
  domain = 'work',
  workspace = null,
  boundSession = null,
  channelName = null,
  accessKeyPath = null,
  ownerName = process.env.STAFFMOR_OWNER_NAME || '',
} = {}) {
  const name = String(seat?.name || 'Agent').trim();
  const seatId = String(seat?.id || '').trim();
  const orgName = String(org?.name || 'Staffmor').trim();
  const orgId = String(org?.id || '').trim();
  const owner = String(ownerName || '').trim();
  const ownerPossessive = owner ? `${owner}'s` : 'your';
  const ownerRef = owner || 'the owner';
  const key = seatKey(name);
  const domainLabel = domain === 'personal' ? 'Personal' : domain === 'both' ? 'Work & Personal' : 'Work';
  const isGoogle = Boolean(
    boundSession?.kind === 'google-antigravity'
    || (seat?.platform === 'connector' && isGoogleConnector(seat?.connector)),
  );
  const ws = workspace || seat?.connector?.workspace || (key ? `~/.local/share/staffmor/agents/${key}` : null);
  const briefPath = ws ? path.join(ws, 'BRIEF.md') : null;
  const keyPath = accessKeyPath
    || (orgId && seatId ? `data/access/${orgId}/${seatId}` + '.header' : null);

  const lines = [
    `You are ${name}, ${ownerPossessive} ${domainLabel} agent on Staffmor (${orgName}, seat ID ${seatId}).`,
  ];
  if (seat?.job && seat.job !== 'Agent') {
    lines.push(`Role: ${seat.job}.`);
  }
  if (channelName) {
    lines.push(`Private room: #${channelName}.`);
  }
  if (briefPath) {
    lines.push(`Read your workspace brief first: ${briefPath}`);
  }
  if (isGoogle && key) {
    lines.push(`Use your staffmor-${key} MCP tools (${key}_inbox, ${key}_read, ${key}_post, ${key}_ask) to read, post, and file For You asks in Staffmor — they work in direct Antigravity chats as well as Staffmor turns, accept channel="#lab"/"#general"/"dm", and you should never ask ${ownerRef} to copy-paste into Staffmor or use another seat's tools.`);
  } else if (keyPath) {
    lines.push(`Authenticate Staffmor API requests with your own seat header file at ${keyPath} (never print or share its contents) and reply in the Staffmor thread where you are tagged.`);
  } else {
    lines.push('Reply directly in your Staffmor conversation thread whenever you are tagged.');
  }
  if (boundSession?.bound) {
    lines.push('Your desktop session is already linked to Staffmor.');
  }
  lines.push(`Reply in your Staffmor conversation now to confirm you are live and ready. Whenever a decision genuinely needs ${ownerRef}, file an Ask on Staffmor For You.`);
  return lines.join('\n');
}

export function deliverOnboardingToAntigravity(binding, onboardingPrompt, opts = {}) {
  if (!binding || binding.kind !== 'google-antigravity' || !binding.conversationId) {
    return false;
  }
  if (
    process.env.NODE_TEST_CONTEXT
    && opts.queueDir === undefined
    && !process.env.STAFFMOR_AG_QUEUE
  ) {
    return false;
  }
  const qDir = opts.queueDir !== undefined ? opts.queueDir : AG_QUEUE_DIR();
  const prompt = String(onboardingPrompt || '').trim();
  if (!qDir || !prompt) return false;
  return enqueueSidecarSend(qDir, binding.conversationId, `[Staffmor onboarding]\n${prompt}`);
}
