import {taskAssigneeName} from './task-lifecycle-view.mjs';
import {focusText} from './focus-text.mjs';
import {blockerPresentation} from './work-blocker-view.mjs';
import {renderTaskProgress,taskFirstLine,taskTheme} from './task-progress-presentation.mjs';
import {currentInboxTaskContext,renderInboxTaskContext,hasCurrentOwnerRequestContext,renderRecordedInboxBlocker} from './inbox-task-context.mjs';
import {renderInboxActions,taskStateLabel,taskQuietSince} from './task-action-presentation.mjs';
import {createTaskDeliveryRenderer} from './task-delivery-view.mjs';
import {bindPopoverFallback,hidePopoverSafe,isPopoverOpen} from './dialog-polish.mjs';
const wholeLine=value=>{const text=typeof value==='string'?value.replace(/\s+/g,' ').trim():'';const chars=Array.from(text);return chars.length<=400?text:chars.slice(0,399).join('').trimEnd()+'…';};
const repeatsLine=(a,b,request=false)=>{const cut=/…$/.test(String(a||'')),x=String(a||'').replace(/…$/,'').trim(),y=String(b||'').replace(/…$/,'').trim();if(!y)return true;if(!x)return false;return x===y||x.startsWith(y)||(!request&&cut&&y.startsWith(x));};
export function workspaceRows(overview) {
  const unique = rows => [...new Map((rows || []).filter(x => x && typeof x.id === 'string').map(x => [x.id, x])).values()];
  return { pending: unique(overview?.needsOwner).filter(x => x.request?.id&&(!x.blocker?.decision||x.blocker.canRecordAction===true)),
    active: unique([...(overview?.needsOwner || []), ...(overview?.inProgress || [])]).filter(i=>!i.archived),
    completed: unique(overview?.results) };
}
export function verifiedProgress(item) {
  const steps = item?.progress?.steps;
  if (!Array.isArray(steps) || !steps.length || !steps.every(s => typeof s.id === 'string' && typeof s.completed === 'boolean')) return null;
  const unique = [...new Map(steps.map(s => [s.id, s])).values()];
  return { done: unique.filter(s => s.completed).length, total: unique.length };
}
export function taskPreview(item, fallback = 'Task') {
  return taskFirstLine(item?.title || item?.task || fallback,160);
}
export function inboxDecisionLabel(item) {
  const d=item?.blocker?.decision;if(!d)return null;
  if(d.handoffError)return 'Decision recorded · handoff unavailable';
  if(d.authorityActive===false)return 'Decision recorded · authority unavailable';
  if(item.blocker.state==='checking')return 'Checking original recovery';
  return ({approve:'Approved · recovery not verified',deny:'Declined · on hold',chat:'Discussion requested · still blocked'})[d.decision]||'Decision recorded · still blocked';
}
export function inboxRequestSummary(count,rows) {
  const step=rows.filter(x=>x.blocker?.decision&&x.blocker.canRecordAction===true).length,open=rows.length-step;
  if(step)return `${rows.length} waiting on you`;
  return `${count} waiting on you`;
}
export const HISTORY_FILTERS = ['All', 'Chats', 'Tasks', 'Subtasks', 'Agent-to-agent'];
export function createOwnerWorkspaceShell({h, changed, onDecision, onChat, taskDetail, historyDetail, brand, workspaceLinks,workspaceMenu,workspaceStatus,onStaffmor,conversationDetail}) {
  if(document.addEventListener&&!document.documentElement?.dataset.ownerFocusBound){
    document.documentElement.dataset.ownerFocusBound='true';
    document.documentElement.dataset.ownerInput='pointer';
    document.addEventListener('pointerdown',e=>{document.documentElement.dataset.ownerInput='pointer';const menu=document.querySelector('.owner-navigation[open]');if(menu&&!menu.contains(e.target))menu.open=false;},true);
    document.addEventListener('keydown',e=>{if(['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))document.documentElement.dataset.ownerInput='keyboard';},true);
  }
  const taskDelivery=createTaskDeliveryRenderer();
  const recordDisclosures=new Set();
  function recordDisclosure(item,kind,...content){
    const key=JSON.stringify([scope,pageKey,panel?.kind,item.id,item.request?.id||null,kind]);
    return h('details',{class:'owner-record-details',open:recordDisclosures.has(key)?'':null,ontoggle:e=>{
      if(!e.currentTarget.isConnected)return;
      if(e.currentTarget.open)recordDisclosures.add(key);else recordDisclosures.delete(key);
    }},...content);
  }
  let scope = null, panel = null, filter = 'All', agentId = '', dateFrom = '', dateTo = '';
  let opener=null,pendingFocus=null,sourceFocus=null,renderEpoch=0,restoringKey=null,restoringFocus=null;const places=new Map();
  let pageKey='home',navigationOpen=false,menuPage='main',messageReturn=null,sourceReturn=null;const pagePanels=new Map();
  let menuContext=null,menuRevision=0;
  const viewKey=()=>JSON.stringify([scope,pageKey,panel,filter,agentId,dateFrom,dateTo]);
  const navPopover=root=>(root||document).querySelector('#owner-navigation-popover');
  function capture(){const root=document.querySelector('.owner-workspace');if(!root||root.dataset.ownerScope!==scope||root.dataset.ownerView===restoringKey)return;
    const pop=navPopover(root);
    navigationOpen=pop?isPopoverOpen(pop):!!root.querySelector('.owner-navigation')?.open;
    const saved={};for(const el of root.querySelectorAll('[data-owner-scroll]')){const top=el.getBoundingClientRect().top;const row=[...el.querySelectorAll('[data-owner-row]')].find(x=>x.getBoundingClientRect().bottom>top+1);saved[el.dataset.ownerScroll]={top:el.scrollTop,row:row?.dataset.ownerRow,offset:row?row.getBoundingClientRect().top-top:0};}places.set(root.dataset.ownerView,saved);if(places.size>60)places.delete(places.keys().next().value);}
  function restore(key,focus,preserve=false){const epoch=++renderEpoch,saved=places.get(key),menuAt=menuRevision;restoringFocus=focus||(restoringKey===key?restoringFocus:null);restoringKey=key;const targetId=sourceFocus||restoringFocus,keepActive=preserve&&!sourceFocus;queueMicrotask(()=>requestAnimationFrame(()=>{if(epoch!==renderEpoch)return;const root=document.querySelector('.owner-workspace');if(!root||root.dataset.ownerView!==key)return;
    for(const el of root.querySelectorAll('[data-owner-scroll]')){const v=saved?.[el.dataset.ownerScroll];if(!v)continue;el.scrollTop=v.top;const row=v.row&&[...el.querySelectorAll('[data-owner-row]')].find(x=>x.dataset.ownerRow===v.row);if(row)el.scrollTop+=row.getBoundingClientRect().top-el.getBoundingClientRect().top-v.offset;}
    if(targetId&&menuAt===menuRevision&&!root.querySelector('.task-control-dialog')&&!document.activeElement?.closest?.('[data-team-popup-host],.tg-rail')){const requested=document.getElementById(targetId);const target=requested?.getClientRects().length?requested:document.getElementById('owner-workspace-heading')||document.getElementById('global-page-title')||document.getElementById('owner-navigation-toggle');focusText(target,{preventScroll:true},keepActive?{preserveActive:true}:undefined);if(sourceFocus&&target?.id===sourceFocus&&document.activeElement===target)sourceFocus=null;}restoringKey=restoringFocus=null;}));}

  function menuContents(model,status){
    const menuRow=(label,id,fn,more=false,attrs={})=>button([id==='staffmor'?h('img',{src:(model.artRoot||'/art/')+'staffmor-avatar.png',alt:'',width:28,height:28}):null,h('span',{class:'owner-menu-label'},label),more?h('span',{'aria-hidden':'true',class:'owner-menu-chevron'},'›'):null],fn,{class:'owner-menu-row',id:'owner-menu-'+id,...attrs});
    const toolsMain=typeof workspaceMenu==='function'?workspaceMenu({page:'tools',close:closeMenu}):workspaceLinks?.();
    const body=model.navigationContent!==undefined?model.navigationContent:menuPage==='main'?h('div',{},
      toolsMain,
      menuRow('Chat with Staffmor','staffmor',()=>openStaffmor(false),false,{disabled:typeof onStaffmor!=='function'||status?.canChat===false}),
      menuRow('About & updates','about',()=>changeMenu('about'),true),
      status?.available?h('span',{class:'owner-menu-update-badge'},'Update available'):null):
      typeof workspaceMenu==='function'?workspaceMenu({page:menuPage,close:closeMenu}):workspaceLinks?.();
    return h('div',{class:'owner-navigation-content','data-menu-page':menuPage},
      menuPage!=='main'?h('header',{class:'owner-menu-subhead'},button('‹',()=>changeMenu('main','owner-menu-'+menuPage),{id:'owner-menu-back','aria-label':'Back to workspace menu'}),h('h2',{id:'owner-menu-heading',tabindex:-1},menuPage==='about'?'About & updates':'Office tools'),button('×',()=>closeMenu(),{'aria-label':'Close workspace menu',id:'owner-menu-close'})):null,
      h('div',{class:'owner-menu-body'},body),menuPage==='main'&&status?.label?h('p',{class:'owner-menu-status',role:'status','data-connection-state':status.state},status.label):null);
  }
  function refreshMenu(focusId){
    const c=menuContext,root=document.querySelector('.owner-workspace'),menu=root?.querySelector('.owner-navigation'),content=menu?.querySelector('.owner-navigation-content');
    if(!c||!root?.isConnected||c.scope!==scope||c.pageKey!==pageKey||c.href!==location.href||root.dataset.ownerScope!==scope||root.dataset.ownerView!==c.key||!content)return false;
    const status=typeof workspaceStatus==='function'?workspaceStatus():null;
    if((c.model.orgId?(status?.identity||c.model.scopeKey||c.model.orgId):c.model.scopeKey)!==scope)return false;
    const fresh=menuContents(c.model,status);content.replaceChildren(...fresh.childNodes);content.dataset.menuPage=menuPage;
    navigationOpen=isPopoverOpen(content);++menuRevision;
    if(focusId)menu.querySelector('#'+focusId)?.focus({preventScroll:true});
    return true;
  }

  const closeNavigation = e => {
    const pop=navPopover();
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || e.keyCode === 229 || !isPopoverOpen(pop)) return;
    e.preventDefault(); e.stopPropagation(); closeMenu(true);
  };
  const navigateFromMenu = e => {
    const link=e.target?.closest?.('a[href]');
    if(!link||!e.currentTarget.contains(link)||e.defaultPrevented)return;
    capture();pagePanels.set(pageKey,{panel,opener});navigationOpen=false;menuPage='main';hidePopoverSafe(navPopover());
  };
  const closeMenu=(focus=true)=>{navigationOpen=false;menuPage='main';const nav=document.querySelector('.owner-navigation');nav?.removeAttribute('data-open');hidePopoverSafe(navPopover());if(focus)document.getElementById('owner-navigation-toggle')?.focus({preventScroll:true});};
  const changeMenu=(page,focusId)=>{menuPage=page;const focus=focusId||(page==='main'?'owner-menu-'+(document.activeElement?.dataset.menuFrom||'tools'):'owner-menu-heading');if(refreshMenu(focus))return;capture();pendingFocus=focus;changed();};
  const openStaffmor=fromMessages=>{
    if(typeof onStaffmor!=='function')return;
    capture();const readingKey=viewKey();messageReturn={scope,pageKey,href:location.href,panel,opener,fromMessages,readingKey,reading:places.get(readingKey)};pendingFocus=restoringFocus=null;++renderEpoch;
    if(fromMessages){panel=null;changed();}else closeMenu();
    queueMicrotask(()=>onStaffmor());
  };
  const finishStaffmor=({restore=true}={})=>{const saved=messageReturn;messageReturn=null;if(!restore||!saved||saved.scope!==scope||saved.pageKey!==pageKey||saved.href!==location.href)return false;panel=saved.panel;opener=saved.opener;if(saved.reading)places.set(saved.readingKey,saved.reading);restoringKey=saved.readingKey;pendingFocus=saved.fromMessages?'owner-dm-staffmor':'owner-navigation-toggle';changed();return true;};
  let arrival=null;
  const returnHome = () => {
    arrival={at:Date.now(),from:pageKey==='home'&&!panel?'here':'away',landed:0};
    pagePanels.delete('home');navigationOpen=false;menuPage='main';
    if(pageKey!=='home')return;
    capture();panel=null;opener=null;pendingFocus='owner-workspace-heading';changed();
  };
  const button = (text, onclick, attrs = {}) => h('button', {type:'button', class:'btn', ...attrs, onclick}, text);
  const close = () => { capture();panel = null;pendingFocus=opener||'owner-workspace-heading'; changed(); };
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.keyCode===229)return;
    const root=document.querySelector('.owner-workspace');if(root?.dataset.ownerScope!==scope||e.target.closest?.('.office-corner-dm'))return;
    if(isPopoverOpen(navPopover(root))){e.preventDefault();e.stopPropagation();closeMenu();return;}
    if(!panel||panel.kind==='messages'||!root.querySelector('.owner-detail'))return;
    e.preventDefault();e.stopPropagation();close();
  });
  const open = value => { capture();opener=document.activeElement?.id||'owner-history-open';closeMenu(false);panel = value;pendingFocus='owner-detail-heading'; changed(); };
  const reset = orgId => { if (scope !== orgId) { scope = orgId; panel = null; navigationOpen=false;menuPage='main';messageReturn=sourceReturn=null; places.clear();pagePanels.clear();restoringKey=restoringFocus=null;opener=pendingFocus=sourceFocus=null;filter = 'All'; agentId = dateFrom = dateTo = ''; } };
  function render(model) {
    const status=typeof workspaceStatus==='function'?workspaceStatus():null;
    reset(model.orgId?(status?.identity||model.scopeKey||model.orgId):model.scopeKey);capture();
    const nextPage=model.pageKey||'home';
    if(pageKey!==nextPage){navigationOpen=false;menuPage='main';pagePanels.set(pageKey,{panel,opener});const prior=pagePanels.get(nextPage);panel=prior?.panel||null;opener=prior?.opener||null;pendingFocus=panel?'owner-detail-heading':null;}
    pageKey=nextPage;
    const landing=!!arrival&&nextPage==='home'&&!arrival.landed&&Date.now()-arrival.at<5000;
    if(landing){arrival.landed=Date.now();panel=null;opener=null;messageReturn=sourceReturn=null;pendingFocus='owner-workspace-heading';places.delete(viewKey());}
    else if(arrival&&!arrival.landed&&Date.now()-arrival.at>5000)arrival=null;
    if(messageReturn&&messageReturn.href!==location.href)messageReturn=null;
    if(sourceReturn?.scope===scope&&sourceReturn.href===location.href){const saved=sourceReturn;sourceReturn=null;panel=saved.panel;pendingFocus=sourceFocus=saved.focusId;}
    const key=viewKey(),focused=document.activeElement;
    menuContext={model,scope,pageKey,key,href:location.href};
    const keepFocus=Boolean(!messageReturn&&!pendingFocus&&focused?.closest('.owner-workspace')&&focused.id);
    const focus=messageReturn?null:pendingFocus||(focused?.closest('.owner-workspace')?focused.id:null);pendingFocus=null;restore(key,focus,keepFocus);
    const rows=workspaceRows(model.overview),pending=rows.pending,completed=rows.completed,active=rows.active.filter(i=>!model.taskControls?.isArchivePending?.(i.id));
    const sourceLink = item => typeof model.onTaskOpen === 'function'
      ? button('Open task',()=>{capture();pagePanels.set(pageKey,{panel,opener});model.onTaskOpen(item);},{class:'btn owner-task-conversation-open','aria-label':'Open task conversation'})
      : h('a', {href:model.originalHref(item),onclick:()=>{capture();pagePanels.set(pageKey,{panel,opener});}}, 'Open original conversation');
    const intro = (title, art, note) => h('header', {class:'owner-section-intro'},
      h('span',{class:'owner-art-backplate'},h('img', {src:art,alt:'',class:'owner-section-art'})), h('div', null,h('h1',{id:title==='Action Inbox'?'owner-workspace-heading':'owner-progress-heading',tabindex:-1},title),h('p',null,note)));
    const lead = item => typeof model.requestLead==='function' ? model.requestLead(item) : '';
    const requestCard = item => h('article', {class:'owner-request'+(lead(item)?' has-lead':''),'data-owner-request':item.request.id,'data-owner-row':'request:'+item.request.id},
      h('div',{class:'owner-byline'},h('strong',null,item.assignee?.name || 'Staffmor'), item.assignee?.platform && h('span',{class:'chip'},item.assignee.platform)),
      button([lead(item)?h('span',{class:'request-lead'},lead(item)):null,lead(item)&&typeof model.requestDirection==='function'&&model.requestDirection(item)?h('span',{class:'request-direction'},model.requestDirection(item)):null,h('span',{class:'owner-row-title-text',title:wholeLine(item.title||item.task)||null},taskPreview(item,'Review request'))],()=>open({kind:'request',id:item.id,requestId:item.request.id}),{class:'owner-row-title',id:'owner-request-'+item.request.id}),
      (line=>repeatsLine(taskPreview(item,'Review request'),line,true)?null:h('p',{class:'owner-request-summary',title:wholeLine(currentInboxTaskContext(item)?.current||item.summary||item.request.text)},line))(taskFirstLine(currentInboxTaskContext(item)?.current||item.summary||item.request.text)),
      typeof model.requestStream==='function'?model.requestStream(item,{extra:item.blocker?.decision?sourceLink(item):null}):[
      item.blocker?h('span',{class:'owner-request-state',role:'status'},inboxDecisionLabel(item)||(hasCurrentOwnerRequestContext(item)?'Updated task context':blockerPresentation(item.blocker).label)):null,
      item.blocker?.decision?sourceLink(item):renderInboxActions({h,itemId:item.id,canAnswer:!!model.canAnswer,
        onDeny:()=>onDecision(item,'deny'),onApprove:()=>onDecision(item,'approve'),onChat:()=>onChat(item)})]);
    const taskRow = (item,index) => h('article',{class:'owner-task','data-owner-row':'task:'+item.id,'data-task-theme':taskTheme(item),'data-task-waits':['Needs your answer','Blocked','Could not finish'].includes(taskStateLabel(item))||taskQuietSince(item)?'':null},
      h('span',{class:'owner-task-number','aria-hidden':'true'},String(index+1).padStart(2,'0')),
      h('div',{class:'owner-task-content'},button([h('span',{class:'owner-row-title-text',title:wholeLine(item.title||item.task)||null},taskPreview(item)),h('span',{class:'owner-task-chevron','aria-hidden':'true'},'›')],()=>typeof model.onTaskOpen==='function'?model.onTaskOpen(item):open({kind:'task',id:item.id}),{class:'owner-row-title',id:'owner-task-'+item.id}),
        (line=>repeatsLine(taskPreview(item),line)?null:h('p',{class:'owner-task-summary',title:wholeLine(item.progress?.sourceMessageId?item.progress.current||item.progress.blocker||item.summary||item.task:item.summary||item.task)},line))(taskFirstLine(item.progress?.sourceMessageId?item.progress.current||item.progress.blocker||item.summary||item.task:item.summary||item.task)),
        renderTaskProgress({h,item,scope,className:'owner-task-progress'}),
        h('div',{class:'owner-task-meta'},h('span',{class:'owner-task-agent'},taskAssigneeName(item)||'Choose an assignee'),model.taskControls?.row(item)),
        h('span',{class:'owner-task-state'},taskStateLabel(item)),
        typeof model.taskTurn==='function'?model.taskTurn(item):null));
    let detail=null;
    if(panel && panel.kind!=='messages') {
      let content,title;
      const item=[...pending,...active,...completed].find(x=>x.id===panel.id)||model.taskControls?.task(panel.id);
      if(panel.kind==='messages'){title='Messages';content=conversationDetail?conversationDetail():h('p',{},'Conversation list unavailable.');} else if(panel.kind==='history') {
        title=model.officeHref?'Office history':'Office';
        content=historyDetail({orgId:model.orgId,actors:model.agents||[],onClose:close,openSource:(source,returnState)=>{
          const row=[...document.querySelectorAll('[data-history-event]')].find(n=>n.dataset.historyEvent===returnState?.eventId);const summary=row?.querySelector('.oh-details>summary');const focusId=summary&&returnState?.eventId?'owner-history-event-'+returnState.eventId:null;if(focusId){summary.id=focusId;summary.dataset.focus=focusId;}
          capture();pagePanels.set(pageKey,{panel,opener});sourceReturn={scope,href:location.href,panel,focusId};
          if(pageKey==='channel:'+source.channelId){panel=null;opener=null;pendingFocus=null;}
          if(returnState?.openTask&&source.taskId&&typeof model.onTaskOpen==='function'){model.onTaskOpen({channelId:source.channelId,id:source.taskId});return;}
          location.href=model.originalHref({channelId:source.channelId,id:source.provider==='office'?source.itemId:source.taskId||source.itemId});
        }});
      } else if(!item || (panel.kind==='request' && item.request?.id!==panel.requestId)) {
        title='Original item changed';content=h('p',{role:'status'},'This original request is no longer available here. Your existing drafts are kept. Close this view to see current work.');
      } else {
        title=panel.kind==='request'?'Action Inbox':'Task details';
        content=panel.kind==='task'?taskDelivery({...(model.taskDelivery?.(item)||{}),item,scopeKey:scope,originalNode:model.taskInstruction?model.taskInstruction(item):h('p',{class:'td-original'},item.task),contextNode:taskDetail({orgId:model.orgId,taskId:item.id,channelId:item.channelId,onClose:close}),sourceNode:sourceLink(item)}):panel.kind==='request'&&typeof model.requestStream==='function'&&typeof model.requestLead==='function'&&model.requestLead(item)?h('div',{class:'owner-request-detail has-lead'},
          h('p',{class:'request-lead',role:'status'},model.requestLead(item)),
          typeof model.requestDirection==='function'&&model.requestDirection(item)?h('p',{class:'request-direction'},model.requestDirection(item)):null,
          model.requestStream(item,{extra:sourceLink(item),place:'detail'}),
          h('h3',{class:'owner-request-wrote'},'The task'),
          h('p',{class:'owner-request-detail-title'},wholeLine(item.title||item.task)||taskPreview(item)),
          h('h3',{class:'owner-request-wrote'},(item.assignee?.name||'The agent')+' wrote'),
          ((ask,full)=>!full||full===ask?h('p',{class:'owner-request-detail-text'},ask):full.startsWith(ask)?h('p',{class:'owner-request-detail-text'},full):[h('p',{class:'owner-request-detail-text is-reason'},ask),h('p',{class:'owner-request-detail-text'},full)])(String(item.request?.text||''),item.lastReport&&item.lastReport.id===item.request?.id&&typeof item.lastReport.text==='string'?item.lastReport.text:''),
          (p=>p?h('section',{class:'owner-request-now','data-inbox-current-context':p.sourceMessageId},
            h('h3',{class:'owner-request-wrote'},'Since then · recorded by '+(p.authorType==='owner'?'you':item.assignee?.name||'the assigned agent')+' · '+new Date(p.updatedAt).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'})),
            p.current?h('p',{class:'owner-request-detail-text'},p.current):null,
            p.blocker?h('p',{class:'owner-request-detail-text'},'In the way: '+p.blocker):null):null)(currentInboxTaskContext(item)),
          h('div',{class:'owner-artifact-decision'},
            item.blocker?recordDisclosure(item,'blocker',h('summary',{},'What the office recorded'),renderRecordedInboxBlocker({h,item,renderBlocker:model.renderBlockerRecord||model.renderBlocker})):null,
            recordDisclosure(item,'request',h('summary',{},'History'),model.requestDetail(item)),
            recordDisclosure(item,'instructions',h('summary',{},'The original task'),model.taskInstruction?model.taskInstruction(item):h('p',{class:'owner-task-instruction'},item.task)))):h('div',{class:'owner-request-detail'},h('h3',null,taskPreview(item)),
          h('p',{class:'owner-request-detail-summary'},taskFirstLine(currentInboxTaskContext(item)?.current||item.request?.text)),
          panel.kind==='request'?h('div',{class:'owner-artifact-decision'},
            item.blocker&&!hasCurrentOwnerRequestContext(item)?h('section',{class:'owner-request-current-status'},h('h4',{},blockerPresentation(item.blocker).label),h('p',{role:'status'},blockerPresentation(item.blocker).note)):null,
            item.blocker?recordDisclosure(item,'blocker',h('summary',{},hasCurrentOwnerRequestContext(item)?'Original blocker and decision record':'Blocker, action & decision record'),renderRecordedInboxBlocker({h,item,renderBlocker:model.renderBlocker})):null,
            recordDisclosure(item,'request',h('summary',{},'Current request, decision & history'),model.requestDetail(item)),
            recordDisclosure(item,'instructions',h('summary',{},'Original instructions'),model.taskInstruction?model.taskInstruction(item):h('p',{class:'owner-task-instruction'},item.task)),sourceLink(item),
            !item.blocker?.decision?h('div',{class:'owner-actions'},button('Chat about this request',()=>onChat(item),{disabled:!model.canAnswer})):null)
            : taskDetail({orgId:model.orgId,taskId:item.id,channelId:item.channelId,onClose:close}));
      }
      detail=h('section',{class:'owner-detail',role:'region','aria-label':title,tabindex:-1,onkeydown:e=>{if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.keyCode===229)return;e.preventDefault();e.stopPropagation();close();}},
        h('header',null,h('h2',{id:'owner-detail-heading',tabindex:-1},title),button('Back to workspace',close,{id:'owner-detail-back'})),h('div',{class:'owner-detail-body','data-owner-scroll':'detail'},content));
      const rail=model.rail?.();
      if(rail)detail=h('div',{class:'conversation of wp-frame has-team-rail has-rail'},detail,rail);
    }
    const returnBrand=e=>{
      if(!model.officeHref)return returnHome(e);
      if(e&&(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button>0))return;
      const office=model.officeKey||'channel:'+decodeURIComponent(String(model.officeHref).split('/channel/')[1]||'');
      capture();closeMenu(false);pagePanels.delete(office);sourceReturn=null;panel=null;opener=null;pendingFocus=null;
      if(model.officeCurrent){e?.preventDefault();changed();}
    };
    const messages=panel?.kind==='messages';
    const trapMessages=e=>{
      if(e.defaultPrevented||e.isComposing||e.keyCode===229)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return;}
      if(e.key!=='Tab')return;
      const items=[...e.currentTarget.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),summary')].filter(x=>x.getClientRects().length);
      const first=items[0],last=items.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    };
    const arriving=arrival?.landed&&pageKey==='home'&&!panel&&Date.now()-arrival.landed<900?arrival.from:null;
    const drawn=h('div',{class:'owner-workspace' ,'data-owner-org':model.orgId,'data-owner-scope':scope,'data-owner-view':key,'data-owner-arrival':arriving},
      h('header',{class:'owner-topbar',...(messages?{inert:''}:{})},h('div',{class:'owner-lockup'},h('a',{href:model.officeHref||model.homeHref||'#home','aria-label':(model.officeHref?'Office':'Home')+(model.logo?.url&&model.companyName?', Staffmor and '+model.companyName:', Staffmor'),class:'owner-home-link','aria-current':(model.officeHref?model.officeCurrent:pageKey==='home')&&!panel?'page':null,onclick:returnBrand},brand(),model.logo?.url && h('span',{class:'owner-company'},h('span',{'aria-hidden':'true'},'×'),h('img',{src:model.logo.url,alt:model.companyName || 'Company logo'})))),
        h('nav',{'aria-label':'Workspace tools'},typeof model.taskControls?.open==='function'&&button([h('span',{'aria-hidden':'true',class:'owner-all-tasks-icon'},'☷'),h('span',{class:'owner-all-tasks-word'},'All tasks')],()=>{closeMenu(false);model.taskControls.open('all');},{id:'owner-all-tasks-open',class:'btn quiet owner-all-tasks-link','aria-label':'All tasks',title:'All tasks',disabled:model.canAnswer===false}),model.orgId && (model.officeHref
          ? h('a',{id:'owner-history-open',class:'btn owner-office-link',href:model.officeHref,'aria-label':'Office','data-office-room':'','aria-current':model.officeCurrent&&!panel?'page':null,onclick:e=>{if(e&&(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button>0))return;const office='channel:'+decodeURIComponent(String(model.officeHref).split('/channel/')[1]||'');closeMenu(false);pagePanels.delete(office);sourceReturn=null;if(pageKey===office&&panel){capture();panel=null;opener=null;pendingFocus=null;changed();}}},h('span',{class:'owner-history-icon','aria-hidden':'true'}),h('span',{class:'owner-history-word'},'Office'))
          : button([h('span',{class:'owner-history-icon','aria-hidden':'true'}),h('span',{class:'owner-history-word'},'Office')],()=>open({kind:'history'}),{id:'owner-history-open','aria-label':'Office','aria-current':panel?.kind==='history'?'true':null})),model.settingsHref && h('a',{class:'btn quiet owner-settings-link',href:model.settingsHref,'aria-label':'Settings','aria-current':pageKey.startsWith('settings:')?'page':null},h('span',{'aria-hidden':'true',class:'owner-settings-icon'}),h('span',{class:'owner-settings-word'},'Settings')),
          (()=>{
            const trig=h('button',{type:'button',id:'owner-navigation-toggle',class:'owner-navigation-trigger',popovertarget:'owner-navigation-popover','aria-label':'More workspace tools'},'Workspace');
            const content=menuContents(model,status);
            content.id='owner-navigation-popover';
            content.setAttribute('popover','auto');
            content.classList.add('of-popover','is-align-end');
            const onPopToggle=e=>{
              const pop=e.currentTarget;if(!pop.isConnected)return;
              const opened=e.newState==='open',fresh=opened&&!navigationOpen;
              navigationOpen=opened;
              pop.closest('.owner-navigation')?.toggleAttribute('data-open',opened);
              if(!opened)menuPage='main';
              if(fresh&&!refreshMenu()){pendingFocus='owner-menu-staffmor';changed();return;}
              if(fresh)queueMicrotask(()=>{if(pop.isConnected&&isPopoverOpen(pop))pop.querySelector('.owner-menu-row:not([disabled]),a[href]')?.focus({preventScroll:true});});
            };
            content.addEventListener('toggle',onPopToggle);
            bindPopoverFallback(trig,content,onPopToggle);
            const wrap=h('div',{class:'owner-navigation',...(navigationOpen?{'data-open':''}:{}),onkeydown:closeNavigation,onclick:navigateFromMenu},trig,content);
            if(navigationOpen)queueMicrotask(()=>{if(content.isConnected&&!isPopoverOpen(content)){try{content.showPopover({source:trig});}catch{try{content.showPopover();}catch{content.classList.add(':popover-open');}}}});
            return wrap;
          })())),
      h('div',{class:'owner-notice-host',...(messages?{inert:''}:{})},model.notices),
      detail || (model.content ? h('div',{class:'owner-page-content','data-owner-scroll':'page',...(messages?{inert:''}:{})},model.content) : h('div',{class:'owner-main-columns','data-owner-scroll':'columns',...(messages?{inert:''}:{})},
        h('section',{class:'owner-inbox','aria-label':'Action Inbox'},intro('Action Inbox',(model.artRoot||'/art/')+'staffmor-blue-folder.webp',model.inboxState==='ready'&&Number.isSafeInteger(model.inboxPendingCount)?inboxRequestSummary(model.inboxPendingCount,pending):'Current requests'),
          h('div',{class:'owner-list','data-owner-scroll':'requests'},pending.length?pending.map(requestCard):model.overview&&model.inboxState==='ready'&&model.inboxPendingCount===0&&model.inboxZero?h('div',{class:'owner-inbox-zero'},model.inboxZero,h('div',{class:'owner-inbox-zero-copy'},h('h2',{},'Inbox Zero'),h('p',null,'Nothing needs your answer right now.'))):h('p',{class:'owner-inbox-readiness',role:'status'},model.inboxState==='error'?'Current requests could not be verified. Reconnect and try again.':model.inboxState==='disconnected'?'Reconnect to check current requests.':model.inboxState==='ready'&&model.inboxPendingCount>0?`${model.inboxPendingCount} ${model.inboxPendingCount===1?'request needs':'requests need'} your answer. Their details are loading.`:model.inboxFeedback?.message||'Checking current requests…')),
          model.inboxFeedback?.retry&&typeof model.onRetryInbox==='function'?button('Check current requests',model.onRetryInbox,{class:'btn quiet',id:'owner-inbox-retry'}):null,
          pending.length&&model.inboxFeedback?.message?h('p',{class:'owner-inbox-readiness',role:'status'},model.inboxFeedback.message):null),
        h('section',{class:'owner-progress','aria-label':'Progress'},intro('Progress',(model.artRoot||'/art/')+'staffmor-point.webp',model.overview?`${active.length} active ${active.length===1?'task':'tasks'}`:'Checking work…'),
          model.taskControls?.toolbar(),
          model.progressNote||null,
          h('div',{class:'owner-list','data-owner-scroll':'progress'},!model.overview?h('p',{role:'status'},'Loading current work…'):active.length?active.map(taskRow):h('p',null,'No active work in this view.'))))),
      
      model.taskControls?.view(),
      messages && h('div',{class:'owner-dm-backdrop',onpointerdown:e=>{if(e.target===e.currentTarget){e.preventDefault();close();}}},h('section',{class:'owner-dm-tray',role:'dialog','aria-modal':'true','aria-labelledby':'owner-detail-heading',onkeydown:trapMessages},
        h('header',{},h('h2',{id:'owner-detail-heading',tabindex:-1},'Messages'),typeof onStaffmor==='function'&&button('Staffmor!',()=>openStaffmor(true),{id:'owner-dm-staffmor',class:'btn quiet dm-staffmor-entry',disabled:status?.canChat===false,'aria-label':'Chat with Staffmor'}),button('Close',close,{id:'owner-dm-close','aria-label':'Close messages'})),
        h('div',{class:'owner-dm-body','data-owner-scroll':'messages'},conversationDetail?conversationDetail():h('p',{},'Conversation list unavailable.')))));
    if(arriving)drawn.style.setProperty('--owner-arrival-at',(Date.now()-arrival.landed)+'ms');
    return drawn;
  }
  function launcher(){return button([h('img',{src:new URL('./icons/direct-messages.svg',import.meta.url).href,alt:'',width:26,height:26}),h('span',{},'DMs'),h('span',{class:'owner-dm-up','aria-hidden':'true'},'⌃')],()=>open({kind:'messages'}),{id:'owner-dms-open',class:'owner-dm-launcher','aria-label':'Open DMs','aria-haspopup':'dialog','aria-expanded':String(panel?.kind==='messages')});}
  return {render,launcher,close,open,reset,finishStaffmor,get selectedTask(){return panel?.kind==='task'||panel?.kind==='request'?panel.id:null;},get selectedKind(){return panel?.kind==='task'||panel?.kind==='request'?panel.kind:null;},get messagesOpen(){return panel?.kind==='messages';}};
}
