export const SEND_RECOVERY_DEFAULTS = Object.freeze({ settleMs: 120000, checkBaseMs: 30000, checkMaxMs: 600000, maxUnreadableReads: 6, maxResends: 1 });

export function sendRecoverySettings(config) {
  const given = config && config.sendRecovery;
  if (given === undefined) return { ...SEND_RECOVERY_DEFAULTS };
  if (!given || typeof given !== 'object' || Array.isArray(given)) throw new Error('"sendRecovery" in the settings must be an object.');
  const s = { ...SEND_RECOVERY_DEFAULTS };
  for (const [k, v] of Object.entries(given)) {
    if (!(k in SEND_RECOVERY_DEFAULTS)) throw new Error('"sendRecovery.' + k + '" in the settings is not a known setting.');
    const min = k === 'maxResends' ? 0 : 1;
    if (!Number.isInteger(v) || v < min) throw new Error('"sendRecovery.' + k + '" in the settings must be a whole number of at least ' + min + '.');
    s[k] = v;
  }
  if (s.checkMaxMs < s.checkBaseMs) throw new Error('"sendRecovery.checkMaxMs" must be at least "checkBaseMs".');
  return s;
}

const note = (r, at, kind, detail) => { (r.evidence ||= []).push({ at: new Date(at).toISOString(), kind, ...(detail ? { detail: String(detail).slice(0, 300) } : {}) }); if (r.evidence.length > 12) r.evidence.splice(0, r.evidence.length - 12); };

export function holdPossiblySent(d, { now = Date.now(), stage = null, why = null } = {}) {
  const before = d.recovery || {};
  d.recovery = { state: 'possibly-sent', clientUserMessageId: d.transportId, attemptAt: now, stage, reads: 0, nextReadAt: now, resends: before.resends || 0, evidence: before.evidence || [] };
  note(d.recovery, now, 'possibly-sent', (stage ? stage + ': ' : '') + (why || ''));
  return d.recovery;
}

export function readDue(d, now = Date.now()) {
  const r = d.recovery;
  return d.status === 'uncertain' && r && r.state === 'possibly-sent' && !r.escalatedAt && now >= (r.nextReadAt || 0);
}

export function afterRead(d, result, { now = Date.now(), settings = SEND_RECOVERY_DEFAULTS, canResend = true } = {}) {
  const r = d.recovery;
  r.lastReadAt = now;
  if (result && result.landed) {
    r.state = 'delivered'; r.deliveredAt = now; note(r, now, 'found', result.turnId);
    return 'delivered';
  }
  if (result && result.landed === false && !result.error) {
    if (now - r.attemptAt < settings.settleMs) { r.nextReadAt = r.attemptAt + settings.settleMs; note(r, now, 'absent-early'); return 'wait'; }
    note(r, now, 'absent', 'a full read of the session has no message with this id');
    if (canResend && r.resends < settings.maxResends) { r.resends += 1; r.state = 'not-sent'; delete r.nextReadAt; return 'resend'; }
    return escalate(r, now, r.resends ? 'absent again after ' + r.resends + ' resend' + (r.resends === 1 ? '' : 's') + ' with the same id' : 'absent, and this session refuses to resend an id it holds as uncertain');
  }
  r.reads = (r.reads || 0) + 1;
  const last = r.evidence && r.evidence.at(-1);
  const why = (result && result.error) || 'the read gave no answer';
  if (last && last.kind === 'unreadable' && last.detail && last.detail.replace(/ \(×\d+\)$/, '') === why.slice(0, 280)) last.detail = why.slice(0, 280) + ' (×' + r.reads + ')'; else note(r, now, 'unreadable', why.slice(0, 280));
  if (r.reads >= settings.maxUnreadableReads) return escalate(r, now, 'the session could not be read ' + r.reads + ' times');
  r.nextReadAt = now + Math.min(settings.checkBaseMs * 2 ** (r.reads - 1), settings.checkMaxMs);
  return 'retry-read';
}
function escalate(r, now, why) {
  r.escalatedAt = now; r.escalation = why; delete r.nextReadAt; note(r, now, 'escalated', why);
  return 'escalate';
}

export function escalationLine(d) {
  const r = d.recovery;
  return 'notice ' + d.noticeId + ' to ' + d.to + ', clientUserMessageId ' + r.clientUserMessageId + ', thread ' + (d.threadId || 'unknown') + ', seat ' + (d.seat || 'unknown') +
    (d.notice && d.notice.messageId ? ', message ' + d.notice.messageId : '') + ': ' + r.escalation + '. Not sent again and not dropped; later messages are not held by it. ' +
    'Closes when the session is read and this id is found (delivered) or a person confirms it is absent and sends it again from the office.';
}

export function unreadableSchedule(settings = SEND_RECOVERY_DEFAULTS) {
  const out = [0]; let t = 0;
  for (let k = 1; k < settings.maxUnreadableReads; k++) { t += Math.min(settings.checkBaseMs * 2 ** (k - 1), settings.checkMaxMs); out.push(t / 1000); }
  return out;
}
