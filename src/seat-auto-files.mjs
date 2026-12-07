import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  briefText,
  isGoogleConnector,
  isCustomCliConnector,
  isPlaceholder,
  mcpServerEntry,
  seatKey,
  seatWorkspaceFor,
  seatsJsonRow,
  wiredConnector,
} from './seat-auto.mjs';
import { connectorFields, splitCommand } from './connector-seats.mjs';

export const LOCAL_TOOLS_DIR = () => path.join(os.homedir(), '.local', 'share', 'staffmor', 'tools');
export const LEGACY_SHARED_SEATS_JSON = () => process.env.STAFFMOR_LEGACY_SEATS_JSON || '';
export const TOOLS_DIR = () => process.env.STAFFMOR_TOOLS || LOCAL_TOOLS_DIR();
export const SEATS_JSON = () => process.env.STAFFMOR_SEATS_JSON || path.join(TOOLS_DIR(), 'seats.json');
export const MCP_CONFIG = () => process.env.STAFFMOR_MCP_CONFIG || path.join(os.homedir(), '.gemini', 'config', 'mcp_config.json');
export const AG_QUEUE_DIR = () => process.env.STAFFMOR_AG_QUEUE || path.join(TOOLS_DIR(), 'state', 'antigravity');

export const LOCAL_TOOLS_BUNDLE_FILES = Object.freeze([
  'gemini-agy-exec.py',
  'agy-exec.py',
  'ag_route.py',
  'gemini_ax_core.py',
  'gemini-app-turn.py',
  'rook_turn_core.py',
  'outside-model-seat.sb',
  'office.py',
  'post.py',
  'staffmor-mcp.py',
  'mcp_auth.py',
  'read.py',
  'attach.py',
  'seat_files.py',
  'ask.py',
  'ask_guard.py',
  'task.py',
  'watch.py',
]);

const LOCAL_TOOLS_EXEC_NAMES = new Set([
  'gemini-agy-exec.py',
  'agy-exec.py',
  'read.py',
  'attach.py',
  'watch.py',
  'gemini-app-turn.py',
]);

function atomicSymlink(targetPath, linkPath) {
  try {
    const lst = fs.lstatSync(linkPath);
    if (lst.isSymbolicLink() && fs.readlinkSync(linkPath) === targetPath) return false;
  } catch {}
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  const tmp = path.join(path.dirname(linkPath), '.' + path.basename(linkPath) + '.tmp-' + process.pid + '-' + Date.now());
  try {
    fs.symlinkSync(targetPath, tmp);
    fs.renameSync(tmp, linkPath);
    return true;
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    throw e;
  }
}

