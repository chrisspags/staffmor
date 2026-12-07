import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { newId } from './ids.mjs';
import { InputError, obj, str, clientId as checkClientId, notFound } from './validate.mjs';
import { addOwnerItem, clearOwnerItem } from './owner-items.mjs';
import { firstHearers } from './quiet-hearers.mjs';

const refuse = (status, code, message) => new InputError(message, { status, code });
const newWatchId = () => 'ww_' + randomBytes(12).toString('hex');

const execFileAsync = promisify(execFile);

export const DEFAULT_NUDGE_AFTER_MS = 15 * 60 * 1000;
export const DEFAULT_ESCALATE_AFTER_MS = 45 * 60 * 1000;
export const DEFAULT_OWNER_AFTER_MS = 30 * 60 * 1000;
export const DEFAULT_STALE_AFTER_MS = 4 * 3600 * 1000;
export const DEFAULT_AUTO_ASSIGN_STALE_MS = 60 * 60 * 1000;
export const DEFAULT_BLOCKED_ASK_GRACE_MS = 5 * 60 * 1000;
export const DEFAULT_PROMISE_STALE_MS = 45 * 60 * 1000;
export const DEFAULT_PROMISE_GRACE_MS = 60 * 1000;
export const DEFAULT_ORDER_PICKUP_START_MS = 5 * 60 * 1000;
export const DEFAULT_PASSIVE_GRACE_MS = 45 * 1000;
export const DEFAULT_PASSIVE_MIN_RUN_MS = 120 * 1000;
export const FILE_STABLE_MS = 5000;

const TRIGGER_KINDS = new Set(['pid', 'process_label', 'file', 'peer', 'signal', 'deadline', 'assignment']);
const ACTIVE_STATES = new Set(['watching', 'woken', 'escalated']);

export const WORK_WATCHES_SQL = `
CREATE TABLE IF NOT EXISTS work_watches (
  id TEXT PRIMARY KEY,
  client_id TEXT UNIQUE,
  source TEXT NOT NULL DEFAULT 'explicit',
  title TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  reply_to TEXT,
  source_message_id TEXT,
  owner_seat_id TEXT NOT NULL,
  fallback_seat_id TEXT,
  created_by_seat_id TEXT,
  next_action TEXT NOT NULL,
  trigger_kind TEXT NOT NULL,
  trigger_json TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'watching',
  nudge_after_ms INTEGER NOT NULL DEFAULT ${DEFAULT_NUDGE_AFTER_MS},
  escalate_after_ms INTEGER NOT NULL DEFAULT ${DEFAULT_ESCALATE_AFTER_MS},
  stale_after_ms INTEGER NOT NULL DEFAULT ${DEFAULT_STALE_AFTER_MS},
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  triggered_at TEXT,
  trigger_outcome TEXT,
  trigger_detail TEXT,
  woken_at TEXT,
  wake_message_id TEXT,
  wake_count INTEGER NOT NULL DEFAULT 0,
  last_wake_at TEXT,
  escalated_at TEXT,
  escalate_message_id TEXT,
  owner_item_id TEXT,
  advanced_at TEXT,
  advanced_by TEXT,
  advanced_message_id TEXT,
  chained_watch_id TEXT
);
CREATE INDEX IF NOT EXISTS work_watches_active ON work_watches(state, updated_at) WHERE state IN ('watching', 'woken', 'escalated');
CREATE TABLE IF NOT EXISTS work_watch_jobs (
  job_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  tag TEXT NOT NULL,
  pid INTEGER NOT NULL,
  seat_hint TEXT,
  cmd_preview TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  exited_at TEXT,
  resolved_at TEXT,
  outcome TEXT,
  watch_id TEXT
);
CREATE INDEX IF NOT EXISTS work_watch_jobs_open ON work_watch_jobs(exited_at, resolved_at) WHERE resolved_at IS NULL;
`;

export function ensureWorkWatches(store) {
  if (store.workWatchesReady) return;
  store.db.exec(WORK_WATCHES_SQL);
  const jobCols = new Set(store.db.prepare('PRAGMA table_info(work_watch_jobs)').all().map((c) => c.name));
  if (!jobCols.has('job_kind')) store.db.exec('ALTER TABLE work_watch_jobs ADD COLUMN job_kind TEXT');
  if (!jobCols.has('order_path')) store.db.exec('ALTER TABLE work_watch_jobs ADD COLUMN order_path TEXT');
  store.workWatchesReady = true;
}

export function workWatchSettings(env = process.env) {
  const num = (k, d) => { const v = Number(env[k]); return Number.isFinite(v) && v >= 0 ? v : d; };
  return {
    on: env.STAFFMOR_WORK_WATCHES !== '0',
    localJobs: env.STAFFMOR_WATCH_LOCAL_JOBS !== '0',
    autoCapture: env.STAFFMOR_AUTO_ASSIGN !== '0',
    tickMs: Math.max(1000, num('STAFFMOR_WORK_WATCH_TICK_MS', 15000)),
    firstMs: Math.max(500, num('STAFFMOR_WORK_WATCH_FIRST_MS', 8000)),
    passiveGraceMs: num('STAFFMOR_WORK_WATCH_PASSIVE_GRACE_MS', DEFAULT_PASSIVE_GRACE_MS),
    passiveMinRunMs: num('STAFFMOR_WORK_WATCH_PASSIVE_MIN_RUN_MS', DEFAULT_PASSIVE_MIN_RUN_MS),
    autoAssignStaleMs: num('STAFFMOR_AUTO_ASSIGN_STALE_MS', DEFAULT_AUTO_ASSIGN_STALE_MS),
    blockedAskGraceMs: num('STAFFMOR_BLOCKED_ASK_GRACE_MS', DEFAULT_BLOCKED_ASK_GRACE_MS),
    promiseStaleMs: num('STAFFMOR_PROMISE_STALE_MS', DEFAULT_PROMISE_STALE_MS),
    promiseGraceMs: num('STAFFMOR_PROMISE_GRACE_MS', DEFAULT_PROMISE_GRACE_MS),
    orderPickupStartMs: num('STAFFMOR_ORDER_PICKUP_START_MS', DEFAULT_ORDER_PICKUP_START_MS),
    ownerAfterMs: num('STAFFMOR_WORK_WATCH_OWNER_AFTER_MS', DEFAULT_OWNER_AFTER_MS),
  };
}

const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

const fmtDuration = (ms) => {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 90) return s + 's';
  const m = Math.round(s / 60);
  if (m < 90) return m + ' min';
  const h = Math.floor(m / 60), rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
};

const parseJson = (raw, fallback = {}) => {
  try { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : fallback; } catch { return fallback; }
};

export function extractJobTag(label) {
  const s = String(label || '').trim();
  if (!s) return '';
  const tail = s.includes('/') ? s.split('/').pop() : s;
  const cleaned = tail.replace(/\.md$/i, '').replace(/^ORDER[-_]/i, '').trim();
  const orderCode = cleaned.match(/^([0-9]{4}[A-Za-z0-9]{1,12})(?:[-_]|$)/);
  if (orderCode) return orderCode[1];
  return cleaned;
}

export function parseEtimeSec(raw) {
  const s = String(raw || '').trim();
  if (!s) return 0;
  let days = 0, rest = s;
  if (rest.includes('-')) {
    const [d, r] = rest.split('-', 2);
    days = Number(d) || 0;
    rest = r;
  }
  const parts = rest.split(':').map((x) => Number(x));
  if (parts.some((x) => !Number.isFinite(x))) return 0;
  while (parts.length < 3) parts.unshift(0);
  return Math.max(0, days * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2]);
}

const SHELL_WRAPPER_CMD_RE = /^(?:\/(?:usr\/)?bin\/)?(?:z|ba|da)?sh\b/;
const SHELL_DASH_C_RE = /^(?:\/(?:usr\/)?bin\/)?(?:z|ba|da)?sh\s+-[a-z]*c\b/i;
const HEADLESS_AGENT_CMD_RE = /(?:^|\/)(?:claude\s+-p|customcli\s+exec|codex\s+exec)\b/;
const INTERACTIVE_AGENT_CMD_RE = /(?:claude\.app\/Contents\/MacOS\/claude\b|CodexCLI\.app\/Contents\/MacOS\/codex\b|(?:^|\/)codex\b[^\n]*\bapp-server\b|Antigravity\.app\/|Gemini\.app\/)/;
const AUTONOMOUS_JOB_LAUNCHER_RE = /(?:worker-job|customcli-job|gemini-job)\.py\b/;
const DRIVER_SCRIPT_INTERPRETER_RE = /^(?:(?:\/usr\/bin\/)?env\s+(?:-\S+\s+)*)?(?:\S*\/)?(?:python(?:\d+(?:\.\d+)*)?|node|ruby|perl|(?:z|ba|da)?sh)\b/i;
const DRIVER_SCRIPT_FILE_RE = /(?:^|\s)(?:(?:\.{1,2}|~)?\/|\S*\/)?[A-Za-z0-9._-]+\.(?:py|sh|zsh|bash|mjs|cjs|js|ts|rb|pl)(?:\s|$)/i;
const SYSTEM_CRON_BOUNCER_RE = /(?:\/\.local\/share\/Staffmor-nightly\/|\bnightly_runner\.py\b)/i;

function isSystemCronBouncer(proc, procs) {
  const seen = new Set();
  let cur = proc;
  for (let depth = 0; depth < 12 && cur && !seen.has(cur.pid); depth++) {
    seen.add(cur.pid);
    if (SYSTEM_CRON_BOUNCER_RE.test(cur.cmd || '')) return true;
    cur = procs.get(cur.ppid);
  }
  return false;
}

