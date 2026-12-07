
const _PC_DBL_QUOTES = /[\u201c\u201d\u201e\u201f\u2033\uff02]/g;
const _PC_SGL_QUOTES = /[\u2018\u2019\u201a\u201b\u2032\uff07]/g;
const _PC_NBSP = /\u00a0/g;
const _PC_ZERO_WIDTH = /[\u200b\ufeff]/g;

let _pcIdSeq = 0;
let _pcLastStatusMsg = '';
const _pcTimers = new WeakMap();
const _pcInstalledDocs = new WeakSet();

export function plainCodeText(text) {
  const s = String(text ?? '');
  if (!s) return '';
  return s
    .replace(_PC_DBL_QUOTES, '"')
    .replace(_PC_SGL_QUOTES, "'")
    .replace(_PC_NBSP, ' ')
    .replace(_PC_ZERO_WIDTH, '');
}

export function splitCodeFences(text) {
  const raw = String(text ?? '').replace(/\r\n?/g, '\n');
  if (!raw || (!raw.includes('```') && !raw.includes('~~~'))) {
    return raw ? [{ type: 'text', text: raw }] : [];
  }
  const lines = raw.split('\n');
  const out = [];
  let textBuf = [];
  const flushText = () => {
    if (!textBuf.length) return;
    out.push({ type: 'text', text: textBuf.join('\n') });
    textBuf = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const open = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/.exec(line);
    const fenceChar = open ? open[1][0] : '';
    const fenceLen = open ? open[1].length : 0;
    const info = open ? open[2] : '';
    if (open && (fenceChar === '~' || !info.includes('`'))) {
      flushText();
      const lang = info.trim().split(/\s+/)[0] || '';
      const closeRe = new RegExp('^ {0,3}' + fenceChar + '{' + fenceLen + ',}[ \\t]*$');
      const body = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        body.push(lines[i++]);
      }
      if (i < lines.length) i++;
      out.push({ type: 'fence', lang, code: plainCodeText(body.join('\n')) });
      continue;
    }
    textBuf.push(line);
    i++;
  }
  flushText();
  return out;
}

export function splitInlineCodeSpans(text) {
  const s = String(text ?? '');
  if (!s) return [];
  if (!s.includes('`')) return [{ type: 'text', text: s }];
  const out = [];
  let i = 0;
  let plainStart = 0;
  const n = s.length;

  while (i < n) {
    if (s[i] !== '`') {
      i++;
      continue;
    }
    let run = 1;
    while (i + run < n && s[i + run] === '`') run++;
    let j = i + run;
    let found = -1;
    while (j < n) {
      if (s[j] === '\n' && s[j + 1] === '\n') break;
      if (s[j] === '`') {
        let cRun = 1;
        while (j + cRun < n && s[j + cRun] === '`') cRun++;
        if (cRun === run) {
          found = j;
          break;
        }
        j += cRun;
        continue;
      }
      j++;
    }
    if (found > i + run) {
      if (i > plainStart) out.push({ type: 'text', text: s.slice(plainStart, i) });
      let inner = s.slice(i + run, found);
      if (inner.length >= 2 && inner.startsWith(' ') && inner.endsWith(' ') && /[^ ]/.test(inner)) {
        inner = inner.slice(1, -1);
      }
      out.push({ type: 'code', code: plainCodeText(inner) });
      i = found + run;
      plainStart = i;
    } else {
      i += run;
    }
  }
  if (plainStart < n) out.push({ type: 'text', text: s.slice(plainStart) });
  return out;
}

export function normalizeCodeInMarkdown(text) {
  const raw = String(text ?? '');
  if (!raw || (!raw.includes('`') && !raw.includes('~~~'))) return raw;
  const hasNewlineCrLf = raw.includes('\r\n');
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const outLines = [];
  let i = 0;

  const normalizeInline = (line) => {
    if (!line.includes('`')) return line;
    let res = '';
    let p = 0;
    const len = line.length;
    while (p < len) {
      if (line[p] !== '`') {
        res += line[p++];
        continue;
      }
      let run = 1;
      while (p + run < len && line[p + run] === '`') run++;
      let q = p + run;
      let match = -1;
      while (q < len) {
        if (line[q] === '`') {
          let cRun = 1;
          while (q + cRun < len && line[q + cRun] === '`') cRun++;
          if (cRun === run) {
            match = q;
            break;
          }
          q += cRun;
          continue;
        }
        q++;
      }
      if (match > p + run) {
        res += line.slice(p, p + run) + plainCodeText(line.slice(p + run, match)) + line.slice(match, match + run);
        p = match + run;
      } else {
        res += line.slice(p, p + run);
        p += run;
      }
    }
    return res;
  };

  while (i < lines.length) {
    const line = lines[i];
    const open = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/.exec(line);
    const fenceChar = open ? open[1][0] : '';
    const fenceLen = open ? open[1].length : 0;
    const info = open ? open[2] : '';
    if (open && (fenceChar === '~' || !info.includes('`'))) {
      outLines.push(line);
      const closeRe = new RegExp('^ {0,3}' + fenceChar + '{' + fenceLen + ',}[ \\t]*$');
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        outLines.push(plainCodeText(lines[i++]));
      }
      if (i < lines.length) outLines.push(lines[i++]);
      continue;
    }
    outLines.push(normalizeInline(line));
    i++;
  }
  const joined = outLines.join('\n');
  return hasNewlineCrLf ? joined.replace(/\n/g, '\r\n') : joined;
}

