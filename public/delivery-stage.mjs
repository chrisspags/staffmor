export const QUIET_MS = Object.freeze({
  unreachable: 5 * 60e3,
  'not-started': 5 * 60e3,
  silent: 15 * 60e3,
});
export const OWNER_AFTER_MS = 60 * 60e3;

const STAGES = { queued: 'sent', delivered: 'received', read: 'received', 'accepted-active': 'working', started: 'working', replied: 'replied', declined: 'declined', uncertain: 'failed' };
const WORDS = { sent: 'Sent', received: 'Received', working: 'Working', replied: 'Replied', declined: 'Declined', failed: 'Failed' };
const ms = (v) => (v == null ? NaN : typeof v === 'number' ? v : Date.parse(v));

export function deliveryStage(row, { now = Date.now(), lastLifeAt = null, floor = null } = {}) {
  const state = row && row.state;
  if (!STAGES[state]) return null;
  const at = ms(row.at), life = ms(lastLifeAt), t = ms(now), from = Math.max(Number.isFinite(at) ? at : -Infinity, Number.isFinite(ms(floor)) ? ms(floor) : -Infinity);
  let stage = STAGES[state];
  const lived = Number.isFinite(life) && Number.isFinite(at) && life > at;
  if (stage === 'received' && lived) stage = 'working';
  const reason = stage === 'declined' ? String(row.reason || '').trim().slice(0, 200) || 'the agent’s app refused it'
    : stage === 'failed' ? 'not confirmed'
    : stage === 'sent' && row.unreachable === true ? 'can’t be reached' : null;
  let quiet = null;
  if (stage === 'sent' && row.unreachable === true && Number.isFinite(from) && t - from >= QUIET_MS.unreachable) quiet = { kind: 'unreachable', since: from };
  else if (stage === 'received' && Number.isFinite(from) && t - from >= QUIET_MS['not-started']) quiet = { kind: 'not-started', since: from };
  else if (stage === 'working') {
    const last = Math.max(from, lived ? life : -Infinity);
    if (Number.isFinite(last) && t - last > QUIET_MS.silent) quiet = { kind: 'silent', since: last };
  }
  return { stage, word: WORDS[stage], reason, quiet, label: quiet ? 'No answer yet' : reason ? WORDS[stage] + ' · ' + reason : WORDS[stage] };
}

const ORDER = ['no-answer', 'failed', 'declined', 'sent', 'received', 'working', 'replied'];
const inLine = (why) => String(why).replace(/[.!\s]+$/, '').replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase());
export function deliveryLine(rows) {
  const groups = new Map();
  for (const r of rows || []) {
    if (!r || !r.stage) continue;
    const key = r.stage.quiet ? 'no-answer' : r.stage.stage;
    const word = r.stage.quiet ? 'No answer yet' : r.stage.reason ? r.stage.word + ' (' + inLine(r.stage.reason) + ')' : r.stage.word;
    const k = key + '|' + word;
    if (!groups.has(k)) groups.set(k, { key, word, names: [] });
    groups.get(k).names.push(r.name || 'an agent');
  }
  const parts = [...groups.values()].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  if (!parts.length) return null;
  return { text: parts.map((g) => g.word + ': ' + g.names.join(', ')).join(' · '), state: parts[0].key };
}