function findEnclosingJobAncestor(proc, procs, ownBouncerLabel) {
  const wrapsAutonomousWorker = HEADLESS_AGENT_CMD_RE.test(proc.cmd || '');
  const seen = new Set([proc.pid]);
  let cur = procs.get(proc.ppid);
  let crossedNonShell = false;
  for (let depth = 0; depth < 24 && cur && !seen.has(cur.pid); depth++) {
    seen.add(cur.pid);
    const cmd = cur.cmd || '';
    if (AUTONOMOUS_JOB_LAUNCHER_RE.test(cmd)) return null;
    if (/run-on-seat\.sh\s+(?!-)[A-Za-z0-9_-]+\s+/.test(cmd)) return 'run-on-seat';
    if (HEADLESS_AGENT_CMD_RE.test(cmd)) return 'headless-agent';
    if (!wrapsAutonomousWorker && INTERACTIVE_AGENT_CMD_RE.test(cmd)) return 'interactive-agent';
    const bm = cmd.match(/bouncer\.py\s+run\b.*?--label(?:=|\s+)([^\s'"]+)/);
    if (bm) {
      const sameLabelWrapper = ownBouncerLabel && bm[1].toLowerCase() === ownBouncerLabel.toLowerCase() && !crossedNonShell && SHELL_WRAPPER_CMD_RE.test(cmd);
      if (!sameLabelWrapper) return 'bouncer';
    }
    if (
      !wrapsAutonomousWorker
      && !cmd.includes('bouncer.py')
      && !SHELL_DASH_C_RE.test(cmd)
      && DRIVER_SCRIPT_INTERPRETER_RE.test(cmd)
      && DRIVER_SCRIPT_FILE_RE.test(cmd)
    ) {
      return 'driver-script';
    }
    if (!SHELL_WRAPPER_CMD_RE.test(cmd)) crossedNonShell = true;
    cur = procs.get(cur.ppid);
  }
  return null;
}

export function parseLocalJobs(psOutput) {
  const procs = new Map();
  for (const line of String(psOutput || '').split('\n')) {
    const m4 = line.match(/^\s*(\d+)\s+(\d+)\s+((?:\d+-)?\d+:\d+(?::\d+)?)\s+(.*)$/);
    const m3 = !m4 ? line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/) : null;
    if (!m4 && !m3) continue;
    const pid = Number((m4 || m3)[1]), ppid = Number((m4 || m3)[2]);
    const ageSec = m4 ? parseEtimeSec(m4[3]) : 0;
    const cmd = (m4 ? m4[4] : m3[3]).trim();
    if (Number.isSafeInteger(pid) && pid > 0) procs.set(pid, { pid, ppid, ageSec, cmd });
  }
  const ownerHints = new Map();
  for (const p of procs.values()) {
    const nm = p.cmd.match(/(?:worker-job|customcli-job|gemini-job)\.py\s+([A-Za-z0-9_-]+)\s+(\S+)/);
    if (nm) ownerHints.set(nm[2].toLowerCase(), nm[1].toLowerCase());
  }
  const byLabel = new Map();
  const suppressedSubstepKeys = new Set();
  const suppressedSubstepLabels = new Set();
  for (const p of procs.values()) {
    let label = null, seatHint = null, isShellWrapper = false, jobKind = null, orderPath = null;
    const bm = p.cmd.match(/bouncer\.py\s+run\b.*?--label(?:=|\s+)([^\s'"]+)/);
    const sm = !bm
      ? p.cmd.match(/^(?:(?:\/(?:usr\/)?bin\/)?(?:env\s+)?(?:z|ba|da)?sh\s+)?(?:\S*\/)?run-on-seat\.sh\s+([A-Za-z0-9_-]+)\s+((?:\/|~\/|\.\.?\/)[^\n]*?\.md(?:\.running)?)(?:\s|$)/)
      : null;
    const lm = !bm && !sm
      ? p.cmd.match(/(?:^|\s|\/)((?:customcli-run|customcli-job|worker-job|gemini-job)\.py)\s+([^\n]+)/)
      : null;
    if (bm && !bm[1].startsWith('<')) {
      label = bm[1];
      if (isSystemCronBouncer(p, procs)) {
        continue;
      }
      if (findEnclosingJobAncestor(p, procs, label)) {
        suppressedSubstepKeys.add(label + ':' + p.pid);
        suppressedSubstepLabels.add(label.toLowerCase());
        continue;
      }
      jobKind = 'bouncer';
      const parent = procs.get(p.ppid);
      if (parent && parent.cmd.includes('bouncer.py') && parent.cmd.includes(label)) {
        isShellWrapper = false;
      } else if (/^(?:\/bin\/)?(?:z|ba)?sh\s+-c\b/.test(p.cmd)) {
        isShellWrapper = true;
      }
    } else if (sm && !sm[1].startsWith('-')) {
      const parent = procs.get(p.ppid);
      if (parent && parent.cmd.includes('run-on-seat.sh')) continue;
      jobKind = 'run-on-seat';
      orderPath = sm[2].trim().replace(/\.running$/i, '');
      seatHint = sm[1].toLowerCase();
      label = seatHint + '/' + path.basename(orderPath);
    } else if (lm) {
      const scriptName = lm[1].toLowerCase();
      const argRest = lm[2];
      const parent = procs.get(p.ppid);
      if (parent && parent.cmd.includes(lm[1])) continue;
      let hasChildTracked = false;
      for (const q of procs.values()) {
        if (q.pid === p.pid) continue;
        if (!/bouncer\.py\s+run\b|run-on-seat\.sh\b/.test(q.cmd || '')) continue;
        let cur = procs.get(q.ppid);
        for (let d = 0; d < 6 && cur; d++) {
          if (cur.pid === p.pid) { hasChildTracked = true; break; }
          cur = procs.get(cur.ppid);
        }
        if (hasChildTracked) break;
      }
      if (hasChildTracked) continue;
      jobKind = 'seat-launcher';
      seatHint = scriptName.startsWith('customcli') ? 'customcli' : (scriptName.startsWith('worker') ? 'worker' : 'gemini');
      const mdMatch = argRest.match(/((?:\/|~\/|\.\.?\/)[^\n"'`]*?ORDER-[A-Za-z0-9._-]+\.md|(?:\/|~\/|\.\.?\/)[^\n"'`]*?\.md)/i);
      if (mdMatch) orderPath = mdMatch[1].trim();
      const codeMatch = argRest.match(/\bORDER[-_]([A-Za-z0-9_-]{3,24})\b/i)
        || argRest.match(/\b([0-9]{4}[A-Za-z0-9_-]{2,20})\b/);
      const jobTok = orderPath ? path.basename(orderPath) : (codeMatch ? codeMatch[1] : scriptName);
      label = seatHint + '/' + jobTok;
    } else {
      continue;
    }
    const tag = extractJobTag(label);
    if (!seatHint && tag) {
      const low = tag.toLowerCase();
      for (const [k, who] of ownerHints.entries()) {
        if (k === low || low.endsWith(k.replace(/^nba-/, '')) || k.includes(low)) { seatHint = who; break; }
      }
    }
    const entry = {
      jobKey: label + ':' + p.pid,
      label,
      tag,
      pid: p.pid,
      ageMs: Math.round(p.ageSec * 1000),
      seatHint,
      cmdPreview: p.cmd.slice(0, 180),
      jobKind,
      ...(orderPath ? { orderPath } : {}),
      _wrap: isShellWrapper,
    };
    const lowLabel = label.toLowerCase();
    const prev = byLabel.get(lowLabel);
    if (!prev || (prev._wrap && !entry._wrap) || (prev._wrap === entry._wrap && entry.ageMs > prev.ageMs)) {
      byLabel.set(lowLabel, entry);
    }
  }
  const out = [...byLabel.values()].map(({ _wrap, ...j }) => j);
  Object.defineProperty(out, '_suppressedSubstepKeys', { value: suppressedSubstepKeys, enumerable: false });
  Object.defineProperty(out, '_suppressedSubstepLabels', { value: suppressedSubstepLabels, enumerable: false });
  return out;
}

export async function readLocalJobsAsync() {
  try {
    const { stdout } = await execFileAsync('/bin/ps', ['-axo', 'pid=,ppid=,etime=,command='], { timeout: 5000, maxBuffer: 4 * 1024 * 1024 });
    return parseLocalJobs(stdout);
  } catch {
    return null;
  }
}

export function isPidAliveDefault(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === 'EPERM';
  }
}

function watchView(row) {
  if (!row) return null;
  return {
    id: row.id,
    clientId: row.client_id || null,
    source: row.source,
    title: row.title,
    channelId: row.channel_id,
    replyTo: row.reply_to || null,
    sourceMessageId: row.source_message_id || null,
    ownerSeatId: row.owner_seat_id,
    fallbackSeatId: row.fallback_seat_id || null,
    createdBySeatId: row.created_by_seat_id || null,
    nextAction: row.next_action,
    trigger: { kind: row.trigger_kind, ...parseJson(row.trigger_json, {}) },
    state: row.state,
    nudgeAfterMs: row.nudge_after_ms,
    escalateAfterMs: row.escalate_after_ms,
    staleAfterMs: row.stale_after_ms,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    triggeredAt: row.triggered_at || null,
    triggerOutcome: row.trigger_outcome || null,
    triggerDetail: row.trigger_detail || null,
    wokenAt: row.woken_at || null,
    wakeMessageId: row.wake_message_id || null,
    wakeCount: row.wake_count || 0,
    lastWakeAt: row.last_wake_at || null,
    escalatedAt: row.escalated_at || null,
    escalateMessageId: row.escalate_message_id || null,
    ownerItemId: row.owner_item_id || null,
    advancedAt: row.advanced_at || null,
    advancedBy: row.advanced_by || null,
    advancedMessageId: row.advanced_message_id || null,
    chainedWatchId: row.chained_watch_id || null,
  };
}

function generalRoom(store) {
  return store.db.prepare("SELECT * FROM channels WHERE kind = 'room' AND lower(name) = 'general' ORDER BY created_at LIMIT 1").get()
    || store.db.prepare("SELECT * FROM channels WHERE kind = 'room' ORDER BY created_at LIMIT 1").get()
    || null;
}

function resolveSeatRef(store, ref) {
  if (!ref) return null;
  const s = String(ref).trim();
  if (!s) return null;
  const byId = store.seat(s);
  if (byId) return byId;
  return store.db.prepare('SELECT * FROM seats WHERE lower(name) = lower(?) AND enabled = 1 LIMIT 1').get(s) || null;
}

const PURE_ACK_RE = /^(?:yes|no|yeah|yep|nope|ok|okay|k|sure|thanks|thank you|thx|ty|got it|sounds good|looks good|nice|great|awesome|cool|perfect|approved?|go ahead|lgtm|fyi|lol|haha|okay fair enough\b.*|[\d\sa-d.,;]+)[!.?]*$/i;
const PURE_STATUS_Q_RE = /^(?:what(?:'s| is)?\s+(?:the\s+)?status|any\s+(?:progress|update|news)|anything\s+useful|is\s+there\s+anything\s+left|what\s+happened\s+with|what\s+else\s+is\s+there|what\s+do\s+you\s+make\s+of|how(?:'s| is| are)\s+(?:that|it|this|we|the\s+work)\s+(?:looking|going|coming)|did\s+.+\s+(?:finish|ship|land|pass|work)|is\s+.+\s+(?:live|done|ready)|were\s+there\s+not\b|can\s+you\s+see\s+this\s+message|where\s+(?:is|are)|why\s+(?:did|is|does|would|has|have)|what(?:'s| is)\s+your\s+name)\b/i;
const SYSTEM_PROMPT_PASTE_RE = /^(?:You are [A-Z][a-z]+,\s+the owner['’]?s\b|\(\d+\/\d+\s+.*tests?\b|Access blocked:\s+This app)/i;
const BRIDGE_RETRY_OR_REFUSAL_RE = /^(?:Note:\s+This is ordinary internal team\/product work\b[\s\S]*?\bre-sent once as plain quoted text\b|\[Stopped by its app\b|\[Automatic\]\s+)/i;
const MIRRORED_STAFFMOR_HEADER_RE = /\nFrom:\s+[^\n]+\((?:agent|owner|teammate)\)\s+in\s+[^\n]+\nReference:\s+message\s+msg_[a-z0-9]+/i;
const DECLARATIVE_RELEASE_RE = /^(?:RESULT\s*[:—–-]|SHIPPED\s*[:—–-]|DEPLOYED\s*[:—–-]|RELEASED\s*[:—–-])/i;
const DEPLOY_RECEIPT_SENTENCE_RE = /^deploy\s+[0-9a-f]{6,}\b(?:\s*[,;/]\s*rollback\s+[0-9a-f]{6,}\b)?/i;
const CONTEXT_SHARE_INTRO_RE = /^(?:here(?:'s|’s|\s+is|\s+are)\b|fyi\b|for\s+(?:your\s+)?(?:context|reference|info|background|awareness)\b|pasted\s+(?:from|below|context|rules|docs?|info|text)\b|below\s+(?:is|are)\b|attached\s+(?:is|are)\b|see\s+below\b|(?:context|reference|rules|onboarding|docs?|notes?|transcript|excerpt|quote)\s*:)/i;
const PASTED_DOC_PROSE_RE = /(?:\b(?:terms\s+of\s+use|contest\s+rules|prize\s+forfeiture|disqualification|plans\s+requirements|draft\s+start\s+time|entrants?\s+draft|all\s+rights\s+reserved|privacy\s+policy|copyright\s+©)\b|[+-]\d+(?:\.\d+)?\s*pts?\b)/i;
const COMMITMENT_META_REPORT_RE = /\bcommitment\s+(?:check-?in|bumper)\b/i;
const ACTION_VERB_SRC = '(?:build|rebuild|create|make|fix|ship|deploy|implement|add|update|change|refactor|design|redesign|write|draft\\s+(?:a|an|the|this|that|up|out|me|us|our|new|it|them|some)|investigate|audit|debug|clean\\s+up|migrate|wire|set\\s+up|setup|start\\s+work\\s+on|start\\s+(?:working|building)|work\\s+on|work\\s+with|spin\\s+up|launch|generate|produce|prepare|put\\s+together|put\\s+up|take\\s+over|automate|upgrade|polish|optimize|solve\\s+for|review\\s+and\\s+fix|refresh|re-?run|run\\s+(?:the\\s+|a\\s+|an\\s+|swarms?|\\/swarm|tests?|backtest|audit|checks?)|\\/swarm|do\\s+(?:a|an|the|this|that)\\b|publish|post|record|deliver|sync|handle|finish|complete|remove|delete|clear|replace|verify|trace|read\\s+all|order\\s+(?:both|that|this|it)|get\\s+(?:this|that|it|them|\\S+)\\s+(?:updated|fixed|done|built|shipped|deployed|live|published|working|running|setup|set\\s+up|onboarded|sorted|resolved|cleaned\\s+up))';
const REQUEST_CLAUSE_RE = new RegExp(
  '(?:^|[.!?\\n,]\\s*|\\b(?:pls|please|can\\s+you|could\\s+you|would\\s+you|can\\s+we|could\\s+we|i\\s+want\\s+you\\s+to|i\\s+need\\s+you\\s+to|i\\s+need\\s+(?:to|this|that)|you\\s+should|you\\s+have\\s+to|you\\s+need\\s+to|let\'?s|go\\s+ahead\\s+and|need\\s+you\\s+to|try\\s+to|make\\s+sure\\s+(?:to|you)|yes\\s*,?\\s*|yeah\\s*,?\\s*|also\\s*,?\\s*|first\\s*:\\s*|second\\s*:\\s*|have\\s+@?[A-Za-z][A-Za-z0-9_-]{1,20})\\s+(?:really\\s+|also\\s+|just\\s+|pls\\s+|please\\s+|fucking\\s+)?)'
  + ACTION_VERB_SRC + '\\b',
  'i',
);
const DIRECT_NEED_RE = /\b(?:start\s+work\s+on|build\s+(?:it|them|this)|make\s+it\s+(?:happen|work|look)|ship\s+(?:it|this|them)|fix\s+(?:it|this|them)|get\s+(?:this|it|them)\s+(?:updated|done|live|fixed|built|shipped|deployed|working|sorted)|do\s+an?\s+[a-z0-9][a-z0-9\s-]{2,32}|\/swarm\s+on\b|run\s+(?:the\s+)?(?:wave\s+\d+\s+)?\/?swarms?\b|work\s+with\s+[A-Z][a-z]+\s+on|there\s+needs?\s+to\s+be\b|this\s+(?:really\s+)?needs?\s+to\s+be\b|needs?\s+to\s+be\s+(?:torn\s+down|rebuilt|fixed|updated|added|shipped|done|cleaned|removed)|i\s+need\s+(?:to\s+add|this|that)\b|have\s+[A-Za-z][A-Za-z0-9_-]{1,20}\s+(?:do|handle|fix|build|update|ship|run|take)\b|yes\s*,?\s*order\s+(?:both|that|this|it)\b)\b/i;
const DELIVERABLE_HINT_RE = /\b(?:build|rebuild|create|make|fix|ship|deploy|implement|add|update|updated|change|refactor|design|redesign|write|draft|audit|debug|clean\s+up|migrate|wire|set\s+up|setup|launch|generate|produce|put\s+up|automate|upgrade|polish|optimize|refresh|re-?run|run|\/swarm|swarms?|do\s+(?:a|an|the)\b|publish|post|record|deliver|sync|handle|finish|complete|remove|delete|replace|verify|screenshot|guide|stream|revise|order|https?:\/\/)/i;
const KICKOFF_ONLY_RE = /\b(?:got\s+it|on\s+it|starting|started|kicking\s+off|kicked\s+off|pulling|digging\s+into|checking|working\s+on|looking\s+into|reading\s+the\s+live|investigating|auditing|order\s+(?:is\s+)?written|queued|next\s+free\s+seat|customcli\s+has|handed\s+(?:to|off)|delegated|one\s+owner|unless\s+you\s+want\s+it|who\s+owns|will\s+(?:build|check|fix|start|post|run|update|ship|deploy|take|handle)|i['’]ll\s+(?:build|check|fix|start|post|run|pull|dig|take|handle|own|update|ship|deploy)|let\s+me\s+(?:check|look|pull|read|trace)|spawning|swarming|in\s+flight|in\s+progress)\b/i;
const BLOCKED_CUE_RE = /\b(?:stopped\s+(?:where|at|because|on)|blocked\s+(?:on|by)|hit\s+a\s+(?:wall|blocker|limit)|can['’]?t\s+(?:access|reach|sign\s+in|log\s+in|deploy|ship|complete|finish|proceed)|couldn['’]?t\s+(?:load|access|reach|run|open|finish|complete)|needs?\s+(?:you|owner)\s+to|sign\s+in\s+(?:once|to|on)|log\s+in\s+(?:once|to|on)|oauth\s+(?:error|failed|blocked)|access\s+blocked|waiting\s+on\s+(?:owner|you|sign[- ]?in|login)|stuck\s+(?:on|at)|paused\s+(?:on|at|pending))\b/i;
const NEEDS_OWNER_BLOCKER_RE = /\b(?:needs?\s+(?:you|owner)\s+to|open\s+.*(?:browser|pane|app).*(?:sign\s+in|log\s+in)|sign\s+in\s+once|waiting\s+on\s+(?:owner|you|your)|need\s+your\s+(?:call|approval|sign[- ]?off|login|sign[- ]?in))\b/i;
const NEGATED_DONE_RE = /\b(?:not\s+(?:yet\s+)?(?:shipped|deployed|live|done|finished|completed|fixed|updated)|hasn['’]?t\s+(?:shipped|landed|deployed|finished)|haven['’]?t\s+(?:shipped|deployed|finished)|never\s+(?:got\s+done|shipped|finished)|didn['’]?t\s+(?:ship|deploy|finish|complete)|still\s+(?:blocked|stopped|broken|failing|open|pending|running|in\s+progress))\b/i;
const FUTURE_TENSE_DONE_RE = /\b(?:will|going\s+to|plan\s+to|once|before|until|want\s+to|need\s+to|should)\s+(?:be\s+)?(?:shipped|deployed|live|published|updated|completed|finished)\b/i;
const COMPLETION_CUE_RE = /\b(?:is\s+live|now\s+live|live\s+(?:now|at|on)\b|shipped\b|deployed\b|pushed\s+(?:live|to\s+main|to\s+prod)|updated\s+and\s+(?:live|verified|deployed)|fixed\s+and\s+(?:verified|live|deployed|tested)|built\s+and\s+(?:verified|live|deployed)|published\s+(?:live|at|to)\b|done\s+(?:and\s+)?(?:verified|live|deployed)|completed\s+and\s+verified|verified\s+complete(?:d)?\b|complete(?:d)?\s+and\s+verified\b|marked\s+(?:as\s+)?handled\b|all\s+\d+\/\d+\s+(?:tests?|checks?|suites?)\s+(?:pass|passed|green)|build\s+[0-9a-f]{8,}\b|commit\s+[0-9a-f]{7,}\b|approve(?:d)?\s+(?:filed|card|ready)|filed\s+(?:approve|on\s+for\s+you)|ready\s+for\s+(?:your\s+)?(?:review|approve|pick))\b/i;
const SEPARATE_CASE_NOTE_RE = /\b(?:separate|underlying|unrelated|original)\s+(?:[a-z0-9-]+\s+){0,4}(?:case|issue|ticket|investigation|thread|product|item|bug|work)\b/i;
const SUPPORT_INTAKE_ENVELOPE_KINDS = new Set(['support-live-intake', 'support-producer-canary', 'support-forward-only']);
const REVIEW_HANDOFF_DONE_RE = /(?:\bRESULT\s*[:—–-]\s*\d+\s+findings?\s*,\s*(?:CLEAR|HOLD)\b|\b(?:written|saved)\s*[:—–-]?\s*[^\n]*\b(?:HANDOFF|REVIEW)\.md\b|\b(?:HANDOFF|REVIEW)\.md\s+(?:is\s+)?(?:written|saved|landed|present)\b)/i;
const EXPLICIT_CLOSURE_RE = /\b(?:is\s+closed(?:\s+with\s+both\s+halves)?|closed\s+with\s+both\s+halves|review\s+is\s+complete|task\s+is\s+closed|marked\s+(?:closed|complete|done))\b/i;
const AGENT_PROMISE_RE = /(?:\b(?:i['’]?ll|i\s+will|we['’]?ll|we\s+will|will)\s+(?:post|report|reply|drop|share|update|send|bring|come)\s+(?:back\s+)?(?:the\s+|that\s+|a\s+)?(?:result|results|verdict|output|update|status|it|that|back|here|in\s+this\s+thread|under\s+this\s+thread)\b|\b(?:i['’]?ll|i\s+will|will)\s+(?:reply|post|update)\s+(?:right\s+)?(?:here|back\s+here|in\s+this\s+thread)\b|\b(?:posting|reporting)\s+(?:the\s+)?(?:result|results|verdict|output|update)\s+(?:here|back\s+here|in\s+this\s+thread)\s+(?:once|when|as\s+soon\s+as)\b|\b(?:once|when|as\s+soon\s+as)\b[^\n]{2,100}\b(?:finishes?|completes?|done|lands?|exits?|returns?)\s*,?\s*(?:i['’]?ll|i\s+will|will)\s+(?:post|reply|report|share|update)\b)/i;
const AGENT_PROMISE_NEGATED_RE = /\b(?:already\s+posted|posted\s+above|won['’]?t\s+post|don['’]?t\s+need\s+to\s+post)\b/i;
const QUOTED_EXAMPLE_RE = /(?:"[^"\n]{1,180}"|“[^”\n]{1,180}”|`[^`\n]{1,180}`)/g;
const GENERIC_JOB_LABEL_SLUGS = new Set(['cli', 'clis', 'job', 'jobs', 'seat', 'seats', 'run', 'runs', 'label', 'tag']);
const JOB_LABEL_IN_TEXT_RE = /\b((?:customcli|gemini|worker|code|primary|data|design|growth|codex\d)\/[A-Za-z0-9][A-Za-z0-9._-]{1,64})\b/i;
const OWNER_CLOSE_RE = /^(?:never\s*mind|cancel\s+(?:that|this|it)|stop\s+(?:that|this|it)|drop\s+(?:that|this|it)|all\s+good|we['’]?re\s+(?:good|done)|looks\s+good(?:,\s*done)?|done\s+with\s+(?:that|this|it))[!.?]*$/i;
const STOP_WORDS = new Set([
  'about', 'after', 'again', 'all', 'also', 'always', 'and', 'are', 'build', 'but', 'can', 'check', 'could',
  'create', 'finish', 'first', 'for', 'from', 'get', 'have', 'her', 'here', 'his', 'how', 'http', 'https',
  'into', 'just', 'know', 'like', 'make', 'mean', 'more', 'need', 'next', 'not', 'now', 'only', 'onto',
  'our', 'out', 'please', 'pls', 'really', 'seats', 'should', 'some', 'start', 'tell', 'that', 'the',
  'their', 'them', 'then', 'there', 'these', 'they', 'this', 'very', 'want', 'well', 'were', 'what',
  'when', 'where', 'which', 'while', 'who', 'why', 'with', 'work', 'would', 'www', 'yes', 'you', 'your',
]);
const HANDOFF_DIRECTIVE_RE = /\b(?:(?:tell|flag|ping|notify)\s+(@?[A-Za-z][A-Za-z0-9_-]{1,24})|let\s+(@?[A-Za-z][A-Za-z0-9_-]{1,24})\s+know)\b/gi;
const DELEGATE_HAVE_RE = /\bhave\s+@?([A-Za-z][A-Za-z0-9_-]{1,24})\s+(?:do|handle|fix|build|update|ship|run|take|own)\b/gi;
const HANDOFF_NON_TARGET = new Set([
  'me', 'us', 'him', 'her', 'them', 'you', 'it', 'this', 'that', 'all', 'everyone', 'someone', 'anyone',
  'nobody', 'owner', 'the', 'my', 'your', 'our', 'their', 'a', 'an', 'to', 'if', 'whether', 'about',
  'how', 'what', 'when', 'where', 'why', 'seats', 'team', 'people',
]);
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isAutomaticMessage = (m) => /^\[Automatic\]\s+/i.test(String(m?.text || '').trim());
const isStoppedByAppMessage = (m) => /^\[Stopped by its app\b/i.test(String(m?.text || '').trim());
const isMirroredBridgeRetryText = (text) => {
  const clean = String(text || '').replace(/^\[Mirrored from desktop\s*[—–-]\s*owner\]\s*/i, '').trim();
  return BRIDGE_RETRY_OR_REFUSAL_RE.test(clean) || MIRRORED_STAFFMOR_HEADER_RE.test(clean);
};
const isSyntheticIntakeEnvelopeText = (text) => {
  const clean = String(text || '').replace(/^\[Mirrored from desktop\s*[—–-]\s*owner\]\s*/i, '').trim();
  if (!clean.startsWith('{') || !clean.endsWith('}')) return false;
  try {
    const obj = JSON.parse(clean);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    if (typeof obj.kind === 'string' && SUPPORT_INTAKE_ENVELOPE_KINDS.has(obj.kind)) return true;
    if (typeof obj.relayEventId === 'string' && obj.relayEventId.startsWith('discord:') && typeof obj.intakeSource === 'string') return true;
  } catch {}
  return false;
};
const isGptSeat = (seat) => String(seat?.platform || '').toLowerCase() === 'chatgpt';
const watchItemRef = (watch, trig = null) => {
  const tr = trig || parseJson(watch?.trigger_json, {});
  const parts = [];
  if (tr?.taskRef) parts.push(String(tr.taskRef));
  if (watch?.source_message_id) parts.push(`message ${watch.source_message_id}`);
  return parts.length ? `${watch.id} (${parts.join(', ')})` : String(watch?.id || 'item');
};

export function extractTaskRef(text) {
  const s = String(text || '');
  const reviewPath = s.match(/\/(?:reviews|work-root)\/([A-Za-z0-9][A-Za-z0-9._-]{3,48})(?:\/|\b)/);
  if (reviewPath) return reviewPath[1];
  const orderFile = s.match(/\bORDER[-_]([A-Za-z0-9][A-Za-z0-9._-]{2,32})(?:\.md|\b)/i);
  if (orderFile) return orderFile[1];
  const reviewTag = s.match(/\b(?:pair\s+review|after-live\s+review|review\s+pair)\s+([A-Za-z0-9][A-Za-z0-9._-]{3,36})\b/i);
  if (reviewTag && /\d/.test(reviewTag[1])) return reviewTag[1];
  const codeTag = s.match(/\b(\d{4}[A-Za-z][A-Za-z0-9_-]{1,20})\b/);
  if (codeTag && !/^\d{4}px$/i.test(codeTag[1])) return codeTag[1];
  return null;
}

function collectWatchItemMessageIds(store, row) {
  const ids = new Set([row.source_message_id, row.reply_to, row.wake_message_id, row.escalate_message_id].filter(Boolean));
  try {
    if (row.source_message_id) {
      const src = store.messageRow(row.source_message_id);
      if (src?.reply_to) ids.add(src.reply_to);
    }
    const watchMsgs = store.db.prepare(`
      SELECT id FROM messages
      WHERE channel_id = ?
        AND retracted_at IS NULL
        AND context IS NOT NULL
        AND json_extract(context, '$.workWatch.id') = ?
      ORDER BY seq DESC
      LIMIT 20
    `).all(row.channel_id, row.id);
    for (const wm of watchMsgs) if (wm?.id) ids.add(wm.id);
  } catch {}
  return [...ids];
}

export function lastTurnWasRefusedForWatch(store, row, seatId) {
  if (!row || !seatId) return null;
  const itemIds = collectWatchItemMessageIds(store, row);
  if (!itemIds.length) return null;
  const marks = itemIds.map(() => '?').join(',');

  let latestRefusalMs = 0;
  let latestRefusalAt = null;
  let latestRefusalReason = null;

  try {
    const declined = store.db.prepare(`
      SELECT o.declined_at, o.declined_reason
      FROM notices n
      JOIN notice_outcomes o ON o.notice_id = n.id
      JOIN messages m ON m.id = n.message_id
      WHERE n.seat_id = ?
        AND o.declined_at IS NOT NULL
        AND (n.message_id IN (${marks}) OR n.step_id IN (${marks}) OR m.reply_to IN (${marks}))
      ORDER BY o.declined_at DESC
      LIMIT 1
    `).get(seatId, ...itemIds, ...itemIds, ...itemIds);
    if (declined?.declined_at) {
      const ms = Date.parse(declined.declined_at) || 0;
      if (ms >= latestRefusalMs) {
        latestRefusalMs = ms;
        latestRefusalAt = declined.declined_at;
        latestRefusalReason = declined.declined_reason || 'turn refused';
      }
    }
  } catch {}

  try {
    const stopped = store.db.prepare(`
      SELECT id, text, created_at
      FROM messages
      WHERE author = 'assistant'
        AND speaker_seat_id = ?
        AND retracted_at IS NULL
        AND reply_to IN (${marks})
      ORDER BY seq DESC
      LIMIT 12
    `).all(seatId, ...itemIds);
    for (const m of stopped) {
      if (!isStoppedByAppMessage(m)) continue;
      const ms = Date.parse(m.created_at) || 0;
      if (ms >= latestRefusalMs) {
        latestRefusalMs = ms;
        latestRefusalAt = m.created_at;
        latestRefusalReason = clip(m.text, 200);
      }
      break;
    }
  } catch {}

  if (!latestRefusalMs || !latestRefusalAt) return null;

  try {
    const room = store.channel(row.channel_id);
    const isDirect = Boolean(room && room.kind === 'direct');
    const later = store.db.prepare(`
      SELECT id, channel_id, reply_to, text, context, created_at
      FROM messages
      WHERE author = 'assistant'
        AND speaker_seat_id = ?
        AND retracted_at IS NULL
        AND created_at > ?
      ORDER BY seq ASC
      LIMIT 40
    `).all(seatId, latestRefusalAt);
    const trig = parseJson(row.trigger_json, {});
    const keywords = Array.isArray(trig.keywords) ? trig.keywords : [];
    const idSet = new Set(itemIds);
    for (const m of later) {
      if (isPickupOnlyMessage(m) || isAutomaticMessage(m) || isStoppedByAppMessage(m)) continue;
      const onThread = Boolean(m.reply_to && idSet.has(m.reply_to));
      const onDmRelevant = isDirect && m.channel_id === row.channel_id && (
        !keywords.length
        || keywords.some((k) => k.length >= 3 && String(m.text || '').toLowerCase().includes(k))
      );
      if (onThread || onDmRelevant) return null;
    }
  } catch {}

  return { refused: true, at: latestRefusalAt, reason: latestRefusalReason };
}

function clearWatchOwnerItem(store, watchId, by) {
  const cid = 'work-watch:' + watchId;
  let cleared = 0;
  cleared += clearOwnerItem(store, { source: 'seat', clientId: cid }, by);
  cleared += clearOwnerItem(store, { source: 'commitment', clientId: cid }, by);
  return cleared;
}

function hasOpenDeliveryOrQuietOwnerAlert(store, cur, now) {
  try {
    if (cur.source_message_id) {
      const exact = store.db.prepare(`
        SELECT id FROM owner_items
        WHERE cleared_at IS NULL
          AND (
            (source = 'quiet' AND client_id LIKE ?)
            OR (source = 'delivery-fail' AND client_id IN (SELECT 'delivery-fail-' || id FROM notices WHERE message_id = ?))
          )
        LIMIT 1
      `).get('quiet-' + cur.source_message_id + '-%', cur.source_message_id);
      if (exact) return exact.id;
    }
    if (cur.owner_seat_id) {
      const floorIso = cur.created_at || new Date(now - 6 * 3600e3).toISOString();
      const bySeat = store.db.prepare(`
        SELECT id FROM owner_items
        WHERE cleared_at IS NULL
          AND source IN ('delivery-fail', 'quiet')
          AND speaker_seat_id = ?
          AND created_at >= ?
        ORDER BY created_at DESC
        LIMIT 1
      `).get(cur.owner_seat_id, floorIso);
      if (bySeat) return bySeat.id;
    }
  } catch {}
  return null;
}

function isVerifiedCompletionText(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  if (REVIEW_HANDOFF_DONE_RE.test(s) && !NEGATED_DONE_RE.test(s)) return true;
  const matchesDonePara = (p) => {
    if (!COMPLETION_CUE_RE.test(p)) return false;
    if (NEGATED_DONE_RE.test(p)) return false;
    if (BLOCKED_CUE_RE.test(p)) return false;
    if (FUTURE_TENSE_DONE_RE.test(p) && !/\b(?:is\s+live|now\s+live|live\s+now|pushed\s+live|fixed\s+and\s+(?:verified|live)|updated\s+and\s+(?:verified|live)|deployed\s+and\s+(?:verified|live)|verified\s+complete(?:d)?|complete(?:d)?\s+and\s+verified|build\s+[0-9a-f]{8,}|commit\s+[0-9a-f]{7,}|all\s+\d+\/\d+\s+(?:tests?|checks?|suites?)\s+(?:pass|passed|green))\b/i.test(p)) {
      return false;
    }
    return true;
  };
  if (matchesDonePara(s)) return true;
  const paras = s.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paras.length >= 2 && paras.some(matchesDonePara)) {
    const otherNegatedOrBlocked = paras.some((p) => {
      if (matchesDonePara(p)) return false;
      if (!NEGATED_DONE_RE.test(p) && !BLOCKED_CUE_RE.test(p)) return false;
      return !SEPARATE_CASE_NOTE_RE.test(p);
    });
    if (!otherNegatedOrBlocked) return true;
  }
  return false;
}

function summarizeUrlForTitle(urlStr) {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.replace(/^www\./i, '');
    const p = u.pathname.replace(/\/+$/, '');
    return p && p !== '/' ? host + p : host;
  } catch {
    return '';
  }
}

export function extractAssignmentKeywords(text) {
  const clean = String(text || '')
    .replace(/^\[Mirrored from desktop\s*[—–-]\s*owner\]\s*/i, '')
    .replace(/@[A-Za-z0-9_.-]+/g, ' ')
    .replace(/https?:\/\//gi, ' ');
  const tokens = clean.toLowerCase().match(/[a-z0-9][a-z0-9._-]{1,28}/g) || [];
  const out = [];
  for (const raw of tokens) {
    for (const part of raw.split(/[./_-]+/)) {
      const tok = part.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
      if (tok.length < 3 || STOP_WORDS.has(tok) || /^(?:com|org|net|io|dev|html|php)$/.test(tok) || out.includes(tok)) continue;
      out.push(tok);
      if (out.length >= 10) return out;
    }
  }
  return out;
}

function extractHandoffTargets(store, row) {
  const sourceMsg = row.source_message_id ? store.messageRow(row.source_message_id) : null;
  const combined = [row.title || '', sourceMsg?.text || ''].filter(Boolean).join('\n');
  if (!combined) return [];
  const ownerName = (store.seat(row.owner_seat_id)?.name || '').toLowerCase();
  let seatNames = new Set();
  try {
    seatNames = new Set(store.db.prepare('SELECT lower(name) AS n FROM seats').all().map((r) => r.n).filter(Boolean));
  } catch {}
  const targets = [];
  HANDOFF_DIRECTIVE_RE.lastIndex = 0;
  let m;
  while ((m = HANDOFF_DIRECTIVE_RE.exec(combined)) !== null) {
    const raw = (m[1] || m[2] || '').trim();
    const hasAt = raw.startsWith('@');
    const name = raw.replace(/^@+/, '');
    const low = name.toLowerCase();
    if (!low || low.length < 2 || low === ownerName || HANDOFF_NON_TARGET.has(low)) continue;
    const looksProperName = hasAt || seatNames.has(low) || /^[A-Z][A-Za-z0-9_-]{1,}$/.test(name);
    if (!looksProperName) continue;
    if (!targets.includes(low)) targets.push(low);
  }
  return targets;
}

function findActionDirectiveSentence(text) {
  const sentences = String(text || '')
    .replace(/@[A-Za-z0-9_.-]+/g, '')
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return sentences.find((s) => {
    if (DEPLOY_RECEIPT_SENTENCE_RE.test(s)) return false;
    if (PURE_STATUS_Q_RE.test(s) && !DIRECT_NEED_RE.test(s)) return false;
    if (DIRECT_NEED_RE.test(s)) return true;
    return REQUEST_CLAUSE_RE.test(s);
  }) || null;
}

function stripFencedAndLongQuotes(text) {
  const withoutFences = String(text || '').replace(/```[\s\S]*?```/g, '\n');
  const lines = withoutFences.split(/\r?\n/);
  const kept = [];
  let i = 0;
  while (i < lines.length) {
    if (/^\s*>/.test(lines[i])) {
      let j = i;
      while (j < lines.length && (/^\s*>/.test(lines[j]) || !lines[j].trim())) j++;
      const quoteCount = lines.slice(i, j).filter((l) => /^\s*>/.test(l)).length;
      if (quoteCount >= 3) {
        kept.push('');
        i = j;
        continue;
      }
    }
    kept.push(lines[i]);
    i++;
  }
  return kept.join('\n').trim();
}

function extractOwnerDirectiveSurface(clean) {
  const stripped = stripFencedAndLongQuotes(clean);
  if (!stripped) return { pastedContext: true, surface: '' };
  const paras = stripped.split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean);
  if (!paras.length) return { pastedContext: true, surface: '' };

  const first = paras[0];
  const last = paras[paras.length - 1];
  const firstNoMentions = first.replace(/@[A-Za-z0-9_.-]+/g, '').trim();
  const hasClosingDirective = paras.length >= 2
    && last.length <= 280
    && !PASTED_DOC_PROSE_RE.test(last)
    && Boolean(findActionDirectiveSentence(last));

  if (paras.length >= 2 && CONTEXT_SHARE_INTRO_RE.test(firstNoMentions) && !findActionDirectiveSentence(first)) {
    if (hasClosingDirective) return { pastedContext: false, surface: last };
    return { pastedContext: true, surface: '' };
  }
  const rawLines = stripped.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (rawLines.length >= 2) {
    const firstLineNoMentions = rawLines[0].replace(/@[A-Za-z0-9_.-]+/g, '').trim();
    const restText = rawLines.slice(1).join('\n');
    if (CONTEXT_SHARE_INTRO_RE.test(firstLineNoMentions) && !findActionDirectiveSentence(rawLines[0]) && (restText.length >= 160 || PASTED_DOC_PROSE_RE.test(restText))) {
      return { pastedContext: true, surface: '' };
    }
  }

  const lineCount = stripped.split(/\r?\n/).length;
  const isLargePaste = (stripped.length >= 700 && paras.length >= 3)
    || (stripped.length >= 1200 && paras.length >= 2)
    || (lineCount >= 12 && stripped.length >= 600);
  if (isLargePaste) {
    const firstOk = first.length <= 360 && !PASTED_DOC_PROSE_RE.test(first) && Boolean(findActionDirectiveSentence(first));
    if (firstOk) return { pastedContext: false, surface: first };
    if (hasClosingDirective) return { pastedContext: false, surface: last };
    return { pastedContext: true, surface: '' };
  }

  if (stripped.length >= 500 && PASTED_DOC_PROSE_RE.test(stripped)) {
    const firstLine = stripped.split(/\r?\n/)[0]?.trim() || '';
    if (firstLine.length <= 240 && !PASTED_DOC_PROSE_RE.test(firstLine) && findActionDirectiveSentence(firstLine)) {
      return { pastedContext: false, surface: firstLine };
    }
    return { pastedContext: true, surface: '' };
  }

  return { pastedContext: false, surface: stripped };
}

export function detectOwnerAssignment(text, { isDirect = false, hasMention = false } = {}) {
  const raw = String(text || '').trim();
  if (!raw) return { isAssignment: false, reason: 'empty' };
  const clean = raw.replace(/^\[Mirrored from desktop\s*[—–-]\s*owner\]\s*/i, '').trim();
  if (SYSTEM_PROMPT_PASTE_RE.test(clean)) return { isAssignment: false, reason: 'system-paste' };
  if (isMirroredBridgeRetryText(clean)) return { isAssignment: false, reason: 'bridge-retry-mirror' };
  if (isSyntheticIntakeEnvelopeText(clean)) return { isAssignment: false, reason: 'intake-envelope' };
  if (DECLARATIVE_RELEASE_RE.test(clean)) return { isAssignment: false, reason: 'declarative-result' };
  const bodyNoMentions = clean.replace(/@[A-Za-z0-9_.-]+/g, '').replace(/\s+/g, ' ').trim();
  if (bodyNoMentions.length < 8) return { isAssignment: false, reason: 'too-short' };
  if (PURE_ACK_RE.test(bodyNoMentions)) return { isAssignment: false, reason: 'ack' };
  if (OWNER_CLOSE_RE.test(bodyNoMentions)) return { isAssignment: false, reason: 'close' };

  const { pastedContext, surface } = extractOwnerDirectiveSurface(clean);
  if (pastedContext) return { isAssignment: false, reason: 'pasted-context' };

  const actionSentence = findActionDirectiveSentence(surface);
  if (!actionSentence) return { isAssignment: false, reason: 'no-action-directive' };

  if (!isDirect && !hasMention) return { isAssignment: false, reason: 'unaddressed-room-message' };

  const urlMatch = clean.match(/https?:\/\/[^\s<>)]+/i);
  const urlHint = urlMatch ? summarizeUrlForTitle(urlMatch[0]) : '';
  const taskRef = extractTaskRef(clean);
  const strippedSentence = actionSentence
    .replace(/^(?:>\s*)+/, '')
    .replace(/https?:\/\/[^\s<>)]+/gi, '')
    .replace(/^(?:yes\s*,?\s*|yeah\s*,?\s*|also\s*,?\s*|pls\s+|please\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+|can\s+we\s+|could\s+we\s+|i\s+want\s+you\s+to\s+|i\s+need\s+you\s+to\s+|you\s+should\s+|let'?s\s+|go\s+ahead\s+and\s+)+/i, '')
    .replace(/^(?:since\s+[^,]+,\s*)/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  let titleRaw = strippedSentence || bodyNoMentions.replace(/^(?:>\s*)+/, '').replace(/https?:\/\/[^\s<>)]+/gi, '').trim();
  if (urlHint && !titleRaw.toLowerCase().includes(urlHint.toLowerCase().slice(0, 14))) {
    titleRaw = titleRaw ? `${titleRaw} (${urlHint})` : urlHint;
  }
  const normalizedTitle = titleRaw.charAt(0).toUpperCase() + titleRaw.slice(1);
  const withRef = taskRef && !normalizedTitle.toLowerCase().includes(taskRef.toLowerCase())
    ? `[${taskRef}] ${normalizedTitle}`
    : normalizedTitle;
  const title = clip(withRef, 96) || clip(bodyNoMentions, 96);

  HANDOFF_DIRECTIVE_RE.lastIndex = 0;
  const hasHandoff = HANDOFF_DIRECTIVE_RE.test(clean);
  HANDOFF_DIRECTIVE_RE.lastIndex = 0;
  const hasDeliverable = DELIVERABLE_HINT_RE.test(clean);
  const commitmentKind = hasHandoff && !hasDeliverable ? 'handoff' : 'deliverable';

  const kw = extractAssignmentKeywords(clean);
  if (taskRef) {
    const lowRef = taskRef.toLowerCase();
    if (!kw.includes(lowRef)) kw.unshift(lowRef);
  }
  return {
    isAssignment: true,
    title,
    taskRef,
    commitmentKind,
    keywords: kw.slice(0, 12),
    reason: 'matched-directive',
  };
}

function collectCoOwnersForMessage(store, message, { room, isDirect }) {
  const ordered = [];
  const pushSeat = (sid) => {
    if (!sid) return;
    const s = store.seat(sid);
    if (s && s.enabled && !ordered.includes(s.id)) ordered.push(s.id);
  };
  if (isDirect && room.seat_id) {
    pushSeat(room.seat_id);
  } else {
    if (message.assigneeId) pushSeat(message.assigneeId);
    const noticed = store.db.prepare('SELECT seat_id FROM notices WHERE message_id = ? AND seat_id IS NOT NULL ORDER BY seq ASC').all(message.id);
    for (const n of noticed) pushSeat(n.seat_id);
  }
  const text = String(message.text || '');
  DELEGATE_HAVE_RE.lastIndex = 0;
  let m;
  while ((m = DELEGATE_HAVE_RE.exec(text)) !== null) {
    const ref = resolveSeatRef(store, m[1]);
    if (ref && ref.enabled && store.visible({ seatId: ref.id }, room)) pushSeat(ref.id);
  }
  DELEGATE_HAVE_RE.lastIndex = 0;
  return ordered;
}

export function maybeCaptureOwnerAssignment(store, message, { settings = workWatchSettings(), askedAt = null } = {}) {
  if (!settings.on || !settings.autoCapture || !message || !message.id) return null;
  if (message.author !== 'owner' || message.kind !== 'message') return null;
  ensureWorkWatches(store);

  const room = store.channel(message.channelId);
  if (!room) return null;
  const isDirect = room.kind === 'direct';

  const rawText = String(message.text || '').trim();
  const isMirroredOwner = /^\[Mirrored from desktop\s*[—–-]\s*owner\]/i.test(rawText);
  const cleanText = rawText.replace(/^\[Mirrored from desktop\s*[—–-]\s*owner\]\s*/i, '').trim();
  if (OWNER_CLOSE_RE.test(cleanText)) {
    const t = store.clock().toISOString();
    const openAuto = message.replyTo
      ? store.db.prepare("SELECT * FROM work_watches WHERE source = 'owner-auto' AND channel_id = ? AND (reply_to = ? OR source_message_id = ?) AND state IN ('watching', 'woken', 'escalated')").all(room.id, message.replyTo, message.replyTo)
      : store.db.prepare("SELECT * FROM work_watches WHERE source = 'owner-auto' AND channel_id = ? AND state IN ('watching', 'woken', 'escalated')").all(room.id);
    for (const w of openAuto) {
      if (w.owner_item_id) clearWatchOwnerItem(store, w.id, 'work-watch: owner-closed');
      store.db.prepare("UPDATE work_watches SET state = 'completed', advanced_at = ?, advanced_by = 'owner-closed', advanced_message_id = ?, updated_at = ? WHERE id = ?")
        .run(t, message.id, t, w.id);
    }
    return null;
  }

  const coOwnerSeatIds = collectCoOwnersForMessage(store, message, { room, isDirect });
  if (!coOwnerSeatIds.length) return null;
  const targetSeat = store.seat(coOwnerSeatIds[0]);
  if (!targetSeat || !targetSeat.enabled) return null;
  const fallbackSeatId = coOwnerSeatIds.length > 1 ? coOwnerSeatIds[1] : null;

  const detected = detectOwnerAssignment(message.text, { isDirect, hasMention: !isDirect && coOwnerSeatIds.length > 0 });
  if (!detected.isAssignment) return null;

  const cid = 'owner-auto:' + message.id;
  const nowMs = store.clock().getTime();
  const t = new Date(nowMs).toISOString();
  const parsedAskedMs = askedAt ? Date.parse(askedAt) : NaN;
  const effectiveAskedAt = Number.isFinite(parsedAskedMs) && parsedAskedMs <= nowMs
    ? new Date(parsedAskedMs).toISOString()
    : isMirroredOwner
      ? new Date(nowMs - 3 * 60e3).toISOString()
      : t;
  return store.tx(() => {
    const existing = store.db.prepare('SELECT * FROM work_watches WHERE client_id = ?').get(cid);
    if (existing) return watchView(existing);
    const id = newWatchId();
    const trigSpec = {
      sourceMessageId: message.id,
      ...(detected.taskRef ? { taskRef: detected.taskRef } : {}),
      keywords: detected.keywords,
      commitmentKind: detected.commitmentKind,
      coOwnerSeatIds,
      activeSeatId: targetSeat.id,
      substate: 'in-flight',
      nudgeCycles: 0,
      askedAt: effectiveAskedAt,
      lastProgressAt: t,
      channelKind: room.kind,
    };
    const nextAction = `Ship the owner’s request ("${detected.title}") with verified live proof, hand it off cleanly, or file a For You ask if blocked.`;
    store.db.prepare(`
      INSERT INTO work_watches (
        id, client_id, source, title, channel_id, reply_to, source_message_id,
        owner_seat_id, fallback_seat_id, created_by_seat_id, next_action,
        trigger_kind, trigger_json, state, nudge_after_ms, escalate_after_ms, stale_after_ms,
        created_at, updated_at
      ) VALUES (?, ?, 'owner-auto', ?, ?, ?, ?, ?, ?, NULL, ?, 'assignment', ?, 'watching', ?, ?, ?, ?, ?)
    `).run(
      id, cid, detected.title, room.id, isDirect ? null : message.id, message.id,
      targetSeat.id, fallbackSeatId, nextAction, JSON.stringify(trigSpec),
      DEFAULT_NUDGE_AFTER_MS, DEFAULT_ESCALATE_AFTER_MS, settings.autoAssignStaleMs, t, t,
    );
    store.touch();
    return watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(id));
  });
}

export function detectAgentPromise(text, { isOwnerThread = false } = {}) {
  const raw = String(text || '').trim();
  if (!raw || !isOwnerThread) return { isPromise: false, reason: !isOwnerThread ? 'not-owner-thread' : 'empty' };
  const clean = raw.replace(/^\[Mirrored from desktop[^\]]*\]\s*/i, '').trim();
  if (SYSTEM_PROMPT_PASTE_RE.test(clean) || isMirroredBridgeRetryText(clean) || isSyntheticIntakeEnvelopeText(clean)) {
    return { isPromise: false, reason: 'system-or-retry' };
  }
  const unquoted = clean.replace(QUOTED_EXAMPLE_RE, ' ');
  if (AGENT_PROMISE_NEGATED_RE.test(unquoted)) return { isPromise: false, reason: 'negated' };
  if (!AGENT_PROMISE_RE.test(unquoted)) return { isPromise: false, reason: 'no-promise-cue' };

  const sentences = unquoted.split(/(?<=[.!?\n])\s+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const matchedSentence = sentences.find((s) => AGENT_PROMISE_RE.test(s) && !/\b(?:when\s+(?:a|an)\s+(?:seat|agent)|captures?\s+(?:seat\s+)?promises?|promise\s+like)\b/i.test(s));
  if (!matchedSentence) return { isPromise: false, reason: 'descriptive-example' };

  const labelMatch = unquoted.match(JOB_LABEL_IN_TEXT_RE);
  const rawLabel = labelMatch ? labelMatch[1] : null;
  const labelSlug = rawLabel ? rawLabel.split('/')[1]?.toLowerCase() : '';
  const linkedJobLabel = rawLabel && !GENERIC_JOB_LABEL_SLUGS.has(labelSlug) ? rawLabel : null;
  const taskRef = extractTaskRef(unquoted);
  const linkedJobTag = linkedJobLabel ? extractJobTag(linkedJobLabel) : (taskRef || null);
  const baseTitle = clip(matchedSentence.replace(/^(?:>+\s*)+/, '').replace(/@[A-Za-z0-9_.-]+/g, '').trim(), 88);
  const title = taskRef && !baseTitle.toLowerCase().includes(taskRef.toLowerCase())
    ? clip(`[${taskRef}] ${baseTitle}`, 96)
    : (baseTitle || 'Thread promise');
  const kw = extractAssignmentKeywords(unquoted);
  if (taskRef && !kw.includes(taskRef.toLowerCase())) kw.unshift(taskRef.toLowerCase());
  if (linkedJobTag && !kw.includes(linkedJobTag.toLowerCase())) kw.unshift(linkedJobTag.toLowerCase());
  return {
    isPromise: true,
    title,
    taskRef,
    linkedJobLabel,
    linkedJobTag,
    keywords: kw.slice(0, 12),
    reason: 'matched-promise',
  };
}

function isOwnerThreadForMessage(store, room, message) {
  if (!room || !message) return false;
  if (room.kind === 'direct') return true;
  let curId = message.replyTo || null;
  const visited = new Set();
  for (let i = 0; i < 6 && curId && !visited.has(curId); i++) {
    visited.add(curId);
    const parent = store.messageRow(curId);
    if (!parent) break;
    if (parent.author === 'owner') return { isOwnerThread: true, threadRootId: parent.reply_to || parent.id };
    curId = parent.reply_to || null;
  }
  return false;
}

const SHARED_RUNNER_ACCOUNTS = new Set(['primary', 'code', 'design', 'growth', 'data', 'api', 'personal']);
const WORKER_LAUNCHER_PREFIXES = new Set(['customcli', 'gemini', 'worker']);

function promiseOfficeJobOwnedBySeat(oj, seatId) {
  if (!oj || !seatId) return false;
  if (oj.launcher_seat_id) return oj.launcher_seat_id === seatId;
  if (oj.owner_seat_id) return oj.owner_seat_id === seatId;
  return false;
}

function promiseOfficeJobSameThread(oj, channelId, isDirect, threadAnchors) {
  if (!oj || !channelId || oj.channel_id !== channelId) return false;
  if (isDirect) return true;
  return !oj.reply_to || Boolean(threadAnchors && threadAnchors.has(oj.reply_to));
}

function promiseMatchesExplicitRef(label, tag, wantLabel, wantTag) {
  const l = String(label || '').trim().toLowerCase();
  const g = String(tag || extractJobTag(label) || '').trim().toLowerCase();
  if (wantLabel && l === wantLabel) return true;
  if (wantTag && wantTag.length >= 3) {
    if (g && g === wantTag) return true;
    if (l && matchesJobToken(l, wantTag)) return true;
  }
  return false;
}

function promiseLocalJobAllowedForSeat(store, seatId, seatNameLow, job, { explicitRef = false } = {}) {
  if (!job || !seatId) return false;
  const oj = matchingOfficeJobForLocal(store, job);
  if (oj && (oj.launcher_seat_id || oj.owner_seat_id)) {
    return promiseOfficeJobOwnedBySeat(oj, seatId);
  }
  const hint = String(job.seat_hint || job.seatHint || '').trim().toLowerCase();
  const lbl = String(job.label || '').trim().toLowerCase();
  const prefix = lbl.includes('/') ? lbl.split('/')[0].trim() : '';
  if (hint) {
    if (seatNameLow && hint === seatNameLow) return true;
    if (explicitRef && (SHARED_RUNNER_ACCOUNTS.has(hint) || WORKER_LAUNCHER_PREFIXES.has(hint))) return true;
    return false;
  }
  if (prefix) {
    if (seatNameLow && prefix === seatNameLow) return true;
    if (explicitRef && (SHARED_RUNNER_ACCOUNTS.has(prefix) || WORKER_LAUNCHER_PREFIXES.has(prefix))) return true;
    return false;
  }
  return explicitRef;
}

export function maybeCaptureAgentPromise(store, message, { settings = workWatchSettings() } = {}) {
  if (!settings.on || !message || !message.id) return null;
  if (message.author !== 'assistant' || !message.speakerSeatId || message.kind !== 'message') return null;
  if (message.phase === 'pickup' || isAutomaticMessage(message) || isStoppedByAppMessage(message)) return null;
  ensureWorkWatches(store);

  const room = store.channel(message.channelId);
  if (!room) return null;
  const threadInfo = isOwnerThreadForMessage(store, room, message);
  if (!threadInfo) return null;
  const isDirect = room.kind === 'direct';
  const threadRootId = typeof threadInfo === 'object' && threadInfo.threadRootId
    ? threadInfo.threadRootId
    : (message.replyTo || message.id);

  const det = detectAgentPromise(message.text, { isOwnerThread: true });
  if (!det.isPromise) return null;

  const seat = store.seat(message.speakerSeatId);
  if (!seat || !seat.enabled) return null;

  let linkedJobLabel = det.linkedJobLabel || null;
  let linkedJobTag = det.linkedJobTag || null;
  let linkedOfficeJobId = null;
  let seenJobRunning = false;
  const wantLabel = String(linkedJobLabel || '').trim().toLowerCase();
  const wantTag = String(linkedJobTag || det.taskRef || '').trim().toLowerCase();
  const hasExplicitRef = Boolean(wantLabel || wantTag);
  const seatNameLow = String(seat.name || '').trim().toLowerCase();
  const captureThreadAnchors = new Set([threadRootId, message.replyTo, message.id].filter(Boolean));
  if (hasExplicitRef) {
    try {
      const openWatchJobs = store.db.prepare('SELECT job_key, label, tag, pid, seat_hint, order_path FROM work_watch_jobs WHERE exited_at IS NULL AND resolved_at IS NULL ORDER BY first_seen_at DESC LIMIT 20').all();
      const matchW = openWatchJobs.find((j) =>
        promiseMatchesExplicitRef(j.label, j.tag, wantLabel, wantTag)
        && promiseLocalJobAllowedForSeat(store, seat.id, seatNameLow, j, { explicitRef: true })
      );
      if (matchW) {
        linkedJobLabel = linkedJobLabel || matchW.label;
        linkedJobTag = linkedJobTag || matchW.tag || extractJobTag(matchW.label);
        seenJobRunning = true;
      }
    } catch {}
  }
  try {
    const openOfficeJobs = store.db.prepare(`
      SELECT id, label, launcher_seat_id, owner_seat_id, channel_id, reply_to
      FROM office_jobs
      WHERE state = 'running'
        AND (launcher_seat_id = ? OR (launcher_seat_id IS NULL AND owner_seat_id = ?))
      ORDER BY started_at DESC
      LIMIT 10
    `).all(seat.id, seat.id);
    const matchO = openOfficeJobs.find((j) =>
      promiseOfficeJobOwnedBySeat(j, seat.id)
      && (hasExplicitRef
        ? promiseMatchesExplicitRef(j.label, null, wantLabel, wantTag)
        : promiseOfficeJobSameThread(j, room.id, isDirect, captureThreadAnchors))
    ) || null;
    if (matchO) {
      linkedOfficeJobId = matchO.id;
      linkedJobLabel = linkedJobLabel || matchO.label;
      linkedJobTag = linkedJobTag || extractJobTag(matchO.label);
      seenJobRunning = true;
    }
  } catch {}

  const cid = 'agent-promise:' + message.id;
  const nowMs = store.clock().getTime();
  const t = new Date(nowMs).toISOString();
  const staleMs = Number.isFinite(settings.promiseStaleMs) ? settings.promiseStaleMs : DEFAULT_PROMISE_STALE_MS;

  return store.tx(() => {
    const existing = store.db.prepare('SELECT * FROM work_watches WHERE client_id = ?').get(cid);
    if (existing) return watchView(existing);
    const sameThread = store.db.prepare(`
      SELECT * FROM work_watches
      WHERE source = 'agent-promise'
        AND owner_seat_id = ?
        AND channel_id = ?
        AND state IN ('watching', 'woken')
      ORDER BY created_at DESC
      LIMIT 10
    `).all(seat.id, room.id).find((w) => {
      const wt = parseJson(w.trigger_json, {});
      return (wt.threadRootId && wt.threadRootId === threadRootId)
        || (linkedJobTag && wt.linkedJobTag && wt.linkedJobTag.toLowerCase() === linkedJobTag.toLowerCase());
    });
    if (sameThread) return watchView(sameThread);

    const id = newWatchId();
    const trigSpec = {
      isPromise: true,
      neverEscalateOwner: true,
      promiseMessageId: message.id,
      threadRootId,
      ...(det.taskRef ? { taskRef: det.taskRef } : {}),
      ...(linkedJobLabel ? { linkedJobLabel } : {}),
      ...(linkedJobTag ? { linkedJobTag } : {}),
      ...(linkedOfficeJobId ? { linkedOfficeJobId } : {}),
      seenJobRunning,
      keywords: det.keywords,
      coOwnerSeatIds: [seat.id],
      activeSeatId: seat.id,
      substate: seenJobRunning ? 'running' : 'awaiting-result',
      askedAt: t,
      lastProgressAt: t,
      channelKind: room.kind,
    };
    const nextAction = `Post the promised result in this thread${linkedJobLabel ? ` for ${linkedJobLabel}` : ''}.`;
    store.db.prepare(`
      INSERT INTO work_watches (
        id, client_id, source, title, channel_id, reply_to, source_message_id,
        owner_seat_id, fallback_seat_id, created_by_seat_id, next_action,
        trigger_kind, trigger_json, state, nudge_after_ms, escalate_after_ms, stale_after_ms,
        created_at, updated_at
      ) VALUES (?, ?, 'agent-promise', ?, ?, ?, ?, ?, NULL, ?, ?, 'assignment', ?, 'watching', ?, ?, ?, ?, ?)
    `).run(
      id, cid, det.title, room.id, isDirect ? null : threadRootId, message.id,
      seat.id, seat.id, nextAction, JSON.stringify(trigSpec),
      DEFAULT_NUDGE_AFTER_MS, DEFAULT_ESCALATE_AFTER_MS, staleMs, t, t,
    );
    store.touch();
    return watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(id));
  });
}

function evaluatePromiseWatch(store, row, trig, { now, localJobs, settings = workWatchSettings() }) {
  const promiseMsgId = trig.promiseMessageId || row.source_message_id;
  const promiseRow = promiseMsgId ? store.messageRow(promiseMsgId) : null;
  const promiseSeq = promiseRow?.seq ?? 0;
  const sinceIso = row.created_at;
  const threadAnchors = new Set([trig.threadRootId, promiseMsgId, row.reply_to, row.wake_message_id].filter(Boolean));
  const isDirect = trig.channelKind === 'direct';

  const replies = store.db.prepare(`
    SELECT id, channel_id, reply_to, speaker_seat_id, text, context, created_at, seq
    FROM messages
    WHERE channel_id = ?
      AND author = 'assistant'
      AND speaker_seat_id = ?
      AND retracted_at IS NULL
      AND seq > ?
    ORDER BY seq ASC
    LIMIT 40
  `).all(row.channel_id, row.owner_seat_id, promiseSeq);

  let latestProgressMs = Date.parse(trig.lastProgressAt || sinceIso) || Date.parse(sinceIso);
  let latestMsg = null;
  for (const m of replies) {
    if (isPickupOnlyMessage(m) || isAutomaticMessage(m) || isStoppedByAppMessage(m)) continue;
    const inThread = isDirect || Boolean(m.reply_to && threadAnchors.has(m.reply_to));
    if (!inThread) continue;
    const text = String(m.text || '').trim();
    if (!text) continue;
    const msgMs = Date.parse(m.created_at) || 0;
    if (msgMs > latestProgressMs) latestProgressMs = msgMs;
    latestMsg = m;
    const finalCompletion = isFinalPhaseCompletionMessage(m);
    const isJustStillRunning = /^\s*(?:still\s+running|still\s+working|checking|waiting\s+on)\b/i.test(text) && !isVerifiedCompletionText(text) && !finalCompletion && text.length < 100;
    const isOnlyRepeatPromise = AGENT_PROMISE_RE.test(text) && !isVerifiedCompletionText(text) && !finalCompletion && !DECLARATIVE_RELEASE_RE.test(text) && !REVIEW_HANDOFF_DONE_RE.test(text);
    if (!isJustStillRunning && !isOnlyRepeatPromise) {
      return { completed: true, by: 'promise-fulfilled', messageId: m.id };
    }
  }

  const wantLabel = String(trig.linkedJobLabel || '').trim().toLowerCase();
  const wantTag = String(trig.linkedJobTag || trig.taskRef || '').trim().toLowerCase();
  const hasExplicitRef = Boolean(wantLabel || wantTag);
  const seatNameLow = String(store.seat(row.owner_seat_id)?.name || '').trim().toLowerCase();

  let runningJob = null;
  let finishedJob = null;
  if (hasExplicitRef && Array.isArray(localJobs)) {
    runningJob = localJobs.find((j) =>
      promiseMatchesExplicitRef(j.label, j.tag, wantLabel, wantTag)
      && promiseLocalJobAllowedForSeat(store, row.owner_seat_id, seatNameLow, j, { explicitRef: true })
    ) || null;
  }
  try {
    if (!runningJob && trig.linkedOfficeJobId) {
      const oj = store.db.prepare('SELECT id, label, launcher_seat_id, owner_seat_id, state, ended_at FROM office_jobs WHERE id = ?').get(trig.linkedOfficeJobId);
      if (oj && promiseOfficeJobOwnedBySeat(oj, row.owner_seat_id)) {
        if (oj.state === 'running') runningJob = { officeJobId: oj.id, label: oj.label, tag: extractJobTag(oj.label) };
        else if (oj.ended_at || ['completed', 'failed', 'stopped', 'exited'].includes(oj.state)) {
          finishedJob = { label: oj.label, endedAt: oj.ended_at || new Date(now).toISOString() };
        }
      }
    } else if (!runningJob) {
      const ojs = store.db.prepare(`
        SELECT id, label, launcher_seat_id, owner_seat_id, channel_id, reply_to, state, ended_at, started_at
        FROM office_jobs
        WHERE (launcher_seat_id = ? OR (launcher_seat_id IS NULL AND owner_seat_id = ?))
          AND updated_at >= ?
        ORDER BY updated_at DESC
        LIMIT 10
      `).all(row.owner_seat_id, row.owner_seat_id, sinceIso);
      for (const oj of ojs) {
        if (!promiseOfficeJobOwnedBySeat(oj, row.owner_seat_id)) continue;
        const matched = hasExplicitRef
          ? promiseMatchesExplicitRef(oj.label, null, wantLabel, wantTag)
          : promiseOfficeJobSameThread(oj, row.channel_id, isDirect, threadAnchors);
        if (!matched) continue;
        if (oj.state === 'running') { runningJob = { officeJobId: oj.id, label: oj.label, tag: extractJobTag(oj.label) }; break; }
        if (oj.ended_at && Date.parse(oj.ended_at) >= Date.parse(sinceIso)) {
          finishedJob = { label: oj.label, endedAt: oj.ended_at };
        }
      }
    }
  } catch {}
  if (hasExplicitRef && !runningJob && !finishedJob) {
    try {
      const exitedRows = store.db.prepare('SELECT job_key, label, tag, pid, seat_hint, order_path, exited_at FROM work_watch_jobs WHERE exited_at IS NOT NULL AND exited_at >= ? ORDER BY exited_at DESC LIMIT 15').all(sinceIso);
      const ex = exitedRows.find((j) =>
        promiseMatchesExplicitRef(j.label, j.tag, wantLabel, wantTag)
        && promiseLocalJobAllowedForSeat(store, row.owner_seat_id, seatNameLow, j, { explicitRef: true })
      );
      if (ex) finishedJob = { label: ex.label, endedAt: ex.exited_at };
    } catch {}
  }

  if (runningJob) {
    trig.seenJobRunning = true;
    if (!trig.linkedOfficeJobId && runningJob.officeJobId) trig.linkedOfficeJobId = runningJob.officeJobId;
    if (!trig.linkedJobLabel && runningJob.label) trig.linkedJobLabel = runningJob.label;
    if (!trig.linkedJobTag && runningJob.tag) trig.linkedJobTag = runningJob.tag;
    delete trig.jobFinishedAt;
    return { inFlight: true, substate: 'running', lastProgressMs: now, activeSeatId: row.owner_seat_id, latestMsg };
  }

  const graceMs = Number.isFinite(settings.promiseGraceMs) ? settings.promiseGraceMs : DEFAULT_PROMISE_GRACE_MS;
  if (finishedJob || trig.seenJobRunning) {
    const endedAt = finishedJob?.endedAt || trig.jobFinishedAt || new Date(now).toISOString();
    trig.jobFinishedAt = endedAt;
    const endedMs = Date.parse(endedAt) || now;
    const jobName = finishedJob?.label || trig.linkedJobLabel || trig.linkedJobTag || 'linked job';
    if (now - endedMs >= graceMs) {
      return {
        wake: true,
        outcome: 'promise-job-finished',
        detail: `job ${jobName} finished ${fmtDuration(now - endedMs)} ago with no result posted in this thread`,
        substate: 'awaiting-result',
        activeSeatId: row.owner_seat_id,
        lastProgressMs: latestProgressMs,
        latestMsg,
      };
    }
    return { inFlight: true, substate: 'awaiting-result', lastProgressMs: now, activeSeatId: row.owner_seat_id, latestMsg };
  }

  if (now - latestProgressMs >= row.stale_after_ms) {
    return {
      wake: true,
      outcome: 'promise-stale',
      detail: `quiet for ${fmtDuration(now - latestProgressMs)} since promising a result in this thread`,
      substate: 'awaiting-result',
      activeSeatId: row.owner_seat_id,
      lastProgressMs: latestProgressMs,
      latestMsg,
    };
  }

  return { inFlight: false, substate: 'awaiting-result', activeSeatId: row.owner_seat_id, lastProgressMs: latestProgressMs, latestMsg };
}

const ORDER_PICKUP_ACK_RE = /^\s*(?:(?:@[A-Za-z0-9_.-]+[,:\s]+)*)(?:got\s+it|on\s+it|copy|taking\s+(?:order|this)|picking\s+up|starting\s+order|launching|queued|ack(?:nowledged)?)\b/i;
const ORDER_PATH_EXTRACT_RE = /((?:\/Volumes\/|\/Users\/|\/tmp\/|\/private\/tmp\/|\/var\/)[^\n"'`<>]*?\/ORDER-[A-Za-z0-9._-]+\.md)/i;
const ORDER_PREFIX_CODE_RE = /\bORDER[-_]([A-Z0-9][A-Z0-9_-]*\d[A-Z0-9_-]{0,20}|\d[A-Z0-9_-]{2,20})\b/;
const ORDER_WORD_CODE_RE = /\border\s+([A-Za-z0-9_-]*\d[A-Za-z0-9_-]{2,20})\b/i;
const ORDER_CODE_BARE_RE = /\b([01]\d[0-3]\d[A-Z]{2,}[A-Z0-9_-]{0,12})\b/;
const ORDER_CLAIM_RE = /\b(?:taking|picking\s+up|starting|launching|running|executing)\s+(?:order\s+)?(?:[01]\d[0-3]\d[A-Z]{2,}|ORDER[-_])/i;
const PICKUP_ALREADY_DONE_RE = /\b(?:CLEAR|HOLD|PASS|FAIL|VERDICT|SHIPPED|DEPLOYED|FIXED\s+AND\s+LIVE|HANDED\s+BACK|CHECKS\s+OUT|COMMITTED\s+[0-9a-f]{7}|FALSE\s+ALARM)\b/i;
const PARENT_NON_DISPATCH_RE = /\b(?:false\s+alarm|handed\s+back|no\s+job\s+ran|RESULT\s*:\s*(?:PASS|FAIL|CLEAR|HOLD)|staged\s+as\s+v\d|DO\s+NOT\s+STAGE|stand(?:ing)?\s+down|stood\s+down|no[- ]action|review\s+out\/HANDOFF)\b|:\s*hand-?back\b|\bhand-?back\s+\//i;
const PARENT_DISPATCH_RE = /(?:\/ORDER-[A-Za-z0-9._-]+\.md\b|\b(?:new\s+order|ORDER[-_][A-Z0-9][A-Z0-9_-]*\d|order\s+[A-Za-z0-9_-]*\d))/i;
const THREAD_TERMINAL_DIRECTION_RE = /\b(?:DO\s+NOT\s+STAGE|HOLD\b|stand(?:ing)?\s+down|stood\s+down|no[- ]action(?:\s+today)?|cancelled\b|canceled\b|RESULT\s*:\s*(?:PASS|FAIL|CLEAR|HOLD)|handed\s+back|false\s+alarm)\b|:\s*hand-?back\b/i;
const ORDER_SECRET_PATH_RE = /(\.header$|\.key$|\.pem$|oauth|credential|secret|token|\.env$|\/access\/|auth)/i;
const ORDER_DISPATCH_MAX_AGE_MS = 2 * 60 * 60 * 1000;

function extractMentionedHandles(text) {
  const handles = new Set();
  const re = /(?:^|[\s(])@([A-Za-z][A-Za-z0-9_.-]{1,31})\b/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    handles.add(m[1].toLowerCase());
  }
  return handles;
}

function orderDirHasExistingHandoffSync(orderDir) {
  if (!orderDir || ORDER_SECRET_PATH_RE.test(orderDir)) return false;
  try {
    const outDir = path.join(orderDir, 'out');
    const names = fs.readdirSync(outDir);
    for (const name of names.slice(0, 60)) {
      if (!/^HANDOFF.*\.md$/i.test(name)) continue;
      try {
        const st = fs.statSync(path.join(outDir, name));
        if (st.isFile() && st.size > 0) return true;
      } catch {}
    }
  } catch {}
  return false;
}

function extractOrderRef(text) {
  const raw = String(text || '');
  const pm = ORDER_PATH_EXTRACT_RE.exec(raw);
  const orderPath = pm && !ORDER_SECRET_PATH_RE.test(pm[1]) ? pm[1].trim() : null;
  const orderDir = orderPath ? path.dirname(orderPath) : null;
  const cm = ORDER_PREFIX_CODE_RE.exec(raw) || ORDER_WORD_CODE_RE.exec(raw);
  const bm = !cm ? ORDER_CODE_BARE_RE.exec(raw) : null;
  const orderCode = (orderPath ? extractJobTag(orderPath) : null) || (cm ? cm[1].trim() : null) || (bm ? bm[1].trim() : null) || null;
  return { orderCode, orderPath, orderDir };
}

export function detectOrderPickup(message, parentRow = null, { seatName = null, channelKind = null, nowMs = null } = {}) {
  if (!message || message.author !== 'assistant' || !message.speakerSeatId || message.kind !== 'message') {
    return { isOrderPickup: false, reason: 'not-assistant-message' };
  }
  if (isAutomaticMessage(message) || isStoppedByAppMessage(message)) {
    return { isOrderPickup: false, reason: 'automatic-or-stopped' };
  }
  const text = String(message.text || '').trim();
  if (!text || text.length > 600) return { isOrderPickup: false, reason: 'length' };
  const phase = messageTurnPhase(message);
  const looksLikePickup = phase === 'pickup' || ORDER_PICKUP_ACK_RE.test(text);
  if (!looksLikePickup) return { isOrderPickup: false, reason: 'not-pickup' };
  if (isVerifiedCompletionText(text) || isFinalPhaseCompletionMessage(message) || PICKUP_ALREADY_DONE_RE.test(text)) {
    return { isOrderPickup: false, reason: 'already-result' };
  }

  const ownRef = extractOrderRef(text);
  const seatLow = String(seatName || '').trim().toLowerCase();

  let usableParent = parentRow;
  if (usableParent) {
    const pText = String(usableParent.text || '');
    const pMentions = extractMentionedHandles(pText);
    const pCreatedMs = Date.parse(usableParent.created_at || '');
    const refNow = Number.isFinite(nowMs) ? nowMs : (Date.parse(message.createdAt || '') || Date.now());
    const parentTooOld = Number.isFinite(pCreatedMs) && (refNow - pCreatedMs) > ORDER_DISPATCH_MAX_AGE_MS;
    const parentIsReport = PARENT_NON_DISPATCH_RE.test(pText) || isAutomaticMessage(usableParent);
    const parentIsSelf = Boolean(usableParent.speaker_seat_id && usableParent.speaker_seat_id === message.speakerSeatId);
    const parentLooksLikeDispatch = PARENT_DISPATCH_RE.test(pText);
    const addressedToOtherOnly = channelKind !== 'direct' && pMentions.size > 0 && seatLow && !pMentions.has(seatLow);
    const notAddressedToSeat = channelKind !== 'direct' && seatLow && !pMentions.has(seatLow);
    if (parentIsReport) {
      if (!ORDER_CLAIM_RE.test(text)) return { isOrderPickup: false, reason: 'parent-is-report' };
      usableParent = null;
    } else if (addressedToOtherOnly) {
      if (!ORDER_CLAIM_RE.test(text)) return { isOrderPickup: false, reason: 'addressed-to-other-seat' };
      usableParent = null;
    } else if (!ownRef.orderCode && !ownRef.orderPath && (parentIsSelf || !parentLooksLikeDispatch || parentTooOld || notAddressedToSeat)) {
      usableParent = null;
    } else if (parentTooOld || parentIsSelf) {
      usableParent = null;
    }
  }

  const parentRef = usableParent ? extractOrderRef(usableParent.text || '') : { orderCode: null, orderPath: null, orderDir: null };
  const orderCode = ownRef.orderCode || parentRef.orderCode;
  const orderPath = ownRef.orderPath || parentRef.orderPath;
  const orderDir = ownRef.orderDir || parentRef.orderDir;
  if (!orderCode && !orderPath) return { isOrderPickup: false, reason: 'no-concrete-order', looksLikePickup: true };

  return {
    isOrderPickup: true,
    orderCode,
    orderPath,
    orderDir,
    usedParent: Boolean(usableParent),
    title: clip(`Order ${orderCode || path.basename(orderPath)} pickup`, 96),
  };
}

export function maybeCaptureOrderPickup(store, message, { settings = workWatchSettings() } = {}) {
  if (!settings.on || !message || !message.id) return null;
  if (message.author !== 'assistant' || !message.speakerSeatId || message.kind !== 'message') return null;
  ensureWorkWatches(store);

  const room = store.channel(message.channelId);
  if (!room) return null;
  const seat = store.seat(message.speakerSeatId);
  if (!seat || !seat.enabled) return null;
  const seatLow = String(seat.name || '').trim().toLowerCase();
  const nowMs = store.clock().getTime();

  let parentRow = message.replyTo ? store.messageRow(message.replyTo) : null;
  let det = detectOrderPickup(message, parentRow, { seatName: seat.name, channelKind: room.kind, nowMs });

  if (!det.isOrderPickup && det.looksLikePickup && !parentRow && String(message.text || '').trim().length <= 200) {
    const since10m = new Date(nowMs - 10 * 60 * 1000).toISOString();
    const mentionNeedle = '@' + seatLow;
    const recentToSeat = store.db.prepare(`
      SELECT id, reply_to, author, speaker_seat_id, text, created_at
      FROM messages
      WHERE channel_id = ? AND id != ? AND retracted_at IS NULL AND created_at >= ?
        AND author IN ('assistant', 'owner')
        AND (speaker_seat_id IS NULL OR speaker_seat_id != ?)
        AND lower(text) LIKE '%' || ? || '%'
      ORDER BY seq DESC LIMIT 6
    `).all(room.id, message.id, since10m, seat.id, mentionNeedle);
    for (const cand of recentToSeat) {
      if (PARENT_NON_DISPATCH_RE.test(cand.text || '') || !PARENT_DISPATCH_RE.test(cand.text || '')) continue;
      const candMentions = extractMentionedHandles(cand.text || '');
      if (!candMentions.has(seatLow)) continue;
      const ref = extractOrderRef(cand.text || '');
      if (ref.orderPath || ref.orderCode) {
        parentRow = cand;
        det = detectOrderPickup(message, parentRow, { seatName: seat.name, channelKind: room.kind, nowMs });
        break;
      }
    }
  }
  if (!det.isOrderPickup) return null;

  let orderCode = det.orderCode;
  let orderPath = det.orderPath;
  let orderDir = det.orderDir;
  const activeParent = det.usedParent ? parentRow : null;
  let dispatcherSeatId = (activeParent && activeParent.author === 'assistant' && activeParent.speaker_seat_id && activeParent.speaker_seat_id !== seat.id)
    ? activeParent.speaker_seat_id
    : null;
  let threadRootId = activeParent ? (activeParent.reply_to || activeParent.id) : (message.replyTo || message.id);

  if (threadRootId && !ORDER_CLAIM_RE.test(String(message.text || ''))) {
    const parentSeq = activeParent?.seq ?? 0;
    const msgRow = store.messageRow(message.id);
    const msgSeq = msgRow?.seq ?? Number.MAX_SAFE_INTEGER;
    const priorThreadMsgs = store.db.prepare(`
      SELECT id, text, seq FROM messages
      WHERE channel_id = ? AND reply_to = ? AND id != ? AND retracted_at IS NULL
        AND seq > ? AND seq < ?
      ORDER BY seq DESC LIMIT 12
    `).all(room.id, threadRootId, message.id, parentSeq, msgSeq);
    if (priorThreadMsgs.some((r) => THREAD_TERMINAL_DIRECTION_RE.test(String(r.text || '')))) {
      return null;
    }
  }

  if ((!orderPath || !dispatcherSeatId) && orderCode) {
    const since2h = new Date(nowMs - ORDER_DISPATCH_MAX_AGE_MS).toISOString();
    const recent = store.db.prepare(`
      SELECT id, reply_to, author, speaker_seat_id, text, created_at
      FROM messages
      WHERE channel_id = ? AND id != ? AND retracted_at IS NULL AND created_at >= ?
        AND lower(text) LIKE '%' || lower(?) || '%'
      ORDER BY seq DESC LIMIT 8
    `).all(room.id, message.id, since2h, orderCode);
    for (const r of recent) {
      const ref = extractOrderRef(r.text || '');
      if (!orderPath && ref.orderPath) {
        orderPath = ref.orderPath;
        orderDir = ref.orderDir;
      }
      if (!dispatcherSeatId && r.author === 'assistant' && r.speaker_seat_id && r.speaker_seat_id !== seat.id && !PARENT_NON_DISPATCH_RE.test(r.text || '')) {
        const rMentions = extractMentionedHandles(r.text || '');
        if (!rMentions.size || rMentions.has(seatLow)) {
          dispatcherSeatId = r.speaker_seat_id;
          if (!activeParent) threadRootId = r.reply_to || r.id;
        }
      }
    }
    if (!orderPath) {
      const older = store.db.prepare(`
        SELECT text FROM messages
        WHERE channel_id = ? AND id != ? AND retracted_at IS NULL
          AND lower(text) LIKE '%' || lower(?) || '%'
          AND text LIKE '%ORDER-%'
        ORDER BY seq DESC LIMIT 4
      `).all(room.id, message.id, orderCode);
      for (const r of older) {
        const ref = extractOrderRef(r.text || '');
        if (ref.orderPath) {
          orderPath = ref.orderPath;
          orderDir = ref.orderDir;
          break;
        }
      }
    }
  }

  if (orderDir && orderDirHasExistingHandoffSync(orderDir)) {
    return null;
  }

  const cid = 'order-pickup:' + message.id;
  const t = new Date(nowMs).toISOString();
  const startMs = Number.isFinite(settings.orderPickupStartMs) ? settings.orderPickupStartMs : DEFAULT_ORDER_PICKUP_START_MS;

  return store.tx(() => {
    const existing = store.db.prepare('SELECT * FROM work_watches WHERE client_id = ?').get(cid);
    if (existing) return watchView(existing);

    const sameOrder = orderCode ? store.db.prepare(`
      SELECT * FROM work_watches
      WHERE source = 'order-pickup' AND owner_seat_id = ? AND channel_id = ? AND state IN ('watching', 'woken')
      ORDER BY created_at DESC LIMIT 10
    `).all(seat.id, room.id).find((w) => {
      const wt = parseJson(w.trigger_json, {});
      return wt.orderCode && wt.orderCode.toLowerCase() === orderCode.toLowerCase();
    }) : null;
    if (sameOrder) return watchView(sameOrder);

    const id = newWatchId();
    const trigSpec = {
      isOrderPickup: true,
      oneShot: true,
      neverEscalateOwner: true,
      pickupMessageId: message.id,
      threadRootId,
      ...(orderCode ? { orderCode } : {}),
      ...(orderPath ? { orderPath } : {}),
      ...(orderDir ? { orderDir } : {}),
      ...(dispatcherSeatId ? { dispatcherSeatId } : {}),
      pickupAt: t,
      activeSeatId: seat.id,
      substate: 'awaiting-job-start',
      channelKind: room.kind,
    };
    const nextAction = `Start a live job for ${orderCode || 'this order'} or relaunch headless.`;
    store.db.prepare(`
      INSERT INTO work_watches (
        id, client_id, source, title, channel_id, reply_to, source_message_id,
        owner_seat_id, fallback_seat_id, created_by_seat_id, next_action,
        trigger_kind, trigger_json, state, nudge_after_ms, escalate_after_ms, stale_after_ms,
        created_at, updated_at
      ) VALUES (?, ?, 'order-pickup', ?, ?, ?, ?, ?, ?, ?, ?, 'assignment', ?, 'watching', ?, ?, ?, ?, ?)
    `).run(
      id, cid, det.title, room.id, room.kind === 'direct' ? null : threadRootId, message.id,
      seat.id, dispatcherSeatId, dispatcherSeatId || seat.id, nextAction, JSON.stringify(trigSpec),
      DEFAULT_NUDGE_AFTER_MS, DEFAULT_ESCALATE_AFTER_MS, startMs, t, t,
    );
    store.touch();
    return watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(id));
  });
}

function evaluateOrderPickupWatch(store, row, trig, { now, localJobs, orderDirChecks = null }) {
  const pickupMsgId = trig.pickupMessageId || row.source_message_id;
  const pickupRow = pickupMsgId ? store.messageRow(pickupMsgId) : null;
  const pickupSeq = pickupRow?.seq ?? 0;
  const pickupMs = Date.parse(trig.pickupAt || row.created_at) || now;
  const sinceWindowIso = new Date(pickupMs - 60 * 1000).toISOString();
  const codeLow = String(trig.orderCode || '').trim().toLowerCase();
  const dirLow = String(trig.orderDir || '').trim().toLowerCase();
  const pathLow = String(trig.orderPath || '').trim().toLowerCase();
  const seatNameLow = String(store.seat(row.owner_seat_id)?.name || '').trim().toLowerCase();
  const threadAnchors = new Set([trig.threadRootId, pickupMsgId, row.reply_to, row.wake_message_id].filter(Boolean));
  const isDirect = trig.channelKind === 'direct';

  if (codeLow && !/\d/.test(codeLow) && !trig.orderPath) {
    return { completed: true, by: 'invalid-order-code' };
  }

  const replies = store.db.prepare(`
    SELECT id, channel_id, reply_to, speaker_seat_id, text, context, created_at, seq
    FROM messages
    WHERE channel_id = ? AND author = 'assistant' AND speaker_seat_id = ?
      AND retracted_at IS NULL AND seq > ?
    ORDER BY seq ASC LIMIT 30
  `).all(row.channel_id, row.owner_seat_id, pickupSeq);
  for (const m of replies) {
    if (isPickupOnlyMessage(m) || isAutomaticMessage(m) || isStoppedByAppMessage(m)) continue;
    const text = String(m.text || '').trim();
    if (!text) continue;
    const inThread = isDirect || Boolean(m.reply_to && threadAnchors.has(m.reply_to)) || (codeLow && text.toLowerCase().includes(codeLow));
    if (!inThread) continue;
    if (ORDER_PICKUP_ACK_RE.test(text) && !isVerifiedCompletionText(text) && !isFinalPhaseCompletionMessage(m) && text.length < 180) continue;
    return { completed: true, by: 'order-pickup-progressed', messageId: m.id };
  }

  const jobMatches = (label, tag, cmdOrPath, cwd) => {
    const hay = [label, tag, cmdOrPath, cwd].filter(Boolean).join(' ').toLowerCase();
    if (codeLow && hay.includes(codeLow)) return true;
    if (pathLow && hay.includes(pathLow)) return true;
    if (dirLow && hay.includes(dirLow)) return true;
    return false;
  };

  try {
    const ojs = store.db.prepare(`
      SELECT id, label, cwd, order_path, state, started_at
      FROM office_jobs
      WHERE state = 'running' OR started_at >= ?
      ORDER BY started_at DESC LIMIT 30
    `).all(sinceWindowIso);
    for (const oj of ojs) {
      if (jobMatches(oj.label, null, oj.order_path, oj.cwd)) {
        return { completed: true, by: 'live-job-started', detail: oj.label };
      }
    }
  } catch {}

  if (Array.isArray(localJobs)) {
    const matchLocal = localJobs.find((j) => jobMatches(j.label, j.tag, j.orderPath || j.cmdPreview, null));
    if (matchLocal) return { completed: true, by: 'live-job-started', detail: matchLocal.label };
  }
  try {
    const wj = store.db.prepare('SELECT label, tag, order_path, cmd_preview FROM work_watch_jobs WHERE (exited_at IS NULL AND resolved_at IS NULL) OR first_seen_at >= ? ORDER BY first_seen_at DESC LIMIT 20').all(sinceWindowIso);
    const matchWj = wj.find((j) => jobMatches(j.label, j.tag, j.order_path || j.cmd_preview, null));
    if (matchWj) return { completed: true, by: 'live-job-started', detail: matchWj.label };
  } catch {}

  const dirCheck = trig.orderDir ? orderDirChecks?.get(trig.orderDir) : null;
  if (dirCheck?.hasHandoff) {
    return { completed: true, by: 'order-handoff-exists', detail: dirCheck.handoffFile };
  }
  if (dirCheck?.hasFreshOutput) {
    return { completed: true, by: 'order-output-observed', detail: dirCheck.latestFile };
  }

  try {
    const workingTurn = store.db.prepare(`
      SELECT id, updated_at FROM turns
      WHERE seat_id = ? AND state = 'working' AND updated_at >= ?
      ORDER BY updated_at DESC LIMIT 1
    `).get(row.owner_seat_id, sinceWindowIso);
    if (workingTurn && (now - pickupMs) < 15 * 60 * 1000) {
      return { inFlight: true, substate: 'working', lastProgressMs: now, activeSeatId: row.owner_seat_id };
    }
  } catch {}

  const waitMs = now - pickupMs;
  if (waitMs >= (row.stale_after_ms || DEFAULT_ORDER_PICKUP_START_MS)) {
    const seatLabel = seatNameLow ? (store.seat(row.owner_seat_id)?.name || 'seat') : 'seat';
    return {
      wake: true,
      outcome: 'pickup-no-job-started',
      detail: `${fmtDuration(waitMs)} after ${seatLabel}'s "Got it" — no running office job, local process, or out/ output detected`,
      substate: 'no-job-started',
      activeSeatId: row.owner_seat_id,
      lastProgressMs: pickupMs,
    };
  }

  return { inFlight: false, substate: 'awaiting-job-start', activeSeatId: row.owner_seat_id, lastProgressMs: pickupMs };
}

export function trackMessageAsCommitment(store, messageId, { ownerSeatId = null, title = null, settings = workWatchSettings() } = {}) {
  ensureWorkWatches(store);
  const msg = store.messageRow(String(messageId || '').trim());
  if (!msg) throw notFound('That message');
  const room = store.channel(msg.channel_id);
  if (!room) throw notFound('That channel');
  const isDirect = room.kind === 'direct';
  const msgView = store.messageView(msg);
  let coOwnerSeatIds = collectCoOwnersForMessage(store, msgView, { room, isDirect });
  if (ownerSeatId) {
    const explicitSeat = resolveSeatRef(store, ownerSeatId);
    if (!explicitSeat || !explicitSeat.enabled) throw new InputError('ownerSeatId must name an enabled agent.');
    coOwnerSeatIds = [explicitSeat.id, ...coOwnerSeatIds.filter((x) => x !== explicitSeat.id)];
  }
  if (!coOwnerSeatIds.length) throw new InputError('Pick an agent (or tag one in the message) to track this request.');
  const targetSeat = store.seat(coOwnerSeatIds[0]);
  const fallbackSeatId = coOwnerSeatIds.length > 1 ? coOwnerSeatIds[1] : null;
  const clean = String(msg.text || '').replace(/^\[Mirrored from desktop\s*[—–-]\s*owner\]\s*/i, '').replace(/@[A-Za-z0-9_.-]+/g, '').replace(/\s+/g, ' ').trim();
  const finalTitle = clip(String(title || '').trim() || clean || 'Tracked owner request', 96);
  const cid = 'owner-auto:' + msg.id;
  const t = store.clock().toISOString();
  return store.tx(() => {
    const existing = store.db.prepare('SELECT * FROM work_watches WHERE client_id = ?').get(cid);
    if (existing) return { replayed: true, watch: watchView(existing) };
    const id = newWatchId();
    const trigSpec = {
      sourceMessageId: msg.id,
      keywords: extractAssignmentKeywords(msg.text),
      commitmentKind: 'deliverable',
      coOwnerSeatIds,
      activeSeatId: targetSeat.id,
      substate: 'in-flight',
      nudgeCycles: 0,
      askedAt: msg.created_at || t,
      lastProgressAt: t,
      channelKind: room.kind,
      manualPin: true,
    };
    const nextAction = `Ship the owner’s request ("${finalTitle}") with verified live proof, hand it off cleanly, or file a For You ask if blocked.`;
    store.db.prepare(`
      INSERT INTO work_watches (
        id, client_id, source, title, channel_id, reply_to, source_message_id,
        owner_seat_id, fallback_seat_id, created_by_seat_id, next_action,
        trigger_kind, trigger_json, state, nudge_after_ms, escalate_after_ms, stale_after_ms,
        created_at, updated_at
      ) VALUES (?, ?, 'owner-auto', ?, ?, ?, ?, ?, ?, NULL, ?, 'assignment', ?, 'watching', ?, ?, ?, ?, ?)
    `).run(
      id, cid, finalTitle, room.id, isDirect ? null : msg.id, msg.id,
      targetSeat.id, fallbackSeatId, nextAction, JSON.stringify(trigSpec),
      DEFAULT_NUDGE_AFTER_MS, DEFAULT_ESCALATE_AFTER_MS, settings.autoAssignStaleMs, t, t,
    );
    store.touch();
    return { replayed: false, watch: watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(id)) };
  });
}

export function recordOwnerDecisionOnCommitment(store, { itemId, itemText = '', speakerSeatId = null, roomId = null, messageId = null, decision, note = '', settings = workWatchSettings() } = {}) {
  if (!settings.on || !itemId || !speakerSeatId) return null;
  ensureWorkWatches(store);
  const t = store.clock().toISOString();
  const cleanFirst = clip(String(itemText || '').split('\n')[0].trim(), 84) || 'For You ask';
  const itemKeywords = extractAssignmentKeywords(itemText);

  return store.tx(() => {
    const open = store.db.prepare("SELECT * FROM work_watches WHERE source = 'owner-auto' AND state IN ('watching', 'woken', 'escalated') ORDER BY updated_at DESC LIMIT 30").all();
    let match = open.find((w) => {
      const tr = parseJson(w.trigger_json, {});
      return tr.linkedOwnerItemId === itemId || w.owner_item_id === itemId;
    }) || null;
    if (!match && itemKeywords.length) {
      let bestScore = 0;
      for (const w of open) {
        const tr = parseJson(w.trigger_json, {});
        const parts = new Set([w.owner_seat_id, w.fallback_seat_id, ...(Array.isArray(tr.coOwnerSeatIds) ? tr.coOwnerSeatIds : [])].filter(Boolean));
        if (!parts.has(speakerSeatId)) continue;
        const wkw = Array.isArray(tr.keywords) ? tr.keywords : [];
        const score = wkw.filter((k) => itemKeywords.includes(k)).length;
        if (score > bestScore) { bestScore = score; match = w; }
      }
      if (bestScore < 1) match = null;
    }

    if (decision === 'deny') {
      if (!match) return null;
      if (match.owner_item_id) clearWatchOwnerItem(store, match.id, 'work-watch: owner-denied');
      store.db.prepare("UPDATE work_watches SET state = 'completed', advanced_at = ?, advanced_by = 'owner-denied', advanced_message_id = COALESCE(?, advanced_message_id), updated_at = ? WHERE id = ?")
        .run(t, messageId || null, t, match.id);
      store.touch();
      return watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(match.id));
    }

    if (decision === 'revise') {
      const cleanNote = clip(String(note || '').trim(), 240);
      const nextAction = `Apply the owner’s revision (${cleanNote}) on "${cleanFirst}" and ship or re-submit for Approve.`;
      if (match) {
        const tr = parseJson(match.trigger_json, {});
        delete tr.linkedOwnerItemId;
        delete tr.blockerSummary;
        delete tr.blockedAt;
        delete tr.blockedMsgId;
        delete tr.blockedWakeMsgId;
        tr.substate = 'in-flight';
        tr.lastProgressAt = t;
        tr.activeSeatId = speakerSeatId;
        tr.revisionNote = cleanNote;
        tr.revisedAt = t;
        if (match.owner_item_id) clearWatchOwnerItem(store, match.id, 'work-watch: revised');
        store.db.prepare(`
          UPDATE work_watches
          SET state = 'watching', next_action = ?, trigger_json = ?, woken_at = NULL, wake_message_id = NULL,
              escalated_at = NULL, escalate_message_id = NULL, owner_item_id = NULL, updated_at = ?
          WHERE id = ?
        `).run(nextAction, JSON.stringify(tr), t, match.id);
        store.touch();
        return watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(match.id));
      }
      const targetChannelId = roomId || generalRoom(store)?.id;
      if (!targetChannelId) return null;
      const cid = 'owner-revise:' + itemId;
      const existing = store.db.prepare('SELECT * FROM work_watches WHERE client_id = ?').get(cid);
      if (existing) return watchView(existing);
      const id = newWatchId();
      const title = clip('Revise: ' + cleanFirst, 96);
      const trigSpec = {
        sourceMessageId: messageId || null,
        keywords: extractAssignmentKeywords(itemText + ' ' + cleanNote),
        commitmentKind: 'deliverable',
        coOwnerSeatIds: [speakerSeatId],
        activeSeatId: speakerSeatId,
        substate: 'in-flight',
        nudgeCycles: 0,
        askedAt: t,
        lastProgressAt: t,
        channelKind: 'direct',
        fromOwnerItemId: itemId,
        revisionNote: cleanNote,
        revisedAt: t,
      };
      store.db.prepare(`
        INSERT INTO work_watches (
          id, client_id, source, title, channel_id, reply_to, source_message_id,
          owner_seat_id, fallback_seat_id, created_by_seat_id, next_action,
          trigger_kind, trigger_json, state, nudge_after_ms, escalate_after_ms, stale_after_ms,
          created_at, updated_at
        ) VALUES (?, ?, 'owner-auto', ?, ?, NULL, ?, ?, NULL, NULL, ?, 'assignment', ?, 'watching', ?, ?, ?, ?, ?)
      `).run(
        id, cid, title, targetChannelId, messageId || null,
        speakerSeatId, nextAction, JSON.stringify(trigSpec),
        DEFAULT_NUDGE_AFTER_MS, DEFAULT_ESCALATE_AFTER_MS, settings.autoAssignStaleMs, t, t,
      );
      store.touch();
      return watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(id));
    }

    if (decision === 'approve' && match) {
      const tr = parseJson(match.trigger_json, {});
      delete tr.linkedOwnerItemId;
      delete tr.blockerSummary;
      delete tr.blockedAt;
      tr.approvedItemId = itemId;
      tr.approvedAt = t;
      tr.substate = 'in-flight';
      tr.lastProgressAt = t;
      tr.activeSeatId = speakerSeatId;
      const nextAction = `the owner approved "${cleanFirst}" — execute/ship it and post verified live status.`;
      if (match.owner_item_id) clearWatchOwnerItem(store, match.id, 'work-watch: approved');
      store.db.prepare(`
        UPDATE work_watches
        SET state = 'watching', next_action = ?, trigger_json = ?, woken_at = NULL, wake_message_id = NULL,
            escalated_at = NULL, escalate_message_id = NULL, owner_item_id = NULL, updated_at = ?
        WHERE id = ?
      `).run(nextAction, JSON.stringify(tr), t, match.id);
      store.touch();
      return watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(match.id));
    }
    return null;
  });
}

export function nudgeWorkWatch(store, watchId, input = {}, { viewer = null, onMessage = null } = {}) {
  ensureWorkWatches(store);
  obj(input || {}, 'The watch nudge', ['note'], []);
  const row = store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId);
  if (!row) throw notFound('That work watch');
  const room = store.channel(row.channel_id);
  if (!room || (viewer && !store.visible(viewer, room))) throw notFound('That work watch');
  if (!ACTIVE_STATES.has(row.state)) throw refuse(409, 'WATCH_NOT_ACTIVE', 'That request is already closed.');

  const note = input?.note ? str(input.note, 'note', { min: 1, max: 500, multiline: true }) : '';
  const trig = parseJson(row.trigger_json, {});
  const allTargets = [...new Set([
    trig.activeSeatId,
    row.owner_seat_id,
    row.fallback_seat_id,
    ...(Array.isArray(trig.coOwnerSeatIds) ? trig.coOwnerSeatIds : []),
  ].filter((sid) => sid && store.seat(sid)?.enabled && store.visible({ seatId: sid }, room)))];
  if (!allTargets.length) throw refuse(409, 'NO_ACTIVE_OWNER', 'No enabled agent is available to nudge on this request.');
  const targetIds = allTargets.filter((sid) => !lastTurnWasRefusedForWatch(store, row, sid));
  if (!targetIds.length) {
    const firstName = store.seat(allTargets[0])?.name || 'The agent';
    throw refuse(409, 'LAST_TURN_REFUSED', `${firstName}’s last turn on this item was refused by its app; rephrase in a fresh message or assign another seat instead.`);
  }

  const pushed = [];
  const res = store.tx(() => {
    const cur = store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId);
    const now = store.clock().getTime();
    const t = new Date(now).toISOString();
    const names = targetIds.map((sid) => store.seat(sid)?.name).filter(Boolean);
    const mentions = names.map((n) => '@' + n).join(' ');
    const age = fmtDuration(Math.max(0, now - (Date.parse(cur.created_at) || now)));
    const hasGpt = targetIds.some((sid) => isGptSeat(store.seat(sid)));
    const lines = hasGpt
      ? [
          `${mentions} Check-in on task ${watchItemRef(cur)} (asked ${age} ago): ${note ? clip(note.replace(/^\s*>+\s*/gm, ''), 200) : 'please post current status in this thread.'}`,
        ]
      : [
          `${mentions} Check-in from the owner on "${cur.title}" (asked ${age} ago).`,
          note ? `Note: ${note}` : `Next step: ${cur.next_action}`,
        ];
    const msg = postStaffmorWake(store, {
      channelId: cur.channel_id,
      replyTo: cur.reply_to || cur.wake_message_id || null,
      text: lines.join('\n'),
      seatIds: targetIds,
      watchMeta: { id: cur.id, op: 'owner-nudge' },
      t,
    });
    const nextState = cur.state === 'escalated' ? 'escalated' : 'woken';
    const nextWakeCount = (cur.wake_count || 0) + 1;
    store.db.prepare(`
      UPDATE work_watches
      SET state = ?, woken_at = COALESCE(woken_at, ?), wake_message_id = COALESCE(?, wake_message_id),
          wake_count = ?, last_wake_at = ?, updated_at = ?
      WHERE id = ?
    `).run(nextState, t, msg?.id || null, nextWakeCount, t, t, cur.id);
    store.touch();
    if (msg) pushed.push({ channelId: cur.channel_id, message: msg });
    return {
      watch: watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(cur.id)),
      message: msg,
      nudgedNames: names,
    };
  });
  for (const p of pushed) onMessage?.(p.channelId, p.message);
  return res;
}

function commitmentParticipantIds(row, trig) {
  return [...new Set([
    row.owner_seat_id,
    row.fallback_seat_id,
    trig?.activeSeatId,
    ...(Array.isArray(trig?.coOwnerSeatIds) ? trig.coOwnerSeatIds : []),
  ].filter(Boolean))];
}

function collectCheckInMessageIds(store, row) {
  const ids = new Set([row.wake_message_id, row.escalate_message_id].filter(Boolean));
  try {
    const watchMsgs = store.db.prepare(`
      SELECT id FROM messages
      WHERE channel_id = ?
        AND author = 'staffmor'
        AND retracted_at IS NULL
        AND context IS NOT NULL
        AND json_extract(context, '$.workWatch.id') = ?
      ORDER BY seq DESC
      LIMIT 20
    `).all(row.channel_id, row.id);
    for (const wm of watchMsgs) if (wm?.id) ids.add(wm.id);
  } catch {}
  return ids;
}

function isRelevantToCommitment(store, row, trig, m, keywords, siblingOpen) {
  const text = String(m.text || '');
  const low = text.toLowerCase();
  if (m.reply_to && [row.reply_to, row.source_message_id, row.wake_message_id, row.escalate_message_id].filter(Boolean).includes(m.reply_to)) {
    return true;
  }
  const hitCount = keywords.filter((k) => k.length >= 3 && low.includes(k)).length;
  if (m.channel_id === row.channel_id) {
    if (trig.channelKind !== 'direct') {
      return Boolean(hitCount > 0 || (row.reply_to && m.reply_to === row.reply_to));
    }
    if (siblingOpen.length <= 1) return true;
    let bestSibling = 0;
    for (const sib of siblingOpen) {
      if (sib.id === row.id) continue;
      const sibKw = Array.isArray(sib.keywords) ? sib.keywords : [];
      const sc = sibKw.filter((k) => k.length >= 3 && low.includes(k)).length;
      if (sc > bestSibling) bestSibling = sc;
    }
    if (bestSibling > hitCount) return false;
    if (hitCount > 0) return true;
    return siblingOpen[0]?.id === row.id;
  }
  if (COMMITMENT_META_REPORT_RE.test(text)) return false;
  const strongHits = keywords.filter((k) => k.length >= 5 && low.includes(k)).length;
  return hitCount >= 2 || strongHits >= 1;
}

function evaluateAssignmentWatch(store, row, trig, { now, localJobs, settings = workWatchSettings() }) {
  const hasEarlierAskedAt = Boolean(
    !trig.revisedAt &&
    !trig.approvedAt &&
    trig.askedAt &&
    Number.isFinite(Date.parse(trig.askedAt)) &&
    Date.parse(trig.askedAt) < Date.parse(row.created_at),
  );
  const sinceIso = trig.revisedAt || trig.approvedAt || (hasEarlierAskedAt ? trig.askedAt : row.created_at);
  const keywords = Array.isArray(trig.keywords) ? trig.keywords : [];
  const participantIds = commitmentParticipantIds(row, trig);
  const placeholders = participantIds.map(() => '?').join(',');
  const commitmentKind = trig.commitmentKind || 'deliverable';

  if (participantIds.length) {
    const openOwnerItems = store.db.prepare(`
      SELECT id, text, speaker_seat_id, created_at
      FROM owner_items
      WHERE speaker_seat_id IN (${placeholders})
        AND cleared_at IS NULL
        AND is_check = 0
        AND kind = 'ask'
        AND created_at > ?
        AND client_id NOT LIKE 'work-watch:%'
      ORDER BY created_at DESC
      LIMIT 10
    `).all(...participantIds, sinceIso);
    for (const oi of openOwnerItems) {
      const low = String(oi.text || '').toLowerCase();
      if (!keywords.length || keywords.some((k) => k.length >= 4 && low.includes(k))) {
        return {
          awaitingOwner: true,
          ownerItemId: oi.id,
          ownerItemText: oi.text,
          activeSeatId: oi.speaker_seat_id || row.owner_seat_id,
          lastProgressMs: now,
        };
      }
    }
  }

  const sourceSeqRow = row.source_message_id && !trig.revisedAt && !trig.approvedAt && !hasEarlierAskedAt
    ? store.db.prepare('SELECT seq FROM messages WHERE id = ?').get(row.source_message_id)
    : null;
  const sourceSeq = sourceSeqRow?.seq ?? null;
  const msgs = participantIds.length
    ? (sourceSeq != null
        ? store.db.prepare(`
            SELECT id, channel_id, reply_to, speaker_seat_id, text, context, created_at
            FROM messages
            WHERE author = 'assistant'
              AND speaker_seat_id IN (${placeholders})
              AND retracted_at IS NULL
              AND (created_at > ? OR (created_at >= ? AND seq > ?))
            ORDER BY seq ASC
            LIMIT 80
          `).all(...participantIds, sinceIso, sinceIso, sourceSeq)
        : store.db.prepare(`
            SELECT id, channel_id, reply_to, speaker_seat_id, text, context, created_at
            FROM messages
            WHERE author = 'assistant'
              AND speaker_seat_id IN (${placeholders})
              AND retracted_at IS NULL
              AND created_at > ?
            ORDER BY seq ASC
            LIMIT 80
          `).all(...participantIds, sinceIso))
    : [];

  const recentSibFloor = new Date(now - 10 * 60e3).toISOString();
  const siblingOpen = trig.channelKind === 'direct'
    ? store.db.prepare("SELECT id, trigger_json, created_at FROM work_watches WHERE source = 'owner-auto' AND channel_id = ? AND (state IN ('watching', 'woken', 'escalated') OR (state = 'completed' AND updated_at >= ?)) ORDER BY created_at DESC LIMIT 16")
        .all(row.channel_id, recentSibFloor)
        .map((r) => ({ id: r.id, keywords: parseJson(r.trigger_json, {}).keywords || [] }))
    : [];
  const claimedMessageIds = new Set(
    store.db.prepare('SELECT advanced_message_id FROM work_watches WHERE id != ? AND advanced_message_id IS NOT NULL AND updated_at >= ?')
      .all(row.id, recentSibFloor)
      .map((r) => r.advanced_message_id),
  );

  const handoffTargets = extractHandoffTargets(store, row);
  const checkInMsgIds = collectCheckInMessageIds(store, row);
  let latestProgressMs = Date.parse(trig.lastProgressAt || sinceIso) || Date.parse(sinceIso);
  let latestSeatId = trig.activeSeatId || row.owner_seat_id;
  let latestMsg = null;
  let verifiedDoneMsg = null;
  let blockedMsg = null;
  let blockedNeedsOwner = false;

  for (const m of msgs) {
    if (isPickupOnlyMessage(m) || isAutomaticMessage(m) || isStoppedByAppMessage(m)) continue;
    const text = String(m.text || '');
    const trimmed = text.trim();

    if (m.channel_id === row.channel_id && m.reply_to && checkInMsgIds.has(m.reply_to) && trimmed.length >= 2) {
      return { completed: true, by: 'checkin-thread-reply', messageId: m.id };
    }

    if (handoffTargets.length && trimmed.length >= 16) {
      const mRoom = store.channel(m.channel_id);
      const isDirectMsg = Boolean(mRoom && mRoom.kind === 'direct');
      const isGeneral = Boolean(mRoom && mRoom.kind === 'room' && String(mRoom.name || '').toLowerCase() === 'general');
      const kickoffOnly = KICKOFF_ONLY_RE.test(text) && !isVerifiedCompletionText(text) && !isFinalPhaseCompletionMessage(m);
      for (const target of handoffTargets) {
        const tagged = new RegExp('(?:^|[\\s(\\[])@' + escRe(target) + '\\b', 'i').test(text);
        const mentionedGeneral = isGeneral && new RegExp('\\b' + escRe(target) + '\\b', 'i').test(text);
        if ((tagged && (!isDirectMsg || !kickoffOnly)) || (mentionedGeneral && !kickoffOnly)) {
          if (commitmentKind === 'handoff') {
            return { completed: true, by: 'handoff-completed', messageId: m.id };
          }
        }
      }
    }

    if (!isRelevantToCommitment(store, row, trig, m, keywords, siblingOpen)) continue;

    const msgMs = Date.parse(m.created_at) || 0;
    if (msgMs > latestProgressMs) latestProgressMs = msgMs;
    latestSeatId = m.speaker_seat_id || latestSeatId;
    latestMsg = m;

    if ((isVerifiedCompletionText(text) || isFinalPhaseCompletionMessage(m)) && !claimedMessageIds.has(m.id)) {
      verifiedDoneMsg = m;
      blockedMsg = null;
      blockedNeedsOwner = false;
    } else if (BLOCKED_CUE_RE.test(text)) {
      blockedMsg = m;
      blockedNeedsOwner = NEEDS_OWNER_BLOCKER_RE.test(text);
      verifiedDoneMsg = null;
    } else if (KICKOFF_ONLY_RE.test(text)) {
      verifiedDoneMsg = null;
      if (blockedMsg && Date.parse(m.created_at) > Date.parse(blockedMsg.created_at) && !/\b(?:still\s+blocked|still\s+stopped)\b/i.test(text)) {
        blockedMsg = null;
        blockedNeedsOwner = false;
      }
    }
  }

  if (!verifiedDoneMsg && keywords.length) {
    const shippedMsgs = store.db.prepare(`
      SELECT id, text, created_at
      FROM messages
      WHERE retracted_at IS NULL
        AND created_at > ?
        AND (lower(text) LIKE 'shipped:%' OR lower(text) LIKE '%\nshipped:%')
      ORDER BY seq DESC
      LIMIT 25
    `).all(sinceIso);
    for (const sm of shippedMsgs) {
      const low = String(sm.text || '').toLowerCase();
      const hits = keywords.filter((k) => k.length >= 4 && low.includes(k)).length;
      if (hits >= 2 || (keywords.length === 1 && hits === 1)) {
        verifiedDoneMsg = sm;
        break;
      }
    }
  }

  if (!verifiedDoneMsg) {
    const closureAnchors = [row.source_message_id, row.reply_to].filter(Boolean);
    const taskRefLow = String(trig.taskRef || extractTaskRef(row.title) || '').toLowerCase();
    const closureCandidates = [];
    if (closureAnchors.length) {
      const cMarks = closureAnchors.map(() => '?').join(',');
      closureCandidates.push(...store.db.prepare(`
        SELECT id, text, context, created_at
        FROM messages
        WHERE retracted_at IS NULL
          AND author IN ('assistant', 'owner')
          AND created_at > ?
          AND reply_to IN (${cMarks})
        ORDER BY seq DESC
        LIMIT 25
      `).all(sinceIso, ...closureAnchors));
    }
    if (taskRefLow.length >= 4) {
      closureCandidates.push(...store.db.prepare(`
        SELECT id, text, context, created_at
        FROM messages
        WHERE retracted_at IS NULL
          AND author IN ('assistant', 'owner')
          AND created_at > ?
          AND lower(text) LIKE '%' || ? || '%'
        ORDER BY seq DESC
        LIMIT 20
      `).all(sinceIso, taskRefLow));
    }
    for (const cm of closureCandidates) {
      if (isPickupOnlyMessage(cm) || isAutomaticMessage(cm) || isStoppedByAppMessage(cm)) continue;
      const ctext = String(cm.text || '');
      if (EXPLICIT_CLOSURE_RE.test(ctext) && !NEGATED_DONE_RE.test(ctext)) {
        return { completed: true, by: 'explicit-closure', messageId: cm.id };
      }
    }
  }

  if (verifiedDoneMsg) {
    return { completed: true, by: 'completion-reply', messageId: verifiedDoneMsg.id };
  }

  if (participantIds.length) {
    const childWatch = store.db.prepare(`
      SELECT id FROM work_watches
      WHERE id != ? AND owner_seat_id IN (${placeholders}) AND source != 'owner-auto' AND state IN ('watching', 'woken') AND created_at >= ?
      LIMIT 1
    `).get(row.id, ...participantIds, sinceIso);
    if (childWatch) {
      return { inFlight: true, substate: 'running', lastProgressMs: now, activeSeatId: latestSeatId, latestMsg };
    }
  }

  if (Array.isArray(localJobs) && localJobs.length) {
    const seatMsgText = msgs.map((m) => String(m.text || '').toLowerCase()).join('\n');
    const seatNames = new Set(participantIds.map((sid) => (store.seat(sid)?.name || '').toLowerCase()).filter(Boolean));
    const linkedRunning = localJobs.some((j) =>
      (j.seatHint && seatNames.has(j.seatHint.toLowerCase()))
      || (j.tag && j.tag.length >= 4 && seatMsgText.includes(j.tag.toLowerCase()))
    );
    if (linkedRunning) {
      return { inFlight: true, substate: 'running', lastProgressMs: now, activeSeatId: latestSeatId, latestMsg };
    }
  }

  if (blockedMsg) {
    const blockedMs = Date.parse(blockedMsg.created_at) || now;
    const blockerSummary = clip(String(blockedMsg.text || '').replace(/^\[Mirrored from desktop[^\]]*\]\s*/i, ''), 180);
    const graceMs = Number.isFinite(settings.blockedAskGraceMs) ? settings.blockedAskGraceMs : DEFAULT_BLOCKED_ASK_GRACE_MS;
    const alreadyWokenForBlocker = trig.blockedWakeMsgId === blockedMsg.id;

    if (blockedNeedsOwner && !alreadyWokenForBlocker && (now - blockedMs >= graceMs)) {
      return {
        wake: true,
        outcome: 'blocked-needs-ask',
        detail: `noted a blocker needing the owner without filing a For You ask: "${clip(blockerSummary, 130)}"`,
        substate: 'blocked',
        blockerSummary,
        blockedAt: blockedMsg.created_at,
        blockedMsgId: blockedMsg.id,
        activeSeatId: blockedMsg.speaker_seat_id || latestSeatId,
        lastProgressMs: latestProgressMs,
        latestMsg,
      };
    }

    if (now - latestProgressMs >= row.stale_after_ms) {
      return {
        wake: true,
        outcome: 'blocked-stalled',
        detail: `blocked for ${fmtDuration(now - blockedMs)} with no unblock or For You ask: "${clip(blockerSummary, 130)}"`,
        substate: 'blocked',
        blockerSummary,
        blockedAt: blockedMsg.created_at,
        blockedMsgId: blockedMsg.id,
        activeSeatId: blockedMsg.speaker_seat_id || latestSeatId,
        lastProgressMs: latestProgressMs,
        latestMsg,
      };
    }

    return {
      inFlight: false,
      substate: 'blocked',
      blockerSummary,
      blockedAt: blockedMsg.created_at,
      blockedMsgId: blockedMsg.id,
      activeSeatId: blockedMsg.speaker_seat_id || latestSeatId,
      lastProgressMs: latestProgressMs,
      latestMsg,
    };
  }

  if (now - latestProgressMs >= row.stale_after_ms) {
    const askedAge = fmtDuration(Math.max(0, now - (Date.parse(row.created_at) || now)));
    return {
      wake: true,
      outcome: 'stale',
      detail: `asked ${askedAge} ago — quiet for ${fmtDuration(now - latestProgressMs)} with no shipped proof or Approve card`,
      substate: 'in-flight',
      activeSeatId: latestSeatId,
      lastProgressMs: latestProgressMs,
      latestMsg,
    };
  }

  return {
    inFlight: false,
    substate: 'in-flight',
    activeSeatId: latestSeatId,
    lastProgressMs: latestProgressMs,
    latestMsg,
  };
}

function normalizeTrigger(store, channelId, rawTrigger) {
  obj(rawTrigger, 'The watch trigger', ['kind', 'pid', 'label', 'path', 'handoffPath', 'awaitSeatId', 'awaitSeat', 'channelId', 'threadId', 'dueAt'], ['kind']);
  const kind = String(rawTrigger.kind || '').trim();
  if (!TRIGGER_KINDS.has(kind)) throw new InputError('Watch trigger kind must be one of: pid, process_label, file, peer, signal, deadline.');
  const spec = {};
  if (rawTrigger.handoffPath != null) spec.handoffPath = str(rawTrigger.handoffPath, 'handoffPath', { min: 1, max: 400 });
  if (kind === 'pid') {
    const pid = Number(rawTrigger.pid);
    if (!Number.isSafeInteger(pid) || pid <= 1) throw new InputError('A pid trigger requires a positive integer pid.');
    spec.pid = pid;
    if (rawTrigger.label != null) spec.label = str(rawTrigger.label, 'label', { min: 1, max: 160 });
  } else if (kind === 'process_label') {
    spec.label = str(rawTrigger.label, 'label', { min: 1, max: 160 });
    spec.tag = extractJobTag(spec.label);
  } else if (kind === 'file') {
    spec.path = str(rawTrigger.path, 'path', { min: 1, max: 400 });
  } else if (kind === 'peer') {
    const seat = resolveSeatRef(store, rawTrigger.awaitSeatId || rawTrigger.awaitSeat);
    if (!seat || !seat.enabled) throw new InputError('A peer trigger requires an enabled awaitSeatId or awaitSeat.');
    spec.awaitSeatId = seat.id;
    spec.awaitSeatName = seat.name;
    spec.channelId = rawTrigger.channelId ? str(rawTrigger.channelId, 'trigger.channelId', { min: 1, max: 80 }) : channelId;
    if (rawTrigger.threadId != null) spec.threadId = str(rawTrigger.threadId, 'trigger.threadId', { min: 1, max: 80 });
  } else if (kind === 'deadline') {
    const dueMs = Date.parse(String(rawTrigger.dueAt || ''));
    if (!Number.isFinite(dueMs)) throw new InputError('A deadline trigger requires a valid ISO timestamp dueAt.');
    spec.dueAt = new Date(dueMs).toISOString();
  }
  return { kind, spec };
}

function clampMs(val, fallback, min, max, label) {
  if (val == null) return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) throw new InputError(`${label} must be between ${min} and ${max} ms.`);
  return Math.round(n);
}

export function createWorkWatch(store, input, { viewer = null } = {}) {
  ensureWorkWatches(store);
  obj(input, 'The work watch', [
    'clientId', 'title', 'channelId', 'replyTo', 'sourceMessageId',
    'ownerSeatId', 'ownerSeat', 'fallbackSeatId', 'fallbackSeat',
    'nextAction', 'trigger', 'nudgeAfterMs', 'escalateAfterMs', 'staleAfterMs',
  ], ['title', 'channelId', 'nextAction', 'trigger']);

  const clientId = input.clientId != null ? checkClientId(input.clientId, 'The watch retry key') : null;
  const title = str(input.title, 'Watch title', { min: 1, max: 160 });
  const nextAction = str(input.nextAction, 'Watch nextAction', { min: 1, max: 600, multiline: true });
  const channelId = str(input.channelId, 'channelId', { min: 1, max: 80 });
  const room = store.channel(channelId);
  if (!room) throw notFound('That channel');
  if (viewer && !store.visible(viewer, room)) throw notFound('That channel');

  const ownerSeat = resolveSeatRef(store, input.ownerSeatId || input.ownerSeat || viewer?.seatId);
  if (!ownerSeat || !ownerSeat.enabled) throw new InputError('ownerSeatId must name an enabled agent.');
  if (!store.visible({ seatId: ownerSeat.id }, room)) {
    throw refuse(403, 'OWNER_SEAT_NOT_IN_CHANNEL', `${ownerSeat.name} cannot see that conversation.`);
  }

  let fallbackSeatId = null;
  if (input.fallbackSeatId || input.fallbackSeat) {
    const fb = resolveSeatRef(store, input.fallbackSeatId || input.fallbackSeat);
    if (!fb || !fb.enabled) throw new InputError('fallbackSeatId must name an enabled agent.');
    fallbackSeatId = fb.id;
  }

  let replyTo = null;
  if (input.replyTo != null && String(input.replyTo).trim()) {
    replyTo = str(input.replyTo, 'replyTo', { min: 1, max: 80 });
    const parent = store.messageRow(replyTo);
    if (!parent || parent.channel_id !== channelId) throw new InputError('replyTo must be a message in the same channel.');
  }

  let sourceMessageId = null;
  if (input.sourceMessageId != null && String(input.sourceMessageId).trim()) {
    sourceMessageId = str(input.sourceMessageId, 'sourceMessageId', { min: 1, max: 80 });
  }

  const { kind, spec } = normalizeTrigger(store, channelId, input.trigger);
  const nudgeAfterMs = clampMs(input.nudgeAfterMs, DEFAULT_NUDGE_AFTER_MS, 5000, 24 * 3600e3, 'nudgeAfterMs');
  const escalateAfterMs = clampMs(input.escalateAfterMs, DEFAULT_ESCALATE_AFTER_MS, 10000, 72 * 3600e3, 'escalateAfterMs');
  const staleAfterMs = clampMs(input.staleAfterMs, DEFAULT_STALE_AFTER_MS, 10000, 7 * 24 * 3600e3, 'staleAfterMs');

  return store.tx(() => {
    if (clientId) {
      const existing = store.db.prepare('SELECT * FROM work_watches WHERE client_id = ?').get(clientId);
      if (existing) {
        if (existing.channel_id !== channelId || existing.owner_seat_id !== ownerSeat.id || existing.trigger_kind !== kind) {
          throw refuse(409, 'WATCH_RETRY_CONFLICT', 'That retry key was already used for a different watch.');
        }
        return { replayed: true, watch: watchView(existing) };
      }
    }
    const id = newWatchId();
    const t = store.clock().toISOString();
    store.db.prepare(`
      INSERT INTO work_watches (
        id, client_id, source, title, channel_id, reply_to, source_message_id,
        owner_seat_id, fallback_seat_id, created_by_seat_id, next_action,
        trigger_kind, trigger_json, state, nudge_after_ms, escalate_after_ms, stale_after_ms,
        created_at, updated_at
      ) VALUES (?, ?, 'explicit', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'watching', ?, ?, ?, ?, ?)
    `).run(
      id, clientId, title, channelId, replyTo, sourceMessageId,
      ownerSeat.id, fallbackSeatId, viewer?.seatId || null, nextAction,
      kind, JSON.stringify(spec), nudgeAfterMs, escalateAfterMs, staleAfterMs, t, t,
    );
    store.touch();
    return { replayed: false, watch: watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(id)) };
  });
}

export function listWorkWatches(store, { viewer = null, state = 'active', limit = 50 } = {}) {
  ensureWorkWatches(store);
  const lim = Math.max(1, Math.min(200, Number(limit) || 50));
  const sql = state === 'all'
    ? 'SELECT * FROM work_watches ORDER BY updated_at DESC LIMIT ?'
    : "SELECT * FROM work_watches WHERE state IN ('watching', 'woken', 'escalated') ORDER BY updated_at DESC LIMIT ?";
  const rows = store.db.prepare(sql).all(lim);
  const access = viewer ? store.access() : null;
  const visible = [];
  for (const r of rows) {
    if (viewer && viewer.seatId) {
      const room = store.channel(r.channel_id);
      if (!room || !store.visible(viewer, room, access)) continue;
    }
    visible.push(watchView(r));
  }
  return { watches: visible };
}

function postStaffmorWake(store, { channelId, replyTo = null, text, seatIds = [], watchMeta = null, t }) {
  const room = store.channel(channelId);
  if (!room) return null;
  const messageId = newId('msg');
  const ctx = watchMeta ? JSON.stringify({ workWatch: watchMeta }) : null;
  store.db.prepare(
    "INSERT INTO messages (id, channel_id, author, kind, text, reply_to, created_at, context) VALUES (?, ?, 'staffmor', 'message', ?, ?, ?, ?)"
  ).run(messageId, channelId, String(text).slice(0, 4000), replyTo || null, t, ctx);
  for (const sid of [...new Set(seatIds.filter(Boolean))]) {
    const seat = store.seat(sid);
    if (seat && seat.enabled && store.visible({ seatId: sid }, room)) {
      store.addNotice({ messageId, seatId: sid, staffmor: false, stepId: messageId, t });
    }
  }
  const row = store.messageRow(messageId);
  return row ? store.messageView(row) : null;
}

function formatWakeText(store, watch, { outcome, detail, targetSeatId = null }) {
  const trig = parseJson(watch.trigger_json, {});
  const seat = store.seat(targetSeatId || (watch.trigger_kind === 'assignment' ? (trig.activeSeatId || watch.owner_seat_id) : watch.owner_seat_id));
  const mention = seat ? '@' + seat.name : 'Team';
  if (outcome === 'pickup-no-job-started') {
    const orderTag = trig.orderCode || watch.title;
    const dispSeat = rowFallbackSeat(store, watch);
    const mentions = [seat, dispSeat].filter(Boolean).map((s) => '@' + s.name).join(' ') || mention;
    return `${mentions} No live job started for ${orderTag} (${clip(detail || 'no running job or out/ output after pickup', 220)}). Start the job or relaunch headless.`;
  }
  if (isGptSeat(seat)) {
    const ref = watchItemRef(watch);
    if (outcome === 'promise-job-finished' || outcome === 'promise-stale') {
      const jobPart = trig.linkedJobLabel ? ` (${String(trig.linkedJobLabel).replace(/[^A-Za-z0-9._/-]/g, '').slice(0, 64)})` : '';
      return `${mention} Promise reminder on ${ref}${jobPart}: please post the result in this thread.`;
    }
    if (watch.trigger_kind === 'assignment') {
      if (outcome === 'blocked-needs-ask') {
        return `${mention} Check-in on task ${ref}: marked blocked with no owner ask open. Please post status or file an ask.`;
      }
      if (outcome === 'blocked-stalled') {
        return `${mention} Check-in on task ${ref}: still blocked with no update yet. Please post status or file an ask.`;
      }
      return `${mention} Check-in on task ${ref}: still open with no final update yet. Please post current status in this thread.`;
    }
    const plainOutcome = outcome === 'failed'
      ? 'background job exited with an error'
      : outcome === 'peer-replied'
        ? 'peer replied'
        : outcome === 'stale'
          ? 'still waiting with no update yet'
          : outcome === 'deadline'
            ? 'check-in time reached'
            : outcome === 'file-ready'
              ? 'handoff file is ready'
              : 'background job finished';
    const safeJobLabel = watch.trigger_kind === 'process_label' && trig.label
      ? String(trig.label).replace(/[^A-Za-z0-9._/-]/g, '').slice(0, 64)
      : '';
    const jobPart = safeJobLabel ? ` (${safeJobLabel})` : '';
    return `${mention} Check-in on task ${ref}${jobPart}: ${plainOutcome}. Please post current status in this thread.`;
  }
  if (outcome === 'promise-job-finished' || outcome === 'promise-stale') {
    return [
      `${mention} Thread promise reminder — "${watch.title}" (${clip(detail || 'no result reply posted yet', 220)}).`,
      `Next step: ${watch.next_action} (nudged seat only; owner was not pinged).`,
    ].join('\n');
  }
  if (watch.trigger_kind === 'assignment') {
    if (outcome === 'blocked-needs-ask') {
      return [
        `${mention} Commitment bumper — "${watch.title}" ${clip(detail || 'hit a blocker needing the owner without filing a For You ask', 220)}.`,
        'File a For You ask right now so it does not get buried in chat, or unblock and ship it.',
      ].join('\n');
    }
    if (outcome === 'blocked-stalled') {
      return [
        `${mention} Commitment bumper — "${watch.title}" is still blocked (${clip(detail || 'no unblock yet', 220)}).`,
        `Next step: ${watch.next_action}`,
      ].join('\n');
    }
    return [
      `${mention} Commitment check-in — "${watch.title}" has not shipped yet (${clip(detail || 'stalled', 200)}).`,
      `Next step: ${watch.next_action}`,
    ].join('\n');
  }
  const what = outcome === 'failed'
    ? `failed (${clip(detail || 'non-zero exit', 140)})`
    : outcome === 'peer-replied'
      ? `ready — ${trig.awaitSeatName || 'peer'} replied`
      : outcome === 'stale'
        ? `stalled (${clip(detail || 'timed out waiting', 120)})`
        : outcome === 'deadline'
          ? 'reached its check-in time'
          : outcome === 'file-ready'
            ? 'handoff artifact landed'
            : 'finished';
  const bits = [`${mention} Work continuation ready — "${watch.title}" ${what}.`];
  if (detail && outcome !== 'failed' && outcome !== 'stale') bits.push(`Detail: ${clip(detail, 240)}`);
  if (trig.handoffPath) bits.push(`Handoff: ${trig.handoffPath}`);
  bits.push(`Next step: ${watch.next_action}`);
  return bits.join('\n');
}

function rowFallbackSeat(store, watch) {
  if (!watch || !watch.fallback_seat_id || watch.fallback_seat_id === watch.owner_seat_id) return null;
  const s = store.seat(watch.fallback_seat_id);
  return s && s.enabled ? s : null;
}

function fireWatchWakeTx(store, row, { outcome, detail = null, now, pushed, targetSeatId = null }) {
  const t = new Date(now).toISOString();
  const trig = parseJson(row.trigger_json, {});
  const primarySeatId = targetSeatId || (row.trigger_kind === 'assignment' ? (trig.activeSeatId || row.owner_seat_id) : row.owner_seat_id);
  const text = formatWakeText(store, row, { outcome, detail, targetSeatId: primarySeatId });
  const wakeSeatIds = outcome === 'pickup-no-job-started' && row.fallback_seat_id && row.fallback_seat_id !== primarySeatId && store.seat(row.fallback_seat_id)?.enabled
    ? [primarySeatId, row.fallback_seat_id]
    : [primarySeatId];
  const msg = postStaffmorWake(store, {
    channelId: row.channel_id,
    replyTo: row.reply_to || null,
    text,
    seatIds: wakeSeatIds,
    watchMeta: { id: row.id, op: 'wake', outcome },
    t,
  });
  store.db.prepare(`
    UPDATE work_watches
    SET state = 'woken', triggered_at = ?, trigger_outcome = ?, trigger_detail = ?,
        woken_at = ?, wake_message_id = ?, wake_count = 1, last_wake_at = ?, updated_at = ?
    WHERE id = ?
  `).run(t, outcome, detail ? clip(detail, 500) : null, t, msg?.id || null, t, t, row.id);
  store.touch();
  if (msg) pushed.push({ channelId: row.channel_id, message: msg });
  return watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(row.id));
}

export function signalWorkWatch(store, watchId, input = {}, { viewer = null, onMessage = null } = {}) {
  ensureWorkWatches(store);
  obj(input, 'The watch signal', ['status', 'exitCode', 'summary', 'handoffPath'], []);
  const row = store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId);
  if (!row) throw notFound('That work watch');
  const room = store.channel(row.channel_id);
  if (viewer && (!room || !store.visible(viewer, room))) throw notFound('That work watch');
  if (row.state !== 'watching') return { alreadyTriggered: true, watch: watchView(row) };

  const status = String(input.status || 'done').trim().toLowerCase();
  const outcome = status === 'failed' || (input.exitCode != null && Number(input.exitCode) !== 0) ? 'failed' : 'done';
  const parts = [];
  if (input.exitCode != null) parts.push('rc=' + Number(input.exitCode));
  if (input.summary) parts.push(str(input.summary, 'summary', { min: 1, max: 400 }));
  const detail = parts.join(' — ') || null;

  const pushed = [];
  const updated = store.tx(() => {
    const cur = store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId);
    if (!cur || cur.state !== 'watching') return { alreadyTriggered: true, watch: watchView(cur) };
    if (input.handoffPath) {
      const trig = parseJson(cur.trigger_json, {});
      trig.handoffPath = str(input.handoffPath, 'handoffPath', { min: 1, max: 400 });
      store.db.prepare('UPDATE work_watches SET trigger_json = ? WHERE id = ?').run(JSON.stringify(trig), watchId);
      cur.trigger_json = JSON.stringify(trig);
    }
    const watch = fireWatchWakeTx(store, cur, { outcome, detail, now: store.clock().getTime(), pushed });
    return { alreadyTriggered: false, watch };
  });
  for (const p of pushed) onMessage?.(p.channelId, p.message);
  return updated;
}

export function advanceWorkWatch(store, watchId, input = {}, { viewer = null } = {}) {
  ensureWorkWatches(store);
  obj(input, 'The watch advancement', ['status', 'note', 'messageId', 'next'], []);
  const row = store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId);
  if (!row) throw notFound('That work watch');
  const room = store.channel(row.channel_id);
  if (viewer && (!room || !store.visible(viewer, room))) throw notFound('That work watch');
  const nextState = String(input.status || 'completed').trim() === 'advanced' ? 'advanced' : 'completed';

  return store.tx(() => {
    const cur = store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId);
    if (!cur) throw notFound('That work watch');
    const t = store.clock().toISOString();
    let chained = null;
    if (input.next) {
      const n = input.next;
      const chainedRes = createWorkWatch(store, {
        title: n.title || cur.title,
        channelId: n.channelId || cur.channel_id,
        replyTo: n.replyTo !== undefined ? n.replyTo : (cur.reply_to || null),
        sourceMessageId: cur.source_message_id || null,
        ownerSeatId: n.ownerSeatId || n.ownerSeat || cur.owner_seat_id,
        fallbackSeatId: n.fallbackSeatId || n.fallbackSeat || cur.fallback_seat_id,
        nextAction: n.nextAction,
        trigger: n.trigger,
        clientId: n.clientId,
        nudgeAfterMs: n.nudgeAfterMs,
        escalateAfterMs: n.escalateAfterMs,
        staleAfterMs: n.staleAfterMs,
      }, { viewer });
      chained = chainedRes.watch;
    }
    if (cur.owner_item_id) {
      clearWatchOwnerItem(store, cur.id, 'work-watch: advanced');
    }
    store.db.prepare(`
      UPDATE work_watches
      SET state = ?, advanced_at = COALESCE(advanced_at, ?), advanced_by = ?, advanced_message_id = COALESCE(?, advanced_message_id),
          chained_watch_id = COALESCE(?, chained_watch_id), updated_at = ?
      WHERE id = ?
    `).run(nextState, t, viewer?.seatId || 'owner', input.messageId || null, chained?.id || null, t, watchId);
    store.touch();
    return {
      watch: watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId)),
      ...(chained ? { nextWatch: chained } : {}),
    };
  });
}

