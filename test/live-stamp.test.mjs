import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OrgStore } from '../src/store.mjs';
import { readRoomHeads, agentLiveStamp } from '../src/live-stamp.mjs';

test('a live agent sees only its newest visible message, even when room heads are reused', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE channels(id TEXT PRIMARY KEY, kind TEXT, seat_id TEXT);
    CREATE TABLE messages(seq INTEGER PRIMARY KEY, channel_id TEXT);
    CREATE INDEX messages_by_channel ON messages(channel_id, seq);
    CREATE TABLE channel_members(channel_id TEXT, seat_id TEXT);
    CREATE TABLE seats(id TEXT PRIMARY KEY, shared_only INTEGER);
    CREATE TABLE wp_personal_rooms(channel_id TEXT);
    CREATE TABLE wp_personal_seats(seat_id TEXT);
    CREATE TABLE wp_both_seats(seat_id TEXT);
    CREATE TABLE mention_conversations(channel_id TEXT PRIMARY KEY, participants TEXT);
    CREATE TABLE seat_activity(seat_id TEXT);
    CREATE TABLE seat_activity_turns(at TEXT);
    INSERT INTO seats VALUES ('first', 0), ('second', 0);
    INSERT INTO channels VALUES ('empty','room',NULL), ('open','room',NULL),
      ('private','room',NULL), ('personal','room',NULL), ('dm','direct','second');
    INSERT INTO channel_members VALUES ('private','second'), ('personal','first');
    INSERT INTO wp_personal_rooms VALUES ('personal');
  `);
  const store = new OrgStore(db, 'test', undefined, { init: false });
  const first = { seatId: 'first' }, second = { seatId: 'second' };
  assert.equal(agentLiveStamp(store, first, readRoomHeads(store)), 'a:0');
  db.exec("INSERT INTO messages VALUES (1,'private'), (2,'open'), (3,'private'), (4,'personal'), (5,'dm')");
  const heads = readRoomHeads(store);
  assert.equal(agentLiveStamp(store, first, heads), 'a:2');
  assert.equal(agentLiveStamp(store, second, heads), 'a:5');

  // No messages arrive while membership, domain and direct access change.
  db.exec("INSERT INTO channel_members VALUES ('private','first')");
  assert.equal(agentLiveStamp(store, first, heads), 'a:3');
  db.exec("INSERT INTO wp_both_seats VALUES ('first')");
  assert.equal(agentLiveStamp(store, first, heads), 'a:4');
  db.exec("UPDATE channels SET seat_id='first' WHERE id='dm'");
  assert.equal(agentLiveStamp(store, first, heads), 'a:5');
  assert.equal(agentLiveStamp(store, second, heads), 'a:3');
  db.exec("INSERT INTO channel_members VALUES ('open','first'); DELETE FROM channel_members WHERE seat_id='second'");
  assert.equal(agentLiveStamp(store, second, heads), 'a:0');
  db.exec("INSERT INTO messages VALUES (6,'empty')");
  assert.equal(agentLiveStamp(store, second, readRoomHeads(store)), 'a:6');
});
