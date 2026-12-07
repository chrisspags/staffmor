
export const TURN_STATES = Object.freeze([
  'queued',
  'delivered',
  'acked',
  'working',
  'completed',
  'failed',
  'cancelled',
]);

export const TERMINAL_STATES = new Set(['completed', 'failed', 'cancelled']);

export const DEFAULT_STALE_TURN_MS = 2 * 3600 * 1000;

export const MESSAGE_PHASES = Object.freeze(['pickup', 'progress', 'final']);

export const VALID_MESSAGE_PHASES = new Set(MESSAGE_PHASES);

export const TURNS_SQL = `
CREATE TABLE IF NOT EXISTS turns (
  id TEXT PRIMARY KEY,
  seat_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  thread_id TEXT,
  task_id TEXT,
  notice_ids TEXT NOT NULL DEFAULT '[]',
  parent_turn_id TEXT,
  worker_label TEXT,
  provider TEXT,
  state TEXT NOT NULL CHECK (state IN ('queued','delivered','acked','working','completed','failed','cancelled')),
  pickup_message_id TEXT,
  final_message_id TEXT,
  last_step_at TEXT,
  last_heartbeat_at TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS turns_by_seat_state ON turns(seat_id, state, updated_at);
CREATE INDEX IF NOT EXISTS turns_by_channel ON turns(channel_id, updated_at);
CREATE INDEX IF NOT EXISTS turns_by_parent ON turns(parent_turn_id) WHERE parent_turn_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS turns_by_thread ON turns(thread_id, seat_id) WHERE thread_id IS NOT NULL;
`;

const STATE_RANK = Object.freeze({
  queued: 0,
  delivered: 1,
  acked: 2,
  working: 3,
  completed: 4,
  failed: 4,
  cancelled: 4,
});

export function normalizeMessagePhase(rawPhase) {
  if (rawPhase === undefined || rawPhase === null || rawPhase === '') {
    return { ok: true, phase: 'final', defaulted: true };
  }
  const normalized = String(rawPhase).trim().toLowerCase();
  if (!VALID_MESSAGE_PHASES.has(normalized)) {
    return {
      ok: false,
      error: `INVALID_MESSAGE_PHASE: expected one of ${MESSAGE_PHASES.join('|')}, got '${rawPhase}'`,
    };
  }
  return { ok: true, phase: normalized, defaulted: false };
}

export function createTurn({
  turnId,
  seatId,
  channelId,
  threadId = null,
  taskId = null,
  noticeIds = [],
  parentTurnId = null,
  workerLabel = null,
  provider = null,
  nowIso,
}) {
  if (!turnId || !seatId || !channelId || !nowIso) {
    throw new Error('createTurn requires turnId, seatId, channelId, and nowIso');
  }
  const uniqueNotices = Array.from(new Set((noticeIds || []).filter(Boolean)));
  return Object.freeze({
    turnId: String(turnId),
    seatId: String(seatId),
    channelId: String(channelId),
    threadId: threadId ? String(threadId) : null,
    taskId: taskId ? String(taskId) : null,
    noticeIds: Object.freeze(uniqueNotices),
    parentTurnId: parentTurnId ? String(parentTurnId) : null,
    workerLabel: workerLabel ? String(workerLabel) : null,
    provider: provider ? String(provider) : null,
    state: 'queued',
    pickupMessageId: null,
    finalMessageId: null,
    lastStepAt: null,
    lastHeartbeatAt: null,
    error: null,
    createdAt: String(nowIso),
    updatedAt: String(nowIso),
    completedAt: null,
  });
}

function transition(turn, patch, nowIso) {
  return Object.freeze({
    ...turn,
    ...patch,
    updatedAt: String(nowIso),
  });
}

