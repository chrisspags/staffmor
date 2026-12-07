import {createNativeProjection,projectNativeViews,nativeScopeAllowed} from './local-react-projection.mjs';
import {retainNativeSharedView} from './local-react-retain.mjs';

const isObj=(v)=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const isId=(v,prefix)=>typeof v==='string'&&new RegExp('^'+prefix+'_[a-z2-7]{20}$').test(v);
const isCount=(v)=>Number.isSafeInteger(v)&&v>=0;
const isIso=(v)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const isAns=(v)=>v===null||(isObj(v)&&typeof v.text==='string'&&isIso(v.at));
const emptyWaiting=()=>({ids:[],state:'unknown',source:'none'});

export function ownerWaiting(snapshot,channelId){
 const inbox=snapshot?.home?.inbox,convs=new Set((snapshot?.conversations||[]).map(c=>c.id));
 if(!isObj(inbox)||!convs.has(channelId))return emptyWaiting();
 if(Object.prototype.hasOwnProperty.call(inbox,'ownerActions')){
  const oa=inbox.ownerActions;
  if(!isObj(oa)||oa.version!==1||!isCount(oa.count)||!isObj(oa.counts)||!['decision','action','answer'].every(k=>isCount(oa.counts[k]))||oa.counts.decision+oa.counts.action+oa.counts.answer!==oa.count||!Array.isArray(oa.rows)||oa.rows.length>50||oa.rows.length>oa.count)return emptyWaiting();
  const seen=new Set(),hit=new Set(),counts={decision:0,action:0,answer:0};
  for(const r of oa.rows){
   if(!isObj(r)||!isId(r.requestId,'msg')||!isId(r.itemId,'msg')||!isId(r.channelId,'chan')||!convs.has(r.channelId)||!(r.needs==='answer'?r.revision===null:Number.isSafeInteger(r.revision)&&r.revision>=1)||!isCount(r.seq)||!['decision','action','answer'].includes(r.needs)||!isAns(r.answer)||![null,'approve'].includes(r.decision)||!isIso(r.askedAt)||!['from','question','task'].every(k=>typeof r[k]==='string')||seen.has(r.requestId))return emptyWaiting();
   if(r.needs==='action'){
    if(r.decision!=='approve'||!isObj(r.action)||typeof r.action.available!=='boolean'||!(r.action.reason===null||typeof r.action.reason==='string')||typeof r.action.text!=='string')return emptyWaiting();
   }else if(r.action!==null||r.decision!==null)return emptyWaiting();
   seen.add(r.requestId);counts[r.needs]++;
   if(r.channelId===channelId){hit.add(r.itemId);hit.add(r.requestId);}
  }
  return Object.keys(counts).some(k=>counts[k]>oa.counts[k])||(oa.count===seen.size&&Object.keys(counts).some(k=>counts[k]!==oa.counts[k]))?emptyWaiting():{ids:[...hit].sort(),state:oa.count===seen.size?'complete':'partial',source:'ownerActions'};
 }
 if(!Array.isArray(inbox.pending)&&!Array.isArray(inbox.history))return emptyWaiting();
 const byReq=new Map();
 for(const r of [...(Array.isArray(inbox.pending)?inbox.pending:[]),...(Array.isArray(inbox.history)?inbox.history:[])]){
  if(!isObj(r)||r.channelId!==channelId||!isId(r.itemId,'msg')||!isId(r.requestId,'msg'))continue;
  const b=r.blocker;let owed;
  if(isObj(b)&&b.requestId===r.requestId&&b.itemId===r.itemId&&b.conversationId===channelId){
   if(['checking','resolved','held','superseded'].includes(b.state)||b.ownerActionRecorded)owed=false;
   else if(b.state==='blocked'&&b.ownerActionRecorded===null){
    if(b.decision===null||(isObj(b.decision)&&b.decision.decision==='approve'&&typeof b.ownerAction==='string'&&b.ownerAction.trim()))owed=true;
    else if(isObj(b.decision)&&['deny','chat'].includes(b.decision.decision))owed=false;
   }
  }else if(b===null&&r.decision==null&&isAns(r.answer))owed=r.answer===null;
  if(owed===undefined)continue;
  const prev=byReq.get(r.requestId);
  byReq.set(r.requestId,{itemId:r.itemId,owed,conflict:Boolean(prev&&(prev.conflict||prev.itemId!==r.itemId||prev.owed!==owed))});
 }
 const out=new Set();
 for(const [reqId,v] of byReq)if(v.owed&&!v.conflict){out.add(v.itemId);out.add(reqId);}
 return {ids:[...out].sort(),state:'partial',source:'legacy'};
}

