import fs from 'node:fs';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { str } from '../src/validate.mjs';
import { pathGuard, isCommand, homeOf, TURN_TOOLS, STAFFMOR_TOOLS, GUARD_WORDS } from './claude-driver.mjs';

const env = process.env;
const TIMEOUT_MS = Number(env.STAFFMOR_ASK_TIMEOUT_MS || 30 * 60 * 1000);
export const TIMEOUT_TEXT = 'The owner has not answered yet; stop at a safe point and say what you need';
const CTX = env.STAFFMOR_ASK_CONTEXT || '';
const LOG = CTX ? CTX.replace(/\.ask\.json$/, '.ask.log') : null;
const ASKING = CTX ? CTX.replace(/\.ask\.json$/, '.asking') : null;
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 24);
const log = (event, kv = {}) => {
  const line = new Date().toISOString() + ' MCP ' + event + ' attempt=' + (env.STAFFMOR_ATTEMPT || '-') + Object.entries(kv).map(([k, v]) => ' ' + k + '=' + String(v ?? '-').replace(/\s/g, '_')).join('') + '\n';
  process.stderr.write(line);
  if (LOG) try { fs.appendFileSync(LOG, line, { mode: 0o600 }); } catch {   }
};

function seatAuth() {
  const key = /^Authorization: Bearer (stk_[A-Za-z0-9_-]+)\s*$/.exec(fs.readFileSync(env.STAFFMOR_SEAT_HEADER, 'utf8'));
  if (!key) throw new Error('the agent key file is not in the expected shape');
  return { Authorization: 'Bearer ' + key[1] };
}
async function api(method, p, body) {
  const r = await fetch(env.STAFFMOR_OFFICE + '/api/orgs/' + env.STAFFMOR_ORG + p, { method, headers: { ...seatAuth(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(method + ' ' + p.split('?')[0].replace(/(msg|chan|ntc)_[a-z0-9]+/g, '$1_…') + ' ' + r.status + ' ' + (j.code || '')); e.status = r.status; e.code = j.code; throw e; }
  return j;
}
const readCtx = () => { try { return JSON.parse(fs.readFileSync(CTX, 'utf8')); } catch { return { notices: [] }; } };
const writeCtx = (ctx) => fs.writeFileSync(CTX, JSON.stringify(ctx, null, 2), { mode: 0o600 });
const mine = (n, ctx) => (ctx.seatId === 'staffmor' ? n.to?.staffmor === true : n.to?.seatId === ctx.seatId);

export async function reply({ channel, replyTo, notices = [], text }) {
  const ctx = readCtx();
  const body = String(text ?? '').trim();
  if (!body) return { ok: false, error: 'The answer is empty.' };
  const thread = (ctx.notices || []).filter((n) => n.channel === channel && n.threadId === replyTo);
  if (!thread.length) { log('reply-refused', { why: 'not-this-attempt' }); return { ok: false, error: 'Answer only the threads of the messages in this turn (their channel and thread ids).' }; }
  const ids = (Array.isArray(notices) && notices.length ? notices : thread.map((n) => n.id)).filter((id) => thread.some((n) => n.id === id));
  const out = await api('POST', '/channels/' + channel + '/messages', { clientId: 'cc-' + hash(env.STAFFMOR_ATTEMPT + ':' + replyTo), text: body, via: env.STAFFMOR_VIA, replyTo });
  let read = 0;
  if (ids.length) read = (await api('POST', '/notices/ack', { ids, via: env.STAFFMOR_VIA })).acked ?? 0;
  writeCtx({ ...readCtx(), replied: [...new Set([...(readCtx().replied || []), replyTo])] });
  log('replied', { replayed: Boolean(out.replayed), read });
  return { ok: true, messageId: out.message?.id ?? null, alreadyPosted: Boolean(out.replayed), read };
}

const stepOf = (ctx, itemId) => (ctx.notices || []).find((n) => n.work && n.itemId === itemId);
export async function claim({ itemId }) {
  const ctx = readCtx();
  if (!stepOf(ctx, itemId)) { log('claim-refused', { why: 'not-this-attempt' }); return { ok: false, error: 'Claim only the work steps of the messages in this turn (their item ids).' }; }
  const c = await claimFor({ ...ctx, notices: ctx.notices.filter((n) => n.itemId === itemId) });
  return c ? { ok: true, claimId: c.claimId } : { ok: false, error: 'Staffmor did not give this step to you (another worker may hold it).' };
}
export async function report({ itemId, state, text }) {
  const ctx = readCtx();
  if (!stepOf(ctx, itemId)) { log('report-refused', { why: 'not-this-attempt' }); return { ok: false, error: 'Report only the work steps of the messages in this turn.' }; }
  if (!['working', 'done', 'failed'].includes(state)) return { ok: false, error: 'state is working, done or failed. A question for the owner goes through your normal permission request.' };
  const c = ctx.claim?.itemId === itemId ? ctx.claim : await claimFor({ ...ctx, notices: ctx.notices.filter((n) => n.itemId === itemId) });
  if (!c) return { ok: false, error: 'Claim the step first; Staffmor did not give it to you.' };
  const out = await api('POST', '/work/' + itemId + '/report', { clientId: 'cc-r-' + hash(env.STAFFMOR_ATTEMPT + ':' + itemId + ':' + state + ':' + String(text ?? '')), claimId: c.claimId, state, text: String(text ?? '').trim() || state, via: env.STAFFMOR_VIA });
  writeCtx({ ...readCtx(), reported: [...new Set([...(readCtx().reported || []), itemId + ':' + state])] });
  log('reported', { state, replayed: Boolean(out.replayed) });
  return { ok: true, reportId: out.message?.id ?? null };
}

const keptAsIs = (t) => { try { return str('x\n' + t + '\nx', 'q', { multiline: true, max: Infinity }) === 'x\n' + t + '\nx'; } catch { return false; } };
const json = (v, sp) => JSON.stringify(v, null, sp).replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16));
const exact = (v) => { const t = String(v ?? '').replace(/\n$/, ''); return keptAsIs(t) ? t : json(String(v ?? '')) + '\n(shown with escapes: it holds spaces at line ends, blank lines or control characters the office would not show as they are)'; };
const quoteOf = (o) => { const all = String(o?.quote ?? '').trim(), first = all.split('\n')[0].replace(/\s+/g, ' ').trim(); return '"' + first.slice(0, 90) + (first.length > 90 || all.length > first.length ? '…' : '') + '"'; };
export const forLine = (o) => o ? 'For ' + (o.from === 'your' ? 'your' : o.from ? o.from + '’s' : 'the') + ' message ' + quoteOf(o) + (o.channelName ? ' in "' + o.channelName + '"' : '') + (o.work ? ' (a work step)' : '') + '.' : null;
export function questionText(toolName, input, n = null, origin = null) {
  const i = input || {};
  const who = env.STAFFMOR_SEAT_NAME || 'this agent';
  const head = 'Permission: may ' + who + ' use ' + toolName + '?' + (n ? ' (question ' + n + ' of this turn)' : '') + (origin ? '\n' + forLine(origin) : '');
  const keys = Object.keys(i);
  let body;
  if (toolName === 'Write' && typeof i.file_path === 'string' && keys.every((k) => ['file_path', 'content'].includes(k))) body = 'Write the file ' + exact(i.file_path) + ' with exactly this content:\n' + exact(i.content);
  else if (toolName === 'Edit' && typeof i.file_path === 'string' && keys.every((k) => ['file_path', 'old_string', 'new_string', 'replace_all'].includes(k))) body = 'In the file ' + exact(i.file_path) + (i.replace_all ? ', replace every' : ', replace the one') + ' place that reads:\n' + exact(i.old_string) + '\nwith:\n' + exact(i.new_string);
  else body = keys.length ? 'With exactly these details:\n' + json(i, 2) : '';
  return head + (body ? '\n' + body : '');
}
export const QUESTION_LIMITS = { thread: 8000, step: 1000 };
export { isCommand };
export const COMMAND_REFUSED = 'Staffmor\'s automatic Claude Code connection runs no commands: a command runs as the owner on this computer and could read the office\'s keys, and Staffmor has no proven sandbox for it. Staffmor has told the owner in the thread that this needs a command. Do it without a command if you can; otherwise say in your reply which command it needs, so the owner can run it in manual mode.';
export const COMMAND_LINE = 'This needs a command. Open Claude Code in your office folder to run it.';
export const AMBIGUOUS = 'This turn has messages in more than one thread, so Staffmor cannot tell which one this is for and did not ask the owner. Call mcp__staffmor__focus with that message\'s notice id, then try again.';
const guardEnv = () => ({ officeDir: env.STAFFMOR_DIR, workDir: env.STAFFMOR_WORK_DIR, staffmorHome: env.STAFFMOR_GUARD_HOME || null, home: homeOf(env) });

export function originOf(ctx) {
  const ns = ctx.notices || [];
  if (ctx.focus) { const n = ns.find((x) => x.id === ctx.focus); if (n) return { n }; }
  const key = (x) => x.channel + ' ' + x.threadId;
  const open = ns.filter((x) => !(ctx.replied || []).includes(x.threadId) && !(ctx.handled || []).includes(x.id));
  for (const set of [open, ns]) {
    const threads = [...new Set(set.map(key))];
    if (threads.length === 1) return { n: set.find((x) => key(x) === threads[0]) };
    if (threads.length > 1) return { n: null, ambiguous: true };
  }
  return { n: null, ambiguous: false };
}

export const commandClientId = (attempt) => 'ask-cmd-' + hash(String(attempt));
export function commandTargets(ctx, attempt) {
  const o = originOf(ctx), ns = ctx.notices || [];
  if (o.n) return [{ n: o.n, clientId: commandClientId(attempt) }];
  if (!o.ambiguous) return ns[0] ? [{ n: ns[0], clientId: commandClientId(attempt) }] : [];
  const open = ns.filter((x) => !(ctx.replied || []).includes(x.threadId) && !(ctx.handled || []).includes(x.id));
  const seen = new Set(), out = [];
  for (const n of open.length ? open : ns) { const k = n.channel + ' ' + n.threadId; if (!seen.has(k)) { seen.add(k); out.push({ n, clientId: commandClientId(attempt + ' ' + k) }); } }
  return out;
}
export async function commandLine() {
  const ctx = readCtx();
  if (ctx.commandLine) return { ok: true, alreadyTold: true };
  const targets = commandTargets(ctx, env.STAFFMOR_ATTEMPT);
  if (!targets.length) return { ok: false, error: 'There is no Staffmor conversation in this turn to tell the owner in.' };
  const told = [];
  let replayed = true;
  for (const t of targets) {
    const out = await api('POST', '/channels/' + t.n.channel + '/messages', { clientId: t.clientId, text: COMMAND_LINE, via: env.STAFFMOR_VIA, replyTo: t.n.threadId });
    told.push({ threadId: t.n.threadId, messageId: out.message?.id ?? null });
    replayed &&= Boolean(out.replayed);
  }
  writeCtx({ ...readCtx(), commandLine: { ...told[0], ...(told.length > 1 ? { threads: told } : {}) } });
  log('command-line', { replayed, threads: told.length });
  return { ok: true, alreadyTold: replayed };
}
export async function needs_command() { return commandLine(); }
export async function focus({ notice }) {
  const ctx = readCtx();
  if (!(ctx.notices || []).some((n) => n.id === notice)) return { ok: false, error: 'Name one of this turn\'s notice ids (from your prompt).' };
  writeCtx({ ...ctx, focus: notice });
  log('focus');
  return { ok: true };
}
const tooLong = (len, max) => 'This request is ' + len + ' characters, too long to show the owner in full in Staffmor (up to ' + max + '), so Staffmor did not ask and refused it. Split it into smaller steps, each short enough to show whole.';

function waitLive(check, ms) {
  return new Promise((resolve) => {
    let done = false, ctrl = null, busy = false, again = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); try { ctrl?.abort(); } catch {   } resolve(v); };
    const timer = setTimeout(() => finish(null), ms);
    const run = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try { do { again = false; const v = await check(); if (v?.retryIn) setTimeout(run, v.retryIn); else if (v) return finish(v); } while (again && !done); }
      catch (e) { log('check-failed', { code: e.code || e.message }); }
      finally { busy = false; }
    };
    const listen = async () => {
      while (!done) {
        ctrl = new AbortController();
        try {
          const r = await fetch(env.STAFFMOR_OFFICE + '/api/orgs/' + env.STAFFMOR_ORG + '/live', { headers: seatAuth(), signal: ctrl.signal });
          if (!r.ok) throw new Error('live ' + r.status);
          run();
          let buf = '';
          for await (const chunk of r.body) {
            buf += Buffer.from(chunk).toString('utf8');
            let i;
            while ((i = buf.indexOf('\n\n')) >= 0) { const ev = buf.slice(0, i); buf = buf.slice(i + 2); if (/^data:/m.test(ev)) run(); }
          }
        } catch (e) { if (done) return; log('live-dropped', { code: e.code || e.message }); }
        if (!done) await new Promise((r) => setTimeout(r, 2000));
      }
    };
    run(); listen();
  });
}