export function renderCodeBlock(h, code, { lang = '', inlineParent = false, blockClass = '' } = {}) {
  const clean = plainCodeText(code);
  const id = 'of-code-' + (++_pcIdSeq);
  const label = lang ? 'Copy ' + lang + ' code' : 'Copy code';
  const copyControls = h(
    'span',
    { class: 'copy of-code-copy-wrap' },
    h(
      'button',
      {
        type: 'button',
        class: 'copy-button of-code-copy',
        command: '--copy',
        commandfor: id,
        'aria-label': label,
      },
      h('span', { class: 'of-code-copy-ico', 'aria-hidden': 'true' }),
    ),
    h('span', { class: 'tip of-code-tip', role: 'status' }),
  );

  if (inlineParent) {
    return h(
      'span',
      { class: 'copyable of-code-wrap', 'data-lang': lang || null },
      copyControls,
      h('code', { class: blockClass || 'of-code-block', id, tabindex: '0' }, clean),
    );
  }
  return h(
    'div',
    { class: 'copyable of-code-wrap is-dw', 'data-lang': lang || null },
    copyControls,
    h('pre', { class: blockClass || 'dw-code', tabindex: '0' }, h('code', { id }, clean)),
  );
}

function _pcLegacyCopy(doc, text) {
  const previousFocus = doc.activeElement;
  const field = doc.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  doc.body.append(field);
  field.select();
  try {
    return Boolean(doc.execCommand && doc.execCommand('copy'));
  } catch {
    return false;
  } finally {
    field.remove();
    if (previousFocus && typeof previousFocus.focus === 'function') {
      try { previousFocus.focus({ preventScroll: true }); } catch {}
    }
  }
}

function _pcReport(button, ok) {
  const tip = button.nextElementSibling;
  clearTimeout(_pcTimers.get(button));
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');
  let message = ok ? 'Copied' : 'Copy failed';
  if (message === _pcLastStatusMsg) message += '\u00A0';
  _pcLastStatusMsg = message;
  if (tip) tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  const schedule = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => fn();
  schedule(() => { if (tip) tip.textContent = message; });
  _pcTimers.set(
    button,
    setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (tip) tip.textContent = '';
    }, 2000),
  );
}

async function _pcCopyTarget(doc, button, target) {
  if (!button || !target) return;
  const raw = target.matches && target.matches('input, textarea')
    ? target.value
    : target.textContent;
  const text = plainCodeText(raw ?? '');
  if (!text) return;
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard && typeof globalThis.navigator.clipboard.writeText === 'function') {
      await globalThis.navigator.clipboard.writeText(text);
    } else if (!_pcLegacyCopy(doc, text)) {
      throw new Error('Copy failed');
    }
    _pcReport(button, true);
  } catch {
    if (_pcLegacyCopy(doc, text)) {
      _pcReport(button, true);
    } else {
      _pcReport(button, false);
    }
  }
}

export function installCodeCopyHandler(doc = globalThis.document) {
  if (!doc || typeof doc.addEventListener !== 'function') return;
  if (_pcInstalledDocs.has(doc)) return;
  _pcInstalledDocs.add(doc);

  if (typeof globalThis.CommandEvent === 'function') {
    doc.addEventListener(
      'command',
      (event) => {
        if (event && typeof event.command === 'string' && event.command.startsWith('--copy')) {
          void _pcCopyTarget(doc, event.source, event.target);
        }
      },
      true,
    );
  } else {
    doc.addEventListener('click', (event) => {
      if (!event || event.defaultPrevented) return;
      const button = event.target && event.target.closest ? event.target.closest('button[command^="--copy"]') : null;
      if (!button) return;
      const targetId = button.getAttribute('commandfor');
      const target = targetId ? doc.getElementById(targetId) : null;
      if (target) void _pcCopyTarget(doc, button, target);
    });
  }
}
