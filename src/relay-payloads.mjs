import {modelSettingsView,saveModelChoice} from './model-settings.mjs';
import { conversationHistory, conversationIdentity } from './conversation-history.mjs';
import {STAFFMOR_SUMMARY} from './staffmor-context-summary.mjs';
import { stageMedia, readStagedMedia, discardMedia, CHAT_MEDIA, publicMediaCapability } from './message-media.mjs';
import { createHash } from 'node:crypto';
import { isId } from './ids.mjs';
import { requireFeature } from './features.mjs';

export const STATE_FORMAT = 'staffmor.office-state';
export const ACTION_FORMAT = 'staffmor.device-action';
export const PAYLOAD_VERSION = 1;
export const HOME_VERSION = 1;
export const ACTION_TYPES = ['fetch', 'post', 'mention-post', 'conversation-task', 'read', 'seen', 'clear', 'answer', 'inbox-decision', 'inbox-decision-repair', 'blocker-action', 'model-settings', 'task-control', 'draft', 'settings', 'job', 'direct', 'priority', 'priorities', 'inbox-clear', 'open-direct', 'chats', 'pair', 'appearance', 'media', 'staffmor-summary', 'agent-stream', 'catalog', 'broadcast'];
const HOME_HISTORY = 5;
const HISTORY_PAGE = 10;
const HOME_WORK = 3;
const WORK_ORDER = ['blocked', 'working', 'planned', 'completed', 'shipped'];
const STATE_LIMIT = 96 * 1024;
const stateBytesLogged = new Map();
const STATE_HEADROOM = 16 * 1024;
const STATE_BASE_LIMIT = STATE_LIMIT - STATE_HEADROOM - 1024;
const REPLY_LIMIT = 96 * 1024;
const THREAD_BYTES = 64 * 1024;
const ATTACHMENT_PIECE = 64 * 1024;
const clip = (t, n) => (typeof t !== 'string' ? t : t.length > n ? t.slice(0, n - 1) + '…' : t);
export const overviewLine = (t, n = 160) => {
  if (typeof t !== 'string') return t;
  const line = t.split(/\r?\n/).find(v => v.trim())?.trim() || '';
  return line.length > n ? line.slice(0, n - 1) + '…' : line.length < t.length ? line + '…' : line;
};

export const retryKey = (deviceId, actionId) => 'relay-' + createHash('sha256').update(deviceId + ':' + actionId).digest('base64url').slice(0, 43);