async function markHandled(messageIds) {
  const ids = [];
  for (const m of messageIds.filter(Boolean)) {
    try { const ns = await api('GET', '/notices?messageId=' + m + '&limit=10'); ids.push(...(ns.notices || []).filter((x) => mine(x, readCtx())).map((x) => x.id)); }
    catch (e) { log('notice-read-refused', { code: e.code || e.status }); }
  }
  if (!ids.length) return;
  try { await api('POST', '/notices/ack', { ids, via: env.STAFFMOR_VIA }); } catch (e) { log('ack-refused', { code: e.code || e.status }); }
  const ctx = readCtx();
  writeCtx({ ...ctx, handled: [...new Set([...(ctx.handled || []), ...ids])] });
  log('handled', { notices: ids.length });
}

async function claimFor(ctx, only = null) {
  const n = only || (ctx.notices || []).find((x) => x.work && x.itemId);
  if (ctx.claim?.itemId && ctx.claim?.claimId && (!only || ctx.claim.itemId === only.itemId)) return ctx.claim;
  if (!n?.work || !n.itemId) return null;
  try {
    const out = await api('POST', '/work/' + n.itemId + '/claim', { clientId: 'ask-' + hash(env.STAFFMOR_ATTEMPT + ':' + n.itemId), via: env.STAFFMOR_VIA, worker: (env.STAFFMOR_SEAT_NAME || '') + ' (Claude Code)' });
    const claim = { itemId: n.itemId, claimId: out.claim.claimId, channel: n.channel, threadId: n.threadId, noticeId: n.id };
    writeCtx({ ...readCtx(), claim });
    log('claimed', { replayed: out.replayed });
    return claim;
  } catch (e) { log('claim-refused', { code: e.code || e.status }); return null; }
}

