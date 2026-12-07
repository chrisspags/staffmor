export const chronological = rows => rows.toSorted((a,b)=>(a.seq||0)-(b.seq||0));
export function conversationRows(rows,direct) {
  const ordered=chronological(rows);
  return direct ? ordered : ordered.reverse();
}
export function directFollow(place, newestId) {
  return Boolean(place && (place.atBottom || place.followingDirect && (place.anchor?.id === newestId || place.newestId === newestId && place.newestVisible)));
}
export function directWorking(message, channelId, now=Date.now()) {
  const a=message?.conversationActivity;
  const age=now-Date.parse(a?.observedAt);
  if(!a || a.version!==1 || a.messageId!==message.id || message.channelId!==channelId ||
    !a.turnId || !a.noticeId || a.state!=='working' || a.stale ||
    !Number.isFinite(age) || age < -60000 || age>15*60e3 ||
    !message.recipients?.some(r=>['started','read'].includes(r.state)) ||
    message.recipients.some(r=>r.state==='replied')) return null;
  return {messageId:message.id,turnId:a.turnId,noticeId:a.noticeId,observedAt:a.observedAt};
}