export function memberState(store,memberId,options={}) {
  let warmed = null;
  if (!store.db.isTransaction) {
    store.messageTotals(); store.channelStates({ memberId });
    try { warmed = store.personalOverviewAndAttention({ memberId }); } catch { warmed = null; }
  }
  store.db.exec('SAVEPOINT staffmor_member_state');
  try {
    const state = buildMemberState(store,memberId,{...options,warmed});
    const bytes = Buffer.byteLength(JSON.stringify(state)), last = stateBytesLogged.get(memberId);
    if (last === undefined || Math.abs(bytes - last) >= 4096 || bytes >= 0.8 * STATE_LIMIT) { stateBytesLogged.set(memberId, bytes); console.error('Staffmor relay: state built member=' + memberId + ' bytes=' + bytes + ' cap=' + STATE_LIMIT); }
    return state;
  }
  finally { store.db.exec('RELEASE staffmor_member_state'); }
}
function buildMemberState(store, memberId, { devices = null, onboarding = null, warmed = null } = {}) {
  const member = store.requireActiveMember(memberId);
  const owner = member.role === 'owner';
  const snap = store.snapshot();
  const hidden = store.hiddenFrom(member);
  const states = new Map(store.channelStates({ memberId: member.id }).map((c) => [c.channelId, c]));
  const { overview: ov, attention: att } = warmed ?? store.personalOverviewAndAttention({ memberId: member.id });
  const seatName = (id) => (snap.seats.find((s) => s.id === id) || {}).name || null;
  const who = (m) => (m.author === 'owner' ? (m.memberId === member.id ? 'You' : (store.member(m.memberId) || { name: 'A teammate' }).name) : m.author === 'assistant' ? seatName(m.speakerSeatId) || 'Staffmor' : m.author === 'staffmor' ? 'Staffmor' : 'Simulator');
  const threadOf = (id) => {
    const root = store.messageRow(id);
    const rows = store.db.prepare('SELECT * FROM messages WHERE reply_to = ? AND channel_id = ? ORDER BY seq DESC LIMIT 10').all(root.id, root.channel_id);
    return rows.reverse().map((r) => store.messageView(r)).map((m) => ({ id: m.id, who: who(m), kind: m.kind, text: overviewLine(m.text), at: m.createdAt }));
  };
  const item = (i, withThread) => ({
    id: i.id,
    rev: i.updatedAt,
    taskControl: {progress:i.progress,completion:i.completion,version:1,revision:i.revision,title:i.title,archived:i.archived,archivedAt:i.archivedAt,editedAt:i.editedAt,running:i.running,executionStop:i.executionStop,resumeCheckpoint:i.resumeCheckpoint},
    ...(withThread&&i.blocker?.decision?{blocker:i.blocker}:{}),
    state: i.state,
    task: overviewLine(i.task, 280),
    channel: { id: i.channelId, name: i.channel },
    assignee: i.assignee ? { ...(i.assignee.seatId != null ? { seatId: i.assignee.seatId } : {}), name: i.assignee.name, platform: i.assignee.platform || null, staffmor: Boolean(i.assignee.staffmor) } : null,
    request: i.request ? { id: i.request.id, text: overviewLine(i.request.text, 280), at: i.request.createdAt } : null,
    lastReport: i.lastReport ? { text: overviewLine(i.lastReport.text, 280), at: i.lastReport.createdAt } : null,
    thread: withThread ? threadOf(i.id) : [],
  });
  const conversations = snap.channels
    .filter((c) => !hidden.has(c.id))
    .map((c) => {
      const s = states.get(c.id) || { unread: 0, lastReadSeq: 0 };
      const last = store.latestMessage(c.id);
      return {
        id: c.id,
        kind: c.kind,
        name: c.name,
        purpose: overviewLine(c.purpose || '', 280),
        ...(c.private ? { private: true, conversation: Boolean(c.conversation) } : {}),
        ...(c.private && c.conversation ? { seatIds: c.seatIds || [] } : {}),
        ...(c.participantIds?{participantIds:c.participantIds,groupDirect:c.groupDirect}:{}),
        ...(c.kind === 'direct' ? { seatId: c.seatId || null, staffmor: Boolean(c.staffmor), ownerDecision:c.ownerDecision||null } : {}),
        unread: s.unread,
        lastReadSeq: s.lastReadSeq,
        firstUnread: s.firstUnread || null,
        receiptRevision: receiptRevision(store, member, c.id),
        last: last ? { messageId: last.id, seq: last.seq, who: who(last), text: overviewLine(last.text, 140), at: last.createdAt } : null,
      };
    });
  const settings = store.settings({ memberId: member.id });
  const activityView = part(() => store.activityView());
  const activity = activityView?.seats;
  const state = {
    format: STATE_FORMAT,
    version: PAYLOAD_VERSION,
    office: { orgId: snap.org.id, name: snap.org.name },
    member: { id: member.id, name: member.name, role: owner ? 'owner' : 'member' },
    revision: snap.org.updatedAt,
    activityFreshForMs: activityView?.freshForMs || null,
    activityVersion: activityView?.version || null,
    staffmor: { activity: activityOf(activity, 'staffmor'), connection: part(() => store.connectionView(null)) },
    access: { syncedAt: new Date(store.clock().getTime()).toISOString(), validUntil: (store.entitlement && store.entitlement.license && store.entitlement.license.validUntil) || null },
    chatMedia: publicMediaCapability(store),
    staffmorSummary: STAFFMOR_SUMMARY,
    notifications: store.notificationCounts({memberId:member.id}),
    can: { taskControl:owner, answer: owner, post: true, fetch: true, read: true, seen: true, clear: true, channelEntryAck: true, draft: true, settings: true, follow: true },
    needsYou: owner ? ov.needsOwner.slice(0, 20).map((i) => item(i, true)) : [],
    inProgress: ov.inProgress.slice(0, 20).map((i) => item(i, false)),
    finished: att.updates.slice(0, 20).map((u) => ({ id: u.id, rev: u.revision, title: clip(u.title, 280), summary: overviewLine(u.summary, 280), by: u.author, channelId: u.channelId, at: u.createdAt })),
    conversations,
    team: snap.seats.filter((s) => s.enabled).map((s) => ({ seatId: s.id, name: s.name, job: clip(s.job, 280), platform: s.platform, activity: activityOf(activity, s.id), connection: part(() => store.agentState(s.id).connection), conversations: conversations.filter((c) => c.conversation && c.seatIds.includes(s.id)).map((c) => c.id), sharedOnly: Boolean(s.sharedOnly) })),
    drafts: store.drafts({ memberId: member.id }).slice(0, 20).map((d) => ({ scope: d.scope, body: clip(d.body, 4000), updatedAt: d.updatedAt })),
    settings: { startIn: settings.startIn, teamCollapsed: settings.teamCollapsed, panelCollapsed: settings.panelCollapsed, sectionOrder: settings.sectionOrder },
  };
  state.nativeLock = null;
  state.counts = { needsYou: state.needsYou.length, inProgress: ov.inProgress.length, finished: state.finished.length, unread: conversations.reduce((n, c) => n + c.unread, 0) };
  Object.assign(state.can, { inboxDecision:owner, job: owner, direct: owner, priority: owner, priorities: owner, inboxClear: owner, openDirect: true, chats: true, appearance: owner });
  state.home = {
    version: HOME_VERSION,
    appearance: part(() => appearanceView(store)),
    appearanceActions: {version:1,presets:owner,preserveLogo:true,revisioned:true},
    inbox: owner ? part(() => inboxView(store, member, 0, HOME_HISTORY)) : null,
    priorities: part(() => prioritiesView(store, member, HOME_WORK)),
    order: part(() => orderView(store, member)),
    connectedApps: owner ? connectedApps(devices, member.id, store) : null,
    onboarding: owner && onboarding?.version === 1 && onboarding.scope?.orgId === snap.org.id && onboarding.scope?.ownerMemberId === member.id ? onboarding : null,
    composer: owner
      ? { staffmor: true, rooms: conversations.filter((c) => c.kind === 'room' && !c.conversation).map((c) => c.id), agents: state.team.filter((t) => !t.sharedOnly).map((t) => t.seatId) }
      : { staffmor: false, rooms: [], agents: [] },
  };
  state.can.pair = Boolean(state.home.connectedApps?.actions.add.supported);
  const workProgress = new Map(state.needsYou.map(i => [i.id, i.taskControl.progress]));
  const projectCurrentProgress = () => {
    const pending = new Map((state.home.inbox?.pending || []).map(p => [p.itemId, p.progress]));
    for (const i of state.needsYou) {
      const progress = workProgress.get(i.id);
      if (progress && pending.has(i.id) && JSON.stringify(progress) === JSON.stringify(pending.get(i.id))) delete i.taskControl.progress;
      else i.taskControl.progress = progress;
    }
  };
  projectCurrentProgress();
  if (state.home.inbox?.historyCounts.total > HOME_HISTORY) state.home.inbox.history = [];
  const shrinks = [
    () => state.needsYou.forEach((i) => (i.thread = i.thread.slice(-3))),
    () => state.home.inbox?.historyCounts.total > HOME_HISTORY && (state.home.inbox.history = state.home.inbox.history.slice(0, 1)),
    () => state.home.inbox?.historyCounts.total > HOME_HISTORY && (state.home.inbox.history = []),
    () => (state.finished = state.finished.slice(0, 5)),
    () => (state.inProgress = state.inProgress.slice(0, 5)),
    () => state.needsYou.forEach((i) => (i.thread = [])),
    () => state.home.priorities && state.home.priorities.items.forEach((x) => (x.work = x.work.slice(0, 1))),
  ];
  for (const shrink of shrinks) {
    if (Buffer.byteLength(JSON.stringify(state)) <= Math.min(STATE_BASE_LIMIT,snapshotBudget(state)-1024)) break;
    shrink();
    projectCurrentProgress();
  }
  return state;
}

export function snapshotGrowthCost(state) {
  const largest = arrays => arrays.flatMap(rows => Array.isArray(rows) && rows.length ? rows.map(row => Buffer.byteLength(JSON.stringify(row))) : []);
  const work = largest([state.needsYou,state.inProgress,state.finished]);
  const inbox = largest([state.home?.inbox?.pending,state.home?.inbox?.history]);
  return (work.length ? 5 * (Math.max(...work) + 1) : 0) + (inbox.length ? 5 * (Math.max(...inbox) + 1) : 0);
}
const snapshotBudget = state => Math.min(STATE_LIMIT-STATE_HEADROOM,STATE_LIMIT-4096-snapshotGrowthCost(state));

function receiptRevision(store, member, channelId) {
  const rows = store.db.prepare(`SELECT n.id, n.message_id, n.acked_at, o.delivery, o.delivered_at,
    o.read_at, o.uncertain_at, o.declined_at FROM notices n
    JOIN messages m ON m.id = n.message_id LEFT JOIN notice_outcomes o ON o.notice_id = n.id
    WHERE m.channel_id = ? AND (m.member_id = ? OR (m.member_id IS NULL AND ? = 1))
    AND m.author = 'owner' AND m.kind = 'message'
    ORDER BY n.seq`).all(channelId, member.id, member.role === 'owner' ? 1 : 0);
  return createHash('sha256').update(JSON.stringify(rows.map(r=>({...r,work:store.conversationActivityFor(r.message_id)})))).digest('hex');
}

