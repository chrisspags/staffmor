export const SAVED_OFFICE_VERSION = 1;
export const SAVED_OFFICE_DB = 'staffmor-saved-office';
export const SAVED_OFFICE_STORE = 'snapshots';
export const SAVED_OFFICE_MESSAGES = 50;

const SECRET_KEY = /cookie|set-cookie|authorization|password|passwd|secret|api[-_]?key|access[-_]?token|refresh[-_]?token|session[-_]?id|private[-_]?key/i;

export function savedOfficeKey(office, orgId, ownerId) {
  if (!office || !orgId || !ownerId) return null;
  return String(office) + ':' + String(orgId) + ':' + String(ownerId);
}

export function savedOfficeHintKey(office, orgId) {
  if (!office || !orgId) return null;
  return 'staffmor.saved-office.' + String(office) + '.' + String(orgId);
}

function stripSecrets(value, depth) {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => stripSecrets(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEY.test(k)) continue;
    out[k] = stripSecrets(v, depth + 1);
  }
  return out;
}

export function buildSavedOffice(input) {
  if (!input || !input.org || !input.org.org || !input.org.org.id) return null;
  const key = savedOfficeKey(input.office, input.org.org.id, input.ownerId);
  if (!key) return null;
  const channelId = input.route && input.route.view === 'channel' ? input.route.channelId : null;
  const list = channelId && input.messages ? input.messages.get(channelId) || [] : [];
  const last = list.toSorted((a, b) => (a.seq || 0) - (b.seq || 0)).slice(-SAVED_OFFICE_MESSAGES);
  return stripSecrets({
    v: SAVED_OFFICE_VERSION,
    key,
    office: String(input.office),
    orgId: input.org.org.id,
    ownerId: String(input.ownerId),
    savedAt: typeof input.savedAt === 'number' ? input.savedAt : Date.now(),
    route: input.route ? { view: input.route.view, orgId: input.route.orgId || null, channelId: channelId, threadId: input.route.threadId || null, selectedTaskId: input.route.selectedTaskId || null } : { view: 'home' },
    org: input.org,
    meta: input.meta || null,
    overview: input.overview || null,
    home: input.home || null,
    chats: input.chats || null,
    chatsOrg: input.chatsOrg || null,
    inbox: input.inbox || null,
    inboxScope: input.inboxScope || null,
    channelId,
    messages: last,
  }, 0);
}

export function checkSavedOffice(snap, office, orgId, ownerId) {
  if (!snap || typeof snap !== 'object') return null;
  if (snap.v !== SAVED_OFFICE_VERSION) return null;
  const key = savedOfficeKey(office, orgId, ownerId);
  if (!key || snap.key !== key) return null;
  if (snap.office !== String(office) || snap.orgId !== orgId || snap.ownerId !== String(ownerId)) return null;
  if (!snap.org || !snap.org.org || snap.org.org.id !== orgId || !Array.isArray(snap.org.channels)) return null;
  if (!snap.route || typeof snap.route.view !== 'string') return null;
  if (!Array.isArray(snap.messages)) return null;
  const clean = stripSecrets(snap, 0);
  if (!clean.inbox || !Array.isArray(clean.inbox.pending) || clean.inboxScope !== JSON.stringify([orgId, String(ownerId)])) {
    clean.inbox = null;
    clean.inboxScope = null;
  }
  return clean;
}

export function savedOfficeDrawRoute(snap, route) {
  if (!snap || !route || !route.orgId) return null;
  if (route.view === 'home' || route.view === 'new') return null;
  const saved = snap.route || { view: 'home' };
  if (route.view === 'overview' && saved.view === 'channel' && saved.channelId
    && Array.isArray(snap.org && snap.org.channels)
    && snap.org.channels.some((c) => c.id === saved.channelId)) {
    return { view: 'channel', orgId: route.orgId, channelId: saved.channelId };
  }
  if (route.view !== saved.view) return null;
  if (route.view === 'channel' && saved.channelId && route.channelId !== saved.channelId) return null;
  if (route.view === 'overview') {
    if (!snap.home || !(snap.org && snap.org.org && snap.org.org.activation)) return null;
    if (!snap.inbox || !Array.isArray(snap.inbox.pending)) return null;
    if (snap.inboxScope !== JSON.stringify([snap.orgId, String(snap.ownerId)])) return null;
  }
  return { view: route.view, orgId: route.orgId, channelId: route.channelId || saved.channelId || null };
}

export function savedOfficeLine(savedAt, now) {
  const when = new Date(savedAt);
  const today = new Date(now || Date.now()).toDateString() === when.toDateString();
  const clock = when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return 'Saved ' + (today ? 'at ' + clock : onSavedDay(when) + ' ' + clock);
}
function onSavedDay(when) {
  return when.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' at';
}

export function createSavedOfficeStore(idb) {
  const factory = idb || (typeof indexedDB !== 'undefined' ? indexedDB : null);
  let dbPromise = null;
  const open = () => {
    if (!factory) return Promise.reject(new Error('IndexedDB is not available.'));
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = factory.open(SAVED_OFFICE_DB, 1);
        req.onupgradeneeded = () => { req.result.createObjectStore(SAVED_OFFICE_STORE); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('The saved office could not be opened.'));
      });
    }
    return dbPromise;
  };
  const run = async (mode, act) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SAVED_OFFICE_STORE, mode);
      const req = act(tx.objectStore(SAVED_OFFICE_STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error || new Error('The saved office could not be read.'));
      tx.onabort = () => reject(tx.error || new Error('The saved office could not be read.'));
      if (req) req.onerror = () => reject(req.error || new Error('The saved office could not be read.'));
    });
  };
  return {
    async save(snap) {
      if (!snap || !snap.key) return false;
      try { await run('readwrite', (s) => s.put(snap, snap.key)); return true; } catch { return false; }
    },
    async load(key) {
      if (!key) return null;
      try { const got = await run('readonly', (s) => s.get(key)); return got || null; } catch { return null; }
    },
    async clear(key) {
      if (!key) return false;
      try { await run('readwrite', (s) => s.delete(key)); return true; } catch { return false; }
    },
  };
}

export async function restoreSavedOffice({ load, stale, draw }) {
  let snap = null;
  try { snap = await load(); } catch { snap = null; }
  if (!snap) return null;
  if (stale && stale()) return null;
  draw(snap);
  return snap;
}