let sharedReactPromise=null,sharedReactMod=null;
function loadSharedReact(){
 if(sharedReactMod)return Promise.resolve(sharedReactMod);
 if(!sharedReactPromise)sharedReactPromise=import('/staffmor-react-shared.js').then(m=>{sharedReactMod=m;return m;}).catch(()=>{sharedReactPromise=null;return null;});
 return sharedReactPromise;
}

export function createNativeReactWorkspace({document,context,actions}){
 const projection=createNativeProjection(),ports=projection.ports,forced=new Set(),floors=new Map(),entryFloors=new Map(),checks=new Map();
 let current=null,host=null,mount=null;
 const hasContent=()=>Boolean(current?.workspace.available&&['office','conversation'].includes(current.mode));
 const scopeKey=c=>[c.identity,c.channelId,c.generation].join(':');
 function still(s){const c=context();return nativeScopeAllowed(c)&&c.identity===s.identityKey&&c.generation===s.generation&&c.channelId===s.channelId;}
 function permittedNavigation(identity){const c=context(),s=ports.workspace.getSnapshot();return nativeScopeAllowed(c)&&c.identity===identity&&s?.available&&s.identity===identity?c:null;}
 function channelAction(fn){return (identity,id)=>{const c=permittedNavigation(identity),s=ports.workspace.getSnapshot();if(!c||!c.channels.some(x=>x.id===id)||![...s.rooms,...s.chats].some(x=>x.id===id))return;return fn(id);};}
 Object.assign(ports.workspace,{open:channelAction(id=>actions.open(id)),inbox:identity=>{if(permittedNavigation(identity))return actions.inbox();},tasks:identity=>{if(permittedNavigation(identity))return actions.tasks();},chats:identity=>{if(permittedNavigation(identity))return actions.chats();}});
 Object.assign(ports.conversation,{
  setDraft(text){const s=ports.conversation.getSnapshot();if(still(s)&&s.scopeSupported)actions.edit(text);},
  send(){const s=ports.conversation.getSnapshot();if(!still(s)||!s.canSend)return Promise.reject(Error('This conversation is not ready. Your draft is kept.'));return Promise.resolve(actions.send());},
  checkOriginal(id){const s=ports.conversation.getSnapshot();if(!still(s)||!s.pending.some(x=>x.id===id))return Promise.reject(Error('Choose this conversation’s original request.'));if(checks.has(id))return checks.get(id);const work=Promise.resolve(actions.check(id)).finally(()=>checks.delete(id));checks.set(id,work);return work;},
  loadOlder(){const s=ports.conversation.getSnapshot();return still(s)?Promise.resolve(actions.older()):Promise.resolve();},
  latest(){const s=ports.conversation.getSnapshot();return still(s)?Promise.resolve(actions.latest()):Promise.resolve();},
  presented(p){const s=ports.conversation.getSnapshot();return still(s)&&p.channelId===s.channelId&&p.generation===s.generation?Promise.resolve(actions.presented(p,'conversation')):Promise.resolve();},
  browsing(){const s=ports.conversation.getSnapshot();if(still(s))actions.browsing();}
 });
 Object.assign(ports.office,{
  loadOlder:ports.conversation.loadOlder,checkOriginal:ports.conversation.checkOriginal,
  openOriginal(p){const s=ports.office.getSnapshot();if(!s.eligible||p.visit!==s.visit||!s.rows.some(r=>r.id===p.rowId)||scopeKey(context())!==s.visit)return Promise.resolve();return Promise.resolve(actions.original(s.channelId,p.rowId));},
  presented(p){const s=ports.office.getSnapshot();if(!s.eligible||p.visit!==s.visit||scopeKey(context())!==s.visit)return Promise.resolve();return Promise.resolve(actions.presented({channelId:s.channelId,generation:s.generation,seqs:p.seqs},'office'));}
 });
 function clear(){mount?.clear();current=null;}
 function publish(){
  const c=context(),key=scopeKey(c),channel=c.channels?.find(x=>x.id===c.channelId),office=channel?.kind==='room'&&!channel.conversation&&!channel.private&&!channel.staffmor;
  if(office&&!floors.has(key)){const n=entryFloors.has(c.identity+':'+c.channelId)?entryFloors.get(c.identity+':'+c.channelId):c.lastReadSeq;floors.set(key,Number.isSafeInteger(n)&&n>=0?n+1:null);entryFloors.delete(c.identity+':'+c.channelId);}
  const inbox=c.inbox&&Object.prototype.hasOwnProperty.call(c.inbox,'ownerActions')?{...c.inbox,ownerActions:c.inbox.ownerActions?.rows?.length>50?{...c.inbox.ownerActions,rows:c.inbox.ownerActions.rows.slice(0,50)}:c.inbox.ownerActions}:c.inbox;
  const waiting=ownerWaiting({conversations:c.channels,home:{inbox}},c.channelId);
  current=projectNativeViews({...c,forceNative:c.forceNative===true||forced.has(key)||c.blocked||office||(!office&&!actions.nativePresentation?.commit)},waiting,floors.get(key)??null);projection.publish(current);
  if(!current.workspace.available)clear();
  while(floors.size>60)floors.delete(floors.keys().next().value);
  return current;
 }
 function renderMount(el){
  if(!hasContent()||!el?.isConnected||!sharedReactMod?.createSharedWorkspaceMount){clear();return;}
  if(el!==host){mount?.dispose();host=el;mount=sharedReactMod.createSharedWorkspaceMount(el);}
  const c=context();mount.render({identity:c.identity,mode:current.mode,blocked:c.blocked,workspace:ports.workspace,conversation:ports.conversation,office:ports.office,nativePresentation:actions.nativePresentation,links:actions.links(),onFullTools:()=>{forced.add(scopeKey(context()));actions.redraw();}});
 }
 return {
  publish,get mode(){return current?.mode||'hidden';},get available(){return hasContent();},
  beforeEnter(id){const c=context();if(nativeScopeAllowed(c)){const n=c.readRows?.find(r=>r.channelId===id)?.lastReadSeq;entryFloors.set(c.identity+':'+id,Number.isSafeInteger(n)&&n>=0?n:null);}},
  slot(){const c=context(),el=document.createElement('div');el.id='native-react-workspace';el.dataset.nativeReactScope=c.identity;return el;},
  retain(view,app,extraAnchors=[]){
   const old=app.querySelector('#native-react-workspace'),fresh=view.querySelector('#native-react-workspace');
   if(!old||!fresh||!current?.workspace.available||old.dataset.nativeReactScope!==fresh.dataset.nativeReactScope)return false;
   const anchors=[[old,fresh]],live=app.querySelector('textarea.office-composer-input'),input=view.querySelector('textarea.office-composer-input');
   if(live&&input&&live.id===input.id&&live.form?.dataset.consoleContext===input.form?.dataset.consoleContext)anchors.push([live,input]);
   const selected=document.activeElement;if(selected?.tagName==='SELECT'&&selected.id&&app.contains(selected)){const next=view.querySelector('#'+CSS.escape(selected.id));if(next?.tagName==='SELECT')anchors.push([selected,next]);}
   for(const pair of extraAnchors){if(pair&&pair[0]&&pair[1])anchors.push(pair);}
   return retainNativeSharedView(app.firstElementChild,view,anchors);
  },
  mounted(){
   const el=document.getElementById('native-react-workspace');if(!hasContent()||!el?.isConnected){clear();return;}
   if(sharedReactMod){renderMount(el);return;}
   void loadSharedReact().then(m=>{if(m&&hasContent()&&el.isConnected)renderMount(el);});
  },
  clear,ports,
  feed(){return current?.mode==='office'?host?.querySelector('.office-feed'):current?.mode==='conversation'?host?.querySelector('.conversation .react-conversation-feed'):null;},
  rows(){return [...(this.feed()?.querySelectorAll(current?.mode==='conversation'?'[data-react-message-id][data-seq]':'[data-message-id][data-seq]')||[])];},
  capture(){const feed=this.feed();if(!feed||!feed.getBoundingClientRect().height)return null;const box=feed.getBoundingClientRect(),rows=this.rows(),first=rows.find(x=>x.getBoundingClientRect().bottom>box.top+1),newest=current.mode==='conversation'?rows.at(-1):rows[0];return {channelId:context().channelId,projectionTaskId:null,atTop:feed.scrollTop<4,atBottom:feed.scrollHeight-feed.scrollTop-feed.clientHeight<=4,anchor:first?{id:'msg-'+(first.dataset.reactMessageId||first.dataset.messageId),seq:Number(first.dataset.seq),offset:first.getBoundingClientRect().top-box.top}:null,scrollTop:feed.scrollTop,followingDirect:current.mode==='conversation'&&feed.scrollHeight-feed.scrollTop-feed.clientHeight<=4,newestId:newest?'msg-'+(newest.dataset.reactMessageId||newest.dataset.messageId):null};}
 };
}