export function connectedApps(devices, memberId, store) {
  const row = store.orgRow();
  let supported = false;
  try { requireFeature(row.plan,'devices.pair',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});supported=Boolean(devices?.available); } catch {   }

  return {
    version: 1,
    state: devices ? devices.lastError || !devices.available ? 'unavailable' : 'available' : 'unknown',
    devices: devices && Array.isArray(devices.devices)
      ? devices.devices.filter(d => d.memberId === memberId).map(d => ({ deviceId: d.deviceId, name: d.name, pairedAt: d.pairedAt, state: 'paired' })) : null,
    apps: store.connectorApps(),
    actions: { add: { supported, type:'pair',kind:'device',permission:'owner' }, invite: { supported, type:'pair',kind:'invite',permission:'owner' } },
    invitations: supported ? store.members().filter(m => m.state === 'invited').map(m => ({memberId:m.id,name:m.name,expiresAt:m.inviteExpiresAt})) : null,
  };
}

function part(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

function appearanceView(store) {
  const a = store.appearance();
  const row = a.logo ? store.officeAsset(a.logo.id) : null;
  return {
    revision: a.revision,
    preset: a.preset,
    frame: a.frame,
    accent: a.accent,
    highlight: a.highlight,
    logo: row ? { id: row.id, mime: row.mime, size: row.size, sha256: row.sha256, width: row.width, height: row.height, wide: a.logo.wide } : null,
  };
}

function inboxView(store, member, offset, limit) {
  const box = store.inbox({ memberId: member.id, historyOffset: offset, historyLimit: limit });
  const seen = (x) => !x.channelId || store.canSee(member, x.channelId);
  return {
    pendingCount: box.pendingCount,
    actionableCount: box.actionableCount,
    pending: box.pending.filter(seen).slice(0, 20).map((p) => ({ requestId: p.requestId, itemId: p.itemId, seq: p.seq, channelId: p.channelId, channel: p.channel || null, from: p.from, question: clip(p.question, 1000), task: clip(p.task, 200), askedAt: p.askedAt, progress:p.progress||null, blocker:p.blocker||null, imported: Boolean(p.imported), answer: p.answer ? { text: clip(p.answer.text, 400), at: p.answer.at } : null })),
    history: box.history.filter(seen).map((x) => ({ requestId: x.requestId, itemId: x.itemId, channelId: x.channelId, channel: x.channel || null, disposition: x.disposition, at: x.at, from: x.from, question: clip(x.question, 400), task: clip(x.task, 200), askedAt: x.askedAt, decision:x.decision||null, blocker:x.blocker||null, answer: x.answer ? { text: clip(x.answer.text, 400), at: x.answer.at } : null })),
    historyOffset: box.historyOffset,
    historyCounts: box.historyCounts,
  };
}

function prioritiesView(store, member, workLimit = null) {
  const p = store.priorities({ viewer: { member } });
  const byOrder = (a, b) => WORK_ORDER.indexOf(a.status) - WORK_ORDER.indexOf(b.status) || (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0);
  const work = (w) => ({ id: w.id, title: clip(w.title, 200), summary: clip(w.summary, 400), status: w.status, owner: w.owner ? w.owner.name : null, channelId: w.channelId, channel: w.channel, messageId: w.messageId, updatedAt: w.updatedAt });
  return {
    revision: p.revision,
    items: p.items.map((x) => {
      const n = (st) => x.work.filter((w) => w.status === st).length;
      const sorted = [...x.work].sort(byOrder);
      return {
        slot: x.slot,
        version: x.version,
        title: x.title,
        note: clip(x.note, 600),
        updatedAt: x.updatedAt,
        completed: x.completed,
        completedAt: x.completedAt,
        progress: { done: n('completed') + n('shipped'), total: x.work.length },
        counts: { blocked: n('blocked'), working: n('working'), planned: n('planned'), done: n('completed') + n('shipped') },
        latestAt: x.work.reduce((a, w) => (!a || w.updatedAt > a ? w.updatedAt : a), null),
        work: (workLimit == null ? sorted : sorted.slice(0, workLimit)).map(work),
      };
    }),
    accomplished: p.accomplished.slice(0, 5).map((c) => ({ slot: c.slot, version: c.version, title: c.title, completedAt: c.completedAt })),
    ...(workLimit == null ? { previousWork: p.previousWork.map((w) => ({ ...work(w), slot: w.slot, priorityVersion: w.priorityVersion })) } : {}),
  };
}

function orderView(store, member) {
  const s = store.settings({ memberId: member.id });
  const chats = store.chatPrefs({ memberId: member.id });
  const rail = store.railRows(member);
  return {
    sectionOrder: s.sectionOrder,
    chatOrder: s.chatOrder,
    pinned: chats.filter((c) => c.pinned && rail.pins.has(c.channelId)).map((c) => c.channelId),
    order: s.chatOrder === 'manual' ? chats.filter((c) => !c.pinned && c.position != null && rail.others.has(c.channelId)).map((c) => c.channelId) : null,
  };
}

function activityOf(seats, seatId) {
  const a = seats ? seats[seatId] : null;
  return a ? { state: a.state, label: a.label, observedAt: a.observedAt, stale: a.stale } : null;
}

const UNREADABLE = 'The office could not read that request, so nothing was changed. Reload this page and try again.';
const reject = (reason, message) => ({ status: 'rejected', reason, ...(message || reason === 'INVALID' ? { reply: { message: message || UNREADABLE } } : {}) });
const refusalCode = (e) => (typeof e?.code === 'string' && /^[A-Z][A-Z0-9_]{1,59}$/.test(e.code) ? { code: e.code } : {});
const strField = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;

export function applyDeviceAction(store, { memberId, deviceId, actionId, payload, stillBound=()=>true }) {
  let member;
  try {
    member = store.requireActiveMember(memberId);
  } catch (e) {
    if (e && e.code === 'NOT_A_MEMBER') return reject('REVOKED');
    throw e;
  }
  if (!payload || typeof payload !== 'object' || payload.format !== ACTION_FORMAT || payload.version !== PAYLOAD_VERSION || !ACTION_TYPES.includes(payload.type)) {
    return reject('INVALID', 'The action must be ' + ACTION_FORMAT + ' version ' + PAYLOAD_VERSION + ' with a type of ' + ACTION_TYPES.join(', ') + '.');
  }
  const key = retryKey(deviceId, actionId);
  const visible = (channelId) => typeof channelId === 'string' && isId('chan', channelId) && store.canSee(member, channelId);
  try {
    const p = payload;
    let reply;
    switch (p.type) {
      case 'appearance': {
        if (member.role !== 'owner') return reject('NOT_ALLOWED');
        if (p.op !== 'preset' || Object.keys(p).some(k => !['format','version','type','op','preset','baseRevision'].includes(k))) return reject('INVALID','Choose a named palette without changing the logo.');
        if (!Number.isSafeInteger(p.baseRevision) || p.baseRevision < 0 || !['staffmor','splash','neutral','harbor','plum'].includes(p.preset)) return reject('INVALID','Use a named palette and the current appearance revision.');
        try {
          const out = store.saveAppearancePreset({clientId:key,baseRevision:p.baseRevision,preset:p.preset,memberId:member.id});
          reply = {appearance:appearanceView(store),replayed:Boolean(out.replayed)};
        } catch(e) {
          if(e.code==='APPEARANCE_CHANGED') return {status:'rejected',reason:'SUPERSEDED',reply:{message:e.message,appearance:appearanceView(store)}};
          if(e.code==='CLIENT_ID_REUSED') return reject('INVALID',e.message);
          throw e;
        }
        break;
      }
      case 'staffmor-summary': {
        const allowed=['format','version','type','op','about','messageId','sourceRevision','intent'];
        if(Object.keys(p).some(k=>!allowed.includes(k))) return reject('INVALID','Use the scoped summary fields.');
        if(p.op==='snapshot') reply=store.staffmorSummarySnapshot({memberId:member.id,about:p.about});
        else if(p.op==='prepare') reply=store.prepareStaffmorSummary({memberId:member.id,about:p.about,clientId:key,sourceRevision:p.sourceRevision??null,intent:p.intent});
        else if(p.op==='status') reply=store.staffmorSummaryStatus({memberId:member.id,about:p.about,messageId:p.messageId,sourceRevision:p.sourceRevision});
        else return reject('INVALID','Use snapshot, prepare or status.');
        break;
      }
      case 'pair': return reject('INVALID','Pairing requires the verified asynchronous relay pump.');
      case 'fetch': {
        if (p.what === 'attachment') {
          const a = typeof p.attachmentId === 'string' ? store.attachment(p.attachmentId) : null;
          if (!a || !visible(a.channel_id)) return reject('NOT_ALLOWED');
          const variant=p.variant||'original';
          const data = store.attachmentBytes(a,variant);
          if (!data) return reject('INVALID', 'That image is missing from the office computer.');
          const offset = Number.isInteger(p.offset) && p.offset >= 0 && p.offset <= data.length ? p.offset : 0;
          const piece = data.subarray(offset, offset + ATTACHMENT_PIECE);
          reply = { attachmentId: a.id, name: a.name, mime:variant==='text'?'text/plain':variant==='preview'&&a.preview_sha256?'image/png':a.mime, size:data.length, sha256:variant==='text'?a.text_sha256:variant==='preview'&&a.preview_sha256?a.preview_sha256:a.sha256, original:{size:a.size,sha256:a.sha256},variant,offset, length: piece.length, data: piece.toString('base64'), next: offset + piece.length < data.length ? offset + piece.length : null };
        } else if (p.what === 'logo') {
          const look = store.appearance();
          const row = look.logo ? store.officeAsset(look.logo.id) : null;
          if (!row) return reject('NOT_ALLOWED');
          if (p.logoId != null && p.logoId !== row.id) return reject('SUPERSEDED', 'The office has a newer logo. Refresh to get it.');
          const data = store.officeAssetBytes(row);
          if (!data) return reject('INVALID', 'The logo is missing from the office computer.');
          const offset = Number.isInteger(p.offset) && p.offset >= 0 && p.offset <= data.length ? p.offset : 0;
          const piece = data.subarray(offset, offset + ATTACHMENT_PIECE);
          reply = { logoId: row.id, mime: row.mime, size: row.size, sha256: row.sha256, offset, length: piece.length, data: piece.toString('base64'), next: offset + piece.length < data.length ? offset + piece.length : null };
        } else if (p.what === 'inbox-history') {
          if (member.role !== 'owner') return reject('NOT_ALLOWED');
          const offset = Number.isInteger(p.offset) && p.offset >= 0 ? p.offset : 0;
          const limit = Number.isInteger(p.limit) && p.limit > 0 && p.limit <= HISTORY_PAGE ? p.limit : HISTORY_PAGE;
          const box = inboxView(store, member, offset, limit);
          reply = { history: box.history, historyOffset: box.historyOffset, historyCounts: box.historyCounts, pendingCount: box.pendingCount };
        } else if (p.what === 'priority') {
          if (![1, 2, 3].includes(p.slot)) return reject('INVALID', '"slot" must be 1, 2 or 3.');
          const all = prioritiesView(store, member);
          reply = { revision: all.revision, priority: all.items[p.slot - 1], previousWork: all.previousWork.filter((w) => w.slot === p.slot), accomplished: all.accomplished.filter((c) => c.slot === p.slot) };
        } else if(p.what==='conversation-tasks'){
          if(!visible(p.channelId))return reject('NOT_ALLOWED');
          reply=store.conversationTasks({conversationId:p.channelId,viewer:{member},selectedTaskId:p.selectedTaskId??null,before:p.before??null,limit:p.limit??20});
          const taskWindow=reply.selectedTask?.messageWindow;
          if(taskWindow)taskWindow.messages=taskWindow.messages.map(m=>wire(m,store,member));
        } else if (p.what === 'task-instruction') {
          if (!visible(p.channelId) || !isId('msg', p.rootId)) return reject('NOT_ALLOWED');
          const t = conversationHistory(store, { channelId:p.channelId, rootId:p.rootId, memberId:member.id });
          if (!t.root || t.root.id!==p.rootId || t.root.channelId!==p.channelId) return reject('NOT_ALLOWED');
          const text=String(t.root.text||''),revision=createHash('sha256').update(text).digest('hex');
          if (p.revision!=null && p.revision!==revision) return reject('SUPERSEDED','The original instruction changed. Read it again.');
          const offset=p.offset??0;
          if (!Number.isSafeInteger(offset)||offset<0||offset>text.length) return reject('INVALID');
          const part=text.slice(offset,offset+4096),next=offset+part.length;
          reply={format:'staffmor.task-instruction',version:1,channelId:p.channelId,rootId:p.rootId,revision,offset,total:text.length,text:part,next:next<text.length?next:null};
        } else if (p.what === 'thread') {
          if (!visible(p.channelId) || !isId('msg', p.rootId)) return reject('NOT_ALLOWED');
          if (p.before != null && (!Number.isSafeInteger(p.before) || p.before < 1)) return reject('INVALID', 'Ask for the replies before one of this thread\'s messages.');
          const t = conversationHistory(store, { channelId: p.channelId, rootId: p.rootId, memberId: member.id });
          const root = wire(t.root, store, member), whole = p.before == null ? { root, replies: t.replies.map((m) => wire(m, store, member)), participants:t.participants } : null;
          if (whole && Buffer.byteLength(JSON.stringify(whole)) <= REPLY_LIMIT) reply = whole;
          else {
            const within = p.before != null ? t.replies.filter((m) => m.seq < p.before) : t.replies, sent = [];
            let room = THREAD_BYTES - Buffer.byteLength(JSON.stringify({ root, participants: t.participants }));
            for (let i = within.length - 1; i >= 0; i--) { const w = wire(within[i], store, member), n = Buffer.byteLength(JSON.stringify(w)) + 1; if (sent.length && n > room) break; sent.unshift(w); room -= n; }
            reply = { root, replies: sent, participants:t.participants, ...(within.length > sent.length ? { more: true, before: sent[0].seq, earlier: within.length - sent.length } : {}) };
          }
        } else {
          if (!visible(p.channelId)) return reject('NOT_ALLOWED');
          const requestedLimit = Number.isInteger(p.limit) && p.limit > 0 && p.limit <= 50 ? p.limit : 30;
          const room=store.channel(p.channelId),direct=room?.kind==='direct',limit=direct||room?.conversation===1?Math.min(10,requestedLimit):requestedLimit;
          if (p.follow != null && typeof p.follow !== 'boolean') return reject('INVALID', 'Follow must be true or false.');
          if (p.unread != null && typeof p.unread !== 'boolean') return reject('INVALID', 'Unread landing must be true or false.');
          if (p.arrivalsAfter != null && (!Number.isSafeInteger(p.arrivalsAfter) || p.arrivalsAfter < 0)) return reject('INVALID', 'The arrival cursor must be a nonnegative whole number.');
          if (p.unread && p.before != null) return reject('INVALID', 'Unread landing cannot be combined with older-history navigation.');
          const state = store.channelStates({ memberId: member.id }).find(c => c.channelId === p.channelId);
          const anchor = p.unread ? state?.firstUnread || null : null;
          const page = conversationHistory(store, { memberId: member.id, channelId: p.channelId, order: 'storage', latest: !anchor, limit, displayable:direct&&!anchor, around: anchor?.messageId || null, before: Number.isInteger(p.before) && p.before > 0 ? p.before : null });
          const observedThroughSeq = store.latestMessage(p.channelId)?.seq || 0;
          const newer = Boolean(page.messages.length && page.messages.at(-1).seq < observedThroughSeq);
          reply = { channelId: p.channelId, messages: page.messages.filter((m) => m.kind !== 'note').map((m) => wire(m, store, member)), more: Boolean(page.more), newer,
            anchor, readBoundary: { lastReadSeq: state?.lastReadSeq || 0, unread: state?.unread || 0, firstUnread: state?.firstUnread || null, observedThroughSeq } };
          reply.coverage = store.historyCoverage(page.messages);
          if (p.arrivalsAfter != null) reply.arrivals = store.arrivalState({ channelId: p.channelId, sinceSeq: p.arrivalsAfter, memberId: member.id });
        }
        break;
      }
      case 'post': {
        if (!visible(p.channelId)) return reject('NOT_ALLOWED');
        if (typeof p.text!=='string'||p.text.length>1000000||!p.text.trim()&&!p.attachments?.length) return reject('INVALID', 'Write a message or attach an image.');
        if (p.about != null && member.role !== 'owner') return reject('NOT_ALLOWED');
        const about = p.about != null ? store.aboutForDirect(p.about, p.channelId, member) : null;
        const out = store.post({ channelId: p.channelId, clientId: key, text: p.text, memberId: member.id, deviceId, attachments:p.attachments??[], replyTo: p.replyTo && isId('msg', p.replyTo) ? p.replyTo : null,taskId:p.taskId??null,viewer:{member}, ...(about ? { about } : {}) });
        reply = { messageId: out.message.id, taskId:out.message.taskId??null, channelId:out.message.channelId, seq: out.message.seq, replayed: Boolean(out.replayed), recipients: (out.message.recipients || []).map((r) => ({ name: r.name, state: r.state, at: r.at, ...(r.state === 'declined' && typeof r.reason === 'string' ? { reason: r.reason.slice(0, 500) } : {}) })),
          ...(out.unmatched && out.unmatched.length ? { unmatched: out.unmatched.slice(0, 10).map((n) => String(n).slice(0, 60)) } : {}) };
        break;
      }
      case 'media': {
        if(!visible(p.channelId))return reject('NOT_ALLOWED');
        const scope={memberId:member.id,deviceId,channelId:p.channelId,uploadId:p.uploadId};
        if(p.mode==='discard')reply=discardMedia(store,scope);
        else if(p.mode==='read')reply=readStagedMedia(store,scope,p.offset??0,p.variant||'original');
        else if(p.mode==null||p.mode==='stage')return stageMedia(store,{...p,...scope,stillBound}).then(reply=>Buffer.byteLength(JSON.stringify(reply))<=REPLY_LIMIT?{status:'applied',reply}:reject('INVALID')).catch(e=>{if(e.code==='NOT_A_MEMBER')return reject('REVOKED');if(e.status&&e.status<500)return reject('INVALID',e.message);throw e;});
        else return reject('MEDIA_INVALID');
        break;
      }
      case 'read': {
        if(p.taskId!=null){if(!stillBound())return reject('REVOKED');if(!visible(p.channelId))return reject('NOT_ALLOWED');reply=store.markTaskRead({conversationId:p.channelId,taskId:p.taskId,seq:p.seq,clientId:key,memberId:member.id});break;}

        if(p.notificationIntent!=null){
          if(p.notificationIntent!=='channel-entry'||!visible(p.channelId))return reject('NOT_ALLOWED');
          reply=store.acknowledgeChannelEntry({channelId:p.channelId,throughSeq:p.seq,clientId:p.clientId,memberId:member.id});
          break;
        }
        if (!visible(p.channelId) || !Number.isInteger(p.seq) || p.seq < 0) return reject('NOT_ALLOWED');
        store.markChannelRead({ channelId: p.channelId, seq: p.seq, memberId: member.id });
        const state = store.channelStates({ memberId: member.id }).find(c => c.channelId === p.channelId);
        reply = { channelId: p.channelId, lastReadSeq: state.lastReadSeq, unread: state.unread, firstUnread: state.firstUnread,
          observedThroughSeq: store.latestMessage(p.channelId)?.seq || 0 };
        break;
      }
      case 'seen': {
        if (!Array.isArray(p.items) || p.items.length > 500) return reject('INVALID', '"items" lists up to 500 cards.');
        reply = { seen: store.markSeen(p.items.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && (x.rev == null || (typeof x.rev === 'string' && x.rev.length <= 40))), { memberId: member.id }) };
        break;
      }
      case 'clear': {
        const out = store.clearUpdates({ items: p.items, memberId: member.id });
        reply = { cleared: out.cleared, token: out.token, undoUntil: out.undoUntil };
        break;
      }
      case 'model-settings': {
        if(!stillBound())return reject('REVOKED');
        if(member.role!=='owner')return reject('NOT_ALLOWED');
        if(p.op==='read'){
          if(Object.keys(p).some(k=>!['format','version','type','op'].includes(k)))return reject('INVALID');
          reply={modelSettings:modelSettingsView(store,{memberId:member.id})};
        }else if(p.op==='save'){
          if(Object.keys(p).some(k=>!['format','version','type','op','expectedRevision','target','choice'].includes(k)))return reject('INVALID');
          reply={modelChoice:saveModelChoice(store,{memberId:member.id,input:{clientId:key,expectedRevision:p.expectedRevision,target:p.target,choice:p.choice},at:new Date(store.clock().getTime()).toISOString()})};
        }else return reject('INVALID');
        break;
      }
      case 'task-control': {
        if(!stillBound())return reject('REVOKED');
        if(member.role!=='owner')return reject('NOT_ALLOWED');
        if(Object.keys(p).some(k=>!['format','version','type','op','id','list','before','items','title','instructions','confirmActive','confirmResume','resumeCheckpoint','progress','association','assignee','channelId','assignmentRevision'].includes(k)))return reject('INVALID');
        if(p.op==='read'){
          if(Object.keys(p).some(k=>!['format','version','type','op','id','list','before'].includes(k)))return reject('INVALID');
          reply={taskControls:store.taskControls({memberId:member.id,id:p.id||null,list:p.list||'archived',before:p.before??null,limit:20})};
        }else{
          if(p.id!==undefined||p.list!==undefined||p.before!==undefined)return reject('INVALID');
          reply={taskReceipt:store.applyTaskControl({memberId:member.id,clientId:key,op:p.op,items:p.items,...(p.title!==undefined?{title:p.title}:{}),...(p.instructions!==undefined?{instructions:p.instructions}:{}),...(p.confirmActive!==undefined?{confirmActive:p.confirmActive}:{}),...(p.confirmResume!==undefined?{confirmResume:p.confirmResume}:{}),...(p.resumeCheckpoint!==undefined?{resumeCheckpoint:p.resumeCheckpoint}:{}),...(p.progress!==undefined?{progress:p.progress}:{}),...(p.association!==undefined?{association:p.association}:{}),...(p.assignee!==undefined?{assignee:p.assignee}:{}),...(p.channelId!==undefined?{channelId:p.channelId}:{}),...(p.assignmentRevision!==undefined?{assignmentRevision:p.assignmentRevision}:{})})};
          if(['create','assign'].includes(p.op))reply.taskReceipt.assignment.requestId=actionId;
        }break;
      }
      case 'inbox-decision': {
        if(member.role!=='owner')return reject('NOT_ALLOWED');
        if(Object.keys(p).some(k=>!['format','version','type','itemId','requestId','decision'].includes(k)))return reject('INVALID');
        reply=store.decideInbox({messageId:p.itemId,requestId:p.requestId,decision:p.decision,clientId:key,memberId:member.id});break;
      }
      case 'inbox-decision-repair': {
        if(member.role!=='owner')return reject('NOT_ALLOWED');
        if(Object.keys(p).some(k=>!['format','version','type','requestId'].includes(k)))return reject('INVALID');
        reply=store.repairInboxDecision({requestId:p.requestId,memberId:member.id});break;
      }
      case 'blocker-action': {
        if(!stillBound())return reject('REVOKED');
        if(member.role!=='owner')return reject('NOT_ALLOWED');
        if(Object.keys(p).some(k=>!['format','version','type','requestId','revision'].includes(k)))return reject('INVALID');
        reply=store.recordBlockerAction({requestId:p.requestId,revision:p.revision,clientId:key,memberId:member.id});break;
      }
      case 'answer': {
        if (member.role !== 'owner') return reject('NOT_ALLOWED');
        if (!strField(p.text, 1000000) || !isId('msg', p.itemId) || !isId('msg', p.requestId)) return reject('INVALID', 'An answer names its item, the request it answers and the text.');
        const out = store.answer({ messageId: p.itemId, clientId: key, requestId: p.requestId, text: p.text, memberId: member.id });
        reply = { messageId: out.message.id, itemId:p.itemId, requestId:p.requestId, replayed: Boolean(out.replayed) };
        break;
      }
      case 'draft': {
        if (typeof p.scope !== 'string' || !/^(job|channel:chan_[a-z2-7]{20}|answer:msg_[a-z2-7]{20}|thread:msg_[a-z2-7]{20})$/.test(p.scope)) return reject('INVALID', 'Unknown draft.');
        if (p.scope.startsWith('channel:') && !visible(p.scope.slice(8))) return reject('NOT_ALLOWED');
        if (typeof p.body !== 'string' || p.body.length > 1000000) return reject('INVALID', 'A draft is up to 1000000 characters.');
        reply = store.saveDraft({ scope: p.scope, body: p.body, meta: {}, baseUpdatedAt: typeof p.baseUpdatedAt === 'string' ? p.baseUpdatedAt : null, memberId: member.id });
        break;
      }
      case 'settings': {
        const s = store.updateSettings({ startIn: p.startIn, teamCollapsed: p.teamCollapsed, panelCollapsed: p.panelCollapsed, sectionOrder: p.sectionOrder, memberId: member.id });
        reply = { settings: { startIn: s.startIn, teamCollapsed: s.teamCollapsed, panelCollapsed: s.panelCollapsed, sectionOrder: s.sectionOrder } };
        break;
      }
      case 'mention-post': {
        if(Object.keys(p).some(k=>!['format','version','type','text','recipients','attachments','uploadChannelId','replyTo','conversationId','taskId'].includes(k))||!Array.isArray(p.recipients)||!visible(p.uploadChannelId))return reject('INVALID','Use the original authorized upload scope and selected recipients.');
        const out=store.postMentioned({viewer:{member},memberId:member.id,deviceId,clientId:key,text:p.text,recipients:p.recipients,attachments:p.attachments||[],uploadChannelId:p.uploadChannelId,replyTo:p.replyTo||null,conversationId:p.conversationId??null,taskId:p.taskId??null});
        reply={messageId:out.message.id,taskId:out.message.taskId??null,channelId:out.message.channelId,seq:out.message.seq,replayed:Boolean(out.replayed),recipients:out.message.recipients,participantIds:out.channel.participantIds};break;
      }
      case 'conversation-task': {
        if(!stillBound())return reject('REVOKED');
        if(member.role!=='owner'||!visible(p.channelId)||Object.keys(p).some(k=>!['format','version','type','channelId','title','instructions'].includes(k)))return reject('NOT_ALLOWED');
        const row=store.orgRow();requireFeature(row.plan,'work.assign',row.activation,{used:store.seatUse().used,limit:row.enabled_seat_limit});
        reply=store.createConversationTask({conversationId:p.channelId,clientId:key,title:p.title,instructions:p.instructions,memberId:member.id});break;
      }
      case 'job': {
        if (member.role !== 'owner') return reject('NOT_ALLOWED');
        if (!visible(p.channelId) || store.channel(p.channelId).kind !== 'room') return reject('NOT_ALLOWED');
        if (!strField(p.text, 1000000)) return reject('INVALID', 'Write the job.');
        const row = store.orgRow();
        requireFeature(row.plan, 'work.assign', row.activation, { used: store.seatUse().used, limit: row.enabled_seat_limit });
        const out = store.post({ channelId: p.channelId, clientId: key, text: p.text, toStaffmor: true, memberId: member.id, viewer: { member } });
        reply = { channelId: p.channelId, messageId: out.message.id, seq: out.message.seq, replayed: Boolean(out.replayed), delivery: out.message.delivery ? { state: out.message.delivery.state } : null };
        break;
      }
      case 'direct': {
        if (member.role !== 'owner') return reject('NOT_ALLOWED');
        if (typeof p.seatId !== 'string' || !isId('seat', p.seatId)) return reject('NOT_ALLOWED');
        const target = store.seat(p.seatId);
        if (target && target.sharedOnly) return reject('NOT_ALLOWED');
        if (!strField(p.text, 1000000)) return reject('INVALID', 'Write a message.');
        const { channel } = store.openDirect({ seatId: p.seatId, memberId: member.id });
        const about = p.about != null ? store.aboutForDirect(p.about, channel.id, member) : null;
        const out = store.post({ channelId: channel.id, clientId: key, text: p.text, memberId: member.id, viewer: { member }, ...(about ? { about } : {}) });
        reply = { channelId: channel.id, messageId: out.message.id, seq: out.message.seq, replayed: Boolean(out.replayed), recipients: (out.message.recipients || []).map((r) => ({ name: r.name, state: r.state, at: r.at, ...(r.state === 'declined' && typeof r.reason === 'string' ? { reason: r.reason.slice(0, 500) } : {}) })) };
        break;
      }
      case 'open-direct': {
        let seatId = null;
        if (p.staffmor !== true) {
          if (typeof p.seatId !== 'string' || !isId('seat', p.seatId)) return reject('NOT_ALLOWED');
          const target = store.seat(p.seatId);
          if (!target || !target.enabled || target.sharedOnly) return reject('NOT_ALLOWED');
          seatId = target.id;
        }
        const existed = store.db.prepare(seatId ? "SELECT id FROM channels WHERE kind = 'direct' AND seat_id = ? AND member_id = ?" : "SELECT id FROM channels WHERE kind = 'direct' AND seat_id IS NULL AND member_id = ?").get(...(seatId ? [seatId, member.id] : [member.id]));
        const { channel } = store.openDirect({ seatId, memberId: member.id });
        reply = { channelId: channel.id, seatId, staffmor: !seatId, created: !existed };
        break;
      }
      case 'priority': {
        if (member.role !== 'owner') return reject('NOT_ALLOWED');
        if (p.op !== 'done' && p.op !== 'reopen') return reject('INVALID', '"op" must be done or reopen.');
        const out = store.completePriority({ slot: p.slot, version: p.priorityVersion, done: p.op === 'done', memberId: member.id, clientId: key });
        reply = { changed: out.changed, replayed: Boolean(out.replayed), priorities: prioritiesView(store, member, HOME_WORK) };
        break;
      }
      case 'priorities': {
        if (member.role !== 'owner') return reject('NOT_ALLOWED');
        const out = store.savePriorities({ clientId: key, baseRevision: p.baseRevision, items: p.items, memberId: member.id });
        reply = { changed: out.changed, replayed: Boolean(out.replayed), priorities: prioritiesView(store, member, HOME_WORK) };
        break;
      }
      case 'chats': {
        if (p.pinned === undefined && p.order === undefined) return reject('INVALID', 'Send "pinned", "order" or both.');
        const same = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => x === b[i]) : a === b);
        const was = orderView(store, member);
        const already = (p.pinned === undefined || same(p.pinned, was.pinned)) && (p.order === undefined || same(p.order, was.order));
        if (!already) {
          if ((p.basePinned !== undefined && !same(p.basePinned, was.pinned)) || (p.baseOrder !== undefined && !same(p.baseOrder, was.order))) {
            return { status: 'rejected', reason: 'SUPERSEDED', reply: { message: 'Your chat list changed on another device; this is the current one.', order: was } };
          }
          store.setChats({ pinned: p.pinned, order: p.order, memberId: member.id });
        }
        reply = { changed: !already, order: orderView(store, member) };
        break;
      }
      case 'inbox-clear': {
        if (member.role !== 'owner') return reject('NOT_ALLOWED');
        const out = store.clearInbox({ clientId: key, throughSeq: p.throughSeq, memberId: member.id });
        reply = { throughSeq:p.throughSeq, cleared: out.cleared, replayed: Boolean(out.replayed), pendingCount: out.inbox.pendingCount, historyCounts: out.inbox.historyCounts };
        break;
      }
    }
    if (Buffer.byteLength(JSON.stringify(reply)) > REPLY_LIMIT) return reject('INVALID', 'That is more than one reply can carry; ask for fewer messages.');
    return { status: 'applied', reply };
  } catch (e) {
    if(payload.type==='model-settings'&&payload.op==='save'&&['MODEL_SETTINGS_CHANGED','MODEL_COMMAND_CONFLICT','INVALID_MODEL_TARGET','INVALID_MODEL_CHOICE','INVALID_MODEL_REVISION','INVALID_INPUT'].includes(e.code)){
      return {status:'rejected',reason:'INVALID',reply:{message:e.message,modelRefusal:{format:'staffmor.model-choice-refusal',version:1,actionId,code:e.code,expectedRevision:payload.expectedRevision,target:payload.target,notApplied:true}}};
    }
    if ((e.code === 'TASK_CHANGED'||['create','assign'].includes(payload.op)&&['ASSIGNMENT_BUSY','ASSIGNEE_UNAVAILABLE'].includes(e.code)) && payload.type === 'task-control') {
      return {status:'rejected',reason:'SUPERSEDED',reply:{message:e.message,
        taskRefusal:{format:'staffmor.task-control-refusal',version:1,actionId,
          op:payload.op,items:payload.items.map(({id,revision})=>({id,revision})),
          code:e.code,notApplied:true}}};
    }
    if (e.code === 'SUPERSEDED' || e.code === 'DRAFT_NEWER' || e.code === 'PRIORITIES_CHANGED' || e.code === 'SUMMARY_CHANGED') return reject('SUPERSEDED', e.message);
    if (e.status === 404 || e.code === 'NOT_FOUND') return reject('NOT_ALLOWED');
    if (e.code === 'NOT_A_MEMBER') return reject('REVOKED');
    if (e.code === 'SUMMARY_OPT_IN_REQUIRED') return {status:'rejected',reason:'INVALID',reply:{message:e.message,code:e.code}};
    if (e.status && e.status < 500) return { status: 'rejected', reason: 'INVALID', reply: { message: e.message || UNREADABLE, ...refusalCode(e) } };
    throw e;
  }
}

