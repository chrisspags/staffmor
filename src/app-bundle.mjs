import fs from 'node:fs';
import path from 'node:path';

const IMPORT_FROM = /import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'\s*;?/g;
const IMPORT_SIDE = /import\s*'(\.[^']+)'\s*;?/g;
const EXPORT_LIST = /export\s*\{([^}]*)\}\s*;?/g;
const EXPORT_DECL = /export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/g;
const EXPORT_FROM = /export\s*\{[^}]*\}\s*from\s*'/;
const REGEX_PREV_KEYWORDS = new Set(['return', 'case', 'throw', 'in', 'of', 'typeof', 'void', 'delete', 'new', 'else', 'do', 'yield', 'await']);
const REGEX_PREV_PUNCT = new Set(['(', '[', '{', ',', ';', ':', '=', '!', '?', '&', '|', '^', '~', '+', '-', '*', '%', '<', '>']);

export function stripJsComments(src) {
  const n = src.length;
  const chunks = [];
  let seg = 0;
  let i = 0;
  let lastSig = ';';
  let lastWord = '';
  const tplBraceStack = [];

  const canStartRegex = () => REGEX_PREV_PUNCT.has(lastSig) || REGEX_PREV_KEYWORDS.has(lastWord);

  while (i < n) {
    const ch = src[i];
    const next = i + 1 < n ? src[i + 1] : '';

    if (ch === '/' && next === '/') {
      if (i > seg) chunks.push(src.slice(seg, i));
      i += 2;
      while (i < n && src[i] !== '\n' && src[i] !== '\r') i++;
      seg = i;
      continue;
    }
    if (ch === '/' && next === '*') {
      if (i > seg) chunks.push(src.slice(seg, i));
      i += 2;
      let hadNewline = false;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') hadNewline = true;
        i++;
      }
      i += 2;
      chunks.push(hadNewline ? '\n' : ' ');
      seg = i;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const q = ch;
      i++;
      while (i < n) {
        const c = src[i++];
        if (c === '\\' && i < n) { i++; continue; }
        if (c === q) break;
      }
      lastSig = q;
      lastWord = '';
      continue;
    }
    if (ch === '`') {
      i++;
      while (i < n) {
        const c = src[i];
        if (c === '\\' && i + 1 < n) { i += 2; continue; }
        if (c === '$' && src[i + 1] === '{') {
          i += 2;
          tplBraceStack.push(0);
          lastSig = '{';
          lastWord = '';
          break;
        }
        i++;
        if (c === '`') { lastSig = '`'; lastWord = ''; break; }
      }
      continue;
    }
    if (ch === '}' && tplBraceStack.length > 0) {
      const depth = tplBraceStack[tplBraceStack.length - 1];
      if (depth === 0) {
        tplBraceStack.pop();
        i++;
        while (i < n) {
          const c = src[i];
          if (c === '\\' && i + 1 < n) { i += 2; continue; }
          if (c === '$' && src[i + 1] === '{') {
            i += 2;
            tplBraceStack.push(0);
            lastSig = '{';
            lastWord = '';
            break;
          }
          i++;
          if (c === '`') { lastSig = '`'; lastWord = ''; break; }
        }
        continue;
      }
      tplBraceStack[tplBraceStack.length - 1] = depth - 1;
      i++;
      lastSig = '}';
      lastWord = '';
      continue;
    }
    if (ch === '{' && tplBraceStack.length > 0) {
      tplBraceStack[tplBraceStack.length - 1]++;
      i++;
      lastSig = '{';
      lastWord = '';
      continue;
    }
    if (ch === '/' && canStartRegex()) {
      i++;
      let inClass = false;
      while (i < n) {
        const c = src[i++];
        if (c === '\\' && i < n) { i++; continue; }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) break;
        else if (c === '\n') break;
      }
      while (i < n && /[a-z]/i.test(src[i])) i++;
      lastSig = '/';
      lastWord = '';
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      i++;
      while (i < n && /[\w$]/.test(src[i])) i++;
      const w = src.slice(start, i);
      lastWord = w;
      lastSig = w[w.length - 1];
      continue;
    }
    if (!/\s/.test(ch)) {
      lastSig = ch;
      lastWord = '';
    }
    i++;
  }
  if (seg < n) chunks.push(src.slice(seg));
  const out = chunks.join('');
  return out
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

function names(list, exported) {
  const out = [];
  for (const part of list.split(',')) {
    const t = part.trim();
    if (!t) continue;
    const m = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(t);
    if (!m) throw new Error('app-bundle: unsupported name "' + t + '"');
    out.push(exported ? [m[2] || m[1], m[1]] : [m[1], m[2] || m[1]]);
  }
  return out;
}

function transform(name, source) {
  for (const dm of source.matchAll(/\bimport\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g)) {
    if (!dm[2].startsWith('/')) throw new Error('app-bundle: dynamic import in ' + name);
  }
  if (/\bimport\s*\((?!\s*['"`]\/)/.test(source)) throw new Error('app-bundle: dynamic import in ' + name);
  if (EXPORT_FROM.test(source)) throw new Error('app-bundle: re-export in ' + name);
  if (/export\s+default\b/.test(source)) throw new Error('app-bundle: default export in ' + name);
  if (/export\s*\*/.test(source)) throw new Error('app-bundle: export * in ' + name);
  const exported = [];
  for (const m of source.matchAll(/export\s+(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/g)) exported.push([m[1], m[1]]);
  for (const m of source.matchAll(/export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) exported.push([m[1], m[1]]);
  let code = source
    .replace(IMPORT_FROM, (all, list, spec) => {
      const pairs = names(list, false).map(([from, local]) => (from === local ? from : from + ': ' + local));
      return 'const {' + pairs.join(', ') + "} = __require('" + spec.replace(/^\.\//, '') + "');";
    })
    .replace(IMPORT_SIDE, (all, spec) => "__require('" + spec.replace(/^\.\//, '') + "');")
    .replace(EXPORT_LIST, (all, list) => { exported.push(...names(list, true)); return ''; })
    .replace(EXPORT_DECL, '');
  if (/^\s*import\s/m.test(code) || /(^|[;\n}])\s*export\s/m.test(code)) {
    throw new Error('app-bundle: untransformed import/export left in ' + name);
  }
  const stripped = stripJsComments(code);
  const tail = exported.length
    ? '\n;Object.assign(__exports,{' + exported.map(([exp, local]) => (exp === local ? exp : exp + ':' + local)).join(',') + '});'
    : '';
  return { code: stripped + tail, deps: [...source.matchAll(/(?:from\s*|import\s*)'(\.[^']+)'/g)].map((m) => m[1].replace(/^\.\//, '')) };
}

export function buildAppBundle(publicDir) {
  const seen = new Map();
  const visit = (name) => {
    if (seen.has(name)) return;
    const source = fs.readFileSync(path.join(publicDir, name), 'utf8');
    const t = transform(name, source);
    seen.set(name, t.code);
    for (const dep of t.deps) visit(dep);
  };
  visit('app.js');
  const parts = [
    '// Staffmor app bundle (ORDER-1113SO2 + Speed Pass): ' + seen.size + ' modules, one request.',
    'const __modules={};const __cache={};',
    'function __require(n){if(__cache[n])return __cache[n];const e={};__cache[n]=e;__modules[n](e,__require);return e;}',
  ];
  for (const [name, code] of seen) {
    parts.push('__modules[' + JSON.stringify(name) + '] = function (__exports, __require) {\n' + code + '\n};');
  }
  parts.push("__require('app.js');");
  const joined = parts.join('\n');
  return { data: Buffer.from(joined), modules: seen.size };
}
