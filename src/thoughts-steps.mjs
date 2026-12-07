import { randomBytes, createHash } from 'node:crypto';
import { publicStreamEvent, streamText } from './agent-streams.mjs';
import { stepTarget, TARGET_MAX, DETAIL_MAX } from './step-target.mjs';

export const STEP_GRACE_MS = 30e3;
export const STEPS_KEEP_LINES = 400;
export const STEPS_BYTES = 16 * 1024 * 1024;
export const STEPS_PER_POST = 100;
export const JOB_TTL_MS = 12 * 3600e3;
const TOOL = /^[A-Za-z0-9_.:-]{1,80}$/;
const CHECK = /^Automatic check [0-9a-f]{8,32}$/;
const CHECK_KEEP_MS = 5 * 60e3;
const hash = s => createHash('sha256').update(String(s)).digest('hex');
const lineBytes = l => Buffer.byteLength(JSON.stringify(l));

export function authorizeStep(who, ev, ctx) {
  const s = ev.source, now = ctx.now;
  if (!who || who.kind === 'owner' || who.kind === 'local') return { refuse: 'KEY_NEEDED' };
  if (!ctx.seat(s.seatId)) return { refuse: 'NO_SEAT' };
  if (who.kind === 'job') {
    const j = who.job;
    if (s.provider !== 'job') return { refuse: 'WRONG_PROVIDER' };
    if (j.endedAt != null) return { refuse: 'JOB_ENDED' };
    if (now > j.expiresAt) return { refuse: 'JOB_EXPIRED' };
    if (s.jobId !== j.id) return { refuse: 'OTHER_JOB' };
    if (s.seatId !== j.seatId) return { refuse: 'OTHER_SEAT' };
    if ((s.taskId ?? null) !== (j.taskId ?? null)) return { refuse: 'OTHER_TASK' };
    return { ok: true };
  }
  if (s.provider !== 'codex' && s.provider !== 'connector') return { refuse: 'WRONG_PROVIDER' };
  if (who.kind === 'seat' && who.seatId !== s.seatId) return { refuse: ctx.sharedOnly(who.seatId) && !ctx.sharedOnly(s.seatId) ? 'CUSTOMER_TO_TEAM' : 'OTHER_SEAT' };
  if (who.kind !== 'seat' && who.kind !== 'connector') return { refuse: 'KEY_NEEDED' };
  if (ev.check) {
    if (who.kind !== 'connector') return { refuse: 'CHECK_CONNECTOR_ONLY' };
    if (ctx.sharedOnly(s.seatId)) return { refuse: 'CHECK_CUSTOMER' };
    return ev.kind === 'thinking' && CHECK.test(ev.text) ? { ok: true } : { refuse: 'BAD_CHECK' };
  }
  if (!s.sessionId || !s.turnId) return { refuse: 'NO_TURN' };
  const bound = ctx.bound(s.provider, s.sessionId);
  if (!bound) return { refuse: 'UNBOUND' };
  if (bound.seatId !== s.seatId) return { refuse: ctx.sharedOnly(bound.seatId) && !ctx.sharedOnly(s.seatId) ? 'CUSTOMER_TO_TEAM' : 'OTHER_SEAT' };
  const turn = ctx.turn(s.seatId, s.provider, s.sessionId, s.turnId);
  if (!turn) return { refuse: 'NOT_LIVE' };
  if (turn.terminal && now - Date.parse(turn.at) > STEP_GRACE_MS) return { refuse: 'TURN_ENDED' };
  return { ok: true };
}

