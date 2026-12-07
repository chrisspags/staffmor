import {mergeCoverage,contiguousReadThrough} from './latest-reading.mjs';
import {focusText} from './focus-text.mjs';
export function syncNativeNode(old, fresh) {
  for (const a of [...old.attributes]) if (a.name !== 'style' && !fresh.hasAttribute(a.name)) old.removeAttribute(a.name);
  for (const a of [...fresh.attributes]) if (a.name !== 'style') old.setAttribute(a.name, a.value);
  const handlers = fresh.__on || {};
  for (const type of Object.keys(handlers)) if (!old.__on || !(type in old.__on)) old.addEventListener(type, e => old.__on?.[type]?.(e));
  old.__on = handlers;
}
export function rebindNativeForm(form, desired) {
  const input = form?.querySelector('textarea.office-composer-input');
  const next = desired?.querySelector('textarea.office-composer-input');
  if (!input || !next) throw new Error('The original native composer is not available.');
  syncNativeNode(form, desired); syncNativeNode(input, next);
  if (input.value !== next.value) input.value = next.value;
  next.replaceWith(input); form.replaceChildren(...desired.childNodes);
  return input;
}
export function createLocalCornerController({h, presenter, invocation, feedback, context, resolve, load, drawFeed, drawPrivate, drawMain, fit, save, decorateMain=()=>{}, onClosed=()=>false, media=null, document=globalThis.document}) {
  const state = {open:false,privateFocused:false,channel:null,error:null,loading:false,composing:false,pending:null,height:0,carets:new Map(),scroll:null};
  let ticket=0,scope=null;
  const shell=()=>document.querySelector('.office-console-shell');
  const host=()=>document.getElementById('staffmor-corner-console');
  const main=()=>document.getElementById('workspace-console');
  const field=()=>document.querySelector('.office-composer-input');
  const valid=()=>scope===context().scope;
  const caretKey=()=>state.privateFocused?'dm:'+state.channel.id:'main:'+context().destination;
  function keepCaret(){const i=field();if(i)state.carets.set(caretKey(),[i.selectionStart,i.selectionEnd,i.selectionDirection]);}
  function restoreCaret(input,focus=true){const c=state.carets.get(caretKey());if(focus)focusText(input,{preventScroll:true});input.setSelectionRange(...(c||[input.value.length,input.value.length,'none']));}
  function placeholder(){
    const n=h('div',{'data-corner-reserved':'true'},h('button',{type:'button',class:'btn quiet',onclick:()=>focus(false)},'Write in this page'));
    n.style.height=state.height+'px';n.style.boxSizing='border-box';return n;
  }
  function privateHost(){return h('div',{id:'staffmor-corner-console',class:'office-console-dock'},state.privateFocused&&state.channel?drawPrivate(state.channel):h('button',{type:'button',class:'btn quiet',disabled:!state.channel||null,onclick:()=>focus(true)},state.channel?'Write to Staffmor':'Opening chat…'));}
  function draw(){
    if(!state.open||!valid())return null;
    return presenter.shell({id:'staffmor-corner',feed:drawFeed(state),composerHost:privateHost(),onMinimize:()=>close(),onFocusIn:e=>{if(e.target.closest('.office-assistant-feed'))focus(true,{restoreFocus:false});},onPointerDown:e=>{if(e.target.closest('.office-assistant-feed'))focus(true,{restoreFocus:false});},onKeyDown:e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!e.isComposing&&e.keyCode!==229){e.preventDefault();close();}}});
  }
  function launcher(){const button=invocation.opener({onActivate:toggle,id:'staffmor-corner-opener'});button.classList.add('office-corner-dm-launcher');return button;}
  function mount(){const old=document.getElementById('staffmor-corner');if(!old&&state.open)shell()?.append(draw());}
  function refresh(){
    const old=document.querySelector('#staffmor-corner .office-assistant-feed');if(!old||!valid())return;
    const bottom=old.scrollHeight-old.clientHeight-old.scrollTop<12,top=old.scrollTop;
    const players=media?.capture(old)||[];
    const next=drawFeed(state);old.replaceWith(next);media?.restore(players,next);next.scrollTop=bottom?next.scrollHeight:top;
  }
  function focus(privateTarget,{restoreFocus=true}={}){
    if(state.composing){state.pending=()=>focus(privateTarget,{restoreFocus});return false;}
    if(!valid()||privateTarget&&(!state.open||!state.channel)||state.privateFocused===privateTarget)return false;
    const input=field(),form=input?.closest('form');if(!form)return false;
    keepCaret();
    if(privateTarget){state.height=form.getBoundingClientRect().height;save();const replacement=placeholder();main().append(replacement);state.privateFocused=true;rebindNativeForm(form,drawPrivate(state.channel));host().replaceChildren(form);}
    else{save();state.privateFocused=false;rebindNativeForm(form,drawMain());main().replaceChildren(form);decorateMain();if(host())host().replaceChildren(h('button',{type:'button',class:'btn quiet',onclick:()=>focus(true)},'Write to Staffmor'));}
    restoreCaret(input,restoreFocus);fit();return true;
  }
  function toggle(){if(state.composing){state.pending=toggle;return;}return state.open?close():open();}
  async function open(){
    if(state.composing){state.pending=open;return;}
    if(state.open&&valid()){if(state.channel)focus(true);return;}
    if(!shell()||!field())return;
    const nextScope=context().scope;
    if(scope!==nextScope){state.channel=null;state.carets.clear();state.scroll=null;}
    scope=nextScope;state.open=true;state.error=null;state.loading=true;
    const current=++ticket;mount();
    feedback(document.querySelector('#staffmor-corner'),{invocationId:'corner-'+current,newInvocation:true});
    try{
      const channel=await resolve();if(current!==ticket||!state.open||!valid())return;
      state.channel=channel;state.loading=false;refresh();focus(true);
      await load(channel);if(current===ticket&&state.open&&valid())refresh();
    }catch(e){if(current===ticket&&state.open&&valid()){state.loading=false;state.error=e.message;refresh();}}
  }
  function close({focusReturn=true}={}){
    if(state.composing){state.pending=()=>close({focusReturn});return false;}
    if(!state.open)return true;
    if(state.privateFocused&&valid())focus(false);
    ++ticket;state.open=false;state.loading=false;media?.release(document.getElementById('staffmor-corner'));document.getElementById('staffmor-corner')?.remove();
    const menu=shell()?.querySelector('.owner-navigation-content');
    if(!document.getElementById('staffmor-corner-opener')&&!shell()?.querySelector('.owner-workspace'))(menu||shell())?.append(launcher());
    const restored=onClosed({restore:focusReturn});
    if(!restored&&focusReturn&&!state.privateFocused)(menu?document.getElementById('owner-navigation-toggle'):document.getElementById('staffmor-corner-opener'))?.focus({preventScroll:true});return true;
  }
  function beforeRender(){
    if(state.open&&!valid()){media?.release(document.getElementById('staffmor-corner'));state.open=false;state.privateFocused=false;state.channel=null;state.carets.clear();++ticket;scope=null;}
    const feed=document.querySelector('#staffmor-corner .office-assistant-feed');state.scroll=feed?{top:feed.scrollTop,bottom:feed.scrollHeight-feed.clientHeight-feed.scrollTop<12}:null;
  }
  function afterRender(){decorateMain();const feed=document.querySelector('#staffmor-corner .office-assistant-feed');if(feed&&state.scroll)feed.scrollTop=state.scroll.bottom?feed.scrollHeight:state.scroll.top;}
  function composition(start){state.composing=start;if(!start&&state.pending){const action=state.pending;state.pending=null;queueMicrotask(action);}}
  function navigate(action){if(state.composing){state.pending=()=>{close({focusReturn:false});action();};return false;}close({focusReturn:false});return true;}
  return {state,open,close,toggle,focus,draw,launcher,placeholder,refresh,beforeRender,afterRender,composition,navigate};
}

