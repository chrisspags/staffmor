import {createHash} from 'node:crypto';
export function originalSetupRequestRecords(db,orgId,messageId,{ownerId,settled=false}={}) {
  if(typeof messageId!=='string'||typeof ownerId!=='string')throw Error('Select the original saved request.');
  const org=db.prepare('SELECT id FROM org').get(),owner=db.prepare("SELECT * FROM members WHERE id=? AND role='owner' AND state='active'").get(ownerId),m=db.prepare('SELECT * FROM messages WHERE id=?').get(messageId);
  const room=m&&db.prepare('SELECT * FROM channels WHERE id=?').get(m.channel_id),privateRoom=room&&db.prepare('SELECT 1 FROM channel_members WHERE channel_id=? LIMIT 1').get(room.id),included=room&&db.prepare('SELECT 1 FROM channel_members WHERE channel_id=? AND member_id=?').get(room.id,ownerId);
  const visible=room&&(room.kind==='direct'?room.member_id===ownerId:!privateRoom||included);
  if(org?.id!==orgId||!owner||!m||m.author!=='owner'||m.member_id!==owner.id||m.reply_to!==null||!['message','assignment'].includes(m.kind)||!visible)throw Error('The original request is not available to this owner.');
  const n=db.prepare('SELECT * FROM notices WHERE message_id=? AND to_staffmor=1').get(messageId),d=db.prepare('SELECT state FROM deliveries WHERE message_id=?').get(messageId),c=db.prepare('SELECT 1 FROM claims WHERE message_id=? AND ended_at IS NULL').get(messageId);
  const answered=db.prepare("SELECT 1 FROM messages WHERE reply_to=? AND channel_id=? AND author='assistant' AND speaker_seat_id IS NULL LIMIT 1").get(m.id,m.channel_id);
  if(!n||(!settled&&(c||n.acked_at||answered||m.kind==='assignment'&&d?.state!=='waiting-for-assistant')))throw Error('The original request has already been picked up or needs its original receipt.');
  if(db.prepare('SELECT 1 FROM notice_outcomes WHERE notice_id=? AND uncertain_at IS NOT NULL').get(n.id))throw Error('The original delivery is uncertain; do not send it again.');
  const tuple={orgId,ownerId:owner.id,messageId:m.id,channelId:m.channel_id,noticeId:n.id,messageSeq:m.seq,noticeSeq:n.seq,kind:m.kind,text:m.text,createdAt:m.created_at};
  return {...tuple,digest:createHash('sha256').update(JSON.stringify(tuple)).digest('hex')};
}
export function originalSetupRequest(store,messageId,{ownerId=store.ownerMember().id,settled=false}={}) {
  return originalSetupRequestRecords(store.db,store.id,messageId,{ownerId,settled});
}
export function pendingSetupRequests(store,memberId) {
  const owner=store.requireActiveMember(memberId);if(owner.role!=='owner')return [];
  return store.db.prepare("SELECT DISTINCT m.id FROM messages m JOIN notices n ON n.message_id=m.id AND n.to_staffmor=1 WHERE m.author='owner' AND m.member_id=? AND m.reply_to IS NULL AND m.kind IN ('message','assignment') ORDER BY m.seq DESC LIMIT 20").all(owner.id).flatMap(({id})=>{try{const r=originalSetupRequest(store,id);return [{id:r.messageId,channelId:r.channelId,text:r.text}];}catch{return [];}});
}
