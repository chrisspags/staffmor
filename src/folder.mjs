import {SETUP_JOURNEY} from '../public/setup-journey.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { releaseReceipt, RELEASE_RECEIPT } from './release-check.mjs';
import { LOCAL_TOOLS_BUNDLE_FILES } from './seat-auto-files.mjs';

export const MANIFEST = 'staffmor.json';
export const MARKER = '.staffmor-setup';
const WORKSPACE_FORMAT = 'staffmor.workspace';
const IGNORABLE = new Set(['.DS_Store', '.localized', 'Thumbs.db', 'desktop.ini', '.git']);

export function inspectFolder(dir) {
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch (e) {
    if (e.code === 'ENOENT') return { state: 'missing', entries: [] };
    throw e;
  }
  if (!stat.isDirectory()) return { state: 'not-a-folder', entries: [] };
  const entries = fs.readdirSync(dir).filter((e) => !IGNORABLE.has(e));
  if (entries.includes(MANIFEST)) return { state: 'workspace', entries };
  if (entries.includes(MARKER)) return { state: 'in-progress', entries };
  if (entries.length === 0) return { state: 'empty', entries };
  return { state: 'occupied', entries };
}

export function chooseSubfolder(dir) {
  for (let i = 1; i <= 50; i++) {
    const candidate = path.join(dir, i === 1 ? 'staffmor' : 'staffmor-' + i);
    const { state } = inspectFolder(candidate);
    if (state === 'missing' || state === 'empty' || state === 'workspace' || state === 'in-progress') return candidate;
  }
  throw new Error('Could not find a free subfolder name inside ' + dir + '.');
}

function writeAtomic(file, text, mode = 0o644) {
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + process.pid + '.tmp');
  const fd = fs.openSync(tmp, 'w', mode);
  try {
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

export function readManifest(dir) {
  const m = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8'));
  if (!m || m.format !== WORKSPACE_FORMAT || m.version !== 1 || typeof m.orgId !== 'string' || typeof m.workspaceId !== 'string') {
    throw new Error(path.join(dir, MANIFEST) + ' is not a Staffmor workspace file this version understands.');
  }
  return m;
}

export function writeManifest(dir, manifest) {
  writeAtomic(path.join(dir, MANIFEST), JSON.stringify({ format: WORKSPACE_FORMAT, version: 1, ...manifest }, null, 2) + '\n');
}

export function writeMarker(dir) {
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, MARKER), JSON.stringify({ startedAt: new Date().toISOString(), pid: process.pid }) + '\n');
}

export function clearMarker(dir) {
  fs.rmSync(path.join(dir, MARKER), { force: true });
}

export function appFiles(packageRoot) {
  const list = ['server.mjs', 'setup.mjs', 'package.json', 'src/file-parser.py', 'src/catalog/runtime/catalog.json', 'src/catalog/runtime/customer-catalog.json', 'public/agent-catalog.json'];
  for (const name of ['notice-bridge.mjs', 'exec-binary-watch.mjs', 'codex-owned.mjs', 'codex-app-server.mjs', 'owned-registry.mjs', 'owned-context-runtime.mjs', 'current-task-packet.mjs', 'focused-context-reader.mjs', 'owned-context-client.mjs', 'coordination.mjs', 'agent-stream-adapters.mjs', 'native-public-producer.mjs', 'native-public-factory.mjs', 'send-recovery.mjs', 'thought-steps.mjs', 'claude-owned.mjs', 'claude-driver.mjs', 'claude-office-mcp.mjs', 'claude-windows.mjs', 'claude-windows-proof.mjs']) {
    if (fs.existsSync(path.join(packageRoot, 'tools', name))) list.push('tools/' + name);
  }
  for (const name of LOCAL_TOOLS_BUNDLE_FILES) {
    if (fs.existsSync(path.join(packageRoot, 'tools', 'local-tools', name))) list.push('tools/local-tools/' + name);
  }
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(packageRoot, rel), { withFileTypes: true })) {
      const file = rel + '/' + entry.name;
      if (entry.isDirectory()) walk(file);
      else if (/\.(mjs|js|css|html|png|webp|svg|ico|woff2|txt|webmanifest)$/.test(entry.name) || (rel === 'src/catalog/runtime/approved-profiles' && /^(bundle-pin|latest|index-[a-f0-9]{64})\.json$/.test(entry.name))) list.push(file);
    }
  };
  walk('src');
  walk('public');
  const lock = (rel) => {
    for (const entry of fs.readdirSync(path.join(packageRoot, rel), { withFileTypes: true })) {
      const file = rel + '/' + entry.name;
      if (entry.isDirectory()) lock(file);
      else list.push(file);
    }
  };
  if (fs.existsSync(path.join(packageRoot, 'native', 'StaffmorLock.app'))) lock('native/StaffmorLock.app');
  return list;
}

export function copyApp(packageRoot, workspaceDir) {
  const target = path.join(workspaceDir, 'app');
  if (path.resolve(packageRoot) === path.resolve(target)) return 0;
  const files = appFiles(packageRoot);
  const receipt = releaseReceipt(packageRoot, files);
  let written = 0;
  for (const rel of files) {
    const from = path.join(packageRoot, rel);
    const to = path.join(target, rel);
    const data = fs.readFileSync(from);
    let same = false;
    try {
      same = fs.readFileSync(to).equals(data);
    } catch {
    }
    if (same) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, data);
    fs.chmodSync(to, fs.statSync(from).mode & 0o111 ? 0o755 : 0o644);
    written++;
  }
  if (receipt) writeAtomic(path.join(target, RELEASE_RECEIPT), JSON.stringify(receipt) + '\n');
  else fs.rmSync(path.join(target, RELEASE_RECEIPT), { force: true });
  return written;
}

