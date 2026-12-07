
export class InputError extends Error {
  constructor(message, { status = 422, code = 'INVALID_INPUT' } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound = (what) => new InputError(what + ' was not found.', { status: 404, code: 'NOT_FOUND' });

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/g;

export function obj(value, where, allowed, required = []) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new InputError(where + ' must be an object.');
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key) || !allowed.includes(key)) {
      throw new InputError(where + ' has a field Staffmor does not accept: "' + key.slice(0, 40) + '".');
    }
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) throw new InputError(where + ' is missing "' + key + '".');
  }
  return value;
}

const chars = (s) => [...s].length;

export function str(value, where, { min = 0, max, multiline = false }) {
  if (typeof value !== 'string') throw new InputError(where + ' must be text.');
  let s = value.normalize('NFC').replace(/\r\n?/g, '\n').replace(CONTROL, '');
  s = multiline ? s.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim() : s.replace(/\s+/g, ' ').trim();
  if (chars(s) < min) throw new InputError(min === 1 ? where + ' is required.' : where + ' needs at least ' + min + ' characters.');
  if (chars(s) > max) throw new InputError(where + ' can be at most ' + max + ' characters.');
  return s;
}

export function strList(value, where, { max, itemMax }) {
  if (!Array.isArray(value)) throw new InputError(where + ' must be a list.');
  const out = [];
  const seen = new Set();
  for (const item of value) {
    const s = str(item, where + ' entries', { min: 1, max: itemMax });
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  if (out.length > max) throw new InputError(where + ' can list at most ' + max + ' items.');
  return out;
}

export function oneOf(value, where, values) {
  if (!values.includes(value)) throw new InputError(where + ' must be one of: ' + values.join(', ') + '.');
  return value;
}

export function bool(value, where) {
  if (typeof value !== 'boolean') throw new InputError(where + ' must be true or false.');
  return value;
}

export function channelName(value, where) {
  const s = str(value, where, { min: 1, max: 40 })
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
  if (!s) throw new InputError(where + ' needs at least one letter or number.');
  if (s.length > 32) throw new InputError(where + ' can be at most 32 characters.');
  return s;
}

export function clientId(value, where) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(value)) {
    throw new InputError('"clientId" (' + where + ') must be 8-64 letters, digits, "-" or "_".');
  }
  return value;
}
