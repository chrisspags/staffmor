#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { fetchPinned, recheck, offeredNow } from './update-fetch.mjs';
import { downgradeOf } from './release-lineage.mjs';
import { updates } from './update-guard.mjs';
import { installedRelease } from './release-check.mjs';
import { officeLockHeld } from './app-switch.mjs';
import { identity, sameProcess, officeHolder } from './update-proc.mjs';
import { pressFiles, readJson, writeJson, runJournal, outcome, OPEN, launchLogged, bringBack } from './update-press.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const dir = path.resolve(arg('--dir') || '.');
const runId = arg('--run');
const F = pressFiles(dir);
const me = identity(process.pid);
const STOP_LIMIT_MS = 60 * 1000;
const UPDATE_LIMIT_MS = 25 * 60 * 1000;
const RECOVERY_LIMIT_MS = 10 * 60 * 1000;

let status = readJson(F.status) || {};
function set(patch) {
  status = { ...status, ...patch, run: runId, at: new Date().toISOString(), worker: me };
  writeJson(F.status, status);
}
const note = (line) => fs.appendFileSync(F.log, '[update ' + new Date().toISOString() + '] ' + line + '\n', { mode: 0o600 });
function finish(reason = null) {
  const run = readJson(F.run);
  const end = outcome(run, { receipt: installedRelease(path.join(dir, 'app')), journal: runJournal(dir, run), reason, recovery: status.recovery || null });
  note('ended: ' + end.state + ': ' + end.line);
  set({ state: end.state, line: end.line, reason, url: null });
}
const stoppedBefore = (why, running = true) => finish(why + (running ? '. Nothing was changed, and the office kept running' : '. Nothing was changed'));

const launch = (argv) => launchLogged(F.log, argv, { cwd: dir, env: childEnv() });
function childEnv() {
  const e = { ...process.env };
  delete e.STAFFMOR_UPDATE_TRIAL;
  return e;
}

