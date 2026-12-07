import { InputError } from './validate.mjs';
const bad = (m) => new InputError(m, { status: 400, code: 'BAD_DROP_NOTE' });
const short = (v, n, where) => { if (typeof v !== 'string' || v.length > n || /[\u0000-\u001f]/.test(v)) throw bad(where + ' must be short text.'); return v; };

export function readDropNote(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('Drop note must be an object.');
  for (const k of Object.keys(input)) if (!['where', 'types', 'files', 'items'].includes(k)) throw bad('Drop note has an unknown field ' + k.slice(0, 24) + '.');
  const where = short(input.where, 24, 'where');
  if (!Array.isArray(input.types) || input.types.length > 8) throw bad('types must be a list of up to 8.');
  const types = input.types.map((t, i) => short(t, 64, 'types[' + i + ']'));
  if (!Number.isInteger(input.files) || input.files < 0 || input.files > 99) throw bad('files must be a whole number from 0 to 99.');
  if (!Array.isArray(input.items) || input.items.length > 8) throw bad('items must be a list of up to 8.');
  const items = input.items.map((it, i) => {
    if (!it || typeof it !== 'object' || Array.isArray(it)) throw bad('items[' + i + '] must be an object.');
    for (const k of Object.keys(it)) if (!['kind', 'type'].includes(k)) throw bad('items[' + i + '] has an unknown field.');
    return { kind: short(it.kind, 16, 'items[' + i + '].kind'), type: short(it.type, 64, 'items[' + i + '].type') };
  });
  return { where, types, files: input.files, items };
}

export function dropNoteLine(note, { remote }) {
  return '[staffmor] drop with no file: ' + JSON.stringify({ ...note, remote: remote ? 1 : 0 });
}

const recent = new Map();
export function dropNoteRateCheck(orgId, nowMs = Date.now()) {
  const times = (recent.get(orgId) || []).filter((t) => nowMs - t < 60000);
  if (times.length >= 10) { recent.set(orgId, times); throw new InputError('More than 10 drop notes in a minute.', { status: 429, code: 'DROP_NOTE_BUSY' }); }
  times.push(nowMs); recent.set(orgId, times);
}
