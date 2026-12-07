export function selectedTaskReceiptMatches(message,request) {
  const channel=request?.channelId||request?.conversationId;
  return !request?.taskId || message?.taskId===request.taskId&&(!channel||message?.channelId===channel);
}
export function pendingSendChannel(job,snapshot) {
  return job.reply?.channelId || job.payload.channelId || job.payload.conversationId || snapshot?.conversations.find(c=>c.kind==='direct'&&c.seatId===job.payload.seatId)?.id || null;
}
export function taskFeedScope(route) {
  return route.rootId ? 'thread:'+route.rootId : 'channel:'+route.selected+(route.selectedTaskId?':task:'+route.selectedTaskId:'');
}
export function shouldRevealOwnSubmission(intent,route,lastSubmission) {
  return Boolean(intent && intent.submission>lastSubmission && intent.navigationKey===route.navigationKey && intent.channelId===route.selected && (intent.taskId||null)===(route.selectedTaskId||null) && (intent.replyTo||null)===(route.rootId||null));
}
export function pendingSendAlreadyVisible(job,messages,memberId) {
  return (messages||[]).some(m=>m.memberId===memberId && selectedTaskReceiptMatches(m,job.payload) && (job.reply?.messageId===m.id || job.clientId&&m.clientId===job.clientId));
}