export function createLocalSummaryAction({orgId,memberId,read,write,api,makeId}) {
  let record=read(),busy=false,error=null,acceptedAt=null;
  const valid=r=>r&&typeof r.clientId==='string'&&r.intent==='summarize-missed'&&r.about&&typeof r.about==='object';
  if(!valid(record))record=null;
  const save=()=>{if(write(record)!==true)throw new Error('This request could not be saved. Nothing new was sent.');};
  function accept(value){
    const scope=value?.scope;
    if(value?.version!==1||!scope||scope.orgId!==orgId||scope.memberId!==memberId||!['waiting','working','uncertain','refused','complete','stale'].includes(value.state)||typeof value.messageId!=='string'||typeof value.sourceRevision!=='string'||typeof value.channelId!=='string')throw new Error('The summary acknowledgment could not be verified.');
    if(record.about.channelId?scope.channelId!==record.about.channelId:scope.view!==record.about.view)throw new Error('The summary scope does not match this original request.');
    if(record.status&&(record.status.messageId!==value.messageId||record.status.channelId!==value.channelId||record.status.sourceRevision!==value.sourceRevision||record.status.noticeId!==value.noticeId))throw new Error('The original summary identity changed.');
    if(value.state==='working'&&(!value.typing||!value.activity?.turnId||value.activity.noticeId!==value.noticeId||value.activity.messageId!==value.messageId))throw new Error('Current summary work is not joined to this request.');
    if(value.state==='complete'&&(!value.result||value.result.replyTo!==value.messageId||value.result.channelId!==value.channelId||typeof value.result.turnId!=='string'))throw new Error('The original typed summary result is missing.');
    record.status=value;save();acceptedAt=Date.now();return value;
  }
  async function status(){if(!record?.status)return null;return accept(await api('status',{about:record.about,messageId:record.status.messageId,sourceRevision:record.status.sourceRevision}));}
  async function request(about){
    if(busy)return;busy=true;error=null;
    try{
      if(record?.status&&['waiting','working','uncertain'].includes(record.status.state))return await status();
      if(!record||record.status){record={clientId:makeId(),intent:'summarize-missed',about:structuredClone(about),sourceRevision:null};}
      save();return accept(await api('prepare',{clientId:record.clientId,intent:record.intent,about:record.about,sourceRevision:record.sourceRevision}));
    }catch(e){error=e.message;throw e;}finally{busy=false;}
  }
  return {request,status,get record(){return record;},get currentStatus(){const value=record?.status;if(!value)return null;return acceptedAt!==null&&Date.now()-acceptedAt<5000?value:{...value,state:'unverified',typing:false,activity:null};},get busy(){return busy;},get error(){return error;}};
}