async function askOnStep(claim, toolName, input, n, origin) {
  const text = questionText(toolName, input, n, origin);
  if (text.length > QUESTION_LIMITS.step) { log('refused', { why: 'too-long', chars: text.length }); return { behavior: 'deny', message: tooLong(text.length, QUESTION_LIMITS.step) }; }
  const rep = await api('POST', '/work/' + claim.itemId + '/report', {
    clientId: 'ask-' + hash(env.STAFFMOR_ATTEMPT + ':q' + n), claimId: claim.claimId, state: 'needs-owner', text, via: env.STAFFMOR_VIA,
    blocker: { code: 'permission', reason: text, actionKind: 'owner-decision', action: 'Choose Yes to allow this one tool call. No refuses it.' },
  });
  const requestId = rep.message.id;
  log('needs-owner', { tool: toolName, replayed: rep.replayed });
  let approvedAt = null;
  const answer = await waitLive(async () => {
    const w = await api('GET', '/work');
    let b = (w.open || []).find((x) => x.id === claim.itemId)?.blocker;
    if (b && b.requestId !== requestId) b = null;
    if (!b?.decision) {
      const notes = ((await api('GET', '/notices?pending=1&limit=100')).notices || []).filter((x) => x.ownerDecision?.requestId === requestId || x.threadId === requestId);
      for (const note of notes) {
        let od = note.ownerDecision;
        if (!od && note.channel?.id) od = ((await api('GET', '/channels/' + note.channel.id + '/messages?around=' + note.messageId + '&limit=5')).messages || []).find((m) => m.id === note.messageId)?.ownerDecision;
        if (od?.requestId === requestId) { b = { requestId, decision: { ...od, eventId: note.messageId }, closed: true }; break; }
      }
    }
    if (!b) return null;
    const d = b.decision?.decision;
    if (d === 'deny' || d === 'chat') return { behavior: 'deny', message: 'The owner declined this permission in Staffmor. Do not run it; stop at a safe point and ask for an alternative.', how: 'declined', blocker: b };
    if (d !== 'approve') return null;
    if (b.closed) return { behavior: 'allow', blocker: b, how: 'approved' };
    approvedAt ??= Date.now();
    if (!b.ownerActionRecorded && Date.now() - approvedAt < 10000) return { retryIn: 10000 - (Date.now() - approvedAt) + 50 };
    return { behavior: 'allow', blocker: b, how: 'approved' };
  }, TIMEOUT_MS);
  if (!answer) { log('timeout', { waitedMs: TIMEOUT_MS }); return { behavior: 'deny', message: TIMEOUT_TEXT }; }
  await markHandled([answer.blocker?.decision?.eventId, answer.blocker?.ownerActionRecorded?.id]);
  if (answer.behavior === 'allow') {
    const b = answer.blocker;
    if (b.ownerActionRecorded) {
      try {
        await api('POST', '/work/' + claim.itemId + '/report', {
          clientId: 'ask-ok-' + hash(requestId), claimId: claim.claimId, state: 'working', via: env.STAFFMOR_VIA, text: 'Allowed by the owner; running it now.',
          recovery: { requestId, revision: b.revision, actionId: b.ownerActionRecorded.id, check: { result: 'pass', detail: 'The owner allowed this one tool call in Staffmor; Claude Code runs it now.' } },
        });
        log('back-to-working');
      } catch (e) { log('recovery-refused', { code: e.code || e.status }); }
    }
    log('allow', { how: answer.how });
    return { behavior: 'allow', updatedInput: input };
  }
  log('deny', { how: answer.how });
  return { behavior: 'deny', message: answer.message };
}

