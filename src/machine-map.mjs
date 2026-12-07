import fs from 'node:fs';
import path from 'node:path';
import { InputError } from './validate.mjs';

const refuse = (status, code, message) => new InputError(message, { status, code });
const SECRET_KEY = /(key|token|secret|password|passwd|auth|bearer|cookie|credential)/i;
const MACHINE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX = { launchd: 300, ports: 300, forwards: 100, checks: 60, alertLog: 50 };

const clean = (v, max) => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  return s || null;
};
const intOrNull = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);

function noSecrets(value, where) {
  if (Array.isArray(value)) { for (const v of value) noSecrets(v, where); return; }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY.test(k)) throw refuse(400, 'MAP_SECRET_FIELD', 'The machine map takes labels, ports and statuses only; the report carries a refused field name at ' + where + '.' + k + ' (its value was not read or stored).');
      noSecrets(v, where + '.' + k);
    }
  }
}
function fields(input, where, allowed, required) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw refuse(400, 'BAD_MAP_REPORT', where + ' must be an object.');
  for (const k of Object.keys(input)) if (!allowed.includes(k)) throw refuse(400, 'BAD_MAP_REPORT', where + ' has a field the map does not take: "' + k.slice(0, 40) + '".');
  for (const k of required) if (!Object.hasOwn(input, k)) throw refuse(400, 'BAD_MAP_REPORT', where + ' is missing "' + k + '".');
  return input;
}
const rows = (v, where, cap) => {
  if (v == null) return [];
  if (!Array.isArray(v)) throw refuse(400, 'BAD_MAP_REPORT', '"' + where + '" must be a list.');
  if (v.length > cap) throw refuse(400, 'BAD_MAP_REPORT', '"' + where + '" is too long (' + v.length + ' > ' + cap + ').');
  return v;
};

export function sanitizeMachineReport(input) {
  fields(input, 'The machine report', ['machineId', 'hostname', 'reportedAt', 'drill', 'launchd', 'ports', 'forwards', 'checks', 'loop', 'releaseQueue', 'previousReport'], ['machineId', 'reportedAt']);
  noSecrets(input, 'report');
  if (typeof input.machineId !== 'string' || !MACHINE_ID.test(input.machineId)) throw refuse(400, 'BAD_MAP_REPORT', '"machineId" must be lowercase letters, digits and dashes (64 at most).');
  if (typeof input.reportedAt !== 'string' || Number.isNaN(Date.parse(input.reportedAt))) throw refuse(400, 'BAD_MAP_REPORT', '"reportedAt" must be an ISO time.');
  const launchd = rows(input.launchd, 'launchd', MAX.launchd).map((r, i) => {
    fields(r, 'launchd[' + i + ']', ['label', 'pid', 'lastExit'], ['label']);
    const label = clean(r.label, 128); if (!label) throw refuse(400, 'BAD_MAP_REPORT', 'launchd[' + i + '].label is required.');
    return { label, pid: intOrNull(r.pid, 0, 4194304), lastExit: intOrNull(r.lastExit, -255, 255) };
  });
  const ports = rows(input.ports, 'ports', MAX.ports).map((r, i) => {
    fields(r, 'ports[' + i + ']', ['proto', 'addr', 'port', 'process'], ['port']);
    const port = intOrNull(r.port, 0, 65535); if (port === null) throw refuse(400, 'BAD_MAP_REPORT', 'ports[' + i + '].port must be 0-65535.');
    return { proto: clean(r.proto, 8) || 'tcp', addr: clean(r.addr, 64) || '?', port, process: clean(r.process, 64) };
  });
  const forwards = rows(input.forwards, 'forwards', MAX.forwards).map((r, i) => {
    fields(r, 'forwards[' + i + ']', ['kind', 'spec', 'pid'], ['spec']);
    const spec = clean(r.spec, 160); if (!spec) throw refuse(400, 'BAD_MAP_REPORT', 'forwards[' + i + '].spec is required.');
    return { kind: clean(r.kind, 16) || 'ssh', spec, pid: intOrNull(r.pid, 0, 4194304) };
  });
  const checks = rows(input.checks, 'checks', MAX.checks).map((r, i) => {
    fields(r, 'checks[' + i + ']', ['name', 'ok', 'status', 'message', 'at'], ['name']);
    const name = clean(r.name, 64); if (!name) throw refuse(400, 'BAD_MAP_REPORT', 'checks[' + i + '].name is required.');
    return { name, ok: r.ok === true, status: intOrNull(r.status, -1, 999), message: clean(r.message, 300), at: clean(r.at, 40) };
  });
  const out = { machineId: input.machineId, hostname: clean(input.hostname, 128), reportedAt: input.reportedAt, drill: input.drill === true, launchd, ports, forwards, checks };
  if (input.loop != null) {
    fields(input.loop, 'loop', ['status', 'planNext', 'lock2Due'], []);
    out.loop = input.loop;
  }
  if (input.releaseQueue != null) {
    fields(input.releaseQueue, 'releaseQueue', ['waiting', 'shipped'], []);
    out.releaseQueue = input.releaseQueue;
  }
  if (input.previousReport != null) {
    fields(input.previousReport, 'previousReport', ['ok', 'status', 'message', 'at', 'failures'], []);
    out.previousReport = input.previousReport;
  }
  return out;
}