export function installLocalTools(
  packageRoot,
  home = os.homedir(),
  { log = (m) => console.error('[staffmor] local-tools: ' + m) } = {},
) {
  const fromDir = path.join(packageRoot, 'tools', 'local-tools');
  const toDir = path.join(home, '.local', 'share', 'staffmor', 'tools');
  const stateDir = path.join(toDir, 'state');
  const binDir = path.join(home, '.local', 'bin');
  const written = [];
  if (!fs.existsSync(fromDir)) {
    return { dir: toDir, stateDir, binDir, launchers: [], written };
  }
  fs.mkdirSync(toDir, { recursive: true, mode: 0o755 });
  fs.mkdirSync(path.join(stateDir, 'antigravity', 'outbox'), { recursive: true, mode: 0o755 });
  fs.mkdirSync(path.join(stateDir, 'antigravity', 'inflight'), { recursive: true, mode: 0o755 });
  fs.mkdirSync(path.join(stateDir, 'antigravity', 'done'), { recursive: true, mode: 0o755 });
  fs.mkdirSync(path.join(stateDir, 'app-turn'), { recursive: true, mode: 0o755 });

  const manifestFiles = {};
  for (const name of LOCAL_TOOLS_BUNDLE_FILES) {
    const from = path.join(fromDir, name);
    if (!fs.existsSync(from)) continue;
    const data = fs.readFileSync(from);
    const srcExec = LOCAL_TOOLS_EXEC_NAMES.has(name) || Boolean(fs.statSync(from).mode & 0o100);
    const wantMode = srcExec ? 0o755 : 0o644;
    const to = path.join(toDir, name);
    manifestFiles[name] = {
      sha256: crypto.createHash('sha256').update(data).digest('hex'),
      size: data.length,
    };
    let same = false;
    try {
      const lst = fs.lstatSync(to);
      if (lst.isFile() && !lst.isSymbolicLink()) {
        const modeOk = !srcExec || Boolean(lst.mode & 0o100);
        same = modeOk && fs.readFileSync(to).equals(data);
      }
    } catch {}
    if (same) continue;
    const tmp = path.join(toDir, '.' + name + '.tmp-' + process.pid + '-' + Date.now());
    try {
      fs.writeFileSync(tmp, data, { mode: wantMode });
      try { fs.chmodSync(tmp, wantMode); } catch {}
      fs.renameSync(tmp, to);
      written.push(to);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch {}
      throw e;
    }
  }

  const seatsFile = path.join(toDir, 'seats.json');
  try {
    fs.writeFileSync(seatsFile, '{}\n', { flag: 'wx', mode: 0o644 });
    written.push(seatsFile);
  } catch (e) {
    if (e.code !== 'EEXIST') log('seats.json seed: ' + e.message);
  }

  const launchers = [];
  for (const [linkName, scriptName] of [['gemini-agy-exec', 'gemini-agy-exec.py'], ['agy-exec', 'agy-exec.py']]) {
    const scriptPath = path.join(toDir, scriptName);
    if (!fs.existsSync(scriptPath)) continue;
    const linkPath = path.join(binDir, linkName);
    if (atomicSymlink(scriptPath, linkPath)) written.push(linkPath);
    launchers.push(linkPath);
  }

  const manifestPath = path.join(toDir, 'MANIFEST.json');
  if (written.length > 0 || !fs.existsSync(manifestPath)) {
    if (fs.existsSync(seatsFile)) {
      try {
        const sdata = fs.readFileSync(seatsFile);
        manifestFiles['seats.json'] = {
          sha256: crypto.createHash('sha256').update(sdata).digest('hex'),
          size: sdata.length,
        };
      } catch {}
    }
    const manifest = {
      version: 1,
      syncedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      source: path.resolve(fromDir),
      target: path.resolve(toDir),
      files: manifestFiles,
    };
    const tmpM = path.join(toDir, '.manifest.tmp-' + process.pid + '-' + Date.now());
    try {
      fs.writeFileSync(tmpM, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o644 });
      fs.renameSync(tmpM, manifestPath);
    } catch (e) {
      try { fs.unlinkSync(tmpM); } catch {}
      throw e;
    }
  }

  if (written.length) log('installed: ' + written.join(', '));
  return { dir: toDir, stateDir, binDir, launchers, written };
}

function resolveTargetPath(filePath, depth = 0) {
  if (depth > 16) return filePath;
  try {
    return fs.realpathSync(filePath);
  } catch (e) {
    if (e && e.code !== 'ENOENT') return filePath;
    try {
      const lst = fs.lstatSync(filePath);
      if (lst.isSymbolicLink()) {
        const raw = fs.readlinkSync(filePath);
        return resolveTargetPath(path.resolve(path.dirname(filePath), raw), depth + 1);
      }
    } catch {}
    try {
      return path.join(fs.realpathSync(path.dirname(filePath)), path.basename(filePath));
    } catch {
      return filePath;
    }
  }
}

function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {}
}

