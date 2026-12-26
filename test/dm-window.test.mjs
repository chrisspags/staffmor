import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { contiguousReadThrough, mergeHistory } from '../public/latest-reading.mjs';

// Exercise the browser's actual helpers, with no network, timers or writable office.
const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const gap = source.slice(source.indexOf('function historyGapCursor('), source.indexOf('function readingEntryPlace('));
const helpers = gap + source.slice(source.indexOf('const DM_PAGE_ROWS='), source.indexOf('function renderFeed('));
function setup() {
  const S = { openDetails: new Set() };
  const context = {
    S, document: { activeElement: null }, speakerOf: m => m.name, isMessageTracked: () => false,
    renderMessage: m => ({ id: 'msg-' + m.id, classList: { contains: () => false } }),
    feedTextOpen: new Set(), trackingMessageIds: new Set(), h: (tag, props) => props,
  };
  return { ...context, ...runInNewContext(helpers + '\n({dmWindowStart, dmMessageRow})', context) };
}
const message = i => ({ id: 'm'+i, seq: i+1, author: 'assistant', channelId: 'dm', kind: 'message', text: String(i) });
const feed = { contains: () => false, querySelector: selector => selector.includes('data-seq') };

test('the rolling tail preserves full history and read evidence', () => {
  const { dmWindowStart } = setup();
  const page = { followingLatest: true };
  const rows = Array.from({length:5000}, (_, i) => message(i));
  assert.equal(dmWindowStart(rows, page, null), 4900);
  assert.equal(rows.length, 5000);
  const ready = {coverage:[{afterSeq:0,throughSeq:5000}], seen:new Set([1,2,5000])};
  assert.equal(contiguousReadThrough(rows, ready, 'owner'), 2);
  const more = mergeHistory(rows, [message(5000)]);
  assert.equal(dmWindowStart(more, page, feed), 4901);
  page.followingLatest = false;
  assert.equal(dmWindowStart([...more, message(5001)], page, feed), 4901);
  page.dmFirst = null; // local history exhausted, now prepend a network page
  assert.equal(dmWindowStart([message(-1),...more], page, feed), 0);
});

test('a pinned, saved, focused or nested row stays reachable', () => {
  const { dmWindowStart, S } = setup();
  const page = { followingLatest: true };
  const rows = Array.from({length:240}, (_, i) => message(i));
  rows[140].dmThreadRoot = rows[139].id;
  assert.equal(dmWindowStart(rows, page, null), 139);
  S.feedEntry = {saved:{anchor:{id:'msg-m41'}}};
  assert.ok(dmWindowStart(rows, page, null) <= 41);
  S.feedEntry = null;
  S.pinned = {messageId:'m3'};
  assert.equal(dmWindowStart(rows, page, null), 0);
  S.pinned = null;
  assert.equal(dmWindowStart(rows, page, {...feed,contains:()=>true}), 0);
  assert.equal(dmWindowStart(rows, page, feed), 139);
});

test('a missing range at the seam still has both endpoints', () => {
  const { dmWindowStart } = setup();
  const rows = Array.from({length:240}, (_, i) => message(i < 140 ? i : i + 20));
  const page = {followingLatest:true, coverage:[{afterSeq:0,throughSeq:140},{afterSeq:160,throughSeq:260}]};
  assert.equal(dmWindowStart(rows, page, null), 139);
  page.followingLatest = false;
  const filled = mergeHistory(rows, Array.from({length:20}, (_, i) => message(140+i)));
  assert.equal(dmWindowStart(filled, page, feed), 139);
});

test('reuse only unmodified local owner rows, with current controls, receipts and quotes', () => {
  const { dmMessageRow, S, trackingMessageIds, feedTextOpen } = setup();
  const m = message(2), ctx = {}, cache = {channelId:'dm', date:'today', previous:new Map(), turns:new Map()};
  const old = dmMessageRow(m, ctx, cache);
  cache.previous.set(old.id, old);
  const render = () => dmMessageRow({...m}, ctx, cache);
  assert.equal(render(), old);
  for (const update of [{text:'edit'},{edited:{edits:1}},{attachments:[{}]},{reactions:[{}]},{name:'new'},{delivery:{}},{dmThreadRoot:'m1'},{channelId:'other'}])
    assert.notEqual(dmMessageRow({...m,...update},ctx,cache), old);
  for (const set of [trackingMessageIds, feedTextOpen, S.openDetails]) {
    set.add(m.id); assert.notEqual(render(), old); set.clear();
  }
  for (const key of ['receipt','replyRef']) {
    ctx[key] = {outerHTML:'updated'}; assert.notEqual(render(), old); delete ctx[key];
  }
  cache.turns.set(m.id, {}); assert.notEqual(render(), old);
  cache.turns.clear(); assert.equal(render(), old);
  assert.notEqual(dmMessageRow(m, ctx, null), old);
});

test('retry the same failed DM history page only once per fresh upward gesture', () => {
  const page = {more:true,minimumSeq:54,error:{cursor:54,gap:false}};
  const feed = {dataset:{dmScope:'dm'},scrollTop:50,querySelector:()=>null,querySelectorAll:()=>[]};
  const route = {view:'channel',channelId:'dm',readingRevision:1,olderAtRevision:1};
  const noop = () => {};
  let requests = 0;
  const scroll = runInNewContext(source.slice(source.indexOf('function onFeedScroll('), source.indexOf('async function jumpToLatest(')) + '\nonFeedScroll', {
    S:{route}, document:{querySelector:()=>feed}, ofAfterDraw:noop, latestPage:()=>page,
    captureFeed:()=>({atBottom:false}), chronologicalConversation:()=>true, channelById:()=>({kind:'direct'}),
    syncReadingJump:noop, keepReadingPlace:noop, markRead:noop, roomFilterFor:()=>({}), roomFilterable:()=>false,
    loadOlderMessages:()=>requests++,
  });
  const fire = () => scroll({currentTarget:feed});
  fire(); assert.equal(requests,0);
  route.readingRevision++; fire(); fire(); fire(); assert.equal(requests,1);
  route.readingRevision++; page.error.gap = true; fire(); assert.equal(requests,1);
  page.error.gap = false; page.error.cursor = 53; fire(); assert.equal(requests,1);
  page.error.cursor = 54; delete feed.dataset.dmScope; fire(); assert.equal(requests,1);
});
