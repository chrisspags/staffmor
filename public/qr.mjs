
const VERSIONS = [
  null,
  [16, 10, [[1, 16]]], [28, 16, [[1, 28]]], [44, 26, [[1, 44]]], [64, 18, [[2, 32]]], [86, 24, [[2, 43]]],
  [108, 16, [[4, 27]]], [124, 18, [[4, 31]]], [154, 22, [[2, 38], [2, 39]]], [182, 22, [[3, 36], [2, 37]]], [216, 26, [[4, 43], [1, 44]]],
];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
const mul = (a, b) => (a && b) ? EXP[LOG[a] + LOG[b]] : 0;
function generator(n) { let g = [1]; for (let i = 0; i < n; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); } g = next; } return g; }
function ecCodewords(data, n) {
  const g = generator(n), out = new Array(n).fill(0);
  for (const d of data) { const f = d ^ out[0]; out.shift(); out.push(0); if (f) for (let j = 0; j < n; j++) out[j] ^= mul(g[j + 1], f); }
  return out;
}

function bitsFor(text) {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= 10 && VERSIONS[version][0] - (version <= 9 ? 2 : 3) < bytes.length) version++;
  if (version > 10) throw new Error('Too long for this QR encoder (' + bytes.length + ' bytes).');
  const [dataLen] = VERSIONS[version];
  const bits = [];
  const push = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  push(0b0100, 4); push(bytes.length, version <= 9 ? 8 : 16); for (const b of bytes) push(b, 8);
  const cap = dataLen * 8;
  push(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) push(pad, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  return { version, data };
}

function interleave(version, data) {
  const [, ecLen, groups] = VERSIONS[version];
  const blocks = []; let at = 0;
  for (const [count, len] of groups) for (let i = 0; i < count; i++) { blocks.push(data.slice(at, at + len)); at += len; }
  const ec = blocks.map((b) => ecCodewords(b, ecLen));
  const out = [];
  const maxLen = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const e of ec) out.push(e[i]);
  return out;
}

function matrixFor(version) {
  const size = version * 4 + 17;
  const m = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const fixed = Array.from({ length: size }, () => new Uint8Array(size));
  const set = (r, c, v) => { m[r][c] = v; fixed[r][c] = 1; };
  const finder = (r0, c0) => { for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) { const rr = r0 + r, cc = c0 + c; if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue; const on = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)); set(rr, cc, on ? 1 : 0); } };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0 ? 1 : 0); set(i, 6, i % 2 === 0 ? 1 : 0); }
  const al = ALIGN[version];
  const inFinder = (r, c) => (r <= 8 && c <= 8) || (r <= 8 && c >= size - 9) || (r >= size - 9 && c <= 8);
  for (const r of al) for (const c of al) { if (inFinder(r, c)) continue; for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1 ? 1 : 0); }
  set(size - 8, 8, 1);
  for (let i = 0; i < 9; i++) { if (!fixed[8][i]) set(8, i, 0); if (!fixed[i][8]) set(i, 8, 0); }
  for (let i = 0; i < 8; i++) { if (!fixed[8][size - 1 - i]) set(8, size - 1 - i, 0); if (!fixed[size - 1 - i][8]) set(size - 1 - i, 8, 0); }
  if (version >= 7) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { set(i, size - 11 + j, 0); set(size - 11 + j, i, 0); }
  return { size, m, fixed };
}

function place(mx, codewords) {
  const { size, m, fixed } = mx; const bits = []; for (const cw of codewords) for (let i = 7; i >= 0; i--) bits.push((cw >> i) & 1);
  let k = 0, up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) { const r = up ? size - 1 - i : i; for (const c of [col, col - 1]) if (!fixed[r][c]) { m[r][c] = k < bits.length ? bits[k] : 0; k++; } }
    up = !up;
  }
}

const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];

