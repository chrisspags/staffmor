import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DESKTOP = /^local_[a-f0-9-]{36}$/;

export function desktopRoutes({ file = process.env.STAFFMOR_BRIDGE_FILE || '' } = {}) {
  if (!file) return new Map();
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const out = new Map();
    for (const r of Array.isArray(j && j.officeClaudeRoutes) ? j.officeClaudeRoutes : []) {
      if (r && typeof r.seatId === 'string' && DESKTOP.test(r.nativeDesktopId || '')) out.set(r.seatId, r.nativeDesktopId);
    }
    return out;
  } catch { return new Map(); }
}

export function desktopRunning({ routes, sessionsRoot = process.env.STAFFMOR_CLAUDE_SESSIONS || path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude-code-sessions') } = {}) {
  return (seatId) => {
    const desktopId = routes && routes.get(seatId);
    if (!desktopId) return null;
    try {
      for (const acct of fs.readdirSync(sessionsRoot)) for (const env of fs.readdirSync(path.join(sessionsRoot, acct))) {
        const file = path.join(sessionsRoot, acct, env, desktopId + '.json');
        if (!fs.existsSync(file)) continue;
        const j = JSON.parse(fs.readFileSync(file, 'utf8'));
        return {
          model: typeof j.model === 'string' ? j.model : null,
          effort: typeof j.effort === 'string' ? j.effort : null,
          sessionId: desktopId,
        };
      }
    } catch {   }
    return null;
  };
}