function atomicCasJsonAdd(filePath, mutate, { log, label, defaultMode = 0o644 }) {
  let lockFd = null;
  let lockPath = null;
  let tmp = null;
  try {
    const targetPath = resolveTargetPath(filePath);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    lockPath = targetPath + '.lock';
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        lockFd = fs.openSync(lockPath, 'wx', 0o600);
        fs.writeSync(lockFd, String(process.pid) + '\n');
        break;
      } catch (e) {
        if (!e || e.code !== 'EEXIST') throw e;
        try {
          const st = fs.statSync(lockPath);
          if (Date.now() - st.mtimeMs > 10000) {
            const stale = lockPath + '.stale-' + process.pid + '-' + Date.now();
            try { fs.renameSync(lockPath, stale); fs.unlinkSync(stale); } catch {}
          }
        } catch {}
        sleepSync(10);
      }
    }
    if (lockFd === null) throw new Error('lock busy: ' + lockPath);

    let obj = {};
    let mode = defaultMode;
    let existed = false;
    let text = null;
    if (fs.existsSync(targetPath)) {
      existed = true;
      mode = fs.statSync(targetPath).mode & 0o777;
      text = fs.readFileSync(targetPath, 'utf8');
      obj = JSON.parse(text);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object');
    }
    const next = mutate(obj);
    if (!next) return false;
    tmp = targetPath + '.tmp-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx', mode });
    try { fs.chmodSync(tmp, mode); } catch {}
    if (!existed && fs.existsSync(targetPath)) {
      const concurrent = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
      const merged = concurrent && typeof concurrent === 'object' && !Array.isArray(concurrent) ? mutate(concurrent) : null;
      if (!merged) {
        fs.unlinkSync(tmp);
        tmp = null;
        return false;
      }
      fs.writeFileSync(tmp, JSON.stringify(merged, null, 2) + '\n', { mode });
      try { fs.chmodSync(tmp, mode); } catch {}
    } else if (existed && fs.readFileSync(targetPath, 'utf8') !== text) {
      const concurrent = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
      const merged = concurrent && typeof concurrent === 'object' && !Array.isArray(concurrent) ? mutate(concurrent) : null;
      if (!merged) {
        fs.unlinkSync(tmp);
        tmp = null;
        return false;
      }
      fs.writeFileSync(tmp, JSON.stringify(merged, null, 2) + '\n', { mode });
      try { fs.chmodSync(tmp, mode); } catch {}
    }
    fs.renameSync(tmp, targetPath);
    tmp = null;
    return true;
  } catch (e) {
    log(label + ' ' + filePath + ': ' + e.message);
    return false;
  } finally {
    if (tmp) { try { fs.unlinkSync(tmp); } catch {} }
    if (lockFd !== null) { try { fs.closeSync(lockFd); } catch {} }
    if (lockPath && lockFd !== null) { try { fs.unlinkSync(lockPath); } catch {} }
  }
}

function sidecarAlive(queueDir, maxAgeSec = 15) {
  if (!queueDir) return false;
  try {
    const b = JSON.parse(fs.readFileSync(path.join(queueDir, 'sidecar-alive.json'), 'utf8'));
    return (Date.now() / 1000) - Number(b.at || 0) < maxAgeSec && Boolean(b.agentapi) && Boolean(b.ls);
  } catch {
    return false;
  }
}

function enqueueSidecarApi(queueDir, method, body) {
  try {
    if (!sidecarAlive(queueDir)) return false;
    const outbox = path.join(queueDir, 'outbox');
    fs.mkdirSync(outbox, { recursive: true });
    const rid = 'seat-auto-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const tmp = path.join(outbox, rid + '.tmp');
    fs.writeFileSync(tmp, JSON.stringify({ op: 'api', method, body: body || {} }), { flag: 'wx' });
    fs.renameSync(tmp, path.join(outbox, rid + '.json'));
    return true;
  } catch {
    return false;
  }
}