export function stepLine(ev) {
  const at = ev.at;
  if (ev.kind === 'thinking') return ev.status === 'completed' || ev.status === 'observed' ? { kind: 'thinking', at, text: ev.text.trim() ? ev.text : null } : null;
  if (ev.kind === 'agent') return ev.status === 'completed' && ev.text.trim() ? { kind: 'text', at, text: ev.text } : null;
  if (['tool', 'artifact', 'exchange', 'skill'].includes(ev.kind)) {
    if (ev.status === 'active' || ev.status === 'pending') {
      const rawText = String(ev.text || '').trim();
      const sep = rawText.indexOf(' · ');
      const head = sep > 0 ? rawText.slice(0, sep).trim() : rawText;
      const tail = sep > 0 ? rawText.slice(sep + 3).trim() : '';
      const tool = TOOL.test(head) ? head : 'tool';
      const target = ev.target || (tail ? tail.slice(0, TARGET_MAX) : '');
      return { kind: 'tool', at, tool, ...(target ? { target } : {}), ...(ev.detail ? { detail: ev.detail } : {}) };
    }
    if (['completed', 'failed', 'declined', 'interrupted'].includes(ev.status)) return { kind: 'result', at, ok: ev.status === 'completed' };
  }
  return null;
}

export class ThoughtStepStore {
  constructor({ clock = () => Date.now(), keepLines = STEPS_KEEP_LINES, maxBytes = STEPS_BYTES, onSteps = null } = {}) {
    this.clock = clock; this.keepLines = keepLines; this.maxBytes = maxBytes; this.onSteps = onSteps;
    this.rings = new Map(); this.bytes = 0; this.g = 0;
    this.jobs = new Map(); this.byCredential = new Map();
  }
  ring(orgId, seatId, make = false) {
    const k = orgId + '\n' + seatId;
    let r = this.rings.get(k);
    if (!r && make) this.rings.set(k, r = { orgId, seatId, lines: [], n: 0, bytes: 0, noSteps: false, seen: new Map(), turnKey: null, turnId: null, turnAt: null, turnFrom: 0 });
    return r || null;
  }
  read(orgId, seatId, { after = 0, taskId = null } = {}) {
    const r = this.ring(orgId, seatId);
    if (!r) return { lines: [], n: 0, noSteps: false };
    this.dropChecks(r);
    const lines = r.lines.filter(l => l.n > after && (!taskId || l.taskId === taskId)).map(({ g, bytes, check, ...l }) => l);
    return { lines, n: r.n, noSteps: r.noSteps && !r.lines.length, ...(!taskId && r.turnAt ? { turnAt: r.turnAt } : {}), ...(!taskId && r.turnFrom ? { turnFrom: r.turnFrom } : {}), ...(!taskId && r.turnId ? { turnId: r.turnId } : {}) };
  }
  hasCheck(orgId, seatId, text) {
    const r = this.ring(orgId, seatId);
    if (!r || !CHECK.test(String(text))) return false;
    this.dropChecks(r);
    return r.lines.some(l => l.check && l.text === text);
  }
  dropChecks(r) {
    const now = this.clock();
    if (!r.lines.some(l => l.check && now - l.check > CHECK_KEEP_MS)) return;
    r.lines = r.lines.filter(l => { if (l.check && now - l.check > CHECK_KEEP_MS) { r.bytes -= l.bytes; this.bytes -= l.bytes; return false; } return true; });
  }
  file(orgId, events) {
    const touched = new Set();
    let added = 0;
    for (const { ev, noSteps } of events) {
      const r = this.ring(orgId, ev.source.seatId, true);
      if (noSteps && !r.noSteps) { r.noSteps = true; r.n++; touched.add(r); }
      const l = stepLine(ev);
      if (!l) continue;
      const key = ev.logicalId + '\n' + ev.status;
      if (r.seen.has(key)) continue;
      r.seen.set(key, true);
      if (r.seen.size > 4 * this.keepLines) r.seen.delete(r.seen.keys().next().value);
      if (!ev.check) {
        const turnKey = ev.source.turnId ? 'turn:' + (ev.source.sessionId || '') + ':' + ev.source.turnId : ev.source.jobId ? 'job:' + ev.source.jobId : null;
        if (turnKey && turnKey !== r.turnKey) { r.turnKey = turnKey; r.turnId = ev.source.turnId || null; r.turnFrom = r.n + 1; r.turnAt = l.at || null; }
        else if (!r.turnAt && l.at) r.turnAt = l.at;
      }
      const line = { n: ++r.n, ...l, ...(ev.source.taskId ? { taskId: ev.source.taskId } : {}), ...(ev.source.jobId ? { jobId: ev.source.jobId } : {}) };
      const bytes = lineBytes(line);
      r.lines.push({ ...line, g: ++this.g, bytes, ...(ev.check ? { check: this.clock() } : {}) });
      r.bytes += bytes; this.bytes += bytes; r.noSteps = false;
      added++; touched.add(r);
      while (r.lines.length > this.keepLines) { const old = r.lines.shift(); r.bytes -= old.bytes; this.bytes -= old.bytes; }
    }
    this.trim();
    for (const r of touched) this.onSteps?.(r.orgId, r.seatId, r.n);
    return added;
  }
  trim() {
    while (this.bytes > this.maxBytes) {
      let oldest = null;
      for (const r of this.rings.values()) if (r.lines.length && (!oldest || r.lines[0].g < oldest.lines[0].g)) oldest = r;
      if (!oldest) break;
      const l = oldest.lines.shift(); oldest.bytes -= l.bytes; this.bytes -= l.bytes;
    }
  }
  mintJob({ orgId, seatId, taskId = null }) {
    this.sweepJobs();
    const id = 'job_' + randomBytes(10).toString('hex');
    const credential = 'sjb_' + randomBytes(24).toString('hex');
    const job = { id, orgId, seatId, taskId, expiresAt: this.clock() + JOB_TTL_MS, endedAt: null, h: hash(credential) };
    this.jobs.set(id, job); this.byCredential.set(job.h, job);
    return { jobId: id, credential, expiresAt: new Date(job.expiresAt).toISOString() };
  }
  jobOf(credential) { return typeof credential === 'string' && credential.startsWith('sjb_') ? this.byCredential.get(hash(credential)) || null : null; }
  endJob(job) { if (job.endedAt == null) job.endedAt = this.clock(); return true; }
  liveJob(orgId, seatId) { const now = this.clock(); for (const j of this.jobs.values()) if (j.orgId === orgId && j.seatId === seatId && j.endedAt == null && now <= j.expiresAt) return j; return null; }
  sweepJobs() { const now = this.clock(); for (const j of [...this.jobs.values()]) if (now - Math.min(j.expiresAt, j.endedAt ?? Infinity) > 24 * 3600e3) { this.jobs.delete(j.id); this.byCredential.delete(j.h); } }
}

export function takeSteps(stepsStore, { orgId, who, events, ctx }) {
  if (!Array.isArray(events) || !events.length || events.length > STEPS_PER_POST) return { refuse: 'BAD_STEPS' };
  const ok = [];
  for (const raw of events) {
    let ev;
    try { ev = publicStreamEvent(raw, { step: true }); } catch { return { refuse: 'BAD_STEP' }; }
    if (ev.source.orgId !== orgId) return { refuse: 'OTHER_OFFICE' };
    if (raw.check === true) ev.check = true;
    if (raw.input !== undefined || typeof raw.target === 'string') {
      const st = raw.input !== undefined ? stepTarget(ev.text, raw.input) : { target: streamText(raw.target).replace(/\s+/g, ' ').trim().slice(0, TARGET_MAX), detail: typeof raw.detail === 'string' ? streamText(raw.detail).slice(0, DETAIL_MAX) : '' };
      if (st.target) ev.target = st.target; if (st.detail) ev.detail = st.detail;
    }
    const a = authorizeStep(who, ev, ctx);
    if (!a.ok) return { refuse: a.refuse };
    ok.push({ ev, noSteps: raw.noSteps === true });
  }
  return { stored: stepsStore.file(orgId, ok) };
}
