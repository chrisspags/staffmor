#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { identity, sameProcess } from './update-proc.mjs';
import { pressFiles, readJson, writeJson, BUSY, bringBack } from './update-press.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const dir = path.resolve(arg('--dir') || '.');
const runId = arg('--run');
const F = pressFiles(dir);
const LIMIT_MS = 60 * 60 * 1000;
let record = { run: runId, keeper: identity(process.pid), at: new Date().toISOString(), state: 'watching' };
const set = (patch) => { record = { ...record, ...patch, at: new Date().toISOString() }; writeJson(F.keeper, record); };
const note = (line) => fs.appendFileSync(F.log, '[keeper ' + new Date().toISOString() + '] ' + line + '\n', { mode: 0o600 });

async function main() {
  const run = readJson(F.run);
  if (run?.id !== runId) return;
  set({});
  const end = Date.now() + LIMIT_MS;
  while (Date.now() < end) {
    await sleep(500);
    const st = readJson(F.status);
    if (st?.run !== runId) return set({ state: 'done', why: 'a newer run' });
    if (!BUSY.includes(st.state)) return set({ state: 'done', why: 'the worker finished' });
    if (sameProcess(st.worker)) continue;
    note('the worker is gone in the middle of the update: bringing the office back');
    set({ state: 'bringing the office back' });
    const back = await bringBack({ dir, run, pin: st.pin || null, env: process.env, log: F.log, note, until: end, stop: () => readJson(F.status)?.run !== runId,
      onTry: (plan, child, n) => set({ state: plan.kind === 'start' ? 'starting the office' : 'settling the update', start: identity(child.pid), try: n }) });
    if (back.ok) return set({ state: 'done', why: 'the office is open', tries: back.tries });
    if (back.handedOver) return set({ state: 'done', why: 'a newer run' });
    note('gave up after ' + back.tries + ' tries' + (back.last ? ' (' + (back.last.signal || 'exit ' + back.last.code) + ': ' + (back.last.line || 'no output') + ')' : ''));
    return set({ state: 'done', why: back.timedOut ? 'gave up after an hour' : 'the office did not start', end: back.last ? { ...back.last, tries: back.tries, by: 'keeper' } : null });
  }
  set({ state: 'done', why: 'gave up after an hour' });
}
main().catch((e) => { try { note('keeper error: ' + ((e && e.stack) || e)); set({ state: 'done', why: 'error: ' + e.message }); } catch {} });