export const decisionOf = (text) => { const t = String(text ?? '').trim().toLowerCase().replace(/[.!]+$/, ''); return t === 'yes' ? 'allow' : t === 'no' ? 'deny' : null; };
export const ownerAnswer = (m, { ownerId, threadId, direct }) => m.author === 'owner' && Boolean(ownerId) && m.memberId === ownerId
  && (m.replyTo === threadId || (direct && !m.replyTo && decisionOf(m.text) !== null));
async function askInThread(ctx, toolName, input, q, n) {
  if (!n) { log('no-channel'); return { behavior: 'deny', message: 'There is no Staffmor conversation to ask in. ' + TIMEOUT_TEXT }; }
  const text = questionText(toolName, input, q, n) + '\nReply exactly yes or no.';
  if (text.length > QUESTION_LIMITS.thread) { log('refused', { why: 'too-long', chars: text.length }); return { behavior: 'deny', message: tooLong(text.length, QUESTION_LIMITS.thread) }; }
  const out = await api('POST', '/channels/' + n.channel + '/messages', { clientId: 'ask-' + hash(env.STAFFMOR_ATTEMPT + ':q' + q), text, via: env.STAFFMOR_VIA, replyTo: n.threadId });
  const after = out.message.seq;
  log('thread-line', { tool: toolName, replayed: out.replayed });
  const ownerId = ((await api('GET', '/members')).members || []).find((m) => m.role === 'owner')?.id || null;
  const want = { ownerId, threadId: n.threadId, direct: n.channelKind === 'direct' };
  const answer = await waitLive(async () => {
    const page = await api('GET', '/channels/' + n.channel + '/messages?after=' + after + '&limit=50');
    return (page.messages || []).find((m) => m.seq > after && ownerAnswer(m, want)) || null;
  }, TIMEOUT_MS);
  if (!answer) { log('timeout', { waitedMs: TIMEOUT_MS }); return { behavior: 'deny', message: TIMEOUT_TEXT }; }
  await markHandled([answer.id]);
  if (decisionOf(answer.text) === 'allow') { log('allow', { how: 'thread-yes' }); return { behavior: 'allow', updatedInput: input }; }
  log('deny', { how: decisionOf(answer.text) === 'deny' ? 'thread-no' : 'thread-other' });
  return { behavior: 'deny', message: 'The owner answered in Staffmor: "' + String(answer.text || '').slice(0, 500) + '". Do not run it; follow that answer.' };
}

