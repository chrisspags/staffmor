
export const QUICK_REPLY_RULE =
  'Post a one-line reply in Staffmor first (got it, and what you will do), then do the work and post the result.';

const SKIP_KINDS = new Set([
  'result',
  'report',
  'ack',
  'approve',
  'approval',
  'owner-decision',
  'note',
  'ping',
  'canary',
  'machine-ping',
  'heartbeat',
  'healthcheck',
  'check',
  'pause',
  'intake-alert',
]);

const SKIP_FROM_KINDS = new Set(['intake-alert', 'system', 'machine', 'simulator']);

const STANDALONE_ACK_RE =
  /^(?:got it|ack|acknowledged|ok|okay|k|thanks|thank you|ty|thx|sounds good|copy|roger|noted|will do|👍)[.!]*$/i;

const LEADING_MENTIONS_RE = /^(?:\s*@[A-Za-z][\w.-]*(?:\s+[A-Z][a-z]+)?[\s,:-]*)+/;
const PEER_ACK_OR_CLOSURE_RE =
  /^(?:got it|ack|acknowledged|noted|understood|recorded|thanks|thank you|ty|thx|sounds good|copy|roger|will do|agreed|confirmed|please\s+don['’]t\s+start|don['’]t\s+start|no\s+action\s+needed|nothing\s+needed|all\s+closed|closed)\b/i;
const PEER_ACTION_ASK_RE =
  /\b(?:please\s+(?:check|verify|run|fix|build|test|post|review|send|update|look|investigate|audit|inspect|confirm|draft|write|deploy|stage|merge|answer|reply|report|recheck|re-?run)|can you|could you|would you|need you to|your turn|over to you|assign(?:ed|ing)?|order:|next:|handoff|take\s+(?:this|it|over))\b/i;

function isPeerAckOrClosure(trimmed) {
  const body = String(trimmed || '').replace(LEADING_MENTIONS_RE, '').trim();
  if (!body) return false;
  if (STANDALONE_ACK_RE.test(body)) return true;
  if (body.length > 280 || body.includes('\n') && body.split('\n').length > 2) return false;
  if (!PEER_ACK_OR_CLOSURE_RE.test(body)) return false;
  return !PEER_ACTION_ASK_RE.test(body);
}

const CANARY_RE = /^Staffmor connection check\./i;
const AUTOMATIC_CHECK_RE = /^Automatic check \d{17,20} of the Discord support route\./m;
const OWNER_APPROVED_RE = /^\s*The owner approved your ask:/i;
const RESULT_LINE_RE = /^\s*RESULT\b/;

const DELIVERY_KEYS = [
  'kind',
  'deliveryKind',
  'notice',
  'ownerDecision',
  'taskPause',
  'from',
  'isAck',
  'ack',
];

function isDeliveryDescriptor(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      DELIVERY_KEYS.some((k) => Object.hasOwn(value, k) && value[k] !== undefined),
  );
}

export function shouldSkipQuickReply(delivery, seat = null) {
  if (delivery == null) return false;
  if (typeof delivery === 'string') {
    const kind = delivery.trim().toLowerCase();
    return SKIP_KINDS.has(kind);
  }
  if (typeof delivery !== 'object') return false;

  const n = delivery.notice && typeof delivery.notice === 'object' ? delivery.notice : delivery;
  const kind = String(delivery.deliveryKind ?? n.deliveryKind ?? delivery.kind ?? n.kind ?? '')
    .trim()
    .toLowerCase();
  const text = typeof (n.text ?? delivery.text) === 'string' ? n.text ?? delivery.text : '';
  const trimmed = text.trim();
  const hasQuestion = trimmed.includes('?');
  const isWork = Boolean(n.work ?? delivery.work);
  const fromKind = String(n.from?.kind ?? delivery.from?.kind ?? '')
    .trim()
    .toLowerCase();

  if (kind && SKIP_KINDS.has(kind)) return true;
  if (n.ownerDecision || delivery.ownerDecision) return true;
  if (OWNER_APPROVED_RE.test(trimmed)) return true;
  if (n.isAck === true || n.ack === true || delivery.isAck === true || delivery.ack === true) return true;
  if (n.taskPause || delivery.taskPause) return true;
  if (fromKind && SKIP_FROM_KINDS.has(fromKind)) return true;
  if (CANARY_RE.test(trimmed)) return true;
  if (AUTOMATIC_CHECK_RE.test(trimmed)) return true;

  if ((n.work === false || delivery.work === false) && !hasQuestion && (fromKind === 'seat' || fromKind === 'agent')) {
    if (!tagsRecipient(trimmed, seat ?? n.to ?? delivery.to ?? null)) return true;
    if (isPeerAckOrClosure(trimmed)) return true;
  }
  if (!isWork && !hasQuestion) {
    if (STANDALONE_ACK_RE.test(trimmed)) return true;
    if (RESULT_LINE_RE.test(trimmed)) return true;
    if (fromKind === 'staffmor') return true;
  }

  return false;
}

export function tagsRecipient(text, seat) {
  const t = String(text ?? '');
  const name = typeof seat === 'string' ? seat : seat && typeof seat === 'object' ? seat.name ?? seat.label ?? null : null;
  if (name && String(name).trim()) {
    const esc = String(name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^\\w@])@' + esc + '(?![\\w])', 'i').test(t);
  }
  return /^\s*@[A-Za-z]/.test(t);
}

export function quickReplyLine(seat, delivery = undefined) {
  const target =
    delivery !== undefined ? delivery : isDeliveryDescriptor(seat) ? seat : null;
  if (shouldSkipQuickReply(target, isDeliveryDescriptor(seat) ? null : seat)) return '';
  return QUICK_REPLY_RULE;
}

export function prependQuickReply(text, seat = null, delivery = undefined) {
  const body = String(text ?? '');
  const line = quickReplyLine(seat, delivery);
  if (!line) return body;
  if (body.startsWith(line)) return body;
  return body ? line + '\n\n' + body : line;
}

export function noticeWithQuickReply(notice, seat = null) {
  if (!notice || typeof notice !== 'object') return notice;
  const text = prependQuickReply(notice.text ?? '', seat ?? notice.to ?? null, notice);
  if (text === notice.text) return notice;
  return { ...notice, text };
}
