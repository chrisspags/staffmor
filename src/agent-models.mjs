import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ID = /^[a-z0-9][a-z0-9._:-]{0,99}$/;
export const CLAUDE_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
export const CUSTOM_CLI_EFFORTS = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']);

export const CLAUDE_FALLBACK = Object.freeze([
  { id: 'claude-fable-5-2', label: 'Fable 5.2' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5' },
]);
export const CUSTOM_CLI_FALLBACK = Object.freeze([{ id: 'custom-cli-default', label: 'Custom CLI' }]);
export const GEMINI_FALLBACK = Object.freeze([{ id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' }]);

const labelOf = (id) => {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  return m ? m[1][0].toUpperCase() + m[1].slice(1) + ' ' + m[2] + '.' + m[3] : id;
};
const byId = (a, b) => CLAUDE_FALLBACK.findIndex((x) => x.id === a.id) - CLAUDE_FALLBACK.findIndex((x) => x.id === b.id) || a.id.localeCompare(b.id);

const DEFAULT_CLAUDE_PRESETS = () => process.env.STAFFMOR_CLAUDE_PRESETS || path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'ccd-session-presets.json');
const DEFAULT_CLAUDE_SESSIONS = () => process.env.STAFFMOR_CLAUDE_SESSIONS || path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude-code-sessions');
const CLAUDE_MODELS_TTL_MS = 30000;
let kept = { key: null, at: 0, value: null };
let keptInflight = new Map();

function finalizeClaudeModels(found) {
  for (const m of CLAUDE_FALLBACK) if (!found.has(m.id)) found.set(m.id, { ...m });
  const models = [...found.values()].sort(byId);
  return models.length
    ? { models, source: 'the Claude app’s own model records', error: null }
    : { models: [...CLAUDE_FALLBACK], source: 'Staffmor’s built-in list (no Claude app records read)', error: null };
}

export function claudeModels({ presetsFile = DEFAULT_CLAUDE_PRESETS(), sessionsRoot = DEFAULT_CLAUDE_SESSIONS() } = {}) {
  const found = new Map();
  const take = (id) => { if (typeof id === 'string' && ID.test(id) && id.startsWith('claude-') && !found.has(id)) found.set(id, { id, label: labelOf(id) }); };
  try {
    const j = JSON.parse(fs.readFileSync(presetsFile, 'utf8'));
    for (const acct of Object.values(j && j.byAccount || {})) for (const p of acct && acct.presets || []) take(p && p.settings && p.settings.modelId);
  } catch {   }
  try {
    for (const acct of fs.readdirSync(sessionsRoot)) for (const env of fs.readdirSync(path.join(sessionsRoot, acct))) {
      const dir = path.join(sessionsRoot, acct, env);
      for (const f of fs.readdirSync(dir)) {
        if (!f.startsWith('local_') || !f.endsWith('.json')) continue;
        try { take(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).model); } catch {   }
      }
    }
  } catch {   }
  return finalizeClaudeModels(found);
}

export async function claudeModelsAsync({ presetsFile = DEFAULT_CLAUDE_PRESETS(), sessionsRoot = DEFAULT_CLAUDE_SESSIONS(), ttlMs = CLAUDE_MODELS_TTL_MS } = {}) {
  const cacheKey = presetsFile + '|' + sessionsRoot;
  const now = Date.now();
  if (kept.key === cacheKey && kept.value && now - kept.at < ttlMs) return kept.value;
  if (keptInflight.has(cacheKey)) return keptInflight.get(cacheKey);
  // Refresh membership and presets on every expiry. Keep only validated model IDs
  // and file identities from the last scan, never the session documents.
  const previous = kept.key === cacheKey ? kept.sessions : null;
  const sessions = new Map();
  const work = (async () => {
    const found = new Map();
    const take = (id) => { if (typeof id === 'string' && ID.test(id) && id.startsWith('claude-') && !found.has(id)) found.set(id, { id, label: labelOf(id) }); };
    try {
      const j = JSON.parse(await fsp.readFile(presetsFile, 'utf8'));
      for (const acct of Object.values(j && j.byAccount || {})) for (const p of acct && acct.presets || []) take(p && p.settings && p.settings.modelId);
    } catch {}
    try {
      const accts = await fsp.readdir(sessionsRoot);
      for (const acct of accts) {
        let envs; try { envs = await fsp.readdir(path.join(sessionsRoot, acct)); } catch { continue; }
        for (const env of envs) {
          const dir = path.join(sessionsRoot, acct, env);
          let files; try { files = await fsp.readdir(dir); } catch { continue; }
          const targets = files.filter((f) => f.startsWith('local_') && f.endsWith('.json'));
          // Limit simultaneous documents on the first scan of a large account.
          let next = 0;
          const scan = async () => {
            while (next < targets.length) {
              const file = path.join(dir, targets[next++]);
              const stat = await fsp.stat(file, { bigint: true }).catch(() => null);
              const stamp = stat && [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
              try {
                const old = previous?.get(file);
                const id = old?.stamp === stamp ? old.id : JSON.parse(await fsp.readFile(file, 'utf8')).model;
                if (typeof id !== 'string' || !ID.test(id) || !id.startsWith('claude-')) continue;
                take(id);
                if (stamp && sessions.size < 2048) sessions.set(file, { stamp, id });
              } catch { /* retry unreadable or malformed records on the next refresh */ }
            }
          };
          await Promise.all(Array.from({ length: Math.min(16, targets.length) }, scan));
        }
      }
    } catch {}
    const value = finalizeClaudeModels(found);
    kept = { key: cacheKey, at: Date.now(), value, sessions };
    return value;
  })().finally(() => { keptInflight.delete(cacheKey); });
  keptInflight.set(cacheKey, work);
  return work;
}

function fileModels(file, fallback) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const models = (Array.isArray(j) ? j : j.models || []).filter((m) => m && ID.test(m.id || '')).map((m) => ({ id: m.id, label: typeof m.label === 'string' && m.label.length <= 60 ? m.label : m.id }));
    if (models.length) return { models, source: file, error: null };
  } catch {   }
  return { models: [...fallback], source: 'Staffmor’s built-in list', error: null };
}
export const customCliModels = ({ file = process.env.STAFFMOR_CUSTOM_CLI_MODELS || '' } = {}) => (file ? fileModels(file, CUSTOM_CLI_FALLBACK) : { models: [...CUSTOM_CLI_FALLBACK], source: 'Staffmor’s built-in list', error: null });
export const geminiModels = ({ file = process.env.STAFFMOR_GEMINI_MODELS || '' } = {}) => (file ? fileModels(file, GEMINI_FALLBACK) : { models: [...GEMINI_FALLBACK], source: 'Staffmor’s built-in list', error: null });

export const CLAUDE_CLI_MIN = Object.freeze({ 'claude-fable-5-2': '2.1.290' });
export function claudeCliVersion(bin = process.env.STAFFMOR_CLAUDE_BIN || path.join(os.homedir(), '.local', 'bin', 'claude')) {
  try { const m = /(\d+\.\d+\.\d+)$/.exec(fs.realpathSync(bin)); return m ? m[1] : null; } catch { return null; }
}
const atLeast = (v, min) => { const a = v.split('.').map(Number), b = min.split('.').map(Number); for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; };
export function claudeCliModels(list, version) {
  const models = (list.models || []).filter((m) => !CLAUDE_CLI_MIN[m.id] || (version && atLeast(version, CLAUDE_CLI_MIN[m.id])));
  return { ...list, models };
}
