export function createWorkspacePresence({h,button,art='/office/art/'}) {
 const image=(name,attrs={})=>h('img',{src:art+'staffmor-'+name+'.webp',alt:'',...attrs});
 const action=(label,fn,attrs={})=>typeof fn==='function'?button(label,fn,attrs):null;
 function inbox({count,confirmed,onOpen}) {
  const known=confirmed===true&&Number.isSafeInteger(count)&&count>=0;
  const zero=known&&count===0;
  const title=zero?'Inbox clear':known?'Needs your answer':'Inbox unavailable';
  const detail=zero?'Nothing needs your answer right now.':known?(count===1?'One request waits on your answer':count+' requests wait on your answer'):'Your inbox could not be checked.';
  return h('section',{class:'home-dashboard-inbox','data-state':known?(zero?'zero':'waiting'):'unknown','aria-labelledby':'home-inbox-head'},
   h('div',{class:'home-dashboard-inbox-head'},h('h2',{id:'home-inbox-head'},'Answer inbox')),
   h('a',{class:'home-dashboard-inbox-link',href:'#inbox',onclick:e=>{e.preventDefault();onOpen?.();}},
    image(zero?'vacation':'listen',{class:'home-dashboard-pose',alt:zero?'Staffmor taking a well-earned break':'Staffmor is alongside you',width:92,height:124}),
    h('h3',{class:'home-dashboard-inbox-title'},title),known&&count>0?h('span',{class:'home-dashboard-inbox-count'},count):null,
    h('p',{class:'home-dashboard-inbox-state'},detail),h('span',{class:'home-dashboard-inbox-open'},known?'Open Answer inbox':'Check Answer inbox')));
 }
 function guide(model,callbacks={}) {
  return h('aside',{class:'staffmor-context'+(model.drawer?' as-drawer':''),id:'staffmor-context','aria-labelledby':'context-title',...(model.drawer?{role:'dialog','aria-modal':model.modal===true?'true':'false'}:{})},
   h('header',{class:'staffmor-context-head'},h('img',{src:art+'staffmor-avatar.png',alt:'',width:32,height:32}),
    h('div',{},h('h2',{id:'context-title'},'Staffmor'),h('p',{class:'context-location'},model.place)),
    action(model.drawer?'×':'−',callbacks.close,{class:'btn quiet','aria-label':model.drawer?'Close Staffmor panel':'Minimize Staffmor panel'})),
   h('div',{class:'staffmor-context-intro'},image('listen',{width:52,height:80}),h('p',{},model.guidance||'Your team and conversations are one click away.')),
   model.activity||model.connection?h('div',{class:'staffmor-context-status'},model.activity||null,model.connection||null):null,
   model.inboxKnown?h('section',{class:'staffmor-context-section'},h('h3',{},'Needs your answer'),h('p',{},model.inboxCount===0?'You’re all caught up.':model.inboxCount===1?'One request is waiting for you.':model.inboxCount+' requests are waiting for you.'),action('Open Answer inbox',callbacks.inbox,{class:'btn quiet'})):null,
   model.links?.length?h('section',{class:'staffmor-context-section'},h('h3',{},'In this view'),h('ul',{class:'staffmor-context-links'},model.links.map(link=>h('li',{},action(link.label,link.open,{class:'btn quiet'}))))):null,
   action('Talk to Staffmor',callbacks.talk,{class:'btn primary staffmor-context-talk'}));
 }
 function restore(onOpen) {
  return action([h('img',{src:art+'staffmor-avatar.png',alt:'',width:24,height:24}),h('span',{},'Staffmor')],onOpen,{class:'btn quiet staffmor-context-restore','aria-controls':'staffmor-context','aria-label':'Show Staffmor panel'});
 }
 function recovery(model,callbacks={}) {
  if(!['failed','delayed'].includes(model?.state))return null;
  return h('div',{class:'office-history-recovery',role:'status'},h('span',{class:'recovery-copy'},model.message),action(model.state==='failed'?'Try again':'Check again',callbacks.retry,{class:'btn quiet',disabled:!model.canRetry,'aria-label':'Try loading messages again'}));
 }
 function pair(model,callbacks={}) {
  const phase=model.phase;
  return h('dialog',{class:'comm-pair-dialog','aria-labelledby':'comm-pair-title'},
   h('header',{class:'comm-pair-head'},h('h2',{id:'comm-pair-title'},'Pair another app'),action('×',callbacks.close,{class:'btn quiet','aria-label':'Close pairing'})),
   h('p',{},'Use your Staffmor office on another computer or phone.'),
   phase==='ready'&&typeof model.code==='string'&&model.code.trim()?[h('code',{class:'comm-pair-code'},model.code),h('p',{},'Open Staffmor on your other device and enter this code.'),model.expiresLabel?h('p',{},model.expiresLabel):null]:
    phase==='requesting'?h('p',{role:'status'},'Getting your pairing code…'):
    phase==='failed'?h('p',{role:'alert'},model.message||'The pairing code could not be created.'):
    phase==='uncertain'?h('p',{role:'status'},'The pairing code isn’t confirmed yet. Check the original request before creating another.'):
    phase==='expired'?h('p',{role:'status'},'This pairing code has expired.'):
    phase==='chooser'?h('p',{},'Create a code for your own account. Your current app stays paired.'):h('p',{role:'status'},'Pairing status could not be checked.'),
   h('div',{class:'comm-pair-actions'},action('Cancel',callbacks.close,{class:'btn quiet'}),
    phase==='ready'&&typeof model.code==='string'&&model.code.trim()?action(model.copied?'Copied':'Copy code',callbacks.copy,{class:'btn primary'}):
    phase==='uncertain'?action('Check again',callbacks.checkOriginal,{class:'btn primary'}):
    phase==='requesting'?null:['chooser','failed','expired'].includes(phase)?action(phase==='failed'?'Try again':'Create pairing code',phase==='failed'?callbacks.retryOriginal:callbacks.create,{class:'btn primary'}):null));
 }
 return {inbox,guide,restore,recovery,pair};
}