export function cancelWorkWatch(store, watchId, { viewer = null } = {}) {
  ensureWorkWatches(store);
  const row = store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId);
  if (!row) throw notFound('That work watch');
  const room = store.channel(row.channel_id);
  if (viewer && (!room || !store.visible(viewer, room))) throw notFound('That work watch');
  if (viewer && viewer.seatId) {
    const allowed = new Set([row.owner_seat_id, row.created_by_seat_id, row.fallback_seat_id].filter(Boolean));
    if (!allowed.has(viewer.seatId)) throw refuse(403, 'WATCH_FORBIDDEN', 'Only the owner or a seat named on this watch can cancel it.');
  }
  return store.tx(() => {
    const t = store.clock().toISOString();
    if (row.owner_item_id) clearWatchOwnerItem(store, row.id, 'work-watch: cancelled');
    store.db.prepare("UPDATE work_watches SET state = 'cancelled', updated_at = ? WHERE id = ?").run(t, watchId);
    store.touch();
    return { watch: watchView(store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(watchId)) };
  });
}

export function cancelSeatWorkWatches(store, seatId) {
  if (!seatId) return 0;
  ensureWorkWatches(store);
  const rows = store.db.prepare(
    "SELECT id, owner_item_id FROM work_watches WHERE owner_seat_id = ? AND state IN ('watching', 'woken', 'escalated')",
  ).all(seatId);
  if (!rows.length) return 0;
  return store.tx(() => {
    const t = store.clock().toISOString();
    for (const r of rows) {
      if (r.owner_item_id) clearWatchOwnerItem(store, r.id, 'work-watch: seat archived');
      store.db.prepare("UPDATE work_watches SET state = 'cancelled', updated_at = ? WHERE id = ?").run(t, r.id);
    }
    store.touch();
    return rows.length;
  });
}