function bch(value, poly, bits) { const deg = Math.floor(Math.log2(poly)); let v = value << deg; for (let i = bits - 1; i >= deg; i--) if (v & (1 << i)) v ^= poly << (i - deg); return v; }
function formatBits(mask) { const data = (0b00 << 3) | mask; const rem = bch(data, 0b10100110111, 15); return ((data << 10) | rem) ^ 0b101010000010010; }
function versionBits(version) { const rem = bch(version, 0b1111100100101, 18); return (version << 12) | rem; }

function writeFormat(mx, mask) {
  const { size, m } = mx; const f = formatBits(mask); const bit = (i) => (f >> i) & 1;
  for (let i = 0; i < 6; i++) { m[8][i] = bit(14 - i); m[i][8] = bit(i); }
  m[8][7] = bit(8); m[8][8] = bit(7); m[7][8] = bit(6);
  for (let i = 0; i < 8; i++) m[8][size - 1 - i] = bit(i);
  for (let i = 0; i < 7; i++) m[size - 1 - i][8] = bit(14 - i);
  if (mx.version >= 7) { const v = versionBits(mx.version); for (let i = 0; i < 18; i++) { const b = (v >> i) & 1; m[Math.floor(i / 3)][size - 11 + (i % 3)] = b; m[size - 11 + (i % 3)][Math.floor(i / 3)] = b; } }
}

function penalty(m, size) {
  let p = 0;
  for (let pass = 0; pass < 2; pass++) for (let r = 0; r < size; r++) { let run = 1; for (let c = 1; c <= size; c++) { const a = pass ? m[c - 1]?.[r] : m[r][c - 1], b = c < size ? (pass ? m[c][r] : m[r][c]) : -2; if (a === b) run++; else { if (run >= 5) p += run - 2; run = 1; } } }
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) { const v = m[r][c]; if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) p += 3; }
  const pat = [1, 0, 1, 1, 1, 0, 1], look = (get, n) => { for (let i = 0; i + 7 <= n; i++) { let ok = true; for (let j = 0; j < 7; j++) if (get(i + j) !== pat[j]) { ok = false; break; } if (ok && ((i >= 4 && [0, 1, 2, 3].every((j) => get(i - 1 - j) === 0)) || (i + 11 <= n && [0, 1, 2, 3].every((j) => get(i + 7 + j) === 0)))) p += 40; } };
  for (let r = 0; r < size; r++) { look((i) => m[r][i], size); look((i) => m[i][r], size); }
  let dark = 0; for (const row of m) for (const v of row) dark += v; const k = Math.abs(Math.round((dark * 100) / (size * size)) - 50); p += Math.floor(k / 5) * 10;
  return p;
}

export function qrMatrix(text) {
  const { version, data } = bitsFor(text);
  const codewords = interleave(version, data);
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const mx = matrixFor(version); mx.version = version; place(mx, codewords);
    for (let r = 0; r < mx.size; r++) for (let c = 0; c < mx.size; c++) if (!mx.fixed[r][c] && MASKS[mask](r, c)) mx.m[r][c] ^= 1;
    writeFormat(mx, mask);
    const rows = mx.m.map((row) => Array.from(row, (v) => (v === 1 ? 1 : 0)));
    const p = penalty(rows, mx.size);
    if (!best || p < best.penalty) best = { penalty, rows, size: mx.size, version, mask, penalty: p };
  }
  return { size: best.size, version: best.version, mask: best.mask, rows: best.rows };
}

export function qrSvg(text, { pixels = 176, ink = 'currentColor', paper = 'transparent', label = '' } = {}) {
  const { size, rows } = qrMatrix(text); const q = 4, n = size + q * 2;
  let d = '';
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (rows[r][c]) d += `M${c + q} ${r + q}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${pixels}" height="${pixels}" shape-rendering="crispEdges" role="img" aria-label="${label.replace(/"/g, '&quot;')}"><rect width="${n}" height="${n}" fill="${paper}"/><path d="${d}" fill="${ink}"/></svg>`;
}
