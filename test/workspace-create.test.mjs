import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Workspace } from '../src/store.mjs';
import { initializeOrganization } from '../src/initializer.mjs';

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-create-'));
  const ws = new Workspace(dir);
  t.after(() => {
    ws.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return ws;
}

const create = ws => initializeOrganization(ws, { templateId: 'company-starter', name: 'Test office' });

test('fresh schema and initial data share one durable transaction', t => {
  const ws = fixture(t);
  const exec = DatabaseSync.prototype.exec;
  let creating = false, committed = false;
  t.mock.method(DatabaseSync.prototype, 'exec', function (sql) {
    if (/CREATE TABLE org\s*\(/i.test(sql)) {
      creating = true;
      assert.equal(this.prepare('PRAGMA synchronous').get().synchronous, 2);
      assert.equal(this.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
      assert.ok(this.isTransaction, 'schema would commit one statement at a time');
    }
    if (creating && sql === 'COMMIT') {
      assert.equal(this.prepare('SELECT count(*) AS n FROM seats').get().n, 4);
      assert.equal(ws.list().length, 0);
      committed = true;
      creating = false;
    }
    return exec.call(this, sql);
  });
  const store = create(ws);
  assert.ok(committed);
  const snapshot = store.snapshot();
  ws.close();
  const reopened = ws.get(store.id);
  assert.deepEqual(reopened.snapshot().seats, snapshot.seats);
  assert.deepEqual(reopened.snapshot().channels, snapshot.channels);
  assert.deepEqual(reopened.db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(reopened.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
});

test('a full disk during schema creation leaves no visible database or journal', t => {
  const ws = fixture(t);
  const exec = DatabaseSync.prototype.exec;
  t.mock.method(DatabaseSync.prototype, 'exec', function (sql) {
    if (/CREATE TABLE org\s*\(/i.test(sql)) exec.call(this, 'PRAGMA max_page_count = 2');
    return exec.call(this, sql);
  });
  assert.throws(() => create(ws), err => err.errcode === 13); // SQLITE_FULL
  assert.deepEqual(fs.readdirSync(ws.orgDir), []);
});
