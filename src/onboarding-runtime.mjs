import fs from 'node:fs';
import path from 'node:path';
import { spawn as spawnProcess } from 'node:child_process';
import { once } from 'node:events';
import { onboardingFiles, readOnboarding } from './onboarding.mjs';
import { RECYCLE_EXIT_CODE } from '../tools/exec-binary-watch.mjs';

const RAPID_RECYCLE_WINDOW_MS = 60_000;
const MAX_RAPID_RECYCLES = 5;

function writeLeasePid(lease, manifest, pid) {
  const tmp = lease + '.' + process.pid + '.tmp';
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, JSON.stringify({ workspaceId: manifest.workspaceId, orgId: manifest.orgId, pid: pid ?? null }));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, lease);
}

function startManagedProcess({ dir, manifest, leaseName, scriptPath, configPath, errorLogName, extraArgs = [], spawn = spawnProcess, execPath = process.execPath, recycleDelayMs = 250 }) {
  const files = onboardingFiles(dir);
  const lease = path.join(files.root, leaseName);
  if (fs.existsSync(lease)) {
    const prior = JSON.parse(fs.readFileSync(lease, 'utf8'));
    if (prior.workspaceId !== manifest.workspaceId || prior.orgId !== manifest.orgId) throw new Error('The connector lease belongs to another office.');
    if (!Number.isSafeInteger(prior.pid) || prior.pid <= 0) throw new Error('The previous connector startup is uncertain. Check its original process before reconnecting.');
    try { process.kill(prior.pid, 0); throw Object.assign(new Error('This office already has a connector process; no second one was started.'), { code: 'ONBOARDING_RUNNING' }); }
    catch (error) { if (error.code !== 'ESRCH') throw error; }
    fs.unlinkSync(lease);
  }
  const fd = fs.openSync(lease, 'wx', 0o600);
  fs.writeFileSync(fd, JSON.stringify({ workspaceId: manifest.workspaceId, orgId: manifest.orgId, pid: null })); fs.fsyncSync(fd);
  let currentChild = null;
  let errorFile = null;
  let released = false;
  let closed = false;
  let recycleTimer = null;
  const recycleTimes = [];

  const cleanup = () => {
    if (recycleTimer) { clearTimeout(recycleTimer); recycleTimer = null; }
    if (released) return;
    released = true;
    if (errorFile !== null) { try { fs.closeSync(errorFile); } catch {} errorFile = null; }
    fs.rmSync(lease, { force: true });
  };

  const launch = (isInitial) => {
    const child = spawn(execPath, [scriptPath, '--config', configPath, ...extraArgs], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
    currentChild = child;
    child.stderr?.on('data', (data) => { if (!released && errorFile !== null) { try { fs.writeSync(errorFile, data); } catch {} } });
    child.once('error', () => { if (child === currentChild && child.pid == null) cleanup(); });
    child.once('exit', (code, signal) => {
      if (child !== currentChild) return;
      if (!closed && !signal && code === RECYCLE_EXIT_CODE) {
        const now = Date.now();
        while (recycleTimes.length && now - recycleTimes[0] > RAPID_RECYCLE_WINDOW_MS) recycleTimes.shift();
        if (recycleTimes.length < MAX_RAPID_RECYCLES) {
          recycleTimes.push(now);
          recycleTimer = setTimeout(() => {
            recycleTimer = null;
            if (closed || released) return;
            try {
              const next = launch(false);
              writeLeasePid(lease, manifest, next.pid ?? null);
            } catch {
              cleanup();
            }
          }, Math.max(0, Number(recycleDelayMs) || 0));
          recycleTimer.unref?.();
          return;
        }
      }
      cleanup();
    });
    if (isInitial) {
      fs.ftruncateSync(fd);
      fs.writeSync(fd, JSON.stringify({ workspaceId: manifest.workspaceId, orgId: manifest.orgId, pid: child.pid ?? null }), 0, 'utf8');
      fs.fsyncSync(fd);
    }
    return child;
  };

  try {
    errorFile = fs.openSync(path.join(files.root, errorLogName), 'a', 0o600);
    launch(true);
    return {
      get child() { return currentChild; },
      async close() {
        closed = true;
        if (recycleTimer) { clearTimeout(recycleTimer); recycleTimer = null; cleanup(); return; }
        const active = currentChild;
        if (!active || active.exitCode !== null || active.signalCode !== null) { cleanup(); return; }
        const ended = once(active, 'exit').catch(() => {});
        active.kill('SIGTERM');
        const timer = setTimeout(() => active.kill('SIGKILL'), 5000); timer.unref();
        await ended; clearTimeout(timer);
        cleanup();
      },
    };
  } catch (error) {
    if (!currentChild) cleanup();
    throw error;
  } finally {
    fs.closeSync(fd);
  }
}

export function startOnboardingConnector({ dir, manifest, spawn = spawnProcess, execPath = process.execPath, recycleDelayMs = 250 }) {
  const files = onboardingFiles(dir), state = readOnboarding(dir, manifest);
  if (!state || !['connected', 'partial', 'ready'].includes(state.status)) return null;
  const hasCodex = fs.existsSync(files.config);
  const hasClaude = fs.existsSync(files.claudeConfig);
  if (!hasCodex && !hasClaude) return null;

  const codexProc = hasCodex
    ? startManagedProcess({
        dir,
        manifest,
        leaseName: 'runtime.json',
        scriptPath: path.join(dir, 'app', 'tools', 'notice-bridge.mjs'),
        configPath: files.config,
        errorLogName: 'runtime-errors.log',
        spawn,
        execPath,
        recycleDelayMs,
      })
    : null;

  let claudeProc = null;
  if (hasClaude) {
    try {
      claudeProc = startManagedProcess({
        dir,
        manifest,
        leaseName: 'claude-runtime.json',
        scriptPath: path.join(dir, 'app', 'tools', 'claude-owned.mjs'),
        configPath: files.claudeConfig,
        errorLogName: 'claude-runtime-errors.log',
        extraArgs: ['--parent', String(process.pid)],
        spawn,
        execPath,
        recycleDelayMs,
      });
    } catch (err) {
      if (codexProc) codexProc.close().catch(() => {});
      throw err;
    }
  }

  return {
    get child() { return codexProc ? codexProc.child : claudeProc?.child || null; },
    get claudeChild() { return claudeProc?.child || null; },
    get children() { return [codexProc?.child, claudeProc?.child].filter(Boolean); },
    async close() {
      await Promise.allSettled([codexProc?.close(), claudeProc?.close()]);
    },
  };
}
