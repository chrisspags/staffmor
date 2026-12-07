(function () {
  'use strict';

  const tokenMeta = document.querySelector('meta[name="staffmor-handoff-token"]');
  const token = tokenMeta ? String(tokenMeta.getAttribute('content') || '').trim() : '';
  const apiBase = '/api/mini-app-handoff/' + encodeURIComponent(token);

  const $icon = document.getElementById('ho-icon');
  const $title = document.getElementById('ho-title');
  const $summary = document.getElementById('ho-summary');
  const $statusPill = document.getElementById('ho-status-pill');
  const $dataPill = document.getElementById('ho-data-pill');
  const $trustNote = document.getElementById('ho-trust-note');
  const $previewToggle = document.getElementById('ho-preview-toggle');
  const $previewClose = document.getElementById('ho-preview-close');
  const $previewBox = document.getElementById('ho-preview-box');
  const $previewFrame = document.getElementById('ho-preview-frame');
  const $claimedBanner = document.getElementById('ho-claimed-banner');
  const $claimedCopy = document.getElementById('ho-claimed-copy');
  const $paths = document.getElementById('ho-paths');
  const $openLocal = document.getElementById('ho-open-local');
  const $transferDl = document.getElementById('ho-transfer-dl');
  const $claimUrl = document.getElementById('ho-claim-url');
  const $macDownload = document.getElementById('ho-mac-download');
  const $offlineDetach = document.getElementById('ho-offline-detach');
  const $standaloneBtn = document.getElementById('ho-standalone-btn');
  const $offlineStatus = document.getElementById('ho-offline-status');

  const currentUrl = window.location.origin + '/handoff/' + encodeURIComponent(token);
  if ($claimUrl) $claimUrl.textContent = currentUrl;
  if ($openLocal) {
    $openLocal.href = 'http://127.0.0.1:4870/#claim-app=' + encodeURIComponent(currentUrl);
  }
  if ($transferDl) {
    $transferDl.href = apiBase + '/transfer';
  }

  const tablist = document.querySelector('.ho-tablist');
  const tabs = tablist ? Array.from(tablist.querySelectorAll('[role="tab"]')) : [];
  const panels = Array.from(document.querySelectorAll('.ho-panels > [role="tabpanel"]'));

  function selectTab(nextTab, { focus = false } = {}) {
    if (!nextTab) return;
    for (const tab of tabs) {
      const selected = tab === nextTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.toggleAttribute('focusgroupstart', selected);
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const panel of panels) {
      const match = panel.getAttribute('aria-labelledby') === nextTab.id;
      if (match) {
        panel.removeAttribute('hidden');
      } else {
        panel.hidden = 'until-found';
      }
    }
    if (typeof nextTab.scrollIntoView === 'function') {
      try {
        nextTab.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
      } catch {
        nextTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
    if (focus) nextTab.focus();
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('focus', () => selectTab(tab));
  }

  if (tablist && !Object.hasOwn(HTMLElement.prototype, 'focusGroup')) {
    tablist.addEventListener('keydown', (e) => {
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0) return;
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      else return;
      e.preventDefault();
      selectTab(tabs[next], { focus: true });
    });
  }

  for (const panel of panels) {
    panel.addEventListener('beforematch', () => {
      const tabId = panel.getAttribute('aria-labelledby');
      const tab = tabs.find((t) => t.id === tabId);
      if (tab) selectTab(tab);
    });
  }

  const copyTimers = new WeakMap();
  let lastCopyMessage = '';

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text, className: 'ho-sr-copy-field' });
    field.setAttribute('readonly', '');
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
    }
  }

  function reportCopy(button, ok) {
    const tip = button.nextElementSibling;
    if (!tip) return;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastCopyMessage) message += '\u00A0';
    lastCopyMessage = message;
    tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => {
      tip.textContent = message;
    });
    copyTimers.set(
      button,
      setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        tip.textContent = '';
      }, 2000),
    );
  }

  async function copyFromTarget(button, target) {
    const text = target.matches('input, textarea') ? target.value : (target.innerText || target.textContent || '').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      reportCopy(button, true);
    } catch {
      reportCopy(button, legacyCopy(text));
    }
  }

  if ('CommandEvent' in window) {
    document.addEventListener(
      'command',
      (event) => {
        if (event.command === '--copy' && event.source && event.target) {
          void copyFromTarget(event.source, event.target);
        }
      },
      true,
    );
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command="--copy"]');
      if (!button) return;
      const target = document.getElementById(button.getAttribute('commandfor') || '');
      if (target) void copyFromTarget(button, target);
    });
  }

  let previewLoaded = false;
  function setPreviewOpen(open) {
    if (!$previewBox || !$previewToggle) return;
    $previewBox.hidden = !open;
    $previewToggle.setAttribute('aria-expanded', String(open));
    $previewToggle.textContent = open ? 'Hide live preview' : 'Try live preview';
    if (open && !previewLoaded && $previewFrame) {
      previewLoaded = true;
      $previewFrame.src = apiBase + '/preview';
    }
  }
  $previewToggle?.addEventListener('click', () => setPreviewOpen($previewBox?.hidden));
  $previewClose?.addEventListener('click', () => setPreviewOpen(false));

  function showClaimedState(message) {
    if ($statusPill) $statusPill.textContent = 'Taken over';
    if ($claimedBanner) $claimedBanner.hidden = false;
    if ($claimedCopy && message) $claimedCopy.textContent = message;
    if ($paths) $paths.hidden = true;
    if ($previewToggle) $previewToggle.hidden = true;
    setPreviewOpen(false);
  }

  $standaloneBtn?.addEventListener('click', async () => {
    const detach = Boolean($offlineDetach?.checked);
    const url = apiBase + '/standalone' + (detach ? '?claim=1' : '');
    if ($offlineStatus) $offlineStatus.textContent = 'Preparing standalone HTML…';
    try {
      const resp = await fetch(url, { credentials: 'omit' });
      if (!resp.ok) {
        let msg = 'Could not download standalone copy.';
        try {
          const j = await resp.json();
          if (j?.error?.message) msg = j.error.message;
        } catch {}
        if ($offlineStatus) $offlineStatus.textContent = msg;
        return;
      }
      const blob = await resp.blob();
      const disp = resp.headers.get('content-disposition') || '';
      const fnMatch = /filename="([^"]+)"/i.exec(disp);
      const filename = fnMatch ? fnMatch[1] : 'mini-app.html';
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      a.rel = 'noopener';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      if (detach) {
        showClaimedState('Standalone HTML downloaded with your data baked in, and the sender\'s hosted link has been turned off.');
      } else if ($offlineStatus) {
        $offlineStatus.textContent = 'Downloaded! Open the HTML file anytime in Safari or Chrome.';
      }
    } catch {
      if ($offlineStatus) $offlineStatus.textContent = 'Download failed. Check your connection and try again.';
    }
  });

  async function loadMeta() {
    if (!token) return;
    try {
      const resp = await fetch(apiBase + '/meta', { credentials: 'omit' });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data) {
        showClaimedState(data?.error?.message || 'This handoff link is no longer active.');
        return;
      }
      if (data.accentColor && /^#[0-9a-fA-F]{6}$/.test(data.accentColor)) {
        document.documentElement.style.setProperty('--ho-accent', data.accentColor);
      }
      if ($icon) $icon.textContent = data.icon || '✨';
      if ($title) $title.textContent = data.title || 'Mini-App';
      document.title = `Take over ${data.title || 'Mini-App'} · Staffmor`;
      if ($summary) {
        $summary.textContent = data.summary || 'Handed off to you so you can own it, host it privately, and customize it with your coding app.';
      }
      if ($dataPill) {
        $dataPill.hidden = !data.includeData;
        if (data.includeData && data.hasSavedData) {
          $dataPill.textContent = 'Saved data included';
        } else if (data.includeData) {
          $dataPill.textContent = 'Ready for your data';
        }
      }
      if ($trustNote && data.detachMode === 'immediate') {
        $trustNote.textContent = 'The sender has already detached their live link — this app is waiting here for you to claim.';
      }
      if (data.macDownload && data.macDownload.url && $macDownload) {
        $macDownload.href = data.macDownload.url;
        $macDownload.hidden = false;
      }
      if (data.claimed) {
        showClaimedState('This app has already been claimed by its new owner and detached from the sender\'s Staffmor.');
      }
    } catch {
      if ($offlineStatus) $offlineStatus.textContent = 'Could not load handoff details. Try refreshing.';
    }
  }

  void loadMeta();
})();
