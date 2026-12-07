
function plainText(s, maxLen = 220) {
  const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return t.length > maxLen ? t.slice(0, maxLen - 1) + '…' : t;
}

export function composerConnectionDecision({ states = [] } = {}) {
  const list = Array.isArray(states) ? states : [];
  if (list.includes('unreachable')) {
    return { show: true, state: 'unreachable', text: 'Connection: Unreachable · your message will wait' };
  }
  return { show: false, state: null, text: null };
}

export function recipientCheckingDecision({ since = 0, now = Date.now(), slowAfterMs = 5000 } = {}) {
  if (since && Number.isFinite(since) && now - since > slowAfterMs) {
    return { show: true, text: 'Still checking who this reaches: waiting for the office to answer.' };
  }
  return { show: false, text: null };
}

export function participantConnectionDecision({ name = '', state = 'unknown' } = {}) {
  if (state === 'unreachable') {
    const label = name ? name + ' · Can’t be reached right now' : 'Can’t be reached right now';
    return { show: true, state: 'unreachable', text: label };
  }
  return { show: false, state: null, text: null };
}

export function workspaceConnectionStatusDecision({ conn = 'ok' } = {}) {
  if (conn === 'ok' || conn === 'connecting') {
    return { show: false, label: null };
  }
  return { show: true, label: 'Office connection unavailable' };
}

export function statusToastDecision({ kind = 'info', text = '' } = {}) {
  if (kind === 'reconnected' || kind === 'updated' || kind === 'dm-reply-sent' || kind === 'home-send-confirmed') {
    return { show: false, text: null };
  }
  const clean = plainText(text, 280);
  return { show: Boolean(clean), text: clean };
}

export function officeConnectionBannerDecision({
  rawConn = 'ok',
  consecutiveDown = 0,
  downSince = null,
  now = Date.now(),
  isRemote = false,
  online = true,
  minChecks = 3,
  graceMs = 8000,
} = {}) {
  if (rawConn === 'ok') {
    return { effectiveConn: 'ok', showBanner: false, retryMs: null };
  }
  if (rawConn === 'other-office' || rawConn === 'other-program' || rawConn === 'sign-in') {
    return {
      effectiveConn: rawConn,
      showBanner: true,
      retryMs: rawConn === 'sign-in' ? 60000 : isRemote ? 5000 : 1000,
    };
  }
  if (rawConn === 'down') {
    if (isRemote && online === false) {
      return { effectiveConn: 'down', showBanner: true, retryMs: 5000 };
    }
    const elapsed = downSince != null && Number.isFinite(downSince) ? now - downSince : 0;
    if (consecutiveDown >= minChecks && (downSince == null || elapsed >= graceMs)) {
      return { effectiveConn: 'down', showBanner: true, retryMs: isRemote ? 5000 : 1000 };
    }
    return { effectiveConn: 'ok', showBanner: false, retryMs: isRemote ? 2000 : 1000 };
  }
  return { effectiveConn: rawConn, showBanner: true, retryMs: isRemote ? 5000 : 1000 };
}

export function conversationReadErrorDecision({
  error = '',
  status = null,
  code = null,
  consecutiveFailures = 0,
  hasLoadedMessages = false,
  reconnecting = false,
  conn = 'ok',
  isRefreshView = false,
} = {}) {
  const permanent = status === 403 || status === 404 || (status >= 400 && status < 500 && status !== 408 && status !== 429);
  const transient = !permanent && (code === 'OFFLINE' || status == null || status === 408 || status === 429 || status >= 500);
  const text = plainText(error) || 'Could not reach the office.';
  if (isRefreshView) {
    return { show: !transient, setGlobalError: !transient, text: transient ? null : text };
  }
  if (permanent) {
    return { show: true, setGlobalError: false, text };
  }
  if (reconnecting || conn === 'down') {
    return { show: false, setGlobalError: false, text: null };
  }
  if (hasLoadedMessages && consecutiveFailures < 3) {
    return { show: false, setGlobalError: false, text: null };
  }
  if (!hasLoadedMessages && transient && consecutiveFailures < 2) {
    return { show: false, setGlobalError: false, text: null };
  }
  return { show: true, setGlobalError: false, text };
}

export function problemDeliveryRows(rows = []) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r) => {
    const s = r && r.stage;
    if (!s) return false;
    if (s.quiet) return true;
    if (s.stage === 'declined' || s.stage === 'failed') return true;
    if (s.stage === 'sent' && s.reason === 'can’t be reached') return true;
    return false;
  });
}

export function chatReceiptDecision(receipt) {
  if (!receipt || typeof receipt !== 'object') return null;
  if (receipt.state === 'declined' || receipt.state === 'uncertain') return receipt;
  if (Array.isArray(receipt.unreachable) && receipt.unreachable.length > 0) return receipt;
  return null;
}

export function activityDisplayDecision({ state = 'unknown', name = '' } = {}) {
  if (state === 'working') return { show: true, sentence: name ? name + ' is working.' : 'Working' };
  if (state === 'waiting') return { show: true, sentence: name ? name + ' is waiting for approval.' : 'Waiting for approval' };
  if (state === 'disconnected') return { show: true, sentence: name ? name + ' is unreachable.' : 'Unreachable' };
  return { show: false, sentence: null };
}

export function thoughtsOpenErrorDecision({ hadCache = false, attempt = 1, status = null } = {}) {
  if (hadCache) return { showError: false, retry: false, delayMs: 0 };
  const clientPerm = status >= 400 && status < 500 && status !== 408 && status !== 429;
  if (!clientPerm && attempt < 2) {
    return { showError: false, retry: true, delayMs: 1500 };
  }
  return { showError: true, retry: false, delayMs: 0 };
}
