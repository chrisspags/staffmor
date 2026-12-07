
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(deg) {
  let g = [1];
  for (let i = 0; i < deg; i += 1) {
    const next = new Array(g.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < g.length; j += 1) {
      next[j] ^= g[j];
      next[j + 1] ^= gfMul(g[j], root);
    }
    g = next;
  }
  return g;
}

function rsRemainder(data, eccLen) {
  const gen = rsGeneratorPoly(eccLen);
  const buf = new Uint8Array(data.length + eccLen);
  buf.set(data, 0);
  for (let i = 0; i < data.length; i += 1) {
    const coef = buf[i];
    if (coef === 0) continue;
    for (let j = 0; j < gen.length; j += 1) {
      buf[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return buf.slice(data.length);
}

const VERSION_SPECS = [
  [1, 19, 7, 1, 19, 0, 0, []],
  [2, 34, 10, 1, 34, 0, 0, [6, 18]],
  [3, 55, 15, 1, 55, 0, 0, [6, 22]],
  [4, 80, 20, 1, 80, 0, 0, [6, 26]],
  [5, 108, 26, 1, 108, 0, 0, [6, 30]],
  [6, 136, 18, 2, 68, 0, 0, [6, 34]],
  [7, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
  [8, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
  [9, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
  [10, 274, 18, 2, 68, 2, 69, [6, 28, 50]],
];

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return new Uint8Array(out);
}

function selectVersion(byteLen) {
  for (const spec of VERSION_SPECS) {
    const countBits = spec[0] <= 9 ? 8 : 16;
    const capBytes = Math.floor((spec[1] * 8 - 4 - countBits) / 8);
    if (byteLen <= capBytes) return spec;
  }
  return VERSION_SPECS[VERSION_SPECS.length - 1];
}

function buildCodewords(bytes, spec) {
  const [version, totalData, eccLen, g1B, g1D, g2B, g2D] = spec;
  const countBits = version <= 9 ? 8 : 16;
  const maxBytes = Math.floor((totalData * 8 - 4 - countBits) / 8);
  const clipped = bytes.length > maxBytes ? bytes.slice(0, maxBytes) : bytes;

  const bits = [];
  const pushBits = (val, n) => {
    for (let i = n - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(clipped.length, countBits);
  for (let i = 0; i < clipped.length; i += 1) pushBits(clipped[i], 8);

  const totalDataBits = totalData * 8;
  const term = Math.min(4, totalDataBits - bits.length);
  for (let i = 0; i < term; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(totalData);
  const writtenBytes = bits.length / 8;
  for (let i = 0; i < writtenBytes; i += 1) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i * 8 + j];
    data[i] = b;
  }
  const pad = [0xec, 0x11];
  for (let i = writtenBytes; i < totalData; i += 1) {
    data[i] = pad[(i - writtenBytes) & 1];
  }

  const dataBlocks = [];
  const eccBlocks = [];
  let offset = 0;
  for (let i = 0; i < g1B; i += 1) {
    const blk = data.slice(offset, offset + g1D);
    offset += g1D;
    dataBlocks.push(blk);
    eccBlocks.push(rsRemainder(blk, eccLen));
  }
  for (let i = 0; i < g2B; i += 1) {
    const blk = data.slice(offset, offset + g2D);
    offset += g2D;
    dataBlocks.push(blk);
    eccBlocks.push(rsRemainder(blk, eccLen));
  }

  const interleaved = [];
  const maxD = Math.max(g1D, g2D);
  for (let i = 0; i < maxD; i += 1) {
    for (let b = 0; b < dataBlocks.length; b += 1) {
      if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < eccLen; i += 1) {
    for (let b = 0; b < eccBlocks.length; b += 1) {
      interleaved.push(eccBlocks[b][i]);
    }
  }
  return new Uint8Array(interleaved);
}

function makeGrid(size) {
  return Array.from({ length: size }, () => new Uint8Array(size));
}

function setFinder(mat, fn, r0, c0, size) {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      mat[r][c] = inBox && (onBorder || inCore) ? 1 : 0;
      fn[r][c] = 1;
    }
  }
}

function setAlignment(mat, fn, cr, cc) {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      mat[cr + dr][cc + dc] = dist === 0 || dist === 2 ? 1 : 0;
      fn[cr + dr][cc + dc] = 1;
    }
  }
}

function computeFormatBits(mask) {
  const data = (0b01 << 3) | (mask & 7);
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version) {
  let rem = version << 12;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

function writeFormat(mat, fn, size, mask) {
  const bits = computeFormatBits(mask);
  const bit = (idx) => (bits >>> idx) & 1;
  for (let i = 0; i <= 5; i += 1) {
    mat[8][i] = bit(14 - i);
    fn[8][i] = 1;
  }
  mat[8][7] = bit(8); fn[8][7] = 1;
  mat[8][8] = bit(7); fn[8][8] = 1;
  mat[7][8] = bit(6); fn[7][8] = 1;
  for (let i = 0; i <= 5; i += 1) {
    mat[5 - i][8] = bit(5 - i);
    fn[5 - i][8] = 1;
  }
  for (let i = 0; i < 7; i += 1) {
    mat[size - 1 - i][8] = bit(14 - i);
    fn[size - 1 - i][8] = 1;
  }
  mat[size - 8][8] = 1;
  fn[size - 8][8] = 1;
  for (let i = 0; i < 8; i += 1) {
    mat[8][size - 8 + i] = bit(7 - i);
    fn[8][size - 8 + i] = 1;
  }
}

function writeVersion(mat, fn, size, version) {
  if (version < 7) return;
  const bits = computeVersionBits(version);
  for (let i = 0; i < 18; i += 1) {
    const b = (bits >>> i) & 1;
    const a = size - 11 + (i % 3);
    const c = Math.floor(i / 3);
    mat[a][c] = b; fn[a][c] = 1;
    mat[c][a] = b; fn[c][a] = 1;
  }
}

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return ((r + c) & 1) === 0;
    case 1: return (r & 1) === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (((r >> 1) + Math.floor(c / 3)) & 1) === 0;
    case 5: return ((r * c) & 1) + ((r * c) % 3) === 0;
    case 6: return ((((r * c) & 1) + ((r * c) % 3)) & 1) === 0;
    default: return ((((r + c) & 1) + ((r * c) % 3)) & 1) === 0;
  }
}

function penaltyScore(mat, size) {
  let score = 0;
  for (let r = 0; r < size; r += 1) {
    let runColor = mat[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      if (mat[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = mat[r][c];
        runLen = 1;
      }
    }
  }
  for (let c = 0; c < size; c += 1) {
    let runColor = mat[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      if (mat[r][c] === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = mat[r][c];
        runLen = 1;
      }
    }
  }
  let dark = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      dark += mat[r][c];
      if (r < size - 1 && c < size - 1) {
        const v = mat[r][c];
        if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) score += 3;
      }
    }
  }
  const pct = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function encodeQrMatrix(text) {
  const raw = String(text || '');
  const bytes = utf8Bytes(raw);
  const spec = selectVersion(bytes.length);
  const version = spec[0];
  const align = spec[7];
  const size = version * 4 + 17;
  const codewords = buildCodewords(bytes, spec);

  const base = makeGrid(size);
  const fn = makeGrid(size);

  setFinder(base, fn, 0, 0, size);
  setFinder(base, fn, 0, size - 7, size);
  setFinder(base, fn, size - 7, 0, size);

  for (let i = 8; i < size - 8; i += 1) {
    base[6][i] = (i & 1) === 0 ? 1 : 0; fn[6][i] = 1;
    base[i][6] = (i & 1) === 0 ? 1 : 0; fn[i][6] = 1;
  }

  for (const ar of align) {
    for (const ac of align) {
      if (fn[ar][ac]) continue;
      setAlignment(base, fn, ar, ac);
    }
  }

  writeFormat(base, fn, size, 0);
  writeVersion(base, fn, size, version);

  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = up ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (fn[r][c]) continue;
        let b = 0;
        if (bitIdx < totalBits) {
          b = (codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
        }
        bitIdx += 1;
        base[r][c] = b;
      }
    }
    up = !up;
  }

  let bestMask = 0;
  let bestScore = Infinity;
  let bestMat = null;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = base.map((row) => new Uint8Array(row));
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!fn[r][c] && maskBit(mask, r, c)) candidate[r][c] ^= 1;
      }
    }
    writeFormat(candidate, fn, size, mask);
    const s = penaltyScore(candidate, size);
    if (s < bestScore) {
      bestScore = s;
      bestMask = mask;
      bestMat = candidate;
    }
  }

  return { version, size, mask: bestMask, matrix: bestMat };
}

export function renderQrSvg(text, { size = 90, quiet = 4, label = 'QR code' } = {}) {
  const { size: dim, matrix } = encodeQrMatrix(text);
  const total = dim + quiet * 2;
  const parts = [];
  for (let r = 0; r < dim; r += 1) {
    const row = matrix[r];
    let c = 0;
    while (c < dim) {
      if (!row[c]) { c += 1; continue; }
      const start = c;
      while (c < dim && row[c]) c += 1;
      parts.push(`M${start + quiet} ${r + quiet}h${c - start}v1h-${c - start}z`);
    }
  }

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', 'ph-qr-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('shape-rendering', 'crispEdges');

  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', String(total));
  bg.setAttribute('height', String(total));
  bg.setAttribute('fill', '#FFFFFF');
  svg.appendChild(bg);

  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', parts.join(''));
  path.setAttribute('fill', '#111815');
  svg.appendChild(path);

  return svg;
}