const NODE_FINDER = `find_staffmor_node() {
  candidates=()
  [ -n "\${STAFFMOR_NODE:-}" ] && candidates+=("$STAFFMOR_NODE")
  command -v node >/dev/null 2>&1 && candidates+=("$(command -v node)")
  candidates+=(/opt/homebrew/bin/node /usr/local/bin/node "$HOME/.volta/bin/node")
  while IFS= read -r found; do candidates+=("$found"); done < <(ls -1d "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.cache/*/*/dependencies/node/bin/node 2>/dev/null | sort -r)
  for bin in "\${candidates[@]}"; do
    [ -x "$bin" ] || continue
    if "$bin" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>24||(a===24&&b>=19)?0:1)' 2>/dev/null; then
      printf '%s\\n' "$bin"
      return 0
    fi
  done
  return 1
}
while true; do
  if ! bin="$(find_staffmor_node)"; then
    echo "Staffmor needs Node.js 24.19 or newer. Install it from https://nodejs.org, then run ./start.sh again." >&2
    exit 1
  fi
  rc=0
  "$bin" app/setup.mjs . "$@" || rc=$?
  # 1126EPERM: EX_TEMPFAIL (75) requests a clean respawn onto the newly updated live Node binary.
  [ "$rc" -eq 75 ] || exit "$rc"
  echo "Staffmor: Node runtime updated; restarting cleanly on live binary..." >&2
  sleep 1
done`;

const WINDOWS_START = [
  '@echo off',
  'rem Double-click to start this Staffmor workspace (Windows). Stop it with Ctrl+C or by closing this window.',
  'rem Nothing is installed and no background service is registered.',
  'setlocal',
  'cd /d "%~dp0"',
  'set "NODE="',
  'if defined STAFFMOR_NODE set "NODE=%STAFFMOR_NODE%"',
  'if not defined NODE for %%N in (node.exe) do set "NODE=%%~$PATH:N"',
  'if not defined NODE if exist "%ProgramFiles%\\nodejs\\node.exe" set "NODE=%ProgramFiles%\\nodejs\\node.exe"',
  'if not defined NODE goto missing',
  '"%NODE%" -e "const [a,b]=process.versions.node.split(\'.\').map(Number);process.exit(a>24||(a===24&&b>=19)?0:1)" || goto missing',
  '"%NODE%" app\\setup.mjs . %*',
  'exit /b %errorlevel%',
  ':missing',
  'echo Staffmor needs Node.js 24.19 or newer. Install it from https://nodejs.org, then double-click "Start Staffmor.cmd" again.',
  'pause',
  'exit /b 1',
].join('\r\n') + '\r\n';

export function writeLaunchers(workspaceDir, orgName) {
  const files = [
    ['start.sh', '#!/bin/bash\n# Starts this Staffmor workspace and prints its address. Stop it with Ctrl+C.\n# Nothing is installed and no background service is registered.\nset -euo pipefail\ncd -- "$(dirname -- "$0")"\n' + NODE_FINDER + '\n', 0o755],
    ['Start Staffmor.command', '#!/bin/bash\n# Double-click to start this Staffmor workspace (macOS).\ncd -- "$(dirname -- "$0")" && exec ./start.sh\n', 0o755],
    ['Start Staffmor.cmd', WINDOWS_START, 0o644],
    [
      'README.txt',
      'Staffmor workspace: ' + orgName + '\n\n' +
        'Start it:   double-click "Start Staffmor.command" (Mac) or "Start Staffmor.cmd" (Windows),\n' +
        '            or run ./start.sh in a terminal.\n' +
        '            It prints the address to open, for example http://127.0.0.1:4870/\n' +
        '            Only this computer can reach it.\n' +
        'Stop it:    press Ctrl+C in its terminal window, or close the window.\n' +
        'Your data:  the data/ folder. To back up the workspace, copy this whole folder while it is stopped.\n\n' +
        'Setup contract v' + SETUP_JOURNEY.version + ': ' + SETUP_JOURNEY.instructions + '\n' +
        'The supported automatic Codex path uses\n' +
        'your own signed-in AI account, after your office activation and explicit folder/network choice.\n' +
        'A connected worker is not a completed setup: send Staffmor an ordinary task and review its result.\n' +
        'For manual Claude Code or Codex work, open this same folder and say "Check Staffmor for work."\n' +
        'Automatic Claude/both-provider connection is not supplied by this package. STAFFMOR.md has the work instructions.\n' +
        '  Codex:        a ChatGPT account with Codex access. Free and Go desktop access depends on OpenAI\'s\n' +
        '                rollout; ChatGPT Plus is the paid starting option.\n' +
        '  Claude Code:  Claude Pro or higher. Claude Free does not include Claude Code.\n' +
        'Staffmor and your AI provider bill you separately, and your provider\'s usage limits still apply.\n' +
        'Plans: https://learn.chatgpt.com/docs/pricing and https://claude.com/pricing' + '\n',
      0o644,
    ],
  ];
  for (const [name, text, mode] of files) {
    const file = path.join(workspaceDir, name);
    if (fs.existsSync(file)) continue;
    writeAtomic(file, text, mode);
    fs.chmodSync(file, mode);
  }
}
