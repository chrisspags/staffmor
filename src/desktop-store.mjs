import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
export class DesktopStore {
  constructor({ dir = null } = {}) {
    this.views = new Map();
    this.mirrored = new Set();
    this.mirrorOff = false;
    this.images = new Map();
    this.dir = dir;
    this._dirReady = false;
    this._writeQueue = new Map();
    this._inFlight = new Map();
  }
  file(seatId) { return this.dir && /^seat_[a-z0-9]+$/.test(String(seatId)) ? path.join(this.dir, seatId + '.json') : null; }
  _schedulePersist(seatId, f) {
    if (this._inFlight.has(seatId)) return;
    const p = (async () => {
      try {
        while (this._writeQueue.has(seatId)) {
          const payload = this._writeQueue.get(seatId);
          this._writeQueue.delete(seatId);
          if (!this._dirReady) {
            await fsp.mkdir(this.dir, { recursive: true, mode: 0o700 });
            this._dirReady = true;
          }
          const tmp = f + '.' + process.pid + '.tmp';
          await fsp.writeFile(tmp, payload, { mode: 0o600 });
          await fsp.rename(tmp, f);
        }
      } catch (e) {
        this._dirReady = false;
        console.error('[staffmor] desktop view not kept on disk:', seatId, e.code || e.message);
      } finally {
        this._inFlight.delete(seatId);
        if (this._writeQueue.has(seatId)) this._schedulePersist(seatId, f);
      }
    })();
    this._inFlight.set(seatId, p);
  }
  putView(seatId, view) {
    this.views.set(seatId, view);
    const f = this.file(seatId);
    if (f) {
      try {
        this._writeQueue.set(seatId, JSON.stringify(view));
        this._schedulePersist(seatId, f);
      } catch (e) { console.error('[staffmor] desktop view not kept on disk:', seatId, e.code || e.message); }
    }
    return view;
  }
  async flush() {
    while (this._inFlight.size) {
      await Promise.allSettled([...this._inFlight.values()]);
    }
  }
  missingImages(seatId, view) {
    const have = this.images.get(seatId), out = [];
    for (const t of (view && Array.isArray(view.turns) ? view.turns : [])) for (const im of (Array.isArray(t.images) ? t.images : [])) if (im && typeof im.id === 'string' && !(have && have.has(im.id))) out.push(im.id);
    return out.slice(0, 16);
  }
  putImage(seatId, id, type, bytes) {
    let m = this.images.get(seatId); if (!m) { m = new Map(); this.images.set(seatId, m); }
    m.delete(id); m.set(id, { type, bytes });
    while (m.size > 30) m.delete(m.keys().next().value);
    let total = 0; for (const s of this.images.values()) for (const v of s.values()) total += v.bytes.length;
    for (const s of this.images.values()) while (total > 32 * 1024 * 1024 && s.size) { const k = s.keys().next().value; total -= s.get(k).bytes.length; s.delete(k); }
  }
  getImage(seatId, id) { const m = this.images.get(seatId); return (m && m.get(id)) || null; }
  getView(seatId) {
    if (this.views.has(seatId)) return this.views.get(seatId);
    const f = this.file(seatId); if (!f) return null;
    try { const v = JSON.parse(fs.readFileSync(f, 'utf8')); this.views.set(seatId, v); return v; }
    catch (e) { if (e.code !== 'ENOENT') console.error('[staffmor] desktop view on disk unreadable:', seatId, e.code || e.message); return null; }
  }
  claimMirror(seatId, sessionId, turnKey, role) {
    const k = [seatId, sessionId, turnKey, role].join(':');
    if (this.mirrored.has(k)) return false;
    if (this.mirrored.size > 5000) this.mirrored.clear();
    this.mirrored.add(k); return true;
  }
}