export function applyTurnEvent(turn, event, nowIso) {
  if (!turn || !TURN_STATES.includes(turn.state)) {
    return { ok: false, turn, changed: false, error: 'INVALID_TURN' };
  }
  if (!event || !event.type) {
    return { ok: false, turn, changed: false, error: 'MISSING_EVENT_TYPE' };
  }
  const ts = String(event.at || nowIso);

  if (TERMINAL_STATES.has(turn.state)) {
    if (event.type === 'message' && event.phase === 'final' && turn.finalMessageId === event.messageId) {
      return { ok: true, turn, changed: false, idempotent: true };
    }
    return {
      ok: false,
      turn,
      changed: false,
      error: `TURN_ALREADY_TERMINAL:${turn.state}`,
    };
  }

  switch (event.type) {
    case 'deliver': {
      if (STATE_RANK[turn.state] >= STATE_RANK.delivered) {
        return { ok: true, turn, changed: false, idempotent: true };
      }
      return {
        ok: true,
        turn: transition(turn, { state: 'delivered', lastHeartbeatAt: ts }, ts),
        changed: true,
      };
    }

    case 'heartbeat': {
      const nextState = STATE_RANK[turn.state] < STATE_RANK.working ? 'working' : turn.state;
      return {
        ok: true,
        turn: transition(turn, { state: nextState, lastHeartbeatAt: ts }, ts),
        changed: nextState !== turn.state || turn.lastHeartbeatAt !== ts,
      };
    }

    case 'step': {
      const nextState = STATE_RANK[turn.state] < STATE_RANK.working ? 'working' : turn.state;
      return {
        ok: true,
        turn: transition(turn, { state: nextState, lastStepAt: ts, lastHeartbeatAt: ts }, ts),
        changed: true,
      };
    }

    case 'message': {
      const norm = normalizeMessagePhase(event.phase);
      if (!norm.ok) {
        return { ok: false, turn, changed: false, error: norm.error };
      }
      if (!event.messageId) {
        return { ok: false, turn, changed: false, error: 'MISSING_MESSAGE_ID' };
      }
      if (norm.phase === 'pickup') {
        const nextState = STATE_RANK[turn.state] < STATE_RANK.acked ? 'acked' : turn.state;
        const pickupMessageId = turn.pickupMessageId || String(event.messageId);
        return {
          ok: true,
          turn: transition(turn, { state: nextState, pickupMessageId, lastHeartbeatAt: ts }, ts),
          changed: nextState !== turn.state || turn.pickupMessageId !== pickupMessageId,
          marksNoticeReplied: false,
        };
      }
      if (norm.phase === 'progress') {
        const nextState = STATE_RANK[turn.state] < STATE_RANK.working ? 'working' : turn.state;
        return {
          ok: true,
          turn: transition(turn, { state: nextState, lastHeartbeatAt: ts }, ts),
          changed: true,
          marksNoticeReplied: false,
        };
      }
      return {
        ok: true,
        turn: transition(
          turn,
          {
            state: 'completed',
            finalMessageId: String(event.messageId),
            lastHeartbeatAt: ts,
            completedAt: ts,
          },
          ts,
        ),
        changed: true,
        marksNoticeReplied: true,
      };
    }

    case 'fail': {
      const reason = String(event.reason || '').trim();
      if (!reason) {
        return { ok: false, turn, changed: false, error: 'FAIL_REQUIRES_REASON' };
      }
      return {
        ok: true,
        turn: transition(turn, { state: 'failed', error: reason, completedAt: ts }, ts),
        changed: true,
        marksNoticeReplied: false,
      };
    }

    case 'cancel': {
      const reason = String(event.reason || 'cancelled').trim();
      return {
        ok: true,
        turn: transition(turn, { state: 'cancelled', error: reason, completedAt: ts }, ts),
        changed: true,
        marksNoticeReplied: false,
      };
    }

    case 'idle_watchdog': {
      const minIdle = Number.isFinite(event.minIdleSeconds) ? event.minIdleSeconds : 20;
      const idleSeconds = Number(event.idleSeconds ?? 0);
      if (idleSeconds < minIdle) {
        return { ok: true, turn, changed: false, action: 'wait' };
      }
      const hadPickup = Boolean(turn.pickupMessageId);
      const reason = hadPickup
        ? 'seat went idle after pickup without posting final answer'
        : 'seat went idle without posting final answer';
      return {
        ok: true,
        turn: transition(turn, { state: 'failed', error: reason, completedAt: ts }, ts),
        changed: true,
        action: 'mark_failed',
        marksNoticeReplied: false,
      };
    }

    default:
      return { ok: false, turn, changed: false, error: `UNKNOWN_EVENT_TYPE:${event.type}` };
  }
}