export function conversationFeed(store, memberId, channelId, { budgetBytes = 48 * 1024, limit = 50 } = {}) {
  const member = store.requireActiveMember(memberId);
  if (!isId('chan', channelId) || !store.canSee(member, channelId)) return null;
  const direct=store.channel(channelId)?.kind==='direct';
  const page = store.messages(channelId, { latest: true, displayable:direct, limit: Math.min(direct?10:50, Math.max(1, limit)) });
  const latest = store.latestMessage(channelId)?.seq || 0;
  const window = { version: 1, channelId, messages: [], coverage: { afterSeq: latest, throughSeq: latest }, receiptRevision: receiptRevision(store, member, channelId), unavailable: null };
  const rows = page.messages.filter(m => m.kind !== 'note');
  for (const m of [...rows].reverse()) {
    const messages = [{ ...wire(m, store, member), text: m.text, bodyComplete: true }, ...window.messages];
    const previous = store.db.prepare('SELECT seq FROM messages WHERE channel_id = ? AND seq < ? ORDER BY seq DESC LIMIT 1').get(channelId, m.seq)?.seq || 0;
    const next = { ...window, messages, coverage: { afterSeq: previous, throughSeq: latest } };
    if (Buffer.byteLength(JSON.stringify(next)) > budgetBytes) break;
    Object.assign(window, next);
  }
  if (rows.length && !window.messages.length) window.unavailable = 'payload-capacity';
  return window;
}

