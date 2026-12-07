
const REMOTE_OFFICE = 'https://relay.example.invalid';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

function localYmd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseRoute(pathname) {
  const path = String(pathname || '');
  const prefixMatch = /^(\/o\/[^/]+)(?=\/(?:f|api\/fitness-intake)\/)/.exec(path);
  const basePrefix = prefixMatch ? prefixMatch[1] : '';
  const tokenMatch = /\/(?:f|api\/fitness-intake)\/(fi_[0-9a-f]{48})(?:\/|$)/.exec(path);
  return { basePrefix, token: tokenMatch ? tokenMatch[1] : '' };
}

function publicOriginFor(basePrefix) {
  if (LOOPBACK_HOSTS.has(window.location.hostname)) return REMOTE_OFFICE;
  return window.location.origin + basePrefix;
}

function legacyCopy(text) {
  const previousFocus = document.activeElement;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.className = 'fc-file-input';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  if (previousFocus && typeof previousFocus.focus === 'function') {
    previousFocus.focus({ preventScroll: true });
  }
  return ok;
}

async function copyToClipboard(text) {
  if (!text) return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return legacyCopy(text);
    }
  }
  return legacyCopy(text);
}

const copyTimers = new WeakMap();

function showCopyFeedback(trigger, message, isError = false) {
  const wrap = trigger?.closest?.('.fc-copy-wrap');
  const region = wrap ? wrap.querySelector('.fc-copy-status') : null;
  if (!region) return;
  const prevTimer = copyTimers.get(region);
  if (prevTimer) clearTimeout(prevTimer);
  region.classList.toggle('is-err', Boolean(isError));
  const nextText = region.textContent === message ? `${message}\u00A0` : message;
  region.textContent = nextText;
  region.classList.add('is-visible');
  const timer = setTimeout(() => {
    region.classList.remove('is-visible');
  }, 2400);
  copyTimers.set(region, timer);
}

async function handleCopyCommand(trigger, targetEl) {
  const text = String(targetEl?.textContent || '').trim();
  const label = trigger?.dataset?.copyLabel || 'Copied';
  const ok = await copyToClipboard(text);
  showCopyFeedback(trigger, ok ? label : 'Copy failed — tap and hold URL', !ok);
}

function setStatusBanner(el, kind, message) {
  if (!el) return;
  el.classList.remove('is-ok', 'is-err', 'is-busy');
  if (kind) el.classList.add(`is-${kind}`);
  const nextText = el.textContent === message ? `${message}\u00A0` : message;
  el.textContent = nextText;
}

function contentTypeForFile(fileName) {
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  if (lower.endsWith('.xml')) return 'text/xml; charset=utf-8';
  if (lower.endsWith('.csv')) return 'text/csv; charset=utf-8';
  if (lower.endsWith('.gpx')) return 'application/gpx+xml; charset=utf-8';
  return 'text/plain; charset=utf-8';
}

