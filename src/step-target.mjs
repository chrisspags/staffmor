import { streamText } from './agent-streams.mjs';

export const TARGET_MAX = 60;
export const DETAIL_MAX = 2000;
const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cap = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const base = (p) => { const parts = String(p).replace(/\/+$/, '').split('/').filter(Boolean); return parts.length ? parts[parts.length - 1] : String(p); };
export function shortPaths(s) {
  return String(s ?? '')
    .replace(/(["'])((?:~|\/)[^"'\n]*\/[^"'\n]*)\1/g, (_, q, p) => base(p))
    .replace(/(^|[\s=(:<>|;&])((?:~\/|\/)[^\s"'|;&<>()]+)/g, (_, pre, p) => pre + base(p));
}
const parse = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return v; } };
export function stepTarget(name, input) {
  const v = parse(input);
  let target = '', detail = '';
  if (typeof v === 'string') { target = shortPaths(v); detail = v; }
  else if (v && typeof v === 'object') {
    const argv = Array.isArray(v.cmd) ? v.cmd : Array.isArray(v.command) ? v.command : null;
    const cmd = argv ? (argv.length === 3 && /^(?:\/bin\/)?(?:ba|z)?sh$/.test(argv[0]) && /^-l?c$/.test(argv[1]) ? argv[2] : argv.join(' ')) : v.cmd ?? v.command ?? v.script;
    const file = v.file_path ?? v.path ?? v.notebook_path ?? v.file ?? v.target_file;
    if (typeof cmd === 'string' && cmd.trim()) {
      const plain = cmd.replace(/^\s*(?:bash|zsh|sh) -l?c\s+(["'])([\s\S]*)\1\s*$/, '$2').replace(/^\s*cd\s+(?:"[^"]*"|'[^']*'|\S+)\s*(?:&&|;)\s*/, '');
      target = shortPaths(plain.split('\n').find((l) => l.trim()) || plain); detail = cmd;
    } else if (typeof v.pattern === 'string') { target = v.pattern + (typeof v.path === 'string' ? ' in ' + base(v.path) : ''); detail = JSON.stringify(v, null, 1); }
    else if (typeof file === 'string' && file.trim()) { target = base(file); detail = file; }
    else if (typeof v.url === 'string') { try { target = new URL(v.url).host; } catch { target = v.url; } detail = v.url; }
    else if (typeof v.query === 'string') { target = v.query; detail = v.query; }
    else if (typeof v.description === 'string') { target = v.description; detail = JSON.stringify(v, null, 1); }
    else { const first = Object.values(v).find((x) => typeof x === 'string' && x.trim()); target = first ? shortPaths(first) : ''; detail = Object.keys(v).length ? JSON.stringify(v, null, 1) : ''; }
  }
  if (typeof v === 'object' && v && Array.isArray(v.todos)) { target = v.todos.length + ' items'; }
  target = cap(one(streamText(target)), TARGET_MAX);
  detail = cap(streamText(detail).trim(), DETAIL_MAX);
  return { target, detail: detail && detail !== target ? detail : '' };
}
export const stepRowText = (name, target) => (target ? name + ' · ' + target : name);
