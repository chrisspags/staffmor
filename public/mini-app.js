
const pathMatch = /^(.*)\/a\/(ma_[a-f0-9]{48})\/?$/.exec(window.location.pathname);
const BASE_PREFIX = pathMatch ? pathMatch[1] : '';
const APP_TOKEN = pathMatch ? pathMatch[2] : '';

const gateEl = document.getElementById('ma-gate');
const gateIconEl = document.getElementById('ma-gate-icon');
const gateTitleEl = document.getElementById('ma-gate-title');
const gateSubEl = document.getElementById('ma-gate-sub');
const unlockForm = document.getElementById('ma-unlock-form');
const passcodeInput = document.getElementById('ma-passcode');
const unlockErrorEl = document.getElementById('ma-unlock-error');
const unlockBtn = document.getElementById('ma-unlock-btn');
const stageEl = document.getElementById('ma-stage');
const frameEl = document.getElementById('ma-frame');
const errorEl = document.getElementById('ma-error');
const errorMsgEl = document.getElementById('ma-error-msg');
const retryBtn = document.getElementById('ma-retry-btn');
const toastEl = document.getElementById('ma-toast');
const updateBarEl = document.getElementById('ma-update-bar');
const updateTextEl = document.getElementById('ma-update-text');
const updateReloadBtn = document.getElementById('ma-update-reload');
const fabBtn = document.getElementById('ma-fab');
const fabLabelEl = document.getElementById('ma-fab-label');
const sheetEl = document.getElementById('ma-sheet');
const sheetTitleEl = document.getElementById('ma-sheet-title');
const sheetMetaEl = document.getElementById('ma-sheet-meta');
const sheetCloseBtn = document.getElementById('ma-sheet-close');
const releasesSectionEl = document.getElementById('ma-releases-section');
const releasesListEl = document.getElementById('ma-releases-list');
const reqSectionEl = document.getElementById('ma-req-section');
const reqHeadingEl = document.getElementById('ma-req-heading');
const reqHelpEl = document.getElementById('ma-req-help');
const reqFormEl = document.getElementById('ma-req-form');
const reqInputEl = document.getElementById('ma-req-input');
const reqErrorEl = document.getElementById('ma-req-error');
const reqSubmitBtn = document.getElementById('ma-req-submit');
const reqListWrapEl = document.getElementById('ma-req-list-wrap');
const reqListEl = document.getElementById('ma-req-list');
const handoffSectionEl = document.getElementById('ma-handoff-section');
const handoffTakeoverEl = document.getElementById('ma-handoff-takeover');
const handoffHtmlEl = document.getElementById('ma-handoff-html');
const handoffTransferEl = document.getElementById('ma-handoff-transfer');
const handoffShareBtn = document.getElementById('ma-handoff-share');

let appMeta = null;
let loadedVersion = 0;
let unlockProof = '';
let activePort = null;
let pinnedSandboxOrigin = 'Origin' in globalThis ? new Origin() : null;
let isSandboxPinned = false;
let toastTimer = null;
let pollTimer = null;
let pollTicks = 0;

function apiUrl(subpath) {
  return `${BASE_PREFIX}/api/mini-app/${encodeURIComponent(APP_TOKEN)}${subpath}`;
}

function showToast(msg) {
  if (!toastEl || !msg) return;
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2200);
}

function showError(msg) {
  gateEl.hidden = true;
  stageEl.hidden = true;
  errorMsgEl.textContent = msg || 'This app link is unavailable.';
  errorEl.hidden = false;
}

function authHeaders(extra = {}) {
  return {
    ...extra,
    ...(unlockProof ? { 'X-Mini-App-Unlock': unlockProof } : {}),
  };
}