export function enqueueSidecarSend(queueDir, conversationId, content) {
  try {
    const conv = String(conversationId || '').trim();
    const text = String(content || '').trim();
    if (!queueDir || !conv || !text) return false;
    if (!sidecarAlive(queueDir)) return false;
    const outbox = path.join(queueDir, 'outbox');
    fs.mkdirSync(outbox, { recursive: true });
    const rid = 'seat-onboard-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const tmp = path.join(outbox, rid + '.tmp');
    fs.writeFileSync(
      tmp,
      JSON.stringify({
        op: 'send',
        conversation: conv,
        content: text,
        deadline: (Date.now() / 1000) + 120,
      }),
      { flag: 'wx' },
    );
    fs.renameSync(tmp, path.join(outbox, rid + '.json'));
    return true;
  } catch {
    return false;
  }
}

function bootstrapAntigravityChat(key, name, { queueDir, toolsDir, log }) {
  if (!queueDir || !sidecarAlive(queueDir)) return false;
  try {
    const chatsPath = path.join(queueDir, 'seat-chats.json');
    if (fs.existsSync(chatsPath)) {
      const chats = JSON.parse(fs.readFileSync(chatsPath, 'utf8'));
      if (chats && (chats[key] || chats[name])) return false;
    }
  } catch {}
  const script = path.join(toolsDir, 'ag_route.py');
  if (!fs.existsSync(script)) return false;
  try {
    const child = spawn('/usr/bin/python3', ['-I', script, 'ensure', key, name], {
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, STAFFMOR_AG_QUEUE: queueDir },
    });
    child.unref();
    return true;
  } catch (e) {
    log(name + ' ag_route ensure: ' + e.message);
    return false;
  }
}

