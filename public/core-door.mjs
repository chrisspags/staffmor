
const DB = 'staffmor-core';
const STORE = 'files';
const SAVE_MS = 250;
const SHARE_MS = 2000;
const WASM = '/staffmor-core.wasm';

export async function coreCached() {
  try { return typeof caches !== 'undefined' && Boolean(await caches.match(WASM, { ignoreSearch: true })); } catch { return false; }
}

function asSnapshot(file, key, office, orgId, ownerId) {
  const reads = file.reads || {};
  const room = file.layout && file.layout.room;
  const messages = ((reads.room && reads.room.messages) || []).toSorted((a, b) => (a.seq || 0) - (b.seq || 0));
  return {
    v: 1, key, office: String(office), orgId, ownerId: String(ownerId), savedAt: Date.parse(file.savedAt) || Date.now(),
    route: { view: 'channel', orgId, channelId: room, threadId: null, selectedTaskId: null },
    org: reads.org, meta: null, overview: reads.overview || null, home: reads.home || null, chats: reads.chats || null, chatsOrg: orgId,
    inbox: reads.inbox || null, inboxScope: JSON.stringify([orgId, String(ownerId)]), channelId: room, messages,
  };
}

function idb() {
  let opened = null;
  const open = () => opened ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB refused ' + DB));
  });
  const run = async (mode, act) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = act(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('IndexedDB refused ' + DB));
    });
  };
  return {
    get: (k) => run('readonly', (s) => s.get(k)).then((v) => (typeof v === 'string' ? v : null)),
    put: (k, v) => run('readwrite', (s) => s.put(v, k)),
    del: (k) => run('readwrite', (s) => s.delete(k)),
  };
}

async function instantiate(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' answered ' + res.status);
  const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
  const x = instance.exports;
  const enc = new TextEncoder(), dec = new TextDecoder();
  return (cmd) => {
    const b = enc.encode(JSON.stringify(cmd));
    const p = x.staffmor_alloc(b.length);
    new Uint8Array(x.memory.buffer, p, b.length).set(b);
    x.staffmor_call(p, b.length);
    const out = JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, x.staffmor_out_ptr(), x.staffmor_out_len())));
    if (out && out.doorError) throw new Error('staffmor-core: ' + out.doorError);
    return out;
  };
}

const roomPath = /^\/api\/orgs\/[^/]+\/channels\/([^/?]+)\/messages$/;
const addressedPath = /^\/api\/orgs\/[^/]+\/mention-messages$/;

function planOf(url, body) {
  if (!body || typeof body.clientId !== 'string' || typeof body.text !== 'string') return null;
  const keys = Object.keys(body).sort().join();
  const room = roomPath.exec(url);
  if (room && keys === 'clientId,text') return { channel: decodeURIComponent(room[1]), plan: { client_id: body.clientId, text: body.text } };
  if (addressedPath.test(url) && keys === 'clientId,conversationId,recipients,text,uploadChannelId' && body.conversationId === body.uploadChannelId && Array.isArray(body.recipients) && body.recipients.length)
    return { channel: body.uploadChannelId, plan: { client_id: body.clientId, text: body.text, recipients: body.recipients } };
  return null;
}

export async function startCore(url = WASM) {
  const call = await instantiate(url);
  const files = idb();
  let officeKey = null, outboxKey = null, saveTimer = null, savePending = false, synced = null;
  const answers = new Map();
  const shared = new Map();

  const saveOffice = () => {
    clearTimeout(saveTimer);
    savePending = true;
    saveTimer = setTimeout(() => {
      if (!officeKey) return;
      const file = call({ op: 'savedFile', now: new Date().toISOString() });
      if (file) { savePending = false; files.put(officeKey, file).catch((e) => console.warn('[staffmor-core] saved office not written: ' + e.message)); }
    }, SAVE_MS);
  };

  async function apply(effects) {
    for (const e of effects) {
      if (e.save === 'office') saveOffice();
      else if (e.save === 'outbox' && outboxKey) await files.put(outboxKey, call({ op: 'outboxFile' }));
      else if (e.req) run(e.req);
      else if (e.event && e.event.kind === 'error') console.warn('[staffmor-core] ' + (e.event.path ? e.event.path + ' ' + (e.event.status || '') + ' ' : '') + e.event.message);
    }
  }

  function run(req) {
    const path = new URL(req.url).pathname + new URL(req.url).search;
    const got = fetch(path, {
      method: req.method,
      headers: req.body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: req.body,
      signal: AbortSignal.timeout(req.timeoutMs),
    });
    let copy = null;
    const answered = got.then((res) => { copy = res.clone(); return res; });
    if (req.method === 'GET') shared.set(path, answered);
    const waiter = answers.get(req.id);
    if (waiter) { answers.delete(req.id); waiter(answered); }
    answered.then((res) => copy.text().then((body) => call({ op: 'answer', id: req.id, status: res.status, body })),
      (e) => call({ op: 'lost', id: req.id, message: e.message || String(e) }))
      .then(apply, (e) => console.warn('[staffmor-core] answer not read: ' + e.message))
      .finally(() => { if (req.method === 'GET') setTimeout(() => { if (shared.get(path) === answered) shared.delete(path); }, SHARE_MS); });
  }

  function first(effects) {
    const req = effects.find((e) => e.req);
    if (!req) { void apply(effects); return null; }
    const got = new Promise((resolve) => answers.set(req.req.id, resolve));
    void apply(effects);
    return got;
  }

  const readFile = (file) => { try { return file ? JSON.parse(file) : null; } catch { return null; } };

  return {
    build() { try { return call({ op: 'build' }).build || null; } catch { return null; } },
    async open(key, office, orgId, ownerId) {
      officeKey = key;
      outboxKey = 'outbox:' + key;
      const [saved, held] = await Promise.all([files.get(officeKey), files.get(outboxKey)]);
      const v = call({ op: 'open', saved, outbox: held });
      if (savePending) saveOffice();
      const file = v.view && v.org === orgId ? readFile(saved) : null;
      return file ? asSnapshot(file, key, office, orgId, ownerId) : null;
    },
    async sync(key, office, orgId, ownerId) {
      if (synced === key) return;
      synced = key;
      if (officeKey !== key) await this.open(key, office, orgId, ownerId);
      call({ op: 'attach', base: location.origin, org: orgId });
      await apply([...call({ op: 'refresh' }), ...call({ op: 'resume' })]);
      await this.settleHeld();
    },
    async settleHeld() {
      if (!outboxKey) return;
      const rows = readFile(await files.get(outboxKey)) || [];
      for (const r of Array.isArray(rows) ? rows : []) {
        const key = r && r.plan && r.plan.client_id;
        if (key && r.state === 'uncertain') void apply(call({ op: 'retry', clientId: key, freshKey: key }));
      }
    },
    take(method, url) {
      if (method !== 'GET' || !shared.has(url)) return null;
      const got = shared.get(url);
      shared.delete(url);
      return got;
    },
    send(url, body) {
      const p = planOf(url, body);
      if (!p) return null;
      const held = readFile(call({ op: 'outboxFile' })) || [];
      const again = Array.isArray(held) && held.some((r) => r && r.plan && r.plan.client_id === body.clientId);
      return first(call(again ? { op: 'retry', clientId: body.clientId, freshKey: body.clientId } : { op: 'send', channel: p.channel, plan: p.plan }));
    },
    async clear(key) {
      await Promise.all([files.del(key), files.del('outbox:' + key)]);
    },
  };
}
