import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { InputError } from './validate.mjs';
import { serviceClient, ServiceUnavailable } from './service.mjs';

export const DEVICE_FILE = 'service-device.json';
export const REFRESH_MS = 12 * 60 * 60 * 1000;
const RETRY_MS = 15 * 60 * 1000;
const START_REFRESH_MS = 5000;
const USER_CODE = /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
const MARGIN_MS = 250;

const POLL_FAILED = {
  EXPIRED: 'The approval link expired. Start a new approval to try again.',
  DENIED: 'The activation was declined in your Staffmor account.',
  NOT_FOUND: 'Staffmor no longer has this activation. Start a new approval to try again.',
  DESKTOP_REPLACED: 'This office connection was replaced. Start a new approval to try again.',
};
const REFRESH_SAID = {
  ok: null,
  unavailable: "Couldn't confirm your renewal with Staffmor yet. Everything keeps working, and the office will try again.",
  inactive: "Your Staffmor subscription isn't active. The office keeps working until its paid period ends; renew to continue after that.",
  replaced: 'This office is now active on another computer. Activate again here to move it back.',
  unauthenticated: "Staffmor doesn't recognize this computer's connection anymore. Activate again to reconnect.",
  refused: 'Staffmor sent a renewal this office could not accept. The current license stays in force.',
};