export function createLocalCornerReads({memberId,active,send,onReceipt}) {
 let key=null,ready=null,rows=[],busy=false,error=null;
 function bind(scope,channelId,page){
  const next=scope+'|'+channelId,b=page?.readBoundary;
  if(!b||b.channelId!==channelId||!Number.isSafeInteger(b.lastReadSeq)||!Number.isSafeInteger(b.observedThroughSeq)||b.lastReadSeq>b.observedThroughSeq)throw Error('The private read boundary could not be verified.');
  if(key!==next){key=next;ready={channelId,boundary:b,seen:new Set(),coverage:[],ackedThrough:b.lastReadSeq};error=null;}
  if(b.lastReadSeq>ready.ackedThrough)ready.ackedThrough=b.lastReadSeq;
  if(b.observedThroughSeq>=ready.boundary.observedThroughSeq)ready.boundary=b;
  ready.coverage=mergeCoverage(ready.coverage,page.coverage);rows=page.messages;
 }
 function present(seqs){if(!ready)return;for(const seq of seqs)if(rows.some(m=>m.seq===seq))ready.seen.add(seq);}
 async function read({retry=false}={}){
  if(!ready||busy||error&&!retry||!active(key))return;
  const through=contiguousReadThrough(rows,ready,memberId());if(through<=ready.ackedThrough)return;
  const original=ready,scope=key,originalRows=rows;busy=true;error=null;
  try{
   const r=await send(original.channelId,through);
   if(ready!==original||key!==scope||!active(scope))return;
   if(r?.channelId!==original.channelId||!Number.isSafeInteger(r.lastReadSeq)||r.lastReadSeq<through||!Number.isSafeInteger(r.observedThroughSeq)||r.observedThroughSeq<r.lastReadSeq||!Number.isSafeInteger(r.unread)||r.unread<0)throw Error('The private read receipt could not be verified.');
   original.ackedThrough=r.lastReadSeq;original.boundary={...original.boundary,...r};onReceipt(r,originalRows);
  }catch(e){if(ready===original&&active(scope))error='Couldn’t save this chat’s read position. Its unread count is unchanged.';}
  finally{busy=false;}
 }
 return {bind,present,read,get error(){return error;},get key(){return key;},get boundary(){return ready?.boundary;}};
}
