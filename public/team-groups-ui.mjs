import {ofAvatar,railPressed} from './office-feed.mjs';
import {focusText} from './focus-text.mjs';
import {groupSections} from './team-groups-model.mjs';
const MIME='application/x-staffmor-team-layout';
const QUICK_APPS=[
 {id:'claude',label:'Claude'},
 {id:'chatgpt',label:'ChatGPT'},
 {id:'google-antigravity',label:'Antigravity'},
 {id:'customcli',label:'contributor'},
];
const QUICK_DOMAINS=[
 {id:'work',label:'Work'},
 {id:'personal',label:'Personal'},
 {id:'both',label:'Both'},
];
const DESKTOP_SESSION_APPS=new Set(['claude','chatgpt','google-antigravity']);
const APP_BADGE={claude:'Claude',chatgpt:'ChatGPT',connector:'Agent',unassigned:'Unassigned'};
function shortSessionFolder(s){
 const raw=String(s?.cwd||'').replace(/\/+$/,'');
 if(raw){
  const parts=raw.split('/').filter(Boolean);
  if(parts.length>=2)return parts.slice(-2).join('/');
  if(parts.length===1)return parts[0];
 }
 return String(s?.folderLabel||'').trim();
}
function formatDesktopSessionLabel(s){
 const title=String(s?.title||'').trim();
 const folder=shortSessionFolder(s);
 if(title&&folder&&folder.toLowerCase()!==title.toLowerCase()&&!folder.toLowerCase().endsWith('/'+title.toLowerCase())&&title.toLowerCase()!==String(s?.folderLabel||'').trim().toLowerCase()){
  return title+' · '+folder;
 }
 if(title&&folder&&folder.includes('/'))return title+' · '+folder;
 return title||folder||String(s?.id||'').slice(0,12);
}
function findMatchingDesktopSession(typedName,list){
 const q=String(typedName||'').trim().toLowerCase();
 if(!q||!Array.isArray(list)||!list.length)return null;
 return list.find(s=>{
  const t=String(s?.title||'').trim().toLowerCase();
  const f=String(s?.folderLabel||'').trim().toLowerCase();
  return (t&&t===q)||(f&&f===q);
 })||null;
}
function toDesktopSessionPayload(s){
 if(!s||!s.kind)return null;
 if(s.kind==='claude')return {kind:'claude',sessionId:s.sessionId,nativeDesktopId:s.nativeDesktopId,cwd:s.cwd};
 if(s.kind==='chatgpt')return {kind:'chatgpt',threadId:s.threadId,...(s.cwd?{cwd:s.cwd}:{})};
 if(s.kind==='google-antigravity')return {kind:'google-antigravity',conversationId:s.conversationId};
 return null;
}
let clearGesture=null;
export function longPressMenu(e,open){
 if(e.pointerType!=='touch'&&e.pointerType!=='pen'||e.target.closest?.('button,input,summary'))return;
 clearGesture?.();
 const node=e.currentTarget,doc=node.ownerDocument||document,rail=node.closest?.('.tg-rail'),railId=rail?.id,scope=rail?.dataset.teamLayoutScope;
 const x=e.clientX,y=e.clientY,pointer=e.pointerId;let timer,opened=false;
 const cleanup=()=>{clearTimeout(timer);for(const [type,fn] of [['pointermove',move],['pointerup',up],['pointercancel',cleanup],['click',click],['pointerdown',next]])doc.removeEventListener(type,fn,true);if(clearGesture===cleanup)clearGesture=null;};
 const click=ev=>{if(ev.detail===0&&!ev.pointerType)return;ev.preventDefault();ev.stopImmediatePropagation();cleanup();};
 const next=()=>cleanup();
 const move=ev=>{if(ev.pointerId===pointer&&!opened&&Math.hypot(ev.clientX-x,ev.clientY-y)>8)cleanup();};
 const up=ev=>{if(ev.pointerId!==pointer)return;if(!opened){cleanup();return;}doc.removeEventListener('pointermove',move,true);doc.removeEventListener('pointerup',up,true);doc.removeEventListener('pointercancel',cleanup,true);};
 for(const [type,fn] of [['pointermove',move],['pointerup',up],['pointercancel',cleanup]])doc.addEventListener(type,fn,true);
 clearGesture=cleanup;
 timer=setTimeout(()=>{
  const current=railId?doc.getElementById(railId):null;
  if(railId&&(!current||current.dataset.teamLayoutScope!==scope)){cleanup();return;}
  opened=true;doc.addEventListener('click',click,true);doc.addEventListener('pointerdown',next,true);open();
 },450);
}
const railMounts=new Map();
export function popupPosition(anchor,width,height,{width:vw,height:vh}){
 const gap=8,w=Math.max(0,Math.min(width,vw-gap*2)),h=Math.max(0,Math.min(height,vh-gap*2));
 const below=anchor.bottom+4,above=anchor.top-h-4;
 return {left:Math.max(gap,Math.min(anchor.right-w,vw-gap-w)),top:Math.max(gap,Math.min(below+h<=vh-gap?below:above,vh-gap-h)),width:w,maxHeight:Math.max(0,vh-gap*2)};
}
export function syncTeamRailUI(doc=document){
 const activeId=doc.activeElement?.id;
 for(const old of doc.querySelectorAll('[data-team-popup-host]'))old.remove();
 for(const rail of doc.querySelectorAll('.tg-rail[data-team-layout-scope]')){
  const mount=railMounts.get(rail.id);if(!mount||mount.scope!==rail.dataset.teamLayoutScope)continue;
  const popups=[...rail.querySelectorAll('[data-team-popup]')];
  if(popups.length){
   const host=doc.createElement('div');host.className='of tg-popup-host';host.dataset.teamPopupHost=rail.id;
   const style=doc.defaultView.getComputedStyle(rail);
   for(const key of ['--of-ink','--of-paper','--of-muted','--of-rule','--of-soft','--of-accent','--of-focus','--of-sans','--ground','--raised','--soft','--ink','--ink-2','--rule','--accent','--on-accent','--danger','--danger-bg','--sh-float'])host.style.setProperty(key,style.getPropertyValue(key));
   host.style.fontFamily=style.fontFamily;host.style.fontSize=style.fontSize;doc.body.append(host);
   for(const popup of popups)host.append(popup);
   const menu=host.querySelector('[role=menu]'),opener=menu&&doc.getElementById(menu.dataset.teamOpener);
   if(menu&&opener){
    const vw=doc.defaultView.innerWidth,vh=doc.defaultView.innerHeight;
    menu.style.maxHeight=Math.max(0,vh-16)+'px';menu.style.width=Math.min(240,Math.max(0,vw-16))+'px';
    if(vw<=760&&menu.classList.contains('tg-move-menu')){menu.style.left='0px';menu.style.right='0px';menu.style.bottom='0px';menu.style.top='auto';menu.style.width='auto';}
    else{const pos=popupPosition(opener.getBoundingClientRect(),menu.getBoundingClientRect().width,menu.getBoundingClientRect().height,{width:vw,height:vh});menu.style.left=pos.left+'px';menu.style.top=pos.top+'px';menu.style.bottom='auto';menu.style.right='auto';}
   }
  }
  const requested=mount.state.focusTarget;
  const target=requested?doc.getElementById(requested.id):activeId?doc.getElementById(activeId):null;
  if(target){if(requested?.form)target.closest('.tg-name-form,.tg-add-seat-panel')?.scrollIntoView({block:'nearest'});focusText(target,{preventScroll:true},requested?undefined:{preserveActive:true});}
  if(requested)mount.state.focusTarget=null;
 }
}
export function ofTeamRail(h,{title='Team',summary,rows=[],lead=[],groups=[],holds=[],rooms=[],archived=[],state={},scope='',idp='of',onOpen,onOpenRoom,onPin,onTask,onMove,onAction,onState,onClose,onUsage,onDelivery,onClis,onAddSeat,onArchiveSeat,onRestoreSeat,addSeatFullHref=null,defaultDomain='work',fetchDesktopSessions=null,find}={}){
 const parts=groupSections(rows,groups),all=new Map(rows.map(r=>[r.id,r])),set=next=>{Object.assign(state,next);onState?.();};
 railMounts.set(idp+'-rail',{state,scope});
 const newId=idp+'-new-group',addSeatBtnId=idp+'-add-seat',rowId=r=>idp+'-more-'+r.id,groupId=g=>idp+'-group-more-'+g.id,menuId=idp+'-menu';
 const normDomain=d=>(d==='personal'||d==='both')?d:'work';
 const loadDesktopSessions=()=>{
  if(!fetchDesktopSessions||!state.addSeat)return;
  const reqId=(state.addSeatSessionReq||0)+1;
  state.addSeatSessionReq=reqId;
  state.addSeat={...state.addSeat,sessionsLoading:true,needsSessionsFetch:false};
  Promise.resolve().then(()=>fetchDesktopSessions()).then(data=>{
   if(!state.addSeat||state.addSeatSessionReq!==reqId)return;
   const safe={
    claude:Array.isArray(data?.claude)?data.claude:[],
    chatgpt:Array.isArray(data?.chatgpt)?data.chatgpt:[],
    'google-antigravity':Array.isArray(data?.['google-antigravity'])?data['google-antigravity']:[],
    observedAt:data?.observedAt||null,
   };
   state.addSeat={...state.addSeat,sessions:safe,sessionsLoading:false};
   onState?.();
  }).catch(()=>{
   if(!state.addSeat||state.addSeatSessionReq!==reqId)return;
   state.addSeat={...state.addSeat,sessions:state.addSeat.sessions||{claude:[],chatgpt:[],'google-antigravity':[]},sessionsLoading:false};
   onState?.();
  });
 };
 if(state.addSeat&&state.addSeat.needsSessionsFetch&&fetchDesktopSessions){
  loadDesktopSessions();
 }
 const close=()=>set({menu:null,draft:null,focusTarget:{id:state.returnFocus||newId}});
 const closeAddSeat=()=>set({addSeat:null,focusTarget:{id:addSeatBtnId}});
 const openAddSeat=()=>{
  const nextAddSeat={name:'',app:'google-antigravity',job:'',domain:normDomain(defaultDomain),selectedSessionId:'',sessions:null,sessionsLoading:Boolean(fetchDesktopSessions),needsSessionsFetch:false,busy:false,error:''};
  Object.assign(state,{menu:null,draft:null,addSeat:nextAddSeat,focusTarget:{id:idp+'-add-seat-name',form:true}});
  if(fetchDesktopSessions)loadDesktopSessions();
  onState?.();
 };
 const action=(a,focusId=state.returnFocus||newId)=>{set({menu:null,draft:null,focusTarget:{id:focusId}});onAction?.(a);};
 const editor=(mode,g=null,seat=null,returnFocus=newId)=>set({menu:null,addSeat:null,returnFocus,draft:{mode,id:g?.id||null,value:g?.name||'',seatId:seat},focusTarget:{id:idp+'-group-name',form:true}});
 const openRow=r=>set({menu:{seatId:r.id,confirmArchive:false},returnFocus:rowId(r),focusTarget:{id:menuId+'-first'}});
 const openGroup=g=>set({menu:{groupId:g.id},returnFocus:groupId(g),focusTarget:{id:menuId+'-first'}});
 const menuKeys=e=>{if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();e.stopPropagation();close();return;}if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();const items=[...e.currentTarget.querySelectorAll('[role=menuitem]:not(:disabled)')],at=items.indexOf(e.currentTarget.ownerDocument.activeElement);items[e.key==='Home'?0:e.key==='End'?items.length-1:(at+(e.key==='ArrowUp'?-1:1)+items.length)%items.length]?.focus({preventScroll:true});}};
 const move=(r,to)=>{close();onMove?.(r,to);};
 const start=(e,payload)=>{if(e.target.closest?.('button:not(.tg-grip),input')){e.preventDefault();return;}e.dataTransfer.setData(MIME,JSON.stringify({...payload,scope}));e.dataTransfer.effectAllowed='move';};
 const accept=e=>{if([...e.dataTransfer.types].includes(MIME)){e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';}};
 const drop=(e,list,index,groupId=null)=>{e.preventDefault();e.stopPropagation();let p;try{p=JSON.parse(e.dataTransfer.getData(MIME));}catch{return;}if(p.scope!==scope)return;if(p.seatId&&all.has(p.seatId))onMove?.(all.get(p.seatId),{list,index});else if(p.groupId&&groupId&&groups.some(g=>g.id===p.groupId)){action({type:'move-group',id:p.groupId,index:groups.findIndex(g=>g.id===groupId)});}};
 const chevron=collapsed=>h('span',{class:'tg-chevron'+(collapsed?' is-collapsed':''),'aria-hidden':'true'});
 const menuFor=r=>state.menu?.seatId===r.id;
 const row=(r,list,index)=>h('li',{class:'tg-agent of-agent is-'+r.state+(r.work?.deliveryUnconfirmed?' has-delivery-uncertainty':'')+(menuFor(r)?' is-menu-owner':'')+(r.work?.summary&&!r.work?.task?' has-work-read':''),hidden:!!find?.value&&!((r.name+' '+(r.work?.task?.title||'')+' '+(r.work?.summary||'')+' '+(r.work?.status||'')).toLowerCase().includes(find.value.trim().toLowerCase())),'data-seat':r.id,'data-find':(r.name+' '+(r.work?.task?.title||'')+' '+(r.work?.summary||'')+' '+(r.work?.status||'')).toLowerCase(),draggable:list?'true':null,
  ondragstart:list?e=>start(e,{seatId:r.id}):null,ondragover:list?accept:null,ondrop:list?e=>{const b=e.currentTarget.getBoundingClientRect();drop(e,list,index+(e.clientY>b.top+b.height/2?1:0));}:null,
  onpointerdown:list?e=>longPressMenu(e,()=>openRow(r)):null,oncontextmenu:list?e=>{e.preventDefault();openRow(r);}:null},
  h('a',{class:'of-agent-open',id:idp+'-agent-'+r.id,href:r.href||null,draggable:'false',onpointerdown:railPressed,onclick:e=>{onOpen?.(r,e);}},h('i',{class:'of-agent-dot','aria-hidden':'true'}),ofAvatar(h,r,true),h('span',{class:'of-agent-text'},h('span',{class:'team-work-name'},h('b',null,r.name),r.work?.since?h('time',null,r.work.since):null),h('span',{class:'of-agent-line team-work-status'},r.work?.status||r.line||''),r.work?.summary?h('span',{class:'team-work-read',title:r.work.summary},r.work.summary):null),r.unread?h('span',{class:'of-agent-unread'},h('span',{class:'of-vh'},', unread messages')):null),
  list?h('button',{id:rowId(r),class:'tg-row-more'+(menuFor(r)?' is-open':''),type:'button','aria-label':'Actions for '+r.name,'aria-haspopup':'menu','aria-expanded':String(menuFor(r)),onclick:()=>menuFor(r)?close():openRow(r)},'…'):null,
  menuFor(r)?[h('button',{type:'button',class:'tg-menu-scrim','data-team-popup':'scrim','aria-label':'Close menu',onclick:close}),h('div',{id:menuId,class:'tg-menu tg-move-menu',role:'menu','data-team-popup':'menu','data-team-opener':rowId(r),onkeydown:menuKeys,'aria-label':'Actions for '+r.name},
   h('div',{class:'tg-sheet-name'},h('b',null,r.name),h('button',{id:menuId+'-close',type:'button','aria-label':'Close menu',onclick:close},'×')),
   h('p',{class:'tg-menu-label'},'Move to'),
   groups.map((g,i)=>h('button',{id:i===0?menuId+'-first':menuId+'-group-'+g.id,type:'button',role:'menuitem',onclick:()=>move(r,{list:'group:'+g.id,index:g.seats.length})},g.name,g.seats.includes(r.id)?h('span',{'aria-hidden':'true'},'✓'):null)),
   h('button',{id:groups.length?menuId+'-team':menuId+'-first',type:'button',role:'menuitem',onclick:()=>move(r,{list:'team',index:rows.length})},'Team'),
   h('button',{id:menuId+'-new',type:'button',role:'menuitem',onclick:()=>editor('create',null,r.id,rowId(r))},'New group…'),
   onPin?h('button',{id:menuId+'-pin',type:'button',role:'menuitem',onclick:()=>{close();onPin(r);}},r.pinned?'Unpin':'Pin to top'):null,
   onArchiveSeat&&r.id!=='staffmor'?h('div',{class:'tg-menu-sep',role:'separator'}):null,
   onArchiveSeat&&r.id!=='staffmor'?h('button',{
    id:menuId+'-archive',type:'button',role:'menuitem',
    class:'tg-menu-danger'+(state.menu?.confirmArchive?' is-confirming':''),
    onclick:async()=>{
     if(!state.menu?.confirmArchive){set({menu:{...state.menu,confirmArchive:true},focusTarget:{id:menuId+'-archive'}});return;}
     close();
     await onArchiveSeat(r);
    }
   },state.menu?.confirmArchive?'Confirm archive '+r.name:'Archive '+r.name):null)]:null);
 const list=(items,key)=>h('ul',{class:'of-rail-list tg-list','data-drag':key,ondragover:accept,ondrop:e=>drop(e,key,items.length)},items.map((r,i)=>row(r,key,i)));
 const group=g=>h('section',{class:'tg-group','data-group':g.id},h('header',{class:'tg-group-head',ondragover:accept,ondrop:e=>drop(e,'group:'+g.id,g.rows.length,g.id)},
  h('button',{id:idp+'-group-grip-'+g.id,class:'tg-grip',type:'button',draggable:'true','aria-label':'Reorder '+g.name+' with up or down arrows',ondragstart:e=>start(e,{groupId:g.id}),onkeydown:e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const at=groups.findIndex(x=>x.id===g.id);action({type:'move-group',id:g.id,index:Math.max(0,Math.min(groups.length-1,at+(e.key==='ArrowUp'?-1:1)))},idp+'-group-grip-'+g.id);}}},'⠿'),
  h('button',{class:'tg-collapse',type:'button','aria-expanded':String(!g.collapsed),'aria-label':(g.collapsed?'Expand ':'Collapse ')+g.name,onclick:()=>action({type:'collapse',id:g.id,collapsed:!g.collapsed})},chevron(g.collapsed)),h('b',null,g.name),h('span',{class:'tg-count'},String(g.rows.length)),
  h('div',{class:'tg-group-tools'},h('button',{type:'button',id:groupId(g),class:'tg-group-more','aria-label':g.name+' group menu','aria-haspopup':'menu','aria-expanded':String(state.menu?.groupId===g.id),onclick:()=>state.menu?.groupId===g.id?close():openGroup(g)},'…'),state.menu?.groupId===g.id?[h('button',{class:'tg-menu-scrim',type:'button','data-team-popup':'scrim','aria-label':'Close group menu',onclick:close}),h('div',{id:menuId,class:'tg-menu',role:'menu','data-team-popup':'menu','data-team-opener':groupId(g),onkeydown:menuKeys},h('button',{id:menuId+'-first',type:'button',role:'menuitem',onclick:()=>editor('rename',g,null,groupId(g))},'Rename'),h('button',{id:menuId+'-delete',type:'button',role:'menuitem',onclick:()=>action({type:'delete',id:g.id},newId)},'Delete group'))]:null)),!g.collapsed?list(g.rows,'group:'+g.id):null);
 const addSeat=state.addSeat;
 const activeDomain=addSeat?normDomain(addSeat.domain||defaultDomain):normDomain(defaultDomain);
 const activeApp=addSeat?(addSeat.app||'google-antigravity'):'google-antigravity';
 const addSeatHeading=activeDomain==='personal'?'Add a personal seat':'Add a seat';
 const supportsSessions=Boolean(addSeat&&fetchDesktopSessions&&DESKTOP_SESSION_APPS.has(activeApp));
 const sessionsForApp=supportsSessions&&Array.isArray(addSeat.sessions?.[activeApp])?addSeat.sessions[activeApp]:[];
 const matchedSession=supportsSessions?findMatchingDesktopSession(addSeat.name,sessionsForApp):null;
 const selectedSessionId=supportsSessions&&sessionsForApp.some(s=>s.id===addSeat.selectedSessionId)?addSeat.selectedSessionId:'';
 const addSeatPanel=addSeat&&onAddSeat?h('form',{
  class:'tg-add-seat-panel',id:idp+'-add-seat-form',
  onsubmit:async e=>{
   e.preventDefault();
   const name=String(addSeat.name||'').trim();
   if(!name||addSeat.busy)return;
   set({addSeat:{...addSeat,busy:true,error:''}});
   try{
    const chosenSession=supportsSessions&&selectedSessionId?sessionsForApp.find(s=>s.id===selectedSessionId)||null:null;
    const desktopSession=toDesktopSessionPayload(chosenSession);
    await onAddSeat({name,app:activeApp,job:String(addSeat.job||'').trim(),domain:activeDomain,...(desktopSession?{desktopSession}:{})});
    set({addSeat:null});
   }catch(err){
    set({addSeat:{...addSeat,busy:false,error:(err&&err.message)||'Could not add seat.'},focusTarget:{id:idp+'-add-seat-name'}});
   }
  }
 },
  h('div',{class:'tg-add-seat-head'},h('b',null,addSeatHeading),h('button',{type:'button',class:'tg-add-seat-close','aria-label':'Close '+addSeatHeading,onclick:closeAddSeat},'×')),
  h('label',{class:'tg-add-seat-field'},h('span',null,'Name'),h('input',{id:idp+'-add-seat-name',type:'text',maxlength:40,required:true,autocomplete:'off',placeholder:activeDomain==='personal'?'e.g. contributor':'e.g. Scout',value:addSeat.name||'',disabled:addSeat.busy||null,oninput:e=>{
   const prevMatchId=supportsSessions?(findMatchingDesktopSession(addSeat.name,sessionsForApp)?.id||null):null;
   addSeat.name=e.target.value;
   const nextMatchId=supportsSessions?(findMatchingDesktopSession(addSeat.name,sessionsForApp)?.id||null):null;
   if(prevMatchId!==nextMatchId)set({addSeat:{...addSeat,name:e.target.value}});
  }})),
  h('div',{class:'tg-add-seat-field'},h('span',null,'App'),
   h('div',{class:'tg-app-pills',role:'radiogroup','aria-label':'App'},
    QUICK_APPS.map(a=>h('button',{type:'button',role:'radio','aria-checked':String(activeApp===a.id),'data-app':a.id,class:'tg-app-pill'+(activeApp===a.id?' is-active':''),disabled:addSeat.busy||null,onclick:()=>set({addSeat:{...addSeat,app:a.id,selectedSessionId:''}})},a.label)))),
  h('div',{class:'tg-add-seat-field'},h('span',null,'Space'),
   h('div',{class:'tg-domain-pills',role:'radiogroup','aria-label':'Workspace side'},
    QUICK_DOMAINS.map(d=>h('button',{type:'button',role:'radio','aria-checked':String(activeDomain===d.id),'data-domain':d.id,class:'tg-domain-pill'+(activeDomain===d.id?' is-active':''),disabled:addSeat.busy||null,onclick:()=>set({addSeat:{...addSeat,domain:d.id}})},d.label)))),
  supportsSessions?h('div',{class:'tg-add-seat-field tg-session-field'},
   h('div',{class:'tg-session-head'},
    h('span',null,'Desktop session'),
    h('button',{type:'button',class:'tg-session-refresh',disabled:addSeat.busy||addSeat.sessionsLoading||null,onclick:()=>{loadDesktopSessions();onState?.();}},addSeat.sessionsLoading?'Scanning…':'Refresh')),
   h('select',{
    id:idp+'-add-seat-session',class:'tg-session-select','aria-label':'Desktop session',
    value:selectedSessionId,disabled:addSeat.busy||null,
    onchange:e=>set({addSeat:{...addSeat,selectedSessionId:e.target.value}})
   },
    h('option',{value:'',selected:!selectedSessionId||null},'Auto-setup (new or match by name later)'),
    sessionsForApp.map(s=>h('option',{value:s.id,selected:selectedSessionId===s.id||null},formatDesktopSessionLabel(s)))),
   matchedSession&&selectedSessionId!==matchedSession.id?h('button',{
    type:'button',class:'tg-session-match',id:idp+'-add-seat-match',disabled:addSeat.busy||null,
    onclick:()=>set({addSeat:{...addSeat,selectedSessionId:matchedSession.id}})
   },h('span',{class:'tg-session-match-dot','aria-hidden':'true'}),'Match found: Link "'+(matchedSession.title||matchedSession.folderLabel||addSeat.name.trim())+'" desktop session'):null):null,
  h('label',{class:'tg-add-seat-field'},h('span',null,'Role ',h('em',null,'(optional)')),h('input',{id:idp+'-add-seat-job',type:'text',maxlength:80,autocomplete:'off',placeholder:'e.g. Research analyst',value:addSeat.job||'',disabled:addSeat.busy||null,oninput:e=>{addSeat.job=e.target.value;}})),
  addSeat.error?h('p',{class:'tg-add-seat-err',role:'alert'},addSeat.error):null,
  h('div',{class:'tg-add-seat-acts'},
   h('button',{id:idp+'-add-seat-submit',type:'submit',class:'tg-add-seat-submit',disabled:addSeat.busy||null},addSeat.busy?'Adding…':'Add seat'),
   h('button',{type:'button',class:'tg-add-seat-cancel',disabled:addSeat.busy||null,onclick:closeAddSeat},'Cancel'),
   addSeatFullHref?h('a',{class:'tg-add-seat-adv',href:addSeatFullHref,onclick:()=>{state.addSeat=null;onClose?.();}},'Other CLI…'):null)):null;
 const roomsSection=rooms.length?h('details',{
  class:'tg-archived tg-rooms',id:idp+'-rooms',open:state.roomsOpen?true:null,
  ontoggle:e=>{state.roomsOpen=e.currentTarget.open;}
 },
  h('summary',null,'Agent rooms · '+rooms.length),
  h('ul',{class:'tg-rooms-list'},rooms.map(rm=>h('li',{class:'tg-room-row'+(rm.selected?' is-selected':'')},
   h('a',{class:'tg-room-link',href:rm.href,onclick:e=>{onOpenRoom?.(rm,e);}},
    h('span',{class:'tg-room-hash','aria-hidden':'true'},'#'),
    h('span',{class:'tg-room-name'},rm.label||rm.name),
    rm.unread?h('span',{class:'of-agent-unread'},h('span',{class:'of-vh'},', unread messages')):null))))):null;
 const archivedSection=archived.length&&onRestoreSeat?h('details',{
  class:'tg-archived',id:idp+'-archived',open:state.archivedOpen?true:null,
  ontoggle:e=>{state.archivedOpen=e.currentTarget.open;}
 },
  h('summary',null,'Archived · '+archived.length),
  h('ul',{class:'tg-archived-list'},archived.map(s=>h('li',{class:'tg-archived-row','data-archived-seat':s.id},
   h('span',{class:'tg-archived-info'},h('b',null,s.name),h('span',{class:'tg-archived-meta'},(s.connector?.label||APP_BADGE[s.platform]||s.platform||'Agent'))),
   h('button',{type:'button',id:idp+'-restore-'+s.id,class:'tg-restore-btn',disabled:state.restoringId===s.id||null,onclick:async()=>{
    set({restoringId:s.id});
    try{await onRestoreSeat(s);}finally{set({restoringId:null});}
   }},state.restoringId===s.id?'Restoring…':'Restore'))))):null;
 const draft=state.draft;const form=draft?h('form',{class:'tg-name-form',onsubmit:e=>{e.preventDefault();const a={type:draft.mode,id:draft.id||('group_'+crypto.randomUUID().replaceAll('-','')),name:draft.value};if(draft.seatId)a.seatId=draft.seatId;action(a);}},h('label',null,h('span',{class:'of-vh'},'Group name'),h('input',{id:idp+'-group-name',type:'text',placeholder:'Group name',maxlength:40,required:true,value:draft.value,oninput:e=>draft.value=e.target.value})),h('div',{class:'tg-create-actions'},h('button',{id:idp+'-group-save',type:'submit'},draft.mode==='rename'?'Save':'Create'),h('button',{id:idp+'-group-cancel',type:'button',onclick:close},'Cancel'))):h('button',{id:newId,class:'tg-new',type:'button',onclick:()=>editor('create')},'+ New group');
  const syncFind=(rail,raw)=>{
   const q=String(raw||'').trim().toLowerCase();
   let any=false;
   for(const node of rail.querySelectorAll('.tg-agent')){
    const ok=!q||(node.dataset.find||'').includes(q);
    node.hidden=!ok;
    if(ok)any=true;
   }
   for(const sec of rail.querySelectorAll('.tg-group')){
    const shown=[...sec.querySelectorAll('.tg-agent')].some(n=>!n.hidden);
    sec.hidden=Boolean(q)&&!shown;
   }
   for(const ul of rail.querySelectorAll(':scope > .of-rail-list')){
    const shown=[...ul.querySelectorAll('.tg-agent')].some(n=>!n.hidden);
    ul.hidden=Boolean(q)&&!shown;
    const prev=ul.previousElementSibling;
    if(prev&&prev.classList.contains('of-rail-group'))prev.hidden=Boolean(q)&&!shown;
   }
   const none=rail.querySelector('.of-rail-none');
   if(none)none.hidden=!q||any;
  };
  const qVal=(find?.value||'').trim().toLowerCase();
  const anyVisible=!qVal||[...lead,...rows].some(r=>(r.name+' '+(r.work?.task?.title||'')+' '+(r.work?.summary||'')+' '+(r.work?.status||'')).toLowerCase().includes(qVal));
  const showFind=Boolean(find)&&(rows.length>0||Boolean(qVal));
  return h('aside',{class:'of-rail tg-rail',id:idp+'-rail','data-team-layout-scope':scope,'aria-label':title,onkeydown:e=>{if(e.key==='Escape'&&(state.menu||state.draft||state.addSeat)){e.preventDefault();e.stopPropagation();if(state.addSeat)closeAddSeat();else close();}}},
   h('h2',{class:'of-rail-title'},
    onClose?h('button',{class:'of-rail-back',type:'button',id:idp+'-rail-back','aria-label':'Back to Home',onclick:onClose},'‹'):null,
    h('b',null,title),
    summary?h('span',null,summary):null,
    onAddSeat?h('button',{type:'button',class:'of-rail-usage of-rail-add-seat'+(addSeat?' is-open':''),id:addSeatBtnId,'aria-expanded':String(Boolean(addSeat)),onclick:()=>addSeat?closeAddSeat():openAddSeat()},'+ Seat'):null,
    onDelivery?h('button',{type:'button',class:'of-rail-usage of-rail-delivery',id:idp+'-rail-delivery',onclick:onDelivery},'Delivery'):null,
    onClis?h('button',{type:'button',class:'of-rail-usage of-rail-clis',id:idp+'-rail-clis',onclick:onClis},'CLIs'):null,
    onUsage?h('button',{type:'button',class:'of-rail-usage',id:idp+'-rail-usage',onclick:onUsage},'Usage'):null),
   addSeatPanel,
   holds.length?h('div',{class:'team-mini-holds'},holds.map(x=>h('div',null,h('span',null,x.name),h('span',null,x.text)))):null,
   showFind?h('input',{class:'of-rail-find',type:'search',placeholder:'Find an agent…','aria-label':'Find an agent',value:find.value||'',oninput:e=>{find.onInput?.(e.target.value);syncFind(e.currentTarget.closest('.tg-rail'),e.target.value);}}):null,
   lead.length?h('ul',{class:'of-rail-list'},lead.map(r=>row(r,null,0))):null,parts.pinned.length?[h('p',{class:'of-rail-group',hidden:Boolean(qVal)&&!parts.pinned.some(r=>(r.name+' '+(r.work?.task?.title||'')+' '+(r.work?.summary||'')+' '+(r.work?.status||'')).toLowerCase().includes(qVal))},'Pinned'),list(parts.pinned,'pinned')]:null,parts.groups.map(group),(parts.pinned.length||parts.groups.length)?h('p',{class:'of-rail-group',hidden:Boolean(qVal)&&!parts.team.some(r=>(r.name+' '+(r.work?.task?.title||'')+' '+(r.work?.summary||'')+' '+(r.work?.status||'')).toLowerCase().includes(qVal))},'Team'):null,list(parts.team,'team'),
   showFind?h('p',{class:'of-rail-none',hidden:anyVisible?true:null},'Nobody by that name.'):null,
   h('footer',{class:'tg-foot'},form,roomsSection,archivedSection));
}
