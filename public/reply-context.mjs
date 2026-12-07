export function replyContext(item,kind){
  if(!item||(kind!=='request'&&kind!=='task'))return null;
  const who=item.assignee?.name||'the agent',what=kind==='request'?'this request':'this task';
  const title=String(item.title||item.task||'').split('\n')[0].trim(),short=title.length>64?title.slice(0,63)+'…':title;
  return {who,kind,label:'Reply to '+who+' about '+what,placeholder:'Reply to '+who+' about '+what+'…',line:'To '+who+', on '+what+(short?': '+short:'')};
}
export function replyHold({resolvable=true,otherTarget=false,hasFiles=false,hasSkills=false}={}){
  if(!resolvable)return 'This task’s conversation is not available yet. Your draft is kept.';
  if(otherTarget)return 'This draft was first sent somewhere else and is not confirmed yet. Go back there to retry it, or change the text to send it as new. Your draft is kept.';
  if(hasFiles)return 'A file can’t be sent from here. Open the task’s conversation to send it. Your draft is kept.';
  if(hasSkills)return 'A selected skill can’t be sent from here. Open the task’s conversation to send it with the skill. Your draft and selection are kept.';
  return '';
}