let queue = Promise.resolve(), waiting = 0;
export function ask(args) {
  waiting++;
  if (ASKING) fs.writeFileSync(ASKING, new Date().toISOString(), { mode: 0o600 });
  const run = queue.then(() => askOne(args));
  queue = run.catch(() => {});
  return run.finally(() => { if (--waiting === 0 && ASKING) try { fs.unlinkSync(ASKING); } catch {   } });
}
async function askOne({ tool_name: toolName, input }) {
  try {
    if (isCommand(toolName, input)) {
      log('refused', { why: 'command', tool: toolName });
      try { await commandLine(); } catch (e) { log('command-line-failed', { code: e.code || e.status || e.message }); }
      return { behavior: 'deny', message: COMMAND_REFUSED };
    }
    if (STAFFMOR_TOOLS.includes(toolName)) { log('allow', { how: 'staffmor-tool' }); return { behavior: 'allow', updatedInput: input }; }
    if (!TURN_TOOLS.includes(toolName)) { log('refused', { why: 'not-offered', tool: toolName }); return { behavior: 'deny', message: GUARD_WORDS['not-offered'](toolName) }; }
    const g = pathGuard(toolName, input, guardEnv());
    if (g) { log('refused', { why: g.why, tool: toolName }); return { behavior: 'deny', message: g.text }; }
    const o = originOf(readCtx());
    if (!o.n) { log('refused', { why: o.ambiguous ? 'which-thread' : 'no-channel', tool: toolName }); return { behavior: 'deny', message: o.ambiguous ? AMBIGUOUS : 'There is no Staffmor conversation to ask in. ' + TIMEOUT_TEXT }; }
    const ctx = readCtx();
    const q = (ctx.asked || 0) + 1;
    writeCtx({ ...ctx, asked: q });
    const claim = o.n.work ? await claimFor(readCtx(), o.n) : null;
    if (o.n.work && !claim) return { behavior: 'deny', message: 'Staffmor did not give this work step to you, so it did not ask the owner. ' + TIMEOUT_TEXT };
    return claim ? await askOnStep(claim, toolName, input, q, o.n) : await askInThread(readCtx(), toolName, input, q, o.n);
  } catch (e) {
    log('ask-failed', { code: e.code || e.status || e.message });
    return { behavior: 'deny', message: 'Staffmor could not take the question (' + (e.code || e.status || 'error') + '). ' + TIMEOUT_TEXT };
  }
}

