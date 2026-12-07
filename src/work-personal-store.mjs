import {InputError, channelName} from './validate.mjs';
import {buildChart} from './chart.mjs';
import { personalVisibility, eligiblePersonalRecipient, domainOfRoom } from './work-personal-policy.mjs';

const SQL = `
CREATE TABLE IF NOT EXISTS wp_privacy_state (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  required INTEGER NOT NULL CHECK(required IN (0,1))
);
INSERT OR IGNORE INTO wp_privacy_state VALUES(1,0);
CREATE TABLE IF NOT EXISTS wp_personal_rooms (
  channel_id TEXT PRIMARY KEY REFERENCES channels(id),
  owner_id TEXT NOT NULL REFERENCES members(id)
);
CREATE TABLE IF NOT EXISTS wp_personal_seats (
  seat_id TEXT PRIMARY KEY REFERENCES seats(id)
);
CREATE TABLE IF NOT EXISTS wp_both_seats (
  seat_id TEXT PRIMARY KEY REFERENCES seats(id)
);
CREATE TABLE IF NOT EXISTS wp_personal_requests (
  message_id TEXT PRIMARY KEY REFERENCES messages(id),
  seat_id TEXT NOT NULL REFERENCES seats(id),
  created_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS wp_room_requires_privacy AFTER INSERT ON wp_personal_rooms
BEGIN UPDATE wp_privacy_state SET required=1 WHERE singleton=1; END;
CREATE TRIGGER IF NOT EXISTS wp_seat_requires_privacy AFTER INSERT ON wp_personal_seats
BEGIN UPDATE wp_privacy_state SET required=1 WHERE singleton=1; END;
CREATE TRIGGER IF NOT EXISTS wp_privacy_no_downgrade BEFORE UPDATE ON wp_privacy_state
WHEN OLD.required=1 AND NEW.required!=1
BEGIN SELECT RAISE(ABORT,'Personal privacy cannot be downgraded'); END;
CREATE TRIGGER IF NOT EXISTS wp_privacy_no_delete BEFORE DELETE ON wp_privacy_state
BEGIN SELECT RAISE(ABORT,'Personal privacy marker cannot be deleted'); END;
`;

const privacyFailure = message => Object.assign(new Error(message), {code:'WP_PRIVACY_UNAVAILABLE'});