function messageTurnPhase(m) {
  if (!m || !m.context) return null;
  const ctx = typeof m.context === 'string' ? parseJson(m.context, {}) : m.context;
  return typeof ctx?.turnPhase === 'string' ? ctx.turnPhase.trim().toLowerCase() : null;
}

function isPickupOnlyMessage(m) {
  return messageTurnPhase(m) === 'pickup';
}

const FINAL_STUB_LEAD_RE = /^(?:(?:@[A-Za-z0-9_.-]+[,:\s]+)*)(?:got\s+it|on\s+it|starting|started|kicking\s+off|kicked\s+off|pulling|digging\s+into|checking|working\s+on|looking\s+into|reading\s+the\s+live|investigating|auditing|spawning|swarming|let\s+me\s+(?:check|look|pull|read|trace)|i['’]?ll\s+(?:check|look|start|build|fix|run|pull|dig|take|handle|own|update|ship|deploy)|will\s+(?:check|look|start|build|fix|run|update|ship|deploy|take|handle)|still\s+(?:running|working|checking|waiting)|waiting\s+on)\b/i;

function isFinalPhaseCompletionMessage(m) {
  if (messageTurnPhase(m) !== 'final') return false;
  if (isAutomaticMessage(m) || isStoppedByAppMessage(m)) return false;
  const text = String(m?.text || '').trim();
  if (!text) return false;
  if (PURE_ACK_RE.test(text) || PURE_STATUS_Q_RE.test(text)) return false;

  const isCleanFinalPara = (p) => {
    if (!p || p.length < 16) return false;
    if (PURE_ACK_RE.test(p) || PURE_STATUS_Q_RE.test(p)) return false;
    if (NEGATED_DONE_RE.test(p) || BLOCKED_CUE_RE.test(p)) return false;
    if (FINAL_STUB_LEAD_RE.test(p) && !isVerifiedCompletionText(p) && p.length < 220) return false;
    if (AGENT_PROMISE_RE.test(p) && !isVerifiedCompletionText(p) && p.length < 240) return false;
    if (KICKOFF_ONLY_RE.test(p) && !isVerifiedCompletionText(p) && !SHIP_CONCRETE_PROOF_RE.test(p) && p.length < 160) return false;
    if (p.endsWith('?') && !/\n/.test(p) && !isVerifiedCompletionText(p) && !SHIP_CONCRETE_PROOF_RE.test(p) && p.length < 180) return false;
    return true;
  };

  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (paras.length >= 2) {
    if (!paras.some(isCleanFinalPara)) return false;
    const blockedOwnTask = paras.some((p) => {
      if (isCleanFinalPara(p)) return false;
      if (!NEGATED_DONE_RE.test(p) && !BLOCKED_CUE_RE.test(p)) return false;
      return !SEPARATE_CASE_NOTE_RE.test(p);
    });
    return !blockedOwnTask;
  }

  return isCleanFinalPara(text);
}

function findAdvancementReply(store, row, seatIds, sinceIso) {
  const ids = [...new Set(seatIds.filter(Boolean))];
  if (!ids.length) return null;
  const placeholders = ids.map(() => '?').join(',');
  const wakeTargets = [row.wake_message_id, row.escalate_message_id, row.reply_to].filter(Boolean);
  const room = store.channel(row.channel_id);
  const isDirect = room && room.kind === 'direct';
  const rows = store.db.prepare(`
    SELECT id, channel_id, reply_to, speaker_seat_id, text, context, created_at
    FROM messages
    WHERE author = 'assistant'
      AND retracted_at IS NULL
      AND speaker_seat_id IN (${placeholders})
      AND created_at > ?
    ORDER BY seq ASC
    LIMIT 60
  `).all(...ids, sinceIso);

  const trig = parseJson(row.trigger_json, {});
  const tag = (trig.tag || extractJobTag(trig.label || '') || '').toLowerCase();

  for (const m of rows) {
    if (isPickupOnlyMessage(m) || isAutomaticMessage(m) || isStoppedByAppMessage(m)) continue;
    if (m.channel_id === row.channel_id && m.reply_to && wakeTargets.includes(m.reply_to)) return m;
    if (isDirect && m.channel_id === row.channel_id) return m;
    if (tag.length >= 4 && String(m.text || '').toLowerCase().includes(tag)) return m;
  }
  return null;
}

function findPeerReply(store, row, trig) {
  const chId = trig.channelId || row.channel_id;
  const rows = store.db.prepare(`
    SELECT id, reply_to, text, context, created_at
    FROM messages
    WHERE channel_id = ?
      AND author = 'assistant'
      AND speaker_seat_id = ?
      AND retracted_at IS NULL
      AND created_at > ?
    ORDER BY seq ASC
    LIMIT 20
  `).all(chId, trig.awaitSeatId, row.created_at);
  for (const m of rows) {
    if (isPickupOnlyMessage(m) || isAutomaticMessage(m) || isStoppedByAppMessage(m)) continue;
    if (trig.threadId && m.reply_to !== trig.threadId) continue;
    return m;
  }
  return null;
}

function matchingOfficeJobForLocal(store, job) {
  try {
    if (job.pid) {
      const byPid = store.db.prepare('SELECT * FROM office_jobs WHERE pid = ? ORDER BY updated_at DESC LIMIT 1').get(job.pid);
      if (byPid) return byPid;
    }
    if (job.order_path || job.orderPath) {
      const op = String(job.order_path || job.orderPath).trim();
      const byOrder = store.db.prepare('SELECT * FROM office_jobs WHERE order_path = ? OR order_path = ? ORDER BY updated_at DESC LIMIT 1').get(op, op + '.running');
      if (byOrder) return byOrder;
    }
    const lbl = String(job.label || '').trim();
    if (lbl) {
      const stripped = lbl.replace(/\.md$/i, '').replace(/\/ORDER[-_]/i, '/');
      const byLbl = store.db.prepare('SELECT * FROM office_jobs WHERE lower(label) = lower(?) OR lower(label) = lower(?) ORDER BY updated_at DESC LIMIT 1').get(lbl, stripped);
      if (byLbl) return byLbl;
    }
  } catch {}
  return null;
}

function resolveJobHandoffPath(store, job) {
  const oj = matchingOfficeJobForLocal(store, job);
  if (oj?.cwd) return path.join(oj.cwd, 'out', 'HANDOFF.md');
  const op = String(job.order_path || job.orderPath || '').trim();
  if (op) return path.join(path.dirname(op), 'out', 'HANDOFF.md');
  return null;
}

function isRunOnSeatJob(job) {
  if (!job) return false;
  if (job.job_kind === 'run-on-seat' || job.jobKind === 'run-on-seat') return true;
  return /run-on-seat\.sh\b/.test(String(job.cmd_preview || job.cmdPreview || ''));
}

function hasActiveEnclosingRun(store, job, localJobs, isPidAlive) {
  if (isRunOnSeatJob(job)) return false;
  const tagLow = String(job.tag || '').trim().toLowerCase();
  const labelLow = String(job.label || '').trim().toLowerCase();
  const tokenMatch = (haystack) => {
    const h = String(haystack || '').toLowerCase();
    if (!h) return false;
    if (tagLow.length >= 3 && h.includes(tagLow)) return true;
    const head = tagLow.split(/[-_]/)[0];
    if (head && head.length >= 3 && /\d/.test(head) && new RegExp(`(?:^|[^a-z0-9])${escRe(head)}(?:[^a-z0-9]|$)`, 'i').test(h)) return true;
    return false;
  };
  if (Array.isArray(localJobs)) {
    if (localJobs._suppressedSubstepKeys?.has(job.job_key)) return true;
    if (localJobs._suppressedSubstepLabels?.has(labelLow)) return true;
    for (const lj of localJobs) {
      if (!isRunOnSeatJob(lj)) continue;
      if (tokenMatch(lj.label) || tokenMatch(lj.tag) || tokenMatch(lj.orderPath)) return true;
    }
  }
  try {
    const runningOffice = store.db.prepare("SELECT id, label, kind, pid, cwd, order_path FROM office_jobs WHERE state = 'running' ORDER BY started_at DESC LIMIT 40").all();
    for (const oj of runningOffice) {
      if (oj.pid && oj.pid === job.pid) continue;
      if (oj.pid && typeof isPidAlive === 'function' && !isPidAlive(oj.pid)) continue;
      if (tokenMatch(oj.label) || tokenMatch(oj.order_path) || tokenMatch(oj.cwd)) return true;
    }
  } catch {}
  return false;
}

const SYSTEM_CRON_PREFIX_RE = /^(?:nightly|system|cron|launchd)$/i;

export function isSpecificJobNeedle(raw) {
  const s = String(raw || '').trim();
  if (s.length < 4) return false;
  if (s.includes('/')) {
    const parts = s.split('/').map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2 || s.length < 6 || parts[0].length < 2 || parts[parts.length - 1].length < 2) return false;
    if (SYSTEM_CRON_PREFIX_RE.test(parts[0]) && !isSpecificJobNeedle(parts[parts.length - 1])) return false;
    return true;
  }
  if (/\d/.test(s)) return true;
  if (s.length >= 8 && /^[a-z0-9]{2,}(?:[-_][a-z0-9]{2,})+$/i.test(s)) return true;
  return false;
}

function matchesJobToken(text, needle) {
  const h = String(text || '');
  const n = String(needle || '').trim();
  if (!h || !n) return false;
  return new RegExp(`(?:^|[^a-z0-9])${escRe(n)}(?:[^a-z0-9]|$)`, 'i').test(h);
}

function isAlertReportQuoteForNeedle(text, needle) {
  const h = String(text || '');
  const n = String(needle || '').trim();
  if (!h || !n) return false;
  if (/work continuation ready/i.test(h)) return true;
  return new RegExp(`job\\s+["'\`]?${escRe(n)}["'\`]?\\s+(?:finished|exited|matches\\s+no\\s+job)`, 'i').test(h);
}

function inferJobOwner(store, job, now) {
  const oj = matchingOfficeJobForLocal(store, job);
  let hintedSeat = null;
  if (oj?.launcher_seat_id || oj?.owner_seat_id) {
    const s = store.seat(oj.launcher_seat_id || oj.owner_seat_id);
    if (s && s.enabled) hintedSeat = s;
  }
  if (!hintedSeat && job.seat_hint) {
    hintedSeat = store.db.prepare('SELECT * FROM seats WHERE lower(name) = lower(?) AND enabled = 1 LIMIT 1').get(job.seat_hint) || null;
  }
  if (!hintedSeat && String(job.label || '').includes('/')) {
    const prefix = String(job.label).split('/')[0].trim();
    if (prefix.length >= 2) {
      hintedSeat = store.db.prepare('SELECT * FROM seats WHERE lower(name) = lower(?) AND enabled = 1 LIMIT 1').get(prefix) || null;
    }
  }
  const label = String(job.label || '').trim();
  const tag = String(job.tag || '').trim();
  const shortTag = isRunOnSeatJob(job) && tag.includes('-') ? tag.split('-')[0].trim() : '';
  const searchTags = [...new Set([
    label.includes('/') ? label : '',
    tag,
    shortTag,
  ].filter((x) => isSpecificJobNeedle(x)))];
  const seatPrefixTags = [];
  if (hintedSeat && tag.includes('-')) {
    const segs = tag.split('-').map((x) => x.trim()).filter(Boolean);
    if (segs.length >= 2 && !/^20\d{2}$/.test(segs[1])) {
      const two = `${segs[0]}-${segs[1]}`;
      if (isSpecificJobNeedle(two) && !searchTags.includes(two)) seatPrefixTags.push(two);
    }
    if (segs.length >= 1 && isSpecificJobNeedle(segs[0]) && !searchTags.includes(segs[0])) {
      seatPrefixTags.push(segs[0]);
    }
  }
  const since = new Date(now - 72 * 3600e3).toISOString();
  const findMsgForTag = (needle, speakerOnlySeatId = null) => {
    const rows = store.db.prepare(`
      SELECT m.id, m.channel_id, m.reply_to, m.speaker_seat_id, m.text, m.created_at
      FROM messages m
      WHERE m.created_at >= ?
        AND m.retracted_at IS NULL
        AND m.author = 'assistant'
        AND m.speaker_seat_id IS NOT NULL
        ${speakerOnlySeatId ? 'AND m.speaker_seat_id = ?' : ''}
        AND lower(m.text) LIKE '%' || lower(?) || '%'
        AND m.text NOT LIKE '%is idle but still holding a CLI slot%'
      ORDER BY m.seq DESC
      LIMIT 12
    `).all(...(speakerOnlySeatId ? [since, speakerOnlySeatId, needle] : [since, needle]));
    return rows.find((r) => matchesJobToken(r.text, needle) && !isAlertReportQuoteForNeedle(r.text, needle)) || null;
  };

  for (const needle of searchTags) {
    const msg = (hintedSeat && findMsgForTag(needle, hintedSeat.id))
      || (!hintedSeat || isRunOnSeatJob(job) ? findMsgForTag(needle, null) : null);
    if (msg) {
      const seat = hintedSeat || store.seat(msg.speaker_seat_id);
      if (seat && seat.enabled) {
        const room = store.channel(msg.channel_id);
        const targetRoom = room && store.visible({ seatId: seat.id }, room) ? room : generalRoom(store);
        if (targetRoom) {
          return {
            ownerSeatId: seat.id,
            channelId: targetRoom.id,
            replyTo: targetRoom.id === msg.channel_id && targetRoom.kind !== 'direct' ? (msg.reply_to || msg.id) : null,
            sourceMessageId: msg.id,
          };
        }
      }
    }
  }
  if (hintedSeat) {
    for (const needle of seatPrefixTags) {
      const msg = findMsgForTag(needle, hintedSeat.id);
      if (!msg) continue;
      const room = store.channel(msg.channel_id);
      const targetRoom = room && store.visible({ seatId: hintedSeat.id }, room) ? room : generalRoom(store);
      if (targetRoom) {
        return {
          ownerSeatId: hintedSeat.id,
          channelId: targetRoom.id,
          replyTo: targetRoom.id === msg.channel_id && targetRoom.kind !== 'direct' ? (msg.reply_to || msg.id) : null,
          sourceMessageId: msg.id,
        };
      }
    }
  }
  if (hintedSeat) {
    const ojRoom = oj?.channel_id ? store.channel(oj.channel_id) : null;
    if (ojRoom && store.visible({ seatId: hintedSeat.id }, ojRoom)) {
      return {
        ownerSeatId: hintedSeat.id,
        channelId: ojRoom.id,
        replyTo: ojRoom.kind !== 'direct' ? (oj.reply_to || null) : null,
        sourceMessageId: null,
      };
    }
    const dm = store.db.prepare("SELECT * FROM channels WHERE kind = 'direct' AND seat_id = ? LIMIT 1").get(hintedSeat.id);
    const room = dm || generalRoom(store);
    if (room) return { ownerSeatId: hintedSeat.id, channelId: room.id, replyTo: null, sourceMessageId: null };
  }
  return null;
}

function wasJobAlreadyAnnounced(store, job, anchorMs = null) {
  const exitedMs = anchorMs != null && Number.isFinite(anchorMs) ? anchorMs : Date.parse(job.exited_at);
  if (!Number.isFinite(exitedMs)) return false;
  const windowStart = new Date(exitedMs - 120 * 1000).toISOString();
  const tag = String(job.tag || '').trim();
  const label = String(job.label || '').trim();
  const needles = [...new Set([
    label.length >= 4 ? label : '',
    isSpecificJobNeedle(tag) ? tag : '',
  ].filter(Boolean))];
  if (!needles.length) return false;
  const sql = `
    SELECT text FROM messages
    WHERE created_at >= ?
      AND retracted_at IS NULL
      AND lower(text) LIKE '%' || lower(?) || '%'
      AND text NOT LIKE '%is idle but still holding a CLI slot%'
    ORDER BY seq DESC
    LIMIT 12
  `;
  for (const n of needles) {
    const rows = store.db.prepare(sql).all(windowStart, n);
    if (rows.some((r) => matchesJobToken(r.text, n))) return true;
  }
  return false;
}

export async function workWatchPass(store, {
  now = store.clock().getTime(),
  settings = workWatchSettings(),
  readLocalJobs = readLocalJobsAsync,
  isPidAlive = isPidAliveDefault,
  statFile = (p) => fsp.stat(p),
  onMessage = null,
} = {}) {
  ensureWorkWatches(store);
  const actions = [];
  const pushed = [];

  const activeRows = store.db.prepare("SELECT * FROM work_watches WHERE state IN ('watching', 'woken', 'escalated') ORDER BY created_at ASC").all();
  const needPs = settings.localJobs || activeRows.some((r) => r.trigger_kind === 'assignment' || (r.state === 'watching' && r.trigger_kind === 'process_label'));
  const localJobs = needPs ? await readLocalJobs() : null;

  const fileChecks = new Map();
  const orderDirChecks = new Map();
  const checkFile = async (targetPath) => {
    if (!targetPath || fileChecks.has(targetPath)) return;
    try {
      const st = await statFile(targetPath);
      fileChecks.set(targetPath, { exists: true, size: st.size, mtimeMs: st.mtimeMs, stable: st.size > 0 && (now - st.mtimeMs >= FILE_STABLE_MS) });
    } catch {
      fileChecks.set(targetPath, { exists: false, size: 0, mtimeMs: 0, stable: false });
    }
  };
  const checkOrderOutDir = async (orderDir, sinceMs) => {
    if (!orderDir || ORDER_SECRET_PATH_RE.test(orderDir) || orderDirChecks.has(orderDir)) return;
    const outDir = path.join(orderDir, 'out');
    try {
      const names = await fsp.readdir(outDir);
      let latestFile = null;
      let latestMtimeMs = 0;
      let handoffFile = null;
      for (const name of names.slice(0, 60)) {
        if (!name || name.startsWith('.')) continue;
        try {
          const st = await statFile(path.join(outDir, name));
          if (st.size > 0 && /^HANDOFF.*\.md$/i.test(name)) {
            handoffFile = name;
          }
          if (st.size > 0 && st.mtimeMs >= sinceMs && st.mtimeMs > latestMtimeMs) {
            latestMtimeMs = st.mtimeMs;
            latestFile = name;
          }
        } catch {}
      }
      orderDirChecks.set(orderDir, {
        hasHandoff: Boolean(handoffFile),
        handoffFile,
        hasFreshOutput: Boolean(latestFile),
        latestFile,
        latestMtimeMs,
      });
    } catch {
      orderDirChecks.set(orderDir, { hasHandoff: false, handoffFile: null, hasFreshOutput: false, latestFile: null, latestMtimeMs: 0 });
    }
  };
  for (const r of activeRows) {
    const trig = parseJson(r.trigger_json, {});
    if ((r.state === 'watching' || r.state === 'woken') && (r.source === 'order-pickup' || trig.isOrderPickup) && trig.orderDir) {
      const pickupMs = Date.parse(trig.pickupAt || r.created_at) || now;
      await checkOrderOutDir(trig.orderDir, pickupMs - 60 * 1000);
    }
    if (r.state !== 'watching') continue;
    const targetPath = r.trigger_kind === 'file' ? trig.path : trig.handoffPath;
    if (targetPath) await checkFile(targetPath);
  }
  if (settings.localJobs && Array.isArray(localJobs)) {
    const preOpenJobs = store.db.prepare('SELECT * FROM work_watch_jobs WHERE resolved_at IS NULL').all();
    for (const j of [...localJobs, ...preOpenJobs]) {
      if (!isRunOnSeatJob(j)) continue;
      const hp = resolveJobHandoffPath(store, j);
      if (hp) await checkFile(hp);
    }
  }

  const runningByLabel = new Map();
  const runningByTag = new Map();
  const runningByKey = new Map();
  if (Array.isArray(localJobs)) {
    for (const j of localJobs) {
      runningByKey.set(j.jobKey, j);
      runningByLabel.set(j.label.toLowerCase(), j);
      if (j.tag) runningByTag.set(j.tag.toLowerCase(), j);
    }
  }

  const t = new Date(now).toISOString();
  store.tx(() => {
    for (const row of activeRows) {
      const cur = store.db.prepare('SELECT * FROM work_watches WHERE id = ?').get(row.id);
      if (!cur || !ACTIVE_STATES.has(cur.state)) continue;
      const trig = parseJson(cur.trigger_json, {});

      if (cur.source === 'owner-auto' && cur.source_message_id && !trig.manualPin) {
        const srcMsg = store.messageRow(cur.source_message_id);
        if (srcMsg && isMirroredBridgeRetryText(srcMsg.text)) {
          if (cur.owner_item_id) clearWatchOwnerItem(store, cur.id, 'work-watch: mirror-retry-cleanup');
          store.db.prepare("UPDATE work_watches SET state = 'cancelled', advanced_at = ?, advanced_by = 'mirror-retry-cleanup', updated_at = ? WHERE id = ?")
            .run(t, t, cur.id);
          store.touch();
          actions.push({ act: 'cancelled-mirror-retry', id: cur.id });
          continue;
        }
        if (srcMsg) {
          const srcDet = detectOwnerAssignment(srcMsg.text, {
            isDirect: trig.channelKind === 'direct',
            hasMention: trig.channelKind !== 'direct',
          });
          if (srcDet.reason === 'pasted-context') {
            if (cur.owner_item_id) clearWatchOwnerItem(store, cur.id, 'work-watch: pasted-context-cleanup');
            store.db.prepare("UPDATE work_watches SET state = 'cancelled', advanced_at = ?, advanced_by = 'pasted-context-cleanup', updated_at = ? WHERE id = ?")
              .run(t, t, cur.id);
            store.touch();
            actions.push({ act: 'cancelled-pasted-context', id: cur.id });
            continue;
          }
        }
      }

      if (cur.state === 'watching') {
        let fire = null;
        if (cur.trigger_kind === 'pid') {
          if (!isPidAlive(trig.pid)) fire = { outcome: 'exited', detail: `pid ${trig.pid} exited` };
        } else if (cur.trigger_kind === 'process_label' && Array.isArray(localJobs)) {
          const match = runningByLabel.get(String(trig.label || '').toLowerCase())
            || (trig.tag ? runningByTag.get(String(trig.tag).toLowerCase()) : null);
          if (match) {
            if (!trig.seenRunningAt || trig.seenPid !== match.pid) {
              trig.seenRunningAt = trig.seenRunningAt || t;
              trig.seenPid = match.pid;
              store.db.prepare('UPDATE work_watches SET trigger_json = ?, updated_at = ? WHERE id = ?')
                .run(JSON.stringify(trig), t, cur.id);
            }
          } else if (trig.seenRunningAt && (!trig.seenPid || !isPidAlive(trig.seenPid))) {
            const ran = fmtDuration(Math.max(0, now - Date.parse(trig.seenRunningAt)));
            fire = { outcome: 'exited', detail: `${trig.label} exited after ${ran}` };
          }
          if (!fire && trig.handoffPath && fileChecks.get(trig.handoffPath)?.stable) {
            fire = { outcome: 'file-ready', detail: `${path.basename(trig.handoffPath)} ready` };
          }
        } else if (cur.trigger_kind === 'file') {
          if (fileChecks.get(trig.path)?.stable) {
            fire = { outcome: 'file-ready', detail: `${path.basename(trig.path)} ready (${fileChecks.get(trig.path).size} bytes)` };
          }
        } else if (cur.trigger_kind === 'peer') {
          const reply = findPeerReply(store, cur, trig);
          if (reply) {
            fire = { outcome: 'peer-replied', detail: clip(reply.text, 200) };
          }
        } else if (cur.trigger_kind === 'deadline') {
          if (now >= Date.parse(trig.dueAt)) {
            fire = { outcome: 'deadline', detail: `scheduled for ${trig.dueAt}` };
          }
        } else if (cur.trigger_kind === 'assignment') {
          const ev = (cur.source === 'order-pickup' || trig.isOrderPickup)
            ? evaluateOrderPickupWatch(store, cur, trig, { now, localJobs, orderDirChecks })
            : (cur.source === 'agent-promise' || trig.isPromise)
              ? evaluatePromiseWatch(store, cur, trig, { now, localJobs, settings })
              : evaluateAssignmentWatch(store, cur, trig, { now, localJobs, settings });
          if (ev.completed) {
            if (cur.owner_item_id) clearWatchOwnerItem(store, cur.id, 'work-watch: completed');
            store.db.prepare("UPDATE work_watches SET state = 'completed', advanced_at = ?, advanced_by = ?, advanced_message_id = ?, updated_at = ? WHERE id = ?")
              .run(t, ev.by, ev.messageId || null, t, cur.id);
            store.touch();
            actions.push({ act: 'completed', id: cur.id, by: ev.by });
            continue;
          }
          let trigChanged = false;
          const targetSeatId = ev.activeSeatId || cur.owner_seat_id;
          const refusedOnWake = ev.wake ? lastTurnWasRefusedForWatch(store, cur, targetSeatId) : null;
          if (ev.awaitingOwner) {
            if (trig.substate !== 'awaiting-owner' || trig.linkedOwnerItemId !== ev.ownerItemId) {
              trig.substate = 'awaiting-owner';
              trig.linkedOwnerItemId = ev.ownerItemId;
              delete trig.blockerSummary;
              delete trig.blockedAt;
              trigChanged = true;
            }
          } else if (refusedOnWake) {
            const firstSuppression = trig.substate !== 'refused' || trig.refusedAt !== refusedOnWake.at || trig.refusedSeatId !== targetSeatId;
            if (firstSuppression) {
              trig.substate = 'refused';
              trig.refusedSeatId = targetSeatId;
              trig.refusedAt = refusedOnWake.at;
              trig.refusedReason = clip(refusedOnWake.reason || 'last turn refused', 200);
              delete trig.linkedOwnerItemId;
              trigChanged = true;
              actions.push({ act: 'wake-suppressed-refused', id: cur.id, ownerSeatId: targetSeatId, outcome: ev.outcome });
            }
          } else {
            if (trig.linkedOwnerItemId) { delete trig.linkedOwnerItemId; trigChanged = true; }
            const nextSub = ev.substate || (ev.inFlight ? 'running' : 'in-flight');
            if (trig.substate !== nextSub) { trig.substate = nextSub; trigChanged = true; }
            if (nextSub === 'blocked') {
              if (ev.blockerSummary && trig.blockerSummary !== ev.blockerSummary) { trig.blockerSummary = ev.blockerSummary; trigChanged = true; }
              if (ev.blockedAt && trig.blockedAt !== ev.blockedAt) { trig.blockedAt = ev.blockedAt; trigChanged = true; }
              if (ev.blockedMsgId && trig.blockedMsgId !== ev.blockedMsgId) { trig.blockedMsgId = ev.blockedMsgId; trigChanged = true; }
              if (ev.wake && ev.outcome === 'blocked-needs-ask' && ev.blockedMsgId) {
                trig.blockedWakeMsgId = ev.blockedMsgId;
                trigChanged = true;
              }
            } else if (trig.blockerSummary || trig.blockedAt) {
              delete trig.blockerSummary;
              delete trig.blockedAt;
              delete trig.blockedMsgId;
              trigChanged = true;
            }
          }
          if (ev.activeSeatId && trig.activeSeatId !== ev.activeSeatId) {
            trig.activeSeatId = ev.activeSeatId;
            trigChanged = true;
          }
          if (ev.lastProgressMs && ev.lastProgressMs > (Date.parse(trig.lastProgressAt || '') || 0)) {
            trig.lastProgressAt = new Date(ev.lastProgressMs).toISOString();
            trigChanged = true;
          }
          if (trigChanged) {
            store.db.prepare('UPDATE work_watches SET trigger_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(trig), t, cur.id);
            cur.trigger_json = JSON.stringify(trig);
          }
          if (ev.wake && !refusedOnWake) {
            fire = { outcome: ev.outcome, detail: ev.detail, targetSeatId };
          }
        }

        if (!fire && cur.trigger_kind !== 'deadline' && cur.trigger_kind !== 'assignment' && now - Date.parse(cur.created_at) >= cur.stale_after_ms) {
          fire = { outcome: 'stale', detail: `no completion after ${fmtDuration(now - Date.parse(cur.created_at))}` };
        }

        if (fire) {
          const targetId = fire.targetSeatId || cur.owner_seat_id;
          const refused = lastTurnWasRefusedForWatch(store, cur, targetId);
          if (refused) {
            if (trig.substate !== 'refused' || trig.refusedAt !== refused.at || trig.refusedSeatId !== targetId) {
              trig.substate = 'refused';
              trig.refusedSeatId = targetId;
              trig.refusedAt = refused.at;
              trig.refusedReason = clip(refused.reason || 'last turn refused', 200);
              store.db.prepare('UPDATE work_watches SET trigger_json = ?, updated_at = ? WHERE id = ?')
                .run(JSON.stringify(trig), t, cur.id);
              store.touch();
              actions.push({ act: 'wake-suppressed-refused', id: cur.id, ownerSeatId: targetId, outcome: fire.outcome });
            }
            continue;
          }
          fireWatchWakeTx(store, cur, { outcome: fire.outcome, detail: fire.detail, now, pushed, targetSeatId: fire.targetSeatId || null });
          actions.push({ act: 'wake', id: cur.id, ownerSeatId: targetId, outcome: fire.outcome });
        }
        continue;
      }

      if (cur.state === 'woken') {
        if (cur.trigger_kind === 'assignment') {
          const ev = (cur.source === 'order-pickup' || trig.isOrderPickup)
            ? evaluateOrderPickupWatch(store, cur, trig, { now, localJobs, orderDirChecks })
            : (cur.source === 'agent-promise' || trig.isPromise)
              ? evaluatePromiseWatch(store, cur, trig, { now, localJobs, settings })
              : evaluateAssignmentWatch(store, cur, trig, { now, localJobs, settings });
          if (ev.completed) {
            if (cur.owner_item_id) clearWatchOwnerItem(store, cur.id, 'work-watch: completed');
            store.db.prepare("UPDATE work_watches SET state = 'completed', advanced_at = ?, advanced_by = ?, advanced_message_id = ?, updated_at = ? WHERE id = ?")
              .run(t, ev.by, ev.messageId || null, t, cur.id);
            store.touch();
            actions.push({ act: 'completed', id: cur.id, by: ev.by });
            continue;
          }
          const wakeAnchorIso = cur.last_wake_at || cur.woken_at;
          const wakeAnchorMs = Date.parse(wakeAnchorIso || '') || 0;
          const newProgressReply = ev.latestMsg && (Date.parse(ev.latestMsg.created_at || '') || 0) > wakeAnchorMs ? ev.latestMsg : null;
          if (ev.awaitingOwner || ev.inFlight || newProgressReply) {
            if (cur.owner_item_id) clearWatchOwnerItem(store, cur.id, 'work-watch: rearmed');
            trig.substate = ev.awaitingOwner ? 'awaiting-owner' : (ev.substate || (ev.inFlight ? 'running' : 'in-flight'));
            if (ev.awaitingOwner) trig.linkedOwnerItemId = ev.ownerItemId;
            else delete trig.linkedOwnerItemId;
            if (ev.substate === 'blocked') {
              trig.blockerSummary = ev.blockerSummary || trig.blockerSummary;
              trig.blockedAt = ev.blockedAt || trig.blockedAt;
              trig.blockedMsgId = ev.blockedMsgId || trig.blockedMsgId;
            } else {
              delete trig.blockerSummary;
              delete trig.blockedAt;
              delete trig.blockedMsgId;
            }
            trig.activeSeatId = newProgressReply?.speaker_seat_id || ev.activeSeatId || trig.activeSeatId || cur.owner_seat_id;
            trig.lastProgressAt = new Date(Math.max(now, ev.lastProgressMs || now)).toISOString();
            trig.nudgeCycles = (trig.nudgeCycles || 0) + 1;
            store.db.prepare(`
              UPDATE work_watches
              SET state = 'watching', trigger_json = ?, woken_at = NULL, wake_message_id = NULL,
                  escalated_at = NULL, escalate_message_id = NULL, owner_item_id = NULL, updated_at = ?
              WHERE id = ?
            `).run(JSON.stringify(trig), t, cur.id);
            store.touch();
            actions.push({ act: 'rearmed', id: cur.id, substate: trig.substate });
            continue;
          }
        } else {
          const reply = findAdvancementReply(store, cur, [cur.owner_seat_id], cur.woken_at);
          if (reply) {
            store.db.prepare("UPDATE work_watches SET state = 'advanced', advanced_at = ?, advanced_by = 'owner-reply', advanced_message_id = ?, updated_at = ? WHERE id = ?")
              .run(t, reply.id, t, cur.id);
            store.touch();
            actions.push({ act: 'advanced', id: cur.id, messageId: reply.id });
            continue;
          }
        }
        const elapsedSinceWake = now - Date.parse(cur.woken_at);
        if (trig.oneShot) {
          if (elapsedSinceWake >= (cur.stale_after_ms || DEFAULT_STALE_AFTER_MS)) {
            store.db.prepare("UPDATE work_watches SET state = 'completed', advanced_at = ?, advanced_by = 'one-shot-expired', updated_at = ? WHERE id = ?")
              .run(t, t, cur.id);
            store.touch();
          }
          continue;
        }
        if (cur.wake_count < 2 && elapsedSinceWake >= cur.nudge_after_ms) {
          const primaryId = cur.trigger_kind === 'assignment' ? (trig.activeSeatId || cur.owner_seat_id) : cur.owner_seat_id;
          const rawNudgeIds = cur.trigger_kind === 'assignment'
            ? [...new Set([primaryId, cur.owner_seat_id, cur.fallback_seat_id].filter((sid) => sid && store.seat(sid)?.enabled))]
            : [cur.owner_seat_id];
          const nudgeIds = rawNudgeIds.filter((sid) => !lastTurnWasRefusedForWatch(store, cur, sid));
          if (!nudgeIds.length) {
            const refused = lastTurnWasRefusedForWatch(store, cur, primaryId);
            trig.substate = 'refused';
            trig.refusedSeatId = primaryId;
            if (refused?.at) trig.refusedAt = refused.at;
            if (refused?.reason) trig.refusedReason = clip(refused.reason, 200);
            store.db.prepare('UPDATE work_watches SET wake_count = 2, trigger_json = ?, updated_at = ? WHERE id = ?')
              .run(JSON.stringify(trig), t, cur.id);
            store.touch();
            actions.push({ act: 'nudge-suppressed-refused', id: cur.id, ownerSeatId: primaryId });
            continue;
          }
          const mentions = nudgeIds.map((sid) => store.seat(sid)?.name).filter(Boolean).map((n) => '@' + n).join(' ') || 'Team';
          const hasGpt = nudgeIds.some((sid) => isGptSeat(store.seat(sid)));
          const text = hasGpt
            ? `${mentions} Follow-up on task ${watchItemRef(cur)} (${fmtDuration(elapsedSinceWake)} since check-in): please post current status or close this item in the thread.`
            : cur.trigger_kind === 'assignment'
              ? `${mentions} Follow-up (${fmtDuration(elapsedSinceWake)} since check-in on "${cur.title}"): still no shipped result or Approve card.\nNext step: ${cur.next_action}`
              : `${mentions} Follow-up (${fmtDuration(elapsedSinceWake)} since "${cur.title}" became ready): no pickup recorded yet.\nNext step: ${cur.next_action}`;
          const msg = postStaffmorWake(store, {
            channelId: cur.channel_id,
            replyTo: cur.wake_message_id || cur.reply_to || null,
            text,
            seatIds: nudgeIds,
            watchMeta: { id: cur.id, op: 'nudge', wakeCount: 2 },
            t,
          });
          store.db.prepare('UPDATE work_watches SET wake_count = 2, last_wake_at = ?, updated_at = ? WHERE id = ?').run(t, t, cur.id);
          store.touch();
          if (msg) pushed.push({ channelId: cur.channel_id, message: msg });
          actions.push({ act: 'nudge', id: cur.id, ownerSeatId: primaryId });
          continue;
        }
        if (elapsedSinceWake >= cur.escalate_after_ms) {
          const activeOwnerId = cur.trigger_kind === 'assignment' ? (trig.activeSeatId || cur.owner_seat_id) : cur.owner_seat_id;
          const ownerSeat = store.seat(activeOwnerId) || store.seat(cur.owner_seat_id);
          const ownerRefused = Boolean(lastTurnWasRefusedForWatch(store, cur, activeOwnerId));
          const coOwners = Array.isArray(trig.coOwnerSeatIds) ? trig.coOwnerSeatIds : [];
          const candidateLeads = [
            cur.fallback_seat_id,
            ...coOwners,
            cur.owner_seat_id,
            ownerSeat?.reports_to,
            ...firstHearers(store, activeOwnerId),
          ].filter((sid) => sid && sid !== activeOwnerId && store.seat(sid)?.enabled && !lastTurnWasRefusedForWatch(store, cur, sid));
          const leadId = candidateLeads[0] || null;
          let escalateMsg = null;
          let ownerItemId = null;
          if (leadId) {
            const leadSeat = store.seat(leadId);
            const curRoom = store.channel(cur.channel_id);
            const targetRoom = curRoom && store.visible({ seatId: leadId }, curRoom) ? curRoom : generalRoom(store);
            if (targetRoom) {
              const askedAge = fmtDuration(Math.max(0, now - (Date.parse(cur.created_at) || now)));
              const escalateSeatIds = ownerRefused ? [leadId] : [leadId, activeOwnerId];
              const hasGpt = escalateSeatIds.some((sid) => isGptSeat(store.seat(sid)));
              const text = hasGpt
                ? `@${leadSeat.name} Escalation on task ${watchItemRef(cur)}: still open after follow-up. Please confirm owner or post status in this thread.`
                : cur.trigger_kind === 'assignment'
                  ? `@${leadSeat.name} Escalation: the owner asked for "${cur.title}" ${askedAge} ago and ${ownerSeat?.name || 'its owner'} has not shipped or advanced it after follow-up.\nPlease claim one clear owner, ship it, or file a For You ask if blocked.`
                  : `@${leadSeat.name} Escalation: "${cur.title}" became ready ${fmtDuration(elapsedSinceWake)} ago and ${ownerSeat?.name || 'its owner'} has not picked it up after a follow-up.\nNext step: ${cur.next_action}`;
              escalateMsg = postStaffmorWake(store, {
                channelId: targetRoom.id,
                replyTo: targetRoom.id === cur.channel_id ? (cur.wake_message_id || cur.reply_to || null) : null,
                text,
                seatIds: escalateSeatIds,
                watchMeta: { id: cur.id, op: 'escalate', leadId },
                t,
              });
              if (escalateMsg) pushed.push({ channelId: targetRoom.id, message: escalateMsg });
            }
          } else if (!trig.neverEscalateOwner && cur.source !== 'agent-promise') {
            const existingAlertId = hasOpenDeliveryOrQuietOwnerAlert(store, cur, now);
            if (existingAlertId) {
              ownerItemId = existingAlertId;
            } else {
              const isCommitment = cur.trigger_kind === 'assignment';
              const askedAge = fmtDuration(Math.max(0, now - (Date.parse(cur.created_at) || now)));
              const r = addOwnerItem(store, {
                kind: isCommitment ? 'alert' : 'ask',
                source: isCommitment ? 'commitment' : 'seat',
                clientId: 'work-watch:' + cur.id,
                speakerSeatId: cur.owner_seat_id,
                text: isCommitment
                  ? `Unshipped request: "${cur.title}" (asked ${askedAge} ago) has not shipped after waking ${ownerSeat?.name || 'its owner'} twice.\nNext step: ${cur.next_action}`
                  : `"${cur.title}" finished ${fmtDuration(elapsedSinceWake)} ago and hasn’t advanced yet (${ownerSeat?.name || 'agent'} was woken twice).\nNext step: ${cur.next_action}`,
              });
              ownerItemId = r?.item?.id || null;
            }
          }
          store.db.prepare(`
            UPDATE work_watches
            SET state = 'escalated', fallback_seat_id = COALESCE(fallback_seat_id, ?),
                escalated_at = ?, escalate_message_id = ?, owner_item_id = COALESCE(owner_item_id, ?), updated_at = ?
            WHERE id = ?
          `).run(leadId, t, escalateMsg?.id || null, ownerItemId, t, cur.id);
          store.touch();
          actions.push({ act: 'escalate', id: cur.id, leadId, ownerItemId });
        }
        continue;
      }

      if (cur.state === 'escalated') {
        if (cur.trigger_kind === 'assignment') {
          const ev = (cur.source === 'agent-promise' || trig.isPromise)
            ? evaluatePromiseWatch(store, cur, trig, { now, localJobs, settings })
            : evaluateAssignmentWatch(store, cur, trig, { now, localJobs, settings });
          if (ev.completed) {
            if (cur.owner_item_id) clearWatchOwnerItem(store, cur.id, 'work-watch: completed');
            store.db.prepare("UPDATE work_watches SET state = 'completed', advanced_at = ?, advanced_by = ?, advanced_message_id = ?, updated_at = ? WHERE id = ?")
              .run(t, ev.by, ev.messageId || null, t, cur.id);
            store.touch();
            actions.push({ act: 'completed', id: cur.id, by: ev.by });
            continue;
          }
          const escAnchorMs = Date.parse(cur.escalated_at || cur.woken_at || '') || 0;
          const newProgressReply = ev.latestMsg && (Date.parse(ev.latestMsg.created_at || '') || 0) > escAnchorMs ? ev.latestMsg : null;
          if (ev.awaitingOwner || ev.inFlight || newProgressReply) {
            if (cur.owner_item_id) clearWatchOwnerItem(store, cur.id, 'work-watch: rearmed-after-escalation');
            trig.substate = ev.awaitingOwner ? 'awaiting-owner' : (ev.substate || (ev.inFlight ? 'running' : 'in-flight'));
            if (ev.awaitingOwner) trig.linkedOwnerItemId = ev.ownerItemId;
            else delete trig.linkedOwnerItemId;
            trig.activeSeatId = newProgressReply?.speaker_seat_id || ev.activeSeatId || trig.activeSeatId || cur.owner_seat_id;
            trig.lastProgressAt = new Date(Math.max(now, ev.lastProgressMs || now)).toISOString();
            trig.nudgeCycles = (trig.nudgeCycles || 0) + 1;
            store.db.prepare(`
              UPDATE work_watches
              SET state = 'watching', trigger_json = ?, woken_at = NULL, wake_message_id = NULL,
                  escalated_at = NULL, escalate_message_id = NULL, owner_item_id = NULL, updated_at = ?
              WHERE id = ?
            `).run(JSON.stringify(trig), t, cur.id);
            store.touch();
            actions.push({ act: 'rearmed', id: cur.id, substate: trig.substate });
            continue;
          }
        } else {
          const reply = findAdvancementReply(store, cur, [cur.owner_seat_id, cur.fallback_seat_id], cur.escalated_at || cur.woken_at);
          if (reply) {
            if (cur.owner_item_id) clearWatchOwnerItem(store, cur.id, 'work-watch: advanced');
            store.db.prepare("UPDATE work_watches SET state = 'advanced', advanced_at = ?, advanced_by = 'reply-after-escalation', advanced_message_id = ?, updated_at = ? WHERE id = ?")
              .run(t, reply.id, t, cur.id);
            store.touch();
            actions.push({ act: 'advanced', id: cur.id, messageId: reply.id });
            continue;
          }
        }
        if (!trig.neverEscalateOwner && cur.source !== 'agent-promise' && !cur.owner_item_id && cur.escalated_at && now - Date.parse(cur.escalated_at) >= settings.ownerAfterMs) {
          const existingAlertId = hasOpenDeliveryOrQuietOwnerAlert(store, cur, now);
          let oid = existingAlertId;
          if (!oid) {
            const ownerSeat = store.seat(cur.owner_seat_id);
            const isCommitment = cur.trigger_kind === 'assignment';
            const askedAge = fmtDuration(Math.max(0, now - (Date.parse(cur.created_at) || now)));
            const r = addOwnerItem(store, {
              kind: isCommitment ? 'alert' : 'ask',
              source: isCommitment ? 'commitment' : 'seat',
              clientId: 'work-watch:' + cur.id,
              speakerSeatId: cur.owner_seat_id,
              text: isCommitment
                ? `Unshipped request: "${cur.title}" (asked ${askedAge} ago) still hasn’t shipped after waking ${ownerSeat?.name || 'its owner'} and escalating to the team.\nNext step: ${cur.next_action}`
                : `"${cur.title}" finished ${fmtDuration(now - Date.parse(cur.woken_at))} ago and still hasn’t advanced after waking ${ownerSeat?.name || 'its owner'} and escalating to the team.\nNext step: ${cur.next_action}`,
            });
            oid = r?.item?.id || null;
          }
          store.db.prepare('UPDATE work_watches SET owner_item_id = ?, updated_at = ? WHERE id = ?').run(oid, t, cur.id);
          store.touch();
          actions.push({ act: existingAlertId ? 'owner-escalate-suppressed' : 'owner-escalate', id: cur.id, ownerItemId: oid });
        }
      }
    }

    if (settings.localJobs && Array.isArray(localJobs)) {
      for (const j of localJobs) {
        if (j.jobKind === 'seat-launcher') continue;
        const trueStartIso = Number.isFinite(j.ageMs) && j.ageMs > 0 ? new Date(now - j.ageMs).toISOString() : t;
        const jobKind = j.jobKind || (isRunOnSeatJob(j) ? 'run-on-seat' : 'bouncer');
        const orderPath = j.orderPath || null;
        store.db.prepare(`
          INSERT INTO work_watch_jobs (job_key, label, tag, pid, seat_hint, cmd_preview, job_kind, order_path, first_seen_at, last_seen_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(job_key) DO UPDATE SET
            first_seen_at = CASE WHEN excluded.first_seen_at < work_watch_jobs.first_seen_at THEN excluded.first_seen_at ELSE work_watch_jobs.first_seen_at END,
            last_seen_at = excluded.last_seen_at,
            seat_hint = COALESCE(work_watch_jobs.seat_hint, excluded.seat_hint),
            job_kind = COALESCE(work_watch_jobs.job_kind, excluded.job_kind),
            order_path = COALESCE(work_watch_jobs.order_path, excluded.order_path)
        `).run(j.jobKey, j.label, j.tag, j.pid, j.seatHint, j.cmdPreview, jobKind, orderPath, trueStartIso, t);
      }

      const openJobs = store.db.prepare('SELECT * FROM work_watch_jobs WHERE resolved_at IS NULL').all();
      for (const job of openJobs) {
        const isRos = isRunOnSeatJob(job);

        if (!isRos && hasActiveEnclosingRun(store, job, localJobs, isPidAlive)) {
          store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = 'suppressed-substep' WHERE job_key = ?").run(t, job.job_key);
          continue;
        }

        const handoffPath = isRos ? resolveJobHandoffPath(store, job) : null;
        const hc = handoffPath ? fileChecks.get(handoffPath) : null;
        const jobStartMs = Date.parse(job.first_seen_at) || 0;
        const handoffReady = Boolean(hc && hc.exists && hc.stable && hc.mtimeMs >= jobStartMs - 5000);

        if (!handoffReady) {
          if (runningByKey.has(job.job_key)) continue;
          if (runningByLabel.has(String(job.label || '').toLowerCase())) {
            store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = 'suppressed-wrapper' WHERE job_key = ?").run(t, job.job_key);
            continue;
          }
          if (!job.exited_at) {
            store.db.prepare('UPDATE work_watch_jobs SET exited_at = ? WHERE job_key = ?').run(t, job.job_key);
            job.exited_at = t;
          }
          const sinceExit = now - Date.parse(job.exited_at);
          if (sinceExit < settings.passiveGraceMs) continue;
        }

        const recentFloor = new Date(now - 72 * 3600e3).toISOString();
        const explicit = store.db.prepare(`
          SELECT id FROM work_watches
          WHERE source = 'explicit' AND created_at >= ?
            AND (
              lower(json_extract(trigger_json, '$.label')) = lower(?)
              OR (? != '' AND lower(json_extract(trigger_json, '$.tag')) = lower(?))
              OR json_extract(trigger_json, '$.pid') = ?
            )
          LIMIT 1
        `).get(recentFloor, job.label, job.tag || '', job.tag || '', job.pid);
        if (explicit) {
          store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = 'watched', watch_id = ? WHERE job_key = ?").run(t, explicit.id, job.job_key);
          continue;
        }

        const matchedOj = matchingOfficeJobForLocal(store, job);
        if (matchedOj && (matchedOj.handback_at || matchedOj.handback_message_id)) {
          store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = 'suppressed-handback' WHERE job_key = ?").run(t, job.job_key);
          continue;
        }

        const dedupFloor = new Date(now - 6 * 3600e3).toISOString();
        const priorAuto = store.db.prepare(`
          SELECT id FROM work_watches
          WHERE source = 'auto-job'
            AND (state IN ('watching', 'woken', 'escalated') OR created_at >= ?)
            AND (
              client_id = ?
              OR lower(json_extract(trigger_json, '$.label')) = lower(?)
              OR (? != '' AND json_extract(trigger_json, '$.orderPath') = ?)
              OR (? != '' AND lower(json_extract(trigger_json, '$.tag')) = lower(?))
            )
          LIMIT 1
        `).get(
          dedupFloor,
          'auto-job:' + job.job_key,
          job.label,
          job.order_path || '', job.order_path || '',
          isSpecificJobNeedle(job.tag) ? job.tag : '', isSpecificJobNeedle(job.tag) ? job.tag : '',
        );
        if (priorAuto) {
          store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = 'suppressed-duplicate', watch_id = ? WHERE job_key = ?").run(t, priorAuto.id, job.job_key);
          continue;
        }

        const endMs = handoffReady ? hc.mtimeMs : Date.parse(job.exited_at);
        const runMs = Math.max(0, endMs - jobStartMs);
        if (!handoffReady && runMs < settings.passiveMinRunMs) {
          store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = 'suppressed-short' WHERE job_key = ?").run(t, job.job_key);
          continue;
        }

        if (wasJobAlreadyAnnounced(store, job, endMs)) {
          store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = 'suppressed-announced' WHERE job_key = ?").run(t, job.job_key);
          continue;
        }

        const inferred = inferJobOwner(store, job, now);
        if (!inferred) {
          store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = 'suppressed-unlinked' WHERE job_key = ?").run(t, job.job_key);
          continue;
        }

        const wid = newWatchId();
        const cid = 'auto-job:' + job.job_key;
        const title = `Job ${job.label}`;
        const nextAction = `Review ${job.label}'s handoff output and advance the next step (or post status in this thread).`;
        const trigJson = JSON.stringify({
          label: job.label,
          tag: job.tag,
          pid: job.pid,
          ranMs: runMs,
          oneShot: true,
          neverEscalateOwner: true,
          ...(job.order_path ? { orderPath: job.order_path } : {}),
          ...(handoffReady && handoffPath ? { handoffPath } : {}),
        });
        store.db.prepare(`
          INSERT OR IGNORE INTO work_watches (
            id, client_id, source, title, channel_id, reply_to, source_message_id,
            owner_seat_id, next_action, trigger_kind, trigger_json, state,
            nudge_after_ms, escalate_after_ms, stale_after_ms, created_at, updated_at
          ) VALUES (?, ?, 'auto-job', ?, ?, ?, ?, ?, ?, 'process_label', ?, 'watching', ?, ?, ?, ?, ?)
        `).run(
          wid, cid, title, inferred.channelId, inferred.replyTo, inferred.sourceMessageId,
          inferred.ownerSeatId, nextAction, trigJson,
          DEFAULT_NUDGE_AFTER_MS, DEFAULT_ESCALATE_AFTER_MS, DEFAULT_STALE_AFTER_MS, job.first_seen_at, t,
        );
        const inserted = store.db.prepare('SELECT * FROM work_watches WHERE client_id = ?').get(cid);
        if (inserted && inserted.state === 'watching') {
          fireWatchWakeTx(store, inserted, {
            outcome: handoffReady ? 'file-ready' : 'exited',
            detail: handoffReady
              ? `out/HANDOFF.md ready after ${fmtDuration(runMs)}`
              : `exited after ${fmtDuration(runMs)} with no handoff pickup recorded in Staffmor`,
            now,
            pushed,
          });
          actions.push({ act: 'auto-wake', id: inserted.id, label: job.label, ownerSeatId: inferred.ownerSeatId, outcome: handoffReady ? 'file-ready' : 'exited' });
        }
        store.db.prepare("UPDATE work_watch_jobs SET resolved_at = ?, outcome = ?, watch_id = ? WHERE job_key = ?")
          .run(t, handoffReady ? 'auto-woken-handoff' : 'auto-woken', inserted?.id || wid, job.job_key);
      }
    }
  });

  for (const p of pushed) onMessage?.(p.channelId, p.message);
  return { actions, pushedCount: pushed.length };
}

const SHIP_ANNOUNCE_RE = /(?:^|\n)\s*(?:[*_#>\s-]*)(?:shipped|deployed|released)\s*[:—–-]/i;
const SHIP_CONCRETE_PROOF_RE = /(?:https?:\/\/\S+|\bv\d+\.\d+(?:\.\d+)?\b|\b(?:commit|build|sha|pr|release)\s*#?[0-9a-f]{6,}\b|\b\d+\/\d+\s+(?:tests?|checks?|suites?|pass(?:ed|ing)?)\b|\b(?:live\s+at|live\s+now|now\s+live|deployed\s+to|pushed\s+to|merged\s+(?:to|into)|restarted\s+and\s+verified)\b|\b[a-z0-9_.-]+\.(?:mjs|js|ts|py|html|css|json|sh)\b)/i;
const SHIP_HASH_RE = /(?:commit|build|sha|rev|`)\s*#?([0-9a-f]{7,12})\b/gi;
const SHIP_SEMVER_RE = /\bv(\d+\.\d+\.\d+)\b/gi;
const SHIP_STOP = new Set(['shipped', 'deployed', 'released', 'fixed', 'updated', 'verified', 'live', 'now', 'done', 'completed', 'with', 'from', 'into', 'that', 'this', 'the', 'and', 'for', 'all', 'are', 'was', 'has', 'have', 'been', 'build', 'commit', 'push', 'pushed']);

function localMidnightIso(nowMs) {
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function cleanShipTitle(raw) {
  const lines = String(raw || '')
    .replace(/^\[Mirrored from desktop[^\]]*\]\s*/i, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[#>*•-]+|\d+[.)])\s*/, '').replace(/[*_`]+/g, '').trim())
    .filter((l) => l && !/^default\s*:/i.test(l) && !/^approve\s*=/i.test(l) && !/^next step\s*:/i.test(l));
  const first = (lines[0] || '')
    .replace(/^(?:@[A-Za-z0-9_.-]+[,:]?\s+)+/, '')
    .replace(/^(?:shipped|deployed|released|done|completed)\s*[:—–-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clip(first || 'Shipped update', 120);
}

function shipTokens(text) {
  const words = String(text || '').toLowerCase().match(/[a-z0-9]{3,24}/g) || [];
  const out = new Set();
  for (const w of words) {
    if (SHIP_STOP.has(w) || STOP_WORDS.has(w)) continue;
    out.add(w);
  }
  return out;
}

function shipProofKeys(text) {
  const keys = new Set();
  const s = String(text || '');
  SHIP_HASH_RE.lastIndex = 0;
  let m;
  while ((m = SHIP_HASH_RE.exec(s)) !== null) {
    const h = m[1].toLowerCase().slice(0, 7);
    if (/[a-f]/.test(h) && /\d/.test(h)) keys.add('hash:' + h);
  }
  SHIP_SEMVER_RE.lastIndex = 0;
  while ((m = SHIP_SEMVER_RE.exec(s)) !== null) {
    keys.add('ver:' + m[1]);
  }
  return keys;
}

function collectShippedMetrics(store, { viewer = null, access = null, now = store.clock().getTime() } = {}) {
  const midnightIso = localMidnightIso(now);
  const weekIso = new Date(now - 7 * 24 * 3600e3).toISOString();
  const seatNames = new Map();
  const seatNameOf = (sid) => {
    if (!sid) return 'Team';
    if (!seatNames.has(sid)) seatNames.set(sid, store.seat(sid)?.name || 'Team');
    return seatNames.get(sid);
  };
  const channelVisible = new Map();
  const canSeeChannel = (channelId) => {
    if (!channelId) return true;
    if (channelVisible.has(channelId)) return channelVisible.get(channelId);
    const room = store.channel(channelId);
    const ok = Boolean(room && (!(viewer && viewer.seatId) || store.visible(viewer, room, access)));
    channelVisible.set(channelId, ok);
    return ok;
  };

  const candidates = [];

  try {
    const approved = store.db.prepare(`
      SELECT id, text, speaker_seat_id, cleared_at, created_at
      FROM owner_items
      WHERE cleared_by = 'owner-approve'
        AND is_check = 0
        AND cleared_at >= ?
      ORDER BY cleared_at DESC
      LIMIT 250
    `).all(weekIso);
    for (const r of approved) {
      const at = r.cleared_at || r.created_at;
      if (!at) continue;
      candidates.push({
        priority: 1,
        id: 'approve:' + r.id,
        who: seatNameOf(r.speaker_seat_id),
        title: cleanShipTitle(r.text),
        rawText: String(r.text || ''),
        at,
        channelId: null,
        messageId: null,
        source: 'owner-approve',
      });
    }
  } catch {}

  try {
    const doneWatches = store.db.prepare(`
      SELECT id, title, channel_id, owner_seat_id, source_message_id, advanced_message_id, advanced_by, advanced_at, updated_at
      FROM work_watches
      WHERE state IN ('completed', 'advanced')
        AND source IN ('owner-auto', 'explicit')
        AND COALESCE(advanced_by, '') NOT IN ('owner-closed', 'owner-denied')
        AND COALESCE(advanced_at, updated_at) >= ?
      ORDER BY COALESCE(advanced_at, updated_at) DESC
      LIMIT 250
    `).all(weekIso);
    for (const w of doneWatches) {
      if (!canSeeChannel(w.channel_id)) continue;
      const at = w.advanced_at || w.updated_at;
      if (!at) continue;
      const advMsg = w.advanced_message_id ? store.messageRow(w.advanced_message_id) : null;
      candidates.push({
        priority: 2,
        id: 'watch:' + w.id,
        who: seatNameOf(w.owner_seat_id),
        title: cleanShipTitle(w.title),
        rawText: [w.title, advMsg?.text || ''].filter(Boolean).join('\n'),
        at,
        channelId: w.channel_id || null,
        messageId: w.advanced_message_id || w.source_message_id || null,
        source: 'work-watch',
      });
    }
  } catch {}

  try {
    const msgs = store.db.prepare(`
      SELECT m.id, m.channel_id, m.speaker_seat_id, m.text, m.context, m.created_at, c.name AS channel_name, c.kind AS channel_kind
      FROM messages m
      JOIN channels c ON c.id = m.channel_id
      WHERE m.author = 'assistant'
        AND m.retracted_at IS NULL
        AND m.kind IN ('message', 'report', 'handoff')
        AND m.created_at >= ?
      ORDER BY m.created_at DESC
      LIMIT 500
    `).all(weekIso);
    for (const m of msgs) {
      if (!canSeeChannel(m.channel_id)) continue;
      if (isPickupOnlyMessage(m) || isAutomaticMessage(m) || isStoppedByAppMessage(m)) continue;
      const text = String(m.text || '').trim();
      if (text.length < 18 || /^\[Mirrored from desktop/i.test(text)) continue;
      if (NEGATED_DONE_RE.test(text) || BLOCKED_CUE_RE.test(text)) continue;
      const isReleaseRoom = m.channel_kind === 'room' && String(m.channel_name || '').toLowerCase() === 'release';
      const isShipPrefix = SHIP_ANNOUNCE_RE.test(text);
      const isVerifiedProof = (isVerifiedCompletionText(text) || isFinalPhaseCompletionMessage(m)) && SHIP_CONCRETE_PROOF_RE.test(text);
      if (!isReleaseRoom && !isShipPrefix && !isVerifiedProof) continue;
      candidates.push({
        priority: isReleaseRoom ? 1 : isShipPrefix ? 2 : 3,
        id: 'msg:' + m.id,
        who: seatNameOf(m.speaker_seat_id),
        title: cleanShipTitle(text),
        rawText: text,
        at: m.created_at,
        channelId: m.channel_id,
        messageId: m.id,
        source: isReleaseRoom ? 'release' : 'message',
      });
    }
  } catch {}

  candidates.sort((a, b) => a.priority - b.priority || (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));

  const dedupe = (list) => {
    const kept = [];
    const seenMsgIds = new Set();
    const seenProofKeys = new Set();
    const seenNormTitles = new Set();
    const keptTokSets = [];
    for (const c of list) {
      if (c.messageId && seenMsgIds.has(c.messageId)) continue;
      const normTitle = c.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (normTitle.length >= 12 && seenNormTitles.has(normTitle)) continue;
      const proofKeys = shipProofKeys(c.rawText);
      let dupProof = false;
      for (const pk of proofKeys) {
        if (seenProofKeys.has(pk)) { dupProof = true; break; }
      }
      if (dupProof) continue;
      const toks = shipTokens(c.title);
      let dupTok = false;
      if (toks.size >= 3) {
        for (const prev of keptTokSets) {
          if (prev.size < 3) continue;
          let inter = 0;
          for (const t of toks) if (prev.has(t)) inter++;
          if (inter >= 3 && inter / Math.min(toks.size, prev.size) >= 0.65) {
            dupTok = true;
            break;
          }
        }
      }
      if (dupTok) continue;
      if (c.messageId) seenMsgIds.add(c.messageId);
      if (normTitle.length >= 12) seenNormTitles.add(normTitle);
      for (const pk of proofKeys) seenProofKeys.add(pk);
      if (toks.size >= 3) keptTokSets.push(toks);
      kept.push({
        id: c.id,
        who: c.who,
        title: c.title,
        at: c.at,
        channelId: c.channelId,
        messageId: c.messageId,
        source: c.source,
      });
    }
    kept.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
    return kept;
  };

  const weekItems = dedupe(candidates);
  const midnightMs = Date.parse(midnightIso);
  const todayItems = weekItems.filter((it) => (Date.parse(it.at) || 0) >= midnightMs);
  return {
    shippedToday: todayItems.length,
    shippedWeek: weekItems.length,
    shippedTodayItems: todayItems.slice(0, 25),
  };
}

export function buildWorkPulse(store, { viewer = null, now = store.clock().getTime(), recentDoneMs = 4 * 3600e3 } = {}) {
  ensureWorkWatches(store);
  const access = viewer ? store.access() : null;
  const recentFloor = new Date(now - recentDoneMs).toISOString();

  const watches = store.db.prepare(`
    SELECT * FROM work_watches
    WHERE state IN ('watching', 'woken', 'escalated')
       OR (state IN ('advanced', 'completed') AND updated_at >= ?)
    ORDER BY
      CASE state WHEN 'escalated' THEN 0 WHEN 'woken' THEN 1 WHEN 'watching' THEN 2 ELSE 3 END,
      updated_at DESC
    LIMIT 30
  `).all(recentFloor);

  const openJobs = store.db.prepare('SELECT * FROM work_watch_jobs WHERE exited_at IS NULL AND resolved_at IS NULL ORDER BY first_seen_at ASC').all();
  const runningByLabel = new Map();
  const runningByTag = new Map();
  for (const j of openJobs) {
    runningByLabel.set(String(j.label || '').toLowerCase(), j);
    if (j.tag) runningByTag.set(String(j.tag).toLowerCase(), j);
  }

  const items = [];
  const claimedJobKeys = new Set();

  for (const w of watches) {
    const room = store.channel(w.channel_id);
    if (!room) continue;
    if (viewer && viewer.seatId && !store.visible(viewer, room, access)) continue;

    const ownerSeat = store.seat(w.owner_seat_id);
    const ownerName = ownerSeat?.name || 'Agent';
    const trig = parseJson(w.trigger_json, {});
    const participantIds = commitmentParticipantIds(w, trig);
    const coOwners = participantIds
      .map((sid) => { const s = store.seat(sid); return s ? { seatId: s.id, name: s.name } : null; })
      .filter(Boolean);
    const ownerDisplay = coOwners.length > 1
      ? coOwners.map((c) => c.name).slice(0, 3).join(' + ')
      : ownerName;

    const pPlace = participantIds.map(() => '?').join(',');
    const latestMsg = participantIds.length
      ? store.db.prepare(`
          SELECT id, channel_id, speaker_seat_id, text, created_at
          FROM messages
          WHERE author = 'assistant' AND speaker_seat_id IN (${pPlace}) AND retracted_at IS NULL AND created_at >= ?
          ORDER BY seq DESC LIMIT 1
        `).get(...participantIds, w.created_at)
      : null;

    let job = null;
    if (trig.label) job = runningByLabel.get(String(trig.label).toLowerCase()) || null;
    if (!job && trig.tag) job = runningByTag.get(String(trig.tag).toLowerCase()) || null;
    if (!job && w.trigger_kind === 'assignment') {
      const seatLows = new Set(coOwners.map((c) => c.name.toLowerCase()));
      const keywords = Array.isArray(trig.keywords) ? trig.keywords : [];
      const latestLow = String(latestMsg?.text || '').toLowerCase();
      job = openJobs.find((j) =>
        (j.seat_hint && seatLows.has(j.seat_hint.toLowerCase()))
        || (j.tag && j.tag.length >= 4 && (latestLow.includes(j.tag.toLowerCase()) || keywords.some((k) => j.tag.toLowerCase().includes(k))))
      ) || null;
    }
    if (job) claimedJobKeys.add(job.job_key);

    let seatWorking = false;
    let workingSeatName = ownerName;
    for (const sid of participantIds) {
      let act = null;
      try { act = store.currentAgentActivity?.(sid, now) || store.activity?.get(sid) || null; } catch {}
      if (act?.state === 'working') {
        seatWorking = true;
        workingSeatName = store.seat(sid)?.name || ownerName;
        break;
      }
    }

    const askedAt = trig.askedAt || w.created_at;
    const ageMs = Math.max(0, now - (Date.parse(askedAt) || now));
    let status = 'in-flight';
    let statusLabel = 'In flight';
    let live = false;
    if (w.state === 'escalated') {
      status = 'escalated';
      const leadName = w.fallback_seat_id ? (store.seat(w.fallback_seat_id)?.name || 'team') : 'you';
      statusLabel = `Escalated to ${leadName}`;
    } else if (w.state === 'completed' || w.state === 'advanced') {
      status = 'completed';
      statusLabel = w.advanced_by === 'owner-denied' ? 'Declined' : w.advanced_by === 'owner-closed' ? 'Closed' : 'Shipped';
    } else if (trig.substate === 'awaiting-owner' && trig.linkedOwnerItemId) {
      status = 'awaiting-owner';
      statusLabel = 'Waiting on your Approve';
    } else if (trig.substate === 'refused') {
      status = 'blocked';
      statusLabel = 'Paused · last turn refused';
    } else if (trig.substate === 'blocked') {
      status = 'blocked';
      const blkAge = trig.blockedAt ? fmtDuration(Math.max(0, now - (Date.parse(trig.blockedAt) || now))) : null;
      statusLabel = blkAge ? `Blocked · ${blkAge}` : 'Blocked';
    } else if (w.state === 'woken') {
      status = 'woken';
      const waitDur = fmtDuration(Math.max(0, now - (Date.parse(w.woken_at || '') || now)));
      statusLabel = seatWorking ? `${workingSeatName} picking up now` : `Check-in sent · awaiting ${ownerDisplay} (${waitDur})`;
      live = seatWorking;
    } else if (job) {
      status = 'running';
      const ran = fmtDuration(Math.max(0, now - (Date.parse(job.first_seen_at) || now)));
      statusLabel = `Running ${job.label} · ${ran}`;
      live = true;
    } else if (seatWorking) {
      status = 'running';
      statusLabel = `${workingSeatName} working now`;
      live = true;
    } else if (w.trigger_kind === 'peer' && trig.awaitSeatName) {
      statusLabel = `Waiting on ${trig.awaitSeatName}`;
    } else if (w.trigger_kind === 'process_label' && trig.label) {
      statusLabel = `Queued ${trig.label}`;
    } else {
      const age = fmtDuration(Math.max(0, now - (Date.parse(trig.lastProgressAt || w.updated_at) || now)));
      statusLabel = `Tracked · last update ${age} ago`;
    }

    const latestLine = trig.substate === 'refused'
      ? clip(trig.refusedReason || 'Last turn was refused by its app.', 160)
      : status === 'blocked' && trig.blockerSummary
        ? clip(trig.blockerSummary, 160)
        : w.state === 'woken' && w.trigger_detail
          ? clip(w.trigger_detail, 160)
          : latestMsg?.text
            ? clip(latestMsg.text.replace(/^\[Mirrored from desktop[^\]]*\]\s*/i, ''), 160)
            : clip(w.next_action, 160);

    items.push({
      id: w.id,
      kind: 'watch',
      source: w.source,
      isOwnerRequest: w.source === 'owner-auto',
      title: w.title,
      ownerSeatId: w.owner_seat_id,
      ownerName,
      ownerDisplay,
      coOwners,
      status,
      statusLabel,
      live,
      askedAt,
      ageMs,
      blockerSummary: trig.blockerSummary || null,
      linkedOwnerItemId: trig.linkedOwnerItemId || w.owner_item_id || null,
      nudgeCount: w.wake_count || 0,
      latestLine,
      latestAt: latestMsg?.created_at || w.updated_at,
      channelId: latestMsg?.channel_id || w.channel_id,
      sourceMessageId: w.source_message_id || null,
      messageId: w.wake_message_id || latestMsg?.id || w.source_message_id || w.reply_to || null,
      job: job ? { label: job.label, running: true, ranMs: Math.max(0, now - (Date.parse(job.first_seen_at) || now)) } : null,
      canNudge: ACTIVE_STATES.has(w.state) && status !== 'awaiting-owner' && trig.substate !== 'refused',
      canMarkDone: ACTIVE_STATES.has(w.state),
    });
  }

  for (const job of openJobs) {
    if (claimedJobKeys.has(job.job_key)) continue;
    const inferred = inferJobOwner(store, job, now);
    if (!inferred) continue;
    const room = store.channel(inferred.channelId);
    if (!room) continue;
    if (viewer && viewer.seatId && !store.visible(viewer, room, access)) continue;
    const ownerSeat = store.seat(inferred.ownerSeatId);
    const ran = fmtDuration(Math.max(0, now - (Date.parse(job.first_seen_at) || now)));
    items.push({
      id: 'job:' + job.job_key,
      kind: 'job',
      source: 'live-job',
      isOwnerRequest: false,
      title: job.label,
      ownerSeatId: inferred.ownerSeatId,
      ownerName: ownerSeat?.name || 'Agent',
      ownerDisplay: ownerSeat?.name || 'Agent',
      coOwners: ownerSeat ? [{ seatId: ownerSeat.id, name: ownerSeat.name }] : [],
      status: 'running',
      statusLabel: `Running · ${ran}`,
      live: true,
      askedAt: job.first_seen_at,
      ageMs: ran ? Math.max(0, now - (Date.parse(job.first_seen_at) || now)) : 0,
      blockerSummary: null,
      linkedOwnerItemId: null,
      nudgeCount: 0,
      latestLine: `Background worker ${job.label} active (Staffmor will wake ${ownerSeat?.name || 'owner'} automatically on completion).`,
      latestAt: job.last_seen_at,
      channelId: inferred.channelId,
      sourceMessageId: inferred.sourceMessageId || null,
      messageId: inferred.sourceMessageId || inferred.replyTo || null,
      job: { label: job.label, running: true, ranMs: Math.max(0, now - (Date.parse(job.first_seen_at) || now)) },
      canNudge: false,
      canMarkDone: false,
    });
  }

  const urgencyRank = { escalated: 0, blocked: 1, woken: 2, 'awaiting-owner': 3, 'in-flight': 4, running: 5, completed: 6 };
  items.sort((a, b) => (urgencyRank[a.status] ?? 9) - (urgencyRank[b.status] ?? 9) || (Date.parse(b.latestAt || 0) - Date.parse(a.latestAt || 0)));

  const active = items.filter((i) => i.status !== 'completed');
  const openRequests = active.filter((i) => i.isOwnerRequest);
  const shipped = collectShippedMetrics(store, { viewer, access, now });
  const counts = {
    active: active.length,
    openRequests: openRequests.length,
    blocked: active.filter((i) => i.status === 'blocked').length,
    awaitingOwner: active.filter((i) => i.status === 'awaiting-owner').length,
    running: active.filter((i) => i.live).length,
    attention: active.filter((i) => i.status === 'woken' || i.status === 'escalated' || i.status === 'blocked').length,
    completedRecent: items.filter((i) => i.status === 'completed').length,
    shippedToday: shipped.shippedToday,
    shippedWeek: shipped.shippedWeek,
    shippedTotal: shipped.shippedWeek,
  };
  return { items, counts, shippedTodayItems: shipped.shippedTodayItems, observedAt: new Date(now).toISOString() };
}