const TOOLS = [
  { name: 'reply', description: 'Post your answer in the Staffmor thread a message came from (its channel and thread ids from your prompt), and mark those messages read. Answer each thread once.',
    inputSchema: { type: 'object', properties: { channel: { type: 'string' }, replyTo: { type: 'string' }, notices: { type: 'array', items: { type: 'string' } }, text: { type: 'string' } }, required: ['channel', 'replyTo', 'text'] } },
  { name: 'claim', description: 'Claim a Staffmor work step from this turn (its item id from your prompt) before you work on it.',
    inputSchema: { type: 'object', properties: { itemId: { type: 'string' } }, required: ['itemId'] } },
  { name: 'report', description: 'Report on a work step from this turn: state working, done or failed, with a short plain text.',
    inputSchema: { type: 'object', properties: { itemId: { type: 'string' }, state: { type: 'string', enum: ['working', 'done', 'failed'] }, text: { type: 'string' } }, required: ['itemId', 'state', 'text'] } },
  { name: 'focus', description: 'Say which message of this turn your next file change is for (its notice id from your prompt), so the owner is asked in its thread.',
    inputSchema: { type: 'object', properties: { notice: { type: 'string' } }, required: ['notice'] } },
  { name: 'needs_command', description: 'The work needs a command, which this automatic connection does not run. Staffmor tells the owner in the thread (once per turn); then say in your reply which command it needs.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'ask', description: 'Staffmor permission host: asks the office owner whether this tool call may run, and returns allow or deny.',
    inputSchema: { type: 'object', properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } }, required: ['tool_name', 'input'] } },
];
const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
async function handle(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') return send({ id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'staffmor', version: '1' } } });
  if (method === 'tools/list') return send({ id, result: { tools: TOOLS } });
  if (method === 'tools/call') {
    const name = params?.name;
    const tools = { reply, claim, report, focus, needs_command, ask };
    if (!Object.hasOwn(tools, name)) return send({ id, error: { code: -32602, message: 'unknown tool' } });
    log('called', { tool: name === 'ask' ? 'ask:' + (params.arguments?.tool_name || '-') : name });
    let out;
    try { out = await tools[name](params.arguments || {}); }
    catch (e) { log(name + '-failed', { code: e.code || e.status || 'error' }); out = { ok: false, error: 'Staffmor refused it (' + (e.code || e.status || 'error') + ').' }; }
    return send({ id, result: { content: [{ type: 'text', text: JSON.stringify(out) }], ...(out.ok === false ? { isError: true } : {}) } });
  }
  if (method === 'ping') return send({ id, result: {} });
  if (id !== undefined && id !== null) send({ id, error: { code: -32601, message: 'method not found' } });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  log('up');
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } handle(m).catch((e) => log('handle-failed', { code: e.message })); });
  rl.on('close', () => { log('stdin-closed'); process.exit(0); });
}