function initializePersonalPrivacyInner(store) {
  const exists = name => Boolean(store.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
  const present = ['wp_privacy_state','wp_personal_rooms','wp_personal_seats'].map(exists);
  if (present.some(Boolean) && !present.every(Boolean)) throw privacyFailure('Incomplete Personal privacy schema; office must remain stopped.');
  if (present[0] && !store.db.prepare('SELECT 1 FROM wp_privacy_state WHERE singleton=1').get()) throw privacyFailure('Missing Personal privacy marker; office must remain stopped.');
  store.db.exec(SQL);
  const row = store.db.prepare('SELECT required FROM wp_privacy_state WHERE singleton=1').get();
  const count = store.db.prepare('SELECT (SELECT count(*) FROM wp_personal_rooms)+(SELECT count(*) FROM wp_personal_seats) AS n').get().n;
  if (![0,1].includes(row?.required) || (count && row.required!==1)) throw privacyFailure('Invalid Personal privacy state; office must remain stopped.');
}

export function initializePersonalPrivacy(store) {
  try { initializePersonalPrivacyInner(store); }
  catch (error) { error.code='WP_PRIVACY_UNAVAILABLE'; throw error; }
}

export function personalContext(store, access=store.access()) {
  const read=()=>({
    personalRoomIds: new Set(store.db.prepare('SELECT channel_id FROM wp_personal_rooms').all().map(r=>r.channel_id)),
    personalSeatIds: new Set(store.db.prepare('SELECT seat_id FROM wp_personal_seats').all().map(r=>r.seat_id)),
    bothSeatIds: new Set(store.db.prepare('SELECT seat_id FROM wp_both_seats').all().map(r=>r.seat_id)),
  });
  return {...(store.heldReads?store.heldRead('personal',read):read()), access};
}

export function personalRoom(store, channelId) {
  if (store.heldReads) return personalContext(store, null).personalRoomIds.has(channelId);
  return Boolean(store.db.prepare('SELECT 1 FROM wp_personal_rooms WHERE channel_id=?').get(channelId));
}

export function decorateOwnerSnapshot(store,snap) {
  const context=personalContext(store);
  const ownerId=typeof store?.ownerMember==='function'?store.ownerMember()?.id||null:null;
  return {...snap,
    ...(ownerId?{viewerMemberId:ownerId}:{}),
    seats:snap.seats.map(s=>({...s,domain:context.bothSeatIds.has(s.id)?'both':context.personalSeatIds.has(s.id)?'personal':'work'})),
    channels:snap.channels.map(c=>({...c,domain:domainOfRoom(c,context.personalRoomIds,context.personalSeatIds)})),
  };
}

export function domainTaskControls(store,input,domain) {
  if(!domain)return store.taskControls(input);
  if(!['work','personal'].includes(domain))throw new Error('Unknown task domain');
  if(input.clientId)return store.taskControls(input);
  const context=personalContext(store), scoped=Object.create(store);
  scoped.canSee=(member,id)=>store.canSee(member,id)&&domainOfRoom(store.channel(id),context.personalRoomIds,context.personalSeatIds)===domain;
  return scoped.taskControls(input);
}

export function ensureOwnerPersonalRoom(store) {
  return store.tx(()=>{
    const existing=store.db.prepare('SELECT channel_id FROM wp_personal_rooms WHERE owner_id=? ORDER BY channel_id LIMIT 1').get(store.ownerMember().id);
    if(existing)return {channelId:existing.channel_id,created:false};
    let name='personal',n=1;
    while(store.db.prepare('SELECT 1 FROM channels WHERE name=?').get(name))name='personal-'+(++n);
    const room=store.addChannel({name,purpose:'Personal conversations with Staffmor'});
    const ownerId=store.ownerMember().id;
    store.db.prepare('INSERT INTO channel_members(channel_id,member_id) VALUES(?,?)').run(room.id,ownerId);
    classifyNewPersonalRecords(store,{channelId:room.id,ownerId});
    return {channelId:room.id,created:true};
  });
}

export function personalVisible(store, viewer, room, access) {
  const result = personalVisibility({...personalContext(store,access),viewer,room});
  if (result===true && viewer.seatId && store.sharedOnly(viewer.seatId)) return false;
  return result;
}

export function personalRecipientAllowed(store, recipient, room, ctx = null) {
  const c = ctx || personalContext(store);
  return eligiblePersonalRecipient({...c,recipient,room,visible:(v,ch)=>store.visible(v,ch,c.access)});
}

export function visibleDomainSeats(store, viewer, seats) {
  return seats;
}

export function scopedAgentSnapshot(store, viewer, snap) {
  const resolved = viewer && viewer.role ? { member: viewer } : viewer;
  if (resolved?.member) {
    const rawId = typeof resolved.member.id === 'string' && resolved.member.id.trim() ? resolved.member.id.trim() : null;
    const row = rawId && typeof store?.member === 'function' ? store.member(rawId) : null;
    if (row && row.state && row.state !== 'active') return snap;
    return rawId ? { ...snap, viewerMemberId: rawId } : snap;
  }
  const seats = visibleDomainSeats(store,viewer,snap.seats);
  const hidden = store.hiddenFor(viewer);
  return {
    org:{id:snap.org.id,name:snap.org.name,mission:snap.org.mission},
    seats,
    channels:snap.channels.filter(c=>!hidden.has(c.id)),
  };
}

export function classifyNewPersonalRecords(store, {channelId, seatIds=[], ownerId}) {
  if (!store.inTx) throw new Error('Personal creation requires the enclosing creation transaction.');
  const owner = store.ownerMember();
  if (!owner || owner.id!==ownerId) throw new Error('Personal room requires the office owner.');
  const room = store.channel(channelId);
  if (!room || room.kind==='direct') throw new Error('Create a separate private Personal room.');
  if (store.db.prepare('SELECT 1 FROM messages WHERE channel_id=? LIMIT 1').get(channelId)) throw new Error('Existing history cannot be reclassified.');
  const access = store.access().get(channelId);
  if (!access?.members.has(ownerId)) throw new Error('Personal room must already have explicit owner membership.');
  for (const id of seatIds) {
    if (!store.db.prepare('SELECT 1 FROM seats WHERE id=?').get(id) || !access.seats.has(id)) throw new Error('Personal seat must exist and belong to its private room.');
    if (store.db.prepare('SELECT 1 FROM messages WHERE speaker_seat_id=? OR assignee_id=? LIMIT 1').get(id,id)) throw new Error('An existing working seat cannot be reclassified.');
    store.db.prepare('INSERT INTO wp_personal_seats(seat_id) VALUES(?)').run(id);
  }
  const allPersonal = personalContext(store).personalSeatIds, bothSeats = personalContext(store).bothSeatIds;
  if ([...access.seats].some(id=>!allPersonal.has(id)&&!bothSeats.has(id))) throw new Error('Work seats cannot be members of a Personal room.');
  store.db.prepare('INSERT INTO wp_personal_rooms(channel_id,owner_id) VALUES(?,?)').run(channelId,ownerId);
}

export function exportDomainChart(store,domain){
  if(!['work','personal'].includes(domain))throw new Error('Unknown chart domain');
  const snap=decorateOwnerSnapshot(store,store.snapshot());
  const seats=domain==='work'?snap.seats:snap.seats.filter(s=>s.domain==='personal'||s.domain==='both'),ids=new Set(seats.map(s=>s.id));
  return buildChart({...snap,org:{name:snap.org.name,mission:domain==='work'?snap.org.mission:'Personal',templateId:null},seats:seats.map(s=>({...s,reportsTo:ids.has(s.reportsTo)?s.reportsTo:null})),channels:snap.channels.filter(c=>c.domain===domain)});
}

export function seatsOnRoomSide(store,channelId,seats){
  if(!channelId)return seats;
  const context=personalContext(store),personal=domainOfRoom(store.channel(channelId),context.personalRoomIds,context.personalSeatIds)==='personal';
  if(!personal)return seats;
  return seats.filter(s=>context.bothSeatIds.has(s.id)||context.personalSeatIds.has(s.id));
}

export function assertPersonalPostTargets(store,channelId,ids){
  const context=personalContext(store),domain=domainOfRoom(store.channel(channelId),context.personalRoomIds,context.personalSeatIds);
  if(domain!=='personal')return;
  for(const id of ids)if(!context.bothSeatIds.has(id)&&!context.personalSeatIds.has(id)){
    throw new InputError('A message in a private Personal room can address only Personal agents.',{status:403,code:'WORK_PERSONAL_RECIPIENT'});
  }
}

export function setSeatDomain(store, seatId, domain) {
  if (!['work','personal','both'].includes(domain)) throw new InputError('Choose Work, Personal or Both.',{status:400,code:'WORK_PERSONAL_DOMAIN'});
  if (!store.db.prepare('SELECT 1 FROM seats WHERE id=?').get(seatId)) throw new InputError('That agent is not on this team.',{status:404,code:'NOT_FOUND'});
  store.db.prepare('DELETE FROM wp_personal_seats WHERE seat_id=?').run(seatId);
  store.db.prepare('DELETE FROM wp_both_seats WHERE seat_id=?').run(seatId);
  if (domain==='personal') store.db.prepare('INSERT INTO wp_personal_seats(seat_id) VALUES(?)').run(seatId);
  if (domain==='both') store.db.prepare('INSERT INTO wp_both_seats(seat_id) VALUES(?)').run(seatId);
  return { seatId, domain };
}

export function scopePersonalWorkload(store,viewer,data){
  return data;
}

export function scopeTeamHolds(store,viewer,data){
  return data;
}
export function scopeInspect(store,viewer,data){
  return data;
}

const REQUEST_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export function createPersonalAgent(store, {fields, request=null, fromOwner=false}) {
  return store.tx(()=>{
    const owner=store.ownerMember();
    if(!fromOwner){
      const row=request&&store.db.prepare("SELECT channel_id, author, member_id, created_at FROM messages WHERE id=? AND kind='message'").get(request);
      if(!row||row.author!=='owner'||row.member_id!==owner.id||!personalRoom(store,row.channel_id)){
        throw new InputError('Staffmor makes a personal agent only when the owner asks in a Personal room.',{status:403,code:'OWNER_REQUEST_REQUIRED'});
      }
      if(!(store.clock().getTime()-Date.parse(row.created_at)<REQUEST_MAX_AGE_MS))throw new InputError('That request is more than a day old. Ask again in Personal.',{status:403,code:'OWNER_REQUEST_STALE'});
      if(store.db.prepare('SELECT 1 FROM wp_personal_requests WHERE message_id=?').get(request))throw new InputError('That request already made a personal agent.',{status:409,code:'OWNER_REQUEST_USED'});
    }
    ensureOwnerPersonalRoom(store);
    const seat=store.addSeat(fields,null);
    const base=channelName(fields.name,'The agent name');
    let name=base,n=1;
    while(store.db.prepare('SELECT 1 FROM channels WHERE name=?').get(name))name=base.slice(0,28)+'-'+(++n);
    const room=store.addChannel({name,purpose:fields.job});
    store.db.prepare('INSERT INTO channel_members(channel_id,member_id) VALUES(?,?)').run(room.id,owner.id);
    store.db.prepare('INSERT INTO channel_members(channel_id,seat_id) VALUES(?,?)').run(room.id,seat.id);
    classifyNewPersonalRecords(store,{channelId:room.id,seatIds:[seat.id],ownerId:owner.id});
    if(!fromOwner)store.db.prepare('INSERT INTO wp_personal_requests(message_id,seat_id,created_at) VALUES(?,?,?)').run(request,seat.id,store.clock().toISOString());
    return {seat:store.seat(seat.id),channelId:room.id};
  });
}