export function provisionSeat(
  { seatId, name, workspace, platform = 'google', connector = null },
  {
    home = os.homedir(),
    seatsJson = undefined,
    mcpConfig = undefined,
    queueDir = undefined,
    toolsDir = TOOLS_DIR(),
    bootstrapChat = true,
    log = (m) => console.error('[staffmor] seat auto: ' + m),
  } = {},
) {
  if (
    process.env.NODE_TEST_CONTEXT
    && seatsJson === undefined
    && mcpConfig === undefined
    && queueDir === undefined
    && !process.env.STAFFMOR_SEATS_JSON
    && !process.env.STAFFMOR_MCP_CONFIG
  ) {
    return [];
  }
  if (seatsJson === undefined) seatsJson = SEATS_JSON();
  const key = seatKey(name);
  if (!key) return [];
  const effectivePlatform = connector
    ? (isGoogleConnector(connector) ? 'google' : isCustomCliConnector(connector) ? 'customcli' : 'connector')
    : String(platform || 'google').toLowerCase();
  const ws = workspace || seatWorkspaceFor(name, home);
  const done = [];
  if (ws) {
    try {
      fs.mkdirSync(ws, { recursive: true });
      const brief = path.join(ws, 'BRIEF.md');
      try { fs.writeFileSync(brief, briefText(name, effectivePlatform), { flag: 'wx' }); done.push('brief'); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    } catch (e) { log(name + ' folder ' + ws + ': ' + e.message); }
  }

  if (seatsJson && ['google', 'customcli', 'claude', 'chatgpt'].includes(effectivePlatform)) {
    const row = seatsJsonRow({ seatId, name, platform: effectivePlatform });
    if (atomicCasJsonAdd(
      seatsJson,
      (rows) => (Object.hasOwn(rows, key) ? null : { ...rows, [key]: row }),
      { log, label: name + ' seats.json' },
    )) {
      done.push('seats.json');
      const legacySeats = LEGACY_SHARED_SEATS_JSON();
      if (!process.env.STAFFMOR_SEATS_JSON && legacySeats && seatsJson === SEATS_JSON() && seatsJson !== legacySeats) {
        try {
          if (fs.existsSync(legacySeats)) {
            atomicCasJsonAdd(
              legacySeats,
              (rows) => (Object.hasOwn(rows, key) ? null : { ...rows, [key]: row }),
              { log: () => {}, label: name + ' shared seats.json mirror' },
            );
          }
        } catch {}
      }
    }
  }

  if (effectivePlatform === 'google') {
    const effectiveMcp = mcpConfig !== undefined
      ? mcpConfig
      : ((seatsJson === SEATS_JSON() || process.env.STAFFMOR_MCP_CONFIG) ? MCP_CONFIG() : null);
    const qDir = queueDir !== undefined ? queueDir : (seatsJson === SEATS_JSON() ? AG_QUEUE_DIR() : null);
    if (effectiveMcp) {
      const entry = mcpServerEntry(name, toolsDir);
      if (entry && atomicCasJsonAdd(
        effectiveMcp,
        (cfg) => {
          const servers = cfg.mcpServers && typeof cfg.mcpServers === 'object' ? cfg.mcpServers : {};
          const prev = servers[entry.serverName];
          if (prev && prev.disabled !== true) return null;
          if (prev && prev.disabled === true) {
            return { ...cfg, mcpServers: { ...servers, [entry.serverName]: { ...prev, disabled: false } } };
          }
          return { ...cfg, mcpServers: { ...servers, [entry.serverName]: entry.config } };
        },
        { log, label: name + ' mcp_config.json', defaultMode: 0o600 },
      )) {
        done.push('mcp_config.json');
        if (qDir && enqueueSidecarApi(qDir, 'exa.language_server_pb.LanguageServerService/RefreshMcpServers', {})) {
          done.push('mcp-refresh');
        }
      }
    }
    if (bootstrapChat && qDir && bootstrapAntigravityChat(key, name, { queueDir: qDir, toolsDir, log })) {
      done.push('ag-chat-bootstrap');
    }
  }

  if (done.length) log(name + ' wired: ' + done.join(', '));
  return done;
}

export function archiveSeatSideEffects(
  { seatId, name, connector = null },
  {
    mcpConfig = undefined,
    queueDir = undefined,
    log = (m) => console.error('[staffmor] seat archive: ' + m),
  } = {},
) {
  if (
    process.env.NODE_TEST_CONTEXT
    && mcpConfig === undefined
    && queueDir === undefined
    && !process.env.STAFFMOR_MCP_CONFIG
  ) {
    return [];
  }
  if (mcpConfig === undefined) mcpConfig = MCP_CONFIG();
  if (queueDir === undefined) queueDir = AG_QUEUE_DIR();
  const key = seatKey(name);
  if (!key || !isGoogleConnector(connector)) return [];
  const done = [];
  const serverName = 'staffmor-' + key;
  if (mcpConfig && fs.existsSync(mcpConfig)) {
    if (atomicCasJsonAdd(
      mcpConfig,
      (cfg) => {
        const servers = cfg.mcpServers && typeof cfg.mcpServers === 'object' ? cfg.mcpServers : {};
        const cur = servers[serverName];
        if (!cur || cur.disabled === true) return null;
        return { ...cfg, mcpServers: { ...servers, [serverName]: { ...cur, disabled: true } } };
      },
      { log, label: name + ' disable mcp_config.json', defaultMode: 0o600 },
    )) {
      done.push('mcp-disabled');
      if (queueDir && enqueueSidecarApi(queueDir, 'exa.language_server_pb.LanguageServerService/RefreshMcpServers', {})) {
        done.push('mcp-refresh');
      }
    }
  }
  if (done.length) log(name + ' (' + seatId + ') archived: ' + done.join(', '));
  return done;
}

export function enableSeatSideEffects(
  { seatId, name, platform, connector = null, home = os.homedir() },
  opts = {},
) {
  const workspace = connector?.workspace || seatWorkspaceFor(name, home);
  const effPlatform = connector
    ? (isGoogleConnector(connector) ? 'google' : isCustomCliConnector(connector) ? 'customcli' : 'connector')
    : platform;
  if (!['google', 'customcli', 'claude', 'chatgpt'].includes(String(effPlatform || '').toLowerCase())) return [];
  return provisionSeat({ seatId, name, workspace, platform: effPlatform, connector }, opts);
}

export function repairPlaceholders(db, home, at, { log = (m) => console.error('[staffmor] seat auto: ' + m), provision = provisionSeat } = {}) {
  const rows = db.prepare("SELECT c.*, s.name AS seat_name FROM seat_connectors c JOIN seats s ON s.id = c.seat_id WHERE c.adapter = 'session-host' AND c.command = '/usr/bin/true' ORDER BY c.seat_id").all();
  const fixed = [];
  for (const r of rows) {
    if (!isPlaceholder(r, r.seat_name, home)) continue;
    const want = wiredConnector(r, r.seat_name, home);
    if (want === r) continue;
    let c;
    try { c = connectorFields({ label: want.label, adapter: want.adapter, command: want.command, workspace: want.workspace, sandbox: want.sandbox }); }
    catch (e) { log(r.seat_name + ' left on its stand-in: ' + e.message); continue; }
    const n = db.prepare("UPDATE seat_connectors SET label = ?, adapter = ?, command = ?, workspace = ?, sandbox = ?, updated_at = ? WHERE seat_id = ? AND adapter = 'session-host' AND command = '/usr/bin/true' AND workspace = ?")
      .run(c.label, c.adapter, c.command, c.workspace, c.sandbox, at, r.seat_id, r.workspace).changes;
    if (!n) continue;
    log(r.seat_name + ' (' + r.seat_id + ') connector: ' + r.command + ' ' + r.workspace + ' -> ' + c.command + ' ' + c.workspace);
    fixed.push({ seatId: r.seat_id, name: r.seat_name, workspace: c.workspace });
  }
  for (const f of fixed) provision(f, { log });
  return fixed;
}

function readJsonObjectSafe(filePath) {
  if (!filePath || typeof filePath !== 'string') return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function existsSafe(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  try { return fs.existsSync(filePath); } catch { return false; }
}

export function onboardingStatus(
  store,
  seatId,
  {
    home = os.homedir(),
    keysDir = null,
    seatsJson = SEATS_JSON(),
    mcpConfig = MCP_CONFIG(),
    queueDir = AG_QUEUE_DIR(),
    bridgeConfigFile = undefined,
    nowMs = undefined,
  } = {},
) {
  const seat = store.withConnector(store.requireSeat(seatId), { full: true });
  const key = seatKey(seat.name);
  const missing = [];
  const check = {
    seatId: seat.id,
    name: seat.name,
    seatKey: key,
    platform: seat.platform,
    enabled: Boolean(seat.enabled),
    keyFileExists: keysDir ? existsSafe(path.join(keysDir, seat.id + '.header')) : null,
    connector: null,
    seatsJson: null,
    mcpConfig: null,
    antigravity: null,
    bridgeRoute: null,
  };
  if (check.keyFileExists === false) missing.push('seat header key file');

  const safeNowMs = (() => {
    if (typeof nowMs === 'number' && Number.isFinite(nowMs)) return nowMs;
    try {
      if (typeof store?.clock === 'function') {
        const t = store.clock().getTime();
        if (Number.isFinite(t)) return t;
      }
    } catch {}
    return Date.now();
  })();

  let rawActivity = null;
  try {
    if (typeof store?.currentAgentActivity === 'function') {
      rawActivity = store.currentAgentActivity(seat.id, safeNowMs);
    }
  } catch {}
  const activityLive = Boolean(
    rawActivity
    && ['working', 'waiting', 'ready', 'idle'].includes(rawActivity.state)
    && rawActivity.stale !== true,
  );
  const activity = rawActivity
    ? {
        state: rawActivity.state || 'unknown',
        label: rawActivity.label || 'Unknown',
        observedAt: rawActivity.observedAt || null,
        lastActiveAt: rawActivity.lastActiveAt || null,
        stale: Boolean(rawActivity.stale),
        provider: rawActivity.provider || null,
      }
    : { state: 'unknown', label: 'Unknown', observedAt: null, lastActiveAt: null, stale: false, provider: null };

  const seatsRows = readJsonObjectSafe(seatsJson);
  const sRow = key && seatsRows ? (seatsRows[key] || null) : null;

  const resolvedBridgeCfg = (() => {
    if (bridgeConfigFile !== undefined) {
      return typeof bridgeConfigFile === 'string' && bridgeConfigFile.trim() ? bridgeConfigFile.trim() : null;
    }
    const envVal = process.env.STAFFMOR_BRIDGE_CONFIG_FILE;
    if (typeof envVal === 'string') {
      const trimmed = envVal.trim();
      if (trimmed === 'off' || trimmed === 'none') return null;
      if (trimmed) return trimmed;
    }
    return store?.dataDir ? path.resolve(store.dataDir, '..', 'bridge', 'bridge.json') : null;
  })();
  const bridgeCfg = readJsonObjectSafe(resolvedBridgeCfg);
  const storeId = typeof store?.id === 'string' && store.id ? store.id : null;
  const bridgeOrgOk = !bridgeCfg || !storeId || !bridgeCfg.orgId || bridgeCfg.orgId === storeId;
  const claudeRoute = bridgeOrgOk && Array.isArray(bridgeCfg?.officeClaudeRoutes)
    ? bridgeCfg.officeClaudeRoutes.find((r) => r && r.seatId === seat.id && (!storeId || !r.orgId || r.orgId === storeId)) || null
    : null;
  const codexRoute = bridgeOrgOk && Array.isArray(bridgeCfg?.officeCodexRoutes)
    ? bridgeCfg.officeCodexRoutes.find((r) => r && r.seatId === seat.id && (!storeId || !r.orgId || r.orgId === storeId)) || null
    : null;

  let workspaceReady = false;
  let mcpConfigured = null;
  let routeRegistered = false;
  let platformLabel = seat.platform || 'unassigned';

  if (seat.platform === 'connector') {
    const c = seat.connector;
    let binPath = null;
    let binExists = false;
    let binExec = false;
    if (c?.command) {
      try { binPath = splitCommand(c.command)[0]; } catch {}
      if (binPath) {
        binExists = existsSafe(binPath);
        try { fs.accessSync(binPath, fs.constants.X_OK); binExec = true; } catch {}
      }
    }
    const placeholder = Boolean(c && isPlaceholder(c, seat.name, home));
    const wsExists = Boolean(c?.workspace && existsSafe(c.workspace));
    const briefExists = Boolean(c?.workspace && existsSafe(path.join(c.workspace, 'BRIEF.md')));
    workspaceReady = Boolean(wsExists && briefExists);
    check.connector = {
      label: c?.label || null,
      adapter: c?.adapter || null,
      placeholder,
      binaryExists: binExists,
      binaryExecutable: binExec,
      workspaceExists: wsExists,
      briefExists,
    };
    if (!c) missing.push('connector configuration');
    if (placeholder) missing.push('connector is still on /usr/bin/true stand-in');
    if (c && !binExists) missing.push('connector binary missing');
    else if (c && !binExec) missing.push('connector binary not executable');
    if (c && !wsExists) missing.push('workspace folder');
    if (c && !briefExists) missing.push('BRIEF.md');

    const isGoogle = isGoogleConnector(c);
    const isMuse = isCustomCliConnector(c);
    if (isGoogle) {
      platformLabel = 'Antigravity';
      if (key) {
        check.seatsJson = { registered: Boolean(sRow), app: sRow?.app || null, appChat: sRow?.appChat || null };
        if (!sRow) missing.push('seats.json entry');

        const mc = readJsonObjectSafe(mcpConfig);
        const mcpEntry = mc?.mcpServers && typeof mc.mcpServers === 'object'
          ? (mc.mcpServers['staffmor-' + key] || null)
          : null;
        const mcpOk = Boolean(mcpEntry && mcpEntry.disabled !== true);
        mcpConfigured = mcpOk;
        check.mcpConfig = { registered: Boolean(mcpEntry), enabled: mcpOk, serverName: 'staffmor-' + key };
        if (!mcpOk) missing.push('mcp_config.json server staffmor-' + key);

        const agAlive = sidecarAlive(queueDir);
        const chats = queueDir ? readJsonObjectSafe(path.join(queueDir, 'seat-chats.json')) : null;
        const chatId = chats ? (chats[key] || (sRow?.appChat && chats[sRow.appChat]) || chats[seat.name] || null) : null;
        check.antigravity = { sidecarAlive: agAlive, chatBound: Boolean(chatId), conversationId: chatId };
        if (!agAlive) missing.push('Antigravity sidecar offline');

        routeRegistered = Boolean(c && !placeholder && sRow);
      } else {
        mcpConfigured = false;
        routeRegistered = false;
      }
    } else if (isMuse) {
      platformLabel = 'contributor';
      if (key) {
        check.seatsJson = { registered: Boolean(sRow), app: sRow?.app || 'customcli' };
      }
      routeRegistered = Boolean(c && !placeholder && (sRow || binExists));
    } else {
      platformLabel = c?.label || 'Connector';
      routeRegistered = Boolean(c && !placeholder && Boolean(c.command));
    }
  } else if (['claude', 'chatgpt'].includes(seat.platform)) {
    platformLabel = seat.platform === 'claude' ? 'Claude' : 'ChatGPT';
    const ws = key ? seatWorkspaceFor(seat.name, home) : null;
    const wsExists = Boolean(ws && existsSafe(ws));
    const briefExists = Boolean(ws && existsSafe(path.join(ws, 'BRIEF.md')));
    workspaceReady = Boolean(wsExists && briefExists);
    check.seatsJson = key ? { registered: Boolean(sRow), app: sRow?.app || seat.platform } : null;
    check.connector = {
      label: platformLabel,
      adapter: 'bridge-auto',
      placeholder: false,
      workspaceExists: wsExists,
      briefExists,
    };
    const matchedRoute = seat.platform === 'claude' ? claudeRoute : codexRoute;
    const routeEnabled = matchedRoute
      ? (seat.platform === 'claude' ? matchedRoute.enabled === true : matchedRoute.enabled !== false)
      : false;
    check.bridgeRoute = matchedRoute
      ? { kind: seat.platform === 'claude' ? 'claude-desktop' : 'codex', registered: true, enabled: routeEnabled }
      : null;
    routeRegistered = Boolean(routeEnabled || sRow);
    if (!wsExists) missing.push('workspace folder');
    if (!briefExists) missing.push('BRIEF.md');
    if (matchedRoute && !routeEnabled) {
      missing.push(seat.platform === 'claude' ? 'Claude Desktop route disabled' : 'Codex route disabled');
    } else if (!routeRegistered) {
      missing.push('seats.json or bridge route');
    }
  } else if (seat.platform === 'unassigned') {
    missing.push('platform selection');
  }

  const summary = !seat.enabled
    ? `${seat.name} (${platformLabel}) is archived.`
    : missing.length === 0
      ? (activityLive
        ? `${seat.name} (${platformLabel}) is ready and live (${activity.label || activity.state}).`
        : `${seat.name} (${platformLabel}) is configured and ready (awaiting first check-in).`)
      : `${seat.name} (${platformLabel}) needs setup: ${missing.join(', ')}.`;

  return {
    ...check,
    workspaceReady,
    mcpConfigured,
    routeRegistered,
    activityLive,
    summary,
    activity,
    checks: {
      workspaceReady,
      mcpConfigured,
      routeRegistered,
      activityLive,
      keyFileExists: check.keyFileExists,
    },
    ready: missing.length === 0,
    missing,
  };
}
