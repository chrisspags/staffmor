export const ACTIVITY_LABELS = { working: 'Working', idle: 'Awaiting work', waiting: 'Waiting for approval', disconnected: 'Disconnected', unknown: 'Unknown' };

export const ACTIVITY_FRESH_MS = { working: 15 * 60e3, waiting: 2 * 3600e3, idle: 6 * 3600e3, disconnected: 24 * 3600e3 };

const WORKING = new Set(['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PostToolBatch', 'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact']);

export function activityFromEvent(provider, event, { notificationType = null, source = null, reason = null } = {}) {
  if (provider !== 'claude' && provider !== 'codex' && provider !== 'connector') return null;
  if (provider === 'connector' && event === 'ConnectorHeartbeat') return 'working';
  if (WORKING.has(event)) return 'working';
  if (event === 'ApprovalWait' || event === 'ApprovalUnavailable') return 'waiting';
  if (event === 'Notification') return notificationType === 'permission_prompt' ? 'waiting' : notificationType === 'idle_prompt' ? 'idle' : null;
  if (event === 'Stop' || event === 'StopFailure' || event === 'Interrupt') return 'idle';
  if (event === 'SessionStart') return source === 'compact' ? null : 'idle';
  if (event === 'SessionEnd') return provider === 'claude' && (reason === 'logout' || reason === 'prompt_input_exit') ? 'disconnected' : 'unknown';
  return null;
}

export function resolveActivity(record, nowMs) {
  if (!record) return { state: 'unknown', label: ACTIVITY_LABELS.unknown, observedAt: null, stale: false, unavailable: true };
  const fresh = record.state !== 'unknown' && nowMs - Date.parse(record.observedAt) <= ACTIVITY_FRESH_MS[record.state];
  return {
    state: fresh ? record.state : 'unknown',
    label: ACTIVITY_LABELS[fresh ? record.state : 'unknown'],
    observedAt: record.observedAt,
    stale: !fresh && record.state !== 'unknown',
    unavailable: false,
    provider: record.provider,
  };
}