export function decideRestartRecovery(turn, { processAlive = false, rerunsUsed = 0, maxReruns = 1 } = {}) {
  if (!turn) return { action: 'ignore', reason: 'missing_turn' };
  if (turn.state === 'completed') {
    return { action: 'settle', reason: 'final_already_posted', messageId: turn.finalMessageId };
  }
  if (turn.state === 'cancelled') {
    return { action: 'settle', reason: 'turn_cancelled' };
  }
  if (processAlive && !TERMINAL_STATES.has(turn.state)) {
    return { action: 'adopt', reason: 'worker_still_alive' };
  }
  if (rerunsUsed < maxReruns) {
    return {
      action: 'rerun',
      reason: turn.pickupMessageId ? 'interrupted_after_pickup_no_final' : 'interrupted_before_final',
    };
  }
  return {
    action: 'fail',
    reason: `interrupted without final answer (reruns exhausted: ${rerunsUsed}/${maxReruns})`,
  };
}

export function shouldShowTurnThoughts(turn, turnMessages = []) {
  if (!turn) return false;
  if (turn.state === 'completed' || turn.finalMessageId) return false;
  const hasExplicitFinal = (turnMessages || []).some(
    (m) => m && m.turnId === turn.turnId && normalizeMessagePhase(m.messagePhase).phase === 'final',
  );
  return !hasExplicitFinal;
}

export function messageSatisfiesNoticeReplied(message, notice) {
  if (!message || !notice) return false;
  if (message.author !== 'assistant') return false;
  if (message.retractedAt) return false;
  if ((message.speakerSeatId || '') !== (notice.seatId || '')) return false;
  const norm = normalizeMessagePhase(message.messagePhase);
  if (!norm.ok || norm.phase !== 'final') return false;

  if (notice.turnId && message.turnId) {
    return message.turnId === notice.turnId;
  }
  if (typeof message.seq === 'number' && typeof notice.messageSeq === 'number' && message.seq <= notice.messageSeq) {
    return false;
  }
  return (
    message.replyTo === notice.messageId ||
    (Boolean(notice.messageReplyTo) && message.replyTo === notice.messageReplyTo)
  );
}

export function decideStaleTurnAction(
  turn,
  { matchingFinalMessage = null, activity = null, nowMs, maxAgeMs = DEFAULT_STALE_TURN_MS } = {},
) {
  if (!turn || TERMINAL_STATES.has(turn.state)) {
    return { action: 'keep', reason: 'terminal' };
  }
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (matchingFinalMessage && matchingFinalMessage.id) {
    const completedAt = String(
      matchingFinalMessage.createdAt || matchingFinalMessage.created_at || new Date(safeNow).toISOString(),
    );
    return {
      action: 'complete',
      finalMessageId: String(matchingFinalMessage.id),
      completedAt,
    };
  }
  const refIso = turn.updatedAt || turn.createdAt;
  const refMs = Date.parse(refIso);
  const safeMaxAge = Number.isFinite(maxAgeMs) && maxAgeMs >= 0 ? maxAgeMs : DEFAULT_STALE_TURN_MS;
  const ageMs = Number.isFinite(refMs) ? safeNow - refMs : Infinity;
  if (ageMs < safeMaxAge) {
    return { action: 'keep', reason: 'fresh' };
  }
  const activelyWorking = Boolean(activity && activity.state === 'working' && activity.stale !== true);
  if (activelyWorking) {
    return { action: 'keep', reason: 'seat_working' };
  }
  return {
    action: 'cancel',
    error: 'auto-reaped stale turn',
  };
}

export function turnFromRow(r) {
  if (!r) return null;
  let noticeIds = [];
  try { noticeIds = JSON.parse(r.notice_ids || '[]'); } catch { noticeIds = []; }
  return Object.freeze({
    turnId: r.id,
    seatId: r.seat_id,
    channelId: r.channel_id,
    threadId: r.thread_id || null,
    taskId: r.task_id || null,
    noticeIds: Object.freeze(Array.isArray(noticeIds) ? noticeIds : []),
    parentTurnId: r.parent_turn_id || null,
    workerLabel: r.worker_label || null,
    provider: r.provider || null,
    state: r.state,
    pickupMessageId: r.pickup_message_id || null,
    finalMessageId: r.final_message_id || null,
    lastStepAt: r.last_step_at || null,
    lastHeartbeatAt: r.last_heartbeat_at || null,
    error: r.error || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at || null,
  });
}
