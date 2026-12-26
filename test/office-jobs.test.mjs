import test from 'node:test';
import assert from 'node:assert/strict';
import { ChildProcess, execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureOfficeJobs, sweepQuietOfficeJobsAsync } from '../src/office-jobs.mjs';

function fixture(t, onLaunch) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-'));
  const db = new DatabaseSync(':memory:');
  t.after(() => {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const store = { db, tx: fn => fn(), touch() {} };
  ensureOfficeJobs(store);
  const now = Date.now();
  const started = new Date(now - 60000).toISOString();
  const add = (label, cwd = root) => {
    db.prepare(`INSERT INTO office_jobs
      (id, label, state, cwd, created_at, updated_at, started_at, handback_at, handback_message_id)
      VALUES (?, ?, 'exited', ?, ?, ?, ?, ?, 'handback')`)
      .run('job-' + label, label, cwd, started, started, started, started);
  };
  function commit(subject, cwd = root) {
    execFileSync('git', ['-C', cwd, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
      '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', subject]);
  }
  function init(cwd = root) {
    execFileSync('git', ['init', '-q', '--template=', cwd]);
  }
  const launches = [];
  const spawn = ChildProcess.prototype.spawn;
  t.mock.method(ChildProcess.prototype, 'spawn', function (options) {
    if (options.file === 'git' && options.args.includes('log')) {
      launches.push(options.args[2]);
      onLaunch?.(db, launches.length);
    }
    return spawn.call(this, options);
  });
  return { store, root, add, init, commit, launches, sweep: opts => sweepQuietOfficeJobsAsync(store, { now, ...opts }) };
}

test('nonmatching handbacks share two reads per repository and refresh next sweep', async t => {
  const { root, add, init, commit, launches, sweep } = fixture(t);
  init();
  commit('unrelated');
  for (let i = 0; i < 100; i++) add('ticket-' + i);
  assert.deepEqual((await sweep()).handbackAnswered, []);
  assert.deepEqual(launches, [root, root]);
  commit('completed ticket-88');
  const result = await sweep();
  assert.deepEqual(result.handbackAnswered.map(a => a.label), ['ticket-88']);
  assert.equal(result.handbackAnswered[0].reason, 'git_commit');
  assert.equal(launches.length, 5, 'a possible hit requires fresh confirmation');
});

test('separate repositories keep separate logs, and failed reads retry on the next row', async t => {
  const { root, add, init, commit, launches, sweep } = fixture(t);
  const lab = path.join(root, 'lab');
  init(); // An unborn HEAD makes git log fail.
  init(lab);
  commit('completed ticket-beta', lab);
  add('ticket-alpha');
  add('ticket-beta');
  const result = await sweep();
  assert.deepEqual(result.handbackAnswered.map(a => a.label), ['ticket-beta']);
  assert.deepEqual(launches, [root, lab, root, root, lab]);
});

test('a due reminder always gets a fresh check', async t => {
  const { store, root, add, init, commit, launches, sweep } = fixture(t);
  init();
  commit('completed ticket-one');
  store.touch = () => { if (launches.length === 1) commit('completed ticket-two'); };
  add('ticket-one');
  add('ticket-two');
  const result = await sweep({ handbackReminderMs: 0 });
  assert.equal(result.handbackAnswered.length, 2);
  assert.deepEqual(launches, [root, root]);
});

test('a new commit in the main repository wins over a fallback after a cached miss', async t => {
  const { store, root, add, init, commit, sweep } = fixture(t);
  const lab = path.join(root, 'lab');
  init();
  init(lab);
  commit('completed ticket-one');
  commit('completed ticket-two in lab', lab);
  add('ticket-one');
  add('ticket-two');
  store.touch = () => {
    store.touch = () => {};
    commit('completed ticket-two in main');
  };
  const result = await sweep();
  const head = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  assert.equal(result.handbackAnswered.find(a => a.label === 'ticket-two').answerMessageId, 'commit:' + head.slice(0, 10));
});

test('an acknowledgement during Git confirmation takes precedence over a matching commit', async t => {
  const { store, add, init, commit, launches, sweep } = fixture(t, (db, count) => {
    if (count === 2) db.exec(`UPDATE office_jobs SET handback_answered_at = 'now',
      handback_answer_message_id = 'ack' WHERE label = 'ticket-two'`);
  });
  init();
  commit('finished ticket-two');
  add('ticket-one');
  add('ticket-two');
  const result = await sweep();
  assert.equal(launches.length, 2);
  assert.deepEqual(result.handbackAnswered, []);
  const row = store.db.prepare("SELECT handback_answer_message_id FROM office_jobs WHERE label = 'ticket-two'").get();
  assert.equal(row.handback_answer_message_id, 'ack');
});

test('a newly replaced handback cannot receive an old reminder', async t => {
  const { add, init, commit, sweep } = fixture(t, db => {
    db.exec("UPDATE office_jobs SET handback_message_id = 'new-handback'");
  });
  init();
  commit('unrelated');
  add('ticket-open');
  assert.deepEqual((await sweep({ handbackReminderMs: 0 })).handbackReminded, []);
});

test('a mid-sweep commit is found before log rotation, preserving handback order', async t => {
  const { store, add, init, commit, sweep } = fixture(t);
  init();
  commit('finished ticket-one and ticket-three');
  add('ticket-one');
  add('ticket-two');
  add('ticket-three');
  store.touch = () => {
    store.touch = () => {};
    commit('finished ticket-two');
  };
  const result = await sweep();
  assert.deepEqual(result.handbackAnswered.map(a => a.label), ['ticket-one', 'ticket-two', 'ticket-three']);
});
