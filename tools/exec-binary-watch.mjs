import fs from 'node:fs';

export const RECYCLE_EXIT_CODE = 75;
export const DEFAULT_CONFIRM_CHECKS = 2;
export const DEFAULT_MIN_CONFIRM_MS = 5000;

export function captureBootExec(execPath = process.execPath, statFn = fs.statSync) {
  if (typeof execPath !== 'string' || !execPath) return null;
  try {
    const st = statFn(execPath);
    if (!st || (typeof st.isFile === 'function' && !st.isFile())) return null;
    return {
      path: execPath,
      dev: st.dev,
      ino: st.ino,
      size: st.size,
      mtimeMs: st.mtimeMs,
    };
  } catch {
    return null;
  }
}

export function checkExecBinaryDrift(boot, currentStat, executable = true) {
  if (!boot) {
    return {
      drifted: false,
      ready: false,
      reason: 'no-boot-stat',
      path: null,
      oldIno: null,
      newIno: null,
    };
  }
  if (!currentStat) {
    return {
      drifted: true,
      ready: false,
      reason: 'missing',
      path: boot.path,
      oldIno: boot.ino,
      newIno: null,
    };
  }
  const isFile = typeof currentStat.isFile === 'function' ? currentStat.isFile() : true;
  const hasBytes = Number(currentStat.size) > 0;
  const changed = currentStat.dev !== boot.dev || currentStat.ino !== boot.ino;
  if (!changed) {
    return {
      drifted: false,
      ready: false,
      reason: 'unchanged',
      path: boot.path,
      oldIno: boot.ino,
      newIno: currentStat.ino,
    };
  }
  if (!isFile || !hasBytes || !executable) {
    return {
      drifted: true,
      ready: false,
      reason: 'not-executable',
      path: boot.path,
      oldIno: boot.ino,
      newIno: currentStat.ino ?? null,
    };
  }
  return {
    drifted: true,
    ready: true,
    reason: 'replaced',
    path: boot.path,
    oldIno: boot.ino,
    newIno: currentStat.ino,
    oldDev: boot.dev,
    newDev: currentStat.dev,
  };
}

export function isBridgeIdleForRecycle({
  exec = [],
  codex = [],
  codexInFlight = 0,
  handingSize = 0,
  besideRunning = false,
  ownedReleaseRunning = false,
  quietRepairRunning = false,
  activityPendingSize = 0,
  inFlightLedger = 0,
} = {}) {
  const busy = [];
  if (Array.isArray(exec) && exec.length > 0) busy.push(`exec=${exec.length}`);
  if (Array.isArray(codex) && codex.length > 0) busy.push(`codex=${codex.length}`);
  if (Number(codexInFlight) > 0) busy.push(`codexInFlight=${codexInFlight}`);
  if (Number(handingSize) > 0) busy.push(`handing=${handingSize}`);
  if (besideRunning) busy.push('beside');
  if (ownedReleaseRunning) busy.push('ownedRelease');
  if (quietRepairRunning) busy.push('quietRepair');
  if (Number(activityPendingSize) > 0) busy.push(`activity=${activityPendingSize}`);
  if (Number(inFlightLedger) > 0) busy.push(`inFlightLedger=${inFlightLedger}`);
  return { idle: busy.length === 0, busy };
}

export function isSupportIdleForRecycle({
  pumping = false,
  intakeTicking = false,
  intakeChecking = false,
  controllerInflight = 0,
  waitingDeliveries = 0,
} = {}) {
  const busy = [];
  if (pumping) busy.push('pumping');
  if (intakeTicking) busy.push('intakeTicking');
  if (intakeChecking) busy.push('intakeChecking');
  if (Number(controllerInflight) > 0) busy.push(`controllerInflight=${controllerInflight}`);
  if (Number(waitingDeliveries) > 0) busy.push(`waitingDeliveries=${waitingDeliveries}`);
  return { idle: busy.length === 0, busy };
}

function defaultIsExecutable(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function createExecBinaryWatcher({
  execPath = process.execPath,
  statFn = fs.statSync,
  isExecutableFn = defaultIsExecutable,
  now = Date.now,
  confirmChecks = DEFAULT_CONFIRM_CHECKS,
  minConfirmMs = DEFAULT_MIN_CONFIRM_MS,
} = {}) {
  const boot = captureBootExec(execPath, statFn);
  const neededChecks = Math.max(1, Number(confirmChecks) || 1);
  const neededMs = Math.max(0, Number(minConfirmMs) || 0);
  let stableKey = null;
  let stableCount = 0;
  let firstSeenAt = null;

  const reset = () => {
    stableKey = null;
    stableCount = 0;
    firstSeenAt = null;
  };

  return {
    boot,
    check(nowMs = now()) {
      if (!boot) {
        return {
          drifted: false,
          ready: false,
          reason: 'no-boot-stat',
          path: execPath || null,
          oldIno: null,
          newIno: null,
          shouldRecycle: false,
          confirmedChecks: 0,
          elapsedMs: 0,
        };
      }
      let cur = null;
      try {
        cur = statFn(boot.path);
      } catch {
        cur = null;
      }
      const executable = cur ? Boolean(isExecutableFn(boot.path)) : false;
      const status = checkExecBinaryDrift(boot, cur, executable);
      if (!status.drifted || !status.ready) {
        reset();
        return { ...status, shouldRecycle: false, confirmedChecks: 0, elapsedMs: 0 };
      }
      const key = `${cur.dev}:${cur.ino}:${cur.size}:${cur.mtimeMs}`;
      if (key !== stableKey) {
        stableKey = key;
        stableCount = 1;
        firstSeenAt = nowMs;
      } else {
        stableCount += 1;
      }
      const elapsedMs = Math.max(0, nowMs - firstSeenAt);
      const shouldRecycle = stableCount >= neededChecks && elapsedMs >= neededMs;
      return {
        ...status,
        shouldRecycle,
        confirmedChecks: stableCount,
        elapsedMs,
      };
    },
  };
}