async function apiJson(method, subpath, body = undefined) {
  const res = await fetch(apiUrl(subpath), {
    method,
    credentials: 'same-origin',
    headers: authHeaders(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (!res.ok) {
    const err = new Error(json?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = json?.error?.code || '';
    throw err;
  }
  return json;
}

async function handleBridgeRpc(req) {
  const { op, payload } = req || {};
  if (op === 'load') {
    const out = await apiJson('GET', '/state');
    return out.state || {};
  }
  if (op === 'save') {
    const out = await apiJson('PUT', '/state', { state: payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {} });
    return out.state || {};
  }
  if (op === 'patch') {
    const out = await apiJson('PATCH', '/state', { patch: payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {} });
    return out.state || {};
  }
  if (op === 'reset') {
    const out = await apiJson('DELETE', '/state');
    return out.state || {};
  }
  if (op === 'copy') {
    if (!navigator.clipboard) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(String(payload ?? ''));
    showToast('Copied');
    return true;
  }
  throw new Error('Unsupported bridge operation');
}

function verifySandboxedInitEvent(event) {
  if (!frameEl || !frameEl.contentWindow || event.source !== frameEl.contentWindow) return false;
  if ('Origin' in globalThis) {
    try {
      const senderOrigin = Origin.from(event);
      if (!senderOrigin.opaque) return false;
      if (!isSandboxPinned) {
        pinnedSandboxOrigin = senderOrigin;
        isSandboxPinned = true;
      }
      return senderOrigin.isSameOrigin(pinnedSandboxOrigin);
    } catch {
      return false;
    }
  }
  return event.origin === 'null';
}

window.addEventListener('message', (event) => {
  const d = event.data;
  if (!d || d.__staffmorMiniApp !== 1 || d.type !== 'init') return;
  if (!verifySandboxedInitEvent(event)) return;
  if (activePort) {
    try { activePort.close(); } catch {}
    activePort = null;
  }
  const channel = new MessageChannel();
  activePort = channel.port1;
  activePort.onmessage = async (pe) => {
    const msg = pe.data;
    if (!msg || msg.__staffmorMiniApp !== 1 || !msg.id) return;
    try {
      const result = await handleBridgeRpc(msg);
      activePort?.postMessage({ __staffmorMiniApp: 1, id: msg.id, ok: true, result });
    } catch (err) {
      activePort?.postMessage({ __staffmorMiniApp: 1, id: msg.id, ok: false, error: err?.message || 'Request failed' });
    }
  };
  activePort.start();
  frameEl.contentWindow.postMessage(
    { __staffmorMiniApp: 1, type: 'connected', info: appMeta },
    '*',
    [channel.port2],
  );
});

function renderReleases(list) {
  if (!releasesSectionEl || !releasesListEl) return;
  releasesListEl.replaceChildren();
  const items = Array.isArray(list) ? list.filter((v) => v && v.changelog).slice(0, 4) : [];
  releasesSectionEl.hidden = items.length === 0;
  for (const rel of items) {
    const li = document.createElement('li');
    li.className = 'ma-rel-item';
    const ver = document.createElement('span');
    ver.className = 'ma-rel-ver';
    ver.textContent = `v${rel.version}`;
    const note = document.createElement('span');
    note.textContent = rel.changelog;
    li.append(ver, note);
    releasesListEl.append(li);
  }
}

function configureShellTools() {
  if (!appMeta) return;
  const canReq = Boolean(appMeta.canRequestChanges);
  const canHandoff = Boolean(appMeta.allowHandoff || appMeta.handoffPath);
  const fm = appMeta.feedbackMode || (canReq ? 'agent' : 'off');
  const verNum = Number(appMeta.version || 1);
  if (fabBtn) {
    fabBtn.hidden = !canReq && !canHandoff && !(Array.isArray(appMeta.releases) && appMeta.releases.length);
    if (fabLabelEl) {
      if (canReq && fm === 'owner') fabLabelEl.textContent = `Feedback · v${verNum}`;
      else if (canReq && appMeta.maintainerName) fabLabelEl.textContent = `Ask ${appMeta.maintainerName} · v${verNum}`;
      else if (canReq) fabLabelEl.textContent = `Feedback · v${verNum}`;
      else if (appMeta.handoffPath) fabLabelEl.textContent = 'Take over';
      else fabLabelEl.textContent = `v${verNum} · Info`;
    }
  }
  if (sheetTitleEl) sheetTitleEl.textContent = `${appMeta.icon || '✨'} ${appMeta.title || 'App'}`;
  if (sheetMetaEl) {
    const parts = [`v${verNum}`];
    if (appMeta.recipientName) parts.push(`For ${appMeta.recipientName}`);
    if (canReq && fm === 'owner') parts.push('Feedback on');
    else if (canReq && appMeta.maintainerName) parts.push(`Maintained by ${appMeta.maintainerName}`);
    sheetMetaEl.textContent = parts.join(' · ');
  }
  renderReleases(appMeta.releases);
  if (reqSectionEl) reqSectionEl.hidden = !canReq;
  if (reqHeadingEl) {
    reqHeadingEl.textContent = fm === 'owner'
      ? 'Send feedback'
      : (appMeta.maintainerName ? `Ask ${appMeta.maintainerName} for a change` : 'Send feedback');
  }
  if (reqHelpEl) {
    reqHelpEl.textContent = fm === 'owner'
      ? 'Report a bug or suggest a tweak — the creator reviews your feedback and pushes updates right to this app without losing your data.'
      : 'Send a tweak or fix straight to the assistant maintaining this app — updates apply right here without losing your saved data.';
  }
  if (handoffSectionEl) handoffSectionEl.hidden = !canHandoff;
  if (handoffTakeoverEl) {
    if (appMeta.handoffPath) {
      handoffTakeoverEl.href = `${BASE_PREFIX}${appMeta.handoffPath}`;
      handoffTakeoverEl.hidden = false;
      handoffHtmlEl?.classList.remove('is-primary');
    } else {
      handoffTakeoverEl.hidden = true;
      handoffHtmlEl?.classList.add('is-primary');
    }
  }
  const safeBase = (appMeta.title || 'mini-app').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'mini-app';
  if (handoffHtmlEl) {
    handoffHtmlEl.hidden = !appMeta.allowHandoff;
    handoffHtmlEl.href = apiUrl('/handoff?includeData=1');
    handoffHtmlEl.download = `${safeBase}.html`;
  }
  if (handoffTransferEl) {
    handoffTransferEl.hidden = !appMeta.allowHandoff;
    handoffTransferEl.href = apiUrl('/transfer?includeData=1');
    handoffTransferEl.download = `${safeBase}.staffmor-app.json`;
  }
}

function renderRequestItems(list) {
  if (!reqListEl || !reqListWrapEl) return;
  reqListEl.replaceChildren();
  const items = Array.isArray(list) ? list.slice(0, 8) : [];
  reqListWrapEl.hidden = items.length === 0;
  for (const r of items) {
    const li = document.createElement('li');
    li.className = 'ma-req-item';
    const top = document.createElement('div');
    top.className = 'ma-req-item-top';
    const txt = document.createElement('span');
    txt.textContent = r.text || '';
    const badge = document.createElement('span');
    badge.className = 'ma-req-badge ' + (r.status === 'done' ? 'is-done' : 'is-open');
    badge.textContent = r.status === 'done'
      ? (r.resolvedVersion ? `Updated · v${r.resolvedVersion}` : 'Done')
      : r.status === 'declined'
        ? 'Note'
        : r.dispatched ? 'In progress' : 'Sent for review';
    top.append(txt, badge);
    li.append(top);
    if (r.agentReply) {
      const rep = document.createElement('p');
      rep.className = 'ma-req-reply';
      rep.textContent = r.agentReply;
      li.append(rep);
    }
    reqListEl.append(li);
  }
}

function showUpdateNotice(nextVersion, note = '') {
  if (!updateBarEl || !updateTextEl) return;
  updateTextEl.textContent = note
    ? `New update (v${nextVersion}): ${note}`
    : `New update (v${nextVersion}) ready`;
  updateBarEl.hidden = false;
}

async function refreshRequestsAndVersion() {
  if (!appMeta) return;
  try {
    const out = await apiJson('GET', '/requests');
    const reqs = Array.isArray(out.requests) ? out.requests : [];
    renderRequestItems(reqs);
    if (Array.isArray(out.releases)) {
      appMeta.releases = out.releases;
      renderReleases(out.releases);
    }
    const serverVer = Number(out.currentVersion || appMeta.version || 1);
    if (loadedVersion > 0 && serverVer > loadedVersion) {
      appMeta.version = serverVer;
      const latestDone = reqs.find((r) => r.status === 'done' && Number(r.resolvedVersion) === serverVer);
      showUpdateNotice(serverVer, latestDone?.agentReply || out.latestChangelog || '');
    }
    const hasOpen = reqs.some((r) => r.status === 'open');
    if (hasOpen && pollTicks < 40) {
      pollTicks += 1;
      clearTimeout(pollTimer);
      pollTimer = setTimeout(() => { void refreshRequestsAndVersion(); }, 8000);
    } else {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  } catch {
  }
}

function mountFrame() {
  errorEl.hidden = true;
  gateEl.hidden = true;
  stageEl.hidden = false;
  if (updateBarEl) updateBarEl.hidden = true;
  pinnedSandboxOrigin = 'Origin' in globalThis ? new Origin() : null;
  isSandboxPinned = false;
  loadedVersion = Number(appMeta?.version || 1);
  configureShellTools();
  const ver = encodeURIComponent(String(loadedVersion));
  frameEl.src = apiUrl(`/frame?v=${ver}`);
  if (appMeta?.canRequestChanges) {
    pollTicks = 0;
    void refreshRequestsAndVersion();
  }
}

fabBtn?.addEventListener('click', () => {
  if (!sheetEl) return;
  if (reqErrorEl) reqErrorEl.hidden = true;
  void refreshRequestsAndVersion();
  if (typeof sheetEl.showModal === 'function') sheetEl.showModal();
  else sheetEl.setAttribute('open', '');
});

if (sheetEl && typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e) => {
    const r = sheetEl.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  sheetEl.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
  sheetEl.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e) && sheetEl.open) sheetEl.close(); pressedOutside = false; });
}

sheetCloseBtn?.addEventListener('click', () => {
  if (typeof sheetEl?.close === 'function') sheetEl.close();
  else sheetEl?.removeAttribute('open');
});

updateReloadBtn?.addEventListener('click', () => {
  mountFrame();
});

reqFormEl?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = String(reqInputEl?.value || '').trim();
  if (!text) {
    reqErrorEl.textContent = 'Describe your feedback or requested change.';
    reqErrorEl.hidden = false;
    return;
  }
  reqSubmitBtn.disabled = true;
  reqErrorEl.hidden = true;
  try {
    const res = await apiJson('POST', '/requests', { text });
    reqInputEl.value = '';
    const msg = res.feedbackMode === 'owner'
      ? 'Feedback sent for review'
      : (res.maintainerName ? `Sent to ${res.maintainerName}` : 'Feedback sent');
    showToast(msg);
    pollTicks = 0;
    await refreshRequestsAndVersion();
  } catch (err) {
    reqErrorEl.textContent = err?.message || 'Could not send feedback.';
    reqErrorEl.hidden = false;
  } finally {
    reqSubmitBtn.disabled = false;
  }
});