function init() {
  const { basePrefix, token } = parseRoute(window.location.pathname);
  const webhookPath = token ? `${basePrefix}/api/fitness-intake/${encodeURIComponent(token)}` : '';
  const webhookUrl = token ? `${publicOriginFor(basePrefix)}/api/fitness-intake/${encodeURIComponent(token)}` : '';

  const urlBox = document.getElementById('fc-webhook-url');
  const jsonBox = document.getElementById('fc-shortcut-json');
  const pingBtn = document.getElementById('fc-ping-btn');
  const pingStatus = document.getElementById('fc-ping-status');
  const sourceSelect = document.getElementById('fc-source-select');
  const fileInput = document.getElementById('fc-file-input');
  const uploadBtn = document.getElementById('fc-upload-btn');
  const uploadStatus = document.getElementById('fc-upload-status');

  if (urlBox) {
    urlBox.textContent = webhookUrl || 'Invalid fitness connect link.';
  }

  if (jsonBox) {
    jsonBox.textContent = JSON.stringify(
      {
        source: 'apple_health',
        date: localYmd(),
        steps: 8500,
        activeKcal: 520,
        exerciseMin: 35,
        sleepHours: 7.4,
        hrvMs: 62,
        restingHrBpm: 54,
        workouts: [{ title: 'Strength session', kind: 'strength', durationMin: 35, activeKcal: 280 }],
      },
      null,
      2,
    );
  }

  document.addEventListener(
    'command',
    (event) => {
      if (event.command !== '--copy') return;
      const trigger = event.source;
      const targetEl = event.target instanceof HTMLElement ? event.target : null;
      if (!targetEl) return;
      void handleCopyCommand(trigger, targetEl);
    },
    true,
  );

  if (!('CommandEvent' in window)) {
    document.addEventListener('click', (event) => {
      const btn = event.target?.closest?.('button[command="--copy"]');
      if (!btn) return;
      const targetId = btn.getAttribute('commandfor') || btn.dataset.copyTarget;
      const targetEl = targetId ? document.getElementById(targetId) : null;
      if (!targetEl) return;
      void handleCopyCommand(btn, targetEl);
    });
  }

  if (pingBtn) {
    pingBtn.addEventListener('click', async () => {
      if (!webhookPath || pingBtn.disabled) return;
      pingBtn.disabled = true;
      const origLabel = pingBtn.textContent;
      pingBtn.textContent = 'Pinging…';
      setStatusBanner(pingStatus, 'busy', 'Checking private intake webhook…');
      try {
        const res = await fetch(webhookPath, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'apple_health', workouts: [], metrics: [] }),
          credentials: 'omit',
        });
        if (!res.ok) {
          let detail = `Webhook returned ${res.status}`;
          try {
            const errJson = await res.json();
            if (errJson?.error?.message) detail = errJson.error.message;
          } catch {}
          throw new Error(detail);
        }
        setStatusBanner(pingStatus, 'ok', 'Live sync verified · Ready for Apple Shortcuts & exports');
      } catch (err) {
        setStatusBanner(pingStatus, 'err', err?.message || 'Test ping failed');
      } finally {
        pingBtn.disabled = false;
        pingBtn.textContent = origLabel;
      }
    });
  }

  if (uploadBtn && fileInput) {
    uploadBtn.addEventListener('click', () => {
      if (!webhookPath || uploadBtn.disabled) return;
      fileInput.click();
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file || !webhookPath) return;
      if (file.size > MAX_UPLOAD_BYTES) {
        setStatusBanner(uploadStatus, 'err', 'File is larger than 12 MB. Export a recent range or use Shortcuts.');
        fileInput.value = '';
        return;
      }
      uploadBtn.disabled = true;
      const origLabel = uploadBtn.textContent;
      uploadBtn.textContent = 'Uploading…';
      setStatusBanner(uploadStatus, 'busy', `Uploading ${file.name}…`);
      try {
        const text = await file.text();
        const source = sourceSelect?.value || 'apple_health';
        const res = await fetch(`${webhookPath}?source=${encodeURIComponent(source)}`, {
          method: 'POST',
          headers: {
            'Content-Type': contentTypeForFile(file.name),
            'X-Fitness-Source': source,
          },
          body: text,
          credentials: 'omit',
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error?.message || `Upload failed (${res.status})`);
        }
        const workoutsTotal = (data?.workoutsCreated || 0) + (data?.workoutsUpdated || 0);
        const metricDays = data?.metricsUpserted || 0;
        const summary =
          workoutsTotal || metricDays
            ? `Synced ${workoutsTotal} workout${workoutsTotal === 1 ? '' : 's'}${metricDays ? ` · ${metricDays} metric day${metricDays === 1 ? '' : 's'}` : ''}`
            : 'File received cleanly · No recent workouts or metrics found';
        setStatusBanner(uploadStatus, 'ok', summary);
      } catch (err) {
        setStatusBanner(uploadStatus, 'err', err?.message || 'Could not upload fitness file');
      } finally {
        fileInput.value = '';
        uploadBtn.disabled = false;
        uploadBtn.textContent = origLabel;
      }
    });
  }
}

init();
