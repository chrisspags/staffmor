import { randomBytes } from 'node:crypto';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
const LENGTH = 20;

export const PREFIXES = ['ws', 'org', 'seat', 'chan', 'msg', 'claim', 'mem', 'pref', 'clr', 'ntc', 'add', 'att', 'key', 'rct', 'pw', 'ast', 'prj', 'lst', 'swm', 'sww', 'swe', 'sws', 'swf'];

export function newId(prefix) {
  if (!PREFIXES.includes(prefix)) throw new Error('Unknown id prefix: ' + prefix);
  const bytes = randomBytes(LENGTH);
  let out = prefix + '_';
  for (const b of bytes) out += ALPHABET[b & 31];
  return out;
}

const PATTERNS = Object.fromEntries(PREFIXES.map((p) => [p, new RegExp('^' + p + '_[a-z2-7]{' + LENGTH + '}$')]));

export function isId(prefix, value) {
  return typeof value === 'string' && PATTERNS[prefix].test(value);
}