export function withConversationFeed(store, memberId, state, channelId) {
  if (!channelId) return state;
  const room = snapshotBudget(state) - Buffer.byteLength(JSON.stringify(state)) - 64;
  const feed = conversationFeed(store, memberId, channelId, { budgetBytes: Math.min(48 * 1024, Math.max(0, room)) });
  const out = { ...state, conversationFeed: feed };
  if (Buffer.byteLength(JSON.stringify(out)) <= snapshotBudget(out)) return out;
  return { ...state, can: { ...state.can, follow: false } };
}

function deviceMediaExtensions(attachments) {
 const typed=(attachments||[]).flatMap(a=>{
  const m=a.metadata,p=a.preview;
  if(!isId('att',a.id)||!['image','video'].includes(m?.kind)||m.mime!==a.mime
    ||m.originalSHA256!==a.sha256||m.originalSize!==a.size||!/^[a-f0-9]{64}$/.test(a.sha256||'')
    ||p?.mime!=='image/png'||!Number.isSafeInteger(p.size)||p.size<1||p.size>2*1024*1024||!/^[a-f0-9]{64}$/.test(p.sha256||''))return [];
  const metadata={};
  for(const k of ['kind','mime','originalSHA256','originalSize','encodedWidth','encodedHeight','displayWidth','displayHeight','orientation','durationMs','codec','decodedScope','fullPlaybackVerified'])
   if(typeof m[k]==='boolean'||typeof m[k]==='number'&&Number.isFinite(m[k])||typeof m[k]==='string'&&m[k].length<=200)metadata[k]=m[k];
  return [{id:a.id,kind:m.kind,metadata,preview:{mime:p.mime,size:p.size,sha256:p.sha256}}];
 });
 const files=(attachments||[]).filter(a=>a.fileInfo?.version===1&&a.fileInfo.originalSHA256===a.sha256&&a.fileInfo.originalSize===a.size&&a.fileInfo.untrusted===true).map(a=>({id:a.id,...a.fileInfo}));
 return {...(typed.length?{mediaV2:{version:2,attachments:typed}}:{}),...(files.length?{filesV1:{version:1,attachments:files}}:{})};
}

