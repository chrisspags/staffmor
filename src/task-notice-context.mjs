const id = (value, prefix) => typeof value === 'string' && new RegExp('^'+prefix+'_[a-z2-7]{20}$').test(value);
export function checkedTaskNotice(n) {
  if (n.taskAssociation) throw Object.assign(new Error('Original task association needs correction; delivery held.'),{code:'TASK_ASSOCIATION_CORRECTION_REQUIRED'});
  if (n.taskId == null) {
    if (n.taskContext) throw Error('Task context has no original task identity.');
    return null;
  }
  const c=n.taskContext;
  if (!id(n.taskId,'msg') || !c || c.version!==1 || c.taskId!==n.taskId || c.conversationId!==n.channel?.id || !id(c.conversationId,'chan') || typeof c.title!=='string' || !c.title.trim() || c.title.length>200 || !Array.isArray(c.participants) || c.participants.length>200 || c.participants.some(p=>!['staffmor','member','seat'].includes(p.kind)||typeof p.name!=='string'||!p.name||p.name.length>200||p.kind!=='staffmor'&&!id(p.id,p.kind==='member'?'mem':'seat'))) {
    throw Object.assign(new Error('Original task context is unavailable; delivery held.'),{code:'TASK_CONTEXT_UNAVAILABLE'});
  }
  return {version:1,taskId:c.taskId,conversationId:c.conversationId,title:c.title,participants:c.participants.map(p=>({kind:p.kind,...(p.id?{id:p.id}:{}),name:p.name}))};
}
export function taskConversationLink(n,office='https://example.invalid/office') {
  const c=checkedTaskNotice(n);
  return office.replace(/\/$/,'')+'/#channel='+encodeURIComponent(n.channel.id)+(c?'&task='+encodeURIComponent(c.taskId):'&message='+encodeURIComponent(n.messageId));
}
