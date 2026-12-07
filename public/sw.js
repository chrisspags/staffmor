const BUILD = '__STAFFMOR_BUILD__';
const SHELL = "__STAFFMOR_SHELL__";
const REACTIONS = "__STAFFMOR_REACTIONS__";
const CACHE = 'staffmor-shell-1124AT-' + BUILD;

const OFFLINE_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"><title>Staffmor</title></head>'
  + '<body style="margin:0;background:#f8f5ee;color:#192724;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Arial,sans-serif;min-height:100vh">'
  + '<p style="padding:48px 24px;text-align:center;font-family:Georgia,serif;font-size:1.1rem;color:#59645e">Staffmor &mdash; reconnecting&hellip;</p>'
  + '<p style="padding:0 24px;text-align:center">The office is not reachable right now. Your saved view will return as soon as it is.</p>'
  + '</body></html>';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const hasShell = Boolean(await cache.match('/', { ignoreSearch: true }));
      if (hasShell) {
        for (const key of await caches.keys()) if (key.startsWith('staffmor-shell-') && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event?.data?.type === 'SKIP_WAITING' || event?.data === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

self.addEventListener('push', (event) => {
  let data = { title: 'Staffmor', body: 'A new item needs your attention in For You.', url: '/', tag: 'staffmor-foryou' };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') data = { ...data, ...parsed };
    } catch {
      try {
        const text = event.data.text();
        if (text) data.body = text;
      } catch {}
    }
  }
  event.waitUntil(
    self.registration.showNotification(String(data.title || 'Staffmor'), {
      body: String(data.body || ''),
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: String(data.tag || 'staffmor-foryou'),
      renotify: true,
      data: { url: String(data.url || '/'), itemId: data.itemId || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification?.data && event.notification.data.url) || '/';
  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of list) {
        if (new URL(client.url).origin === self.location.origin) {
          if ('focus' in client) await client.focus();
          if (targetUrl && 'navigate' in client && targetUrl !== '/') {
            try { await client.navigate(targetUrl); } catch {}
          }
          return;
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
    })(),
  );
});

const fromStaffmor = (res) => Boolean(res && res.headers.get('X-Staffmor-Build'));
const sameBuild = (res) => Boolean(res && res.headers.get('X-Staffmor-Build') === BUILD);

async function fetchWithTimeout(req, ms, init = null) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), ms) : null;
  try {
    const opts = { ...(init || {}), ...(ctl ? { signal: ctl.signal } : {}) };
    return await fetch(req, Object.keys(opts).length ? opts : undefined);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function refresh(req, cacheKey, { requireBuild = false, timeoutMs = 0, noStore = false } = {}) {
  try {
    const init = noStore ? { cache: 'no-store' } : null;
    const res = timeoutMs > 0 ? await fetchWithTimeout(req, timeoutMs, init) : await fetch(req, init || undefined);
    if (fromStaffmor(res) && res.ok && (!requireBuild || sameBuild(res))) {
      try { const cache = await caches.open(CACHE); await cache.put(cacheKey, res.clone()); } catch {   }
    }
    return res;
  } catch { return null; }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/download/')) return;
  if (url.pathname.startsWith('/h/')) return;
  if (url.pathname.startsWith('/f/')) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (req.mode === 'navigate') {
        const net = await refresh(req, '/', { requireBuild: true, timeoutMs: 2000, noStore: true });
        if (net && fromStaffmor(net) && net.ok) return net;
        const saved = await cache.match('/', { ignoreSearch: true });
        if (saved) return saved;
        return new Response(OFFLINE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
      const hasVersion = url.searchParams.has('v');
      const saved = await cache.match(req, hasVersion ? { ignoreSearch: false } : { ignoreSearch: true });
      if (saved) return saved;
      const res = await refresh(req, req, { requireBuild: hasVersion });
      if (res && fromStaffmor(res)) return res;
      if (REACTIONS.includes(url.pathname)) {
        return new Response('', { status: 504, statusText: 'Staffmor reaction art unavailable offline' });
      }
      return new Response('', { status: 504, statusText: 'Staffmor file unavailable offline' });
    })(),
  );
});