function wire(m, store, viewer = null) {
  const { name: author } = conversationIdentity(store, m);
  return {
    author,
    ...(m.edited ? { edited: m.edited } : {}),
    ...(m.reactions ? { reactions: m.reactions } : {}),
    ...(m.attachments ? { attachments: m.attachments.map((a) => ({ id: a.id, name: a.name, mime: a.mime, size: a.size, sha256:a.sha256 })), ...deviceMediaExtensions(m.attachments) } : {}),
    ...(m.imported ? { imported: { from: m.imported.from, room: m.imported.room, request: m.imported.request } } : {}),
    id: m.id,
    seq: m.seq,
    channelId: m.channelId,
    conversationId:m.channelId,
    ...(m.taskId?{taskId:m.taskId}:{}),
    authorKind: m.authorKind,
    memberId: m.memberId || null,
    speakerSeatId: m.speakerSeatId || null,
    kind: m.kind,
    ...(m.ownerDecision?{ownerDecision:m.ownerDecision}:{}),
    text: clip(m.text, 1000000),
    replyTo: m.replyTo || null,
    ...(m.context?.about?.channelId ? { about: { label: String(m.context.about.label || '').slice(0, 120), channelId: m.context.about.channelId, messageId: m.context.about.messageId || null, threadId: m.context.about.threadId || m.context.about.messageId || null } } : {}),
    at: m.createdAt,
    state: m.delivery ? m.delivery.state : null,
    ...(m.context?.staffmorSummary ? {contextSummary:{version:1,kind:'request',requestMessageId:m.id,scopeKey:m.context.staffmorSummary.scopeKey,sourceRevision:m.context.staffmorSummary.sourceRevision,asOf:m.context.staffmorSummary.asOf,label:m.context.about?.label || null}} : {}),
    ...(m.context?.staffmorSummaryResult ? {contextSummary:{...m.context.staffmorSummaryResult,kind:'result',label:m.context.about?.label || null}} : {}),
    ...(m.conversationActivity ? { conversationActivity: m.conversationActivity } : {}),
    recipients: m.recipients ? m.recipients.map((r) => ({ name: r.name, state: r.state, at: r.at, ...(r.state === 'declined' && typeof r.reason === 'string' ? { reason: r.reason.slice(0, 500) } : {}) })) : null,
    ...(viewer && m.memberId && m.memberId === viewer.id && m.clientId ? { clientId: m.clientId } : {}),
  };
}
