import os from 'node:os';
import path from 'node:path';

export function seatKey(name) {
  const k = String(name ?? '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(k) ? k : null;
}

const GOOGLE_APP_RE = /^(google|gemini|antigravity|google\s*\/\s*antigravity|google\s+antigravity)$/i;
const CUSTOM_CLI_APP_RE = /^customcli$/i;

export function isGoogleConnector(c) {
  return Boolean(c && typeof c === 'object' && GOOGLE_APP_RE.test(String(c.label || '').trim()));
}

export function isCustomCliConnector(c) {
  return Boolean(c && typeof c === 'object' && CUSTOM_CLI_APP_RE.test(String(c.label || '').trim()));
}

export function localToolsDir(home) {
  if (typeof home !== 'string' || !home.startsWith('/')) return null;
  return home + '/.local/share/staffmor/tools';
}

export function geminiExecPath(home) {
  if (typeof home !== 'string' || !home.startsWith('/')) return null;
  return home + '/.local/bin/gemini-agy-exec';
}

export function agyExecPath(home) {
  if (typeof home !== 'string' || !home.startsWith('/')) return null;
  return home + '/.local/bin/agy-exec';
}

export function seatWorkspaceFor(name, home) {
  const key = seatKey(name);
  if (!key || typeof home !== 'string' || !home.startsWith('/')) return null;
  return home + '/.local/share/staffmor/agents/' + key;
}

export function seatConnectorFor({ app, name, home }) {
  const key = seatKey(name);
  if (!key || typeof home !== 'string' || !home.startsWith('/')) return null;
  const label = String(app ?? '').trim();
  if (GOOGLE_APP_RE.test(label)) {
    return {
      label: 'Google',
      adapter: 'exec',
      command: home + '/.local/bin/gemini-agy-exec @session ' + key,
      workspace: home + '/.local/share/staffmor/agents/' + key,
      sandbox: 'workspace-write',
    };
  }
  if (CUSTOM_CLI_APP_RE.test(label)) {
    return {
      label: 'contributor',
      adapter: 'session-host',
      command: home + '/.local/bin/customcli',
      workspace: home + '/.local/share/staffmor/agents/' + key,
      sandbox: 'workspace-write',
    };
  }
  return null;
}

export function isPlaceholder(c, name, home) {
  const key = seatKey(name);
  return Boolean(c && key && c.adapter === 'session-host' && String(c.command).trim() === '/usr/bin/true' && c.workspace === home + '/Staffmor Seats/' + key);
}

export function isZeroFieldConnector(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return false;
  const hasCmd = typeof c.command === 'string' && c.command.trim().length > 0;
  const hasWs = typeof c.workspace === 'string' && c.workspace.trim().length > 0;
  return Boolean(typeof c.label === 'string' && c.label.trim() && !hasCmd && !hasWs);
}

export function wiredConnector(c, name, home) {
  if (!isPlaceholder(c, name, home) && !isZeroFieldConnector(c)) return c;
  const row = seatConnectorFor({ app: c.label, name, home });
  return row ? { ...row, sandbox: c.sandbox ?? row.sandbox } : c;
}

export function seatsJsonRow({ seatId, name, platform = 'google' }) {
  const key = seatKey(name);
  const p = String(platform || 'google').toLowerCase();
  if (p === 'claude') {
    return { seat: seatId, name, ua: name + ' seat', worker: name + ' (Claude Code)', prefix: key, claims: [] };
  }
  if (p === 'chatgpt' || p === 'codex') {
    return { seat: seatId, name, ua: name + ' seat', worker: name + ' (Codex / ChatGPT)', prefix: key, claims: [] };
  }
  if (p === 'customcli') {
    return { seat: seatId, name, ua: name + ' seat', worker: name + ' (contributor)', prefix: key, claims: [], app: 'customcli' };
  }
  return { seat: seatId, name, ua: name + ' seat', worker: name + ' (Antigravity desktop on the mini)', prefix: key, claims: [], appChat: name, app: 'antigravity' };
}

export function mcpServerEntry(name, toolsDir = path.join(os.homedir(), '.local', 'share', 'staffmor', 'tools')) {
  const key = seatKey(name);
  if (!key) return null;
  return {
    serverName: 'staffmor-' + key,
    config: {
      command: '/usr/bin/python3',
      args: ['-I', path.join(toolsDir, 'staffmor-mcp.py')],
      disabled: false,
      env: {
        STAFFMOR_SEAT: key,
        STAFFMOR_TOOL_PREFIX: key,
        STAFFMOR_TOOL_SET: 'basic',
      },
    },
  };
}

export function briefText(name, platform = 'google') {
  const key = seatKey(name);
  const p = String(platform || 'google').toLowerCase();
  if (p === 'google' || p === 'antigravity') {
    return '# Staffmor: you are the seat ' + name + '. Your tools are the ' + key + '_* ones: ' + key + '_inbox (call it at the start of every turn), ' + key + '_read, ' + key + '_post (works in direct Antigravity chats too — pass channel="#lab", "#general", "dm", or replyTo="msg_..."; never ask the owner to copy-paste into Staffmor), ' + key + '_ask (submit decisions that actually need a human to For You with title + Default:), and file_read / file_grep / file_write. Other seats\' tools are theirs; never use them.\n\n'
      + '# ' + name + '\n- Post results and handoffs directly on Staffmor; never ask the owner to paste for you. The team rules page is ~/.claude/CLAUDE.md; read it once.\n';
  }
  return '# Staffmor: you are ' + name + ' (' + p + ').\n'
    + '- Post results and questions on Staffmor (reply in the thread you were tagged in).\n'
    + '- Your workspace folder is ~/.local/share/staffmor/agents/' + key + '.\n'
    + '- The team rules page is ~/.claude/CLAUDE.md; read it once.\n';
}
