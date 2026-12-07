
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const LOGO_MIN_SIDE = 16;
export const LOGO_MAX_SIDE = 4096;

export function imageInfo(b) {
  if (!Buffer.isBuffer(b) || b.length < 24) return null;
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && b.toString('latin1', 12, 16) === 'IHDR') {
    return { mime: 'image/png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = b.readUInt16BE(i + 2);
      if (len < 2) return null;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { mime: 'image/jpeg', width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
    return null;
  }
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' && b.length >= 30) {
    const chunk = b.toString('latin1', 12, 16);
    if (chunk === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { mime: 'image/webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L' && b[20] === 0x2f) {
      const bits = b.readUInt32LE(21);
      return { mime: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') return { mime: 'image/webp', width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  }
  return null;
}

export function checkLogo(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new Error('Choose an image file for the logo.');
  if (bytes.length > LOGO_MAX_BYTES) throw new Error('That logo is larger than 2 MB. Use a smaller PNG, JPEG or WebP file.');
  const info = imageInfo(bytes);
  if (!info) throw new Error('Use a PNG, JPEG or WebP image for the logo. SVG and other files can\'t be used.');
  if (info.width < LOGO_MIN_SIDE || info.height < LOGO_MIN_SIDE) throw new Error('That logo is too small. Use one at least 16 pixels on each side.');
  if (info.width > LOGO_MAX_SIDE || info.height > LOGO_MAX_SIDE) throw new Error('That logo is too large. Use one at most 4096 pixels on each side.');
  return { ...info, size: bytes.length, wide: info.width / info.height >= 1.8 };
}