export function desktopActivation({ dataDir, workspaceId, serviceUrl, entitlement, appVersion, onLicense = () => {}, fetchImpl, now = () => Date.now(), schedule = defaultSchedule, unschedule = clearTimeout }) {
  const file = path.join(dataDir, DEVICE_FILE);
  const service = serviceUrl ? serviceClient(serviceUrl, fetchImpl ? { fetchImpl } : {}) : null;
  let attempt = { state: 'idle', message: null };
  let refreshed = { at: null, outcome: null, message: null };
  let pollTimer = null;
  let refreshTimer = null;
  let closed = false;

  let readFault = null;
  const DAMAGED = new Set(['NOT_JSON', 'NOT_A_RECORD']);
  const failed = (error) => {
    const code = DAMAGED.has(error) ? 'SERVICE_FILE_DAMAGED' : 'SERVICE_FILE_UNREADABLE';
    if (!readFault || readFault.code !== code) readFault = { code, error, since: new Date(now()).toISOString() };
    return {};
  };
  const read = () => {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (e) {
      if (e && e.code === 'ENOENT') { readFault = null; return {}; }
      return failed(e && typeof e.code === 'string' ? e.code : 'ERROR');
    }
    let dev;
    try {
      dev = JSON.parse(text);
    } catch {
      return failed('NOT_JSON');
    }
    if (!dev || typeof dev !== 'object' || Array.isArray(dev)) return failed('NOT_A_RECORD');
    readFault = null;
    return dev;
  };
  const SERVICE_FILE_FAULT = 'This office cannot read its own service file on this computer, so its link to Staffmor is off and remote devices see an old view. Restart Staffmor on this computer. Your activation is kept.';
  const SERVICE_FILE_DAMAGED = "This office's service file on this computer is damaged, so its link to Staffmor is off and remote devices see an old view. A restart will not repair it. Connect this office to Staffmor again. The damaged file is kept beside the new one.";
  const setAsideDamaged = () => {
    const stamp = new Date(now()).toISOString().replace(/[-:]|\.\d+/g, '');
    const stem = path.join(dataDir, DEVICE_FILE.replace(/\.json$/, '') + '.damaged-' + stamp);
    try {
      let to = null;
      for (let i = 0; i < 50 && !to; i++) { const name = stem + (i ? '-' + i : '') + '.json'; if (!fs.existsSync(name)) to = name; }
      if (!to) throw new Error('no free name');
      fs.renameSync(file, to);
    } catch {
      throw new InputError("This office's service file is damaged and could not be set aside, so nothing was changed. Restart Staffmor on this computer, then connect again.", { status: 503, code: 'SERVICE_FILE_DAMAGED' });
    }
    readFault = null;
  };
  const write = (dev) => {
    if (readFault && readFault.code === 'SERVICE_FILE_DAMAGED') throw new InputError("This office's service file is damaged, so nothing was changed. Connect this office to Staffmor again.", { status: 503, code: 'SERVICE_FILE_DAMAGED' });
    if (readFault) throw new InputError('This office cannot read its own service file right now, so nothing was changed. Restart Staffmor on this computer, then try again.', { status: 503, code: 'SERVICE_FILE_UNREADABLE' });
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(dev, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  const later = (fn, ms, which) => {
    if (closed) return;
    if (which === 'poll') {
      unschedule(pollTimer);
      pollTimer = schedule(fn, ms);
    } else {
      unschedule(refreshTimer);
      refreshTimer = schedule(fn, ms);
    }
  };

  async function desktopKey(dev) {
    if (!dev.desktopKey) {
      const pair = await webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      dev.desktopKey = {
        public: Buffer.from(await webcrypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url'),
        private: Buffer.from(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64'),
      };
      write(dev);
    }
    return dev.desktopKey.public;
  }

  const fail = (message) => {
    const dev = read();
    if (dev.pending) {
      delete dev.pending;
      write(dev);
    }
    unschedule(pollTimer);
    attempt = { state: 'failed', message };
  };

  async function start({ orgId, officeName }) {
    if (!service) throw new InputError('Activation needs the Staffmor service, and this office has no service address configured.', { status: 503, code: 'NO_SERVICE' });
    if (!workspaceId) throw new InputError('Activation works in a Staffmor office folder.', { status: 409, code: 'NO_WORKSPACE' });
    let dev = read();
    if (readFault && readFault.code === 'SERVICE_FILE_DAMAGED') { setAsideDamaged(); dev = read(); }
    if (dev.pending && dev.pending.orgId === orgId && dev.pending.expiresAt > now()) return status();
    const name = (officeName + ' on ' + os.hostname().replace(/\.local$/, '')).slice(0, 120);
    let r;
    try {
      r = await service.createActivation({ orgId, workspaceId, desktopKey: await desktopKey(dev), name, appVersion: String(appVersion).slice(0, 40) });
    } catch (e) {
      if (!(e instanceof ServiceUnavailable)) throw e;
      throw new InputError("Activation isn't available right now: " + e.message + ' Try again in a little while.', { status: 503, code: 'SERVICE_UNAVAILABLE' });
    }
    const b = r.body || {};
    if (r.status !== 201 || typeof b.activationId !== 'string' || typeof b.pollSecret !== 'string' || !USER_CODE.test(b.userCode || '')) {
      if (r.status >= 500 || r.status === 429) throw new InputError("Activation isn't available right now. Try again in a little while.", { status: 503, code: 'SERVICE_UNAVAILABLE' });
      throw new InputError('Staffmor did not accept the activation request' + (r.code ? ' (' + r.code + ')' : '') + '.', { status: 502, code: 'SERVICE_REFUSED' });
    }
    const verifyUrl = typeof b.verifyUrl === 'string' && b.verifyUrl.startsWith(serviceUrl + '/') ? b.verifyUrl : serviceUrl + '/activate#' + b.userCode.replace('-', '');
    const expiresAt = Number.isFinite(b.expiresAt) ? b.expiresAt : now() + 15 * 60 * 1000;
    const interval = Math.min(Math.max(Number(b.interval) || 3, 1), 60);
    dev.pending = { orgId, activationId: b.activationId, pollSecret: b.pollSecret, userCode: b.userCode, verifyUrl, expiresAt, interval };
    write(dev);
    attempt = { state: 'waiting', message: null };
    later(poll, interval * 1000 + MARGIN_MS, 'poll');
    return status();
  }

  async function poll() {
    const dev = read();
    const p = dev.pending;
    if (!p || closed) return;
    if (p.expiresAt <= now()) return fail(POLL_FAILED.EXPIRED);
    let r;
    try {
      r = await service.pollActivation(p.activationId, p.pollSecret);
    } catch (e) {
      if (!(e instanceof ServiceUnavailable)) throw e;
      attempt = { state: 'waiting', message: "Can't reach Staffmor right now; still trying." };
      return later(poll, Math.min(p.interval * 2, 30) * 1000, 'poll');
    }
    if (r.status === 200 && r.body && r.body.state === 'pending') {
      attempt = { state: 'waiting', message: null };
      return later(poll, p.interval * 1000 + MARGIN_MS, 'poll');
    }
    if (r.status === 429) {
      const wait = Number(r.headers.get('retry-after')) || p.interval + 5;
      p.interval = Math.min(Math.max(wait, p.interval + 5), 60);
      write({ ...dev, pending: p });
      return later(poll, p.interval * 1000 + MARGIN_MS, 'poll');
    }
    if (r.status === 200 && r.body && r.body.state === 'approved') return finish(r.body, p);
    if (r.status >= 500) {
      attempt = { state: 'waiting', message: "Can't reach Staffmor right now; still trying." };
      return later(poll, Math.min(p.interval * 2, 30) * 1000, 'poll');
    }
    return fail(POLL_FAILED[r.code] || POLL_FAILED[r.status === 410 ? 'EXPIRED' : r.status === 403 ? 'DENIED' : 'NOT_FOUND']);
  }

  function finish(approved, p) {
    if (typeof approved.desktopToken !== 'string' || !/^sm_dsk_[0-9a-f]{64}$/.test(approved.desktopToken) || typeof approved.desktopId !== 'string' || !approved.desktopId) {
      return fail('Staffmor did not send this office its connection key.');
    }
    const v = entitlement.check(approved.license);
    if (!v.ok) return fail('Staffmor sent a license this office could not accept: ' + v.reason + '.');
    if (v.license.orgId !== p.orgId) return fail('Staffmor sent a license for a different organization.');
    const installed = entitlement.install(approved.license);
    if (!installed.ok) return fail('Staffmor sent a license this office could not accept: ' + installed.reason + '.');
    const dev = read();
    delete dev.pending;
    dev.desktopId = approved.desktopId;
    dev.desktopToken = approved.desktopToken;
    dev.orgId = p.orgId;
    if (approved.answers && typeof approved.answers === 'object' && !Array.isArray(approved.answers)) dev.savedAnswers = approved.answers;
    write(dev);
    attempt = { state: 'done', message: null };
    refreshed = { at: new Date(now()).toISOString(), outcome: 'ok', message: null };
    onLicense();
    later(refresh, REFRESH_MS, 'refresh');
  }

  async function refresh() {
    const dev = read();
    if (!service || !dev.desktopToken || closed) {
      if (service && !closed && readFault) later(refresh, RETRY_MS, 'refresh');
      return status();
    }
    let r;
    try {
      r = await service.refreshLicense(dev.desktopToken);
    } catch (e) {
      if (!(e instanceof ServiceUnavailable)) throw e;
      r = { status: 503 };
    }
    let outcome;
    if (r.status === 200 && r.body && r.body.license) {
      const c = entitlement.check(r.body.license);
      const v = c.ok && (!dev.orgId || c.license.orgId === dev.orgId) ? entitlement.install(r.body.license) : { ok: false };
      outcome = v.ok ? 'ok' : 'refused';
      if (v.ok) onLicense();
    } else if (r.status === 403) outcome = 'inactive';
    else if (r.status === 409) outcome = 'replaced';
    else if (r.status === 401) outcome = 'unauthenticated';
    else outcome = 'unavailable';
    refreshed = { at: new Date(now()).toISOString(), outcome, message: REFRESH_SAID[outcome] };
    later(refresh, outcome === 'unavailable' ? RETRY_MS : REFRESH_MS, 'refresh');
    return status();
  }

  function cancel() {
    const dev = read();
    if (dev.pending) {
      delete dev.pending;
      write(dev);
    }
    unschedule(pollTimer);
    attempt = { state: 'idle', message: null };
    return status();
  }

  function status() {
    const dev = read();
    const p = dev.pending;
    return {
      available: Boolean(service && workspaceId),
      state: attempt.state,
      message: attempt.message,
      ...(p ? { orgId: p.orgId, userCode: p.userCode, verifyUrl: p.verifyUrl, expiresAt: new Date(p.expiresAt).toISOString() } : {}),
      connected: Boolean(dev.desktopToken),
      ...(readFault ? { readProblem: { code: readFault.code, message: readFault.code === 'SERVICE_FILE_DAMAGED' ? SERVICE_FILE_DAMAGED : SERVICE_FILE_FAULT, since: readFault.since, error: readFault.error } } : {}),
      refresh: refreshed,
    };
  }

  const dev = read();
  if (service && dev.pending && dev.pending.expiresAt > now()) {
    attempt = { state: 'waiting', message: null };
    later(poll, 1000, 'poll');
  }
  if (service && (dev.desktopToken || readFault)) later(refresh, START_REFRESH_MS, 'refresh');

  return {
    start,
    poll,
    refresh,
    cancel,
    status,
    savedAnswers() {
      const dev = read();
      return dev.savedAnswers ? { orgId: dev.orgId, answers: dev.savedAnswers } : null;
    },
    dropSavedAnswers() {
      const dev = read();
      if (dev.savedAnswers) {
        delete dev.savedAnswers;
        write(dev);
      }
    },
    bearer() {
      return read().desktopToken || null;
    },
    activatedOrgId() {
      return read().orgId || null;
    },
    close() {
      closed = true;
      unschedule(pollTimer);
      unschedule(refreshTimer);
    },
  };
}

function defaultSchedule(fn, ms) {
  const t = setTimeout(() => {
    Promise.resolve(fn()).catch((e) => console.error('Staffmor activation: ' + e.message));
  }, ms);
  t.unref?.();
  return t;
}