async function main() {
  for (let i = 0; i < 50 && !(readJson(F.status)?.run === runId && readJson(F.status)?.worker?.pid === process.pid); i++) await sleep(100);
  status = readJson(F.status) || {};
  const run = readJson(F.run);
  if (status.run !== runId || status.worker?.pid !== process.pid || run?.id !== runId) return note('not named by the office; nothing done');
  set({ worker: me });
  const env = process.env;
  const notWanted = () => downgradeOf(run.to, { installed: run.from, history: updates(dir) });

  const older = notWanted();
  if (older) return stoppedBefore('Staffmor will not install that release: ' + older);
  set({ state: 'downloading' });
  note('step 1: download and check ' + run.to + ' (the office keeps running; nothing from the release runs)');
  let pin;
  try {
    pin = await fetchPinned({ name: run.to, env, onApproval: (url) => set({ state: 'approval', url }), say: (l) => note(l) });
  } catch (e) {
    return stoppedBefore(String(e.message).replace(/[.\s]+$/, ''));
  }
  set({ state: 'ready', url: null, pin });
  note('step 2: ready; waiting for the office to say go (its agents finished, or Update now)');

  for (;;) {
    const go = readJson(F.go);
    if (go?.run === runId) { note('go: ' + go.why); break; }
    if (!sameProcess(run.office)) return stoppedBefore('the office stopped or was restarted before the update began', false);
    await sleep(500);
  }

  try {
    const now = await offeredNow(env);
    if (now.name !== run.to) { note('the pointer names ' + now.name + ', not ' + run.to); return stoppedBefore('Staffmor now offers a different release than the one you were shown'); }
    recheck(pin, env);
  } catch (e) {
    return stoppedBefore(String(e.message).replace(/[.\s]+$/, ''));
  }
  const older2 = notWanted();
  if (older2) return stoppedBefore('Staffmor will not install that release: ' + older2);
  if (installedRelease(path.join(dir, 'app')) !== run.from) return stoppedBefore('this office no longer runs the version it ran when Update was pressed');
  const holder = officeHolder(dir);
  if (!holder || holder.pid !== run.office.pid || holder.birth !== run.office.birth) return stoppedBefore('the office is no longer the one Update was pressed in');

  set({ state: 'stopping' });
  const keeper = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'update-keeper.mjs'), '--dir', dir, '--run', runId], { cwd: dir, env: childEnv(), detached: true, stdio: 'ignore' });
  keeper.on('error', () => {});
  keeper.unref();
  let kept = null;
  for (let i = 0; i < 100 && !kept; i++) {
    const k = readJson(F.keeper);
    if (k?.run === runId && k.keeper?.pid === keeper.pid && sameProcess(k.keeper)) kept = k.keeper;
    else await sleep(100);
  }
  if (!kept) {
    try { keeper.kill('SIGKILL'); } catch {}
    return stoppedBefore('Staffmor could not start the helper that brings the office back if the update is cut off');
  }
  note('keeper ' + kept.pid + ' is watching; step 3: asking the office (process ' + run.office.pid + ') to stop');
  await sleep(2500);

  if (!sameProcess(run.office)) return stoppedBefore('the office was no longer the one Update was pressed in', false);
  try { process.kill(run.office.pid, 'SIGTERM'); } catch {}
  const until = Date.now() + STOP_LIMIT_MS;
  while (Date.now() < until && officeLockHeld(dir)) await sleep(100);
  if (officeLockHeld(dir)) return stoppedBefore('the office did not stop within a minute');
  while (Date.now() < until && sameProcess(run.office)) await sleep(100);
  set({ state: 'updating', stoppedAt: new Date().toISOString() });
  let changed = null;
  try { recheck(pin, env); } catch (e) { changed = e.message; }
  let ready = false, why = null;
  if (changed) {
    note('the release changed on disk after its last check (' + changed + '): nothing from it runs; bringing the office back');
    why = 'the downloaded update changed on this computer just before it was to be installed, so nothing from it was run. Your office was started again as it was';
  } else {
    note('step 4: ' + pin.folder + '/setup.mjs ' + dir + ' --update --no-open');
    const up = launch([path.join(pin.folder, 'setup.mjs'), dir, '--update', '--no-open']);
    set({ update: identity(up.child.pid) });
    const end = Date.now() + UPDATE_LIMIT_MS;
    while (Date.now() < end) {
      up.read();
      if (up.ready()) { ready = true; break; }
      if (up.exited()) { up.read(); break; }
      await sleep(250);
    }
    if (!ready) {
      note('the update did not open the office (' + (up.last() || 'no output') + ')');
      if (!up.exited() && officeLockHeld(dir)) {
        note('the update is still running past the worker\'s limit; the keeper stays with it');
        return set({ state: 'updating' });
      }
      why = up.last();
      if (/already running or changing this office|still updating this office|still putting this office back/.test(why || '')) why = 'another Staffmor was starting or changing this office at the same moment, so nothing was changed. Update again';
    }
  }
  if (!ready) {
    const back = await bringBack({ dir, run, pin: changed ? null : pin, env, log: F.log, note, until: Date.now() + RECOVERY_LIMIT_MS });
    note('bringing the office back: ' + (back.ok ? 'it answers' : 'gave up after ' + back.tries + ' tries' + (back.last ? ' (' + (back.last.signal || 'exit ' + back.last.code) + ': ' + (back.last.line || 'no output') + ')' : '')));
    if (!back.ok && back.last) set({ recovery: { ...back.last, tries: back.tries, by: 'worker' } });
  }
  for (let i = 0; i < 40 && OPEN.includes(runJournal(dir, run)?.state); i++) await sleep(250);
  finish(ready ? null : why || null);
}

main().catch((e) => {
  try { note('updater error: ' + ((e && e.stack) || e)); } catch {}
  try { finish('the updater stopped (' + (e && e.message) + ')'); } catch {}
});