handoffShareBtn?.addEventListener('click', async () => {
  const url = window.location.href;
  try {
    if (navigator.share) {
      await navigator.share({ title: appMeta?.title || 'App', url });
      return;
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      showToast('App link copied');
      return;
    }
  } catch {}
  showToast('Copy the address from your browser bar');
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && appMeta && !stageEl.hidden) {
    void refreshRequestsAndVersion();
  }
});

function showPasscodeGate(meta) {
  errorEl.hidden = true;
  stageEl.hidden = true;
  gateIconEl.textContent = meta.icon || '✨';
  gateTitleEl.textContent = meta.title || 'App';
  gateSubEl.textContent = meta.recipientName
    ? `Shared for ${meta.recipientName}. Enter the passcode to open.`
    : 'Enter the passcode to open this app.';
  unlockErrorEl.hidden = true;
  passcodeInput.value = '';
  gateEl.hidden = false;
  passcodeInput.focus();
}

unlockForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = passcodeInput.value.trim();
  if (!code) {
    unlockErrorEl.textContent = 'Enter the passcode.';
    unlockErrorEl.hidden = false;
    return;
  }
  unlockBtn.disabled = true;
  unlockErrorEl.hidden = true;
  try {
    const out = await apiJson('POST', '/unlock', { passcode: code });
    unlockProof = out.proof || '';
    mountFrame();
  } catch (err) {
    unlockErrorEl.textContent = err?.message || 'Incorrect passcode.';
    unlockErrorEl.hidden = false;
    passcodeInput.select();
  } finally {
    unlockBtn.disabled = false;
  }
});

retryBtn?.addEventListener('click', () => { void boot(); });

async function boot() {
  if (!APP_TOKEN) {
    showError('Invalid app link.');
    return;
  }
  try {
    const meta = await apiJson('GET', '/meta');
    appMeta = meta;
    document.title = meta.title || 'Staffmor App';
    if (meta.locked) showPasscodeGate(meta);
    else mountFrame();
  } catch (err) {
    showError(err?.message || 'This app link is not active.');
  }
}

void boot();