export function createMachineMap({ dataDir, staleMs = 360000, now = () => Date.now(), onAlert = null, log = console.error } = {}) {
  const file = path.join(dataDir, 'machine-map.json');
  const state = { machines: {}, alertLog: [] };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved && typeof saved === 'object') { state.machines = saved.machines || {}; state.alertLog = saved.alertLog || []; }
  } catch (e) {
    if (e.code !== 'ENOENT') log('[staffmor] machine map: could not read ' + file + ' (' + (e.code || e.message) + '); starting with an empty map');
  }
  const persist = () => {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const tmp = file + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (e) { log('[staffmor] machine map: could not write ' + file + ' (' + (e.code || e.message) + '); the map stays in memory'); }
  };
  const emit = (event) => {
    state.alertLog.push(event);
    if (state.alertLog.length > MAX.alertLog) state.alertLog.splice(0, state.alertLog.length - MAX.alertLog);
    if (onAlert) { try { onAlert(event); } catch (e) { log('[staffmor] machine map: the alert for ' + event.machineId + ' could not be posted (' + (e.code || e.message) + '); it is in the map alert log'); } }
  };
  const ageOf = (m, t) => Math.max(0, t - m.receivedAtMs);

  function report(input) {
    const inv = sanitizeMachineReport(input);
    const t = now();
    const prior = state.machines[inv.machineId];
    state.machines[inv.machineId] = { inventory: inv, receivedAtMs: t, alertedAtMs: prior && prior.alertedAtMs ? prior.alertedAtMs : null };
    if (prior && prior.alertedAtMs) {
      state.machines[inv.machineId].alertedAtMs = null;
      emit({ kind: 'up', machineId: inv.machineId, hostname: inv.hostname, drill: inv.drill, at: new Date(t).toISOString(), ageMs: 0, text: 'Machine map: ' + inv.machineId + ' works again (reporting resumed).' });
    }
    persist();
    return { machineId: inv.machineId, receivedAt: new Date(t).toISOString(), staleMs };
  }

  function tick() {
    const t = now(); const events = [];
    for (const [id, m] of Object.entries(state.machines)) {
      const ageMs = ageOf(m, t);
      if (ageMs > staleMs && !m.alertedAtMs) {
        m.alertedAtMs = t;
        const event = { kind: 'down', machineId: id, hostname: m.inventory.hostname, drill: m.inventory.drill === true, at: new Date(t).toISOString(), ageMs, outageKey: m.receivedAtMs, text: 'Machine map: ' + id + ' has not reported for ' + Math.round(ageMs / 60000) + ' min (last report ' + new Date(m.receivedAtMs).toISOString() + '). Its rows in live-state are stale.' };
        emit(event); events.push(event);
      }
    }
    if (events.length) persist();
    return events;
  }

  function view() {
    const t = now();
    return {
      machines: Object.values(state.machines).map((m) => ({
        machineId: m.inventory.machineId, hostname: m.inventory.hostname, reportedAt: m.inventory.reportedAt,
        receivedAt: new Date(m.receivedAtMs).toISOString(), ageMs: ageOf(m, t), stale: ageOf(m, t) > staleMs,
        alerted: Boolean(m.alertedAtMs), drill: m.inventory.drill === true,
        launchd: m.inventory.launchd, ports: m.inventory.ports, forwards: m.inventory.forwards, checks: m.inventory.checks,
        ...(m.inventory.loop ? { loop: m.inventory.loop } : {}),
        ...(m.inventory.releaseQueue ? { releaseQueue: m.inventory.releaseQueue } : {}),
        ...(m.inventory.previousReport ? { previousReport: m.inventory.previousReport } : {}),
      })).sort((a, b) => a.machineId.localeCompare(b.machineId)),
      alertLog: state.alertLog.slice(),
      staleMs,
    };
  }
  return { report, tick, view, file };
}
