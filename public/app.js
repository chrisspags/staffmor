import {createWorkPersonalPreference,workPersonalToggle} from './work-personal-toggle.mjs';
import {createPersonalHubUI} from './personal-hub.mjs';
import {filesFromDrop,dropShape,NOT_SAVED} from './drop-files.mjs';
import {focusText,installNativeFeelGuards} from './focus-text.mjs';
import {plainCodeText,splitCodeFences,splitInlineCodeSpans,renderCodeBlock,installCodeCopyHandler} from './plain-code.mjs';
installNativeFeelGuards(globalThis.document);
installCodeCopyHandler(globalThis.document);
import {domainIndex,itemDomain,projectOverview,pendingByDomain,projectTeam} from './work-personal-view.mjs';
import {deliveryUncertaintyLabel,assignmentLauncher} from './delivery-uncertainty.mjs';
import {ofTeamRail,syncTeamRailUI} from './team-groups-ui.mjs';
import {ofClis} from './clis-view.mjs';
import {ofPapercuts} from './papercuts-view.mjs';
import {applyGroupAction} from './team-groups-model.mjs';
import {createTeamWork,teamRow,holdLines,teamSummary,assignmentStamp,assignmentHint,captureTeamScroll,restoreTeamScroll} from './team-work-ui.mjs';
import {createDecisionVisibility} from './decision-visibility.mjs';
import {createQuietReadRetry} from './quiet-read-retry.mjs';
import {createNativeReactWorkspace} from './local-react-host.mjs';
import {ofHead,ofNote,ofPost,ofLine,ofDay,ofEmpty,ofCould,ofThreads,ofSteps,ofRail,ofLeave,ofPlaces,ofGlide,ofProject,ofRoutine,ofUsage,ofShots,ofViewer,ofAvatar,seatHueOf} from './office-feed.mjs';
import {ofUsageView,seatWeeklyUsage,renderAvatarRing,usageRingFingerprint} from './usage-view.mjs';
import {ofSwarmsView,renderSwarmSlashHint} from './swarms-view.mjs';
import {ofDeliveryView} from './pipelines-view.mjs';
import {attachPullToDismiss} from './sheet-dismiss.mjs';
import {prepareTopLayerDialog,closeTopLayer,bindPopoverFallback,hidePopoverSafe,isPopoverOpen} from './dialog-polish.mjs';
import {createOfficeSpeed,createSpeedReport,speedRows,SPEED_SEND_MS} from './office-speed.mjs';
import {nativeVisibleProof,nativeScopeAllowed} from './local-react-projection.mjs';
import {patchNativePresentationChildren,retainNativeSharedView} from './local-react-retain.mjs';
import {selectedTaskReceiptMatches} from './task-send-contract.mjs';
import {createCustomerBugReportClient} from './customer-bug-report-client.mjs';
import {createCustomerBugReportUI} from './customer-bug-report-ui.mjs';
import {refreshCustomerBugReportCard} from './customer-bug-report-mount.mjs';
import {createNativeTaskRead} from './task-read-floor.mjs';
import {taskOpenTarget,selectedTaskShell,createOwnerCompletionProjection} from './task-open-view.mjs';
import {replyContext,replyHold} from './reply-context.mjs';
import {renderTaskProjects} from './office-task-projects.mjs';
import {myTasks,suggestions,renderMyTasks} from './office-tasks-mine.mjs';
import {renderTaskPlanView,renderAgentNotes} from './task-plans-ui.mjs';
import {forYou,machineBooking,rowAbout,waitsOnHim} from './office-for-you.mjs';
import {buildSavedOffice,checkSavedOffice,createSavedOfficeStore,restoreSavedOffice,savedOfficeDrawRoute,savedOfficeHintKey,savedOfficeKey,savedOfficeLine} from './saved-office.mjs';
import {coreCached,startCore} from './core-door.mjs';
import {currentInboxTaskContext,renderInboxTaskContext,hasCurrentOwnerRequestContext,renderRecordedInboxBlocker} from './inbox-task-context.mjs';
import {createSkillsSurfaceControl} from './skills-surface-control.mjs';
import {qrSvg} from './qr.mjs';
import {focusedTaskMessageWindow,pendingInFocusedTask,focusedRecordSummary,taskFeedSelection,taskFeedPlaceKey,sameTaskFeedPlace} from './task-message-window.mjs';
import {plannedSkillCards} from './skills-role-plan.mjs';
import {checkedSelectedSkillKeys,selectedSkillReceiptMatches,restoreSelectedSkillKeys} from './selected-skill-receipt.mjs';
import {conversationPreview} from './conversation-preview.mjs';
import {createModelSettingsClient} from './model-settings-client.mjs';
import {createNativeModelSettingsPort} from './model-settings-native-port.mjs';
import {createModelSettingsUI} from './model-settings-ui.mjs';
import {createSeatProfilePanel} from './seat-profile-panel.mjs';
import {ownerInboxReadiness} from './owner-inbox-readiness.mjs';
import {renderWorkBlocker,blockerActionFeedback} from './work-blocker-view.mjs';
import {checkedWorkBlocker} from './work-blocker-contract.mjs';
import {createConversationNoticeState} from './conversation-notice-state.mjs';
const homeConversationNotices=createConversationNoticeState();
import {createTaskControlsUI} from './task-controls-ui.mjs';
import {resolveMentionText,mentionQuery,seatGroupFamily} from './mention-resolution.mjs';
import {checkedDecision,decisionContext} from './inbox-decision-ui.mjs';
import './dm-conversation-chrome.mjs';
import {ofThoughtProcess,ofThoughtStep,elapsed} from './thoughts-view.mjs';
import {deliveryLine} from './delivery-stage.mjs';
import {waitingReason,checkingReason} from './waiting-reason.mjs';
import {composerConnectionDecision,recipientCheckingDecision,participantConnectionDecision,workspaceConnectionStatusDecision,statusToastDecision,officeConnectionBannerDecision,conversationReadErrorDecision,problemDeliveryRows,chatReceiptDecision,activityDisplayDecision,thoughtsOpenErrorDecision} from './owner-status-policy.mjs';
import { SETUP_JOURNEY, setupStage } from './setup-journey.mjs';
import {createSeatConnectionChoice} from './seat-connection-choice.mjs';
import {createDmCatalogUI} from './dm-catalog-ui.mjs';
import {createConversationTaskReader} from './conversation-task-client.mjs';
import {createConversationProgressView} from './conversation-progress-view.mjs';
import {createOwnerWorkspaceShell} from './owner-workspace-shell.mjs';
import {renderTaskProgress as feedTaskProgress} from './task-progress-presentation.mjs';
import {actionIconButton as feedActionButton,taskStateLabel as feedTaskState,taskQuietSince,taskRoutine} from './task-action-presentation.mjs';
import {createAgentTimeline} from './agent-timeline.mjs';
import {createOfficeHistoryHost} from './office-history-host.mjs';
import {createBroadcastComposerHost} from './broadcast-composer-host.mjs';
import {BROADCAST_LABELS} from './broadcast-audience-view.mjs';
import {broadcastDraft,appendBroadcastMention,withoutBroadcastMentions,broadcastSendReceipt} from './broadcast-draft.mjs';
import {createGuidePicker} from './guide-picker.mjs';
import {createLearningCaptureChoice} from './learning-capture-choice.mjs';
import {createLearningReviewChoice} from './learning-review-choice.mjs';
import {createChannelEntryAck} from './channel-entry-ack.mjs';
let agentTimeline,officeHistoryHost;
const teamWork=createTeamWork({request:(method,path,body)=>api(method,path,body),changed:()=>render()});
const teamAssignmentHints=new Map(),teamAssignmentFlights=new Map();
import { createStaffmorCornerDM } from './office-staffmor-corner.mjs';
import { createStaffmorInvocation, createStaffmorInvocationFeedback } from './office-staffmor-invocation.mjs';
import { createLocalCornerController, createLocalSummaryAction, createLocalCornerReads } from './local-corner-controller.mjs';
import { createInstallEntry, createRecoveryNotice } from './install-ui.mjs';
import { applyAppearance, clearCustomAppearanceVars, PRESETS } from './appearance-palette.mjs';
import { createAppearanceIntent } from './appearance-intent.mjs';
import { createWorkspaceSettings } from './workspace-settings-ui.mjs';
import { renderCompanyBrand, openAppearance } from './appearance-ui.mjs';
import { renderTutorialCard, dockStaffmor } from './tutorial-ui.mjs';
import { conversationRows, directFollow, directWorking } from './direct-chat-state.mjs';
import { notificationRow, notificationCount, notificationTotal, notificationSummary } from './notification-counts.mjs';
import { createDirectChatPresentation } from './office-direct-chat.mjs';
import { mediaRefs, sameMedia, mediaReceiptMatches, mediaURL, mediaPreviewURL, uploadMedia, checkedMediaCapability, checkMediaFile, mediaAccept, createMediaFilePool } from './message-media.mjs';
import { createMediaView } from './media-view.mjs';
import { messageReceipt, currentPresence, connectionState, connectorAppState } from './communication-state.mjs';
import { RELEASE } from './release.mjs';
import {checkedTeam,originalInboxRequest,teamFingerprint,createTeamCoordination} from './team-coordination.mjs';
import {createStaffmorFlowGuidance} from './office-flow-guidance.mjs';
import { createGlobalNavigation } from './workspace-global-navigation.mjs';
import { createGlobalPages } from './workspace-global-pages.mjs';
import { renderSnapshotPublication } from './snapshot-publication-view.mjs';
import { createThreadReads, threadDraftKey } from './thread-state.mjs';
import { nestDmThreadReplies, buildDmThreadRequest, selectDmOfficeRows, selectDmExtraRoots } from './dm-thread-replies.mjs';
import { dmWhereLabel, dmThreadTitleMsg } from './dm-where.mjs';
import { createDmLifelineLoader, mergeLifelineIntoFeed, renderLifelineRow, renderLifelineMore } from './dm-lifeline-view.mjs';
import { DEFAULT_DM_FILTERS, normalizeDmFilters, renderDmFilterBar, dmFiltersScopeKeyFor, parseStoredDmFilterRecord, serializeDmFilterRecord, dmFilterSavePayload, applyDmFilterToggle, resolveDmFilterRead, resolveDmFilterSave } from './dm-header-filters.mjs';
import { resolveReplyTarget } from './reply-target.mjs';
import { createLocalThreadBack } from './local-thread-back.mjs';
import { createLocalDrawerMotion } from './local-drawer-motion.mjs';
import { createStaffmorFeedback } from './staffmor-feedback.mjs';
import { createStaffmorFeedback as createReactionFeedback } from './staffmor-feedback-reactions.mjs';
import { createStaffmorReactions } from './staffmor-reactions.mjs';
import { createStaffmorArrivals, createStaffmorCaughtUp } from './staffmor-arrivals.mjs';
import { createAnswerInboxHeader } from './answer-inbox-header.mjs';
import { createStaffmorLoadingBrand } from './staffmor-loading-brand.mjs';
import { createNotificationClearProjection, notificationRows } from './notification-clear.mjs';
import {foregroundReadThrough,checkedForegroundReadReceipt,projectForegroundReadReceipt,retainForegroundReadReceipt} from './foreground-conversation-read.mjs';
import { mergeHistory, mergeCoverage, contiguousReadThrough, cacheWindow, displayedRow, resetArrivalWindow, acceptArrivalWindow, consumeArrivalWindow, reconcileArrivalRead, presentArrivalRows } from './latest-reading.mjs';
const USAGE = new Map();

const $app = document.getElementById('app');
const $status = document.getElementById('status');
let threadBackMotion = null, threadBackRenderPending = false;
let drawerMotion = null, drawerRenderPending = false, controlPressActive = false, controlRenderPending = false, controlPressTimer = null, controlPressOrigin = null;
let corner=null;const cornerSummaries=new Map();

let customerBugClient=null;
const S = {
  meta: null,
  owner: null,
  ownerProblem: null,
  orgs: [],
  org: null,
  route: { view: 'home' },
  messages: new Map(),
  drafts: new Map(),
  handoff: null,
  error: null,
  menuOpen: false,
  addingChannel: false,
  overview: null,
  coordination: new Map(),
  jobDraft: { text: '', channelId: '', clientId: null, sending: false, error: null },
  guide: null,
  answers: new Map(),
  office: null,
  conn: 'connecting',
  found: null,
  update: false,
  saved: { drafts: null, setup: null },
  savedStale: false,
  orgsAt: null,
  reconnecting: false,
  home: null,
  homeAt: null,
  homeError: null,
  chats: null,
  chatMenu: null,
  drag: null,
  starterAsk: null,
  setupOpen: undefined,
  preview: null,
  contextOpen: false,
  openDetails: new Set(),
  moreOpen: new Set(),
  toolsOpen: false,
  newBelow: 0,
  feedEntry: null,
  feedStick: false,
  unsentAnswers: [],
  readErrors: new Map(),
  historyReady: new Map(),
  readFailures: new Map(),
  readFlights: new Map(),
  historyLoading: new Map(),
  unreadRetry: new Map(),
  feedPlaces: new Map(),
  outbox: new Map(),
};
const usageView={open:false,data:null,busy:null,notes:{},error:'',filter:'all',scrollTop:0,resetScroll:false,lastUserScrollAt:0,scrollGuardGen:0,deferredPollTimer:null,expandedCards:new Set(),openedAt:0,timer:null,preloadOrgId:null,preloadTimer:null,preloadFlight:null,lastFetchAt:0,load:null};
const clisView={open:false,data:null,error:'',tab:'jobs',openId:null,detail:null,timer:null,openedAt:0};
const papercutsView={open:false,data:null,error:'',showLog:false,submitting:false,formError:'',landingKey:null,landingState:null,openedAt:0};
const deliveryView={open:false,data:null,error:'',filter:'all',reconciling:false,busyId:null,inspect:null,timer:null,openedAt:0};
const swarmsView={open:false,data:null,rosterData:null,rosterLoading:false,error:'',busy:false,busySwarmId:null,viewMode:'stage',observatorySwarmId:null,observatoryDetail:null,observatoryTree:null,selectedWorkerId:null,motionPaused:false,obsTab:'highlights',signalFilter:'top',showAllSignals:false,showFullSynthesis:false,launcherTuningOpen:false,scrollTop:0,resetScroll:false,lastUserScrollAt:0,scrollGuardGen:0,deferredPollTimer:null,openedAt:0,timer:null,draft:{goal:'',mode:'excess',scale:'focused',workloadClass:'api-research',coordinatorSeatId:'',workerCount:3,providerDiversity:true,crossModelMatrix:true,requireVerification:false,includePersonal:false,createRoom:false,channelId:'',showCustomSlices:false,slicesText:'',pinnedSeatIds:[]}};
const thoughtsView={open:false,openedAt:0,org:null,seatId:null,viewer:null,state:'opening',lines:[],through:0,turnAt:null,turnFrom:0,poll:null,reading:false};
const thoughtsCache=new Map();
const THOUGHTS_CACHE_MAX=6,THOUGHTS_LINES_MAX=200;
function stashThoughts(){
  if(!thoughtsView.seatId)return;
  thoughtsCache.delete(thoughtsView.seatId);
  thoughtsCache.set(thoughtsView.seatId,{lines:thoughtsView.lines.slice(-THOUGHTS_LINES_MAX),through:thoughtsView.through,state:thoughtsView.state,turnAt:thoughtsView.turnAt,turnFrom:thoughtsView.turnFrom,viewer:thoughtsView.viewer,org:thoughtsView.org});
  while(thoughtsCache.size>THOUGHTS_CACHE_MAX)thoughtsCache.delete(thoughtsCache.keys().next().value);
}
function restoreThoughts(seatId){ const c=thoughtsCache.get(seatId); if(!c) return false; thoughtsCache.delete(seatId); thoughtsCache.set(seatId,c); Object.assign(thoughtsView,{lines:[...c.lines],through:c.through,state:c.state,turnAt:c.turnAt,turnFrom:c.turnFrom,viewer:c.viewer}); return c.lines.length>0; }
const thoughtsOpen=new Map(),thoughtsPin=new Map();

function nativeReactContext(){
 const org=S.org?.org.id,member=ownerMemberId(),channel=S.route.view==='channel'?channelById(S.route.channelId):null;
 const sameOffice=Boolean(org&&S.route.orgId===org&&!['connecting','other-office','other-program','sign-in'].includes(S.conn)&&S.meta);
 const identity=sameOffice&&S.owner===true?[officeTag(),org,member].join(':'):'';
 const page=channel?latestPages.get(readingScope(channel.id)):null,ready=channel?S.historyReady.get(org+':'+channel.id):null;
 const list=channel?S.messages.get(channel.id)||[]:[],readRows=S.chatsOrg===org?notificationRows(S.chats):[];
 const lastRead=readRows.find(x=>x.channelId===channel?.id)?.lastReadSeq??ready?.boundary?.lastReadSeq;
 const ordered=list.toSorted((a,b)=>a.seq-b.seq),gaps=[];
 for(let i=1;i<ordered.length;i++)if(historyGapCursor(page?.coverage,ordered[i-1],ordered[i]))gaps.push(ordered[i].id);
 return {identity,owner:S.owner,sameOffice,forceNative:Boolean(channel&&channel.kind==='direct'&&!S.route.threadId&&(((channel.seatId||channel.staffmor)&&S.owner===true)||dmOfficeRows(channel).length||(dmThreadState.channelId===channel.id&&dmThreadState.roots.length)||(typeof dmLifeline!=='undefined'&&dmLifeline.hasRows(channel.id)))),draftsCurrent:draftsOrg===org,channels:org?S.org.channels.map(c=>({...c,name:c.name||conversationLabel(c)})):[],channelId:channel?.id||null,generation:channel?String(routeTicket):null,
 routePlain:Boolean(channel&&!S.route.threadId&&!S.route.selectedTaskId),historical:Boolean(S.route.messageId||S.pinned?.channelId===channel?.id||S.route.place?.feed),
 loaded:Boolean(channel&&S.messages.has(channel.id)),messages:list.map(m=>({...m,who:speakerOf(m),mine:m.author==='owner'&&(!m.memberId||m.memberId===member),bodyComplete:typeof m.text==='string'&&m.bodyComplete!==false})),outbox:channel?S.outbox.get(channel.id)||[]:[],draft:channel?S.drafts.get(composerDraftKey(channel.id)):null,
 coverage:ready?.route===S.route?ready.coverage||[]:[],gaps,newer:Boolean(channel&&S.pinned?.channelId===channel.id&&S.pinned?.newer),olderState:page?.loading?'loading':page?.error?'failed':page?.more?'ready':ready?.route===S.route?'exhausted':'unavailable',olderBefore:page?.minimumSeq??null,
 loading:channel&&S.historyLoading.has(org+':'+channel.id)?'loading':ready?.route===S.route?'ready':'waiting',online:S.conn==='ok',saved:S.saved.drafts,messageLimit:S.meta?.limits?.message||0,
 inbox:S.inboxScope===JSON.stringify([org,member])?S.inbox:null,readRows,lastReadSeq:lastRead,
 blocked:Boolean(S.menuOpen||S.guideOpen||S.contextOpen||S.teamOpen||usageView.open||swarmsView.open||clisView.open||papercutsView.open||deliveryView.open||ownerWorkspace?.messagesOpen||corner?.state.open||document.querySelector('dialog[open]')||drawerMotion?.previewing||threadBackMotion?.previewing)};
}
const miniReact=createNativeReactWorkspace({document,context:nativeReactContext,actions:{
 nativePresentation:{commit:commitNativeConversation},
 open:id=>{acknowledgeRoomEntry(id);go(chatHref(id));},inbox:()=>go(homeHref()+'/inbox'),tasks:()=>ownerTaskControls.open('all'),chats:()=>openTeam(),original:(id,row)=>go(chatHref(id,row)),
 links:()=>({channel:id=>chatHref(id),original:(id,row)=>chatHref(id,row),inbox:homeHref()+'/inbox',settings:homeHref()+'/settings'}),redraw:()=>render(),
 edit:text=>{const c=channelById(S.route.channelId);if(c){const before=miniReact.mode;editComposerText(c,draftFor(composerDraftKey(c.id)),text);miniReact.publish();if(miniReact.mode!==before)render();}},
 send:()=>{const c=channelById(S.route.channelId);if(!c)return;const key=composerDraftKey(c.id),d=draftFor(key);return submitComposer(c,{key,d,broadcast:localBroadcastDraft(d,key,{direct:c.kind==='direct'}),thread:false,inCorner:false});},
 async check(id){const c=channelById(S.route.channelId),org=S.org?.org.id;if(!c||pumping.has(org+'|'+c.id))throw Error('The original request is still being checked.');const item=(S.outbox.get(c.id)||[]).find(x=>x.clientId===id);if(!item||sendFlights.has(sendFlightKey(org,c.id,id)))return;await checkSent(org,c.id,item,{readOnly:true});},
 older:()=>loadOlderMessages(S.route.channelId),latest:()=>jumpToLatest(),browsing:()=>takeReadingOwnership(),
 async presented(p,mode){const c=nativeReactContext(),ready=S.historyReady.get(S.org?.org.id+':'+p.channelId);const seqs=nativeVisibleProof({identity:c.identity,generation:c.generation,channelId:c.channelId,route:S.route,ready,visible:p.seqs,rows:miniReact.ports.conversation.getSnapshot().rows,hidden:document.hidden,blocked:c.blocked,current:p.generation===c.generation&&p.channelId===c.channelId});if(!seqs.length)return;ready.seen||=new Set();ready.presentedNow=new Set(seqs);seqs.forEach(n=>ready.seen.add(n));await markRead(p.channelId,{sharedProof:{generation:p.generation,seqs,mode}});}
}});
let threadIdentity = null, threadWide = false, threadStick = false;
let pendingThreadReturn = null, pendingThreadCloseFocus = null;
const draftSelections = new Map();
const expandedThreadRoots=new Set();
const threadReads = createThreadReads({
  request: x => api('GET', '/api/orgs/' + encodeURIComponent(x.orgId) + '/channels/' + encodeURIComponent(x.channelId) + '/threads/' + encodeURIComponent(x.rootId)),
  changed: () => { if (threadIdentity && S.route.orgId === threadIdentity.orgId && S.route.channelId === threadIdentity.channelId && S.route.threadId === threadIdentity.rootId) render(); },
});
const composerDraftKey = channelId => threadDraftKey(channelId, S.route.view === 'channel' && S.route.channelId === channelId ? S.route.threadId : null);
const conversationLabel = channel => channel.kind==='room'&&!channel.conversation?(S.owner===true&&wpSide()==='personal'?'Personal':'Office'):channel.name;  

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let value;
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'value') value = v;
      else if (k === 'checked') el.checked = Boolean(v);
      else if (k.startsWith('on') && typeof v === 'function') {
        const type = k.slice(2).toLowerCase();
        if (!el.__on) el.__on = {};
        el.__on[type] = v;
        el.addEventListener(type, (e) => el.__on[type] && el.__on[type](e));
      }
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === '') continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  if (value !== undefined) el.value = value;
  return el;
}

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
const seatProfilePanel=createSeatProfilePanel({h,api:(method,url,body)=>api(method,url,body),path:id=>orgPath()+'/seats/'+encodeURIComponent(id)+'/profile',changed:()=>render(),newKey:()=>newKey(),
  savedSeat:()=>refreshOrg().catch(()=>{}),
  archive:async seat=>{await api('POST',orgPath()+'/seats/'+encodeURIComponent(seat.id)+'/archive',{});await refreshOrg();S.chats=withLayout(await api('GET',orgPath()+'/chats').catch(()=>S.chats));const room=S.org?.channels.find(c=>feedRoom(c));if(room)go(chatHref(room.id));
    toast(seat.name+' is archived.',{kind:'success',actions:[{key:'seat-unarchive',label:'Undo',onClick:async()=>{try{await api('POST',orgPath()+'/seats/'+encodeURIComponent(seat.id)+'/enable',{});await refreshOrg();S.chats=withLayout(await api('GET',orgPath()+'/chats').catch(()=>S.chats));render();toast(seat.name+' is back on the team.',{kind:'success'});}catch(e){toast(e.message);}}}]});},
  timeOf:at=>{const d=new Date(at);return (d.toDateString()===new Date().toDateString()?'':messageDateText(d,'short')+', ')+messageDateText(d,'clock');}});

const staffmorFeedback=createStaffmorFeedback({h,art:'/art/',avatar:'/art/staffmor-avatar.png',
  button:(label,onClick,attrs={})=>h('button',{type:'button',...attrs,id:attrs['data-focus']||null,onclick:onClick},label)});
const directChat=createDirectChatPresentation({h});
const reactionPortrait=createStaffmorReactions({h,art:'/reaction-art/'});
const reactionFeedback=createReactionFeedback({h,art:'/art/',reactionArt:'/reaction-art/',avatar:'/art/staffmor-avatar.png',
  button:(label,onClick,attrs={})=>h('button',{type:'button',...attrs,id:attrs['data-focus']||null,onclick:onClick},label)});
let toastTimer,toastIdentity,connectionRestoredDismiss;
function positionToast(){
  const dock=document.querySelector('.office-console-dock')?.getBoundingClientRect();
  $status.style.setProperty('--staffmor-toast-bottom',Math.max(24,dock?innerHeight-dock.top+8:24)+'px');
  $status.style.setProperty('--staffmor-toast-center',(dock?dock.left+dock.width/2:innerWidth/2)+'px');
  document.documentElement.style.setProperty('--staffmor-toast-bottom',Math.max(24,dock?innerHeight-dock.top+8:24)+'px');
  document.documentElement.style.setProperty('--staffmor-toast-center',(dock?dock.left+dock.width/2:innerWidth/2)+'px');
}
function toast(text,{kind='info',detail,actions=[],reaction}={}) {
  const identity=toastIdentity={};
  const returnFocus=document.activeElement;
  const dismiss=()=>{if(toastIdentity!==identity)return;clearTimeout(toastTimer);if($status.contains(document.activeElement)&&returnFocus?.isConnected)focusText(returnFocus,{preventScroll:true});$status.classList.remove('show');$status.replaceChildren();toastIdentity=null;};
  $status.replaceChildren((reaction?reactionFeedback:staffmorFeedback).notice({key:'toast',kind,reaction,message:text,detail,actions,variant:'toast',live:false,
    onGuide:S.org?openStaffmorGuide:null,onDismiss:dismiss}));
  positionToast();
  $status.classList.add('show');
  clearTimeout(toastTimer);
  const expire=()=>{if(toastIdentity!==identity)return;if(actions.length||$status.matches(':hover')||$status.contains(document.activeElement)){toastTimer=setTimeout(expire,500);return;}dismiss();};
  toastTimer=setTimeout(expire,2800);
  return dismiss;
}

const PAGE_BUILD = (() => {
  const meta = document.querySelector('meta[name="staffmor-build"]');
  return meta && !meta.content.startsWith('__') ? meta.content : null;
})();
document.documentElement.dataset.staffmorRelease = RELEASE;
document.documentElement.dataset.staffmorBuild = PAGE_BUILD || '';

const local = {
  get(key) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? null : JSON.parse(v);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
    }
  },
  keys(prefix) {
    try {
      return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k && k.startsWith(prefix));
    } catch {
      return [];
    }
  },
};
const STORAGE_WORKS = local.set('staffmor.probe', 1);
local.remove('staffmor.probe');
document.body.dataset.drafts = STORAGE_WORKS ? 'saved' : 'unsaved';

const OFFICE_KEY = 'staffmor.office';
S.office = local.get(OFFICE_KEY);
function rememberOffice(fields) {
  const next = { ...(S.office || {}), ...fields };
  if (S.office && Object.keys(next).every((k) => next[k] === S.office[k])) return;
  S.office = next;
  local.set(OFFICE_KEY, next);
}
const officeTag = () => (S.office && S.office.workspaceId) || 'package';

const savedOfficeStore = createSavedOfficeStore();
let savedBoot = null;
let freshDrawn = false;
let core = null, coreAfterDraw = null;
const coreWarm = coreCached();
const coreReady = coreWarm.then((warm) => {
  if (warm) return warm;
  const { promise, resolve } = Promise.withResolvers();
  coreAfterDraw = resolve;
  return promise;
})
  .then(() => startCore(PAGE_BUILD ? '/staffmor-core.wasm?v=' + PAGE_BUILD : undefined))
  .then((c) => { core = c; if (S.org && ownerMemberId()) coreSync(S.org.org.id, ownerMemberId()); return c; },
    (e) => { console.warn('[staffmor] core not loaded: ' + (e && e.message ? e.message : e)); return null; });
function coreSync(orgId, ownerId) {
  const key = savedOfficeKey(officeTag(), orgId, ownerId);
  if (core && key) void core.sync(key, officeTag(), orgId, String(ownerId));
}
async function paintSavedOffice(route) {
  if (savedBoot || freshDrawn || !route || !route.orgId) return;
  if (route.view === 'home' || route.view === 'new') return;
  if (location.hash.startsWith('#owner=')) return;
  const office = officeTag(), orgId = route.orgId;
  const hintKey = savedOfficeHintKey(office, orgId);
  const ownerId = hintKey ? local.get(hintKey) : null;
  const key = savedOfficeKey(office, orgId, ownerId);
  if (!key) return;
  const withTimeout = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((resolve) => setTimeout(() => resolve(null), ms))]);
  if (await withTimeout(coreWarm, 800)) await withTimeout(coreReady, 1200);
  await restoreSavedOffice({
    load: async () => {
      const own = await savedOfficeStore.load(key), kept = own && own.meta && core && await core.open(key, office, orgId, String(ownerId));
      return checkSavedOffice(kept ? { ...kept, meta: own.meta } : own, office, orgId, ownerId);
    },
    stale: () => freshDrawn || S.route.orgId !== orgId,
    draw: (snap) => {
      const drawRoute = savedOfficeDrawRoute(snap, route);
      if (!drawRoute) return;
      if (drawRoute.view !== route.view || drawRoute.channelId !== route.channelId) {
        route.view = drawRoute.view;
        route.channelId = drawRoute.channelId;
        try { history.replaceState(history.state, '', chatHref(drawRoute.channelId)); } catch {   }
      }
      if (!S.meta && snap.meta) S.meta = snap.meta;
      S.org = snap.org;
      S.overview = snap.overview;
      S.home = snap.home;
      S.chats = snap.chats;
      S.chatsOrg = snap.chatsOrg;
      if (snap.inbox) { S.inbox = snap.inbox; S.inboxScope = snap.inboxScope; }
      if (snap.channelId && snap.messages.length) S.messages.set(snap.channelId, snap.messages);
      if (S.owner === null) S.owner = true;
      S.savedStale = true;
      savedBoot = { key, orgId, ownerId: String(ownerId), savedAt: snap.savedAt };
      observeSnapshotAppearance(snap.org);
      applyLook();
      render();
    },
  });
}
async function saveSavedOffice() {
  if (S.owner !== true || !S.org || !S.route.orgId) return;
  const ownerId = ownerMemberId();
  if (!ownerId) return;
  const snap = buildSavedOffice({ office: officeTag(), ownerId, route: S.route, org: S.org, meta: S.meta, overview: S.overview, home: S.home, chats: S.chats, chatsOrg: S.chatsOrg, inbox: S.inbox || null, inboxScope: S.inboxScope || null, messages: S.messages });
  if (!snap) return;
  const hintKey = savedOfficeHintKey(officeTag(), S.org.org.id);
  if (hintKey) local.set(hintKey, ownerId);
  await savedOfficeStore.save(snap);
}
async function clearSavedOffice() {
  const orgId = (S.org && S.org.org.id) || (S.office && S.office.orgId) || (savedBoot && savedBoot.orgId) || null;
  const hintKey = orgId ? savedOfficeHintKey(officeTag(), orgId) : null;
  const ownerId = (hintKey && local.get(hintKey)) || (savedBoot && savedBoot.ownerId) || null;
  if (hintKey) local.remove(hintKey);
  savedBoot = null;
  S.savedStale = false;
  const key = orgId && ownerId ? savedOfficeKey(officeTag(), orgId, ownerId) : null;
  if (key) await Promise.all([savedOfficeStore.clear(key), core && core.clear(key)]);
}
function savedStaleNotice() {
  return S.savedStale && savedBoot ? h('p', { class: 'saved-office-line', role: 'status' }, savedOfficeLine(savedBoot.savedAt)) : null;
}

let retryTimer = null, connDownStreak = 0, connDownSince = null;
const REMOTE_PAGE = !/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
function setConn(state) {
  const was = S.conn;
  S.conn = state;
  document.body.dataset.connection = state;
  clearTimeout(retryTimer);
  if (state === 'ok') { connDownStreak = 0; connDownSince = null; }
  if (state !== 'ok') {
    connectionRestoredDismiss?.();
    connectionRestoredDismiss = null;
    retryTimer = setTimeout(retryOffice, state === 'sign-in' ? 60000 : REMOTE_PAGE ? 5000 : 1000);
    if (was === 'ok') queueMicrotask(render);
  } else if (was !== 'ok' && was !== 'connecting') {queueMicrotask(render);reconnected();}
  return state;
}

function timeoutSignal(ms, userSignal = null) {
  if (!(ms > 0)) return { signal: userSignal || undefined, cleanup: () => {} };
  if (typeof AbortSignal === 'function' && typeof AbortSignal.timeout === 'function') {
    const tSig = AbortSignal.timeout(ms);
    if (userSignal && typeof AbortSignal.any === 'function') {
      return { signal: AbortSignal.any([userSignal, tSig]), cleanup: () => {} };
    }
    if (!userSignal) return { signal: tSig, cleanup: () => {} };
  }
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  if (!ctl) return { signal: userSignal || undefined, cleanup: () => {} };
  const onUserAbort = () => ctl.abort(userSignal?.reason);
  if (userSignal) {
    if (userSignal.aborted) { ctl.abort(userSignal.reason); return { signal: ctl.signal, cleanup: () => {} }; }
    userSignal.addEventListener('abort', onUserAbort, { once: true });
  }
  const timer = setTimeout(() => {
    ctl.abort(typeof DOMException === 'function' ? new DOMException('Request timed out', 'TimeoutError') : undefined);
  }, ms);
  return {
    signal: ctl.signal,
    cleanup: () => { clearTimeout(timer); if (userSignal) userSignal.removeEventListener('abort', onUserAbort); },
  };
}

async function checkOffice({ waiting = false } = {}) {
  let health = null;
  const { signal, cleanup } = timeoutSignal(8000);
  try {
    const res = await fetch('/api/health' + (waiting ? '?waiting=1' : ''), { cache: 'no-store', signal, priority: 'low' });
    health = await res.json().catch(() => null);
  } catch {
    connDownStreak++; connDownSince ||= Date.now();
    const d = officeConnectionBannerDecision({ rawConn: 'down', consecutiveDown: connDownStreak, downSince: connDownSince, now: Date.now(), isRemote: REMOTE_PAGE, online: navigator.onLine !== false });
    if (!d.showBanner && S.conn === 'ok') { clearTimeout(retryTimer); retryTimer = setTimeout(retryOffice, d.retryMs); return 'ok'; }
    return setConn('down');
  } finally {
    cleanup();
  }
  if (health?.error?.code === 'SIGN_IN') { connDownStreak = 0; connDownSince = null; return setConn('sign-in'); }
  if (!health || health.app !== 'staffmor') {
    if (REMOTE_PAGE) {
      connDownStreak++; connDownSince ||= Date.now();
      const d = officeConnectionBannerDecision({ rawConn: 'down', consecutiveDown: connDownStreak, downSince: connDownSince, now: Date.now(), isRemote: true, online: navigator.onLine !== false });
      if (!d.showBanner && S.conn === 'ok') { clearTimeout(retryTimer); retryTimer = setTimeout(retryOffice, d.retryMs); return 'ok'; }
    }
    return setConn(REMOTE_PAGE ? 'down' : 'other-program');
  }
  connDownStreak = 0; connDownSince = null;
  const id = health.workspaceId ?? null;
  if (S.office && 'workspaceId' in S.office && S.office.workspaceId !== id) {
    let dir = null;
    try {
      dir = (await (await fetch('/api/meta', { cache: 'no-store' })).json()).workspace?.dir ?? null;
    } catch {
    }
    S.found = { workspaceId: id, dir };
    return setConn('other-office');
  }
  if (!S.office || !('workspaceId' in S.office)) rememberOffice({ workspaceId: id });
  S.hostVersion = { release: typeof health.release === 'string' ? health.release : null, build: typeof health.build === 'string' ? health.build : null };
  S.update = Boolean(PAGE_BUILD && health.build && health.build !== PAGE_BUILD);
  return setConn('ok');
}

async function retryOffice() {
  const before = S.conn;
  await checkOffice({ waiting: before === 'down' });
  if (S.conn !== before && S.conn !== 'ok') render();
}

async function reconnected() {
  speedReport.woke();
  const t = statusToastDecision({ kind: 'reconnected', text: 'Staffmor is running again.' });
  if (t.show) connectionRestoredDismiss = toast(t.text);
  await refreshView();
}

function readAutoReloadState() {
  try {
    const raw = sessionStorage.getItem('staffmor.auto-reloaded-to');
    if (!raw) return null;
    if (raw.startsWith('{')) return JSON.parse(raw);
    return { build: raw, tries: 1, at: 0 };
  } catch { return null; }
}
function recordAutoReloadAttempt(targetBuild) {
  try {
    const prev = readAutoReloadState();
    const tries = prev && prev.build === targetBuild ? (Number(prev.tries) || 0) + 1 : 1;
    sessionStorage.setItem('staffmor.auto-reloaded-to', JSON.stringify({ build: targetBuild, tries, at: Date.now() }));
  } catch {}
}
function canAutoRefreshForUpdate(targetBuild) {
  if (!bootDone || !targetBuild || targetBuild === PAGE_BUILD) return false;
  if (typeof hasUnsentText === 'function' && hasUnsentText()) return false;
  if (typeof document !== 'undefined') {
    if (document.querySelector('dialog[open]')) return false;
    if (document.querySelector('[id^="seat-editor-"]') && seatEditorDrafts.size > 0) return false;
    const active = document.activeElement;
    const tag = active?.tagName;
    if ((tag === 'INPUT' || tag === 'TEXTAREA') && String(active.value || '').trim()) return false;
    if (tag === 'SELECT') return false;
  }
  const prev = readAutoReloadState();
  if (prev && prev.build === targetBuild) {
    if ((Number(prev.tries) || 0) >= 2) return false;
    if (prev.at && Date.now() - prev.at < 15000) return false;
  }
  return true;
}
let swRegRef = null, lastSwCheckAt = 0;
function checkSwUpdate({ force = false } = {}) {
  if (!('serviceWorker' in navigator)) return;
  const nowMs = Date.now();
  if (!force && nowMs - lastSwCheckAt < 30000) return;
  lastSwCheckAt = nowMs;
  const p = swRegRef ? Promise.resolve(swRegRef) : (navigator.serviceWorker.getRegistration ? navigator.serviceWorker.getRegistration() : Promise.resolve(null));
  p.then((reg) => {
    if (!reg) return;
    swRegRef = reg;
    void reg.update().catch(() => {});
    const waiting = reg.waiting || reg.installing;
    if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
  }).catch(() => {});
}
async function recheckOffice() {
  if (S.conn !== 'ok') return;
  const update = S.update;
  await checkOffice();
  if (S.conn === 'ok' && S.update) {
    checkSwUpdate({ force: true });
    const targetBuild = S.hostVersion?.build || null;
    if (canAutoRefreshForUpdate(targetBuild)) {
      recordAutoReloadAttempt(targetBuild);
      safeUpdate();
      return;
    }
  }
  if (S.conn === 'ok' && S.update !== update) render();
}

let offlineCheck = null;
function noteOffline() {
  if (S.conn !== 'ok' || offlineCheck) return;
  offlineCheck = checkOffice().finally(() => { offlineCheck = null; });
}

function wake() {
  if (document.hidden) return;
  checkSwUpdate();
  if (bootRetry && S.conn === 'ok') return runBootRetry();
  if (S.conn === 'ok') recheckOffice();
  else if (S.conn !== 'connecting') {
    clearTimeout(retryTimer);
    retryOffice();
  }
}

let bootRetry = null, bootTries = 0, bootDone = false;
const transientBootFailure = (e) => e?.code === 'OFFLINE' || e?.status >= 500;
function scheduleBootRetry() {
  clearTimeout(bootRetry);
  bootRetry = setTimeout(runBootRetry, [1000, 2000, 4000, 8000][bootTries++] ?? 10000);
}
function runBootRetry() {
  clearTimeout(bootRetry);
  bootRetry = null;
  if (S.reconnecting) route();
}

async function refreshView() {
  if(S.owner===true&&S.org)await loadTaskProjects(true);
  const r = S.route;
  if (!S.meta || S.reconnecting || (r.view === 'home' && !S.orgsAt) || (r.view !== 'home' && r.view !== 'new' && !S.org)) return route();
  try {
    if (r.view === 'home' || r.view === 'new') { S.orgs = (await api('GET', '/api/orgs')).orgs; S.orgsAt = Date.now(); }
    else {
      S.org = await api('GET', '/api/orgs/' + encodeURIComponent(r.orgId));
      if (r.view === 'overview') S.overview=projectConfirmedOwnerCompletions(await api('GET', orgPath() + '/overview'));
      if (r.view === 'channel') await loadMessages(r.channelId);
      if (['overview','team','setup'].includes(r.view)) await loadHome();
    }
    S.error = null;
  } catch (e) {
    const d = conversationReadErrorDecision({ error: e?.message, status: e?.status, code: e?.code, isRefreshView: true });
    if (d.setGlobalError) S.error = d.text;
  }
  render();
}

const draftsKey = (orgId) => 'staffmor.drafts.' + officeTag() + '.' + orgId;
const setupKey = () => 'staffmor.setup.' + officeTag();
let draftsOrg = null;
const officeNames = new Map();

function loadDrafts() {
  draftsOrg = S.org.org.id;
  officeNames.set(draftsOrg, S.org.org.name);
  const saved = local.get(draftsKey(draftsOrg)) || {};
  const text = (v) => (typeof v === 'string' ? v : '');
  const about = (a) => (a && typeof a === 'object' && typeof a.label === 'string' && (typeof a.channelId === 'string' || typeof a.view === 'string') ? { channelId: a.channelId || null, view: a.view || null, label: a.label } : null);
  S.drafts = new Map(Object.entries(saved.composer || {}).map(([id, d]) => [id, { text: text(d.text), target: text(d.target), clientId: text(d.clientId) || newKey(), sending: false, error: null, replyTo: text(d.replyTo) || null, answering: text(d.answering) || null, about: about(d.about), attachments:mediaRefs(d.attachments), mentions:checkedDraftMentions(d.mentions) }]));
  const j = saved.job || {};
  S.jobDraft = { attachments:mediaRefs(j.attachments),mentions:checkedDraftMentions(j.mentions), text: text(j.text), channelId: text(j.channelId), to: text(j.to) || 'staffmor', clientId: text(j.clientId) || null, sending: false, error: null };
  S.answerJournal = new Map((Array.isArray(saved.answerJournal) ? saved.answerJournal : []).filter(x => x && text(x.clientId) && text(x.itemId) && text(x.channelId) && text(x.memberId) && text(x.requestId) && text(x.text).trim()).map(x => [x.clientId, { itemId:text(x.itemId),channelId:text(x.channelId),memberId:text(x.memberId),requestId:text(x.requestId),clientId:text(x.clientId),text:text(x.text),who:text(x.who),question:text(x.question),earlier:(Array.isArray(x.earlier)?x.earlier:[]).filter(e=>e&&text(e.text)).map(e=>({text:text(e.text),requestId:text(e.requestId)||null,question:text(e.question)})),state:x.state==='rejected'?'rejected':'uncertain',error:text(x.error)||null }]));
  S.answers = new Map(Object.entries(saved.answers || {}).map(([id, a]) => [id, { text: text(a.text), clientId: text(a.clientId) || newKey(), requestId: text(a.requestId) || null, question: text(a.question), who: text(a.who), earlier: (Array.isArray(a.earlier) ? a.earlier : a.earlier ? [a.earlier] : []).filter((e) => e && text(e.text)).map((e) => ({ text: text(e.text), requestId: text(e.requestId) || null, question: text(e.question) })), sending: false, error: null }]));
  S.outbox = new Map(Object.entries(saved.outbox || {}).map(([id, list]) => [id, (Array.isArray(list) ? list : []).filter((x) => x && (text(x.text)||mediaRefs(x.attachments).length) && text(x.clientId)).map((x) => ({ clientId: text(x.clientId),...restoreSelectedSkillKeys(x.selectedSkillKeys),selectedSkillsInvalid:x.selectedSkillsInvalid===true||restoreSelectedSkillKeys(x.selectedSkillKeys).selectedSkillsInvalid,addressed:x.addressed===true,recipients:checkedDraftMentions(x.recipients,true),broadcast:checkedBroadcastSend(x.broadcast),uploadChannelId:text(x.uploadChannelId)||null,conversationId:/^chan_[a-z2-7]{20}$/.test(x.conversationId||'')?x.conversationId:null,taskId:/^msg_[a-z2-7]{20}$/.test(x.taskId||'')?x.taskId:null, text: text(x.text), attachments:mediaRefs(x.attachments), target: text(x.target), replyTo: text(x.replyTo) || null, about: about(x.about), state: ['sending', 'failed', 'rejected', 'confirmed'].includes(x.state) && (x.state !== 'confirmed' || (x.message && typeof x.message.id === 'string')) ? x.state : 'sending', error: text(x.error) || null, at: text(x.at), sendOutcome:['uncertain','rejected'].includes(x.sendOutcome)?x.sendOutcome:null, message: x.state === 'confirmed' ? x.message : null })).map((x) => ({ ...x, check: x.state === 'sending' }))]).filter(([, list]) => list.length));
  S.unsentAnswers = Array.isArray(saved.unsent) ? saved.unsent.filter((u) => u && text(u.text)).map((u) => ({ itemId: text(u.itemId), requestId: text(u.requestId) || null, who: text(u.who), question: text(u.question), text: text(u.text) })) : [];
  const sent = new Set([...S.outbox.values()].flat().map((x) => x.clientId));
  for (const d of S.drafts.values()) if (sent.has(d.clientId)) d.kept = true;
  if (S.jobDraft.clientId && sent.has(S.jobDraft.clientId)) S.jobDraft.kept = true;
  S.saved.drafts = hasUnsentDraftText() ? true : null;
}

function saveDrafts() {
  if (!S.org || draftsOrg !== S.org.org.id) return true;
  const composer = {};
  for (const [id, d] of S.drafts) if (d.text.trim() || d.about || d.attachments?.length) composer[id] = { mentions:d.mentions||[], attachments:mediaRefs(d.attachments), text: d.text, target: d.target, clientId: d.clientId, replyTo: d.replyTo || null, answering: d.answering || null, about: d.about || null };
  const open = S.overview ? new Set(S.overview.needsOwner.map((i) => i.id)) : null;
  const answers = {};
  for (const [id, a] of [...S.answers]) {
    if (open && !open.has(id) && !a.sending && !S.answerJournal?.has(a.clientId)) {
      if (!a.sending) {
        if (a.text.trim()) S.unsentAnswers.push({ itemId: id, requestId: a.requestId, who: a.who || '', question: a.question || '', text: a.text });
        keepUnsent(id, a);
      }
      S.answers.delete(id);
      continue;
    }
    if (a.text.trim() || (a.earlier || []).length) answers[id] = { text: a.text, clientId: a.clientId, requestId: a.requestId, question: a.question || '', who: a.who || '', earlier: a.earlier || [] };
  }
  const unsent = S.unsentAnswers.length ? S.unsentAnswers : undefined;
  const outbox = {};
  for (const [id, list] of S.outbox) if (list.length) outbox[id] = list.map((x) => ({ clientId: x.clientId,...(x.selectedSkillsInvalid?{selectedSkillsInvalid:true}:{}),...(x.selectedSkillKeys?.length?{selectedSkillKeys:x.selectedSkillKeys}:{}),addressed:x.addressed===true,recipients:x.recipients||[],broadcast:checkedBroadcastSend(x.broadcast),uploadChannelId:x.uploadChannelId||null,...(x.conversationId?{conversationId:x.conversationId}:{}),...(x.taskId?{taskId:x.taskId}:{}), text: x.text, attachments:mediaRefs(x.attachments), target: x.target || '', replyTo: x.replyTo || null, about: x.about || null, state: x.state, error: x.error || null, at: x.at, ...(x.sendOutcome?{sendOutcome:x.sendOutcome}:{}), ...(x.state === 'confirmed' ? { message: x.message } : {}) }));
  const sends = Object.keys(outbox).length ? outbox : undefined;
  const job = S.jobDraft.text.trim()||S.jobDraft.attachments?.length ? { attachments:mediaRefs(S.jobDraft.attachments),mentions:S.jobDraft.mentions||[],text: S.jobDraft.text, channelId: S.jobDraft.channelId, to: S.jobDraft.to || 'staffmor', clientId: S.jobDraft.clientId } : null;
  const key = draftsKey(draftsOrg);
  const answerJournal = [...(S.answerJournal?.values() || [])];
  if (!job && !Object.keys(composer).length && !Object.keys(answers).length && !unsent && !sends && !answerJournal.length) {
    local.remove(key);
    return noteSaved('drafts', null);
  }
  return noteSaved('drafts', local.set(key, { composer, answers, job, ...(unsent ? { unsent } : {}), ...(sends ? { outbox: sends } : {}), ...(answerJournal.length ? { answerJournal } : {}), savedAt: new Date().toISOString() }));
}

function noteSaved(buffer, ok) {
  if (S.saved[buffer] !== ok) {
    S.saved[buffer] = ok;
    queueMicrotask(render);
  }
  return ok !== false;
}

const draftStatus = (text, buffer = 'drafts') =>
  text && text.trim() && S.saved[buffer] != null
    ? h('small', { class: 'draft-status' + (S.saved[buffer] === false ? ' unsaved' : ' visually-hidden'), role: S.saved[buffer] === false ? 'alert' : null },
        S.saved[buffer] === false ? "Not saved: this window can't keep drafts right now. Send it, or copy it before you close the window." : 'Draft saved in this window.')
    : null;

const setupHasContent = () => Boolean(S.guide && (S.guide.workType || (S.guide.note && S.guide.note.trim()) || (S.guide.ownWords && S.guide.ownWords.trim())));
function saveSetup() {
  const g = S.guide;
  if (!setupHasContent()) {
    local.remove(setupKey());
    return noteSaved('setup', null);
  }
  return noteSaved('setup', local.set(setupKey(), g));
}

const allTextSafe = () => (!hasUnsentDraftText() || S.saved.drafts === true) && (!setupHasContent() || S.saved.setup === true);
const hasSavedDrafts = () =>
  hasUnsentText() || setupHasContent() ? allTextSafe() : local.keys('staffmor.drafts.' + officeTag() + '.').length > 0 || local.get(setupKey()) != null;

function hasUnsentDraftText() {
  return Boolean(S.jobDraft.text.trim()) || [...S.drafts.values()].some((d) => d.text.trim()||d.attachments?.length) || [...S.answers.values()].some((a) => a.text.trim() || (a.earlier || []).length > 0) || (S.unsentAnswers || []).length > 0 || Boolean(S.answerJournal?.size) || [...S.outbox.values()].some((list) => list.some((x) => x.state !== 'confirmed'));
}


let hotUntil = 0;
const HOT_MS = 10 * 60 * 1000;
const outboxOf = (channelId) => S.outbox.get(channelId) || [];
function setOutbox(channelId, list) {
  if (list.length) S.outbox.set(channelId, list);
  else S.outbox.delete(channelId);
}
function replaceOutbox(channelId, clientId, change) {
  setOutbox(channelId, outboxOf(channelId).map((x) => (x.clientId === clientId ? change(x) : x)).filter(Boolean));
}
function editSavedOutbox(orgId, channelId, clientId, change) {
  const key = draftsKey(orgId);
  const saved = local.get(key);
  if (!saved || !saved.outbox || !saved.outbox[channelId]) return;
  const list = saved.outbox[channelId].map((x) => (x.clientId === clientId ? change(x) : x)).filter(Boolean);
  const outbox = { ...saved.outbox };
  if (list.length) outbox[channelId] = list;
  else delete outbox[channelId];
  local.set(key, { ...saved, outbox, savedAt: new Date().toISOString() });
}
function pruneOutbox(channelId, messages) {
  const list = outboxOf(channelId);
  if (!list.length) return;
  const posted = new Set(messages.map((m) => m.clientId).filter(Boolean));
  const left = list.filter((x) => !posted.has(x.clientId));
  if (left.length === list.length) return;
  setOutbox(channelId, left);
  saveDrafts();
}
const MESSAGE_CHANNELS_MAX = 10;
function pruneInactiveMessageCaches(activeChannelId) {
  if (S.messages.size <= MESSAGE_CHANNELS_MAX) return;
  const orgId = S.org?.org?.id;
  for (const oldId of [...S.messages.keys()]) {
    if (S.messages.size <= MESSAGE_CHANNELS_MAX) break;
    if (oldId === activeChannelId || oldId === S.route?.channelId || oldId === S.pinned?.channelId || oldId === corner?.state?.channelId) continue;
    if ((S.outbox.get(oldId) || []).length) continue;
    S.messages.delete(oldId);
    officeSeen.delete(oldId);
    const scope = readingScope(oldId);
    if (scope) latestPages.delete(scope);
    if (orgId) S.historyReady.delete(orgId + ':' + oldId);
  }
}
function setMessages(channelId, list, { merge = true, coverage = null } = {}) {
  if (merge) list = mergeHistory(S.messages.get(channelId) || [], list, coverage);
  const bridge = [...S.outbox.values()].flat().filter((x) => x.state === 'confirmed' && x.message?.channelId===channelId);
  if (bridge.length) {
    const have = new Set(list.map((m) => m.id));
    const extra = [];
    for (const x of bridge) if (!have.has(x.message.id)) (have.add(x.message.id), extra.push(x.message));
    if (extra.length && !(S.pinned && S.pinned.channelId === channelId)) list = [...list, ...extra].sort((a, b) => (a.seq || 0) - (b.seq || 0));
  }
  S.messages.delete(channelId);
  S.messages.set(channelId, list);
  pruneInactiveMessageCaches(channelId);
}
const latestPages = new Map();
const readingScope = channelId => S.owner === true && S.org && ownerMemberId()
  ? JSON.stringify([officeTag(),S.org.org.id,ownerMemberId(),channelId]) : null;
const readingPlaceScope=(channelId,taskId=taskFeedSelection(channelById(channelId),S.route))=>taskId?JSON.stringify([readingScope(channelId),taskId]):readingScope(channelId);
const readingKey=(channelId,taskId=taskFeedSelection(channelById(channelId),S.route))=>'staffmor.reading.v1.'+readingPlaceScope(channelId,taskId);
function latestPage(channelId){
 const key=readingScope(channelId);if(!key)return null;
 if(!latestPages.has(key))latestPages.set(key,{revealedThrough:null,count:0,arrivals:null,presentedArrivals:new Set(),coverage:[],more:false,minimumSeq:null,loading:null,error:null,checkingLatest:false,latestFailure:false,followingLatest:false,followedRowId:null,followThrough:null,caughtUp:null});
 return latestPages.get(key);
}
function cachedReadingCoverage(messages,rows,coverage){
 const have=new Set(rows.map(m=>m.id));let out=[];
 for(const range of coverage||[]){
  const all=messages.filter(m=>m.seq>range.afterSeq&&m.seq<=range.throughSeq).sort((a,b)=>a.seq-b.seq);
  let after=range.afterSeq,run=null;
  for(const m of all){
   if(have.has(m.id)){if(!run)run={afterSeq:after,throughSeq:m.seq};else run.throughSeq=m.seq;}
   else {if(run){out=mergeCoverage(out,run);run=null;}after=m.seq;}
  }
  if(run)out=mergeCoverage(out,run);
 }
 return out;
}
function historyGapCursor(coverage,a,b){
 if(!a||!b||a.seq===b.seq)return null;
 const low=Math.min(a.seq,b.seq),high=Math.max(a.seq,b.seq);
 return (coverage||[]).some(r=>r.afterSeq<=low&&r.throughSeq>=high)?null:high;
}
function readingEntryPlace(route){
 if(route.place?.feed)return route.place.feed;
 const taskId=taskFeedSelection(channelById(route.channelId),route);
 return route.threadId||taskId?S.feedPlaces.get(taskFeedPlaceKey(route.orgId,route.channelId,taskId)):null;
}
function keepReadingPlace(channelId,place=captureFeed()){
 if(!place||!readingScope(channelId)||place.channelId!==channelId)return;
 if(chronologicalConversation(channelById(channelId))&&!S.messages.has(channelId))return;
 const page=latestPage(channelId);
 S.feedPlaces.set(taskFeedPlaceKey(S.org.org.id,channelId,place.projectionTaskId),place);
 const messages=S.messages.get(channelId)||[],rows=cacheWindow(messages,place.anchor?.id);
 local.set(readingKey(channelId,place.projectionTaskId||null),{scope:readingPlaceScope(channelId,place.projectionTaskId||null),place,rows,coverage:cachedReadingCoverage(messages,rows,page.coverage),revealedThrough:page.revealedThrough});
}
function hydrateReadingPlace(channelId){
 const scope=readingPlaceScope(channelId),saved=scope&&local.get(readingKey(channelId));
 if(!saved||saved.scope!==scope||!Array.isArray(saved.rows)||!saved.rows.every(m=>m&&typeof m.id==='string'&&m.channelId===channelId&&Number.isSafeInteger(m.seq)&&typeof m.text==='string'))return;
 if(!S.messages.has(channelId)){
   const ranges=(Array.isArray(saved.coverage)?saved.coverage:[]).filter(r=>r&&Number.isSafeInteger(r.afterSeq)&&r.afterSeq>=0&&Number.isSafeInteger(r.throughSeq)&&r.throughSeq>=r.afterSeq);
   const task=taskFeedSelection(channelById(channelId),S.route);
   const rows=S.route.threadId||task?saved.rows:saved.rows.filter(m=>ranges.some(r=>Number.isSafeInteger(r.afterSeq)&&Number.isSafeInteger(r.throughSeq)&&m.seq>r.afterSeq&&m.seq<=r.throughSeq));
   if(rows.length){S.messages.set(channelId,rows);const page=latestPage(channelId);for(const range of ranges)page.coverage=mergeCoverage(page.coverage,range);}
  }
 const placeKey=taskFeedPlaceKey(S.org.org.id,channelId,taskFeedSelection(channelById(channelId),S.route));
 if((S.route.threadId||taskFeedSelection(channelById(channelId),S.route))&&sameTaskFeedPlace(saved.place,channelId,taskFeedSelection(channelById(channelId),S.route))&&!S.feedPlaces.has(placeKey))S.feedPlaces.set(placeKey,saved.place);
}
function acceptHistoryPage(channelId,data,{latest=false,revealThrough=null,before=null}={}){
 const page=latestPage(channelId);if(!page)return;
 let coverage=data.coverage;
 if(before!=null&&(coverage||data.more===false))coverage={afterSeq:data.more===false?0:coverage.afterSeq,throughSeq:before};
 else if(coverage&&data.more===false)coverage={...coverage,afterSeq:0};
 page.coverage=mergeCoverage(page.coverage||[],coverage);
 const rows=[...(S.messages.get(channelId)||[]),...data.messages];
 const min=rows.length?Math.min(...rows.map(m=>m.seq)):null;
 page.minimumSeq=min;
 page.more=min!=null&&!page.coverage.some(r=>r.afterSeq===0&&r.throughSeq>=min);
 acceptArrivalWindow(page,data);
 if(latest||!S.pinned&&data.messages.length&&data.messages.at(-1).seq===data.readBoundary?.observedThroughSeq)page.followThrough=data.readBoundary.observedThroughSeq;
 S.newBelow=page.count||0;
}
function gapReadingPlace(place,anchorId,requestedRevision){
 if(!place||!anchorId)return place;
 const feed=document.querySelector('.conversation .feed'),row=document.getElementById('msg-'+anchorId);
 if(!feed||!row||row.closest('.feed')!==feed)return place;
 const box=feed.getBoundingClientRect(),rect=row.getBoundingClientRect();
 if(!box.height)return place;
 if((S.route.readingRevision||0)!==requestedRevision&&(rect.bottom<=box.top||rect.top>=box.bottom))return place;
 return {...place,atTop:false,atBottom:false,followingDirect:false,followingOwnRequest:false,anchor:{id:row.id,seq:Number(row.dataset.seq)||0,offset:rect.top-box.top}};
}
function olderPlace(){const feed=document.querySelector('.conversation .feed');if(!feed)return null;const top=feed.getBoundingClientRect().top;
 const el=[...feed.querySelectorAll(':scope > .msg[id]')].find(x=>x.getBoundingClientRect().bottom>top+1);return el?{id:el.id,off:el.getBoundingClientRect().top-top}:null;}
function keepOlderPlace(mark,route,revision,tries=2){if(!mark)return;setTimeout(()=>{if(S.route!==route||route.selectedTaskId||(route.readingRevision||0)!==revision)return;const feed=document.querySelector('.conversation .feed'),el=document.getElementById(mark.id);if(!feed||!el)return;
 const moved=el.getBoundingClientRect().top-feed.getBoundingClientRect().top-mark.off;if(Math.abs(moved)>1)feed.scrollTop+=moved;if(tries>1)keepOlderPlace(mark,route,revision,tries-1);},32);}
async function loadOlderMessages(channelId,gapCursor=null,gapAnchorId=null){
 const page=latestPage(channelId),route=S.route,orgId=S.org.org.id,gap=Number.isSafeInteger(gapCursor)&&gapCursor>0;
 if(!page||page.loading||(!gap&&(!page.more||!page.minimumSeq))||route.threadId||route.selectedTaskId||route.channelId!==channelId)return;
 if(gap&&!(S.messages.get(channelId)||[]).some(m=>m.seq===gapCursor))return;
 const cursor=gap?gapCursor:page.minimumSeq,flight={cursor,gap},place=olderPlace(),revision=route.readingRevision||0;page.loading=flight;page.error=null;
 for(const b of document.querySelectorAll('.of-note .of-link'))if(/older messages/i.test(b.textContent)){b.textContent='Loading older messages…';b.disabled=true;}
 try{const loaded=await loadMessages(channelId,{route,before:cursor,...(gap&&gapAnchorId?{gapAnchorId}:{})});if(loaded&&S.route===route)markRead(channelId);const chNow=channelById(channelId);if(chNow?.kind==='direct'&&S.owner===true&&typeof dmLifeline!=='undefined'&&dmLifeline.hasMore(channelId)){const oldestDm=(S.messages.get(channelId)||[])[0]?.createdAt,oldestLife=dmLifeline.oldestAt(channelId);if(!oldestDm||!oldestLife||Date.parse(oldestLife)>=Date.parse(oldestDm))void dmLifeline.loadOlder(chNow);}}
 catch(e){if(S.org?.org.id===orgId&&S.route===route&&page.loading===flight)page.error={cursor,gap,message:e.message};}
 finally{if(page.loading===flight)page.loading=null;if(S.org?.org.id===orgId&&S.route===route){render();keepOlderPlace(place,route,revision);}}
}
window.addEventListener('pagehide',()=>{if(S.route.view==='channel')keepReadingPlace(S.route.channelId);});

const onScreen = (channelId) => S.route.view === 'channel' && S.route.channelId === channelId;
async function settleBridge(orgId, channelId, message) {
  try {
    const d = await api('GET', '/api/orgs/' + encodeURIComponent(orgId) + '/channels/' + encodeURIComponent(channelId) + '/messages?after=' + Math.max(0, (message.seq || 1) - 1) + '&limit=20');
    if (draftsOrg === orgId && Array.isArray(d.messages) && d.messages.some((m) => m.id === message.id)) pruneOutbox(channelId, d.messages);
  } catch {
  }
}
function queueSend(channelId, item) {
  const same = outboxOf(channelId).find((x) => x.clientId === item.clientId);
  if (same && same.text === item.text && sameMedia(same.attachments,item.attachments)) {
    if (same.state === 'failed' || same.state === 'rejected') replaceOutbox(channelId, same.clientId, (x) => ({ ...x, state: 'sending', error: null, check: false, recovery:true }));
  } else {
    if (same) item.clientId = newKey();
    setOutbox(channelId, [...outboxOf(channelId), item]);
  }
  const stored = saveDrafts();
  pumpOutbox(S.org.org.id, channelId);
  return stored;
}
function rekeySend(orgId, channelId, from, to) {
  if (S.homeSent && S.homeSent.orgId === orgId && S.homeSent.clientId === from) S.homeSent = { ...S.homeSent, clientId: to };
  if (draftsOrg !== orgId) return;
  for (const [key,d] of S.drafts) if ((key===channelId||key.startsWith(channelId+':thread:')) && d.clientId===from) d.clientId=to;
  if (S.jobDraft.clientId === from) S.jobDraft.clientId = to;
}
function settleComposer(channelId, item) {
  for (const [key,d] of S.drafts) {
    if (!(key===channelId||key.startsWith(channelId+':thread:')) || d.clientId!==item.clientId) continue;
    if(d.text===item.text && sameMedia(d.attachments,item.attachments)) S.drafts.set(key,{text:'',target:'',clientId:newKey(),sending:false,error:null,replyTo:key.includes(':thread:')?item.replyTo:null,about:null});
    else d.clientId=newKey();
  }
  saveDrafts();
  if(S.route.channelId===channelId&&S.route.threadId===item.replyTo) threadReads.load(threadIdentity);
}
const sendFlights = new Map();
const sendFlightKey = (orgId,channelId,clientId) => [orgId,channelId,clientId].join('|');
const sendReceiptText = text => text.normalize('NFC').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/g,'').replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').trim();
function sendReceiptMatches(message,channelId,item,memberId,direct=false) {
  const assignment=Boolean(item.target&&!direct);
  return Boolean(!item.selectedSkillsInvalid && selectedTaskReceiptMatches(message,item) && message && typeof message.id==='string' && message.id &&
    (item.broadcast ? broadcastSendReceipt(message,item.broadcast,{memberId,clientId:item.clientId}) : item.addressed ? mentionReceiptMatches(message,item) : message.channelId===channelId) && message.author==='owner' && message.memberId===memberId &&
    message.clientId===item.clientId && message.text===sendReceiptText(item.text) &&
    mediaReceiptMatches(message.attachments,item.attachments) && selectedSkillReceiptMatches(message,item.selectedSkillKeys) &&
    message.kind===(assignment?'assignment':'message') &&
    (message.replyTo||null)===(assignment?null:item.replyTo||null) &&
    (assignment?(item.target==='staffmor'?message.toStaffmor===true:message.assigneeId===item.target):true));
}
function sendStateFeedback(channelId,item) {
  if(item.state==='sending') {
    const flight=sendFlights.get(sendFlightKey(draftsOrg,channelId,item.clientId));
    return {reaction:flight?.recovery?'retrying':'send-pending',kind:'progress',
      message:flight?.recovery?'Checking your original message…':'Sending your message…'};
  }
  return {reaction:item.state==='rejected'||item.sendOutcome==='rejected'?'send-rejected':'send-uncertain',kind:'concern',
    message:item.error||'Not sent.'};
}
const pumping = new Set();
const TASK_PAUSED_WORDS = 'Replies in this task are paused. Check task progress for the current reason. Your draft is kept.';
function taskPausedWords(task){
 const control=task?.taskControl;
 if(control?.archived)return 'This task is archived, so replies in it are paused. To continue it, open Task archive, choose Restore and answer Yes. Your draft is kept.';
 if(control?.completion?.ownerMarked)return 'This task is marked complete, so replies in it are paused. Your draft is kept.';
 return TASK_PAUSED_WORDS;
}
const SEND_WAIT_MS = 20000;
let SEND_RECOVERY_WINDOW_MS = 120000;
const SEND_RECOVERY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000, 30000, 45000];
const SEND_RECOVERY_ATTEMPT_MS = 10000;
function notSentWords(err) {
  const said = String(err.message || '').trim();
  if (err.code === 'TASK_STOP_REQUESTED') return 'Not sent: ' + TASK_PAUSED_WORDS.replace('Your draft is kept.', 'Your text is kept here.');
  if (said && said !== err.code && !/^[A-Z0-9_ ]+$/.test(said)) return 'Not sent: ' + said;
  const why = { INVALID: 'the office could not accept this message as it was sent', NOT_ALLOWED: 'this conversation is not taking messages from you right now', NOT_FOUND: 'this conversation or task is no longer there' }[err.code] || 'the office refused it and did not say why';
  return 'Not sent: ' + why + '. Your text is kept here. Edit it, or Copy it to send it somewhere else.';
}
async function probeSent(orgId, channelId, item, memberId, direct) {
  const mine = (m) => sendReceiptMatches(m, channelId, item, memberId, direct);
  try {
    if (item.broadcast) { const receipt = await api('GET', '/api/orgs/' + encodeURIComponent(orgId) + '/broadcasts/by-client/' + encodeURIComponent(item.clientId)); return receipt.message && mine(receipt.message) ? receipt.message : null; }
    if (item.addressed) { const receipt = await api('GET', '/api/orgs/' + encodeURIComponent(orgId) + '/mention-messages/' + encodeURIComponent(item.clientId)); return receipt.message && mine(receipt.message) ? receipt.message : null; }
    const base = '/api/orgs/' + encodeURIComponent(orgId) + '/channels/' + encodeURIComponent(channelId) + '/messages?limit=500&';
    let before = null;
    for (let n = 0; n < HISTORY_PAGES; n++) {
      const page = await api('GET', base + (before == null ? 'latest=1' : 'before=' + before));
      const list = Array.isArray(page.messages) ? page.messages : [];
      const found = list.find(mine);
      if (found) return found;
      if (!page.more || !list.length) return null;
      before = list[0].seq;
    }
  } catch {   }
  return null;
}
async function recoverLostSend(orgId, channelId, item, sendUrl, sendPayload, memberId, direct) {
  const flightKey = sendFlightKey(orgId, channelId, item.clientId);
  const started = Date.now();
  let step = 0;
  try {
    while (Date.now() - started < SEND_RECOVERY_WINDOW_MS) {
      const current = outboxOf(channelId).find((x) => x.clientId === item.clientId);
      if (!current || current.state !== 'sending' || draftsOrg !== orgId) return 'settled';
      sendFlights.set(flightKey, { recovery: true });
      render();
      await new Promise((resolve) => setTimeout(resolve, SEND_RECOVERY_DELAYS_MS[Math.min(step, SEND_RECOVERY_DELAYS_MS.length - 1)]));
      step++;
      if (draftsOrg !== orgId) return 'settled';
      const found = await probeSent(orgId, channelId, item, memberId, direct);
      if (found) { confirmSend(orgId, channelId, item, found, memberId); return 'confirmed'; }
      let out = null;
      let err = null;
      try {
        out = await Promise.race([api('POST', sendUrl, sendPayload), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('Staffmor has not answered.'), { code: 'OFFLINE', status: 0 })), SEND_RECOVERY_ATTEMPT_MS))]);
      } catch (e) { err = e; }
      if (out && sendReceiptMatches(out.message, channelId, item, memberId, direct)) { confirmSend(orgId, channelId, item, out.message, memberId, out.channel); return 'confirmed'; }
      if (!err) continue;
      if (!(err.code === 'OFFLINE' || !err.status || err.status >= 500)) return { err };
    }
    return null;
  } finally {
    sendFlights.delete(flightKey);
  }
}
async function pumpOutbox(orgId, channelId) {
  const key = orgId + '|' + channelId;
  if (pumping.has(key)) return;
  pumping.add(key);
  try {
    for (;;) {
      if (draftsOrg !== orgId) break;
      const item = outboxOf(channelId).find((x) => x.state === 'sending');
      if (!item) break;
      if (item.check) await checkSent(orgId, channelId, item);
      else await sendItem(orgId, channelId, item);
    }
  } finally {
    pumping.delete(key);
  }
}
function resumeOutbox() {
  if (!S.org) return;
  for (const [channelId, list] of S.outbox) {
    if (list.some((x) => x.state === 'sending')) pumpOutbox(S.org.org.id, channelId);
    if (!onScreen(channelId)) for (const x of list) if (x.state === 'confirmed' && x.message && !x.broadcast) settleBridge(S.org.org.id, channelId, x.message);
  }
}
async function sendItem(orgId, channelId, item) {
  if(item.selectedSkillsInvalid){item.state="rejected";item.error="The original selected skills could not be restored. Keep this request and review its visible instructions.";saveDrafts();render();return;}
  const channel = S.org && S.org.org.id === orgId ? channelById(channelId) : null;
  const direct = Boolean(channel && channel.kind === 'direct');
  const body = { clientId: item.clientId, text: item.text, ...(item.attachments?.length?{attachments:item.attachments.map(a=>a.uploadId)}:{}) };
  if(item.taskId)body.taskId=item.taskId;
  if(item.selectedSkillKeys?.length)body.selectedSkillKeys=checkedSelectedSkillKeys(item.selectedSkillKeys);
  if (item.target && !direct) Object.assign(body, item.target === 'staffmor' ? { toStaffmor: true } : { assigneeId: item.target });
  else if (item.replyTo) { body.replyTo = item.replyTo; const rt = (S.messages.get(channelId) || []).find((x) => x.id === item.replyTo); const ans = item.answering || (rt && rt.replyTo ? rt.id : null); if (ans) body.answering = ans; }
  if (item.about && channel && channel.staffmor) body.about = item.about.channelId ? { channelId: item.about.channelId } : { view: item.about.view };
  else if (item.about && channel && channel.kind === 'direct' && channel.seatId && item.about.channelId && item.about.messageId) body.about = { channelId: item.about.channelId, messageId: item.about.messageId };
  const memberId=ownerMemberId();
  const flightKey=sendFlightKey(orgId,channelId,item.clientId);
  const sendUrl='/api/orgs/' + encodeURIComponent(orgId) + (item.broadcast?'/broadcasts':item.addressed?'/mention-messages':'/channels/' + encodeURIComponent(channelId) + '/messages');
  const sendPayload=item.broadcast?{clientId:item.clientId,text:item.text,...(body.attachments?{attachments:body.attachments}:{}),snapshotId:item.broadcast.snapshotId,uploadChannelId:item.uploadChannelId}:item.addressed?{...body,recipients:item.recipients,uploadChannelId:item.uploadChannelId,...(item.conversationId?{conversationId:item.conversationId}:{})}:body;
  sendFlights.set(flightKey,{recovery:item.recovery===true});
  render();
  let out = null;
  let err = null;
  let waited = null;
  try {
    out = await Promise.race([api('POST', sendUrl, sendPayload), new Promise((_, no) => { waited = setTimeout(() => no(Object.assign(new Error('Staffmor has not answered.'), { code: 'OFFLINE', status: 0 })), SEND_WAIT_MS); })]);
  } catch (e) {
    err = e;
  } finally {
    clearTimeout(waited);
    sendFlights.delete(flightKey);
  }
  const here = draftsOrg === orgId;
  if (out && sendReceiptMatches(out.message,channelId,item,memberId,direct)) return confirmSend(orgId, channelId, item, out.message,memberId,out.channel);
  if(!err)err={code:'SEND_RECEIPT_UNCONFIRMED',status:0,message:'The original message receipt did not match.'};
  let lost = err.code === 'OFFLINE' || !err.status || err.status >= 500;
  if (lost) {
    const recovered = await recoverLostSend(orgId, channelId, item, sendUrl, sendPayload, memberId, direct);
    if (recovered) {
      if (recovered === 'confirmed' || recovered === 'settled') return;
      err = recovered.err;
      lost = err.code === 'OFFLINE' || !err.status || err.status >= 500;
    }
  }
  if(item.dmReplyOf&&draftsOrg===orgId)toast('Not confirmed: your reply to '+item.dmReplyOf.name+' is kept in that DM. Open it to check it.',{kind:'concern'});
  const fresh = !lost && err.code === 'CLIENT_ID_REUSED' ? newKey() : null;
  const change = (x) =>
    lost
      ? { ...x, state: 'failed', sendOutcome:'uncertain', error: "Not confirmed: the office didn't answer, so it may have arrived. Retry checks without posting it twice." }
      : fresh
        ? { ...x, clientId: fresh, state: 'failed', sendOutcome:'rejected', error: 'Not sent: this retry key belongs to a different message. Retry sends this version under a new key.' }
        : { ...x, state: 'rejected', sendOutcome:'rejected', error: notSentWords(err), errorCode: err.code || null };
  if (fresh) rekeySend(orgId, channelId, item.clientId, fresh);
  if (!here) {
    editSavedOutbox(orgId, channelId, item.clientId, change);
    return toast((officeNames.get(orgId) || 'Another office') + ': ' + (lost || fresh ? 'a message was not confirmed. It waits there with Retry.' : 'a message was not sent. It waits there to edit or discard.'),{kind:'concern'});
  }
  replaceOutbox(channelId, item.clientId, change);
  saveDrafts();
  render();
}
function dmReplyArrived(orgId,item){if(!item?.dmReplyOf||S.org?.org.id!==orgId)return;const d=statusToastDecision({kind:'dm-reply-sent',text:'Sent to '+item.dmReplyOf.name+' in your DM.'});if(d.show)toast(d.text);}
function confirmSend(orgId, channelId, item, message,memberId=ownerMemberId(),canonicalChannel=null) {
  dmReplyArrived(orgId,item);
  const newest=(S.messages.get(channelId)||[]).reduce((a,m)=>!a||m.seq>a.seq?m:a,null);
  const followDirect=draftsOrg===orgId&&onScreen(channelId)&&(!item.taskId||S.route.selectedTaskId===item.taskId)&&!S.route.threadId&&chronologicalConversation(channelById(channelId))&&directFollow(captureFeed(),'msg-'+newest?.id);
  const homeSent = Boolean(message && S.homeSent && S.homeSent.orgId === orgId && S.homeSent.clientId === item.clientId);
  if (homeSent) S.homeSent = { ...S.homeSent,broadcast:Boolean(item.broadcast),outboxChannelId:channelId,channelId:message.channelId, messageId: message.id, recipients: Array.isArray(message.recipients) ? message.recipients : null, delivery: message.delivery || null,
    ...(draftsOrg===orgId && ownerMemberId()===memberId ? {feedback:{reaction:item.recovery||item.check?'recovered':'send-delivered',scope:notificationScope(),messageId:message.id}} : {}) };
  if (draftsOrg !== orgId) return editSavedOutbox(orgId, channelId, item.clientId, (x) => (message ? { ...x, state: 'confirmed', error: null, message } : null));
  replaceOutbox(channelId, item.clientId, (x) => (message ? { ...x, state: 'confirmed', error: null, check: false, message } : null));
  if (message && !item.addressed && !item.broadcast && !onScreen(channelId)) settleBridge(orgId, channelId, message);
  settleComposer(channelId, item);
  if (homeSent && S.route.view === 'overview') loadHome().then(render, () => {});
  if (message && S.jobDraft.clientId === item.clientId) {
    if (S.jobDraft.text === item.text && sameMedia(S.jobDraft.attachments,item.attachments)) S.jobDraft = { ...S.jobDraft, text: '',attachments:[],mentions:[], clientId: newKey(), error: null };
    else S.jobDraft.clientId = newKey();
    saveDrafts();
  }
  if (S.messages.has(channelId)) setMessages(channelId, S.messages.get(channelId));
  saveDrafts();
  hotUntil = Date.now() + HOT_MS;
  if(followDirect&&message)S.feedStick=true;
  render();
  if(homeSent&&item.addressed&&canonicalChannel?.id===message.channelId&&S.route.view==='overview'&&!S.jobDraft.text&&!S.jobDraft.attachments?.length){
    if(!S.org.channels.some(c=>c.id===canonicalChannel.id))S.org.channels.push(canonicalChannel);
    go(chatHref(canonicalChannel.id),{latestDirect:true});
  }
  refreshOrg().then(()=>{
    const destination=item.addressed&&message?.channelId!==channelId?message?.channelId:null;
    const currentDraft=S.drafts.get(composerDraftKey(channelId));
    if(destination&&!homeSent&&draftsOrg===orgId&&onScreen(channelId)&&!S.route.threadId&&!currentDraft?.text&&!currentDraft?.attachments?.length)go(chatHref(destination),{latestDirect:true});
    else render();
  }, () => {});
  loadPreview(channelId, true);
}
const HISTORY_PAGES = 20;
async function checkSent(orgId, channelId, item, {readOnly=false}={}) {
  const memberId=ownerMemberId(),direct=channelById(channelId)?.kind==='direct';
  const flightKey=sendFlightKey(orgId,channelId,item.clientId);
  sendFlights.set(flightKey,{recovery:true});render();
  const mine = (m) => sendReceiptMatches(m,channelId,item,memberId,direct);
  const base = '/api/orgs/' + encodeURIComponent(orgId) + '/channels/' + encodeURIComponent(channelId) + '/messages?limit=500&';
  let found = null;
  let complete = false;
  let answered = true;
  try {
    if(item.broadcast){const receipt=await api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/broadcasts/by-client/'+encodeURIComponent(item.clientId));found=receipt.message&&mine(receipt.message)?receipt.message:null;complete=receipt.message===null;}
    if(item.addressed){const receipt=await api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/mention-messages/'+encodeURIComponent(item.clientId));found=receipt.message&&mine(receipt.message)?receipt.message:null;complete=receipt.message===null;}
    let before = null;
    for (let n = 0; !item.broadcast && !item.addressed && n < HISTORY_PAGES && !found && !complete; n++) {
      const page = await api('GET', base + (before == null ? 'latest=1' : 'before=' + before));
      const list = Array.isArray(page.messages) ? page.messages : [];
      found = list.find(mine) || null;
      if (!page.more || !list.length) complete = true;
      else before = list[0].seq;
    }
  } catch {
    answered = false;
  } finally {
    sendFlights.delete(flightKey);
  }
  if (draftsOrg !== orgId || readOnly&&(S.owner!==true||ownerMemberId()!==memberId)) return;
  if (found) return confirmSend(orgId, channelId, item, found,memberId);
  const absent = answered && complete;
  replaceOutbox(channelId, item.clientId, (x) =>
    absent&&!readOnly
      ? { ...x, check: false }
      : {
          ...x,
          check: false,
          state: 'failed',
          sendOutcome:'uncertain',
          error: readOnly&&absent?'The original request is not present in the checked history. Nothing was resent. Its text and ID are kept.':answered
            ? 'Not confirmed: this conversation is too long to check, so it may have arrived. Retry checks without posting it twice.'
            : "Not confirmed: the office didn't answer, so it may have arrived. Retry checks without posting it twice.",
        },
  );
  if (!absent||readOnly) {
    saveDrafts();
    render();
  }
}
function retrySend(channelId, clientId) {
  replaceOutbox(channelId, clientId, (x) => ({ ...x, state: 'sending', error: null, check: false, recovery:true }));
  saveDrafts();
  render();
  pumpOutbox(S.org.org.id, channelId);
}
function discardSend(channelId, clientId) {
  replaceOutbox(channelId, clientId, () => null);
  saveDrafts();
  render();
}
function editSend(channelId, clientId) {
  const x = outboxOf(channelId).find((i) => i.clientId === clientId);
  if(!x)return;
  const d=draftFor(threadDraftKey(channelId,x.replyTo));
  if (d.text.trim()||d.attachments?.length) return;
  Object.assign(d, { attachments:mediaRefs(x.attachments), text: x.text, target: x.target || '', replyTo: x.replyTo || null, about: x.about || null, clientId: x.clientId, error: null, sending: false });
  replaceOutbox(channelId, clientId, () => null);
  saveDrafts();
  if(x.replyTo&&S.route.threadId!==x.replyTo){go(chatHref(channelId)+'/thread/'+encodeURIComponent(x.replyTo));return;}
  render();
  focusText(document.getElementById('composer-text'));
}

const INSTALL = { event: null, installed: false, hidden: false, open: false };
try {
  INSTALL.hidden = sessionStorage.getItem('staffmor.install-dismissed') === '1';
} catch {
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  INSTALL.event = e;
  render();
});
window.addEventListener('appinstalled', () => {
  INSTALL.event = null;
  INSTALL.installed = true;
  local.set('staffmor.installed', true);
  toast('Staffmor is installed. Open it from your Dock, taskbar or apps.',{kind:'success'});
  render();
});

function installState() {
  const standalone = ['standalone', 'window-controls-overlay', 'fullscreen', 'minimal-ui'].some((m) => matchMedia('(display-mode: ' + m + ')').matches) || navigator.standalone === true;
  if (standalone) {
    if (!local.get('staffmor.installed')) local.set('staffmor.installed', true);
    return 'installed';
  }
  if (INSTALL.event) return 'prompt';
  if (INSTALL.installed || local.get('staffmor.installed')) return 'installed';
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  const safari = /Macintosh/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(ua) && ua.match(/Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari\//);
  if (safari) return Number(safari[1]) >= 17 ? 'menu' : 'unsupported';
  if ('onbeforeinstallprompt' in window) return 'menu';
  return 'unsupported';
}

function menuInstruction() {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return 'Open the … menu, choose Apps, then Install this site as an app.';
  if (/Chrome\//.test(ua)) return 'Click the install icon at the right end of the address bar, or open the ⋮ menu and choose Cast, save, and share, then Install page as app.';
  return undefined;
}

const copyText = (text, done) => async (e) => {
  const button = e.currentTarget;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = done;
  } catch {
    button.textContent = 'Copy failed: select it above';
  }
};

async function nativeInstall() {
  const e = INSTALL.event;
  if (!e) return render();
  INSTALL.event = null;
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    document.body.dataset.installResult = outcome;
    if (outcome === 'dismissed') {
      INSTALL.hidden = true;
      try {
        sessionStorage.setItem('staffmor.install-dismissed', '1');
      } catch {
      }
    }
  } catch {
  }
  render();
}

const themeChoice = () => {
  const t = local.get('staffmor.theme');
  return t === 'light' || t === 'dark' ? t : 'system';
};
function syncColorSchemeMeta(theme) {
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.content = (theme === 'light' || theme === 'dark') ? theme : 'light dark';
}
syncColorSchemeMeta(themeChoice());
function setTheme(theme) {
  if (theme === 'system') local.remove('staffmor.theme');
  else local.set('staffmor.theme', theme);
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  syncColorSchemeMeta(theme);
  document.documentElement.dataset.mode = themeMode();
  applyLook();
  if (lookEditor) lookEditor.editor.setMode(themeMode());
  render();
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'staffmor.theme') return;
    const next = themeChoice();
    if (next === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    syncColorSchemeMeta(next);
    document.documentElement.dataset.mode = themeMode();
    applyLook();
    if (lookEditor) lookEditor.editor.setMode(themeMode());
    render();
  });
}

const LOOKS = new Map();
const appearanceIntents = new Map();
const settingsPresentation=createWorkspaceSettings({h,presets:PRESETS,button:(label,onClick,attrs={})=>h('button',{type:'button',...attrs,id:attrs['data-focus']||null,onclick:onClick},label)});
function appearanceIntent(orgId=S.org?.org.id){
  if(S.owner!==true||S.org?.org.id!==orgId||!LOOKS.has(orgId))return null;
  const scope=JSON.stringify([officeTag(),orgId,ownerMemberId()]);
  if(!appearanceIntents.has(scope)){
    const storage='staffmor.appearance-intent.v1.'+scope;
    const saved=local.get(storage);
    const writer=createAppearanceIntent({initial:LOOKS.get(orgId),journal:saved?.scope===scope?saved.journal:null,presets:PRESETS,key:newKey,
      save:body=>api('POST','/api/orgs/'+encodeURIComponent(orgId)+'/appearance/preset',body),
      load:()=>api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/appearance'),
      keep:journal=>journal?local.set(storage,{scope,journal}):local.remove(storage),
      changed:state=>{
        if(!LOOKS.has(orgId)||state.confirmed.revision>=LOOKS.get(orgId).revision)LOOKS.set(orgId,state.confirmed);
        if(S.owner===true&&S.org?.org.id===orgId&&JSON.stringify([officeTag(),orgId,ownerMemberId()])===scope){
          applyLook();refreshBrand();if(S.route.view==='settings')render();
        }
      }});
    appearanceIntents.set(scope,writer);
  }
  return appearanceIntents.get(scope);
}
let lookDraft = null;
let lookEditor = null;
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const themeMode = () => document.documentElement.dataset.theme || (darkQuery.matches ? 'dark' : 'light');
function lookNow() {
  const orgId = S.org && S.org.org.id;
  if (!orgId) return null;
  return lookDraft && lookDraft.orgId === orgId ? lookDraft.value : appearanceIntent(orgId)?.snapshot().value || LOOKS.get(orgId) || null;
}
const BOOT_PAINT = ['--ground', '--design-paper', '--ink', '--muted'];
function clearBootPaint(root) {
  if (!root.dataset.bootPaint) return;
  delete root.dataset.bootPaint;
  for (const name of BOOT_PAINT) root.style.removeProperty(name);
}
function savePaint() {
  const mode = themeMode();
  requestAnimationFrame(() => {
    if (themeMode() !== mode || document.documentElement.dataset.bootPaint || lookDraft) return;
    const root = document.documentElement;
    const body = getComputedStyle(document.body);
    const rootStyle = getComputedStyle(root);
    const paper = body.backgroundColor;
    const field = rootStyle.getPropertyValue('--field').trim() || paper;
    if (!paper || /^rgba\(.*,\s*0\)$/.test(paper) || paper === 'transparent') return;
    const paint = local.get('staffmor.paint.v1');
    const next = paint && typeof paint === 'object' ? paint : {};
    next.preset = root.dataset.preset || 'staffmor';
    next[mode] = { paper, field, ink: body.color, muted: rootStyle.getPropertyValue('--muted').trim() };
    local.set('staffmor.paint.v1', next);
    const bar = document.querySelector('meta[name="theme-color"]');
    const barColor = mode === 'dark' ? (rootStyle.getPropertyValue('--ground').trim() || paper) : field;
    if (bar && bar.content !== barColor) bar.content = barColor;  
  });
}
function applyLook() {
  const root = document.documentElement;
  const mode = themeMode();
  root.dataset.mode = mode;
  const saved = S.org ? LOOKS.get(S.org.org.id) : null;
  const look = lookNow();
  const known = Boolean(S.org && LOOKS.has(S.org.org.id));
  if (known || (root.dataset.bootPaint && root.dataset.bootPaint !== mode)) clearBootPaint(root);
  if (!look || (!(lookDraft && S.org && lookDraft.orgId === S.org.org.id) && !appearanceIntent()?.snapshot().pending && !(saved && saved.revision > 0))) {
    root.dataset.preset = 'staffmor';
    if (root.dataset.companyAppearance) {
      delete root.dataset.companyAppearance;
      clearCustomAppearanceVars(root);
    }
    if (known && !lookDraft) savePaint();
    return;
  }
  try {
    applyAppearance(root, look, mode);
  } catch {
  }
  if (known && !lookDraft) savePaint();
}
darkQuery.addEventListener('change', () => {
  applyLook();
  if (lookEditor) lookEditor.editor.setMode(themeMode());
});
async function loadLook(orgId) {
  try {
    const value=await api('GET', '/api/orgs/' + encodeURIComponent(orgId) + '/appearance');
    if(!LOOKS.has(orgId)||value.revision>=LOOKS.get(orgId).revision)LOOKS.set(orgId,value);
    appearanceIntent(orgId)?.observe(value);
  } catch {
  }
  if (S.org && S.org.org.id === orgId) {
    applyLook();
    refreshBrand();
  }
}
function observeSnapshotAppearance(snapshot){
 const value=snapshot?.appearance,id=snapshot?.org?.id;
 if(!id||!value||!Number.isSafeInteger(value.revision))return;
 if(!LOOKS.has(id)||value.revision>=LOOKS.get(id).revision)LOOKS.set(id,value);
 appearanceIntent(id)?.observe(value);
}
function brandFor() {
  const look = lookNow();
  const logo = look && look.logo ? { url: look.logo.url, wide: Boolean(look.logo.wide) } : null;
  const useDefault = !look || (look.preset === 'staffmor' && !logo);
  const brand = renderCompanyBrand({ name: S.org.org.name, logo, homeHref: officeFeedHref()||homeHref(), defaultAvatar: AVATAR, useStaffmorDefault: useDefault });
  const identity = useDefault && !logo ? null : h('span', {class:'office-brand-identity'}, ...brand.childNodes);
  brand.replaceChildren(createStaffmorLoadingBrand({document}), ...(identity ? [identity] : []));
  brand.classList.add('staffmor-product-brand');
  if(officeFeedHref())brand.setAttribute('aria-label','Go to '+S.org.org.name+' Office');
  return brand;
}
const refreshBrand = () => {if(S.org)for(const slot of document.querySelectorAll('.rail-top .brand,.org-switch .brand'))slot.replaceWith(brandFor());};
const fileData = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(new Error("That file couldn't be read. Choose it again."));
    r.readAsDataURL(file);
  });
function openLookEditor({ onSaved = null } = {}) {
  if (S.owner !== true || !S.org || lookEditor || appearanceIntent()?.snapshot().pending) return;
  const orgId = S.org.org.id;
  const path = '/api/orgs/' + encodeURIComponent(orgId) + '/appearance';
  const saved = LOOKS.get(orgId) || { preset: 'staffmor', logo: null, revision: 0 };
  S.toolsOpen = false;
  const editor = openAppearance({
    name: S.org.org.name,
    saved: { preset: saved.preset, frame: saved.frame, accent: saved.accent, highlight: saved.highlight, logo: saved.logo ? { id: saved.logo.id, url: saved.logo.url, wide: saved.logo.wide } : null },
    staffmorAvatar: AVATAR,
    mode: themeMode(),
    logoFormats: 'PNG, JPEG or WebP',
    logoLimit: '2 MB',
    onChooseLogo: async (file) => {
      if (file.size > 2 * 1024 * 1024) throw new Error('That logo is larger than 2 MB. Use a smaller PNG, JPEG or WebP file.');
      const { logo } = await api('POST', path + '/logo', { data: await fileData(file) });
      return { id: logo.id, url: logo.url, wide: logo.wide };
    },
    onPreview: (draft) => {
      lookDraft = { orgId, value: draft };
      applyLook();
      refreshBrand();
    },
    onSave: async (draft) => {
      const base = LOOKS.get(orgId) || { revision: 0 };
      let r;
      try {
        r = await api('PUT', path, { clientId: newKey(), baseRevision: base.revision, preset: draft.preset, frame: draft.frame, accent: draft.accent, highlight: draft.highlight, logoId: draft.logo ? draft.logo.id : null });
      } catch (e) {
        if (e.code === 'APPEARANCE_CHANGED') loadLook(orgId);
        throw e;
      }
      LOOKS.set(orgId, r.appearance);
      appearanceIntent(orgId)?.observe(r.appearance);
      if (onSaved) await onSaved(r.appearance);
      return r.appearance;
    },
    onCancel: () => {},
    onReleasePreview: () => {
      lookDraft = null;
      lookEditor = null;
      applyLook();
      refreshBrand();
    },
  });
  lookEditor = { orgId, editor };
}

const TUTORIAL_ART = ['/art/tutorial/tutorial-office.svg', '/art/tutorial/tutorial-palette.svg', '/art/tutorial/tutorial-start.svg'];
let tutorialCardEl = null;
let tutorialCardKey = null;
const startKeyName = (orgId) => 'staffmor.tutorialStart.' + orgId;
function startKeyFor(orgId) {
  let key = local.get(startKeyName(orgId));
  if (typeof key !== 'string' || key.length < 8) {
    key = newKey();
    local.set(startKeyName(orgId), key);
  }
  return key;
}
const tutorialHere = () => (S.tutorial && S.org && S.tutorial.orgId === S.org.org.id ? S.tutorial : null);
async function loadTutorial() {
  if (S.owner === false || !S.org) return;
  const orgId = S.org.org.id;
  let t;
  try {
    t = await api('GET', '/api/orgs/' + encodeURIComponent(orgId) + '/tutorial');
  } catch {
    t = { tutorial: null, folder: null };
  }
  if (S.org && S.org.org.id === orgId) S.tutorial = { orgId, tutorial: t.tutorial, folder: t.folder };
}
function tutorialSlot(channel) {
  const slot = h('div', { class: 'tutorial-slot' });
  const t = tutorialHere();
  if (!channel.staffmor || !t || !t.tutorial || t.tutorial.state !== 'active') return slot;
  const key = t.orgId + ':' + t.tutorial.step + ':' + t.tutorial.named;
  if (tutorialCardKey !== key || !tutorialCardEl) {
    tutorialCardEl = tutorialCard(t);
    tutorialCardKey = key;
  }
  slot.append(tutorialCardEl);
  return slot;
}
function tutorialState(orgId, state) {
  const next = state && state.tutorial ? state.tutorial : state;
  const t = tutorialHere();
  if (!next || !next.state || !t || t.orgId !== orgId) return;
  t.tutorial = next;
  const slot = document.querySelector('.tutorial-slot');
  if (!slot) return;
  if (next.state !== 'active') {
    slot.replaceChildren();
    maybeResumePendingAppClaim();
    return;
  }
  tutorialCardEl = tutorialCard(t);
  tutorialCardKey = t.orgId + ':' + next.step + ':' + next.named;
  slot.replaceChildren(tutorialCardEl);
}
function tutorialCard(t) {
  const orgId = t.orgId;
  const path = '/api/orgs/' + encodeURIComponent(orgId) + '/tutorial';
  const folder = t.folder && t.folder.label ? { label: 'Office folder: ' + t.folder.label, token: 'office' } : null;
  return renderTutorialCard({
    model: { step: t.tutorial.step, named: t.tutorial.named, name: S.org.org.name, folder },
    avatar: AVATAR,
    art: TUTORIAL_ART[t.tutorial.step - 1],
    onChooseFolder: async () => folder,
    onSaveName: async ({ name }) => {
      const r = await api('POST', path + '/name', { name });
      if (S.org && S.org.org.id === orgId) {
        S.org.org.name = name;
        document.querySelectorAll('.org-name').forEach((el) => ((el.textContent = name), (el.title = name)));
        document.querySelectorAll('.org-mark').forEach((el) => (el.textContent = initialsOf(name)));
        refreshBrand();
      }
      return r.tutorial;
    },
    onAppearance: () =>
      openLookEditor({
        onSaved: async () => tutorialState(orgId, (await api('POST', path + '/appearance', {})).tutorial),
      }),
    onStart: async (text) => {
      const r = await api('POST', path + '/start', { clientId: startKeyFor(orgId), text });
      if (S.org && S.org.org.id === orgId && S.route.view === 'channel') loadMessages(S.route.channelId).then(() => S.route.view === 'channel' && render());
      await finishTutorial('finished', t);
      return { status: r.status };
    },
    onSkip: () => finishTutorial('skipped', t),
    onState: (state) => tutorialState(orgId, state),
  });
}
async function finishTutorial(outcome, t) {
  if (!t) return;
  const state = (await api('POST', '/api/orgs/' + encodeURIComponent(t.orgId) + '/tutorial/finish', { outcome })).tutorial;
  local.remove(startKeyName(t.orgId));
  t.tutorial = state;
  if (!(S.org && S.org.org.id === t.orgId)) return;
  const visible = (el) => el && el.getClientRects().length > 0 && el;
  const target = visible(document.querySelector('#staffmor-context .staffmor-context-head img')) || visible(document.querySelector('.conversation-head .context-toggle img')) || visible(document.querySelector('.rail .is-staffmor img'));
  await dockStaffmor({
    source: document.querySelector('.tutorial-guide-avatar'),
    target,
    avatar: AVATAR,
    commit: async () => state,
    onDocked: (next) => tutorialState(t.orgId, next),
    focusTarget: { focus: (o) => focusText(document.getElementById('composer-text'), o) },
  });
}
async function resumeTutorial() {
  const t = tutorialHere();
  if (!t) return;
  try {
    t.tutorial = (await api('POST', '/api/orgs/' + encodeURIComponent(t.orgId) + '/tutorial/resume', {})).tutorial;
    S.toolsOpen = false;
    go(S.chats && S.chats.staffmor ? chatHref(S.chats.staffmor.channelId) : homeHref() + '/direct/staffmor');
  } catch (e) {
    toast(e.message,{kind:'concern'});
  }
}

const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function activityFor(seatId) {
  const a = S.activity && S.org && S.activity.orgId === S.org.org.id ? S.activity.seats[seatId] : null;
  const current = currentPresence(a, S.activity && S.activity.freshForMs,{connection:S.conn,version:S.activity?.version});
  const label=current.state==='idle'?'Awaiting work':current.label;
  const words = current.state === 'unknown'
    ? current.observedAt ? 'Unverified · Last observed ' + timeOf(current.observedAt) : 'Unverified · Activity unavailable'
    : label + ' · Last observed ' + timeOf(current.observedAt);
  const startedAt=current.state==='working'&&typeof a?.startedAt==='string'?a.startedAt:null;
  return { ...current,label, words, ...(startedAt?{startedAt,exactStart:Boolean(a?.exactStart)}:{}) };
}
function activityMark(seatId, name, header = false, label = null) {
  const a = activityFor(seatId);
  const id = (header ? 'header-activity-' : 'activity-') + seatId;
  const dec = activityDisplayDecision({ state: a.state, name });
  if(!dec.show)return h('span',{id,class:'comm-activity','data-seat':seatId,'data-name':name,'data-state':a.state,hidden:true});
  return h('span', { class: 'comm-activity', 'data-seat': seatId, 'data-name': name, 'data-state': a.state, title: name + ' · ' + a.words },
    a.state === 'working' && h('span', { class: 'comm-working-dots', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')),
    h('span', { class: 'comm-activity-label', id }, label || a.label));
}
function activityLine(seatId, name) {
  const a = activityFor(seatId);
  const dec = activityDisplayDecision({ state: a.state, name });
  if(!dec.show)return h('div',{class:'activity-line','data-seat':seatId,'data-name':name,'data-state':a.state,hidden:true});
  const sentence = dec.sentence;
  const age = a.observedAt ? Math.max(0, Date.now() - Date.parse(a.observedAt)) : null;
  const ago = age === null ? null : age < 60000 ? 'just now' : age < 3600000 ? Math.floor(age / 60000) + ' minutes ago' : age < 86400000 ? Math.floor(age / 3600000) + ' hours ago' : Math.floor(age / 86400000) + ' days ago';
  return h('div', { class: 'sub activity-line comm-activity-detail', 'data-seat': seatId, 'data-name': name, 'data-state': a.state },
    activityMark(seatId, name, true, sentence),
    a.stale && ago && h('span', { class: 'comm-activity-detail' }, ' Last update ' + ago + '.'),
    h('details', { class: 'activity-observation' }, h('summary', null, 'Details'),
      h('p', null, a.observedAt ? 'Last activity update: ' + new Date(a.observedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'long' }) + '.' : 'No activity update has been received.'),
      h('p', null, 'This describes ' + name + '’s session and may include work in another conversation.')));
}
async function loadActivity() {
  if (S.owner === false || !S.org) return;
  const orgId = S.org.org.id;
  try {
    const r = await api('GET', '/api/orgs/' + encodeURIComponent(orgId) + '/activity');
    if (S.org && S.org.org.id === orgId) {
      S.activity = { orgId, version:r.version, seats: r.seats, freshForMs: r.freshForMs };
      for (const [id, pin] of thoughtsPin) if (pin.org !== orgId || activityFor(id).state !== 'working') thoughtsPin.delete(id);
    }
  } catch {
  }
}
setInterval(async () => {
  if (document.hidden || !S.org || S.owner === false) return;
  await loadActivity();
  if (document.querySelector('.of-rail, .of-home')) void teamWork.event(S.org.org.id);
  for (const el of document.querySelectorAll('.rail .comm-activity[data-seat]')) el.replaceWith(activityMark(el.dataset.seat, el.dataset.name));
  for (const el of document.querySelectorAll('.activity-line[data-seat]')) {
    const next = activityLine(el.dataset.seat, el.dataset.name);
    el.replaceWith(next);
  }
}, 20000);

function installSteps(state, macSafari) {
  const ua = navigator.userAgent;
  if (state === 'ios') {
    const otherBrowser = /CriOS|EdgiOS|FxiOS|OPiOS/.test(ua);
    return {
      steps: [
        otherBrowser ? { control: 'ios-share', text: 'Tap Share in the address bar.' } : { control: 'ios-share', text: 'Tap Share. If you don’t see it, tap ⋯ first.' },
        { control: 'add-to-home-screen', text: 'Choose Add to Home Screen.' },
        { control: 'open-as-web-app', text: 'If Open as Web App appears, leave it on.' },
        { control: 'add', text: 'Tap Add. Staffmor opens from your Home Screen.' },
      ],
      alternative: null,
    };
  }
  if (macSafari) {
    return {
      steps: [
        { control: 'safari-file-menu', text: 'In the menu bar, open File.' },
        { control: 'add-to-dock', text: 'Choose Add to Dock.' },
        { control: 'add', text: 'Click Add. Staffmor opens from your Dock.' },
      ],
      alternative: { control: 'safari-share', text: 'Or click Share in the toolbar, then choose Add to Dock.' },
    };
  }
  if (state === 'menu') {
    const text = menuInstruction();
    return { steps: text ? [{ control: 'browser-menu', text }] : [], alternative: null };
  }
  return { steps: [], alternative: null };
}

function renderInstallEntry() {
  const state = installState();
  const ua = navigator.userAgent;
  const macSafari = state === 'menu' && /Macintosh/.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(ua);
  const guide = installSteps(state, macSafari);
  return createInstallEntry(
    {
      install: INSTALL.hidden ? 'dismissed' : state,
      installResult: document.body.dataset.installResult,
      platform: macSafari ? 'mac-safari' : state === 'ios' && /CriOS|EdgiOS|FxiOS|OPiOS/.test(ua) ? 'ios-other' : null,
      menuInstruction: state === 'menu' && !macSafari ? menuInstruction() : undefined,
      steps: guide.steps,
      alternative: guide.alternative,
      artBase: '/art/',
    },
    { install: nativeInstall },
  );
}

const retryNow = async (e) => {
  if (e && e.currentTarget) {
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Checking…';
  }
  clearTimeout(retryTimer);
  await retryOffice();
  if (S.conn !== 'ok') render();
};
const tryNow = (label) => h('button', { class: 'btn', type: 'button', id: 'reconnect-action', onclick: retryNow }, label);

const officeFolder = () => (S.office && S.office.dir ? h('code', { class: 'folder' }, S.office.dir) : null);

const hasUnsentText = () => hasUnsentDraftText() || Boolean(S.guide && ((S.guide.note && S.guide.note.trim()) || (S.guide.ownWords && S.guide.ownWords.trim())));

function safeUpdate() {
  const outcomes = [saveDrafts(), saveSetup()];
  if (!outcomes.every(Boolean)) {
    render();
    return false;
  }
  try {
    sessionStorage.setItem('staffmor.updated-from', PAGE_BUILD || 'unknown');
  } catch {
  }
  const targetBuild = S.hostVersion?.build || null;
  const purgeStaleCaches = async () => {
    if (typeof caches === 'undefined' || !caches.keys) return;
    try {
      for (const key of await caches.keys()) {
        if (!key.startsWith('staffmor-shell-')) continue;
        if (targetBuild && key.endsWith('-' + targetBuild)) continue;
        await caches.delete(key);
      }
    } catch {}
  };
  if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistration) {
    Promise.race([
      (async () => {
        const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
        if (reg) {
          await reg.update().catch(() => {});
          const activateWorker = (w) => { try { w?.postMessage({ type: 'SKIP_WAITING' }); } catch {} };
          if (reg.waiting) activateWorker(reg.waiting);
          else if (reg.installing) {
            await new Promise((done) => {
              const w = reg.installing;
              const onState = () => {
                if (w.state === 'installed') { activateWorker(w); done(); }
                else if (w.state === 'activated' || w.state === 'redundant') done();
              };
              w.addEventListener('statechange', onState);
              onState();
            });
          }
        }
        await purgeStaleCaches();
      })(),
      new Promise((r) => setTimeout(r, 2500)),
    ]).finally(() => location.reload());
    return true;
  }
  void purgeStaleCaches().finally(() => location.reload());
  return true;
}

const tellApp = (message) => {
  try {
    window.webkit.messageHandlers.staffmor.postMessage(message);
  } catch {
  }
};
let updateCheckGeneration = 0;
async function checkForUpdates() {
  const generation = ++updateCheckGeneration;
  S.updateCheck = { state: 'checking' };
  render();
  let outcome;
  let releaseCheck;
  try {
    if (!PAGE_BUILD) throw new Error('this window has no build to compare.');
    const [res, releaseResult] = await Promise.all([
      fetch('/api/health', { cache: 'no-store' }),
      fetch('/api/updates', { cache: 'no-store' }).then(async r => {
        if (!r.ok) throw Error('The Staffmor release check is unavailable.');
        const data = await r.json();
        if (!['current', 'available', 'unknown', 'failed'].includes(data?.state)) throw Error('The Staffmor release check is unavailable.');
        return data;
      }).catch(() => ({ state: 'failed' })),
    ]);
    releaseCheck = releaseResult;
    const health = res.ok ? await res.json() : null;
    if (!health || health.app !== 'staffmor' || typeof health.build !== 'string' || !health.build) throw new Error('Staffmor on this computer didn’t answer the check.');
    outcome = { state: health.build !== PAGE_BUILD ? 'available' : 'current', release: typeof health.release === 'string' ? health.release : null, build: health.build };
  } catch (e) {
    outcome = { state: 'failed', message: e && e.name === 'TypeError' ? 'Staffmor on this computer isn’t answering.' : e.message };
  }
  if (generation !== updateCheckGeneration) return outcome.state;
  S.releaseCheck = releaseCheck || { state: 'failed' };
  if (outcome.state !== 'failed') {
    S.update = outcome.state === 'available';
    S.hostVersion = { release: outcome.release, build: outcome.build };
  }
  S.updateCheck = { ...outcome, at: new Date().toISOString() };
  const resultState = outcome.state === 'failed' ? 'failed' : outcome.state === 'available' ? 'available' : ['current','available'].includes(S.releaseCheck.state) ? S.releaseCheck.state : 'failed';
  tellApp({ type: 'update-check', state: resultState, running: RELEASE, build: PAGE_BUILD, available: S.releaseCheck.state === 'available' ? S.releaseCheck.latest : outcome.state === 'available' ? outcome.release : null, message: outcome.message || (resultState === 'failed' ? 'Couldn’t verify the installed Staffmor release; try again.' : null) });
  render();
  void readOfficeUpdate();
  return resultState;
}
const OFFICE_UPDATE_BUSY = new Set(['starting', 'downloading', 'approval', 'waiting', 'stopping', 'updating']);
const OFFICE_UPDATE_AWAY = new Set(['waiting', 'stopping', 'updating']);
const OFFICE_UPDATING_MARK = 'staffmor.office-updating';
const OFFICE_UPDATE_SLOW_MS = 3 * 60 * 1000;
const OFFICE_UPDATE_STALL_MS = 25 * 60 * 1000;
const officeUpdate = { data: null, pressing: false, error: '', timer: null, reloaded: false, reading: false, again: false, answeredAt: 0, stoppedFor: null, stoppedAt: 0, last: '', view: '' };
function officeUpdatingMark() {
  try {
    const m = JSON.parse(localStorage.getItem(OFFICE_UPDATING_MARK) || 'null');
    return m && Date.now() - m.at < 2 * 60 * 60 * 1000 ? m : null;
  } catch { return null; }
}
function markOfficeUpdating(id, stopped = false) {
  try {
    if (!id) { if (localStorage.getItem(OFFICE_UPDATING_MARK) !== null) localStorage.removeItem(OFFICE_UPDATING_MARK); return; }
    const m = officeUpdatingMark();
    const same = m?.id === id;
    if (same && (!stopped || m.stoppedAt)) return;
    localStorage.setItem(OFFICE_UPDATING_MARK, JSON.stringify({ id, at: same ? m.at : Date.now(), stoppedAt: stopped ? Date.now() : same ? m.stoppedAt || null : null }));
  } catch {   }
}
const officeUpdateStoppedAt = () => officeUpdatingMark()?.stoppedAt || officeUpdate.stoppedAt || 0;
function officeUpdateQuietFor() {
  if (S.conn === 'ok' || S.conn === 'connecting') return 0;
  const m = officeUpdatingMark();
  if (!m && !OFFICE_UPDATE_AWAY.has(officeUpdate.data?.press?.state)) return 0;
  const since = Math.max(officeUpdate.answeredAt, officeUpdateStoppedAt(), m?.at || 0);
  return since > 0 ? Date.now() - since : 0;
}
const officeUpdateStalled = () => officeUpdateQuietFor() > OFFICE_UPDATE_STALL_MS;
const officeUpdateSlow = () => !officeUpdateStalled() && officeUpdateQuietFor() > OFFICE_UPDATE_SLOW_MS;
function officeUpdating() {
  if (officeUpdateStalled()) return false;
  const p = officeUpdate.data?.press;
  if (p && ['stopping', 'updating'].includes(p.state)) return true;
  return S.conn !== 'ok' && S.conn !== 'connecting' && Boolean(officeUpdatingMark() || OFFICE_UPDATE_AWAY.has(p?.state));
}
const officeUpdateLong = () => { const at = officeUpdateStoppedAt(); return Boolean(at) && Date.now() - at > 60 * 1000; };
const officeUpdateView = () => (officeUpdateStalled() ? 'stalled' : officeUpdating() ? (officeUpdateSlow() ? 'slow' : officeUpdateLong() ? 'long' : 'short') : '');
function renderOfficeUpdating() {
  if (officeUpdateSlow()) {
    return h('section', { class: 'recovery office-updating', 'data-office-updating': '', 'data-office-update-slow': '', role: 'status', 'aria-live': 'polite' },
      h('h1', null, 'Updating Staffmor. This is taking longer than usual.'),
      h('p', null, 'Staffmor opens by itself when it’s done. If it doesn’t come back, start Staffmor.'));
  }
  return h('section', { class: 'recovery office-updating', 'data-office-updating': '', role: 'status', 'aria-live': 'polite' }, h('h1', null, officeUpdateLong() ? 'Updating Staffmor. This can take a few minutes.' : 'Updating Staffmor, back in about a minute'));
}
async function readOfficeUpdate() {
  if (officeUpdate.reading) { officeUpdate.again = true; return; }
  officeUpdate.reading = true;
  clearTimeout(officeUpdate.timer);
  officeUpdate.timer = null;
  let next = document.hidden ? 60000 : 5000;
  try {
    const r = await fetch('/api/updates/status', { cache: 'no-store' });
    if (r.ok) {
      const d = await r.json();
      officeUpdate.answeredAt = Date.now();
      const text = JSON.stringify(d), changed = text !== officeUpdate.last;
      officeUpdate.last = text;
      officeUpdate.data = d;
      const wasAway = S.conn !== 'ok' && S.conn !== 'connecting';
      if (wasAway) await checkOffice({ waiting: true });
      if (d.release && ['current', 'available', 'unknown'].includes(d.release.state)) S.releaseCheck = d.release;
      const p = d.press;
      if (p && OFFICE_UPDATE_BUSY.has(p.state)) {
        next = 1000;
        if (OFFICE_UPDATE_AWAY.has(p.state)) {
          if (officeUpdatingMark()?.id !== p.id) { saveDrafts(); saveSetup(); }
          const stopped = ['stopping', 'updating'].includes(p.state);
          if (stopped && officeUpdate.stoppedFor !== p.id) { officeUpdate.stoppedFor = p.id; officeUpdate.stoppedAt = Date.now(); }
          markOfficeUpdating(p.id, stopped);
        }
      } else {
        if (officeUpdatingMark()) markOfficeUpdating(null);
        if (p && p.state === 'updated' && !p.seen && !officeUpdate.reloaded) {
          const health = await fetch('/api/health', { cache: 'no-store' }).then(x => x.json()).catch(() => null);
          if (health?.build && PAGE_BUILD && health.build !== PAGE_BUILD) {
            officeUpdate.reloaded = true;
            if (safeUpdate()) return;
            S.update = true;
          }
        }
      }
      const view = officeUpdateView();
      if (changed || wasAway || view !== officeUpdate.view) { officeUpdate.view = view; render(); }
    } else if (r.status === 401 || r.status === 403) { officeUpdate.data = null; next = 30 * 60 * 1000; }
  } catch {
    if (officeUpdatingMark() || OFFICE_UPDATE_BUSY.has(officeUpdate.data?.press?.state)) {
      next = officeUpdateStalled() ? 5000 : 1000;
      const view = officeUpdateView();
      if (view !== officeUpdate.view) { officeUpdate.view = view; render(); }
    }
  } finally {
    officeUpdate.reading = false;
    if (!officeUpdate.reloaded || S.update) {
      clearTimeout(officeUpdate.timer);
      officeUpdate.timer = setTimeout(readOfficeUpdate, officeUpdate.again ? 0 : next);
    }
    officeUpdate.again = false;
  }
}
async function officeUpdatePost(path, body = {}) {
  const r = await fetch(path, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => null);
  if (r.ok && d) officeUpdate.data = d;
  else officeUpdate.error = d?.error?.message || 'The update could not start. Try again.';
}
async function pressUpdate() {
  if (officeUpdate.pressing) return;
  officeUpdate.error = '';
  if (![saveDrafts(), saveSetup()].every(Boolean)) {
    officeUpdate.error = 'Not updated: your unsent text couldn’t be saved, so nothing was changed.';
    return render();
  }
  officeUpdate.pressing = true;
  render();
  try { await officeUpdatePost('/api/updates/apply', { release: officeUpdate.data?.release?.latest || S.releaseCheck?.latest || null }); }
  catch { officeUpdate.error = 'Staffmor on this computer isn’t answering. Try again.'; }
  officeUpdate.pressing = false;
  render();
  void readOfficeUpdate();
}
async function officeUpdateNow() {
  officeUpdate.error = '';
  if (![saveDrafts(), saveSetup()].every(Boolean)) {
    officeUpdate.error = 'Not updated yet: your unsent text couldn’t be saved.';
    return render();
  }
  try { await officeUpdatePost('/api/updates/now'); } catch { officeUpdate.error = 'Staffmor on this computer isn’t answering. Try again.'; }
  render();
  void readOfficeUpdate();
}
async function officeUpdateSeen() {
  try { await officeUpdatePost('/api/updates/seen'); } catch {   }
  officeUpdate.error = '';
  render();
}
function officeUpdateNotice() {
  const d = officeUpdate.data;
  if (!d || (!d.notice && !officeUpdate.error)) return null;
  const p = d.press;
  const box = (state, ...kids) => h('section', { class: 'office-update-notice', 'data-office-update': state, role: 'status', 'aria-label': 'Staffmor update' }, ...kids);
  const button = (label) => h('button', { type: 'button', class: 'btn primary', id: 'office-update', disabled: officeUpdate.pressing ? '' : null, onclick: pressUpdate }, officeUpdate.pressing ? 'Starting the update…' : label);
  const error = officeUpdate.error && h('p', { class: 'hint', role: 'alert' }, officeUpdate.error);
  if (p && p.state === 'waiting') {
    return box('waiting', h('h2', null, 'Waiting for ' + p.agents + (p.agents === 1 ? ' agent' : ' agents') + ' to finish'), h('p', null, 'Staffmor updates as soon as they are done.'), error,
      h('button', { type: 'button', class: 'btn primary', id: 'office-update-now', onclick: officeUpdateNow }, 'Update now'));
  }
  if (p && OFFICE_UPDATE_BUSY.has(p.state)) {
    return box(p.state, h('h2', null, 'Updating Staffmor'), h('p', null, p.state === 'approval' ? 'Approve the download in your Staffmor account. The update goes on by itself once you do.' : 'Getting the new version ready. Your office keeps working meanwhile.'),
      p.url ? h('a', { class: 'btn primary', href: p.url, target: '_blank', rel: 'noopener noreferrer' }, 'Approve the download') : null);
  }
  if (p && !p.seen && p.line) {
    return box(p.state, h('p', null, p.line), error, h('div', { class: 'btn-row' }, p.state === 'failed' && d.canUpdate ? button('Try again') : null, h('button', { type: 'button', class: 'btn quiet', id: 'office-update-ok', onclick: officeUpdateSeen }, 'OK')));
  }
  if (d.release?.state === 'available') {
    return box('available', h('h2', null, 'Update available'),
      h('p', { title: d.release.latest }, 'A newer Staffmor is ready. Your work and settings come along; if it can’t open, Staffmor puts everything back.'),
      error, d.canUpdate ? button('Update') : d.manual ? officeUpdateWindowsSteps(d.manual) : h('p', { class: 'hint' }, 'In your existing Staffmor coordinator chat, say: “Update this existing Staffmor office, reopen it, and continue its saved work.” Keep this office and its original request.'));
  }
  return error ? box('error', error) : null;
}
function officeUpdateWindowsSteps(m) {
  const row = (label, text, id) => h('div', { class: 'office-update-command' }, h('h3', null, label), h('pre', null, h('code', { id }, text)), h('button', { type: 'button', class: 'btn quiet', onclick: copyText(text, 'Copied') }, 'Copy'));
  return h('div', { class: 'office-update-windows', 'data-office-update-windows': '' },
    h('p', null, 'To update on Windows, close the Start Staffmor window (that stops Staffmor), then paste one of these and press Enter. Staffmor opens again by itself when it’s done.'),
    row('Command Prompt', m.cmd, 'office-update-cmd'), row('PowerShell', m.powershell, 'office-update-powershell'));
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) void readOfficeUpdate(); });
window.addEventListener('storage', (e) => {
  if (e.key !== OFFICE_UPDATING_MARK) return;
  const read = (v) => { try { const m = JSON.parse(v || 'null'); return (m?.id ?? '') + ' ' + (m?.stoppedAt ?? ''); } catch { return ''; } };
  if (read(e.oldValue) === read(e.newValue)) return;
  render();
  void readOfficeUpdate();
});
setTimeout(() => { void readOfficeUpdate(); }, 1500);
function updateNow() {
  if (safeUpdate()) return;
  S.updateCheck = { ...(S.updateCheck || {}), state: 'available', unsaved: true };
  tellApp({ type: 'update-held', running: RELEASE, message: 'Your unsent text couldn’t be saved, so this window stayed as it is.' });
  render();
}
function releaseStatusText(c, release, available) {
  return c && c.state === 'checking'
    ? 'Checking this computer and the latest Staffmor release…'
    : c && c.unsaved
      ? 'Not updated: your unsent text couldn’t be saved, so this window stayed as it is with your text.'
      : c && c.state === 'failed'
        ? 'Couldn’t check: ' + c.message
        : available
          ? 'Interface update available from this host' + (c && c.release && c.release !== RELEASE ? ': version ' + c.release : '') + '.'
          : c && c.state === 'current'
            ? release?.state === 'current'
              ? 'Staffmor is up to date. Checked at ' + when(c.at) + '.'
              : release?.state === 'available'
                ? 'A newer Staffmor release is available: ' + release.latest + '.'
                : release?.state === 'unknown'
                  ? 'The current Staffmor release was checked, but this installed copy’s release could not be verified. An update may be needed.'
                  : 'This interface matches this computer. Couldn’t check for a newer Staffmor release; try again.'
            : null;
}
function renderVersion({home=false}={}) {
  const c = S.updateCheck;
  const release = S.releaseCheck;
  const available = Boolean(S.update || (c && c.state === 'available'));
  const status = releaseStatusText(c, release, available);
  return h(
    'div',
    { class: 'version-check'+(home?' home-update-controls':''), ...(home?{'data-update-controls':'','data-update-state':c?.state||(available?'available':'idle')}: {}) },
    h('p', { class: 'version-now' }, 'Interface ' + coreBuildLine() + ' · running', PAGE_BUILD ? h('span', { class: 'hint' }, ' · build ' + PAGE_BUILD.slice(0, 8)) : null),
    h('p', { class: 'version-host' }, 'Host last reported on this computer', S.hostVersion?.build ? h('span', { class: 'hint' }, ' · build ' + S.hostVersion.build.slice(0, 8)) : null),
    h(
      'div',
      { class: 'btn-row' },
      h('button', { class: 'btn quiet', type: 'button', id: 'check-updates', disabled: c && c.state === 'checking' ? '' : null, onclick:home&&available?updateNow:checkForUpdates }, home&&available?'Refresh interface':'Check for updates'),
      !home&&available && h('button', { class: 'btn primary', type: 'button', id: 'update-now', onclick: updateNow }, 'Refresh interface'),
    ),
    (status||home) && h('p', { class: 'version-status', role: 'status' }, status||'Updates have not been checked yet.'),
    release && ['available','unknown'].includes(release.state) && (release.state === 'available' && officeUpdate.data?.canUpdate ? h('button', { class: 'btn primary', type: 'button', id: 'office-update-settings', disabled: officeUpdate.pressing ? '' : null, onclick: pressUpdate }, 'Update') : h('p', { class: 'hint' }, 'In your existing Staffmor coordinator chat, say: “Update this existing Staffmor office, reopen it, and continue its saved work.” Keep this office and its original request.')),
  );
}
document.addEventListener('staffmor:check-for-updates', () => {
  if(S.org)go(homeHref()+'/settings');
  checkForUpdates();
});
document.addEventListener('staffmor:update-now', updateNow);
function announceUpdate() {
  let from = null;
  try {
    from = sessionStorage.getItem('staffmor.updated-from');
    sessionStorage.removeItem('staffmor.updated-from');
  } catch {
    return;
  }
  const t = statusToastDecision({ kind: 'updated', text: 'Updated: interface ' + coreBuildLine() + ' is now running.' });
  if (t.show && from && from !== (PAGE_BUILD || 'unknown')) toast(t.text);
}

function ownerNotice() {
  if (S.conn !== 'ok' || S.owner !== false) return null;
  return h(
    'div',
    { class: 'notice info owner-notice', role: 'status' },
    h('strong', null, 'This window can’t make changes for you. '),
    S.ownerProblem || 'Double-click “Start Staffmor” in your office folder. It opens a window that can.',
  );
}

function connectionNotice() {
  const o = S.office || {};
  if (S.conn === 'down') {
    const notice = createRecoveryNotice(
      {
        connection: !REMOTE_PAGE ? 'runtime-stopped' : navigator.onLine === false ? 'offline' : 'desktop-offline',
        folderName: o.dir ? o.dir.split(/[\\/]/).filter(Boolean).pop() : null,
        diagnostics: REMOTE_PAGE ? 'Address: ' + location.origin : o.dir ? 'Office folder: ' + o.dir + '\nAddress: ' + location.origin : null,
        draftSaved: hasSavedDrafts(),
        artBase: '/art/',
      },
      { retry: retryNow },
    );
    const fallback=notice.querySelector('.pwa-mascot'),portrait=reactionPortrait('offline'),image=portrait?.querySelector('img');
    image?.addEventListener('load',()=>{
      if(notice.isConnected&&S.conn==='down'&&image.naturalWidth>0)fallback?.replaceWith(portrait);
    },{once:true});
    return notice;
  }
  if (S.conn === 'ok' && S.update) {
    const draftSafe = allTextSafe();
    const notice = createRecoveryNotice({ updateReady: true, draftSafe, artBase: '/art/' }, { update: safeUpdate });
    if (!draftSafe) notice.append(h('button', { class: 'pwa-button pwa-secondary', type: 'button', id: 'update-retry', onclick: safeUpdate }, 'Save my text and update'));
    return notice;
  }
  return null;
}

function renderRecovery({ updateDidntFinish = false } = {}) {
  const o = S.office || {};
  const unfinished = updateDidntFinish && h('p', { class: 'office-update-unfinished', 'data-office-update-stalled': '' }, h('strong', null, 'The update didn’t finish. Start Staffmor to finish it.'));
  const name = o.name ? h('strong', null, o.name) : 'Your office';
  const saved = hasSavedDrafts() && h('p', { class: 'hint' }, 'Your unsent text is saved in this window.');
  const copy = o.dir && !REMOTE_PAGE && h('button', { class: 'btn quiet', type: 'button', onclick: copyText(o.dir, 'Folder path copied') }, 'Copy folder path');
  let title;
  let body;
  let extra = null;
  if (S.conn === 'other-office') {
    title = 'A different Staffmor office is open at this address';
    body = [
      h('p', null, 'This window belongs to ', name, officeFolder() ? [' (', officeFolder(), ')'] : '', '. Another office is running at this address right now, so nothing from this window goes to it.'),
      h('p', null, 'To get back: stop the other office', S.found && S.found.dir ? [' (', h('code', null, S.found.dir), ')'] : '', ' by closing its Start Staffmor window, then double-click Start Staffmor in ', o.dir ? 'the folder above' : 'your office folder', '. This window reconnects by itself.'),
    ];
    extra = h('button', { class: 'btn quiet', type: 'button', onclick: () => {
      rememberOffice({ workspaceId: S.found.workspaceId, dir: S.found.dir, orgId: null, name: null });
      location.replace('/');
    } }, 'Use the other office in this window instead');
  } else if (S.conn === 'sign-in') {
    title = 'Sign in on this device';
    body = [
      h('p', null, 'On the computer where your office runs, open Settings → Apps & devices → Open on another device.'),
      h('p', null, 'Open that link here. It works once, within ten minutes, and this device stays signed in.'),
      macDownload(),
    ];
  } else if (S.conn === 'other-program') {
    title = "Something else is using this office's address";
    body = [
      h('p', null, 'Another program on this computer is answering at ', h('code', null, location.origin), ', so Staffmor cannot open here.'),
      h('p', null, 'Close that program, then double-click Start Staffmor in ', officeFolder() || 'your office folder', '. This window reconnects by itself.'),
    ];
  } else if (REMOTE_PAGE) {
    title = navigator.onLine === false ? 'This device is offline' : "Your computer can't be reached";
    body = [
      unfinished,
      h('p', null, name, ' and its history are safe on the computer Staffmor runs on. When it is on, online and running Staffmor, this page reconnects by itself.'),
    ];
  } else {
    title = "Staffmor isn't running";
    body = [
      unfinished,
      h('p', null, name, ' and its history are safe on this computer. Start Staffmor and this window reconnects by itself.'),
      h('p', { class: 'step' }, 'Double-click ', h('strong', null, 'Start Staffmor'), ' in ', officeFolder() || 'your Staffmor office folder', '.'),
    ];
  }
  return h(
    'section',
    { class: 'recovery', 'aria-labelledby': 'recovery-head' },
    pose('listen', ''),
    h('div', null, h('h1', { id: 'recovery-head' }, title), body, saved, h('div', { class: 'btn-row' }, tryNow('Try again now'), copy, extra)),
  );
}


const officeSpeed=createOfficeSpeed();officeSpeed.start();
let speedOwnerConfirmed=false;
const speedReport=createSpeedReport({meter:officeSpeed,navigationAllowed:()=>speedOwnerConfirmed,url:()=>S.owner===true&&S.org?.org?.id?'/api/orgs/'+encodeURIComponent(S.org.org.id)+'/speed':null});
setInterval(()=>speedReport.send({pressed:true}),SPEED_SEND_MS);
document.addEventListener('visibilitychange',()=>{if(document.hidden)speedReport.send();else speedReport.woke();});
window.addEventListener('pagehide',()=>speedReport.send());
window.addEventListener('online',()=>speedReport.woke());
async function api(method, url, body, {media=false,signal=null,current=()=>true,timeoutMs=null,priority=null}={}) {
  const speedCall=officeSpeed.began(method,url);
  const effectiveTimeoutMs = timeoutMs != null ? timeoutMs : (media ? 30000 : (method === 'GET' || method === 'HEAD') ? 15000 : 0);
  const { signal: reqSignal, cleanup: cleanupTimeout } = timeoutSignal(effectiveTimeoutMs, signal);
  const fetchOpts = {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...(reqSignal ? { signal: reqSignal } : {}),
    ...(priority ? { priority } : {}),
  };
  try {
  let res;
  try {
    let corePromise = null;
    if (core && !media) {
      try { corePromise = core.take(method, url) || (method === 'POST' && core.send(url, body)) || null; } catch { corePromise = null; }
    }
    res = await (corePromise ? Promise.resolve(corePromise).catch(() => fetch(url, fetchOpts)) : fetch(url, fetchOpts));
  } catch (err) {
    if (media && (reqSignal?.aborted || err?.name === 'AbortError' || err?.name === 'TimeoutError')) {
      const e = new Error(signal?.aborted ? 'Upload cancelled. Your draft is kept.' : 'The office has not confirmed this upload yet. Retry the same file or remove it from this draft.');
      e.code = signal?.aborted ? 'UPLOAD_CANCELLED' : 'UPLOAD_UNCONFIRMED';
      throw e;
    }
    if(current())noteOffline();
    const e = new Error("Staffmor didn't answer; it may not be running on this computer.");
    e.code = 'OFFLINE';
    throw e;
  }
  let data = null;
  try {
    data = await res.json();
  } catch (err) {
    if (media && (reqSignal?.aborted || err?.name === 'AbortError' || err?.name === 'TimeoutError')) {
      const e = new Error(signal?.aborted ? 'Upload cancelled. Your draft is kept.' : 'The office has not confirmed this upload yet. Retry the same file or remove it from this draft.');
      e.code = signal?.aborted ? 'UPLOAD_CANCELLED' : 'UPLOAD_UNCONFIRMED';
      throw e;
    }
  }
  if (!res.ok) {
    const e = new Error((data && data.error && data.error.message) || 'The request failed (' + res.status + ').');
    e.code = data && data.error && data.error.code;
    e.status = res.status;
    if (e.code === 'OWNER_ONLY'&&current()) { S.owner = false; void clearSavedOffice(); }
    throw e;
  }
  if(url==='/api/owner'||url==='/api/owner/session')speedOwnerConfirmed=data?.owner===true;
  speedReport.successfulCall();
  return data;
  } finally {officeSpeed.ended(speedCall);cleanupTimeout();}
}

const orgPath = () => '/api/orgs/' + encodeURIComponent(S.org.org.id);
async function refreshOrg(shouldApply=()=>true) {
  const id = S.org.org.id;
  const org = await api('GET', orgPath(),undefined,{current:shouldApply});
  if (shouldApply() && S.org && S.org.org.id === id) {S.org = org;void loadMediaCapability();}
}

export function legacyChannelLink(hash){
  const raw = String(hash || '');
  const clean = raw.replace(/^[#?]+\/?/, '');
  if (!/(?:^|&)channel=/.test(clean)) return null;
  const params = new URLSearchParams(clean);
  const channelId = params.get('channel');
  if (!channelId || !/^[A-Za-z0-9_-]+$/.test(channelId)) return null;
  const validId = (v) => (v && /^(?:msg|oit)_[a-z0-9]+$/i.test(v) ? v : null);
  const threadId = validId(params.get('thread'));
  return { channelId, messageId: validId(params.get('message')), ...(threadId ? { threadId } : {}) };
}
function legacyChannelHash(orgId,link){
  if (link.threadId) return '#/org/'+encodeURIComponent(orgId)+'/channel/'+encodeURIComponent(link.channelId)+'/thread/'+encodeURIComponent(link.threadId)+(link.messageId?'/'+encodeURIComponent(link.messageId):'');
  return '#/org/'+encodeURIComponent(orgId)+'/channel/'+encodeURIComponent(link.channelId)+(link.messageId?'/'+encodeURIComponent(link.messageId):'');
}
function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return '';
    }
  });
  if (parts[0] === 'new' && parts[1]) return { view: 'new', templateId: parts[1] };
  if (parts[0] === 'tasks') return { view: 'foryou' };
  if (parts[0] === 'org' && parts[1]) {
    const orgId = parts[1];
    if (parts[2] === 'tasks') return { view: 'foryou', orgId };
    if (parts[2] === 'seat' && parts[3]) return { view: 'seat', orgId, seatId: parts[3] };
    if (parts[2] === 'channel' && parts[3]) return { view: 'channel', orgId, channelId: parts[3], messageId: ['thread','task'].includes(parts[4]) ? null : parts[4] || null, threadId: parts[4] === 'thread' ? parts[5] || null : null, threadMessageId: parts[4] === 'thread' ? parts[6] || null : null, selectedTaskId:parts[4]==='task'?parts[5]||null:null };
    if (parts[2] === 'direct' && parts[3]) return { view: 'direct', orgId, seatId: parts[3] };
    if (['devices','settings','setup'].includes(parts[2])) return {view:parts[2],orgId};
    if (parts[2] === 'inbox') return { view: 'inbox', orgId, requestId: parts[3] || null };
    if (parts[2] === 'team') return { view: 'team', orgId, teamSection: ['overview','work','resources','insights'].includes(parts[3]) ? parts[3] : 'overview', additionId: parts[3] === 'add' && parts[4] ? parts[4] : null };
    return { view: 'overview', orgId };
  }
  return { view: 'home' };
}

function withViewTransition(fn, focusAfter) {
  if (typeof document.startViewTransition !== 'function' || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    fn();
    if (typeof focusAfter === 'function') focusAfter();
    return null;
  }
  try {
    const vt = document.startViewTransition(() => fn());
    if (typeof focusAfter === 'function') vt.finished.finally(() => focusAfter());
    return vt;
  } catch {
    fn();
    if (typeof focusAfter === 'function') focusAfter();
    return null;
  }
}

let explicitDirectEntry=null;
let officeLaunchOrgId=null;
function go(hash,{latestDirect=false}={}) {
  if(latestDirect)explicitDirectEntry={hash,orgId:S.org?.org.id};
  if (location.hash === hash) route();
  else location.hash = hash;
}

let routeTicket = 0;
let navigationEntry=null;
const navigationPlaces=new Map();
function leaveNavigationPlace(){
 if(!navigationEntry||!S.org||navigationEntry.orgId!==S.org.org.id)return;
 const input=document.querySelector('.office-composer-input');
 const draftKey=S.route.view==='channel'?composerDraftKey(S.route.channelId):input?.id;
 const selection=input?{id:input.id,key:draftKey,text:input.value,caret:[input.selectionStart,input.selectionEnd,input.selectionDirection]}:null;
 if(selection)draftSelections.set(navigationEntry.scope+':'+draftKey,selection);
 navigationPlaces.set(navigationEntry.id,{scope:navigationEntry.scope,pane:capturePane(),feed:captureFeed(),thread:captureThread(),input:selection,focus:document.activeElement?.id||null});
}
function enterNavigationPlace(r){
 const scope=officeTag()+':'+r.orgId+':'+ownerMemberId()+':'+String(S.owner);
 const old=history.state?.staffmorNavigation;
 const entry=old?.scope===scope&&old.hash===location.hash&&typeof old.id==='string'?old:{id:newKey(),scope,hash:location.hash,orgId:r.orgId};
 if(pendingThreadReturn&&r.threadId===pendingThreadReturn.rootId&&r.channelId===pendingThreadReturn.channelId&&r.orgId===pendingThreadReturn.orgId)entry.threadReturn=pendingThreadReturn;
 pendingThreadReturn=null;
 history.replaceState({...history.state,staffmorNavigation:entry},'',location.href);
 navigationEntry=entry;
 const saved=navigationPlaces.get(entry.id);
 r.place=saved?.scope===scope?saved:null;
}


function restoreNavigationPlace(r){
 if(r.place){
    if(!r.userInteracted){restorePane(r.place.pane);if(!r.latestDirect)restoreFeed(r.place.feed);restoreThread(r.place.thread);}
    const input=r.place.input&&document.getElementById(r.place.input.id);
    if(input&&!r.userInteracted){const newest=draftSelections.get(navigationEntry.scope+':'+r.place.input.key);const selection=newest?.text===input.value?newest:r.place.input.text===input.value?r.place.input:null;if(selection&&typeof input.setSelectionRange==='function')input.setSelectionRange(...selection.caret);}
    if(!r.userInteracted)focusText(document.getElementById(r.place.focus),{preventScroll:true});
 }else if(S.focusDestination){document.getElementById('global-page-title')?.focus({preventScroll:true});}
 if(!r.place&&!r.userInteracted&&r.view==='channel'){
    const saved=draftSelections.get(navigationEntry.scope+':'+composerDraftKey(r.channelId));
    const input=saved&&document.getElementById(saved.id);
    if(input&&saved.text===input.value&&typeof input.setSelectionRange==='function')input.setSelectionRange(...saved.caret);
 }
 if(r.threadId&&r.threadFocus){document.getElementById('thread-heading')?.focus({preventScroll:true});r.threadFocus=false;}
 if(pendingThreadCloseFocus&&pendingThreadCloseFocus.orgId===r.orgId&&pendingThreadCloseFocus.channelId===r.channelId&&!r.threadId){
    (document.getElementById(pendingThreadCloseFocus.openerId)||document.getElementById('conversation-heading-'+r.channelId))?.focus({preventScroll:true});pendingThreadCloseFocus=null;
 }
}

async function route() {
  if(corner&&!corner.navigate(route))return;
  drawerMotion?.abort();
  threadBackMotion?.abort();
  threadBackRenderPending = false;
  const ticket = ++routeTicket;
  leaveNavigationPlace();
  if (S.org && S.route.view === 'channel') {
    const place = captureFeed();
    if (place) keepReadingPlace(S.route.channelId,place);
  }
  const prevRouteKey = S.route ? `${S.route.view}:${S.route.channelId || ''}:${S.route.threadId || ''}` : '';
  let loadedOk = false;
  if (location.hash.startsWith('#owner=')) await signInFromLink();
  captureClaimAppHash();
  { const legacy=legacyChannelLink(location.hash), org=legacy&&(S.office?.orgId||S.org?.org.id); if(org) return location.replace(legacyChannelHash(org,legacy)); }
  { const qleg=legacyChannelLink(location.search), org=qleg&&(S.office?.orgId||S.org?.org.id); if(org) return location.replace(legacyChannelHash(org,qleg)); }
  const r = parseRoute();
  const launchOrgId = r.view === 'home' && !location.hash && !bootDone && S.office && S.office.orgId, launchHint = launchOrgId ? savedOfficeHintKey(officeTag(), launchOrgId) : null;
  if (launchHint && local.get(launchHint)) {
    officeLaunchOrgId = launchOrgId;
    return location.replace('#/org/' + encodeURIComponent(launchOrgId));
  }
  let officeLaunch=officeLaunchOrgId===r.orgId&&location.hash==='#/org/'+encodeURIComponent(r.orgId);
  officeLaunchOrgId=null;
  const enterLaunchOffice=()=>{if(!officeLaunch)return;officeLaunch=false;const room=officeFeedRoom();if(room){r.view='channel';r.channelId=room.id;history.replaceState(history.state,'',chatHref(room.id));}};
  r.latestDirect=Boolean(explicitDirectEntry&&explicitDirectEntry.hash===location.hash&&explicitDirectEntry.orgId===r.orgId&&r.view==='channel'&&!r.messageId&&!r.threadId);explicitDirectEntry=null;
  const previousRoute = S.route;
  S.route = r;
  S.teamOpen = false;
  if (typeof releaseControlPress === 'function') releaseControlPress(false);
  const savedDraw = paintSavedOffice(r);
  if (!bootDone) { await Promise.race([savedDraw, new Promise((resolve) => setTimeout(resolve, 1500))]); if (savedBoot && savedBoot.orgId === r.orgId) coreSync(r.orgId, savedBoot.ownerId); }
  document.body.dataset.navigation='loading';
  threadIdentity = null;
  threadReads.enter(null);
  const current = () => ticket === routeTicket && S.route === r;
  S.error = null;
  S.menuOpen = false;
  S.addingChannel = false;
  if (S.pinned && !(r.view === 'channel' && r.channelId === S.pinned.channelId && r.messageId === S.pinned.messageId)) S.pinned = null;
  if (S.conn !== 'ok' && (await checkOffice()) !== 'ok') {
    if (officeLaunch && current()) { if (S.org?.org.id === r.orgId) enterLaunchOffice(); else officeLaunchOrgId = r.orgId; }
    return render();
  }
  if (!current()) return;
  try {
    if (S.owner === null || !S.meta) {
      const [ownerRes, metaRes] = await Promise.all([
        S.owner === null ? api('GET', '/api/owner') : null,
        !S.meta ? api('GET', '/api/meta') : null,
      ]);
      if (ownerRes) S.owner = ownerRes.owner;
      if (S.owner === false) void clearSavedOffice();
      if (metaRes) {
        S.meta = metaRes;
        rememberOffice({ dir: S.meta.workspace ? S.meta.workspace.dir : null });
      }
    }
    if (r.view === 'foryou' && !r.orgId) {
      const orgs = (await api('GET', '/api/orgs')).orgs;
      const org = orgs.find((o) => S.office && o.id === S.office.orgId) || (orgs.length === 1 ? orgs[0] : null);
      if (org) return location.replace('#/org/' + encodeURIComponent(org.id) + '/tasks');
      S.route = { view: 'home' }; return render();
    }
    if (r.view === 'home' || r.view === 'new') {
      S.orgs = (await api('GET', '/api/orgs')).orgs;
      S.orgsAt = Date.now();
      const legacy=r.view==='home'?legacyChannelLink(location.hash):null;
      if (legacy) { const org=S.orgs.find((o)=>S.office&&o.id===S.office.orgId)||(S.orgs.length===1?S.orgs[0]:null)||S.orgs.find(o=>(o.channels||[]).some(c=>c.id===legacy.channelId)); if(org) return location.replace(legacyChannelHash(org.id,legacy)); }
      if (r.view === 'home' && !location.hash) {
        const org = S.orgs.find((o) => S.office && o.id === S.office.orgId) || (S.orgs.length === 1 ? S.orgs[0] : null);
        if (org) {
          officeLaunchOrgId=org.id;
          return location.replace('#/org/' + encodeURIComponent(org.id));
        }
      }
    } else {
      if (!S.org || S.org.org.id !== r.orgId) {
        S.org = null;
        S.overview = null;
        S.messages.clear();
        readFailStreak.clear();
        S.handoff = null;
        S.home = null;
        S.homeAt = null;
        S.homeError = null;
        if (lookEditor) lookEditor.editor.cancel();
        const org = await api('GET', '/api/orgs/' + encodeURIComponent(r.orgId));
        if (!current()) return;
        S.org = org;
        enterLaunchOffice();
        void forYouAwayPull(true);
        void pullDmFilters(true);
        observeSnapshotAppearance(org);
        applyLook();
      }
      enterLaunchOffice();
      void loadMediaCapability();
      if (S.owner === true && S.org) ensureUsagePreload(S.org.org.id);
      if (draftsOrg !== S.org.org.id) {
        loadDrafts();
        resumeOutbox();
      }
      if (r.view === 'foryou') {
        const room = officeFeedRoom();
        if (room) { Object.assign(roomFilterFor(room.id), { kind: 'foryou', mine: false, sub: null }); return location.replace(chatHref(room.id)); }
        return location.replace(homeHref());
      }
      if (r.view === 'direct') {
        const { channel } = await api('POST', orgPath() + '/directs', r.seatId === 'staffmor' ? {} : { seatId: r.seatId });
        await refreshOrg();
        S.chats = await api('GET', orgPath() + '/chats');
        S.chatsOrg = S.org.org.id;
        return location.replace(chatHref(channel.id));
      }
      const bookmarked = r.view === 'channel' ? channelById(r.channelId) : null;
      if (bookmarked?.kind === 'room' && bookmarked.name === 'needs-owner' && bookmarked.domain !== 'personal' && !bookmarked.conversation && !r.messageId && !r.threadId)
        return location.replace(homeHref());
      rememberOffice({ orgId: S.org.org.id, name: S.org.org.name });
      if (ownerMemberId()) coreSync(S.org.org.id, ownerMemberId());
      enterNavigationPlace(r);
      threadIdentity = r.view==='channel'&&r.threadId ? {orgId:r.orgId,memberId:ownerMemberId(),channelId:r.channelId,rootId:r.threadId} : null;
      threadReads.enter(threadIdentity);
      r.threadFocus=Boolean(r.threadId&&!r.place);
      const orgChanged = !S.chats || S.chatsOrg !== S.org.org.id;
      if (r.view === 'channel') {
        S.newBelow = 0;
        const key = r.orgId + ':' + r.channelId;
        if(channelById(r.channelId))hydrateReadingPlace(r.channelId);
        const arrivalPage=latestPage(r.channelId);if(arrivalPage&&(previousRoute.view!=='channel'||previousRoute.orgId!==r.orgId||previousRoute.channelId!==r.channelId))resetArrivalWindow(arrivalPage);
        if(r.latestDirect){S.pinned=null;const page=latestPage(r.channelId);if(page){page.minimumSeq=null;page.more=false;}}
        const saved = r.latestDirect?null:readingEntryPlace(r); 
        r.parentFeed = saved || null;
        S.readErrors.delete(key);readFailStreak.delete(key);S.readFailures.delete(key);S.unreadRetry.delete(key);
        S.historyReady.delete(key);
        S.feedEntry = { messageId: r.messageId, saved: (r.place?.feed || !r.messageId) && saved ? saved : null };
        if (r.messageId && !(S.messages.get(r.channelId) || []).some((m) => m.id === r.messageId)) {
          S.pinned = { channelId: r.channelId, messageId: r.messageId, newer: false };
        } else if ((r.place?.feed || !r.messageId) && saved && saved.anchor && /^msg-/.test(saved.anchor.id) && (chronologicalConversation(channelById(r.channelId)) ? !saved.atBottom && !saved.followingDirect : !saved.atTop)) {
          S.pinned = { channelId: r.channelId, messageId: saved.anchor.id.replace(/^msg-/, ''), newer: false };
        }
      }
      freshDrawn = true;
      render();
      restoreNavigationPlace(r);
      await Promise.all([
        threadIdentity ? threadReads.load(threadIdentity) : null,
        r.view === 'channel' ? loadMessages(r.channelId, { entry: true, latest:r.latestDirect, route: r }).then(loaded => {
          if (!loaded || !current()) return;
          loadedOk = true;
          render();
          observeHomeConversation(r,ticket);
          markRead(r.channelId);
        }) : null,
        r.view === 'overview' || r.view === 'channel' || r.view === 'inbox' ? api('GET', orgPath() + '/overview').then((x) => { if (current()) { S.overview=projectConfirmedOwnerCompletions(x); if (r.view === 'overview') render(); } }) : null,
        r.view === 'inbox'||r.view==='channel'&&isNeedsRoom(channelById(r.channelId)) ? loadInbox() : null,
        ['overview','team'].includes(r.view) ? loadCoordination() : null,
        ['overview','team','devices','settings','setup'].includes(r.view) || !S.home || orgChanged ? loadHome() : null,
        r.view === 'team' ? loadAdditions() : null,
        ['team','overview','devices'].includes(r.view) ? loadDevices() : null,
        r.view === 'team' ? loadUsage(S.org.org.id) : null,
        r.view === 'settings' && S.owner===true ? learningCaptureChoice()?.check() : null,
        orgChanged || r.view === 'overview' ? api('GET', orgPath() + '/chats').then((x) => ((S.chats = x), (S.chatsOrg = S.org.org.id))) : null,
        orgChanged || !LOOKS.has(S.org.org.id) ? loadLook(S.org.org.id) : null,
        orgChanged ? loadActivity() : null,
      ]);
    }
    loadedOk = true;
  } catch (e) {
    if (!current()) return;
    const homeBoot = r.view === 'home' && !S.orgsAt, orgBoot = r.view !== 'home' && r.view !== 'new' && (!S.org || savedBoot || !bootDone);
    if (transientBootFailure(e) && (homeBoot || orgBoot)) {
      S.reconnecting = true;
      if (officeLaunch) officeLaunchOrgId = r.orgId;
      scheduleBootRetry();
      const savedOrgId = homeBoot && !location.hash && S.office?.orgId, hintKey = savedOrgId ? savedOfficeHintKey(officeTag(), savedOrgId) : null;
      if (hintKey && local.get(hintKey)) {
        officeLaunchOrgId = savedOrgId;
        return location.replace('#/org/' + encodeURIComponent(savedOrgId));
      }
      return render();
    }
    S.error = e.message;
  }
  if (!current()) return;
  if (S.reconnecting) S.savedStale = false;
  S.reconnecting = false; bootTries = 0; clearTimeout(bootRetry); bootRetry = null; bootDone ||= !S.error;
  if (bootDone && r.view === 'channel' && coreAfterDraw) coreAfterDraw();
  if (r.view === 'channel') {
    if(!r.userInteracted)await openAround(r.channelId, r.messageId);
    if(!current())return;
    if(r.messageId&&!r.userInteracted&&openLinkedMessage(r))return;
  }
  if(!current())return;
  const nextRouteKey = `${r.view}:${r.channelId || ''}:${r.threadId || ''}`;
  const runRouteDraw = () => {
    render();
    restoreNavigationPlace(r);
    scrollThreadTarget(r);
  };
  const routeFocusAfter = () => {
    if (r.view === 'channel' && !r.threadId && (!document.activeElement || document.activeElement === document.body)) {
      document.getElementById('conversation-heading-' + r.channelId)?.focus({ preventScroll: true });
    } else if (r.view !== 'channel' && (!document.activeElement || document.activeElement === document.body)) {
      (document.getElementById('global-page-title') || document.getElementById('owner-workspace-heading'))?.focus({ preventScroll: true });
    }
  };
  if (bootDone && prevRouteKey && nextRouteKey !== prevRouteKey && !r.userInteracted) {
    withViewTransition(runRouteDraw, routeFocusAfter);
  } else {
    runRouteDraw();
  }
  S.focusDestination=false;
  document.body.dataset.navigation='ready';
  S.savedStale = false;
  savedBoot = null;
  if (!S.error) void saveSavedOffice();
  window.scrollTo(0, 0);
  maybeResumePendingAppClaim();
  if(r.view==='inbox'&&r.requestId){
    const original=originalInboxRequest(S.inbox,r.requestId);
    if(original){S.inboxView='pending';render();const card=document.querySelector('[data-inbox-request="'+CSS.escape(r.requestId)+'"]');card?.scrollIntoView({block:'center'});focusText(document.getElementById('answer-'+original.itemId)||card,{preventScroll:true});}
  }
  if (r.view === 'channel') {
    const c = S.org && channelById(r.channelId);
    if (c && isNeedsRoom(c)) showTarget(r.messageId);
    if (loadedOk) markRead(r.channelId);
    loadPreview(r.channelId, true);
  }
  if (r.view === 'team' && r.additionId && S.autoFinished !== r.additionId) {
    S.autoFinished = r.additionId;
    history.replaceState(null, '', '#/org/' + encodeURIComponent(r.orgId) + '/team');
    finishAddition(r.additionId, { returning: true });
  }
}

const foregroundReadReceipts=new Map(),foregroundFloorLoads=new Set(),foregroundFloorRetryAt=new Map();
const ownerCompletionProjection=createOwnerCompletionProjection(()=>S.owner===true&&S.org?JSON.stringify([officeTag(),S.org.org.id,ownerMemberId()]):null);
let overviewReadAt=0;
const projectConfirmedOwnerCompletions=value=>{if(value&&value!==S.overview)overviewReadAt=Date.now();return applyOwnerItemDecisions(ownerCompletionProjection.apply(value));};
let restoredReadFloorScope=null;
function readFloorScope(){return S.owner===true&&S.org&&ownerMemberId()?JSON.stringify([officeTag(),S.org.org.id,ownerMemberId()]):null;}
function restoreReadFloors(){const scope=readFloorScope();if(!scope||scope===restoredReadFloorScope)return;restoredReadFloorScope=scope;const orgId=S.org.org.id,memberId=ownerMemberId(),saved=local.get('staffmor:read-floors:'+scope);if(Array.isArray(saved))for(const v of saved.slice(0,100)){const r=checkedForegroundReadReceipt(v,v?.channelId);if(r)retainForegroundReadReceipt(foregroundReadReceipts,orgId+':'+memberId+':'+r.channelId,r);}}
function persistReadFloor(orgId,memberId){if(S.org?.org.id!==orgId||ownerMemberId()!==memberId)return;const prefix=orgId+':'+memberId+':';local.set('staffmor:read-floors:'+readFloorScope(),[...foregroundReadReceipts].filter(([k])=>k.startsWith(prefix)).slice(-100).map(([,v])=>v));}
function projectReadFloor(row){
 const orgId=S.org?.org.id,memberId=ownerMemberId(),receipt=foregroundReadReceipts.get(orgId+':'+memberId+':'+row.channelId);if(!receipt)return;
 Object.assign(row,projectForegroundReadReceipt(row,receipt));if(!row.unreadCountUnconfirmed)return;
 const key=JSON.stringify([orgId,memberId,row.channelId,receipt.lastReadSeq,row.lastSeq||row.last?.seq||row.throughSeq]);if(foregroundFloorLoads.has(key)||(foregroundFloorRetryAt.get(key)||0)>Date.now())return;foregroundFloorLoads.add(key);const path=orgPath();
 queueMicrotask(async()=>{try{const value=await api('GET',path+'/channels/'+encodeURIComponent(row.channelId)+'/messages?limit=1');if(S.org?.org.id!==orgId||ownerMemberId()!==memberId)return;const checked=checkedForegroundReadReceipt({...value.readBoundary,channelId:row.channelId},row.channelId);if(!checked||checked.lastReadSeq<receipt.lastReadSeq)return;retainForegroundReadReceipt(foregroundReadReceipts,orgId+':'+memberId+':'+row.channelId,checked);persistReadFloor(orgId,memberId);render();}catch{foregroundFloorRetryAt.set(key,Date.now()+5000);if(foregroundFloorRetryAt.size>100)foregroundFloorRetryAt.delete(foregroundFloorRetryAt.keys().next().value); }finally{foregroundFloorLoads.delete(key);}});
}

const chatRows = () => {
 restoreReadFloors();
 const rows=S.chats ? [...S.chats.pinned, ...S.chats.others, ...(S.chats.team || []), ...(S.chats.staffmor ? [S.chats.staffmor] : []), ...(S.chats.team || []).flatMap((t) => t.conversations || []), ...S.chats.pinned.flatMap((t) => t.conversations || []), ...Object.values(S.chats.agentConversations || {}).flat()] : [];
 if(S.chatsOrg===S.org?.org.id)for(const row of rows)projectReadFloor(row);
 return rows;
};
function shownThrough(channelId) {
  if (S.menuOpen || drawerMotion?.previewing || threadBackMotion?.previewing) return 0;
  const feed = miniReact.feed() || document.querySelector('.conversation .feed');
  if (!feed || S.route.channelId !== channelId) return 0;
  const box = feed.getBoundingClientRect();
  const reading = document.querySelector('.office-reading-body')?.getBoundingClientRect() || box;
  const ready = S.historyReady?.get(S.org.org.id + ':' + channelId);
  if (ready) ready.seen ||= new Set();
  let seq = 0;if(ready)ready.presentedNow=new Set();
  for (const el of (miniReact.feed()===feed?miniReact.rows():feed.querySelectorAll('.msg[data-seq]'))) {
    const rect = el.getBoundingClientRect();
    if (displayedRow(rect, box, reading)) {
      const n = Number(el.dataset.seq) || 0;
      seq = Math.max(seq, n);ready?.seen.add(n);ready?.presentedNow.add(n);
    }
  }
  return seq;
}
async function markRead(channelId, {sharedProof=null}={}) {
  if(corner?.state.open)return;
  const selectedChannel=channelById(channelId);
  if(S.route.selectedTaskId&&selectedChannel?.kind==='room'&&!selectedChannel.conversation&&!selectedChannel.private){
    if(document.hidden||S.menuOpen||drawerMotion?.previewing||threadBackMotion?.previewing||!S.org||S.owner===false||S.route.view!=='channel'||S.route.threadId||S.route.channelId!==channelId)return;
    const tasks=conversationTasks.view,window=focusedTaskMessageWindow(tasks.data,{conversationId:channelId,selectedTaskId:S.route.selectedTaskId,sharedOffice:true}),feed=document.querySelector('.conversation .feed');
    if(window.state!=='ready'||!tasks.presentationKey||!feed||feed.dataset.taskReadKey!==tasks.presentationKey||feed.dataset.selectedTaskId!==S.route.selectedTaskId)return;
    const box=feed.getBoundingClientRect(),reading=document.querySelector('.office-reading-body')?.getBoundingClientRect()||box;
    const shown=[...feed.querySelectorAll('.msg[data-seq]')].filter(el=>{const m=window.messages.find(m=>el.id==='msg-'+m.id);return m&&Number(el.dataset.seq)===m.seq&&displayedRow(el.getBoundingClientRect(),box,reading);}).map(el=>el.id.slice(4));
    if(shown.length)await conversationTasks.presented({presentationKey:tasks.presentationKey,conversationId:channelId,taskId:S.route.selectedTaskId,messageIds:shown});
    return;
  }
  if(channelEntries.pending(notificationScope()).some(r=>r.channelId===channelId))return;

  if (document.hidden || S.menuOpen || drawerMotion?.previewing || threadBackMotion?.previewing || !S.org || S.owner === false || S.route.view !== 'channel' || S.route.threadId || S.route.channelId !== channelId || !S.messages.has(channelId)) return;
  const key = S.org.org.id + ':' + channelId;
  const ready = S.historyReady?.get(key);
  if (!ready || ready.route !== S.route || S.readFlights.has(key) || S.readFailures.has(key)) return;
  if(sharedProof&&sharedProof.generation!==String(routeTicket))return;
  if(sharedProof){ready.seen||=new Set();ready.presentedNow=new Set(sharedProof.seqs);sharedProof.seqs.forEach(n=>ready.seen.add(n));}else shownThrough(channelId);
  const page=latestPage(channelId),place=captureFeed();
  if(page){const count=page.count;presentArrivalRows(page,S.messages.get(channelId)||[],ready.presentedNow||new Set(),ownerMemberId());if(count!==page.count){keepReadingPlace(channelId,place);queueMicrotask(render);}
    if((chronologicalConversation(channelById(channelId))?place?.atBottom:place?.atTop)&&!S.pinned&&!S.route.messageId)page.followingLatest=true;}
  const rows = (S.messages.get(channelId) || []).toSorted((a,b)=>(a.seq||0)-(b.seq||0));
  const catchUp=ready.catchUp;
  const revealedCatchUp=catchUp&&ready.presentedNow.has(catchUp.anchorSeq)&&rows.some(m=>m.id===catchUp.anchorId&&m.seq===catchUp.anchorSeq)&&catchUp.through<=ready.boundary?.observedThroughSeq;
  const seq=miniReact.mode==='conversation'?contiguousReadThrough(rows,ready,ownerMemberId()):foregroundReadThrough({foreground:!document.hidden&&!S.menuOpen,channelId,selectedChannelId:S.route.channelId,threadId:S.route.threadId,lastReadSeq:ready.ackedThrough??ready.boundary?.lastReadSeq??0,observedThroughSeq:ready.boundary?.observedThroughSeq})??contiguousReadThrough(rows,ready,ownerMemberId());
  if (seq <= (ready.ackedThrough || ready.boundary?.lastReadSeq || 0) && rows.length) return;
  if (!rows.length && ready.ackedThrough != null) return;
  const orgId = S.org.org.id,memberId=ownerMemberId(),readPath=orgPath();
  const here = () => Boolean(S.org) && S.org.org.id === orgId && ownerMemberId()===memberId && S.route === ready.route && S.historyReady.get(key) === ready;
  const flight = {};
  S.readFlights.set(key, flight);
  render();
  try {
    const receipt = await api('POST', readPath + '/channels/' + encodeURIComponent(channelId) + '/read', { seq });
    const checked=checkedForegroundReadReceipt(receipt,channelId);if(!checked)throw Error('Read response could not be verified.');
    const identity=orgId+':'+memberId+':'+channelId;retainForegroundReadReceipt(foregroundReadReceipts,identity,checked);persistReadFloor(orgId,memberId);
    if(S.org?.org.id!==orgId||ownerMemberId()!==memberId)return;
    if(!here()){render();return;}
    while(foregroundReadReceipts.size>100)foregroundReadReceipts.delete(foregroundReadReceipts.keys().next().value);
    S.readFailures.delete(key);
    ready.ackedThrough = receipt.lastReadSeq;
    if(receipt.channelId===channelId)reconcileArrivalRead(page,receipt.lastReadSeq);
    if(revealedCatchUp&&receipt.channelId===channelId&&receipt.lastReadSeq>=catchUp.through&&receipt.observedThroughSeq>=catchUp.through){page.caughtUp={through:catchUp.through,floorSeq:catchUp.floorSeq};ready.catchUp=null;}
    for (const row of notificationRows(S.chats).filter(row => row.channelId === channelId)) {
      const latest = Math.max(row.lastSeq || row.last?.seq || 0, ...rows.map(m => m.seq || 0));
      if (receipt.channelId === channelId && Number.isInteger(receipt.unread) && latest <= receipt.observedThroughSeq) {
        row.unread = receipt.unread;row.lastReadSeq = receipt.lastReadSeq;row.firstUnread = receipt.firstUnread;row.throughSeq=receipt.observedThroughSeq;
      }
    }
    ready.boundary = { ...ready.boundary, ...receipt };
    if (S.home && here()) S.home.settings = { ...S.home.settings, lastChannelId: channelId, chatChannelId: channelId };
    render();
  } catch {
    if (!here()) return;
    S.readFailures.set(key, 'retry');
    render();
  } finally {
    if (S.readFlights.get(key) === flight) S.readFlights.delete(key);
    if(here())render();
    if (here() && !S.readFailures.has(key) && [...ready.seen].some(n => n > (ready.ackedThrough || 0))) queueMicrotask(() => markRead(channelId));
  }
}
const notificationClears=createNotificationClearProjection(),notificationMetadata=new Set(),notificationClearLatest=new Map();
const notificationScope=()=>S.owner===true&&S.org&&ownerMemberId()?JSON.stringify([officeTag(),S.org.org.id,ownerMemberId()]):null;
function projectedChats(){
 restoreReadFloors();if(S.chatsOrg===S.org?.org.id)for(const row of notificationRows(S.chats))projectReadFloor(row);
 const scope=notificationScope(),path=orgPath(),chats=S.chatsOrg===S.org?.org.id?S.chats:null;
 if(S.notifyNote?.scope===scope&&!notificationClears.recoveryPending(scope,chats))S.notifyNote=null;
 for(const q of notificationClears.metadataNeeded(scope,chats)){
  const key=JSON.stringify([scope,q.operationId,q.channelId,q.observed]);if(notificationMetadata.has(key))continue;notificationMetadata.add(key);
  queueMicrotask(async()=>{try{const data=await api('GET',path+'/channels/'+encodeURIComponent(q.channelId)+'/messages?limit=1&arrivalsAfter='+q.through);if(notificationScope()===scope&&notificationClears.observe(scope,q.operationId,q.channelId,data))render();}catch{ }});
 }
 return notificationClears.project(scope,chats);
}
const channelEntries=createChannelEntryAck({projection:notificationClears,
 load:scope=>local.get('staffmor:channel-entry:'+scope),save:(scope,records)=>local.set('staffmor:channel-entry:'+scope,records),newId:newKey,
 send:r=>api('POST','/api/orgs/'+encodeURIComponent(JSON.parse(r.scope)[1])+'/channels/'+encodeURIComponent(r.channelId)+'/notification-entry',{clientId:r.clientId,throughSeq:r.throughSeq}),
 changed:(error,r)=>{if(!r||r.scope===notificationScope()){if(error)S.notifyNote={orgId:S.org.org.id,scope:r.scope,text:error,retry:()=>retryChannelEntry(r)};else if(r){S.notifyNote=null;const ready=S.historyReady.get(S.org.org.id+':'+r.channelId);if(ready&&r.receipt){ready.ackedThrough=Math.max(ready.ackedThrough||0,r.receipt.lastReadSeq);ready.boundary={...ready.boundary,...r.receipt};}}queueMicrotask(render);}}
});
function retryChannelEntry(r){if(r.scope!==notificationScope())return;notificationClears.restoreEntry(r.scope,r);render();channelEntries.dispatch(r);}
function acknowledgeRoomEntry(channelId){
  miniReact.beforeEnter(channelId);
 const scope=notificationScope();if(!scope)return;
 try{const record=channelEntries.capture(scope,channelById(channelId),S.chats);if(record)channelEntries.dispatch(record);}
 catch(e){S.notifyNote={orgId:S.org.org.id,scope,text:e.message};queueMicrotask(render);}
}
document.addEventListener('click',e=>{
 if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 const link=e.target.closest('.chat-label[href]');if(!link)return;
 let url;try{url=new URL(link.href,location.href);}catch{return;}
 const match=url.hash.match(/^#\/org\/([^/]+)\/channel\/([^/]+)(?:\/.*)?$/);
 if(url.origin===location.origin&&match&&match[1]===S.org?.org.id)acknowledgeRoomEntry(match[2]);
});
async function clearNotifications() {
 const scope=notificationScope(),operationId=newKey(),requests=notificationClears.begin(scope,operationId,S.chats);
 if(!requests.length)return;
 const orgId=S.org.org.id,path=orgPath();notificationClearLatest.set(scope,operationId);S.notifyNote=null;render();
 const confirmed=await Promise.all(requests.map(async({channelId,seq})=>{
  let accepted=false;
  try{const value=await api('POST',path+'/channels/'+encodeURIComponent(channelId)+'/read',{seq});accepted=notificationClears.receipt(scope,operationId,channelId,value);}
  catch{if(notificationClears.fail(scope,operationId,channelId)&&notificationScope()===scope)S.notifyNote={orgId,scope,text:"Some notifications couldn't be cleared. Try again."};}
  if(notificationScope()===scope)render();
  return accepted;
 }));
 if(notificationScope()===scope&&notificationClearLatest.get(scope)===operationId&&confirmed.every(Boolean))toast('Notifications cleared through the messages you selected.',{kind:'success',reaction:'notifications-cleared'});
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && S.route.view === 'channel') markRead(S.route.channelId);
});
function showTarget(messageId) {
  if (!messageId) return;
  const el = document.getElementById('msg-' + messageId);
  if (!el) return;
  el.classList.add('is-target');
  el.scrollIntoView({ block: 'center' });
}

let lastSeen = '';
const pollSnapshots=new Map();
function pollSnapshotKey(route){return JSON.stringify([officeTag(),S.org?.org.id,ownerMemberId(),S.owner,route.view,route.channelId||null,route.selectedTaskId||null,route.threadId||null]);}
function checkedPollChanges(snapshot){const c=snapshot?.changes;return c&&typeof c.since==='string'&&c.since&&Number.isSafeInteger(c.data)&&c.data>=0&&Number.isSafeInteger(c.live)&&c.live>=0?JSON.stringify([c.since,c.data,c.live]):null;}
function pollNeedsRefresh(snapshot,route,now=Date.now()){
 const revision=checkedPollChanges(snapshot),old=pollSnapshots.get(pollSnapshotKey(route));
 const key=S.org?.org.id+':'+route.channelId;
 const recovering=route.view==='channel'&&(S.readErrors.has(key)||S.historyReady.get(key)?.route!==route);
 return !revision||!old||revision!==old.revision||now-old.at>=30000||recovering;
}
function rememberPollSnapshot(snapshot,route,now=Date.now()){
 const revision=checkedPollChanges(snapshot);if(!revision)return;
 const key=pollSnapshotKey(route);pollSnapshots.delete(key);pollSnapshots.set(key,{revision,at:now});
 while(pollSnapshots.size>8)pollSnapshots.delete(pollSnapshots.keys().next().value);
}
function applyPollActivity(snapshot){
 if(S.activity?.orgId!==S.org?.org.id||S.activity.version!==2||!snapshot?.agents)return;
 for(const [id,item] of Object.entries(snapshot.agents)){
  const a=item?.activity;if(!Object.hasOwn(S.activity.seats,id)||!a||!['working','ready','idle','waiting','disconnected','unknown'].includes(a.state)||!(a.observedAt===null||typeof a.observedAt==='string'))continue;
  const prev=S.activity.seats[id],live=a.state==='working'||a.state==='waiting',startedAt=live?(typeof a.startedAt==='string'?a.startedAt:prev?.state===a.state?prev.startedAt||null:null):null;
  S.activity.seats[id]={...prev,state:a.state,observedAt:a.observedAt,stale:false,startedAt,exactStart:Boolean(startedAt&&(a.exactStart??(prev?.state===a.state&&prev?.exactStart)))};
  if(a.state!=='working')thoughtsPin.delete(id);
 }
}
let polling = false, pollingSince = 0;
async function poll(opts = {}) {
  if (polling && Date.now() - pollingSince < 25000) return;
  polling = true;
  pollingSince = Date.now();
  try {
    await pollOnce(opts);
  } finally {
    polling = false;
    pollingSince = 0;
  }
}
async function pollOnce({ parallel = false } = {}) {
  if(corner?.state.open&&corner.state.channel)refreshCornerData().catch(()=>{});
  if (document.hidden || !S.org || S.error) return;
  const r = S.route;
  const orgId = S.org.org.id;
  const key = orgId + ':' + r.channelId;
  let readTicket = null, messageReadConfirmed = false;
  const dashboard = ['overview','inbox'].includes(r.view);
  const utility = ['devices','settings','team','setup'].includes(r.view);
  if (!dashboard && !utility && r.view !== 'channel') return;
  if (S.handoff || S.jobDraft.sending) return;
  const setupBefore=r.view==='setup'?JSON.stringify([S.org.org.updatedAt,S.org.counts,S.home?.onboarding,S.home?.originalRequests,S.homeError]):null;
  try {
    let snap = null, extra = null;
    const ticket = ++historyTicket;
    if (parallel && r.view === 'channel' && !r.selectedTaskId) {
      readTicket = ticket;
      const [sRes, mRes] = await Promise.all([api('GET', orgPath()), api('GET', messagesQuery(r.channelId))]);
      snap = sRes;
      extra = mRes;
      if (S.route !== r || S.org?.org.id !== orgId) return;
      applyPollActivity(snap);
      messageReadConfirmed = Array.isArray(extra.messages) && Number.isSafeInteger(extra.readBoundary?.observedThroughSeq);
      if (document.querySelector('.of-rail')) void teamWork.event(orgId);
    } else {
      snap = await api('GET', orgPath());
      if(S.route!==r||S.org?.org.id!==orgId)return;
      applyPollActivity(snap);
      if(!pollNeedsRefresh(snap,r)){
        S.org=snap;observeSnapshotAppearance(snap);
        for(const el of document.querySelectorAll('.rail .comm-activity[data-seat]'))el.replaceWith(activityMark(el.dataset.seat,el.dataset.name));
        for(const el of document.querySelectorAll('.activity-line[data-seat]'))el.replaceWith(activityLine(el.dataset.seat,el.dataset.name));
        return;
      }
      if (document.querySelector('.of-rail')) {
        const revision = checkedPollChanges(snap);
        if (!revision || liveCursor?.team !== revision || !teamWork.recent?.(orgId, revision)) void teamWork.event(orgId);
      }
      if(r.view==='channel'&&r.selectedTaskId){await conversationTasks.event();if(S.route!==r||S.org?.org.id!==orgId)return;}
      if (dashboard) extra = await api('GET', orgPath() + '/overview');
      else if (r.view === 'channel') {
        readTicket = ticket;
        extra = await api('GET', messagesQuery(r.channelId));
        messageReadConfirmed=Array.isArray(extra.messages)&&Number.isSafeInteger(extra.readBoundary?.observedThroughSeq);
      }
    }
    if (r.view === 'overview') await refreshHomeSent();
    if(['overview','team'].includes(r.view))await loadCoordination();
    if (r.view === 'overview' || r.view === 'devices') await loadDevices();
    if (r.view === 'setup') await loadHome();
    if (S.route !== r || S.org?.org.id !== orgId) return;
    if (r.view === 'channel' && (historyShown.get(r.channelId) || 0) > ticket) return;
    const recovered = r.view === 'channel' && (S.readErrors.has(key) || !S.historyReady.has(key));
    if (r.view === 'channel') {
      historyShown.set(r.channelId, ticket);
      const error = S.readErrors.get(key);
      S.readErrors.delete(key); readFailStreak.delete(key);
      if (error && S.error === error) S.error = null;
      const ready = S.historyReady.get(key);
      if (ready?.route === r) {ready.boundary = extra.readBoundary || ready.boundary;ready.coverage=mergeCoverage(ready.coverage||[],extra.coverage);}
      else S.historyReady.set(key, { route: r, boundary: extra.readBoundary || null, seen: new Set(),coverage:mergeCoverage([],extra.coverage) });
    }
    if (r.view === 'channel') loadPreview(r.channelId);
    const seen = JSON.stringify([snap.org.updatedAt, snap.counts, extra, r.view === 'setup' ? [S.home?.onboarding,S.home?.originalRequests,S.homeError] : null, r.view === 'overview' && S.homeSent ? [S.homeSent.recipients, S.homeSent.delivery] : null, ['overview','devices'].includes(r.view) ? [devicesHere(), devicesErrorHere()] : null, ['overview','team'].includes(r.view) ? [teamFingerprint(coordinationHere()?.data),coordinationHere()?.error] : null]);
    const setupUnchanged=r.view==='setup'&&setupBefore===JSON.stringify([snap.org.updatedAt,snap.counts,S.home?.onboarding,S.home?.originalRequests,S.homeError]);
    if ((seen === lastSeen || setupUnchanged) && !recovered) {
      if(await refreshInboxCount())render();
      if(S.route===r&&S.org?.org.id===orgId)rememberPollSnapshot(snap,r);
      return;
    }
    lastSeen = seen;
    S.org = snap;observeSnapshotAppearance(snap);
    if(r.threadId&&threadIdentity) threadReads.load(threadIdentity);
    if (['overview'].includes(r.view)) {
      S.overview=projectConfirmedOwnerCompletions(extra);
      await loadHome();
    } else if (r.view === 'inbox') {
      S.overview=projectConfirmedOwnerCompletions(extra);
      await loadInbox();
    } else if (r.view === 'channel') {
      const before = S.messages.get(r.channelId) || [];
      const last = before.reduce((n, m) => Math.max(n, m.seq || 0), 0);
      const fresh = extra.messages.filter((m) => m.seq > last && m.kind !== 'note' && !(m.author === 'owner' && m.memberId === ownerMemberId())).length;
      const feed = captureFeed();
      const readingPage=latestPage(r.channelId),newestBefore=before.reduce((a,m)=>!a||m.seq>a.seq?m:a,null);
      const withinFollowedNewest=readingPage.followingLatest&&feed?.anchor?.id===readingPage.followedRowId&&readingPage.followedRowId==='msg-'+newestBefore?.id;
      const direct=chronologicalConversation(channelById(r.channelId));
      const follow=Boolean((direct?directFollow(feed,'msg-'+newestBefore?.id):(feed?.atTop||withinFollowedNewest))&&!r.threadId&&!S.pinned&&!document.hidden&&!S.menuOpen);
      if ((historyShown.get(r.channelId) || 0) > ticket) return;
      historyShown.set(r.channelId, ticket);
      acceptHistoryPage(r.channelId,extra);
      const freshOwn=direct&&extra.messages.some(m=>m.seq>last&&m.author==='owner'&&m.memberId===ownerMemberId());
      if(follow&&(fresh||freshOwn)){readingPage.followingLatest=true;readingPage.followedRowId='msg-'+extra.messages.reduce((a,m)=>!a||m.seq>a.seq?m:a,null)?.id;S.feedStick=true;if(direct&&fresh)S.directFollowTarget=readingPage.followedRowId;}
      setMessages(r.channelId, extra.messages, {coverage:extra.coverage});
      pruneOutbox(r.channelId, extra.messages);
      const boundary = extra.readBoundary;
      if (boundary && Number.isInteger(boundary.unread)) for (const row of chatRows().filter(row => row.channelId === r.channelId)) {
        if (Math.max(row.lastSeq || row.last?.seq || 0, ...extra.messages.map(m => m.seq || 0)) <= boundary.observedThroughSeq) {
          row.unread = boundary.unread;row.lastReadSeq = boundary.lastReadSeq;row.firstUnread = boundary.firstUnread;
        }
      }
      if (S.pinned?.channelId === r.channelId) S.pinned.newer = Boolean(extra.newer);
      if (fresh) loadPreview(r.channelId, true);
    }
    if (r.view === 'channel') {
      rememberPollSnapshot(snap,r);
      render();
      if (feedRoom(channelById(r.channelId)) && !r.threadId && !r.selectedTaskId) feedRefresh();
      observeHomeConversation(r,routeTicket);
      markRead(r.channelId);
      refreshInboxCount().then(() => { if (S.route === r) render(); }).catch(() => {});
      return;
    }
    await refreshInboxCount();
    if(S.route!==r||S.org?.org.id!==orgId)return;
    rememberPollSnapshot(snap,r);
    render();
    if (r.view === 'channel') markRead(r.channelId);
  } catch (e) {
    if (r.view === 'channel' && !messageReadConfirmed && readTicket !== null && S.route === r && S.org?.org.id === orgId && (historyShown.get(r.channelId) || 0) <= readTicket) {
      historyShown.set(r.channelId, readTicket);
      const streak = (readFailStreak.get(key) || 0) + 1; readFailStreak.set(key, streak);
      const dec = conversationReadErrorDecision({ error: e?.message, status: e?.status, code: e?.code, consecutiveFailures: streak, hasLoadedMessages: (S.messages.get(r.channelId) || []).length > 0, reconnecting: S.reconnecting, conn: S.conn });
      if (dec.show) { S.readErrors.set(key, dec.text); S.historyReady.delete(key); render(); }
    }
    recheckOffice();
  }
}
setInterval(poll, 4000);
let lastLiveDeltaAt = 0, lastLiveDeltaChannel = null;
function ingestLiveMessages(channelId, incoming, { prevSeq = null, coverage = null, contiguousFrom = null } = {}) {
  if (!S.org || !channelId || !Array.isArray(incoming) || !incoming.length) return false;
  const valid = incoming.filter((m) => m && m.id && Number.isFinite(m.seq) && (!m.channelId || m.channelId === channelId));
  if (!valid.length) return false;
  const hasLoaded = S.messages.has(channelId);
  const before = hasLoaded ? (S.messages.get(channelId) || []) : [];
  const last = before.reduce((n, m) => Math.max(n, m.seq || 0), 0);
  const byId = new Set(before.map((m) => m.id));
  const unseen = valid.filter((m) => m.seq > last || !byId.has(m.id));
  if (!unseen.length) return false;
  const maxNewSeq = valid.reduce((n, m) => Math.max(n, m.seq || 0), last);
  const onChannel = S.route.view === 'channel' && S.route.channelId === channelId && !S.route.threadId && !S.route.selectedTaskId && !(S.pinned && S.pinned.channelId === channelId);
  const fresh = unseen.filter((m) => m.seq > last && m.kind !== 'note' && !(m.author === 'owner' && m.memberId === ownerMemberId())).length;
  const freshOwn = unseen.some((m) => m.seq > last && m.author === 'owner' && m.memberId === ownerMemberId());
  const provenCoverage = coverage
    || (Number.isSafeInteger(contiguousFrom) && maxNewSeq >= contiguousFrom ? { afterSeq: contiguousFrom, throughSeq: maxNewSeq } : null)
    || (Number.isSafeInteger(prevSeq) && prevSeq <= last && maxNewSeq >= prevSeq ? { afterSeq: prevSeq, throughSeq: maxNewSeq } : null);
  const detectedGap = hasLoaded && Number.isSafeInteger(prevSeq) && prevSeq > last;
  if (hasLoaded) {
    const readingPage = latestPage(channelId);
    if (onChannel) {
      const feed = captureFeed();
      const newestBefore = before.reduce((a, m) => (!a || m.seq > a.seq ? m : a), null);
      const withinFollowedNewest = readingPage?.followingLatest && feed?.anchor?.id === readingPage.followedRowId && readingPage.followedRowId === 'msg-' + newestBefore?.id;
      const direct = chronologicalConversation(channelById(channelId));
      const follow = Boolean((direct ? directFollow(feed, 'msg-' + newestBefore?.id) : (feed?.atTop || withinFollowedNewest)) && !document.hidden && !S.menuOpen);
      if (follow && (fresh || (direct && freshOwn)) && readingPage) {
        const newestAfter = valid.reduce((a, m) => (!a || m.seq > a.seq ? m : a), newestBefore);
        readingPage.followingLatest = true;
        readingPage.followedRowId = 'msg-' + newestAfter?.id;
        S.feedStick = true;
        if (direct && fresh) S.directFollowTarget = readingPage.followedRowId;
      }
      if (readingPage && Number.isFinite(maxNewSeq)) {
        readingPage.revealedThrough = Math.max(readingPage.revealedThrough || 0, maxNewSeq);
      }
    }
    if (provenCoverage) {
      if (readingPage) readingPage.coverage = mergeCoverage(readingPage.coverage || [], provenCoverage);
      const ready = S.historyReady.get(S.org.org.id + ':' + channelId);
      if (ready) ready.coverage = mergeCoverage(ready.coverage || [], provenCoverage);
    }
    setMessages(channelId, valid, { merge: true, coverage: provenCoverage });
    pruneOutbox(channelId, valid);
  }
  for (const row of chatRows().filter((r) => r.channelId === channelId)) {
    const newest = valid[valid.length - 1];
    if (newest && newest.seq > (row.lastSeq || 0)) {
      row.lastSeq = newest.seq;
      if (!onChannel && fresh > 0 && typeof row.unread === 'number') row.unread += fresh;
    }
  }
  if (S.route.view === 'channel' && S.route.channelId === channelId && S.route.threadId && threadIdentity && valid.some((m) => m.replyTo === S.route.threadId)) {
    threadReads.load(threadIdentity);
  }
  if (onChannel && hasLoaded) {
    lastLiveDeltaAt = Date.now();
    lastLiveDeltaChannel = channelId;
    render();
    if (!document.hidden) {
      markRead(channelId);
      if (fresh) loadPreview(channelId, true);
      if (feedRoom(channelById(channelId)) && valid.some((m) => m.kind !== 'message' || m.context?.ownerRequest)) feedRefresh();
      if (detectedGap) void poll({ parallel: true });
    }
  } else if (fresh > 0) {
    render();
  }
  return hasLoaded;
}
async function hotCheck() {
  if (Date.now() > hotUntil || document.hidden || !S.org || S.error || S.route.view !== 'channel') return;
  const id = S.route.channelId;
  if (S.pinned && S.pinned.channelId === id) return;
  if (lastLiveDeltaChannel === id && Date.now() - lastLiveDeltaAt < 1000 && S.messages.has(id)) return;
  const last = (S.messages.get(id) || []).reduce((n, m) => Math.max(n, m.seq || 0), 0);
  try {
    const d = await api('GET', orgPath() + '/channels/' + encodeURIComponent(id) + '/messages?after=' + last + '&limit=20');
    if (d.messages && d.messages.length && S.route.channelId === id) {
      const merged = ingestLiveMessages(id, d.messages, { coverage: d.coverage || null, contiguousFrom: last });
      if (!merged || d.messages.length >= 20) await poll({ parallel: true });
    }
  } catch {
  }
}
setInterval(hotCheck, 1500);
let live = null, liveFor = null, liveLast = 0, liveTimer = null, liveBusy = false;
// An owner stamp contains epoch, org update time, max message seq and activity revision.
// Presence changes only the last field. Reuse a confirmed empty delta only for the
// same channel, route and cursor, keeping the periodic full read and hot checks.
let liveCursor = null;
function observeLiveStamp(event) {
  let match;
  if (S.owner === true) {
    try {
      const stamp = JSON.parse(event.data)?.stamp;
      if (typeof stamp === 'string') match = /^(([a-z0-9]+-[a-z0-9]+):(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z):\d+):(\d+)$/.exec(stamp);
    } catch { /* an unknown format keeps the existing read */ }
  }
  if (!match) { liveCursor = null; return; }
  const [, key, epoch, updatedAt, revision] = match;
  if (liveCursor?.key !== key) liveCursor = { key };
  // A poll may follow the push almost immediately. Only share a team read if
  // its known database and activity revisions agree with the poll's snapshot.
  liveCursor.team = S.org?.changes?.since === epoch && S.org.org.updatedAt === updatedAt
    ? checkedPollChanges({ changes: { ...S.org.changes, live: Number(revision) } }) : null;
}
async function liveNow() {
  liveTimer = null;
  if (liveBusy) { liveTimer = setTimeout(liveNow, 300); return; }
  liveBusy = true; liveLast = Date.now();
  try {
    if (document.hidden || !S.org || S.error) return;
    if(S.route.view==='channel'&&S.route.selectedTaskId){await poll();return;}
    if (S.route.view === 'channel' && !(S.pinned && S.pinned.channelId === S.route.channelId)) {
      const id = S.route.channelId, last = (S.messages.get(id) || []).reduce((n, m) => Math.max(n, m.seq || 0), 0);
      if (lastLiveDeltaChannel === id && Date.now() - lastLiveDeltaAt < 500 && S.messages.has(id)) return;
      const cursor = liveCursor, route = S.route, key = S.org.org.id + ':' + id;
      if (S.owner === true && cursor?.route === route && cursor.channel === key && cursor.after === last &&
          Date.now() > hotUntil && S.historyReady.get(key)?.route === route && !S.readErrors.has(key)) return;
      if (cursor) cursor.route = null;
      const d = await api('GET', orgPath() + '/channels/' + encodeURIComponent(id) + '/messages?after=' + last + '&limit=20');
      if (cursor && Array.isArray(d.messages) && !d.messages.length) {
        Object.assign(cursor, { route, channel: key, after: last });
      }
      if (!(d.messages && d.messages.length && S.route.channelId === id)) return;
      if (ingestLiveMessages(id, d.messages, { coverage: d.coverage || null, contiguousFrom: last }) && d.messages.length < 20) {
        void refreshInboxCount().then((changed) => { if (changed && S.route.channelId === id) render(); }).catch(() => {});
        return;
      }
    }
    await poll({ parallel: true });
  } catch {
  } finally { liveBusy = false; }
}
function liveChanged() { if (!liveTimer) liveTimer = setTimeout(liveNow, Math.max(50, (S.route.view === 'channel' ? 250 : 2000) - (Date.now() - liveLast))); }
function liveListen() {
  const want = !document.hidden && S.org && !S.error && typeof EventSource === 'function' ? S.org.org.id : null;
  if (want === liveFor) return;
  if (live) { live.close(); live = null; }
  liveCursor = null;
  liveFor = want;
  if (!want) return;
  live = new EventSource('/api/orgs/' + encodeURIComponent(want) + '/live');
  const source = live;
  let liveOpened = false;
  live.onopen = () => { if (source !== live) return; liveCursor = null; if (liveOpened) void poll({ parallel: true }); liveOpened = true; };
  live.onerror = () => { if (source === live) { liveCursor = null; void poll(); } };
  live.onmessage = event => { if (source === live) { observeLiveStamp(event); if(document.querySelector('.of-rail'))void teamWork.event(want, liveCursor?.team); liveChanged(); if(Date.now()-shippedLines.shownAt<15000)void loadShippedLines(true); if(S.route.view==='channel'&&feedRoom(channelById(S.route.channelId)))void loadWorkPulse(false); if(S.route.view==='channel'&&typeof dmLifeline!=='undefined')dmLifeline.onLive(S.route.channelId); if(wpSide()==='personal'&&personalHubUI&&typeof personalHubUI.onLive==='function')personalHubUI.onLive(); if(S.owner===true)invalidateDmProposals(); } };
  live.addEventListener('message_delta', e => {
    if (liveFor !== want || document.hidden) return;
    let d = null; try { d = JSON.parse(e.data); } catch { return; }
    if (!d || !d.channelId) return;
    if (d.tooLarge) {
      liveCursor = null;
      if (lastLiveDeltaChannel === d.channelId) lastLiveDeltaAt = 0;
      liveChanged();
      return;
    }
    if (d.message) ingestLiveMessages(d.channelId, [d.message], { prevSeq: Number.isSafeInteger(d.prevSeq) ? d.prevSeq : null });
  });
  live.addEventListener('thoughts', e => { let d = null; try { d = JSON.parse(e.data); } catch { return; } if (liveFor === want && d && d.viewer === thoughtsView.viewer && d.n > thoughtsView.through) void readThoughts(); });
}
setInterval(liveListen, 1000);
let hiddenAt = 0;
async function wakeDeltaSync() {
  if (document.hidden || !S.org || S.error || S.route.view !== 'channel') return;
  const id = S.route.channelId;
  if (!S.messages.has(id) || (S.pinned && S.pinned.channelId === id)) return;
  const last = (S.messages.get(id) || []).reduce((n, m) => Math.max(n, m.seq || 0), 0);
  const path = orgPath() + '/channels/' + encodeURIComponent(id) + '/messages?after=' + last + '&limit=20';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const d = await Promise.race([
        api('GET', path),
        new Promise((_, reject) => setTimeout(() => reject(new Error('wake-timeout')), 5000)),
      ]);
      if (d && d.messages && d.messages.length && S.route.channelId === id) ingestLiveMessages(id, d.messages, { coverage: d.coverage || null, contiguousFrom: last });
      return;
    } catch {
      if (attempt === 0 && !document.hidden) continue;
    }
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    liveListen();
    return;
  }
  const sleptMs = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = 0;
  if (sleptMs > 3000 && live) { live.close(); live = null; liveFor = null; }
  liveListen();
  if (sleptMs > 3000 && S.route.view === 'channel' && S.messages.has(S.route.channelId)) {
    void wakeDeltaSync();
    setTimeout(() => { if (!document.hidden) void poll({ parallel: true }); }, 350);
  } else {
    void poll();
  }
});

const dmHistoryLimit=channelId=>chronologicalConversation(channelById(channelId))?10:50;
const OLDER_PAGE=100;
const messagesQuery = channelId => {
 const pin=S.pinned?.channelId===channelId?S.pinned:null,page=latestPage(channelId);
 return orgPath()+'/channels/'+encodeURIComponent(channelId)+'/messages?limit='+dmHistoryLimit(channelId)+'&'+(pin?'around='+encodeURIComponent(pin.messageId):'latest=1')+'&arrivalsAfter='+(page?.revealedThrough??0);
};
let historyTicket = 0;
const historyShown = new Map();
const readFailStreak = new Map();
const historyErrorKey = (channelId) => S.org.org.id + ':' + channelId;
async function loadMessages(channelId, options = {}) {
  const ticket = ++historyTicket;
  const readingRevision=options.route?.readingRevision||0;
  const orgId = S.org.org.id;
  const key = orgId + ':' + channelId;
  const historyKey=options.before?channelId+':before:'+options.before:channelId;
  if(options.nextUnread){S.historyLoading.set(key,ticket);render();}
  try {
    const page=latestPage(channelId);
    const path = options.latest
      ? orgPath()+'/channels/'+encodeURIComponent(channelId)+'/messages?limit='+dmHistoryLimit(channelId)+'&latest=1&arrivalsAfter='+(options.revealThrough??page?.revealedThrough??0)
      : options.nextUnread
      ? orgPath()+'/channels/'+encodeURIComponent(channelId)+'/messages?limit='+dmHistoryLimit(channelId)+'&unread=1'
      : options.before ? orgPath()+'/channels/'+encodeURIComponent(channelId)+'/messages?limit='+OLDER_PAGE+'&before='+options.before+'&arrivalsAfter='+(page?.revealedThrough??0)
      : messagesQuery(channelId);
    const data = await api('GET', path);
    if (S.org?.org.id !== orgId || (historyShown.get(historyKey) || 0) > ticket) return false;
    if (options.route && S.route !== options.route) return false;
    if(options.nextUnread&&data.readBoundary?.unread>0&&(!data.anchor||!data.messages.some(m=>m.id===data.anchor.messageId&&m.seq===data.anchor.seq)))throw new Error('The next unread message was not returned. Your read position is unchanged.');
    historyShown.set(historyKey, ticket);
    S.unreadRetry.delete(key);
    const error = S.readErrors.get(key);
    S.readErrors.delete(key); readFailStreak.delete(key);
    if (error && S.error === error) S.error = null;
    let beforePlace=options.before&&captureFeed();
    if(options.gapAnchorId)beforePlace=gapReadingPlace(beforePlace,options.gapAnchorId,readingRevision);
    if(beforePlace?.channelId===channelId)page.pendingReading={route:S.route,revision:S.route.readingRevision||0,place:beforePlace};
    setMessages(channelId, data.messages, {coverage:data.coverage});
    acceptHistoryPage(channelId,data,{latest:options.latest,revealThrough:options.revealThrough,before:options.before});
    if (options.route) {
      const previous=S.historyReady.get(key);
      S.historyReady.set(key, { route: options.route, boundary: previous?.route===options.route&&previous.boundary&&(previous.boundary.lastReadSeq>data.readBoundary?.lastReadSeq||previous.boundary.observedThroughSeq>data.readBoundary?.observedThroughSeq)?previous.boundary:data.readBoundary || null, seen: previous?.route===options.route?previous.seen:new Set(),coverage:mergeCoverage(previous?.route===options.route?previous.coverage||[]:[],data.coverage),ackedThrough:previous?.route===options.route?previous.ackedThrough:undefined,catchUp:previous?.route===options.route?previous.catchUp:null,latestBatch:options.latest?{through:data.readBoundary?.observedThroughSeq,messages:data.messages.map(m=>({id:m.id,seq:m.seq,kind:m.kind}))}:previous?.route===options.route?previous.latestBatch:null });
      const saved = readingEntryPlace(options.route);
      const isShippedView = roomFilterable(channelById(channelId)) && roomFilterFor(channelId).kind === 'shipped';
      const ownsPosition=(options.route.readingRevision||0)===readingRevision && (options.nextUnread||options.latest||!options.route.userInteracted);
      if(!options.before&&ownsPosition) S.feedEntry = { messageId: options.nextUnread?data.anchor?.messageId||null:options.route.messageId || null, saved: !isShippedView&&!options.nextUnread&&!options.latest&&(options.route.place?.feed || !options.route.messageId) && saved ? saved : null, align:options.nextUnread?'start':'center' };
      if(ownsPosition&&options.nextUnread)S.pinned=data.anchor&&data.newer?{channelId,messageId:data.anchor.messageId,newer:true}:null;
      if (ownsPosition&&data.anchor && data.newer) S.pinned = { channelId, messageId: data.anchor.messageId, newer: true };
    } else if (S.historyReady?.has(key) && data.readBoundary) {
      S.historyReady.get(key).boundary = data.readBoundary;
      S.historyReady.get(key).coverage=mergeCoverage(S.historyReady.get(key).coverage||[],data.coverage);
    }
    pruneOutbox(channelId, data.messages);
    if (S.pinned && S.pinned.channelId === channelId) S.pinned.newer = Boolean(data.newer);
    return true;
  } catch (e) {
    if (S.org?.org.id === orgId && (!options.route || S.route === options.route) && (historyShown.get(historyKey) || 0) <= ticket) {
      historyShown.set(historyKey, ticket);
      if(!options.before||[403,404].includes(e.status)){
        const streak = (readFailStreak.get(key) || 0) + 1; readFailStreak.set(key, streak);
        const dec = conversationReadErrorDecision({ error: e?.message, status: e?.status, code: e?.code, consecutiveFailures: streak, hasLoadedMessages: (S.messages.get(channelId) || []).length > 0, reconnecting: S.reconnecting, conn: S.conn });
        if (dec.show) { S.readErrors.set(key, dec.text); if(options.nextUnread)S.unreadRetry.set(key,options.route); S.historyReady?.delete(key); }
      }
      if([403,404].includes(e.status)){S.messages.delete(channelId);local.remove(readingKey(channelId));latestPages.delete(readingScope(channelId));}
    }
    throw e;
  } finally {
    if(S.historyLoading.get(key)===ticket)S.historyLoading.delete(key);
  }
}
async function nextUnread(channelId){
  const route=S.route,orgId=S.org?.org.id;
  if(route.view!=='channel'||route.threadId||route.channelId!==channelId||S.historyLoading.has(orgId+':'+channelId))return;
  try{const loaded=await loadMessages(channelId,{nextUnread:true,route});
    if(loaded&&S.route===route&&S.org?.org.id===orgId){render();markRead(channelId);}
  }catch{ }
  if(S.route===route&&S.org?.org.id===orgId)render();
}
async function retryHistory(channelId) {
  const orgId = S.org.org.id;
  if(S.unreadRetry.get(orgId+':'+channelId)===S.route)return nextUnread(channelId);
  try {
    const loaded = await loadMessages(channelId, { entry: true, route: S.route });
    if (loaded && S.org?.org.id === orgId && S.route.view === 'channel' && S.route.channelId === channelId) { render();markRead(channelId); }
  } catch {   }
  render();
}

export function linkedMessagePlan(messages,messageId){
  const m=(messages||[]).find(x=>x&&x.id===messageId);
  return !m?null:m.replyTo?{threadId:m.replyTo,messageId}:{messageId};
}
function openLinkedMessage(r){
  const plan=linkedMessagePlan(S.messages.get(r.channelId),r.messageId);
  if(!plan)return false;
  if(plan.threadId){location.replace(chatHref(r.channelId)+'/thread/'+encodeURIComponent(plan.threadId)+'/'+encodeURIComponent(plan.messageId));return true;}
  const channel=channelById(r.channelId),f=channel&&roomFilterFor(r.channelId),m=S.messages.get(r.channelId).find(x=>x.id===r.messageId);
  if(f&&f.kind!=='all'&&!roomFilterTest(channel,f)(m)){f.kind='all';f.sub=null;}
  S.feedEntry={messageId:r.messageId,saved:null};
  return false;
}
export function threadTargetPlaced(box,at){
  if(!box||!at)return false;
  if(at.height>box.height*0.6)return at.top>=box.top-1&&at.top<=box.top+box.height*0.4;
  return at.top>=box.top-1&&at.bottom<=box.bottom+1;
}
function scrollThreadTarget(r,tries=80,steady=0){
  if(S.route!==r||!r.threadMessageId||r.threadTargetLeft||tries<=0||steady>=6)return;
  const el=document.getElementById('thread-msg-'+r.threadMessageId),feed=el?.closest('.thread-feed'),box=feed?.getBoundingClientRect(),at=el?.getBoundingClientRect();
  if(feed&&!feed.dataset.dl3){feed.dataset.dl3='1';const leave=()=>{r.threadTargetLeft=true;};for(const t of ['wheel','touchstart','keydown','pointerdown'])feed.addEventListener(t,leave,{once:true,passive:true});}
  const inView=threadTargetPlaced(box,at);
  if(el&&!inView)el.scrollIntoView({block:at.height>box.height*0.6?'start':'center'});
  setTimeout(()=>scrollThreadTarget(r,tries-1,inView?steady+1:0),150);
}
export function inAppHash(href,here){
  try{
    const u=new URL(href,here.href);
    const same=(u.origin===here.origin&&u.pathname===here.pathname)||(/^(?:www\.)?staffmor\.com$/.test(u.hostname)&&/^\/office\/?$/.test(u.pathname))||(u.hostname==='relay.example.invalid'&&/^\/(?:office\/?)?$/.test(u.pathname));
    if (!same) return null;
    if (/^#\/?(?:channel=|org\/)/.test(u.hash)) return u.hash;
    if (u.search && /(?:^\?|&)channel=/.test(u.search)) return '#' + u.search.slice(1);
    return null;
  }catch{return null;}
}
if(typeof document!=='undefined')document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const a=e.target?.closest?.('a[href]'),hash=a&&inAppHash(a.getAttribute('href'),location);
  if(!hash)return;
  e.preventDefault();
  S.teamOpen=false;
  if(typeof releaseControlPress==='function')releaseControlPress(false);
  if(location.hash===hash)route();else location.hash=hash;
},true);

async function openAround(channelId, messageId) {
  if (!messageId || (S.messages.get(channelId) || []).some((m) => m.id === messageId)) return;
  S.pinned = { channelId, messageId, newer: false };
  await loadMessages(channelId).catch(() => (S.pinned = null));
}

const PLATFORM_CLASS = { claude: 'claude', chatgpt: 'chatgpt' };
function platformLabel(id, seat) {
  if (id === 'connector' && seat && seat.connector) return seat.connector.label;
  const p = S.meta && S.meta.platforms.find((x) => x.id === id);
  return id === 'unassigned' || !p ? 'Platform not chosen' : p.label;
}
const platformChip = (id, seat) => h('span', { class: 'chip ' + (PLATFORM_CLASS[id] || '') }, h('span', { class: 'dot', 'aria-hidden': 'true' }), platformLabel(id, seat));

const notice = (kind, text) => staffmorFeedback.notice({key:'notice',kind:kind==='error'?'concern':'info',message:text,className:'notice '+kind,onGuide:S.org?openStaffmorGuide:null});

const AVATAR = '/art/staffmor-avatar.png';
const pose = (name, alt, extra = '') => h('img', { class: 'pose ' + extra, src: '/art/staffmor-' + name + '.webp', alt, width: 120, height: 120, loading: 'lazy', decoding: 'async' });
const sendError = (text) => h('div', { class: 'notice error with-pose', role: 'alert' }, pose('concern', '', 'pose-sm'), h('span', null, text));
const seatById = (id) => (S.org ? S.org.seats.find((s) => s.id === id) : null) || null;
const enabledSeats = () => S.org.seats.filter((s) => s.enabled);

function messageDateText(date,kind){
  const specs=messageDateText.specs||(messageDateText.specs={
    clock:{method:'toLocaleTimeString',options:{hour:'numeric',minute:'2-digit'}},
    short:{method:'toLocaleDateString',options:{month:'short',day:'numeric'}},
    day:{method:'toLocaleDateString',options:{weekday:'long',month:'long',day:'numeric'}},
    title:{method:'toLocaleString',options:{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}}
  });
  const spec=specs[kind];
  const formatters=messageDateText.formatters;
  if(!formatters||!Number.isFinite(date.getTime()))return kind==='title'?date.toLocaleString():date[spec.method]([],spec.options);
  const formatter=formatters[kind]||(formatters[kind]=new Intl.DateTimeFormat([],spec.options));
  return formatter.format(date);
}

function when(iso) {
  const d = new Date(iso);
  const time = messageDateText(d,'clock');
  return d.toDateString() === new Date().toDateString() ? time : messageDateText(d,'short') + ', ' + time;
}

function seatCountText(org) {
  if(S.org?.org.id===org.org.id)org=wpOrgProjection(org);
  const plan = org.org.plan;
  const a = org.org.activation || { id: 'active', label: 'Active' };
  const label = a.id === 'preview' ? 'Preview' : (a.id === 'active' ? '' : a.label + ' · ') + plan.label;
  const people = org.counts.people ?? 0;
  const who = people + (people === 1 ? ' person, ' : ' people, ') + org.counts.enabledSeats + (org.counts.enabledSeats === 1 ? ' agent' : ' agents');
  if (plan.enabledSeatLimit == null) return label + ' · ' + who + ', no seat cap';
  return label + ' · ' + org.counts.seatsUsed + ' of ' + plan.enabledSeatLimit + ' seats (' + who + ')' + (plan.overLimitBy ? ', ' + plan.overLimitBy + ' over' : '');
}
const officeWorking = () => !S.org || !S.org.org.activation || S.org.org.activation.working;

let paneShown = null;
function capturePane() {
  const pane = document.querySelector('.office-reading-body') || document.querySelector('.office-reading-pane');
  return pane && paneShown ? { page: paneShown, top: pane.scrollTop } : null;
}
function restorePane(saved) {
  const pane = document.querySelector('.office-reading-body') || document.querySelector('.office-reading-pane');
  if (pane && saved && saved.page === location.hash && saved.top && pane.scrollTop !== saved.top) pane.scrollTop = saved.top;
  paneShown = pane ? location.hash : null;
}
const quietRead=createQuietReadRetry(),decisionVisibility=createDecisionVisibility();
const decisionScope=()=>JSON.stringify([officeTag(),S.org?.org.id,ownerMemberId()]);
function syncQuietRead(){
 const channelId=S.route.channelId,key=S.org?.org.id+':'+channelId,route=S.route,member=ownerMemberId();
 const eligible=()=>S.route===route&&S.org&&S.org.org.id+':'+channelId===key&&ownerMemberId()===member&&!document.hidden&&!S.route.threadId&&S.route.view==='channel'&&S.owner!==false;
 if(!eligible()||S.route.selectedTaskId){quietRead.update(null);return;}
 quietRead.update({key:key+':'+member,state:S.readFlights.has(key)?'pending':S.readFailures.has(key)?'failed':'confirmed',eligible,retry:()=>{if(eligible()){S.readFailures.delete(key);return markRead(channelId);}}});
}
function render() {
  syncQuietRead();
  queueMicrotask(()=>decisionVisibility.apply(document,decisionScope()));
  const previous=messageDateText.formatters;messageDateText.formatters={};
  try{return renderWithDateFormatters();}finally{messageDateText.formatters=previous;}
}
function renderWithDateFormatters() {
  customerBugClient?.observeContext();
  officeHistoryHost?.sync();
  if(ownerTaskControls.retainRestoreView())return;
  const mediaPlayers=mediaView.capture();
  corner?.beforeRender();
  if (drawerMotion?.previewing) { drawerRenderPending = true; return; }
  if (threadBackMotion?.previewing) { threadBackRenderPending = true; return; }
  if (controlPressActive) { controlRenderPending = true; return; }
  controlRenderPending = false;
  if (homePairDialog) {
    if (homePairDialog.current()) { homePairDialog.deferred = true; return; }
    homePairDialog.close(false);
  }
  const active = document.activeElement;
  const focusId = active && active.id ? active.id : null;
  const caret = focusId && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;
  const r = S.route;
  const railScope=()=>JSON.stringify([S.org?.org.id,ownerMemberId(),S.owner]);
  const teamRailPlace=captureTeamScroll(document,railScope());
  const usageBodyBefore=usageView.open?document.getElementById('of-usage-body'):null;
  if(usageBodyBefore&&!usageView.resetScroll)usageView.scrollTop=usageBodyBefore.scrollTop;
  const savedUsageScroll=usageView.open&&!usageView.resetScroll?usageView.scrollTop:0;
  const swarmsBodyBefore=swarmsView.open?document.getElementById('of-swarms-body'):null;
  if(swarmsBodyBefore&&!swarmsView.resetScroll)swarmsView.scrollTop=swarmsBodyBefore.scrollTop;
  const savedSwarmsScroll=swarmsView.open&&!swarmsView.resetScroll?swarmsView.scrollTop:0;
  miniReact.publish();
  document.body.dataset.install = installState();
  document.body.dataset.drafts = (hasUnsentText() || setupHasContent() ? allTextSafe() : STORAGE_WORKS) ? 'saved' : 'unsaved';
  if (S.update && S.conn === 'ok') document.body.dataset.update = 'ready';
  else delete document.body.dataset.update;
  const blocked = S.conn === 'other-office' || S.conn === 'other-program' || S.conn === 'sign-in' || (S.conn === 'down' && !S.meta);
  const historyPage=r.view==='channel'&&!r.threadId?latestPage(r.channelId):null;
  const pendingReading=historyPage?.pendingReading;
  const feedPlace=pendingReading?.route===r&&pendingReading.revision===(r.readingRevision||0)?pendingReading.place:captureFeed();
  if(pendingReading)delete historyPage.pendingReading;
  const gapFocus=active?.closest?.('.history-gap')?.dataset.historyGapAnchor||null;
  const panePlace = capturePane();
  const threadPlace = captureThread();
  let view;
  const updatingScreen = officeUpdating();
  const updateStalled = !updatingScreen && officeUpdateStalled();
  if (updatingScreen) view = renderOfficeUpdating();
  else if (updateStalled) view = renderRecovery({ updateDidntFinish: true });
  else if (blocked) view = renderRecovery();
  else if (S.conn === 'connecting' && !S.org) view = renderLoading();
  else if (r.view === 'home' && !S.orgsAt && !S.error) view = S.reconnecting ? renderReconnecting() : renderLoading();
  else if (r.view === 'home') view = renderEntryShell(renderHome());
  else if (r.view === 'new') view = renderEntryShell(renderNew());
  else if (!S.org && S.reconnecting) view = renderReconnecting();
  else if (!S.org) view = renderMissing();
  else view = renderShell();
  const hideNotices = blocked || updatingScreen || updateStalled;
  const contextual=hideNotices?null:ownerChatNotice();
  if(contextual){const contextHead=view.querySelector('.thread-panel > .thread-head')||view.querySelector('.channel.conversation > .conversation-head');contextHead?.after(contextual);}
  const notice = hideNotices ? null : connectionNotice() || ownerNotice() || savedStaleNotice();
  if (notice) (view.querySelector('.office-reading-pane') || view.querySelector('main') || view).prepend(notice);
  usageView._syncedThisRender=false;
  swarmsView._syncedThisRender=false;
  const kept = keepWriting(view, pairRetainedInput);
  pairRetainedInput = null;
  if (!kept) {const feedEl=view.querySelector('.conversation .feed');const chat=feedEl?.__chatCommit,dm=feedEl?.__dmCommit,ph=feedEl?.__phCommit,fy=feedEl?.__fyCommit;if(chat)chat.fresh.append(...chat.nodes);if(dm){dm.fresh.append(...dm.nodes);delete dm.fresh.__dmCommit;}if(ph){ph.fresh.append(...ph.nodes);ph.fresh.__phKey=ph.key;}if(fy){fy.fresh.append(...fy.nodes);fy.fresh.__fyKey=fy.key;}$app.replaceChildren(view);}
  miniReact.mounted();
  bindCatalogComposer();
  restorePane(panePlace);
  const stableFeedPlace=restoreFeed(feedPlace);
  restoreThread(threadPlace);
  restoreTeamScroll(document,teamRailPlace,railScope());
  const restoreSheetBodyScroll=(state,bodyId,savedTop)=>{
    if(!state.open)return;
    const body=document.getElementById(bodyId);
    if(!body)return;
    const target=state.resetScroll?0:savedTop;
    body.scrollTop=target;
    state.scrollTop=target;
    state.resetScroll=false;
    if(target>0){
      const guardGen=++state.scrollGuardGen;
      queueMicrotask(()=>{
        const cur=document.getElementById(bodyId);
        if(cur&&state.open&&!state.resetScroll&&state.scrollGuardGen===guardGen&&Math.abs(cur.scrollTop-target)>1)cur.scrollTop=target;
      });
      requestAnimationFrame(()=>{
        const cur=document.getElementById(bodyId);
        if(cur&&state.open&&!state.resetScroll&&state.scrollGuardGen===guardGen&&Math.abs(cur.scrollTop-target)>1)cur.scrollTop=target;
      });
    }
  };
  if(!usageView._syncedThisRender){
    restoreSheetBodyScroll(usageView,'of-usage-body',savedUsageScroll);
  }
  if(!swarmsView._syncedThisRender){
    restoreSheetBodyScroll(swarmsView,'of-swarms-body',savedSwarmsScroll);
  }
  syncReadingJump(stableFeedPlace);
  ofAfterDraw(document.querySelector('.conversation .feed'));
  observeSeen();
  document.title = S.conn === 'down' ? (REMOTE_PAGE ? "Can't reach your computer" : "Staffmor isn't running") : blocked ? 'Staffmor' : S.org && r.view !== 'home' && r.view !== 'new' ? S.org.org.name + ' · Staffmor' : 'Staffmor';
  if (focusId && (!kept || !active.isConnected)) {
    const el = document.getElementById(focusId);
    if (el) {
      focusText(el, { preventScroll: true }, { preserveActive: true });
      if (caret && typeof el.setSelectionRange === 'function') el.setSelectionRange(caret[0], caret[1], caret[2]);
    } else if(gapFocus){
      const row=document.getElementById(gapFocus);
      if(row&&row.closest('.feed')===document.querySelector('.conversation .feed')){row.tabIndex=-1;row.focus({preventScroll:true});}
    }
  }
  if (MENTION.items.length && document.activeElement && ['composer-text','job-text'].includes(document.activeElement.id)) drawMentions(document.activeElement);
  fitInput();
  watchConsole();
  watchThreadWidth();
  if(r.view!=='home'&&r.view!=='new')drawerMotion?.sync();
  corner?.afterRender();
  mediaView.restore(mediaPlayers);
  if(r.threadId&&r.threadFocus){document.getElementById('thread-heading')?.focus({preventScroll:true});r.threadFocus=false;}
  syncTeamRailUI(document);
  if(!usageView._syncedThisRender&&usageView.open&&savedUsageScroll>0&&!usageView.resetScroll){
    const bodyFinal=document.getElementById('of-usage-body');
    if(bodyFinal&&Math.abs(bodyFinal.scrollTop-savedUsageScroll)>1)bodyFinal.scrollTop=savedUsageScroll;
  }
  if(!swarmsView._syncedThisRender&&swarmsView.open&&savedSwarmsScroll>0&&!swarmsView.resetScroll){
    const sBodyFinal=document.getElementById('of-swarms-body');
    if(sBodyFinal&&Math.abs(sBodyFinal.scrollTop-savedSwarmsScroll)>1)sBodyFinal.scrollTop=savedSwarmsScroll;
  }
  keepBeats();
}
function keepBeats(){
  if(typeof document.getAnimations!=='function')return;
  for(const a of document.getAnimations())if(a.animationName&&/^of-(beat|pulse|late-ring)$/.test(a.animationName)&&a.startTime!==0)a.startTime=0;
}

const INPUT_LINES = 6;
function fitInput() {
  positionToast();
  const form = document.querySelector('.office-console-dock > form.office-composer');
  const t = form && form.querySelector('textarea.office-composer-input');
  const shell = document.querySelector('.shell.office-console-shell');
  if (!form || !t) return;
  if (!menuQuery.matches && !shell?.classList.contains('office-direct-chat') && !form.classList.contains('office-reference-composer')) {
    form.style.removeProperty('--office-input-height');
    if (shell) shell.style.removeProperty('--office-console-height');
    return;
  }
  const inCorner=Boolean(form.closest('.office-corner-dm'));
  const reading=!inCorner&&(shell?.classList.contains('office-direct-chat')||S.route.view==='channel'&&!S.route.threadId&&officeChat(channelById(S.route.channelId)))?captureFeed():null;
  if (window.CSS?.supports?.('field-sizing', 'content')) {
    if (form.style.getPropertyValue('--office-input-height')) form.style.removeProperty('--office-input-height');
    const paint = getComputedStyle(t), px = (v) => parseFloat(v) || 0;
    const line = px(paint.lineHeight) || px(paint.fontSize) * 1.5, pad = px(paint.paddingTop) + px(paint.paddingBottom);
    const edge = paint.boxSizing === 'border-box' ? pad + px(paint.borderTopWidth) + px(paint.borderBottomWidth) : 0;
    const one = Math.ceil(line + edge - 0.01) + 'px';
    if (form.style.getPropertyValue('--office-input-line') !== one) form.style.setProperty('--office-input-line', one);
    form.dataset.composerLayout = t.getBoundingClientRect().height > line * 1.6 + edge ? 'expanded' : 'compact';
    publishConsoleHeight();
    if(reading){const feed=document.querySelector('.conversation .feed');if(feed){if(reading.atBottom||reading.followingOwnRequest)feed.scrollTop=feed.scrollHeight;else restoreAnchoredScroll(feed,reading);directViewportPlace=null;captureFeed();}}
    return;
  }
  const was = t.style.height;
  t.style.height = '0px';
  const content = t.scrollHeight, paint = getComputedStyle(t), px = (v) => parseFloat(v) || 0;
  t.style.height = was;
  const line = px(paint.lineHeight) || px(paint.fontSize) * 1.5, pad = px(paint.paddingTop) + px(paint.paddingBottom);
  const lines = Math.max(1, Math.round((content - pad) / line)), edge = paint.boxSizing === 'border-box' ? pad + px(paint.borderTopWidth) + px(paint.borderBottomWidth) : 0;
  const height = Math.ceil(Math.min(lines, INPUT_LINES) * line + edge - 0.01) + 'px';
  const one = Math.ceil(line + edge - 0.01) + 'px';
  form.dataset.composerLayout = lines > 1 ? 'expanded' : 'compact';
  if (form.style.getPropertyValue('--office-input-height') !== height) form.style.setProperty('--office-input-height', height);
  if (form.style.getPropertyValue('--office-input-line') !== one) form.style.setProperty('--office-input-line', one);
  publishConsoleHeight();
  if(reading){const feed=document.querySelector('.conversation .feed');if(feed){if(reading.atBottom||reading.followingOwnRequest)feed.scrollTop=feed.scrollHeight;else restoreAnchoredScroll(feed,reading);directViewportPlace=null;captureFeed();}}
}
function publishConsoleHeight() {
  const form = document.querySelector('.office-console-dock > form.office-composer');
  const shell = document.querySelector('.shell.office-console-shell');
  if (!form || !shell || (!menuQuery.matches&&!shell.classList.contains('office-direct-chat')&&!form.classList.contains('office-reference-composer'))) return;
  if(form.closest('.office-corner-dm'))return;
  const px = Math.round(form.getBoundingClientRect().height) + 'px';
  if (shell.style.getPropertyValue('--office-console-height') !== px) shell.style.setProperty('--office-console-height', px);
}
let fitFrame = 0;
const fitSoon = () => {
  if (!fitFrame) fitFrame = requestAnimationFrame(() => ((fitFrame = 0), fitInput()));
};
let consoleWatch = null;
function watchConsole() {
  if (typeof ResizeObserver !== 'function') return;
  const form = document.querySelector('.office-console-dock > form.office-composer');
  if (!form) {
    if (consoleWatch) { consoleWatch.disconnect(); consoleWatch = null; }
    return;
  }
  if (consoleWatch && consoleWatch.form === form) return;
  if (consoleWatch) consoleWatch.disconnect();
  consoleWatch = new ResizeObserver(fitSoon);
  consoleWatch.form = form;
  consoleWatch.observe(form);
}
function trackViewport() {
  const vv = window.visualViewport;
  const root = document.documentElement.style;
  const set = () => {
    root.setProperty('--office-visible-height', Math.round(vv ? vv.height : window.innerHeight) + 'px');
    const room = vv ? Math.max(0, Math.max(document.documentElement.clientHeight, window.innerHeight) - vv.height) : 0;
    root.setProperty('--office-visible-top', Math.round(vv ? Math.min(Math.max(vv.offsetTop, 0), room) : 0) + 'px');
    const tall=Math.round(vv ? vv.height : window.innerHeight),html=document.documentElement;
    html.classList.toggle('office-short',tall<SHORT_VISIBLE);
    const seen=vv?vv.height:window.innerHeight,layout=Math.max(document.documentElement.clientHeight,window.innerHeight);
    compactShort=compactShort?seen<COMPACT_OFF:seen<=COMPACT_ON;
    const keyboard=window.innerWidth<640&&layout-seen*(vv?vv.scale||1:1)>150;
    html.toggleAttribute('data-office-compact',compactShort||keyboard);
    if(tall!==visibleWas){visibleWas=tall;if(html.classList.contains('office-typing'))requestAnimationFrame(replyRowInView);}
    fitSoon();
  };
  if (vv) {
    vv.addEventListener('resize', set);
    vv.addEventListener('scroll', set);
  } else window.addEventListener('resize', set);
  menuQuery.addEventListener?.('change', fitSoon);
  set();
}
const SHORT_VISIBLE=620,COMPACT_ON=560,COMPACT_OFF=600;
let compactShort=false;
let visibleWas=0,dockPressed=false;
const typingField=e=>Boolean(e&&e.closest&&e.closest('#workspace-console')&&e.matches('textarea,input[type=text],input:not([type]),[contenteditable="true"]'));
function syncTyping(){
  const html=document.documentElement,was=html.classList.contains('office-typing'),on=typingField(document.activeElement)||dockPressed&&was;
  if(on!==was){html.classList.toggle('office-typing',on);if(on)requestAnimationFrame(replyRowInView);}
}
document.addEventListener('focusin',syncTyping);
document.addEventListener('focusout',()=>requestAnimationFrame(syncTyping));
document.addEventListener('pointerdown',e=>{dockPressed=Boolean(e.target?.closest?.('#workspace-console'));},true);
const dockRelease=wait=>()=>{if(dockPressed)setTimeout(()=>{dockPressed=false;syncTyping();},wait);};
document.addEventListener('click',dockRelease(0),true);document.addEventListener('pointerup',dockRelease(400),true);document.addEventListener('pointercancel',dockRelease(0),true);
document.addEventListener('touchstart',()=>{},{passive:true});
function replyRowInView(){
  const r=S.route;if(r.view!=='channel'||r.threadId)return;
  const d=S.drafts.get(r.channelId);if(!d?.replyTo||d.replyIn!=='feed')return;
  const feed=document.querySelector('.conversation .feed'),row=document.getElementById('reply-'+d.replyTo)?.closest('.of-post,.msg');
  if(feed&&row&&feed.contains(row))feedPlaceRow(feed,row,'end');
}
const FEED_BARS='.of-new,.new-messages,.of-clearall:not(.is-undo)';
function feedClearBox(feed){
  const b=feed.getBoundingClientRect();let top=b.top,bottom=b.bottom;
  for(const el of feed.querySelectorAll(FEED_BARS)){
    const s=getComputedStyle(el);if(s.position!=='sticky'||s.visibility==='hidden'||s.display==='none')continue;
    const r=el.getBoundingClientRect();if(!r.height)continue;
    if(r.top<=top+1&&r.bottom>top)top=r.bottom;else if(r.bottom>=bottom-1&&r.top<bottom)bottom=r.top;
  }
  return {top,bottom};
}
function feedPlaceRow(feed,row,where){
  const room=feedClearBox(feed),r=row.getBoundingClientRect(),gap=8,fits=r.height+gap<=room.bottom-room.top;
  const d=where==='end'&&fits?r.bottom+gap-room.bottom:where==='start'||!fits||r.top<room.top?r.top-room.top:r.bottom>room.bottom?r.bottom-room.bottom:0;
  if(Math.abs(d)>0.5)feed.scrollTop+=d;
}
let footFeed = null;
const footObserved = new Set();
const followFoot=typeof ResizeObserver==='function'?new ResizeObserver(()=>{
  const feed=document.querySelector('.conversation .feed'),r=S.route;
  if(!feed||r.view!=='channel'||r.threadId||r.messageId||S.pinned||!chronologicalConversation(channelById(r.channelId)))return;
  if(!latestPage(r.channelId)?.followingLatest)return;
  if(feed.querySelector('.seat-onboard-banner')&&!feed.querySelector('.msg'))return;
  if(feed.scrollHeight-feed.scrollTop-feed.clientHeight>1)feed.scrollTop=feed.scrollHeight;
  ofEdgeCut(feed);
}):null;
function watchFoot(feed){
  if(!followFoot)return;
  if(!feed||!feed.isConnected){
    if(footObserved.size||footFeed){followFoot.disconnect();footObserved.clear();footFeed=null;}
    return;
  }
  if(footFeed!==feed){
    if(footObserved.size||footFeed){followFoot.disconnect();footObserved.clear();}
    footFeed=feed;
  }
  const keep=new Set([feed,...feed.querySelectorAll(':scope > .msg')]);
  for(const el of footObserved){
    if(!keep.has(el)||!el.isConnected){followFoot.unobserve(el);footObserved.delete(el);}
  }
  for(const el of keep){
    if(!footObserved.has(el)){footObserved.add(el);followFoot.observe(el,{box:'border-box'});}
  }
}

function dmRowKey(el) {
  if (!(el instanceof Element)) return null;
  if (el.id) return 'id:' + el.id;
  const k = el.getAttribute('data-lifeline-id') || el.getAttribute('data-dm-key');
  return k ? 'k:' + k : null;
}
function captureOpenDetails(root) {
  const open = new Set();
  for (const d of root.querySelectorAll('details[open]')) {
    const sum = d.querySelector(':scope > summary')?.textContent?.trim().slice(0, 60) || '';
    open.add((d.className || '') + '|' + sum);
  }
  return open;
}
function restoreOpenDetails(root, open) {
  if (!open.size) return;
  for (const d of root.querySelectorAll('details:not([open])')) {
    const sum = d.querySelector(':scope > summary')?.textContent?.trim().slice(0, 60) || '';
    if (open.has((d.className || '') + '|' + sum)) d.open = true;
  }
}
function sameElementAttrs(a, b) {
  if (a.attributes.length !== b.attributes.length) return false;
  for (const attr of b.attributes) if (a.getAttribute(attr.name) !== attr.value) return false;
  return true;
}
function reconcileDmFeed(liveFeed, freshNodes) {
  const keyed = new Map();
  for (const child of liveFeed.children) {
    const k = dmRowKey(child);
    if (k && !keyed.has(k)) keyed.set(k, child);
  }
  // Drop obsolete leading rows before inserting. Moving every surviving
  // article past a removed row would blur its controls and retrigger layout.
  const incoming = new Set(freshNodes.map(dmRowKey));
  let changed = false;
  for (const [key, child] of keyed) if (!incoming.has(key)) {child.remove();changed=true;}
  let cursor = liveFeed.firstChild;
  for (const freshNode of freshNodes) {
    let node = freshNode;
    const k = dmRowKey(freshNode);
    const prior = k ? keyed.get(k) : null;
    if (prior && prior !== freshNode) {
      keyed.delete(k);
      const openDetails = captureOpenDetails(prior);
      if (openDetails.size) restoreOpenDetails(freshNode, openDetails);
      if (!sameElementAttrs(prior, freshNode) || prior.innerHTML !== freshNode.innerHTML) {
        for (const a of [...prior.attributes]) if (!freshNode.hasAttribute(a.name)) prior.removeAttribute(a.name);
        for (const a of [...freshNode.attributes]) if (prior.getAttribute(a.name) !== a.value) prior.setAttribute(a.name, a.value);
        prior.replaceChildren(...freshNode.childNodes);
        changed = true;
      }
      prior.__on = freshNode.__on;
      prior.__dmSignature = freshNode.__dmSignature;
      node = prior;
    }
    if (node !== cursor) {
      liveFeed.insertBefore(node, cursor);
      changed = true;
    }
    cursor = node.nextSibling;
  }
  while (cursor) {
    const next = cursor.nextSibling;
    cursor.remove();
    cursor = next;
    changed = true;
  }
  liveFeed.__dmUnchanged = !changed;
}

function collectRetainedSheetPairs(view) {
  const pairs = [];
  if (usageView.open) {
    const oldEl = $app.querySelector('#of-usage-sheet');
    const freshEl = view.querySelector('#of-usage-sheet');
    if (oldEl && freshEl) pairs.push({ oldEl, freshEl, state: usageView, bodyId: 'of-usage-body' });
  }
  if (swarmsView.open) {
    const oldEl = $app.querySelector('#of-swarms-sheet');
    const freshEl = view.querySelector('#of-swarms-sheet');
    if (oldEl && freshEl) pairs.push({ oldEl, freshEl, state: swarmsView, bodyId: 'of-swarms-body' });
  }
  return pairs;
}
function syncRetainedSheets(pairs) {
  for (const { oldEl, freshEl, state, bodyId } of pairs) {
    if (!oldEl?.isConnected || !freshEl) continue;
    state._syncedThisRender = true;
    const nextKey = freshEl.__sheetKey || '';
    if (!state.resetScroll && nextKey && oldEl.__sheetKey === nextKey) {
      continue;
    }
    const liveBody = oldEl.querySelector('#' + bodyId);
    const freshBody = freshEl.querySelector('#' + bodyId);
    if (!liveBody || !freshBody) {
      const keepTop = state.resetScroll ? 0 : (oldEl.scrollTop || 0);
      oldEl.replaceChildren(...freshEl.childNodes);
      oldEl.scrollTop = keepTop;
      state.scrollTop = keepTop;
      state.resetScroll = false;
      oldEl.__sheetKey = nextKey;
      continue;
    }
    const targetTop = state.resetScroll ? 0 : liveBody.scrollTop;
    const liveWrap = oldEl.querySelector('.of-usage, .swm-root');
    const freshWrap = freshEl.querySelector('.of-usage, .swm-root');
    if (liveWrap && freshWrap) {
      for (const a of [...liveWrap.attributes]) if (a.name !== 'style' && !freshWrap.hasAttribute(a.name)) liveWrap.removeAttribute(a.name);
      for (const a of [...freshWrap.attributes]) if (a.name !== 'style' && liveWrap.getAttribute(a.name) !== a.value) liveWrap.setAttribute(a.name, a.value);
    }
    const liveHead = oldEl.querySelector('.of-usage-head, .swm-head');
    const freshHead = freshEl.querySelector('.of-usage-head, .swm-head');
    if (liveHead && freshHead) {
      for (const a of [...liveHead.attributes]) if (a.name !== 'style' && !freshHead.hasAttribute(a.name)) liveHead.removeAttribute(a.name);
      for (const a of [...freshHead.attributes]) if (a.name !== 'style' && liveHead.getAttribute(a.name) !== a.value) liveHead.setAttribute(a.name, a.value);
      liveHead.replaceChildren(...freshHead.childNodes);
    }
    const bodyBound = liveBody.__onBound || (liveBody.__onBound = new Set(Object.keys(liveBody.__on || {})));
    const bodyOn = freshBody.__on || {};
    for (const type of Object.keys(bodyOn)) if (!bodyBound.has(type)) { bodyBound.add(type); liveBody.addEventListener(type, (e) => liveBody.__on?.[type]?.(e)); }
    liveBody.__on = bodyOn;

    const active = document.activeElement;
    const activeInBody = active && liveBody.contains(active) && active.id && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
    const freshControl = activeInBody ? freshBody.querySelector('#' + CSS.escape(active.id)) : null;
    if (!(freshControl && freshControl.tagName === active.tagName && retainNativeSharedView(liveBody, freshBody, [[active, freshControl]]))) {
      liveBody.replaceChildren(...freshBody.childNodes);
    }

    state.scrollTop = targetTop;
    state.resetScroll = false;
    liveBody.scrollTop = targetTop;
    oldEl.__sheetKey = nextKey;
    if (targetTop > 0) {
      const guardGen = ++state.scrollGuardGen;
      requestAnimationFrame(() => {
        if (state.scrollGuardGen !== guardGen || !state.open || state.resetScroll || !liveBody.isConnected) return;
        if (Math.abs(liveBody.scrollTop - targetTop) > 1) liveBody.scrollTop = targetTop;
      });
    }
  }
}
function keepWriting(view, retained = null) {
  const sheetPairs = collectRetainedSheetPairs(view);
  const sheetAnchors = sheetPairs.map((p) => [p.oldEl, p.freshEl]);
  if(miniReact.retain(view,$app,sheetAnchors)){syncRetainedSheets(sheetPairs);return true;}
  const focused=document.activeElement;
  const live=retained || (focused?.tagName==='SELECT'||focused?.classList.contains('office-composer-input')?focused:document.querySelector('.office-composer-input'));
  const writing = live && ((live.tagName === 'TEXTAREA' && live.classList.contains('office-composer-input')) || live.tagName === 'SELECT');
  const feedEl=view.querySelector('.conversation .feed');
  const chat=feedEl?.__chatCommit;
  const dm=!chat?feedEl?.__dmCommit:null;
  const ph=!chat&&!dm?feedEl?.__phCommit:null;
  const fy=!chat&&!dm&&!ph?feedEl?.__fyCommit:null;
  if (!writing || !live.id || !$app.contains(live)) {
    if (!sheetAnchors.length) return false;
    const fallbackAnchors = [...sheetAnchors];
    if (fy && fy.live.isConnected) fallbackAnchors.unshift([fy.live, fy.fresh]);
    else if (ph && ph.live.isConnected) fallbackAnchors.unshift([ph.live, ph.fresh]);
    else if (dm && dm.live.isConnected) fallbackAnchors.unshift([dm.live, dm.fresh]);
    else {
      if (chat) chat.fresh.append(...chat.nodes);
      if (dm) dm.fresh.append(...dm.nodes);
      if (ph) { ph.fresh.append(...ph.nodes); ph.fresh.__phKey = ph.key; }
      if (fy) { fy.fresh.append(...fy.nodes); fy.fresh.__fyKey = fy.key; }
    }
    if (retainNativeSharedView($app.firstElementChild, view, fallbackAnchors)) {
      if (fy && fy.live.isConnected) {
        if (fy.live.__fyKey !== fy.key) { const keepTop = fy.live.scrollTop; fy.live.replaceChildren(...fy.nodes); fy.live.__fyKey = fy.key; fy.live.scrollTop = keepTop; fy.live.__phUnchanged = false; }
        else fy.live.__phUnchanged = true;
      } else if (ph && ph.live.isConnected) {
        if (ph.live.__phKey !== ph.key) { const keepTop = ph.live.scrollTop; ph.live.replaceChildren(...ph.nodes); ph.live.__phKey = ph.key; ph.live.scrollTop = keepTop; ph.live.__phUnchanged = false; }
        else ph.live.__phUnchanged = true;
      } else if (dm && dm.live.isConnected) {
        reconcileDmFeed(dm.live, dm.nodes);
      }
      syncRetainedSheets(sheetPairs);
      return true;
    }
    return false;
  }
  const fresh = live.classList.contains('office-composer-input') ? view.querySelector('.office-console-dock .office-composer-input') : view.querySelector('#' + CSS.escape(live.id));
  if (!fresh || fresh.tagName !== live.tagName) {
    if (sheetAnchors.length) {
      if (chat) chat.fresh.append(...chat.nodes);
      if (dm) dm.fresh.append(...dm.nodes);
      if (ph) { ph.fresh.append(...ph.nodes); ph.fresh.__phKey = ph.key; }
      if (fy) { fy.fresh.append(...fy.nodes); fy.fresh.__fyKey = fy.key; }
      if (retainNativeSharedView($app.firstElementChild, view, sheetAnchors)) {
        syncRetainedSheets(sheetPairs);
        return true;
      }
    }
    return false;
  }
  const chain = (node, root) => {
    const out = [];
    for (let n = node; n; n = n.parentElement) {
      out.unshift(n);
      if (n === root) return out;
    }
    return null;
  };
  const retainComposerControls = Boolean(live.form?.dataset.consoleContext &&
    live.form.dataset.consoleContext === fresh.form?.dataset.consoleContext &&
    live.form.querySelector('.office-composer-more')?.open);
  if(chat&&chat.live.isConnected&&retainNativeSharedView($app.firstElementChild,view,[[live,fresh],[chat.live,chat.fresh],...sheetAnchors])){
    const keyed=new Map([...chat.live.children].filter(n=>n.matches('.msg[id]')).map(n=>[n.id,n])),replaced=new Map();
    let cursor=chat.live.firstChild,changed=false;
    for(const freshNode of chat.nodes){
      let node=freshNode;
      const prior=freshNode instanceof Element&&freshNode.matches('.msg[id]')?keyed.get(freshNode.id):null;
      if(prior&&prior!==freshNode){
        for(const a of [...prior.attributes])if(!freshNode.hasAttribute(a.name))prior.removeAttribute(a.name);
        for(const a of [...freshNode.attributes])if(prior.getAttribute(a.name)!==a.value)prior.setAttribute(a.name,a.value);
        prior.replaceChildren(...freshNode.childNodes);prior.__on=freshNode.__on;node=prior;replaced.set(freshNode,prior);changed=true;
      }
      if(node!==cursor){chat.live.insertBefore(node,cursor);changed=true;}cursor=node.nextSibling;
    }
    while(cursor){const next=cursor.nextSibling;cursor.remove();cursor=next;changed=true;}
    for(const entry of chat.fresh.__chatRows.values())entry.nodes=entry.nodes.map(n=>replaced.get(n)||n);
    chat.live.__chatRows=chat.fresh.__chatRows;chat.live.__chatUnchanged=!changed;
    if(retainComposerControls){const controls=live.form?.querySelector('.office-composer-more');if(controls)controls.open=true;}
    if(fresh.value!==live.value){live.value=fresh.value;if(typeof live.setSelectionRange==='function')live.setSelectionRange(live.value.length,live.value.length);}
    syncRetainedSheets(sheetPairs);
    return true;
  }
  if(dm&&dm.live.isConnected&&retainNativeSharedView($app.firstElementChild,view,[[live,fresh],[dm.live,dm.fresh],...sheetAnchors])){
    reconcileDmFeed(dm.live,dm.nodes);
    if(retainComposerControls){const controls=live.form?.querySelector('.office-composer-more');if(controls)controls.open=true;}
    if(fresh.value!==live.value){live.value=fresh.value;if(typeof live.setSelectionRange==='function')live.setSelectionRange(live.value.length,live.value.length);}
    syncRetainedSheets(sheetPairs);
    return true;
  }
  if(ph&&ph.live.isConnected&&retainNativeSharedView($app.firstElementChild,view,[[live,fresh],[ph.live,ph.fresh],...sheetAnchors])){
    if(ph.live.__phKey!==ph.key){
      const keepTop=ph.live.scrollTop;
      ph.live.replaceChildren(...ph.nodes);
      ph.live.__phKey=ph.key;
      ph.live.scrollTop=keepTop;
      ph.live.__phUnchanged=false;
    }else{
      ph.live.__phUnchanged=true;
    }
    if(retainComposerControls){const controls=live.form?.querySelector('.office-composer-more');if(controls)controls.open=true;}
    if(fresh.value!==live.value){live.value=fresh.value;if(typeof live.setSelectionRange==='function')live.setSelectionRange(live.value.length,live.value.length);}
    syncRetainedSheets(sheetPairs);
    return true;
  }
  if(fy&&fy.live.isConnected&&retainNativeSharedView($app.firstElementChild,view,[[live,fresh],[fy.live,fy.fresh],...sheetAnchors])){
    const actEl=document.activeElement;
    const typingInside=Boolean(actEl&&fy.live.contains(actEl)&&actEl.matches?.('textarea,input'));
    const activeId=typingInside&&actEl.id?actEl.id:null;
    const keepFocusedInput=Boolean(activeId&&fy.nodes.some(n=>n instanceof Element&&(n.id===activeId||n.querySelector?.('#'+CSS.escape(activeId)))));
    if(fy.live.__fyKey!==fy.key&&!keepFocusedInput){
      const keepTop=fy.live.scrollTop;
      fy.live.replaceChildren(...fy.nodes);
      fy.live.__fyKey=fy.key;
      fy.live.scrollTop=keepTop;
      fy.live.__phUnchanged=false;
    }else{
      fy.live.__phUnchanged=true;
    }
    if(retainComposerControls){const controls=live.form?.querySelector('.office-composer-more');if(controls)controls.open=true;}
    if(fresh.value!==live.value){live.value=fresh.value;if(typeof live.setSelectionRange==='function')live.setSelectionRange(live.value.length,live.value.length);}
    syncRetainedSheets(sheetPairs);
    return true;
  }
  if(chat)chat.fresh.append(...chat.nodes);
  if(dm){dm.fresh.append(...dm.nodes);delete dm.fresh.__dmCommit;}
  if(ph){ph.fresh.append(...ph.nodes);ph.fresh.__phKey=ph.key;}
  if(fy){fy.fresh.append(...fy.nodes);fy.fresh.__fyKey=fy.key;}
  if(sheetAnchors.length&&retainNativeSharedView($app.firstElementChild,view,[[live,fresh],...sheetAnchors])){
    if(retainComposerControls){const controls=live.form?.querySelector('.office-composer-more');if(controls)controls.open=true;}
    if(fresh.value!==live.value){live.value=fresh.value;if(typeof live.setSelectionRange==='function')live.setSelectionRange(live.value.length,live.value.length);}
    syncRetainedSheets(sheetPairs);
    return true;
  }
  const before = chain(live, $app.firstElementChild);
  const after = chain(fresh, view);
  if (!before || !after || before.length !== after.length || before.some((n, i) => n.tagName !== after[i].tagName)) return false;
  for (let i = 0; i < before.length; i++) {
    const o = before[i];
    const n = after[i];
    for (const a of [...o.attributes]) if (a.name !== 'style' && !n.hasAttribute(a.name)) o.removeAttribute(a.name);
    for (const a of [...n.attributes]) if (a.name !== 'style' && o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
    const bound = o.__onBound || (o.__onBound = new Set(Object.keys(o.__on || {})));
    const on = n.__on || {};
    for (const type of Object.keys(on)) if (!bound.has(type)) { bound.add(type); o.addEventListener(type, (e) => o.__on && o.__on[type] && o.__on[type](e)); }
    o.__on = on;
    if (i === before.length - 1) break;
    const keep = before[i + 1];
    const kids = [...n.childNodes];
    const stationary=corner?.state.open?(o.classList.contains('office-console-shell')?o.querySelector(':scope > #main'):o.id==='main'?o.querySelector(':scope > .office-reading-pane'):null):null;
    if(stationary){const index=kids.findIndex(c=>c instanceof Element&&(stationary.id?c.id===stationary.id:c.classList.contains('office-reading-pane')));if(index>=0)kids[index]=stationary;}
    const at = kids.indexOf(after[i + 1]);
    for (const c of [...o.childNodes]) if (c !== keep&&c!==stationary) c.remove();
    for (let j = 0; j < at; j++) o.insertBefore(kids[j], keep);
    for (let j = at + 1; j < kids.length; j++) o.append(kids[j]);
  }
  if (retainComposerControls) {
    const controls = live.form?.querySelector('.office-composer-more');
    if (controls) controls.open = true;
  }
  if (fresh.value !== live.value) {
    live.value = fresh.value;
    if (typeof live.setSelectionRange === 'function') live.setSelectionRange(live.value.length, live.value.length);
  }
  return true;
}

function renderLoading() {
  return h(
    'section',
    { class: 'office-loading boot' },
    h('div', { class: 'office-loading-content' },
      createStaffmorLoadingBrand({document}),
      h('div', { class: 'office-loading-stage', 'aria-hidden': 'true' },
        h('div', { class: 'office-loading-page' },
          h('div', { class: 'office-loading-page-head' }),
          h('div', { class: 'office-loading-page-body' },
            h('div', { class: 'office-loading-page-rail' }),
            h('div', { class: 'office-loading-page-lines' }, h('span'), h('span'), h('span')))),
        h('img', { class: 'office-loading-character', src: '/art/staffmor-loading.webp', alt: '' })),
      h('h1', null, 'Loading your office…'),
      h('p', null, 'Preparing your conversations and workspace.')),
  );
}

function renderReconnecting() {
  const page = renderLoading();
  page.setAttribute('role', 'status');
  page.querySelector('h1').textContent = 'Staffmor — reconnecting…';
  page.querySelector('h1 + p')?.remove();
  return page;
}

function renderMissing() {
  return h('div', { class: 'home' }, notice('error', S.error || 'That organization could not be opened.'), h('p', null, h('a', { href: '#/' }, 'Back to your organizations')));
}

function renderEntryShell(content) {
  content.classList.add('workspace-global-page', 'owner-company-entry');
  content.querySelector('.welcome')?.classList.add('workspace-global-header');
  const currentOrg=S.orgs?.find(o=>o.id===S.org?.org?.id);
  return h('div',{class:'shell office-console-shell owner-workspace-shell owner-entry-shell'},
    h('main',{class:'main office-main',id:'main'},h('div',{class:'office-reading-pane'},
      h('div',{id:'workspace-reading',class:'office-reading-body'},renderOwnerWorkspace({orgId:null,
        scopeKey:officeTag()+':entry:'+String(S.owner),pageKey:S.route.view+':'+(S.route.templateId||''),
        homeHref:currentOrg?'#/org/'+encodeURIComponent(currentOrg.id):'#/',settingsHref:null,
        content,agents:[],notices:null,setup:null,navigationContent:h('div',null,h('a',{href:'#/'},'Companies'),currentOrg&&h('a',{href:'#/org/'+encodeURIComponent(currentOrg.id)},'Back to '+currentOrg.name))})))));
}
function renderHome() {
  const templates = S.meta ? S.meta.templates : [];
  return h(
    'div',
    { class: 'home' },
    h('div', {class:'office-entry-brand'}, createStaffmorLoadingBrand({document})),
    h(
      'header',
      { class: 'welcome' },
      pose('welcome', 'Staffmor waving hello'),
      h('div', null, h('h1', { class: 'lede' }, 'Hi, I’m Staffmor.'), h('p', { class: 'promise' }, !S.meta || guideState().step === 1 ? 'What would you like a hand with?' : 'Let’s make work easier.')),
    ),
    S.error && notice('error', S.error),
    S.orgs.length > 0 &&
      h(
        'section',
        { class: 'org-list', 'aria-labelledby': 'your-orgs' },
        h('div', { class: 'section-head' }, h('h2', { id: 'your-orgs' }, 'Your organizations')),
        S.orgs.map((o) =>
          h(
            'a',
            { class: 'org-row', href: '#/org/' + encodeURIComponent(o.id) },
            h('div', null, h('div', null, h('strong', null, o.name)), h('div', { class: 'sub' }, ((n) => n + (n === 1 ? ' seat' : ' seats'))(o.seatsUsed ?? o.enabledSeats) + ', you included · created ' + when(o.createdAt))),
            h('span', { class: 'btn quiet' }, 'Open'),
          ),
        ),
      ),
    S.meta && renderGuidedSetup(),
    h(
      'details',
      { class: 'panel more-teams' },
      h('summary', null, h('strong', null, 'More ways to start'), h('span', { class: 'hint' }, ' · other starting teams, a saved org chart or setup file')),
      h(
        'div',
        { class: 'templates' },
        templates
          .filter((t) => t.id !== 'company-starter')
          .map((t) =>
            h(
              'button',
              { class: 'template', type: 'button', onclick: () => go('#/new/' + encodeURIComponent(t.id)) },
              h('h3', null, t.name),
              h('p', null, t.summary),
              t.seats.length ? h('ul', null, t.seats.map((x) => h('li', null, h('span', null, x.name + ' · ' + x.job), platformChip(x.platform)))) : h('p', null, 'No seats yet: you add them.'),
            ),
          ),
      ),
      h(
        'div',
        { class: 'btn-row' },
        h('label', { class: 'btn' }, 'Import an org chart…', h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: onImport })),
        h('label', { class: 'btn' }, 'Use a saved setup file…', h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: onSetupFile })),
      ),
      h('p', { class: 'hint' }, 'An org chart holds seats, platforms and channels. A setup file holds the answers you gave during signup. Neither carries messages, payments or connections.'),
    ),
  );
}



async function onImport(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  let chart;
  try {
    chart = JSON.parse(await file.text());
  } catch {
    S.error = 'That file is not a readable org chart (it is not valid JSON).';
    return render();
  }
  try {
    const snap = await api('POST', '/api/orgs/import', chart);
    S.org = snap;observeSnapshotAppearance(snap);
    S.messages.clear();
    toast('Imported ' + snap.org.name + '.',{kind:'success'});
    go('#/org/' + encodeURIComponent(snap.org.id));
  } catch (e) {
    S.error = 'Import failed: ' + e.message;
    render();
  }
}

async function onSetupFile(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  let answers;
  try {
    answers = JSON.parse(await file.text());
  } catch {
    S.error = 'That file is not a readable setup file (it is not valid JSON).';
    return render();
  }
  await createFromAnswers(answers);
}

async function createFromAnswers(answers) {
  try {
    const snap = await api('POST', '/api/orgs', { answers });
    S.org = snap;observeSnapshotAppearance(snap);
    S.messages.clear();
    S.guide = null;
    local.remove(setupKey());
    local.set('staffmor.branding-intro.'+snap.org.id,true);
      toast(snap.org.name + ' is ready.',{kind:'success'});
    go('#/org/' + encodeURIComponent(snap.org.id));
  } catch (e) {
    S.error = e.message;
    render();
  }
}

function guideState() {
  if (!S.guide) {
    const saved = local.get(setupKey());
    const work = saved && S.meta.workTypes.find((w) => w.id === saved.workType);
    const team = work && teamFor(work.id);
    const refs = team ? team.seats.map((x) => x.ref) : [];
    const ownWords = saved && typeof saved.ownWords === 'string' ? saved.ownWords.slice(0, 1000) : '';
    S.guide = work && team && [1, 2, 'adjust', 3, 'help'].includes(saved.step)
      ? {
          step: saved.step,
          workType: work.id,
          helpFirst: Array.isArray(saved.helpFirst) ? saved.helpFirst.filter((id) => work.help.some((x) => x.id === id)) : [],
          note: typeof saved.note === 'string' ? saved.note.slice(0, 1000) : '',
          keep: Array.isArray(saved.keep) ? refs.filter((ref) => saved.keep.includes(ref)) : null,
          platforms: Object.fromEntries(Object.entries(saved.platforms || {}).filter(([ref, pid]) => refs.includes(ref) && (pid === 'claude' || pid === 'chatgpt'))),
          orgName: typeof saved.orgName === 'string' ? saved.orgName.slice(0, S.meta.limits.orgName) : '',
          assistant: null,
          choiceLabel: typeof saved.choiceLabel === 'string' ? saved.choiceLabel.slice(0, 1000) : '',
          fromWords: saved.fromWords === true,
          ownWords,
        }
      : { step: 1, workType: null, helpFirst: [], note: '', keep: null, platforms: {}, orgName: '', assistant: null, ownWords };
    S.saved.setup = setupHasContent() ? true : null;
  }
  return S.guide;
}

function teamFor(workTypeId) {
  const w = S.meta.workTypes.find((x) => x.id === workTypeId);
  return w ? S.meta.templates.find((t) => t.id === w.template) : null;
}

function answersFrom(g) {
  const team = teamFor(g.workType);
  const refs = team.seats.map((x) => x.ref);
  return {
    format: 'staffmor.setup-answers',
    version: 1,
    workType: g.workType,
    helpFirst: g.helpFirst,
    note: g.note,
    orgName: g.orgName || undefined,
    team: { keep: g.keep || refs, platforms: g.platforms },
    assistant: g.assistant,
    source: 'local-web-setup',
  };
}

function renderGuidedSetup() {
  const g = guideState();
  saveSetup();
  const work = g.workType && S.meta.workTypes.find((x) => x.id === g.workType);
  const team = work && teamFor(work.id);
  const say = (...kids) => h('div', { class: 'turn staffmor' }, h('img', { src: AVATAR, alt: '' }), h('div', { class: 'bubble' }, ...kids));
  const you = (text, step) =>
    h('div', { class: 'turn you' }, h('div', { class: 'bubble' }, text, ' ', h('button', { class: 'btn quiet change', type: 'button', onclick: () => ((g.step = step), render()) }, 'Change')));
  const wrap = (turns) => h('section', { class: 'panel setup', 'aria-labelledby': 'setup-head' }, h('h2', { id: 'setup-head', class: 'visually-hidden' }, 'Set up your team'), turns);
  const link = (label, href) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
  const turns = [];
  const choose = (workType, label, fromWords = false) => {
    if (g.workType !== workType) Object.assign(g, { keep: null, platforms: {} });
    Object.assign(g, { workType, choiceLabel: label, fromWords, step: 2 });
    render();
  };

  const workLabel = (w) => (S.meta.firstChoices.find((c) => c.workType === w.id) || {}).label || { content: 'Make content', software: 'Build an app', sales: 'Find customers' }[w.id] || w.label;
  if (g.step === 1 || !work) {
    const onWords = async (ev) => {
      ev.preventDefault();
      const words = (g.ownWords || '').trim();
      if (!words) return;
      let templateId = null;
      try {
        templateId = (await api('POST', '/api/suggest', { description: words })).templateId;
      } catch {
      }
      const w = S.meta.workTypes.find((x) => x.template === templateId && x.id !== 'general') || S.meta.workTypes.find((x) => x.id === 'general');
      g.note = words;
      choose(w.id, words, true);
    };
    const primary = S.meta.firstChoices.map((c) => S.meta.workTypes.find((w) => w.id === c.workType)).filter(Boolean);
    const other = S.meta.workTypes.filter((w) => !primary.includes(w));
    const choice = (w) => h('button', { class: 'reply' + (g.workType === w.id ? ' chosen' : ''), type: 'button', onclick: () => choose(w.id, workLabel(w)) }, workLabel(w));
    turns.push(
      h('div', { class: 'replies familiar-choices', role: 'group', 'aria-label': 'What would you like a hand with?' }, primary.map(choice)),
      other.length && h('details', { class: 'setup-more', open: g.more || null, ontoggle: (e) => (g.more = e.currentTarget.open) }, h('summary', null, 'Something more specific?'), h('div', { class: 'replies', role: 'group', 'aria-label': 'Other kinds of work' }, other.map(choice))),
      h(
        'form',
        { class: 'composer-row own-words', onsubmit: onWords },
        h('label', { class: 'field' }, h('span', null, 'Or tell me in your own words'), h('input', { type: 'text', id: 'setup-words', maxlength: 1000, value: g.ownWords || '', placeholder: 'For example: I sell candles online and want more customers', oninput: (e) => {
          g.ownWords = e.target.value;
          saveSetup();
        } })),
        h('button', { class: 'btn', type: 'submit' }, 'Go'),
      ),
      draftStatus(g.ownWords, 'setup'),
      h('p', { class: 'hint personal-entry' }, h('strong', null, 'Building something for yourself?'), ' Say it in your own words, for example a research dashboard, a habit tracker or a game for your family.'),
    );
    return wrap(turns);
  }
  turns.push(you(g.choiceLabel || work.label, 1));

  const refs = team.seats.map((x) => x.ref);
  const keep = g.keep || refs;
  const kept = team.seats.filter((x) => keep.includes(x.ref));
  const limit = S.meta.entitlement.plan.enabledSeatLimit;
  const seatsLine = 'With you, that makes ' + (kept.length + 1) + (limit == null ? ' seats' : ' of your ' + limit + ' seats') + ". I'm included, and you can change anyone later.";
  if (g.step === 2) {
    turns.push(
      say(h('p', null, h('strong', null, 'Here’s the team I’d start with.'), ' A useful starting mix for your work:'), h('ul', { class: 'team-plain' }, kept.map((x) => h('li', null, h('strong', null, x.name), h('span', null, x.job)))), h('p', { class: 'hint' }, seatsLine)),
      !g.fromWords &&
        h(
          'label',
          { class: 'field note-field' },
          h('span', null, 'Anything they should know first? (optional) Keep it short; you can change this later.'),
          h('textarea', { id: 'setup-note', maxlength: 1000, value: g.note, placeholder: 'For example: we launch the winter scents in November.', oninput: (e) => {
            g.note = e.target.value;
            saveSetup();
          } }),
          draftStatus(g.note, 'setup'),
        ),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'button', id: 'use-team', onclick: () => ((g.step = 3), render()) }, 'Use this team'), h('button', { class: 'btn quiet', type: 'button', onclick: () => ((g.step = 'adjust'), render()) }, 'Change the team')),
    );
    return wrap(turns);
  }
  if (g.step === 'adjust') {
    turns.push(
      say(h('p', null, 'Keep who you want, and pick where each one works. Claude and ChatGPT can work side by side.'), h('p', { class: 'hint' }, seatsLine)),
      h(
        'div',
        { class: 'team-pick' },
        team.seats.map((x) => {
          const on = keep.includes(x.ref);
          const platform = g.platforms[x.ref] || x.platform;
          return h(
            'div',
            { class: 'pick-row' + (on ? '' : ' off') },
            h('label', { class: 'pick-name' }, h('input', { type: 'checkbox', checked: on, onchange: (e) => {
              const next = new Set(g.keep || refs);
              if (e.target.checked) next.add(x.ref);
              else next.delete(x.ref);
              g.keep = refs.filter((r) => next.has(r));
              render();
            } }), h('span', null, h('strong', null, x.name), h('small', null, x.job))),
            h(
              'div',
              { class: 'segmented', role: 'group', 'aria-label': 'Where ' + x.name + ' works' },
              ['claude', 'chatgpt'].map((pid) =>
                h('button', { type: 'button', class: 'seg ' + pid + (platform === pid ? ' on' : ''), 'aria-pressed': String(platform === pid), disabled: !on, onclick: () => ((g.platforms = { ...g.platforms, [x.ref]: pid }), render()) }, platformLabel(pid)),
              ),
            ),
          );
        }),
      ),
      h('label', { class: 'field' }, h('span', null, 'Name (optional)'), h('input', { type: 'text', id: 'setup-name', maxlength: S.meta.limits.orgName, value: g.orgName, placeholder: team.orgName, oninput: (e) => {
        g.orgName = e.target.value;
        saveSetup();
      } })),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'button', disabled: kept.length === 0 && team.seats.length > 0, onclick: () => ((g.step = 3), render()) }, 'Use this team')),
    );
    return wrap(turns);
  }
  turns.push(you(kept.length ? 'Use this team: ' + kept.map((x) => x.name).join(', ') : 'Start with no agents', 2));

  const create = (e, assistant) => {
    g.assistant = assistant;
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Setting up your team…';
    createFromAnswers(answersFrom(g));
  };
  turns.push(
    say(
      h('p', null, h('strong', null, 'Which desktop app will you use?'), ' Your team works through an app on your computer, using your own AI account. Start in either one; you can add the other later.'),
      h(
        'ul',
        { class: 'hint setup-requirements' },
        h('li', null, h('strong', null, 'Codex'), ': a ChatGPT account with Codex access. Free and Go desktop access depends on OpenAI\'s rollout; ChatGPT Plus is the paid starting option (US$20/month).'),
        h('li', null, h('strong', null, 'Claude Code'), ': Claude Pro or higher (US$20/month billed monthly). Claude Free does not include Claude Code.'),
        h('li', null, 'Staffmor and your AI provider bill you separately, and your provider\'s usage limits still apply. ', link('ChatGPT plans', 'https://learn.chatgpt.com/docs/pricing'), ' · ', link('Claude plans', 'https://claude.com/pricing')),
      ),
    ),
  );
  if (g.step === 3) {
    turns.push(
      h(
        'div',
        { class: 'replies', role: 'group', 'aria-label': 'Your AI app' },
        S.meta.assistants.map((a) => h('button', { class: 'reply', type: 'button', onclick: (e) => create(e, a.id) }, a.label)),
        h('button', { class: 'reply', type: 'button', onclick: () => ((g.step = 'help'), render()) }, 'Neither yet'),
      ),
      h('p', { class: 'hint' }, 'You can change your team later.'),
    );
    return wrap(turns);
  }
  turns.push(you('Neither yet', 3));
  turns.push(
    say(
      h('p', null, 'No problem. You need one of these two apps; either works, and you can add the other later.'),
      h(
        'ul',
        { class: 'app-options' },
        h('li', null, h('strong', null, 'Codex'), ', from OpenAI. It needs a ChatGPT account with Codex access: Free and Go desktop access depends on OpenAI\'s rollout, and ChatGPT Plus (US$20/month) is the paid starting option. ', link('Set up Codex on desktop', 'https://learn.chatgpt.com/docs/quickstart')),
        h('li', null, h('strong', null, 'Claude Code'), ', from Anthropic. It needs Claude Pro or higher (US$20/month billed monthly); Claude Free does not include it. ', link('Set up Claude Code on desktop', 'https://code.claude.com/docs/en/desktop-quickstart')),
      ),
      h('p', { class: 'hint' }, 'You sign in inside the app itself; Staffmor never asks for your password. Each company bills you directly, separately from Staffmor. ', link('ChatGPT plans', 'https://learn.chatgpt.com/docs/pricing'), ' · ', link('Claude plans', 'https://claude.com/pricing'), '.'),
    ),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'button', onclick: (e) => create(e, null) }, 'Set up my team now'), h('button', { class: 'btn quiet', type: 'button', onclick: () => ((g.step = 3), render()) }, 'I have one after all')),
  );
  return wrap(turns);
}

function renderNew() {
  const t = S.meta && S.meta.templates.find((x) => x.id === S.route.templateId);
  if (!t) return h('div', { class: 'home' }, notice('error', 'That starting team does not exist.'), h('a', { href: '#/' }, 'Back'));
  const onSubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const button = ev.target.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const snap = await api('POST', '/api/orgs', { templateId: t.id, name: fd.get('name'), description: fd.get('mission') });
      S.org = snap;observeSnapshotAppearance(snap);
      S.messages.clear();
      local.set('staffmor.branding-intro.'+snap.org.id,true);
      toast(snap.org.name + ' is ready.',{kind:'success'});
      go('#/org/' + encodeURIComponent(snap.org.id));
    } catch (e) {
      S.error = e.message;
      render();
    }
  };
  return h(
    'div',
    { class: 'home' },
    h('p', null, h('a', { href: '#/' }, '← All starting teams')),
    h('header', { class: 'welcome' }, pose('listen', ''), h('div', null, h('p', { class: 'lede' }, 'Splendid. A ' + t.name.toLowerCase() + ' it is.'), h('p', { class: 'promise' }, 'Name the organization and tell your seats what it is for. You can change both at any time.'))),
    S.error && notice('error', S.error),
    h(
      'form',
      { class: 'panel form', onsubmit: onSubmit },
      h('label', { class: 'field' }, h('span', null, 'Organization name'), h('input', { type: 'text', name: 'name', required: true, maxlength: S.meta.limits.orgName, value: t.orgName, autocomplete: 'organization' })),
      h(
        'label',
        { class: 'field' },
        h('span', null, 'What is it for? (optional)'),
        h('textarea', { name: 'mission', maxlength: S.meta.limits.mission, placeholder: 'For example: Keep our customers happy and our books in order while I focus on new clients.' }),
      ),
      t.seats.length > 0 &&
        h('div', { class: 'field' }, h('span', null, 'Seats you will start with'), h('div', { class: 'chips' }, t.seats.map((s) => h('span', { class: 'chip ' + (PLATFORM_CLASS[s.platform] || '') }, s.name + ' · ' + s.job)))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'submit' }, 'Create organization'), h('a', { class: 'btn quiet', href: '#/' }, 'Cancel')),
    ),
  );
}

const guideKey = () => 'staffmor.guide-hidden.' + officeTag();
const narrowQuery = matchMedia('(max-width: 1100px)');
const phoneQuery = matchMedia('(max-width: 760px)');
const menuQuery = matchMedia('(max-width: 820px)');
let breakpointFrame = null;
const renderBreakpoint = () => {
  if (breakpointFrame !== null) return;
  breakpointFrame = requestAnimationFrame(() => {breakpointFrame = null;if(S.route)render();});
};
phoneQuery.addEventListener('change', renderBreakpoint);
narrowQuery.addEventListener('change', () => {
  S.guideOpen = false;
  S.contextOpen = false;
  renderBreakpoint();
});
function hideGuide() {
  local.set(guideKey(), true);
  closeGuideDrawer();
}
function showGuide() {
  S.guideOpen = true;
  render();
  document.querySelector('.guide .guide-close')?.focus();
}
function closeGuideDrawer(rerender = true) {
  if (!S.guideOpen) return;
  S.guideOpen = false;
  if (rerender) {
    render();
    document.querySelector('.guide-toggle')?.focus();
  }
}
function trapGuideFocus(e) {
  if (e.key === 'Escape') {e.preventDefault();e.stopPropagation();return closeGuideDrawer();}
  if (e.key !== 'Tab') return;
  const items = [...e.currentTarget.querySelectorAll('a[href], button:not([disabled])')];
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
  else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
}

const inertWhile = (on, el) => {
  if (on) el.setAttribute('inert', '');
  return el;
};

function renderConsole() {
  const answering = answeringItem();
  if (answering) return answerComposer(answering);
  if (S.route.view === 'channel') {
    const channel = channelById(S.route.channelId);
    if (channel) return renderComposer(channel);
  }
  return homeComposer();
}

function renderShell() {
  let view;
  if (S.route.view === 'seat') view = renderSeatEditor();
  else if (S.route.view === 'channel') view = ['office','conversation'].includes(miniReact.mode)?h('div',{'data-native-react-tools-retained':''}):renderChannel();
  else if (S.route.view === 'inbox') view = renderInbox();
  else if (S.route.view === 'team') view = renderTeam();
  else if (S.route.view === 'devices') view = renderDevicesPage();
  else if (S.route.view === 'settings') view = renderSettingsPage();
  else if (S.route.view === 'setup') view = renderOverview();
  else view = renderOverview();
  if(S.route.view==='overview'&&S.owner===true){
    const homeTeam=officeRail();if(homeTeam)homeTeam.classList.add('of');
    view=h('div',{class:'team-home-layout'},h('button',{type:'button',class:'team-home-open btn','aria-haspopup':'dialog',hidden:S.teamOpen?'':null,onclick:openTeam},'Team'),view,homeTeam);
  }
  if(['team','devices','settings'].includes(S.route.view)&&S.owner===true){
    const rail=officeRail();
    view=h('div',{class:'conversation of wp-frame'+(rail?' has-team-rail has-rail':'')},view,rail);
  }
  const channel = S.route.view === 'channel' ? channelById(S.route.channelId) : null;
  thoughtsFollow(channel);
  const narrow = narrowQuery.matches;
  const minimized = panelMinimized();
  const thread = Boolean(channel&&S.route.threadId&&isChat(channel));
  const reactContent = miniReact.available && ['office','conversation'].includes(miniReact.mode);
  const feedback = isChat(channel) ? historyFeedback(channel) : null;
  const drawer = (thread||narrow) && S.contextOpen;
  const guide = Boolean(S.guideOpen);
  const blocked = guide;
  const cls = ['shell', 'office-console-shell','office-boundaries','office-crafted-console','has-global-navigation'];
  if(miniReact.available)cls.push('has-native-react-workspace');
  if(miniReact.mode==='conversation')cls.push('has-native-react-conversation');
  if (S.route.view === 'overview') cls.push('attention-shell', 'daily-shell');
  cls.push('owner-workspace-shell');
  if(thread) view=renderThread(channel);
  if(S.route.view!=='overview'&&S.route.view!=='setup') view=renderOwnerWorkspace({orgId:S.org.org.id,companyName:S.org.org.name,logo:lookNow()?.logo,taskControls:ownerTaskControls,
    pageKey:S.route.view+':'+(S.route.channelId||''),content:reactContent?miniReact.slot():view,overview:S.overview,agents:enabledSeats(),
    homeHref:homeHref(),settingsHref:homeHref()+'/settings',officeHref:officeFeedHref(),officeCurrent:officeFeedCurrent(),originalHref:item=>chatHref(item.channelId,item.id),rail:S.owner===true?officeRail:null});
  if (isChat(channel)) cls.push('conversation-shell');
  if (channel?.kind==='direct')cls.push('office-direct-chat');
  if (S.owner===true&&channel&&roomFilterable(channel)&&roomFilterFor(channel.id).kind==='foryou'&&personalOffice(channel))cls.push('is-personal-hub-view');

  if(thread)cls.push('has-thread',threadWide?'thread-wide':'thread-compact');

  const menu = Boolean(S.menuOpen && menuQuery.matches);
  if (menu) cls.push('office-navigation-open');
  return h(
    'div',
    { class: cls.join(' ') },
    inertWhile(blocked, renderGlobalNavigation()),
    inertWhile(blocked, renderRail()),
    h('main', { class: 'main office-main', id: 'main', inert: guide || menu ? '' : null, 'data-office-layer':'drawer-face','data-office-layer-edge':'bottom' },
      h('div', { class: 'office-reading-pane' + (isChat(channel) ? ' office-history-region' : '') },
        S.error && !(channel && S.readErrors.get(historyErrorKey(channel.id)) === S.error) && notice('error', S.error),
        feedback,
        h('div', {id:'workspace-reading',class:'office-reading-body',inert:S.teamOpen||usageView.open||swarmsView.open||clisView.open||papercutsView.open||deliveryView.open?'':null,'aria-label':'Conversation reading region'},h('div',{'data-native-legacy-view':''},view))),
      h('div', { id:'workspace-console',class: 'office-console-dock',inert:ownerWorkspace.messagesOpen||S.teamOpen||usageView.open||swarmsView.open||clisView.open||papercutsView.open||deliveryView.open?'':null },corner?.state.privateFocused?corner.placeholder():[channel&&!thread&&!answeringItem()?dmProposalBar(channel,S.route.selectedTaskId):null,renderConsole()]),
      usageBottomBar(),
      teamSheet(),usageSheet(),swarmsSheet(),clisSheet(),papercutsSheet(),deliverySheet()),
    corner?.draw(),

    h('button', { class: 'office-navigation-backdrop', type: 'button', hidden:!menu, 'aria-label': 'Close navigation', tabindex: '-1', 'data-office-layer':'drawer-scrim', onclick: () => setMenu(false) }),
    guide && h('button', { class: 'guide-scrim as-drawer', type: 'button', 'aria-label': 'Close the guide for now', tabindex: '-1', onclick: () => closeGuideDrawer() }),
    guide ? renderGuide(true) : null,
  );
}

const globalPages=createGlobalPages({h,button:(label,fn,attrs={})=>h('button',{type:'button',...attrs,onclick:fn},label)});
const globalNavigation=createGlobalNavigation({h});
function renderGlobalNavigation(){
 const base=homeHref();
 const routes=Object.fromEntries(['home','devices','settings'].map(key=>{
  const href=key==='home'?base:base+'/'+key;
  return [key,{href,open:()=>go(href)}];
 }));
 const active=S.route.view==='overview'?'home':S.route.view;
 const nav=globalNavigation({active,routes,onNavigate:()=>{S.menuOpen=false;S.contextOpen=false;S.focusDestination=true;}});nav.dataset.officeLayer='drawer-nav';return nav;
}
const macApp={state:'',build:'',file:''};
function macDownload(){
 if(!/Macintosh/.test(navigator.userAgent)||navigator.maxTouchPoints>1)return null;
 if(!macApp.state){macApp.state='busy';fetch('/download/mac.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(m=>{
  if(m&&typeof m.build==='string'&&/^[A-Za-z0-9._-]+\.zip$/.test(m.file||'')){macApp.build=m.build;macApp.file=m.file;macApp.state='ok';render();}else macApp.state='none';
 },()=>{macApp.state='none';});}
 if(macApp.state!=='ok')return null;
 return h('p',{class:'mac-download'},h('a',{class:'btn',id:'mac-download',href:'/download/'+macApp.file,download:macApp.file},'Download for Mac'));
}
function renderDevicesPage(){
 const list=devicesHere(),error=devicesErrorHere(),mine=(list?.devices||[]).filter(d=>d.memberId===ownerMemberId());
 return globalPages.page('devices',[deviceLinkBlock(),macDownload(),
  S.owner===true&&mine.length?h('ul',{class:'device-list wp-devices'},mine.map(d=>h('li',{},
    h('span',{},d.name||'A device'),
    h('button',{class:'btn quiet',type:'button',onclick:()=>disconnectDevice(d)},'Disconnect')))):null,
  error?h('p',{class:'hint',role:'status'},'Couldn\u2019t read your devices. '+error):null,
  renderSnapshotPublication({h,receipt:list?.snapshotPublication,devices:list?.devices,owner:S.owner===true,disclosure:workbenchDisclosure,
   onRefresh:async()=>{await loadDevices();if(S.route.view==='devices')render();}})]);
}
const learningCaptureChoices=new Map();
function learningCaptureChoice(){
 if(S.owner!==true||!S.org)return null;
 const orgId=S.org.org.id,ownerId=ownerMemberId(),tag=officeTag(),scope=JSON.stringify([tag,orgId,ownerId]);
 if(!ownerId)return null;
 if(!learningCaptureChoices.has(scope)){
  const key='staffmor.learning-capture-choice.v1.'+scope;
  learningCaptureChoices.set(scope,createLearningCaptureChoice({scope:{orgId,ownerId},
   current:()=>S.owner===true&&S.org?.org.id===orgId&&ownerMemberId()===ownerId&&officeTag()===tag,
   load:()=>{const raw=localStorage.getItem(key);return raw===null?null:JSON.parse(raw);},save:value=>local.set(key,value),makeId:newKey,
   read:()=>api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/learning/capture'),
   write:body=>api('POST','/api/orgs/'+encodeURIComponent(orgId)+'/learning/capture',body),
   changed:()=>{if(S.route.view==='settings')render();}}));
 }
 return learningCaptureChoices.get(scope);
}
function renderLearningCaptureChoice(){
 const choice=learningCaptureChoice();if(!choice)return null;choice.ensure();const state=choice.snapshot();
 const busy=['checking','saving'].includes(state.phase),known=state.value&&state.phase==='ready';
 const status=state.error||(state.phase==='saving'?'Saving your choice…':state.phase==='checking'?'Checking learning status…':known?(state.value.enabled?'Lesson collection is on.':'Lesson collection is off.'):'Learning status is not yet verified.');
 const action=state.pending?h('button',{class:'btn quiet',type:'button',disabled:busy,'data-focus':'learning-capture-original',onclick:()=>choice.retry()},'Check original choice'):
  known?h('button',{class:'btn quiet',type:'button','data-focus':'learning-capture-choice',onclick:()=>choice.choose(!state.value.enabled)},state.value.enabled?'Stop collecting lessons':'Collect lessons from completed work'):
   h('button',{class:'btn quiet',type:'button',disabled:busy||state.phase==='blocked','data-focus':'learning-capture-check',onclick:()=>choice.retry()},'Check again');
 return {title:'Learning',key:'learning',description:'Collect useful lessons from completed work for review. Collection does not change instructions or share private work.',
  content:settingsPresentation.row({key:'learning-capture',label:'Lessons from completed work',control:h('div',{},action,h('p',{class:'workspace-settings-description',role:'status','aria-live':'polite'},status))})};
}
const learningReviewChoices=new Map(),learningReviewDrafts=new Map(),learningReviewRooms=new Map();
function renderLearningReviewChoice(){
 if(S.owner!==true||!S.org)return null;
 const orgId=S.org.org.id,ownerId=ownerMemberId(),tag=officeTag(),context=JSON.stringify([tag,orgId,ownerId]);
 if(!ownerId)return null;
 const available=S.org.channels.filter(c=>c.kind==='room'&&!c.private&&!c.conversation||c.kind==='direct'&&c.memberId===ownerId);
 const anchorKey='staffmor.learning-review-anchor.v1.'+context;
 let channelId=learningReviewRooms.get(context)||local.get(anchorKey,null);
 if(channelId&&!available.some(c=>c.id===channelId)){
  const prior=local.get('staffmor.learning-review-choice.v1.'+context+'|'+channelId,null);
  if(prior?.command)return {title:'Review lessons',key:'learning-review',description:'Your original review choice still needs confirmation. Its original conversation is no longer available in this window.',content:h('p',{class:'workspace-settings-description',role:'status'},'No replacement choice has been sent. Restore access to check the original choice.')};
 }
 const shared=available.filter(c=>c.kind==='room'),rooms=[shared.find(c=>c.id===channelId)||intakeRoom(shared)||shared[0],available.find(c=>c.kind==='direct'&&c.id===channelId)||available.find(c=>c.kind==='direct')].filter(Boolean);
 if(!rooms.length)return null;
 if(!rooms.some(c=>c.id===channelId)){channelId=(intakeRoom(rooms)||rooms[0]).id;}
 learningReviewRooms.set(context,channelId);
 const key=context+'|'+channelId,scope={orgId,ownerId,channelId};
 if(!learningReviewChoices.has(key)){
  const journalKey='staffmor.learning-review-choice.v1.'+key,url='/api/orgs/'+encodeURIComponent(orgId)+'/learning/review/'+encodeURIComponent(channelId);
  learningReviewChoices.set(key,createLearningReviewChoice({scope,
   current:()=>S.owner===true&&S.org?.org.id===orgId&&ownerMemberId()===ownerId&&officeTag()===tag&&learningReviewRooms.get(context)===channelId,
   load:()=>{const raw=localStorage.getItem(journalKey);return raw===null?null:JSON.parse(raw);},save:value=>local.set(anchorKey,channelId)&&local.set(journalKey,value),makeId:newKey,
   read:original=>api('GET',url+'?owner=1'+(original?'&original='+encodeURIComponent(original):'')),
   write:request=>api('POST',url,{operation:'configure',request}),
   changed:()=>{if(S.route.view==='settings')render();}}));
 }
 const choice=learningReviewChoices.get(key);choice.ensure();const state=choice.snapshot(),value=state.value;
 const busy=['checking','saving'].includes(state.phase),known=value&&state.phase==='ready';
 if(known&&(!learningReviewDrafts.has(key)||learningReviewDrafts.get(key).revision!==value.revision))learningReviewDrafts.set(key,{revision:value.revision,reviewers:(value.policy?.reviewers||[]).filter(id=>value.reviewers.some(x=>x.id===id)),days:7});
 const draft=learningReviewDrafts.get(key)||{reviewers:[],days:7};
 const status=state.error||(state.phase==='saving'?'Saving who can review…':state.phase==='checking'?'Checking lesson review…':known?(value.enabled?'Lesson review is enabled until '+new Date(value.policy.expiresAt).toLocaleDateString()+'.':'Lesson review is off.'):'Lesson review is not yet verified.');
 const submit=e=>{e.preventDefault();choice.choose({enabled:true,reviewers:draft.reviewers,expiresAt:Date.now()+draft.days*86400000});};
 const controls=state.pending?h('button',{class:'btn quiet',type:'button',disabled:busy,'data-focus':'learning-review-original',onclick:()=>choice.retry()},'Check original review choice'):
  known?h('form',{class:'form',onsubmit:submit},
   h('fieldset',{disabled:busy},h('legend',{},'Who can review lessons?'),value.reviewers.map(r=>h('label',{class:'pick-row'},
    h('input',{type:'checkbox',name:'reviewer',value:r.id,checked:draft.reviewers.includes(r.id),onchange:e=>{draft.reviewers=e.target.checked?[...draft.reviewers,r.id]:draft.reviewers.filter(id=>id!==r.id);learningReviewDrafts.set(key,draft);render();}}),r.name+(r.kind==='owner'?' (you)':'')))),
   h('label',{for:'learning-review-expiry'},'Allow reviews for'),h('select',{id:'learning-review-expiry',disabled:busy,onchange:e=>{draft.days=Number(e.target.value);learningReviewDrafts.set(key,draft);}},[1,7,30].map(n=>h('option',{value:String(n),selected:draft.days===n},n+' day'+(n===1?'':'s')))),
   h('div',{class:'workspace-settings-controls'},h('button',{class:'btn quiet',type:'submit',disabled:busy||!draft.reviewers.length||draft.reviewers.length>8,'data-focus':'learning-review-enable'},value.enabled?'Save reviewers':'Enable lesson review'),
    value.enabled?h('button',{class:'btn quiet',type:'button',disabled:busy,'data-focus':'learning-review-disable',onclick:()=>choice.choose({enabled:false,reviewers:value.policy.reviewers.filter(id=>value.reviewers.some(x=>x.id===id)).length?value.policy.reviewers.filter(id=>value.reviewers.some(x=>x.id===id)):[ownerId],expiresAt:Date.now()+86400000})},'Stop reviews'):null)):
   h('button',{class:'btn quiet',type:'button',disabled:busy||state.phase==='blocked','data-focus':'learning-review-check',onclick:()=>choice.retry()},'Check again');
 return {title:'Review lessons',key:'learning-review',description:'Choose who can review lessons in this scope. Reviewers keep their existing access; each learned version needs a separate approval.',
  content:[settingsPresentation.row({key:'learning-review-scope',label:'Review scope',control:h('select',{id:'learning-review-scope','aria-label':'Scope for lesson review',disabled:busy||Boolean(state.pending),onchange:e=>{learningReviewRooms.set(context,e.target.value);local.set(anchorKey,e.target.value);render();}},rooms.map(c=>h('option',{value:c.id,selected:c.id===channelId},c.kind==='direct'?'Your private conversations':'Shared office conversations')))}),
   h('div',{'data-settings-row':'learning-review-reviewers'},controls,h('p',{class:'workspace-settings-description',role:'status','aria-live':'polite'},status))]};
}
const ownerModelPort=createNativeModelSettingsPort({request:api,organization:()=>S.org?.org.id});
const ownerModelSettings=createModelSettingsClient({scope:()=>S.owner===true&&S.org?JSON.stringify([S.org.org.id,ownerMemberId()]):null,organization:()=>S.org?.org.id,allowed:()=>S.owner===true&&Boolean(S.org),read:ownerModelPort.read,save:ownerModelPort.save,changed:()=>{if(S.route.view==='settings')render();}});
const ownerModelUI=createModelSettingsUI({h,client:ownerModelSettings,presentation:settingsPresentation});ownerModelUI.changed(()=>{if(S.route.view==='settings')render();});
customerBugClient=createCustomerBugReportClient({request:(method,suffix,body,{signal,current}={})=>api(method,orgPath()+suffix,body,{signal,current}),scope:()=>S.owner===true&&S.org?JSON.stringify([officeTag(),S.org.org.id,ownerMemberId()]):null,changed:()=>{if(S.route.view==='settings'){if(S.owner!==true||!refreshCustomerBugReportCard({document,render:()=>customerBugUI.render()}))render();}}});
const customerBugUI=createCustomerBugReportUI({h,client:customerBugClient});
function powerModulesEnabled(){
  const saved=local.get('staffmor.power-modules');
  if(saved===true||saved===false)return saved;
  return Boolean(S.meta?.powerModulesDefault);
}
function urlBase64ToUint8Array(base64String){
  const pad='='.repeat((4-base64String.length%4)%4);
  const raw=atob((base64String+pad).replace(/-/g,'+').replace(/_/g,'/'));
  const out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out;
}
const settingsPush={orgId:null,loading:false,busy:false,data:null,browserEndpoint:null,status:'',error:''};
async function loadSettingsPush(force=false){
  if(S.owner!==true||!S.org)return;
  const orgId=S.org.org.id;
  if(!force&&settingsPush.orgId===orgId&&(settingsPush.loading||settingsPush.data))return;
  settingsPush.orgId=orgId;settingsPush.loading=true;settingsPush.error='';
  try{
    const r=await api('GET',orgPath()+'/push/status');
    settingsPush.data=r.push||null;
    if('serviceWorker' in navigator&&'PushManager' in window){
      const reg=await navigator.serviceWorker.getRegistration();
      const sub=await reg?.pushManager?.getSubscription();
      settingsPush.browserEndpoint=sub?.endpoint||null;
    }
  }catch(e){settingsPush.error=e?.message||'Could not check push notifications.';}
  settingsPush.loading=false;
  if(S.route.view==='settings')render();
}
async function enableSettingsPush(){
  if(settingsPush.busy||!S.org)return;
  settingsPush.busy=true;settingsPush.error='';settingsPush.status='';render();
  try{
    if(!('serviceWorker' in navigator)||!('PushManager' in window)||typeof Notification==='undefined'){
      throw new Error('This browser does not support Web Push notifications.');
    }
    const perm=await Notification.requestPermission();
    if(perm!=='granted')throw new Error('Notification permission was not granted.');
    if(!settingsPush.data?.publicKey){const r=await api('GET',orgPath()+'/push/status');settingsPush.data=r.push||null;}
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(settingsPush.data.publicKey)});
    const json=sub.toJSON();
    const saved=await api('POST',orgPath()+'/push/subscribe',{endpoint:json.endpoint,keys:json.keys,label:navigator.platform||navigator.userAgent.slice(0,40)});
    settingsPush.data=saved.push||settingsPush.data;
    settingsPush.browserEndpoint=json.endpoint;
    settingsPush.status='Push notifications enabled on this device.';
  }catch(e){settingsPush.error=e?.message||'Could not enable push notifications.';}
  settingsPush.busy=false;render();
}
async function disableSettingsPush(){
  if(settingsPush.busy||!S.org)return;
  settingsPush.busy=true;settingsPush.error='';settingsPush.status='';render();
  try{
    let endpoint=settingsPush.browserEndpoint;
    if('serviceWorker' in navigator){
      const reg=await navigator.serviceWorker.getRegistration();
      const sub=await reg?.pushManager?.getSubscription();
      if(sub){endpoint=sub.endpoint;await sub.unsubscribe().catch(()=>{});}
    }
    if(endpoint){
      const r=await api('DELETE',orgPath()+'/push/subscribe',{endpoint});
      settingsPush.data=r.push||settingsPush.data;
    }
    settingsPush.browserEndpoint=null;
    settingsPush.status='Push notifications turned off on this device.';
  }catch(e){settingsPush.error=e?.message||'Could not disable push notifications.';}
  settingsPush.busy=false;render();
}
async function testSettingsPush(){
  if(settingsPush.busy||!S.org)return;
  settingsPush.busy=true;settingsPush.error='';settingsPush.status='';render();
  try{
    const r=await api('POST',orgPath()+'/push/test',{});
    const d=r.delivery||{};
    settingsPush.status=d.sent>0?`Sent test notification to ${d.sent} device${d.sent===1?'':'s'}.`:'No subscribed devices received the test alert.';
  }catch(e){settingsPush.error=e?.message||'Test notification failed.';}
  settingsPush.busy=false;render();
}
const settingsRelay={loaded:false,loading:false,busy:false,data:null,url:'',token:'',status:'',error:''};
async function loadSettingsRelay(force=false){
  if(S.owner!==true)return;
  if(!force&&(settingsRelay.loaded||settingsRelay.loading))return;
  settingsRelay.loading=true;settingsRelay.error='';
  try{
    const r=await api('GET','/api/cloud-relay');
    settingsRelay.data=r.cloudRelay||null;
    if(!settingsRelay.url&&settingsRelay.data?.brokerUrl)settingsRelay.url=settingsRelay.data.brokerUrl;
    settingsRelay.loaded=true;
  }catch(e){settingsRelay.error=e?.message||'Could not check Cloud Relay status.';}
  settingsRelay.loading=false;
  if(S.route.view==='settings')render();
}
async function saveSettingsRelay(e){
  e?.preventDefault?.();
  if(settingsRelay.busy)return;
  settingsRelay.busy=true;settingsRelay.error='';settingsRelay.status='';render();
  try{
    const payload={brokerUrl:settingsRelay.url.trim(),enabled:true};
    if(settingsRelay.token.trim())payload.token=settingsRelay.token.trim();
    const r=await api('POST','/api/cloud-relay',payload);
    settingsRelay.data=r.cloudRelay||null;
    settingsRelay.token='';
    settingsRelay.status=settingsRelay.data?.connected?'Connected to Cloud Relay.':'Cloud Relay saved.';
  }catch(err){settingsRelay.error=err?.message||'Could not connect Cloud Relay.';}
  settingsRelay.busy=false;render();
}
async function disconnectSettingsRelay(){
  if(settingsRelay.busy)return;
  settingsRelay.busy=true;settingsRelay.error='';settingsRelay.status='';render();
  try{
    const r=await api('DELETE','/api/cloud-relay');
    settingsRelay.data=r.cloudRelay||null;
    settingsRelay.status='Cloud Relay disconnected.';
  }catch(err){settingsRelay.error=err?.message||'Could not disconnect Cloud Relay.';}
  settingsRelay.busy=false;render();
}
function renderSettingsPage(){
 const o=S.org,base=homeHref();
 if(S.owner===true){void loadSettingsPush();void loadSettingsRelay();}
 const writer=appearanceIntent(),state=writer?.snapshot(),look=state?.value||LOOKS.get(o.org.id);
 const agents=S.owner===true?{title:'Team & devices',key:'agents',content:h('div',{class:'workspace-settings-controls'},h('a',{class:'btn',id:'settings-add-agent',href:base+'/seat/new'},'Add an agent'),h('a',{class:'btn',id:'settings-devices-link',href:base+'/devices'},'Connected devices'))}:null;
 const pushCount=settingsPush.data?.count||0,pushHere=Boolean(settingsPush.browserEndpoint);
 const pushSection=S.owner===true?{title:'For You alerts (Web Push)',key:'push-notifications',description:'Receive instant browser and mobile home-screen alerts when an agent posts a decision or urgent alert in For You.',content:[
   h('div',{class:'workspace-settings-controls'},
     pushHere?h('button',{type:'button',class:'btn quiet',id:'settings-push-disable',disabled:settingsPush.busy,onclick:disableSettingsPush},'Turn off on this device'):h('button',{type:'button',class:'btn',id:'settings-push-enable',disabled:settingsPush.busy||settingsPush.loading,onclick:enableSettingsPush},settingsPush.busy?'Enabling…':'Enable push alerts'),
     pushCount>0?h('button',{type:'button',class:'btn quiet',id:'settings-push-test',disabled:settingsPush.busy,onclick:testSettingsPush},'Send test alert'):null),
   h('p',{class:'workspace-settings-description',role:'status'},settingsPush.error||settingsPush.status||(pushCount>0?`Active on ${pushCount} device${pushCount===1?'':'s'}${pushHere?' (including this browser)':''}.`:'Off. Enable once per browser or installed phone app.'))
 ]}:null;
 const rData=settingsRelay.data;
 const relayStateText=rData?.connected?'Connected'+(rData.remoteUrl?' — '+rData.remoteUrl:''):rData?.localOnly&&rData?.enabled?'Saved, paused in local-only mode':rData?.configured&&rData?.enabled?'Connecting…'+(rData.lastError?' ('+rData.lastError+')':''):'Not connected (local computer only)';
 const relaySection=S.owner===true?{title:'Remote access (Cloud Relay)',key:'cloud-relay',description:'Open your local office from your phone or another computer over an outbound encrypted tunnel—no open firewall ports or SSH required.',content:[
   h('p',{class:'workspace-settings-description',id:'settings-cloud-relay-status',role:'status'},relayStateText),
   h('form',{class:'form',onsubmit:saveSettingsRelay},
     h('label',{class:'field'},h('span',{},'Broker URL'),h('input',{type:'url',id:'settings-cloud-relay-url',placeholder:'wss://relay.example.com/broker/v1/office',value:settingsRelay.url,disabled:settingsRelay.busy,oninput:e=>{settingsRelay.url=e.target.value;}})),
     h('label',{class:'field'},h('span',{},rData?.hasToken?'Relay token (leave blank to keep saved)':'Relay token'),h('input',{type:'password',id:'settings-cloud-relay-token',placeholder:'Paste relay token',value:settingsRelay.token,disabled:settingsRelay.busy,oninput:e=>{settingsRelay.token=e.target.value;}})),
     h('div',{class:'workspace-settings-controls'},
       h('button',{type:'submit',class:'btn',id:'settings-cloud-relay-connect',disabled:settingsRelay.busy},settingsRelay.busy?'Connecting…':rData?.configured?'Update connection':'Connect Cloud Relay'),
       rData?.configured?h('button',{type:'button',class:'btn quiet',id:'settings-cloud-relay-disconnect',disabled:settingsRelay.busy,onclick:disconnectSettingsRelay},'Disconnect'):null)),
   settingsRelay.error||settingsRelay.status?h('p',{class:'workspace-settings-description',role:'status'},settingsRelay.error||settingsRelay.status):null
 ].filter(Boolean)}:null;
 const pmOn=powerModulesEnabled();
 const modulesSection=S.owner===true?{title:'Workspace modules',key:'power-modules',description:'Keep the office focused on For You, Shipped, Skills, Team, and Chat—or turn on advanced coordination panels (Swarms, Delivery, CLIs, Papercuts).',content:[
   h('div',{class:'workspace-settings-controls'},
     h('button',{type:'button',class:'btn quiet',id:'settings-power-modules-toggle','aria-pressed':String(pmOn),onclick:()=>{local.set('staffmor.power-modules',!pmOn);render();}},pmOn?'Hide power modules':'Show power modules')),
   h('p',{class:'workspace-settings-description',role:'status'},pmOn?'Power modules are visible in the navigation bar and team rail.':'Focused mode is active. Turn on anytime for Swarms, Delivery, CLIs, and Papercuts.')
 ]}:null;
 const content=settingsPresentation.settings({
  officeAppearance:{known:Boolean(look),canEdit:S.owner===true,value:look,phase:state?.phase||'idle',message:state?.message,
    onPreset:writer&&S.owner===true?id=>writer.choose(id):null,
    onRetry:writer&&['failed','held'].includes(state.phase)&&S.owner===true?()=>writer.retry():null,
    onCustomize:S.owner===true&&!state?.pending?()=>openLookEditor():null},
  displayMode:{value:themeChoice(),onChoose:setTheme},
  preferences:[agents,pushSection,relaySection,modulesSection].filter(Boolean),updates:null,help:null,diagnosticContent:null
 });
 const modelPane=ownerModelUI.render();if(modelPane)content.insertBefore(modelPane,content.firstElementChild);
 const agentsPane=content.querySelector('[data-settings-section="agents"]');if(agentsPane)content.insertBefore(agentsPane,content.firstElementChild.nextSibling);
 const appearanceReaction=S.owner===true&&state
  ?state.phase==='saving'&&state.pending&&state.latest?'appearance-preview'
   :state.phase==='saved'&&!state.pending&&!state.latest&&!state.active?'appearance-saved':null
  :null;
 if(appearanceReaction)content.querySelector('.workspace-settings-save-state')?.prepend(reactionPortrait(appearanceReaction));
 const disclosure=content.querySelector('[data-disclosure="settings-diagnostics"]'),scope=JSON.stringify([officeTag(),o.org.id,ownerMemberId()]);
 if(disclosure){disclosure.open=local.get('staffmor.settings-diagnostics.'+scope)===true;disclosure.addEventListener('toggle',()=>local.set('staffmor.settings-diagnostics.'+scope,disclosure.open));}
 return globalPages.page('settings',content);
}

const RAIL_ICONS = {
  home: 'M3 11 12 3l9 8M5 9v12h5v-7h4v7h5V9',
  tools: 'M4 7h16M4 17h16M8 4v6M16 14v6',
  inbox: 'M4 13h4l2 3h4l2-3h4M6 4h12l2 9v7H4v-7z',
};
const railIcon = (name) => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', RAIL_ICONS[name]);
  svg.append(p);
  return h('span', { class: 'rail-icon', 'aria-hidden': 'true' }, svg);
};
const SOCIAL = [
  { id: 'discord', label: 'Staffmor on Discord', href: 'https://discord.gg/fSp428Wv2', d: 'M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.1.246.198.373.292a.077.077 0 0 1-.007.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .031-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z' },
  { id: 'x', label: 'Staffmor on X', href: 'https://x.com/staffmor', d: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932zM17.61 20.644h2.039L6.486 3.24H4.298z' },
  { id: 'linkedin', label: 'Staffmor on LinkedIn', href: 'https://www.linkedin.com/company/staffmor/', d: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' },
];
function renderSocial() {
  const links = SOCIAL.filter((x) => x.href);
  if (!links.length) return null;
  const ns = 'http://www.w3.org/2000/svg';
  return h('nav', { class: 'rail-social', 'aria-label': 'Staffmor community' }, links.map((x) => {
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', x.d);
    svg.append(p);
    return h('a', { class: 'rail-social-link', href: x.href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': x.label, title: x.label }, svg);
  }));
}

function renderRail() {
  const o = S.org;
  const base = homeHref();
  const here = location.hash;
  const chats = projectedChats();
  const waiting = chats && chats.inbox ? chats.inbox.pending : 0;
  const directOf = (seatId) => o.channels.find((c) => c.kind === 'direct' && c.seatId === seatId) || null;
  const team = projectTeam(chats && chats.team ? chats.team : enabledSeats().map((x) => ({ seatId: x.id, name: x.name, job: x.job, platform: x.platform, channelId: directOf(x.id)?.id || null, unread: 0, kind: 'direct' })),wpIndex(),wpSide());
  const rooms = chats ? chats.others : o.channels.filter((c) => c.kind !== 'direct' && !c.conversation).map((c) => ({ channelId: c.id, name: c.name, unread: 0, kind: 'room' }));
  const countRows=notificationRows(chats);
  const unreadOf = (list) => (chats ? notificationTotal(list.map(r=>({...r,unread:notificationCount(countRows,r.channelId,r.unread)}))) : null);
  const notificationView=chats?notificationSummary(countRows):null;
  const staffmor = chats && chats.staffmor;
  const staffmorUnread=staffmor?notificationCount(countRows,staffmor.channelId,staffmor.unread):null;
  const staffmorHref = staffmor ? chatHref(staffmor.channelId) : base + '/direct/staffmor';
  const inStaffmor = Boolean(staffmor && S.route.view === 'channel' && S.route.channelId === staffmor.channelId);
  return h(
    'aside',
    {
      class: 'rail daily-rail compact-rail' + (S.menuOpen ? ' open' : '') + (S.railCollapsed ? ' rail-collapsed' : ''),
      onclick: (e) => {
        if (S.menuOpen && e.target.closest('a[href]')) {
          S.menuOpen = false;
          queueMicrotask(render);
        }
      },
    },
    h(
      'div',
      { class: 'rail-inner', 'data-office-layer':'drawer-nav' },
      h('div',{class:'office-drawer-header','data-office-layer':'drawer-face-header','data-office-layer-edge':'top','data-navigation-gesture-region':'drawer'},
      h(
        'div',
        { class: 'rail-top' },
        h('button', { class: 'btn menu-toggle office-navigation-toggle', type: 'button', 'aria-expanded': String(S.menuOpen), 'aria-controls': 'rail-nav', 'aria-label': S.menuOpen ? 'Close navigation' : 'Open navigation', onclick: () => setMenu(!S.menuOpen) }, h('span', { class: 'menu-glyph office-menu-glyph', 'aria-hidden': 'true' })),
        brandFor(),
        h('button', { class: 'btn rail-collapse-toggle', type: 'button', 'aria-expanded': String(!S.railCollapsed), onclick: () => { S.railCollapsed = !S.railCollapsed; render(); } }, S.railCollapsed ? 'Show rail' : 'Hide rail'),
      )),
      h(
        'div',
        { class: 'nav-wrap', id: 'rail-nav' },
        h(
          'div',
          { class: 'org-switch' },
          lookNow()?.logo?h('div',{class:'office-drawer-brand'},brandFor()):h('span', { class: 'org-mark', 'aria-hidden': 'true' }, initialsOf(o.org.name)),
          h('div', { class: 'org-copy' }, h('span', { class: 'nav-label' }, 'Organization'), h('strong', { class: 'org-name', title: o.org.name }, o.org.name)),
          h('button', { class: 'org-toggle', type: 'button', 'aria-label': 'Switch organization or start another', title: 'Switch organization', onclick: () => go('#/') }, '⌄'),
        ),
        h('div', { class: 'rail-navigation' },
        h(
          'nav',
          { class: 'nav rail-permanent', 'aria-label': 'Workspace' },

          h('div', { class: 'chat-row is-direct is-staffmor' + (inStaffmor ? ' is-selected' : ''), 'data-channel-id': 'staffmor' },
            h('a', { class: 'chat-label', href: staffmorHref, 'aria-label': 'Open Staffmor conversation', 'aria-current': inStaffmor ? 'page' : null, 'aria-describedby': S.owner !== false ? 'activity-staffmor' : null },
              h('img', { src: AVATAR, alt: '' }), h('span', { class: 'rail-name' }, 'Staffmor'), S.owner !== false ? activityMark('staffmor', 'Staffmor') : null, staffmorUnread ? h('span', { class: 'count', title: staffmorUnread + ' unread' }, staffmorUnread) : null),
            h('button', { class: 'chat-actions-toggle', type: 'button', 'aria-expanded': String(S.chatMenu === 'staffmor'), 'aria-controls': 'chat-actions-staffmor', 'aria-label': 'Staffmor conversation options', onclick: () => {
              const open = S.chatMenu === 'staffmor';
              S.chatMenu = open ? null : 'staffmor';
              render();
              if (!open) document.querySelector('#chat-actions-staffmor button')?.focus();
            } }, '⋯'),
            S.chatMenu === 'staffmor' && h('div', { class: 'chat-actions', id: 'chat-actions-staffmor', onkeydown: (e) => { if (e.key === 'Escape') ((S.chatMenu = null), render()); } },
              panelMinimized() && !narrowQuery.matches && h('button', { class: 'btn', type: 'button', onclick: () => ((S.chatMenu = null), openStaffmorGuide()) }, 'Open Staffmor chat'),
              h('button', { class: 'btn', type: 'button', onclick: () => ((S.chatMenu = null), showGuide()) }, 'Show guide')),
          ),
          chats && chats.inbox &&
            h('a', { class: 'rail-inbox', href: base + '/inbox', 'aria-current': S.route.view === 'inbox' ? 'page' : null }, railIcon('inbox'), h('span', { class: 'rail-name' }, 'Answer inbox'), waiting ? h('span', { class: 'count attention', title: waiting + (waiting === 1 ? ' request waits' : ' requests wait') + ' on your answer' }, waiting) : null),
          h('details',{class:'rail-utilities',open:S.toolsOpen,ontoggle:e=>{S.toolsOpen=e.currentTarget.open;}},
            h('summary',null,'Conversation tools'),
          chats && S.owner !== false &&
            h('button', { class: 'rail-clear-notifications', type: 'button', 'data-notification-total':notificationView?.total, 'aria-label':notificationView?'Clear '+notificationView.total+' notifications':'Clear notifications', disabled: notificationClears.pending(notificationScope()) || !notificationView?.total || null, onclick: clearNotifications }, h('span', { class: 'rail-icon', 'aria-hidden': 'true' }), h('span', { class: 'rail-name' }, 'Clear notifications'),notificationView?.total?h('span',{class:'count',title:notificationView.total+' unread in this office'},notificationView.total):null)),
          S.notifyNote && S.notifyNote.orgId === o.org.id && h('p', { class: 'rail-note office-rail-notify-status', role: 'status' }, S.notifyNote.text,S.notifyNote.retry?h('button',{type:'button',class:'btn quiet',onclick:S.notifyNote.retry},'Retry notification acknowledgment'):null),
        ),
        h('div', { class: 'rail-groups' },
          S.railNote && S.railNote.orgId === o.org.id && h('p', { class: 'rail-note office-rail-order-status', role: 'status' }, S.railNote.text, ' ', h('button', { class: 'btn quiet', type: 'button', onclick: () => ((S.railNote = null), render()) }, 'OK')),
          chats && chats.pinned.length > 0 && railGroup('pinned', 'Pinned', unreadOf(chats.pinned), chatList(chats.pinned, 'pinned',countRows), { class: 'pinned-chats', 'aria-label': 'Pinned conversations' }),
          ...(() => {
            const teamSection = team.length > 0 && railSection('team', 'Team', railGroup('team', 'Team', notificationView?.categories.team??null, chatList(team, 'team',countRows), { class: 'team-disclosure' }));
            const channelSection = railSection('channels', 'Channels', railGroup('channels', 'Channels', notificationView?.categories.channels??null, chatList(rooms, 'others',countRows), { 'aria-label': 'Channels' }));
            return sectionOrderNow() === 'channels-first' ? [channelSection, teamSection] : [teamSection, channelSection];
          })(),
        ),
        ),
        S.addingChannel && S.route.view!=='settings' && renderAddChannel(),

        !narrowQuery.matches && panelMinimized() && h('button', { class: 'btn quiet context-toggle rail-context-toggle', type: 'button', 'aria-controls': 'staffmor-corner', 'aria-label': 'Open Staffmor chat', onclick: openStaffmorGuide }, 'Staffmor!'),
      ),
      renderSocial(),
    ),
  );
}
function setMenu(open) {
  if(menuQuery.matches&&drawerMotion){if(open)drawerMotion.open();else drawerMotion.close();return;}
  S.menuOpen = open;
  render();
  if (!open) document.querySelector('.menu-toggle')?.focus({ preventScroll: true });
  else document.querySelector('.workspace-global-nav a')?.focus({preventScroll:true});
}
document.addEventListener('keydown', (e) => {
  if(e.defaultPrevented||e.isComposing||e.keyCode===229||homePairDialog)return;
  if(e.key==='F6'){e.preventDefault();return focusWorkspaceSection(e.shiftKey?-1:1);}
  if(e.key==='Escape'){
    if(deliveryView.open){e.preventDefault();return closeDelivery();}
    if(swarmsView.open){e.preventDefault();return closeSwarms();}
    if(papercutsView.open){e.preventDefault();return closePapercuts();}
    if(clisView.open){e.preventDefault();return closeClis();}
    if(usageView.open){e.preventDefault();return closeUsage();}
    if(S.menuOpen&&menuQuery.matches){e.preventDefault();return setMenu(false);}
    if(S.guideOpen){e.preventDefault();return closeGuideDrawer();}
    if(S.contextOpen){e.preventDefault();return closeContextDrawer();}
    if(S.route.threadId){e.preventDefault();return closeThread();}
  }
  if(e.key==='Tab'&&S.menuOpen&&menuQuery.matches){
    const items=[...document.querySelectorAll('.workspace-global-nav a[href],.rail a[href],.rail button:not([disabled]),.rail input,.rail select')].filter(el=>el.getClientRects().length);
    const first=items[0],last=items.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
  }
});
document.addEventListener('click', (e) => {
  const tools = document.querySelector('.rail-tools[open]');
  if (tools && !tools.contains(e.target)) {
    tools.open = false;
    S.toolsOpen = false;
  }
});

function chatList(rows, list, countRows = notificationRows(projectedChats())) {
  return h('ul', { class: 'chat-list', 'data-list': list }, rows.map((r, i) => chatRow({...r,unread:notificationCount(countRows,r.channelId,r.unread)}, i, rows, list)));
}
const rowKey = (r) => r.channelId || 'seat-' + r.seatId;
function gripIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 12 16');
  svg.setAttribute('aria-hidden', 'true');
  for (const [x, y] of [[3, 3], [9, 3], [3, 8], [9, 8], [3, 13], [9, 13]]) {
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('cx', x);
    c.setAttribute('cy', y);
    c.setAttribute('r', '1.4');
    svg.append(c);
  }
  return svg;
}
const clearDropMarks = () => document.querySelectorAll('.chat-row.drop-before, .chat-row.drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
let rowPressedOn = null;
const ROW_CONTROLS = 'button, .chat-actions, input, select, textarea, a.btn';
function chatRow(r, i, rows, list) {
  const key = rowKey(r);
  const open = S.chatMenu === key;
  const selected = Boolean(S.route.view === 'channel' && r.channelId && S.route.channelId === r.channelId);
  const menuId = 'chat-actions-' + key;
  const owner = S.owner !== false;
  const direct = r.kind === 'direct';
  const movable = list === 'pinned' || list === 'others';
  const close = () => {
    S.chatMenu = null;
    render();
    document.querySelector('.chat-row[data-channel-id="' + key + '"] .chat-actions-toggle')?.focus();
  };
  const href = r.channelId ? chatHref(r.channelId) : homeHref() + '/direct/' + encodeURIComponent(r.seatId);
  const seat = direct ? seatById(r.seatId || (channelById(r.channelId) || {}).seatId) : null;
  const title = (direct ? r.name : conversationLabel(channelById(r.channelId)||r)) + (seat ? ' · ' + seat.job : '') + (r.reason && list === 'others' && S.chats && S.chats.mode === 'priority' ? ' · ' + r.reason : '');
  const label = direct ? r.name : conversationLabel(channelById(r.channelId)||r);
  const mark = seat && owner ? activityMark(seat.id, r.name) : null;
  return h(
    'li',
    {
      class: 'chat-row' + (direct ? ' is-direct' : '') + (selected ? ' is-selected' : '') + (S.drag && S.drag.id === key ? ' is-dragging' : '') + (movable && owner ? ' is-movable' : ''),
      'data-channel-id': key,
      ...(movable && owner
        ? {
            draggable: 'true',
            onpointerdown: (e) => (rowPressedOn = e.target),
            ondragstart: (e) => {
              if (rowPressedOn && rowPressedOn.closest && rowPressedOn.closest(ROW_CONTROLS)) return e.preventDefault();
              S.drag = { id: key, list };
              const row = e.currentTarget;
              row.classList.add('is-dragging');
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', key);
              e.dataTransfer.setDragImage(row, 16, row.offsetHeight / 2);
            },
            ondragend: (e) => {
              S.drag = null;
              rowPressedOn = null;
              clearDropMarks();
              e.currentTarget.classList.remove('is-dragging');
            },
          }
        : {}),
      ondragover: (e) => {
        if (!S.drag || S.drag.list !== list || S.drag.id === key) return;
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        const before = e.clientY < box.top + box.height / 2;
        if (!e.currentTarget.classList.contains(before ? 'drop-before' : 'drop-after')) {
          clearDropMarks();
          e.currentTarget.classList.add(before ? 'drop-before' : 'drop-after');
        }
      },
      ondragleave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('drop-before', 'drop-after');
      },
      ondrop: (e) => {
        e.preventDefault();
        const drag = S.drag;
        const after = e.currentTarget.classList.contains('drop-after');
        clearDropMarks();
        S.drag = null;
        if (!drag || drag.list !== list || drag.id === key || !movable) return render();
        const ids = rows.map((x) => x.channelId).filter((x) => x !== drag.id);
        ids.splice(ids.indexOf(r.channelId) + (after ? 1 : 0), 0, drag.id);
        const moved = rows.find((x) => x.channelId === drag.id);
        if (!moved) return render();
        saveChats(list === 'pinned' ? { pinned: ids } : { order: ids }, null);
      },
    },
    h('a', { class: 'chat-label', href, title, draggable: movable && owner ? 'false' : null, 'aria-current': selected ? 'page' : null, 'aria-describedby': mark ? 'activity-' + seat.id : null, 'aria-keyshortcuts': movable && owner ? 'Alt+ArrowUp Alt+ArrowDown' : null, onkeydown: (e) => {
      if (!movable || !owner || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      moveChat(list, r.channelId, e.key === 'ArrowUp' ? -1 : 1);
    } },
      direct ? h('span', { class: 'chat-initial', 'aria-hidden': 'true' }, initialsOf(r.name)) : h('span', { class: 'rail-icon', 'aria-hidden': 'true' }, '#'),
      h('span', { class: 'rail-name' }, r.name),
      mark,
      r.unreadCountUnconfirmed?h('span',{class:'count',title:'New activity · checking unread count','aria-label':'New activity; unread count is being checked'},'•'):r.unread ? h('span', { class: 'count', title: r.unread + ' unread' }, r.unread) : null,
    ),
    movable && owner && h('span', { class: 'chat-grip', title: 'Drag to reorder', 'aria-hidden': 'true' }, gripIcon()),
    h('button', { class: 'chat-actions-toggle', type: 'button', 'aria-expanded': String(open), 'aria-controls': menuId, 'aria-label': label + ' conversation options', onclick: () => {
      S.chatMenu = open ? null : key;
      render();
      if (!open) document.querySelector('#' + menuId + ' button, #' + menuId + ' a')?.focus();
    } }, '⋯'),
    open && h(
      'div',
      { class: 'chat-actions', id: menuId, onkeydown: (e) => { if (e.key === 'Escape') close(); } },
      list === 'others' && S.chats && S.chats.mode === 'priority' && r.reason && h('p', { class: 'hint' }, r.reason),
      h('button', { class: 'btn', type: 'button', disabled: !owner, onclick: () => togglePin(r) }, list === 'pinned' ? 'Unpin' : 'Pin'),
      seat && h('a', { class: 'btn', href: homeHref() + '/seat/' + encodeURIComponent(seat.id) }, 'Profile'),
    ),
  );
}

const sectionOrderNow = () => (S.chats && S.chats.sectionOrder) || (S.home && S.home.settings && S.home.settings.sectionOrder) || 'team-first';
const sectionBefore = new Map();
function saveSectionOrder(order) {
  const was = sectionOrderNow();
  if (order === was) return;
  const orgId = S.org.org.id;
  if (!sectionBefore.has(orgId)) sectionBefore.set(orgId, was);
  if (S.chats) S.chats.sectionOrder = order;
  S.sectionMenu = null;
  S.railNote = null;
  render();
  saveMe('sectionOrder', order, (ok, settings, here, confirmed) => {
    const before = confirmed ? confirmed.value : sectionBefore.get(orgId);
    sectionBefore.delete(orgId);
    if (!here) return;
    if (ok) {
      if (S.home && S.home.settings) S.home.settings = { ...S.home.settings, sectionOrder: settings ? settings.sectionOrder : order };
    } else {
      if (S.chats) S.chats.sectionOrder = before;
      S.railNote = { orgId, text: "That move wasn't saved, so the list shows the office's order. Try it again." };
    }
    render();
  });
}
function sectionControls(id, heading) {
  const first = sectionOrderNow() === (id === 'team' ? 'team-first' : 'channels-first');
  const other = id === 'team' ? 'Channels' : 'Team';
  const open = S.sectionMenu === id;
  const menuId = 'section-actions-' + id;
  const move = first ? 'Move below ' + other : 'Move above ' + other;
  const next = (id === 'team') === first ? 'channels-first' : 'team-first';
  if (S.owner === false) return null;
  return h(
    'div',
    { class: 'section-controls' },
    h('span', {
      class: 'chat-grip section-grip',
      draggable: 'true',
      title: 'Drag to move ' + heading,
      'aria-hidden': 'true',
      ondragstart: (e) => {
        S.drag = { section: id };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', 'section-' + id);
      },
      ondragend: () => {
        S.drag = null;
        document.querySelectorAll('.rail-section.drop-target').forEach((el) => el.classList.remove('drop-target'));
      },
    }, gripIcon()),
    h('button', { class: 'chat-actions-toggle', type: 'button', 'aria-expanded': String(open), 'aria-controls': menuId, 'aria-label': heading + ' section options', onclick: () => {
      S.sectionMenu = open ? null : id;
      render();
      if (!open) document.querySelector('#' + menuId + ' button')?.focus();
    } }, '⋯'),
    open && h('div', { class: 'chat-actions', id: menuId, onkeydown: (e) => { if (e.key === 'Escape') ((S.sectionMenu = null), render(), document.querySelector('.rail-section[data-section="' + id + '"] .chat-actions-toggle')?.focus()); } },
      h('button', { class: 'btn', type: 'button', onclick: () => saveSectionOrder(next) }, move)),
  );
}
const groupsKey = () => 'staffmor.rail-groups.' + officeTag() + '.' + (S.org ? S.org.org.id : '');
const groupCollapsed = (key) => (key === 'team' ? Boolean(S.chats && S.chats.collapsed) : Boolean((local.get(groupsKey()) || {})[key]));
function onGroupToggle(key, open) {
  if (open === !groupCollapsed(key)) return;
  if (key === 'team') {
    if (!S.chats) return;
    S.chats.collapsed = !open;
    saveMe('teamCollapsed', !open);
  } else {
    const saved = { ...(local.get(groupsKey()) || {}) };
    if (open) delete saved[key];
    else saved[key] = true;
    if (Object.keys(saved).length) local.set(groupsKey(), saved);
    else local.remove(groupsKey());
  }
  render();
}
function railGroup(key, label, unread, list, extra = {}) {
  const open = !groupCollapsed(key);
  return h(
    'details',
    { ...extra, class: 'rail-group' + (extra.class ? ' ' + extra.class : ''), 'data-rail-group': key, open, ontoggle: (e) => onGroupToggle(key, e.currentTarget.open) },
    h('summary', { class: 'rail-group-head', id: 'rail-group-head-' + key },
      h('span', { class: 'rail-group-label' }, label),
      unread ? h('span', { class: 'rail-group-unread count', title: unread + ' unread in this group' }, unread) : null),
    h('div', { class: 'rail-group-body' }, list),
  );
}

function railSection(id, heading, body) {
  return h(
    'div',
    {
      class: 'rail-section',
      'data-section': id,
      ondragover: (e) => {
        if (!S.drag || !S.drag.section || S.drag.section === id) return;
        e.preventDefault();
        e.currentTarget.classList.add('drop-target');
      },
      ondragleave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('drop-target');
      },
      ondrop: (e) => {
        e.preventDefault();
        e.currentTarget.classList.remove('drop-target');
        const drag = S.drag;
        S.drag = null;
        if (!drag || !drag.section || drag.section === id) return;
        saveSectionOrder(sectionOrderNow() === 'team-first' ? 'channels-first' : 'team-first');
      },
    },
    sectionControls(id, heading),
    body,
  );
}

const panelMinimized = () => Boolean(S.home && S.home.settings && S.home.settings.panelCollapsed);
function closeContextDrawer() {
  if (!S.contextOpen) return;
  S.contextOpen = false;
  render();
  (document.getElementById(contextOpener)||document.querySelector('.staffmor-guide-opener,.staffmor-feedback-guide,.conversation-head .context-toggle,.rail-context-toggle'))?.focus({preventScroll:true});
}
let contextOpener=null;
function openStaffmorGuide(){return corner?.toggle();}

const chatsWriters = new Map();
function chatsWriter(orgId) {
  let w = chatsWriters.get(orgId);
  if (!w) chatsWriters.set(orgId, (w = { saving: false, queue: [], base: null }));
  return w;
}
function reorderLocally(chats, body) {
  if(!chats||!Array.isArray(body.pinned)&&!Array.isArray(body.order)&&!body.groupAction)return null;
  const all=[...(chats.pinned||[]),...(chats.team||[]),...(chats.others||[])],by=new Map(all.filter(r=>r.channelId).map(r=>[r.channelId,r]));
  const pins=body.pinned??(chats.pinned||[]).map(r=>r.channelId),order=body.order??[...(chats.team||[]),...(chats.others||[])].map(r=>r.channelId).filter(Boolean);
  if([...pins,...order].some(id=>!by.has(id))||new Set([...pins,...order]).size!==pins.length+order.length)return null;
  const pinned=pins.map(id=>by.get(id)),rank=new Map(order.map((id,i)=>[id,i]));
  const rest=all.filter(r=>!pins.includes(r.channelId)),unique=[...new Map(rest.map(r=>[r.channelId||r.seatId,r])).values()];
  const sorted=unique.sort((a,b)=>(rank.get(a.channelId)??Infinity)-(rank.get(b.channelId)??Infinity));
  return {...chats,teamGroups:applyGroupAction(chats.teamGroups||[],body.groupAction),pinned,team:sorted.filter(r=>r.kind==='direct'),others:sorted.filter(r=>r.kind!=='direct'),...(body.order?{mode:'manual'}:{})};
}
const withLayout = (fresh) => (S.chats && fresh ? { ...fresh, sectionOrder: S.chats.sectionOrder ?? fresh.sectionOrder, collapsed: S.chats.collapsed ?? fresh.collapsed } : fresh);
async function saveChats(body, focusId, moved = null, focusIn = '.chat-actions-toggle') {
  const orgId = S.org.org.id;
  const w = chatsWriter(orgId);
  const here = () => Boolean(S.org) && S.org.org.id === orgId;
  const focusRow = () => focusId && document.querySelector('.chat-row[data-channel-id="' + focusId + '"] ' + focusIn)?.focus();
  const shown = reorderLocally(S.chats, body);
  if (shown) {
    if (!w.base) w.base = S.chats;
    S.chats = shown;
    S.railNote = null;
    render();
    focusRow();
    if (moved) toast(moved);
  }
  const kind = body.groupAction ? 'group:'+newKey() : Object.keys(body).sort().join('+');
  const waiting = w.queue.findIndex((q) => q.kind === kind);
  if (waiting >= 0) w.queue.splice(waiting, 1);
  w.queue.push({ kind, body, path: orgPath(), shown: Boolean(shown), moved, focusRow });
  if (w.saving) return;
  w.saving = true;
  try {
    while (w.queue.length) {
      const job = w.queue.shift();
      try {
        const out = await api('PUT', job.path + '/chats', job.body);
        if (w.queue.length || !here()) continue;
        w.base = null;
        S.chats = withLayout(out);
        S.railNote = null;
        if (job.moved && !job.shown) toast(job.moved);
      } catch (e) {
        if (w.queue.length || !here()) continue;
        const back = w.base;
        const fresh = await api('GET', job.path + '/chats').catch(() => null);
        if (w.queue.length || !here()) continue;
        w.base = null;
        S.chats = withLayout(fresh || back || S.chats);
        S.railNote = { orgId, text: job.shown ? "That move wasn't saved, so the list shows the office's order. Try it again." : e.message };
      }
      render();
      job.focusRow();
    }
  } finally {
    w.saving = false;
    w.base = null;
  }
}
function moveChat(list, id, delta) {
  const rows = list === 'pinned' ? S.chats.pinned : S.chats.others;
  const ids = rows.map((r) => r.channelId);
  const i = ids.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return;
  const named = (r) => conversationLabel(channelById(r.channelId)||r);
  const moved = 'Moved ' + named(rows[i]) + (delta < 0 ? ' before ' : ' after ') + named(rows[j]);
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return saveChats(list === 'pinned' ? { pinned: ids } : { order: ids }, id, moved, '.chat-label');
}
async function railMove(r,{list,index}){
  if(!r.raw||!S.chats||!['team','pinned'].includes(list))return;
  const orgId=S.org.org.id,member=ownerMemberId(),base=orgPath();let id=r.raw.channelId;
  if(!id){try{id=(await api('POST',base+'/directs',{seatId:r.id})).channel.id;if(S.org?.org.id!==orgId||ownerMemberId()!==member)return;await refreshOrg();const fresh=await api('GET',base+'/chats');if(S.org?.org.id!==orgId||ownerMemberId()!==member)return;S.chats=fresh;S.chatsOrg=orgId;}catch(e){toast(e.message,{kind:'concern'});return;}}
  if(S.org?.org.id!==orgId||ownerMemberId()!==member)return;
  const pins=(S.chats.pinned||[]).map(x=>x.channelId).filter(x=>x!==id);
  const team=(S.chats.team||[]).map(x=>x.channelId).filter(x=>x&&x!==id);
  if(list==='team')team.splice(Math.min(index,team.length),0,id);
  else{const visible=(S.chats.pinned||[]).filter(x=>x.kind==='direct'&&x.seatId&&!x.staffmor&&x.channelId!==id).map(x=>x.channelId),anchor=visible[index];pins.splice(anchor?pins.indexOf(anchor):visible.length?pins.indexOf(visible.at(-1))+1:pins.length,0,id);}
  const others=(S.chats.others||[]).map(x=>x.channelId).filter(x=>x!==id&&!pins.includes(x));
  return saveChats({pinned:pins,order:[...team,...others]},null);
}
const groupRailStates=new Map();
async function groupRailAction(action){
  if(!S.org||!S.chats)return;try{
    applyGroupAction(S.chats.teamGroups||[],action);
    const body={groupAction:action};
    if(action.seatId){const pinned=(S.chats.pinned||[]).find(r=>r.seatId===action.seatId);if(pinned?.channelId){body.pinned=S.chats.pinned.filter(r=>r.channelId!==pinned.channelId).map(r=>r.channelId);body.order=[pinned.channelId,...(S.chats.team||[]).map(r=>r.channelId),...(S.chats.others||[]).map(r=>r.channelId)].filter(Boolean);}}
    return saveChats(body,null);
  }catch(e){toast(e.message,{kind:'concern'});}
}
async function groupRailMove(r,{list,index}){
  if(!r.raw||!S.chats||!S.org||!['pinned','team'].includes(list)&&!list.startsWith('group:'))return;
  const org=S.org.org.id,actor=ownerMemberId(),base=orgPath(),alive=()=>S.org?.org.id===org&&ownerMemberId()===actor;
  let channelId=r.raw.channelId;
  if(!channelId&&list!=='pinned'&&list!=='team')return groupRailAction({type:'move-seat',seatId:r.id,groupId:list.slice(6),index});
  if(!channelId){try{channelId=(await api('POST',base+'/directs',{seatId:r.id})).channel.id;if(!alive())return;await refreshOrg();const fresh=await api('GET',base+'/chats');if(!alive())return;S.chats=fresh;S.chatsOrg=org;}catch(e){if(alive())toast(e.message,{kind:'concern'});return;}}
  if(!alive())return;
  const groupId=list.startsWith('group:')?list.slice(6):null;
  const oldGroup=(S.chats.teamGroups||[]).find(g=>g.seats.includes(r.id));
  if(groupId&&oldGroup?.id===groupId&&oldGroup.seats.indexOf(r.id)<index)index--;
  if(list==='pinned'&&r.pinned){const at=(S.chats.pinned||[]).filter(x=>x.kind==='direct'&&x.seatId&&!x.staffmor).findIndex(x=>x.channelId===channelId);if(at>=0&&at<index)index--;}
  if(list==='team'&&!r.pinned&&!oldGroup){const grouped=new Set((S.chats.teamGroups||[]).flatMap(g=>g.seats));const at=(S.chats.team||[]).filter(x=>x.seatId&&!grouped.has(x.seatId)).findIndex(x=>x.channelId===channelId);if(at>=0&&at<index)index--;}
  const action={type:'move-seat',seatId:r.id,groupId,index:groupId?index:0};
  try{
    const groups=applyGroupAction(S.chats.teamGroups||[],action),inGroup=new Set(groups.flatMap(g=>g.seats));
    const pins=(S.chats.pinned||[]).map(x=>x.channelId).filter(x=>x!==channelId);
    let team=(S.chats.team||[]).filter(x=>x.channelId&&x.channelId!==channelId);
    if(list==='pinned'){
      const visible=(S.chats.pinned||[]).filter(x=>x.kind==='direct'&&x.seatId&&!x.staffmor&&x.channelId!==channelId).map(x=>x.channelId),anchor=visible[index];pins.splice(anchor?pins.indexOf(anchor):visible.length?pins.indexOf(visible.at(-1))+1:pins.length,0,channelId);
    }else if(list==='team'){
      const visible=team.filter(x=>!inGroup.has(x.seatId)).map(x=>x.channelId),hidden=team.filter(x=>inGroup.has(x.seatId)).map(x=>x.channelId);visible.splice(Math.min(index,visible.length),0,channelId);team=[...visible,...hidden].map(channelId=>({channelId}));
    }else team.push({channelId});
    const order=[...team.map(x=>x.channelId),...(S.chats.others||[]).map(x=>x.channelId)].filter(x=>x&&!pins.includes(x));
    for(const state of groupRailStates.values())if(state.scope===org+':'+actor)state.menu=null;
    return saveChats({groupAction:action,pinned:pins,order},null);
  }catch(e){toast(e.message,{kind:'concern'});}
}
async function togglePin(row) {
  let id = row.channelId;
  if (!id) {
    try {
      id = (await api('POST', orgPath() + '/directs', { seatId: row.seatId })).channel.id;
      await refreshOrg();
    } catch (e) {
      return toast(e.message,{kind:'concern'});
    }
  }
  const pinned = S.chats.pinned.map((r) => r.channelId);
  const was = pinned.includes(id);
  const body = { pinned: was ? pinned.filter((x) => x !== id) : [...pinned, id] };
  if (S.chats.mode === 'manual' && row.kind !== 'direct') {
    const others = S.chats.others.map((r) => r.channelId).filter((x) => x !== id);
    body.order = was ? [id, ...others] : others;
  }
  S.chatMenu = null;
  return saveChats(body, id);
}

const channelDrafts=new Map();
function renderAddChannel() {
  const orgId=S.org.org.id;
  let draft=channelDrafts.get(orgId);
  if(!draft)channelDrafts.set(orgId,draft={name:'',purpose:''});
  const onSubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    try {
      const out = await api('POST', '/api/orgs/'+encodeURIComponent(orgId)+'/channels', { name: fd.get('name'), purpose: fd.get('purpose') });
      channelDrafts.delete(orgId);
      if(S.org?.org.id!==orgId)return;
      S.addingChannel = false;
      await refreshOrg();
      toast('The conversation is ready.',{kind:'success'});
      go('#/org/' + encodeURIComponent(S.org.org.id) + '/channel/' + encodeURIComponent(out.channel.id));
    } catch (e) {
      if(S.org?.org.id!==orgId)return;
      S.error = e.message;
      render();
    }
  };
  return h(
    'form',
    { class: 'form', onsubmit: onSubmit, style: null },
    h('label', { class: 'field' }, h('span', null, 'Channel name'), h('input', { type: 'text', name: 'name', value:draft.name, oninput:e=>draft.name=e.target.value, required: true, maxlength: 40, placeholder: 'launch-plan' })),
    h('label', { class: 'field' }, h('span', null, 'Purpose (optional)'), h('input', { type: 'text', name: 'purpose', value:draft.purpose, oninput:e=>draft.purpose=e.target.value, maxlength: S.meta.limits.channelPurpose })),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'submit' }, 'Add'), h('button', { class: 'btn quiet', type: 'button', onclick: () => ((S.addingChannel = false), render()) }, 'Cancel')),
  );
}

const STATE_CHIP = {
  'waiting-for-assistant': ['wait', 'Waiting for your assistant'],
  simulated: ['sim', 'Simulated routing check'],
  'handed-off': ['', 'Handed off'],
  working: ['info', 'Working'],
  'needs-owner': ['attention', 'Needs you'],
  done: ['ok', 'Done'],
  failed: ['bad', 'Could not finish'],
};
function pausedLabel() {
  const a = S.org && S.org.org.activation;
  if (!a || a.working) return null;
  return a.overLimit ? 'Paused: more people and agents than seats' : a.id === 'lapsed' ? 'Paused: subscription ended' : 'Starts after activation';
}
const stateChip = (state) => {
  const paused = state === 'waiting-for-assistant' ? pausedLabel() : null;
  const [cls, label] = paused ? ['wait', paused] : STATE_CHIP[state] || ['', state];
  return h('span', { class: 'chip ' + cls }, label);
};
const VIA_LABEL = { 'claude-code': 'Claude Code', codex: 'Codex', other: 'A coding assistant' };
const viaName = (v) => (v === 'other' ? 'a coding assistant' : VIA_LABEL[v] || v);

function whoChip(assignee) {
  if (!assignee) return null;
  if (assignee.staffmor) return h('span', { class: 'route' }, h('strong', null, 'Staffmor'), h('span', { class: 'chip brass' }, 'Coordinator'));
  return h('span', { class: 'route' }, h('strong', null, assignee.name), platformChip(assignee.platform, assignee));
}

function ownerInboxKnown() {
  return S.inboxScope===JSON.stringify([S.org?.org.id,ownerMemberId()])&&Array.isArray(S.inbox?.pending);
}
function currentOwnerAnswer(item) {
  if(!ownerInboxKnown()||!item?.request?.id)return null;
  const row=S.inbox.pending.find(p=>p.itemId===item.id&&p.requestId===item.request.id&&p.channelId===item.channelId);
  const a=row?.answer;
  if(!a||typeof a.text!=='string'||!a.text||typeof a.at!=='string')return null;
  if(item.lastReport?.createdAt&&item.lastReport.createdAt>a.at)return null;
  return {label:'Answered · waiting for '+(item.assignee?.name||row.from||'the agent'),words:'You answered: '+clipText(a.text,240)};
}
function answeredRequestBody(item,a,originalLink=null) {
  const draft=S.answers.get(item.id);
  return h('div',{class:'owner-request-detail'},h('p',{class:'owner-request-state',role:'status'},a.label),
    h('p',{class:'owner-request-summary'},a.words),
    draft?.text&&h('p',{class:'hint'},'Your unsent answer draft is kept. ',h('button',{type:'button',class:'btn quiet',onclick:copyText(draft.text,'Copied')},'Copy draft')),
    originalLink||h('a',{class:'btn quiet',href:chatHref(item.channelId,item.id)},'Open original conversation'));
}
function ownerWorkspaceAnswerState(overview) {
  if(!overview)return overview;
  return {...overview,needsOwner:(overview.needsOwner||[]).map(item=>{
    const answer=currentOwnerAnswer(item)?S.inbox.pending.find(p=>p.itemId===item.id&&p.requestId===item.request.id&&p.channelId===item.channelId)?.answer:null;
    return {...item,answer};
  })};
}
const workPersonalPreferences=new Map();
let personalSetupBusy=false,personalSetupError='';
function wpPreference(){
  const officeId=S.org?.org.id,memberId=ownerMemberId();
  if(!officeId||!memberId)return null;
  const key=officeId+':'+memberId;
  if(!workPersonalPreferences.has(key))workPersonalPreferences.set(key,createWorkPersonalPreference({officeId,memberId,storage:{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)}}));
  return workPersonalPreferences.get(key);
}
function wpSide(){return wpPreference()?.get()||'work';}
function wpIndex(){return domainIndex(S.org);}
function wpSwitch(side){
  wpPreference()?.set(side);ownerWorkspace.close();personalSetupError='';
  for(const st of groupRailStates.values())if(st.addSeat)st.addSeat=null;
  const room=officeFeedRoom();
  if(side==='personal'&&room){const f=roomFilterFor(room.id);if(f.kind!=='foryou'||f.mine){Object.assign(f,{kind:'foryou',mine:false});S.feedEntry={messageId:null,saved:null};}}
  if(!room&&side==='personal'&&S.owner===true){go(homeHref());render();wpSetupPersonal();}else{go(room?chatHref(room.id):homeHref());render();}  
  queueMicrotask(()=>document.querySelector('.work-personal-toggle [data-side="'+side+'"]')?.focus());
}
async function wpSetupPersonal(){
  if(personalSetupBusy||S.owner!==true||wpSide()!=='personal')return;
  const orgId=S.org?.org.id;if(!orgId)return;
  personalSetupBusy=true;personalSetupError='';render();
  try{
    const made=await api('POST','/api/orgs/'+encodeURIComponent(orgId)+'/personal-room',{intent:'create-personal-room'});
    const snap=await api('GET','/api/orgs/'+encodeURIComponent(orgId));
    if(S.org?.org.id===orgId){S.org=snap;if(wpSide()==='personal')go(chatHref(made.channelId));}
  }catch(e){personalSetupError=e.message||'Personal setup could not be confirmed.';}
  finally{personalSetupBusy=false;render();}
}
function wpWorkspaceModel(model){
  if(!model.orgId||S.owner!==true)return model;
  const index=wpIndex(),side=wpSide();
  const overview=projectOverview(model.overview,index,side);
  const counts=pendingByDomain(model.overview,index,waitsOnHim);
  let content=model.content;
  if(side==='personal'&&!S.org.channels.some(c=>c.domain==='personal')&&!projectTeam(S.org.seats||[],index,side).length)content=h('section',{class:'work-personal-empty'},h('p',{},'No personal agents yet.'),h('div',{class:'work-personal-empty-acts'},h('button',{type:'button',class:'btn primary',disabled:S.conn!=='ok',onclick:()=>openPersonalAddSeatPanel()},'Add personal agent'),h('button',{type:'button',class:'btn quiet',disabled:personalSetupBusy||S.conn!=='ok',onclick:wpAskPersonalAgent},personalSetupBusy?'Setting up…':'Ask Staffmor for a personal agent')),personalSetupError&&h('p',{role:'alert'},personalSetupError)); 
  return {...model,content,overview,agents:projectTeam(model.agents,index,side),inboxPendingCount:model.overview?counts[side]:null,inboxFeedback:model.inboxFeedback?{...model.inboxFeedback,message:null}:model.inboxFeedback,inboxZero:counts[side]===0?h('span',{}):null};
}
function renderOwnerWorkspace(model) {
  model=wpWorkspaceModel(model);
  const node=ownerWorkspace.render({...model,overview:ownerWorkspaceAnswerState(model.overview)});
  if(model.orgId&&S.owner===true){const gear=node.querySelector('.owner-settings-link');gear?.before(workPersonalToggle({document,side:wpSide(),counts:pendingByDomain(S.overview,wpIndex(),waitsOnHim),onChange:wpSwitch}));}
  const gearSummary=node.querySelector('.owner-navigation>summary,.owner-navigation>#owner-navigation-toggle');
  if(gearSummary&&!gearSummary.querySelector('.wp-gear-icon')){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 -0.6 24 24');svg.setAttribute('class','wp-gear-icon');svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<path d="m10 3-.5 2.1-1.6.9-2.1-.6-2 3.4 1.5 1.6v1.8L3.8 14l2 3.4 2.1-.6 1.6.9.5 2.1h4l.5-2.1 1.6-.9 2.1.6 2-3.4-1.5-1.6v-1.8l1.5-1.6-2-3.4-2.1.6-1.6-.9L14 3z"/><circle cx="12" cy="11.4" r="3"/>';
    gearSummary.append(svg);
  }
  for(const item of model.overview?.needsOwner||[]) {
    const a=currentOwnerAnswer(item);if(!a)continue;
    const row=node.querySelector('[data-owner-request="'+CSS.escape(item.request.id)+'"]');
    if(row) {
      row.querySelector('.owner-request-summary')?.replaceWith(h('p',{class:'owner-request-summary'},a.words));
      const state=row.querySelector('.owner-request-state'),label=h('p',{class:'owner-request-state',role:'status'},a.label);
      if(state)state.replaceWith(label);else row.append(label);
      for(const button of row.querySelectorAll('button'))if(button.id!=='owner-request-'+item.request.id)button.remove();
    }
    if(ownerWorkspace.selectedTask===item.id){const detail=node.querySelector('.owner-request-detail');if(detail)detail.replaceWith(answeredRequestBody(item,a,detail.querySelector('.owner-task-conversation-open')));}
  }
  return node;
}

function workItem(item, kind) {
  const recorded=currentOwnerAnswer(item);
  if(kind==='needs'&&recorded)return h('li',{class:'work-item','data-work-id':item.id},whoChip(item.assignee),answeredRequestBody(item,recorded));
  const href = '#/org/' + encodeURIComponent(S.org.org.id) + '/channel/' + encodeURIComponent(item.channelId);
  const isNew = !item.seenAt || item.updatedAt > item.seenAt;
  const clip = (t, n) => (t.length > n ? t.slice(0, n - 3) + '…' : t);
  const kids = [h('div', { class: 'work-top' }, whoChip(item.assignee), h('span', { class: 'chips' }, isNew && h('span', { class: 'chip new' }, 'New'), stateChip(item.state)))];
  const answering = Boolean(kind === 'needs' && item.request && answeringItem()?.id === item.id);
  if (answering && S.answers.has(item.id)) answerDraft(item);
  if (kind !== 'needs' || !item.request) kids.push(h('a', { class: 'work-title', href }, item.task.startsWith('Welcome job:') && item.assignee?.staffmor ? 'Get to know ' + S.org.org.name : clip(item.task, 140)));
  if(kind==='needs'&&item.blocker&&!hasCurrentOwnerRequestContext(item))kids.push(ownerBlockerView(item));
  if (kind === 'needs' && item.request) {
    kids.push(
      currentInboxTaskContext(item)?renderInboxTaskContext({h,item}):h('div', { class: 'request' }, h('b', null, 'Question' + (item.request.via ? ' via ' + viaName(item.request.via) : '')), h('p', { class: 'body' }, item.request.text)),
      hasCurrentOwnerRequestContext(item)&&renderRecordedInboxBlocker({h,item,renderBlocker:ownerBlockerView}),
      answerStateNotice(item),
      answering && !(S.route.view === 'inbox' && phoneQuery.matches && S.inboxView === 'history') && earlierAnswerReading(item),
      h('details', { class: 'original-task' }, h('summary', null, 'Original task'), h('p', { class: 'body' }, item.task)),
      h('div', { class: 'btn-row answer-choose' },
        h('button', { class: 'btn' + (answering ? ' primary' : ''), type: 'button', 'aria-pressed': String(answering), 'aria-controls': 'answer-' + item.id, onclick: () => S.route.view==='overview'?ownerWorkspaceAnswer(item):chooseAnswer(item.id) }, answering ? 'Answering below' : 'Answer'),
        h('a', { class: 'btn quiet', href }, 'Open conversation')),
    );
  } else if (kind === 'done') {
    if (item.lastReport) kids.push(h('div', { class: 'request result' }, h('b', null, item.state === 'failed' ? 'What happened' : 'Result'), h('p', { class: 'body' }, item.lastReport.text)));
    kids.push(
      h(
        'div',
        { class: 'btn-row' },
        h('a', { class: 'btn quiet', href }, 'Open result conversation'),
        h('button', { class: 'btn quiet', type: 'button', onclick: async (ev) => {
          ev.target.disabled = true;
          try {
            await api('POST', orgPath() + '/work/' + encodeURIComponent(item.id) + '/dismiss', {});
            S.overview=projectConfirmedOwnerCompletions(await api('GET', orgPath() + '/overview'));
          } catch (e) {
            S.error = e.message;
          }
          render();
        } }, 'Dismiss'),
      ),
    );
  } else {
    if (item.kind === 'handoff' && item.context) kids.push(h('p', { class: 'work-report handoff-note' }, 'Handed from ' + item.context.from.name + ' to ' + item.context.to.name + ': ' + clip(item.text, 200)));
    if (item.answer && item.state !== 'needs-owner') kids.push(h('p', { class: 'work-report' }, 'You answered: ' + clip(item.answer.text, 160)));
    if (item.claim && item.claim.expired) kids.push(h('p', { class: 'work-report' }, (VIA_LABEL[item.claim.via] || 'An assistant') + ' went quiet: its claim lapsed ' + when(item.claim.leaseUntil) + '. Any eligible assistant can pick this up again.'));
    else if (item.claim) kids.push(h('p', { class: 'work-report' }, (VIA_LABEL[item.claim.via] || 'An assistant') + ' is on it, picked up ' + when(item.claim.claimedAt) + ' when you asked.'));
    if (item.lastReport && (!item.answer || item.lastReport.createdAt > item.answer.createdAt)) kids.push(h('p', { class: 'work-report' }, (VIA_LABEL[item.lastReport.via] || 'Assistant') + ': ' + clip(item.lastReport.text, 180)));
  }
  kids.push(h('div', { class: 'work-meta' }, 'Office · ' + when(item.updatedAt)));
  return h('li', { class: 'work-item' + (isNew ? ' is-new' : '') + (answering ? ' is-answering' : ''), 'data-work-id': item.id, 'aria-current': answering ? 'true' : null }, kids);
}

const whoOf = (item) => (item.assignee ? (item.assignee.staffmor ? 'Staffmor' : item.assignee.name) : 'the team');
const newAnswer = (item, earlier) => ({ text: '', clientId: newKey(), requestId: item.request.id, question: String(item.request.text || ''), who: whoOf(item), sending: false, error: null, earlier });
function keepUnsent(itemId, a) {
  for (const e of a.earlier || []) S.unsentAnswers.push({ itemId, requestId: e.requestId, who: a.who || '', question: e.question || '', text: e.text });
}
function answerDraft(item) {
  let a = S.answers.get(item.id);
  if (a && a.requestId !== item.request.id && !a.sending) {
    const earlier = [...(a.earlier || []), ...(a.text.trim() ? [{ text: a.text, requestId: a.requestId, question: a.question || '' }] : [])];
    const changed = a.feedback?.reaction === 'answer-changed' ? a.feedback : null;
    S.answers.set(item.id, (a = newAnswer(item, earlier)));
    if (changed) a.feedback = changed;
    saveDrafts();
  }
  if (!a) S.answers.set(item.id, (a = newAnswer(item, [])));
  return a;
}
function answeringItem() {
  if (!S.route || !S.overview) return null;
  const inbox = S.route.view === 'inbox';
  const workspace = S.route.view === 'overview';
  if (workspace) {
    const selected=S.ownerWorkspaceRequest;
    if (!selected || selected.orgId!==S.org?.org.id || S.owner!==true) return null;
    return currentTaskNeeds().find(i=>i.id===selected.itemId&&i.request?.id===selected.requestId&&!currentOwnerAnswer(i))||null;
  }
  const room = S.route.view === 'channel' && isNeedsRoom(channelById(S.route.channelId));
  if (!inbox && !room) return null;
  const waiting = currentTaskNeeds().filter((i) => i.request&&!currentOwnerAnswer(i));
  if(inbox&&S.route.requestId){const original=originalInboxRequest(S.inbox,S.route.requestId);return original ? waiting.find(i=>i.id===original.itemId&&i.request.id===original.requestId)||null : null;}
  const chosen = waiting.find((i) => i.id === S.answering);
  if (chosen) return chosen;
  if (!inbox || !S.inbox) return null;
  const byId = new Map(waiting.map((i) => [i.id, i]));
  const first = S.inbox.pending.find((x) => byId.has(x.itemId));
  return first ? byId.get(first.itemId) : null;
}
function chooseAnswer(id) {
  if(currentOwnerAnswer((S.overview?.needsOwner||[]).find(i=>i.id===id)))return;
  if(S.route.view==='inbox'&&S.route.requestId){const p=S.inbox?.pending.find(x=>x.itemId===id);if(!p)return;S.route.requestId=p.requestId;history.replaceState(null,'',homeHref()+'/inbox/'+encodeURIComponent(p.requestId));}
  S.answering = id;
  render();
  focusText(document.getElementById('answer-' + id));
}
function answerReceiptMatches(out, sent) {
  const m = out?.message;
  return Boolean(m && typeof m.id === 'string' && m.id && m.kind === 'message' && m.author === 'owner'
    && m.memberId === sent.memberId && m.channelId === sent.channelId
    && m.replyTo === sent.itemId && m.clientId === sent.clientId);
}
function answerStateNotice(item) {
  const a = S.answers.get(item.id);
  if (!a) return null;
  const feedback = a.sending && a.requestId === item.request.id
    ? { reaction: 'answer-pending', kind: 'progress', message: 'Sending your answer…', scope: notificationScope() }
    : a.feedback;
  if (!feedback || feedback.scope !== notificationScope()) return null;
  return reactionFeedback.notice({key:'answer:'+item.id, ...feedback, live:false,
    onGuide:openStaffmorGuide});
}
function earlierAnswerReading(item) {
  const a = S.answers.get(item.id);
  if (!a || a.requestId !== item.request.id || !(a.earlier || []).length) return null;
  const scope = notificationScope();
  const current = (e) => scope !== null && notificationScope() === scope
    && S.answers.get(item.id) === a && answeringItem()?.id === item.id
    && answeringItem()?.request.id === item.request.id && a.earlier.includes(e);
  return a.earlier.map((e) => h('div', { class: 'request answer-earlier', role: 'group',
    'aria-label': 'An earlier unsent answer', 'data-request-id': e.requestId },
    h('b', null, 'Earlier unsent answer'),
    e.question && h('p', {class:'body'}, 'Question: ' + e.question),
    h('p', {class:'body'}, e.text),
    h('div', {class:'btn-row'},
      h('button', {class:'btn',type:'button',onclick:()=>{
        if (!current(e)) return;
        a.text = a.text.trim() ? a.text + '\n' + e.text : e.text;
        a.earlier.splice(a.earlier.indexOf(e),1);
        saveDrafts();render();focusText(document.getElementById('answer-'+item.id));
      }}, 'Use it here'),
      h('button', {class:'btn quiet',type:'button',onclick:()=>{
        if (!current(e)) return;
        a.earlier.splice(a.earlier.indexOf(e),1);saveDrafts();render();
      }}, 'Discard it'))));
}
function answerComposer(item) {
  const a = answerDraft(item);
  const href = '#/org/' + encodeURIComponent(S.org.org.id) + '/channel/' + encodeURIComponent(item.channelId);
  const who = whoOf(item);
  const send = async (ev) => {
    ev.preventDefault();
    if (a.sending || !a.text.trim()) return;
    const scope = notificationScope(), path = orgPath();
    const sent = {itemId:item.id, channelId:item.channelId, memberId:ownerMemberId(),
      requestId:a.requestId, clientId:a.clientId, text:a.text};
    const pending = S.answerJournal?.get(sent.clientId);
    if (pending && ['itemId','channelId','memberId','requestId','text'].some(k=>pending[k]!==sent[k])) {
      a.error = 'The original answer is not confirmed. Your new text is kept; check the conversation before changing this request.';
      saveDrafts();render();return;
    }
    const current = () => scope !== null && notificationScope() === scope && S.answers.get(item.id) === a;
    const visible = () => current() && answeringItem()?.id === item.id && answeringItem()?.request.id === sent.requestId;
    a.sending = true;
    a.error = null;
    a.feedback = null;
    if (!S.answerJournal) S.answerJournal = new Map();
    if (!pending) S.answerJournal.set(sent.clientId, {...sent,who:a.who||'',question:a.question||'',earlier:(a.earlier||[]).map(e=>({...e})),state:'sending',error:null});
    if (!saveDrafts()) {
      a.sending = false;
      a.error = 'This window cannot keep your answer safely. Copy it before closing the window; nothing was sent.';
      render();return;
    }
    render();
    try {
      const out = await api('POST', path + '/work/' + encodeURIComponent(item.id) + '/answer',
        { clientId: sent.clientId, requestId: sent.requestId, text: sent.text });
      if (!answerReceiptMatches(out, sent)) {
        const e = new Error('Staffmor has not confirmed this answer. Your answer is kept; check the conversation before retrying.');
        e.code = 'ANSWER_UNCONFIRMED';
        throw e;
      }
    } catch (e) {
      if (!current()) return;
      a.sending = false;
      a.error =
        e.code === 'SUPERSEDED' ? 'This question was already answered or changed. Your unsent answer is kept.'
        : e.code === 'CLIENT_ID_REUSED' ? 'This retry key belongs to a different answer. Your answer is kept; check the conversation before retrying.'
        : e.message + (e.code === 'OFFLINE' ? ' Your answer and original retry key are kept.' : '');
      const reaction = e.code === 'SUPERSEDED' ? 'answer-changed'
        : e.code === 'OFFLINE' || e.code === 'ANSWER_UNCONFIRMED' || e.status >= 500 ? 'answer-uncertain' : null;
      a.feedback = reaction ? {reaction, kind:'concern', message:a.error, scope} : null;
      const journal = S.answerJournal.get(sent.clientId);
      if (journal) S.answerJournal.set(sent.clientId,{...journal,state:e.status>=400&&e.status<500?'rejected':'uncertain',error:a.error});
      if (e.code === 'SUPERSEDED' || e.code === 'CLIENT_ID_REUSED') {
        const overview = await api('GET', path + '/overview').catch(() => null);
        if (current() && overview) S.overview=projectConfirmedOwnerCompletions(overview);
      }
      if (current()) {saveDrafts();render();}
      return;
    }
    if (!current()) return;
    const announce = visible();
    S.answerJournal.delete(sent.clientId);
    if (a.text !== sent.text && a.text.trim()) S.unsentAnswers.push({itemId:item.id,
      requestId:sent.requestId, who:a.who || '', question:a.question || '', text:a.text});
    S.answers.delete(item.id);
    keepUnsent(item.id, a);
    if (S.answering === item.id) S.answering = null;
    saveDrafts();
    if (announce) toast('Answer sent to ' + (item.assignee ? item.assignee.name : 'the team') + '.',
      {kind:'success',reaction:'answer-submitted'});
    await loadTaskProjects(true);
    try {
      const [org, overview] = await Promise.all([api('GET', path), api('GET', path + '/overview'),
        refreshInboxCount(), S.route.view === 'inbox' ? loadInbox() : null, loadCoordination()]);
      if (notificationScope() === scope) {S.org = org; S.overview=projectConfirmedOwnerCompletions(overview);}
    } catch {   }
    if (notificationScope() !== scope) return;
    render();
  };
  const inRoom = S.route.view === 'channel';
  return officeComposer({
    cls: 'answer-form',
    consoleContext: 'answer',
    label: 'Your answer to ' + who,
    onsubmit: send,
    busy: Boolean(a.sending),
    context: [
      a.error && (a.feedback && !(S.route.view === 'inbox' && phoneQuery.matches && S.inboxView === 'history')
        ? h('span', {class:'visually-hidden',role:'alert'}, a.error) : sendError(a.error)),
      h('div', { class: 'reply-context answer-context' },
        h('p', null, 'Answering ', h('strong', null, who), ': “' + clipText(String(item.request.text || '').replace(/\s+/g, ' '), 90) + '”'),
        inRoom && h('button', { class: 'btn quiet', type: 'button', onclick: () => ((S.answering = null), render(), focusText(document.getElementById('composer-text'))) }, 'Write to the room instead')),
    ],
    input: composerInput({
      id: 'answer-' + item.id,
      label: 'Your answer to '+who+' · '+clipText(String(item.request.text||'').replace(/\s+/g,' '),90),
      send,
      maxlength: S.meta.limits.message,
      value: a.text,
      placeholder: 'Your answer…',
      oninput: (e) => {
        a.text = e.target.value;
        saveDrafts();
      },
    }),
    address: h('p', null, 'To ', h('strong', null, who)),
    actions: [h('a', { class: 'btn quiet', href }, 'Open conversation')],
    send: sendButton(a.sending ? 'Sending…' : 'Send answer', a.sending),
    status: [draftStatus(a.text)],
  });
}

let seenObserver = null;
const seenDwell = new Map();
const seenOnScreen = new Map();
const seenSent = new Map();
let seenUnseen = new Map();
let seenOrgId = null;
let seenBatch = new Set();
let seenFlush = null;
const SEEN_DWELL_MS = 1000;
const SEEN_SAMPLE_MS = 100;

function stopDwell(id) {
  clearTimeout(seenDwell.get(id));
  seenDwell.delete(id);
}

function cancelAllDwell() {
  for (const id of [...seenDwell.keys()]) stopDwell(id);
}

function startDwell(id) {
  if (seenDwell.has(id) || !seenUnseen.has(id)) return;
  let elapsed = 0;
  const sample = () => {
    if (document.visibilityState !== 'visible' || S.menuOpen || drawerMotion?.previewing || !seenOnScreen.get(id) || !S.org || S.org.org.id !== seenOrgId) return stopDwell(id);
    elapsed += SEEN_SAMPLE_MS;
    if (elapsed < SEEN_DWELL_MS) return seenDwell.set(id, setTimeout(sample, SEEN_SAMPLE_MS));
    seenDwell.delete(id);
    seenSent.set(id, seenUnseen.get(id));
    seenUnseen.delete(id);
    seenBatch.add(id);
    clearTimeout(seenFlush);
    const orgId = seenOrgId;
    seenFlush = setTimeout(() => {
      const items = [...seenBatch];
      seenBatch = new Set();
      api('POST', '/api/orgs/' + encodeURIComponent(orgId) + '/seen', { items }).catch(() => items.forEach((x) => seenSent.delete(x)));
    }, 200);
  };
  seenDwell.set(id, setTimeout(sample, SEEN_SAMPLE_MS));
}

function observeSeen() {
  if(corner?.state.open){cancelAllDwell();return;}

  if (seenObserver) seenObserver.disconnect();
  cancelAllDwell();
  seenOnScreen.clear();
  const ov = S.overview;
  if (S.menuOpen || drawerMotion?.previewing || S.route.view !== 'overview' || !ov || !S.org || typeof IntersectionObserver !== 'function') return;
  seenUnseen = new Map([...ov.needsOwner, ...ov.inProgress, ...ov.results].filter((i) => (!i.seenAt || i.updatedAt > i.seenAt) && seenSent.get(i.id) !== i.updatedAt).map((i) => [i.id, i.updatedAt]));
  if (!seenUnseen.size) return;
  seenOrgId = S.org.org.id;
  seenObserver = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const id = e.target.getAttribute('data-work-id');
        const enough = e.isIntersecting && (e.intersectionRatio >= 0.5 || Boolean(e.rootBounds && e.intersectionRect.height >= 0.5 * e.rootBounds.height));
        seenOnScreen.set(id, enough);
        if (enough && document.visibilityState === 'visible') startDwell(id);
        else stopDwell(id);
      }
    },
    { threshold: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1] },
  );
  for (const el of document.querySelectorAll('[data-work-id]')) if (seenUnseen.has(el.getAttribute('data-work-id'))) seenObserver.observe(el);
}

function onSeenVisibility() {
  if (document.visibilityState !== 'visible') return cancelAllDwell();
  for (const [id, onScreen] of seenOnScreen) if (onScreen) startDwell(id);
}
if (typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', onSeenVisibility);

const homeHref = () => (S.org?.org?.id ? '#/org/' + encodeURIComponent(S.org.org.id) : '#/');
const chatHref = (channelId, messageId) => homeHref() + '/channel/' + encodeURIComponent(channelId) + (messageId ? '/' + encodeURIComponent(messageId) : '');
async function loadHome({shouldApply=()=>true}={}) {
  const orgId = S.org.org.id, memberId=ownerMemberId();
  const here = () => shouldApply() && S.org && S.org.org.id === orgId && ownerMemberId()===memberId;
  try {
    const home = await api('GET', orgPath() + '/home',undefined,{current:shouldApply});
    if (here()) {
      S.home = home;
      S.homeAt = new Date().toISOString();
      S.homeError = null;
    }
  } catch (e) {
    if (here()) S.homeError = e.message;
  }
  if(here()&&S.owner===true)await loadInbox({shouldApply:here});
}
async function loadUsage(orgId) {
  try {
    USAGE.set(orgId, await api('GET', '/api/orgs/' + encodeURIComponent(orgId) + '/history?kind=usage'));
  } catch {
    USAGE.delete(orgId);
  }
}

const meSaves = new Map();
async function saveMe(field, value, done) {
  const orgId = S.org.org.id;
  const key = orgId + '|' + field;
  let q = meSaves.get(key);
  if (!q) meSaves.set(key, (q = { saving: false, wanted: null }));
  q.wanted = { value, path: orgPath(), done };
  if (q.saving) return;
  q.saving = true;
  let confirmed = null;
  try {
    while (q.wanted) {
      const want = q.wanted;
      q.wanted = null;
      let ok = true;
      let settings = null;
      try {
        settings = (await api('PUT', want.path + '/me', { [field]: want.value })).settings || null;
        confirmed = { value: settings && field in settings ? settings[field] : want.value };
      } catch {
        ok = false;
      }
      if (q.wanted) continue;
      if (want.done) want.done(ok, settings, Boolean(S.org) && S.org.org.id === orgId, confirmed);
    }
  } finally {
    q.saving = false;
  }
}
function officeEstablished() {
  const o = S.org;
  const ov = S.overview || { needsOwner: [], inProgress: [], results: [] };
  return o.counts.ownerAssignments > 0 || o.counts.reports > 0 || ov.needsOwner.length > 0 || ov.results.length > 0 || ov.inProgress.some((i) => !(i.assignee && i.assignee.staffmor));
}
function useStarter(st, replace = false) {
  const d = S.jobDraft;
  if (!replace && d.text.trim() && d.text !== st.request) {
    S.starterAsk = st;
    return render();
  }
  S.starterAsk = null;
  d.text = st.request;
  saveDrafts();
  render();
  const t = document.getElementById('job-text');
  if (t) {
    focusText(t);
    const bracket = st.request.indexOf('[');
    if (bracket >= 0) t.setSelectionRange(bracket, st.request.indexOf(']', bracket) + 1);
  }
}
const intakeRoom = (channels) =>
  channels.find((c) => c.name === 'general' && c.kind !== 'direct' && !c.private) ||
  channels.find((c) => c.kind !== 'direct' && !c.private && !c.conversation && c.name !== 'needs-owner') ||
  null;
function homeSentLine(sent) {
  const pend = sent.clientId ? outboxOf(sent.outboxChannelId||sent.channelId).find((x) => x.clientId === sent.clientId && x.state !== 'confirmed') : null;
  if (pend && pend.state === 'sending') return h('div', { class: 'home-focus-receipt', role: 'status', 'data-state': 'sending' }, h('span', null, 'Sending to ' + sent.to + '…'));
  if (pend) {
    return h('div', { class: 'home-focus-receipt', role: 'alert', 'data-state': pend.state },
      h('span', null, pend.state === 'rejected' || pend.sendOutcome === 'rejected' ? 'Not sent · details above' : 'Not confirmed · details above'),
      );
  }
  if(!sent.messageId)return null;
  return h('div', { class: 'home-focus-receipt', role: 'status' },
    h('span', null, (sent.broadcast?'Broadcast saved for ':'Sent to ') + sent.to + ' · ' + when(new Date(sent.at).toISOString())),
    sent.broadcast?h('span',null,'Delivery not yet confirmed'):null,
    sentState(sent));
}
const homeNoticeOriginal=sent=>sent?{channelId:sent.channelId,originChannelId:sent.outboxChannelId||sent.channelId,requestId:sent.clientId||sent.messageId}:null;
function observeHomeConversation(r,ticket){
 const sent=S.homeSent,scope=notificationScope();
 if(!scope||!sent?.messageId||sent.orgId!==r.orgId||r.view!=='channel'||r.channelId!==sent.channelId||S.route!==r||ticket!==routeTicket||!document.getElementById('conversation-heading-'+r.channelId)?.isConnected||S.historyReady.get(r.orgId+':'+r.channelId)?.route!==r)return;
 homeConversationNotices.opened(scope,homeNoticeOriginal(sent),{scope,channelId:r.channelId,generation:ticket,expectedGeneration:routeTicket,loaded:true,canView:!!channelById(r.channelId)&&S.owner===true});
 if(!homeConversationNotices.view(scope,homeNoticeOriginal(sent)).prompt)for(const node of document.querySelectorAll('[data-feedback-key]'))if(node.dataset.feedbackKey==='home-send:'+sent.clientId)node.remove();
}
function dismissHomeConversation(sent){
  if(S.homeSent!==sent||sent.orgId!==S.org?.org.id)return;
  const input=document.getElementById('job-text'),wasActive=document.activeElement===input,range=input?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null;
  homeConversationNotices.dismiss(notificationScope(),homeNoticeOriginal(sent));render();
  const next=document.getElementById('job-text');focusText(next,{preventScroll:true},wasActive?{preserveActive:true}:undefined);if(next&&range)next.setSelectionRange(...range);
}
function homeSendNotice() {
  const sent=S.homeSent;
  if(!sent || sent.orgId!==S.org?.org.id||!homeConversationNotices.view(notificationScope(),homeNoticeOriginal(sent)).notice)return null;
  const pending=outboxOf(sent.outboxChannelId||sent.channelId).find(x=>x.clientId===sent.clientId&&x.state!=='confirmed');
  if(pending) {
    const scope=notificationScope(),current=()=>notificationScope()===scope&&S.org?.org.id===sent.orgId;
    const actions=pending.state==='sending'?[]:[
      pending.state==='failed'&&{label:'Retry',onClick:()=>{if(current())retrySend(sent.outboxChannelId||sent.channelId,pending.clientId);}},
      {label:'Open the conversation',onClick:()=>{if(current())go(chatHref(sent.channelId,sent.messageId));}}];
    return reactionFeedback.notice({key:'home-send:'+sent.clientId,
      ...sendStateFeedback(sent.channelId,pending),detail:'To '+sent.to,actions,onDismiss:()=>dismissHomeConversation(sent),live:false});
  }
  const scope=notificationScope(),current=()=>notificationScope()===scope&&S.homeSent===sent&&S.org?.org.id===sent.orgId;
  const actions=[{label:'Open the conversation',onClick:()=>{if(current())go(chatHref(sent.channelId,sent.messageId));}}];
  const feedback=sent.feedback;
  if(!sent.messageId || feedback?.scope!==scope || feedback.messageId!==sent.messageId)return null;
  if(!statusToastDecision({kind:'home-send-confirmed'}).show)return null;
  return reactionFeedback.notice({key:'home-send:'+sent.clientId,kind:'success',reaction:feedback.reaction,
    message:feedback.reaction==='recovered'?'Your original message is confirmed.':'Your message is in the office.',
    detail:'Sent to '+sent.to+' · '+when(new Date(sent.at).toISOString()),actions,onDismiss:()=>dismissHomeConversation(sent),live:false});
}
function homeReplyAbout(d){
 if(S.owner!==true)return null;
 const id=ownerWorkspace.selectedTask,kind=ownerWorkspace.selectedKind;if(!id||!kind)return null;
 const o=S.overview||{},item=[...(o.needsOwner||[]),...(o.inProgress||[]),...(o.results||[])].find(x=>x.id===id)||ownerTaskControls.task?.(id)||null;
 const resolvable=Boolean(item&&/^chan_[A-Za-z0-9_-]+$/.test(item.channelId||''));
 return {item:resolvable?item:null,taskId:id,hold:replyHold({resolvable,hasFiles:Boolean(d.attachments?.length)}),...replyContext(item||{},kind)};
}
function homeComposer() {
 const o=S.org,d=S.jobDraft;if(!d.clientId)d.clientId=newKey();
 const about=homeReplyAbout(d);
 const original=o.channels.find(c=>c.id===d.channelId&&c.kind==='room'&&!c.conversation);
 const channel=original||(!d.attachments?.length?intakeRoom(o.channels):null),key='home',orgId=o.org.id;
 const broadcast=localBroadcastDraft(d,key),selected=selectedMentionRecipients(d),names=selected.map(r=>r.kind==='staffmor'?'Staffmor':o.seats.find(a=>a.id===r.id)?.name||'Unavailable recipient');
 const send=ev=>{
  const target=about?about.taskId:null;
  if(d.kept&&d.sentTo!==undefined&&d.sentTo!==target){ev?.preventDefault();d.error=replyHold({otherTarget:true});saveDrafts();render();return;}
  if(about){
   ev?.preventDefault();if(d.sending||!d.text.trim())return;
   if(about.hold){d.error=about.hold;saveDrafts();render();return;}
   let skills;try{skills=nativeSelectedSkills(d.text,document.getElementById('job-text'));}catch(e){d.error=e.message;saveDrafts();render();return;}
   if(skills.length){d.error=replyHold({hasSkills:true});saveDrafts();render();return;}
   d.sentTo=target;
   const item={clientId:d.clientId,attachments:[],text:d.text,target:'',replyTo:about.item.id,about:null,state:'sending',error:null,at:new Date().toISOString()};
   S.homeSent={orgId,to:about.who,staffmor:false,channelId:about.item.channelId,outboxChannelId:about.item.channelId,clientId:item.clientId,messageId:null,at:Date.now()};
   S.starterAsk=null;
   if(queueSend(about.item.channelId,item)){S.jobDraft={text:'',attachments:[],mentions:[],clientId:newKey(),sending:false,error:null};saveDrafts();}
   else {d.kept=true;saveDrafts();}
   render();focusText(document.getElementById('job-text'));return;
  }
  ev?.preventDefault();if(broadcast.blocked||d.sending||(!d.text.trim()&&!d.attachments?.length)||!channel||d.attachments?.some(a=>a.state!=='ready'||Date.parse(a.expiresAt)<=Date.now()))return;
  const plan=draftMentionResolution(d);if(!broadcast.selection&&plan.blocked){d.error=plan.message;saveDrafts();render();return;}
  let selectedSkillKeys;try{selectedSkillKeys=nativeSelectedSkills(d.text,document.getElementById('job-text'));if(selectedSkillKeys.length&&broadcast.selection)throw Error('Selected skills require the original conversation Send. Keep this draft and choose its recipients.');}catch(e){d.error=e.message;saveDrafts();render();return;}
  const item={clientId:d.clientId,...(selectedSkillKeys.length?{selectedSkillKeys}:{}),text:d.text,attachments:mediaRefs(d.attachments),...(broadcast.selection?{broadcast:broadcast.selection}:{addressed:true,recipients:selectedMentionRecipients(d)}),uploadChannelId:channel.id,target:'',replyTo:null,about:null,state:'sending',error:null,at:new Date().toISOString()};
  d.sentTo=null;
  S.homeSent={orgId,to:broadcast.selection?'@'+broadcast.selection.token:plan.recipients.map(r=>r.kind==='staffmor'?'Staffmor':S.org.seats.find(s=>s.id===r.id)?.name||'Unavailable recipient').join(', ')||'Staffmor',staffmor:!broadcast.selection&&!plan.recipients.length,channelId:channel.id,outboxChannelId:channel.id,clientId:item.clientId,messageId:null,at:Date.now()};
  S.starterAsk=null;
  if(queueSend(channel.id,item)){S.jobDraft={text:'',attachments:[],mentions:[],clientId:newKey(),sending:false,error:null};saveDrafts();}
  else {d.kept=true;saveDrafts();}
  render();focusText(document.getElementById('job-text'));
 };
 const attachments=d.attachments||[];
 const homePlan=!about&&!broadcast.selection?draftMentionResolution(d,{ignoreTrailingAll:true,suppressIncomplete:true}):null;
 return officeComposer({cls:'home-focus-composer',consoleContext:'home',label:about?about.label:'Write to Staffmor or your agents',onsubmit:send,busy:false,
  context:[about&&h('p',{class:'composer-reply-context'+(about.hold?' is-held':''),id:'composer-reply-context',role:about.hold?'status':null},about.hold||about.line),d.error&&sendError(d.error),broadcast.node,mentionWarningBanner(homePlan),h('div',{id:'mention-suggest',class:'mention-suggest',role:'listbox','aria-label':'Choose a recipient',hidden:true})],
  input:composerInput({id:'job-text','data-skill-slot':'main',label:'Message',send,mentions:true,'aria-controls':'mention-suggest','aria-autocomplete':'list','aria-expanded':'false',maxlength:S.meta.limits.message,value:d.text,placeholder:about?about.placeholder:'Ask Staffmor, or @ an agent…',
   onMention:entry=>{d.mentions=appendBroadcastMention(d.mentions||[],entry,newKey());if(entry?.recipient?.kind==='broadcast')delete d.dismissedBroadcast;saveDrafts();render();},
   oninput:e=>{const prevBc=broadcastDraft(d.text,d.mentions||[],draftBroadcastOptions(d,{home:true}));const prevWarn=mentionWarningDetails(draftMentionResolution(d,{ignoreTrailingAll:true,suppressIncomplete:true}));d.mentions=rebaseDraftMentions(d.text,e.target.value,d.mentions);d.text=e.target.value;if(d.dismissedBroadcast&&!new RegExp('@'+d.dismissedBroadcast+'\\b','i').test(d.text))delete d.dismissedBroadcast;if(d.kept)Object.assign(d,{kept:false,clientId:newKey()});const nextBc=broadcastDraft(d.text,d.mentions||[],draftBroadcastOptions(d,{home:true}));const nextWarn=mentionWarningDetails(draftMentionResolution(d,{ignoreTrailingAll:true,suppressIncomplete:true,caret:e.target.selectionStart}));saveDrafts();updateMentions(e.target);if((prevBc?.token||null)!==(nextBc?.token||null)||Boolean(prevBc?.blocked)!==Boolean(nextBc?.blocked)||prevWarn!==nextWarn)render();},
   onblur:()=>setTimeout(()=>{if(document.activeElement?.id!=='job-text')closeMentions();},150)}),
  address:h('p',{class:'office-console-recipient-now'},about?about.line:broadcast.selection?'To @'+broadcast.selection.token:mentionPreview(d)),
  attachmentControl:h('button',{type:'button','aria-label':'Attach files',disabled:!channel||attachments.length>=4,onclick:()=>chooseDraftImage(channel.id,key)},'+'),
  previews:attachments.map(a=>directChat.preview({image:draftMediaPreview(channel,a),name:a.name+(a.state==='ready'?'':a.state==='failed'?' · choose again':' · uploading'),onRemove:()=>removeDraftImage(channel.id,key,a.uploadId)})),
  onDrop:e=>{e.preventDefault();const files=dropFilesOrSay(e,d,orgId,'composer');if(!files.length){render();return;}if(files.length>4){d.error='Attach up to four files.';render();return;}if(channel)void(async()=>{for(const file of files)await startDraftImage(orgId,channel.id,key,d,file);})();},
  send:sendButton('Send',Boolean(about?.hold)||broadcast.blocked||!channel||attachments.some(a=>a.state!=='ready'||Date.parse(a.expiresAt)<=Date.now())),status:[draftStatus(d.text),S.homeSent&&homeSentLine(S.homeSent)]});
}

let officeConnectionBusy = false;
async function connectOfficeProvider(provider, network) {
  if (officeConnectionBusy || S.owner !== true) return;
  const orgId = S.org?.org.id;
  officeConnectionBusy = true; render();
  try {
    const result = await api('POST', '/api/orgs/' + orgId + '/onboarding', { provider, network, ...(S.setupOriginalMessageId ? { originalMessageId:S.setupOriginalMessageId } : {}) });
    if (S.org?.org.id === orgId && S.home) S.home.onboarding = result;
  } catch (error) { if (S.org?.org.id === orgId) S.error = error.message; }
  finally { officeConnectionBusy = false; render(); }
}
const seatConnectionChoice=createSeatConnectionChoice({scope:()=>S.org&&S.owner===true?officeTag()+':'+S.org.org.id+':'+ownerMemberId():null,storage:{getItem:k=>{const v=local.get(k);return v?JSON.stringify(v):null;},setItem:(k,v)=>{if(!local.set(k,JSON.parse(v)))throw Error('Storage unavailable');},removeItem:k=>local.remove(k)},changed:()=>render(),post:async request=>{const orgId=S.org.org.id;const result=await api('POST','/api/orgs/'+orgId+'/onboarding',request);if(S.org?.org.id===orgId&&S.home)S.home.onboarding=result;return result;}});
function renderSeatConnection(setup){
 if(S.owner!==true||setup.provider!=='codex'||!setup.connected)return null;
 const missing=setup.unconnectedSeats||[],original=setup.continuation;
 if(original)seatConnectionChoice.adopt(original,seatById(original.seatIds[0]));
 const view=seatConnectionChoice.view,selected=view.choice;
 return h('section',{class:'seat-connection-continuation'},
  missing.length?h('h4',null,'Connect added agents'):null,
  missing.length?h('div',{class:'btn-row'},missing.map(seat=>h('button',{type:'button',class:'btn',disabled:!!selected,onclick:()=>seatConnectionChoice.select(seat)},'Connect '+seat.name))):null,
  selected&&h('div',{role:'group','aria-label':'Confirm agent connection'},
   h('p',null,'Connect only '+selected.name+' using your signed-in Codex account? This permits this agent to use the office folder and network. Existing worker identities stay unchanged. Provider usage limits apply.'),
   h('div',{class:'btn-row'},
    h('button',{type:'button',class:'btn primary',disabled:view.busy,onclick:()=>seatConnectionChoice.confirm()},view.busy?'Connecting…':selected.submitted?'Retry original connection':'Allow and connect this agent'),
    h('button',{type:'button',class:'btn',disabled:view.busy,onclick:()=>seatConnectionChoice.cancel()},selected.submitted?'Keep pending receipt':'Cancel'))),
  view.error&&h('p',{role:'status'},view.error));
}
function renderOfficeConnection(setup) {
  const labels = { prepared: 'Choose your connection', 'needs-input': 'Finish your connection', connecting: 'Connecting your chosen workers', held: 'Connection needs its original receipt', partial: 'Some connection steps remain', connected: 'Send your first task', ready: 'Your first result is ready' };
  const allow = !setup.connected && !['held', 'connecting'].includes(setup.status);
  const destination = setup.destination && homeHref() + '/channel/' + setup.destination.channelId + (setup.destination.messageId ? '/' + setup.destination.messageId : '');
  return h('section', { class: 'daily-setup-step team-step', 'aria-labelledby': 'office-connection-head' },
    h('h3', { id: 'office-connection-head' }, labels[setup.status] || 'Office connection'),
    renderSeatConnection(setup),
    setup.checklist.length > 0 && h('ul', null, setup.checklist.map((x) => h('li', { 'data-setup-step': x.id }, x.text))),
    setup.connected && h('p', null, setup.verified ? 'Your Codex setup returned a finished result for your original task.' : setup.originalRequest ? 'Your original saved request is retained. Its delivery and actual reply will appear in the same conversation.' : 'Your Codex workers were verified. Send one task from Home; its actual finished result completes setup.'),
    allow && h('p', { class: 'hint' }, 'Connect Codex allows its owned workers to work in this office folder and use the network. It uses your signed-in provider account and its usage limits. No new account or paid plan is created.'),
    allow && h('div', { class: 'btn-row' },
      h('button', { id:'setup-connect', 'data-owner-row':'setup-connect', class: 'btn primary', type: 'button', disabled: officeConnectionBusy || S.owner !== true, onclick: () => connectOfficeProvider('codex', true) }, officeConnectionBusy ? 'Connecting…' : 'Connect Codex'),
      h('button', { id:'setup-manual', 'data-owner-row':'setup-manual', class: 'btn', type: 'button', disabled: officeConnectionBusy || S.owner !== true, onclick: () => connectOfficeProvider('manual', false) }, 'Use my coding app manually')),
    !setup.verified && !setup.originalRequest && setup.connected && h('button', { class: 'btn primary', type: 'button', onclick: () => focusText(document.getElementById('job-text')) }, 'Write your first task'),
    destination && h('a', { class: 'btn', href: destination }, setup.verified ? 'Open the original task and result' : 'Talk to Staffmor'));
}

function renderOverview() {
  const o = S.org;
  const ov = S.overview || { needsOwner: [], inProgress: [], results: [] };
  const home = S.home;
  const ws = S.meta.workspace;
  const hasReports = o.counts.reports > 0;
  const established = officeEstablished();
  const firstJob = !established;
  const needsPickup = o.counts.ownerAssignments > 0 && !hasReports && officeWorking();
  const guideText = firstJob ? 'Tell me what you would like your team to do.' : needsPickup ? 'Your job is ready. Ask your AI app to pick it up.' : '';
  const readiness = home && home.readiness;
  const automaticSetup = home && home.onboarding;
  const teamReady = automaticSetup ? automaticSetup.verified : readiness ? readiness.staffmor.state === 'answered' : hasReports;
  const today = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  const starters = home && home.starters ? home.starters : [];
  const startersRow = firstJob && starters.length > 0 && h('div', { class: 'daily-starters', role: 'group', 'aria-label': 'Starting points' }, starters.map((st) => h('button', { class: 'btn', type: 'button', 'data-starter': st.id, onclick: () => useStarter(st) }, st.title)));

  const docs = (label, href) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
  const install = installState();
  const devicesDone = install === 'installed' || local.get('staffmor.devices-later.' + officeTag()) === true;
  const pickupSteps = h(
    'div',
    { class: 'how' },
    h(
      'ol',
      { class: 'how-steps' },
      h('li', null, 'Open Claude Code or Codex in your office folder. Either one can cover the whole team.'),
      h('li', null, 'Tell it: ', h('q', null, 'Check Staffmor for work.')),
      h('li', null, 'Its questions for you and its results show up right here.'),
    ),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn', type: 'button', onclick: copyText('Check Staffmor for work.', 'Copied') }, 'Copy the words'),
      ws && h('button', { class: 'btn', type: 'button', onclick: copyText(ws.dir, 'Folder path copied') }, 'Copy the folder path'),
    ),
    ws && h('details', { class: 'folder-details' }, h('summary', null, 'Where is the folder?'), h('code', null, ws.dir)),
    h('p', { class: 'hint' }, 'New to these apps? ', docs('Set up Claude Code on desktop', 'https://code.claude.com/docs/en/desktop-quickstart'), ' · ', docs('Set up Codex on desktop', 'https://learn.chatgpt.com/docs/quickstart'), '. Nothing runs on its own: the app works with your own account, only when you ask it to.'),
  );
  const teamStep = automaticSetup ? renderOfficeConnection(automaticSetup) : !teamReady && h(
    'section',
    { class: 'daily-setup-step team-step', 'aria-labelledby': 'team-step-head' },
    h('h3', { id: 'team-step-head' }, '1. Get Staffmor and your team ready'),
    h('p', { class: 'daily-setup-state' }, 'Team prepared: ' + o.counts.enabledSeats + (o.counts.enabledSeats === 1 ? ' agent' : ' agents') + ' and you. ', h('a', { href: homeHref() + '/team' }, 'See who does what')),
    !officeWorking()
      ? h('p', null, 'Activate this office so your AI app can pick up work.')
      : readiness && readiness.staffmor.state === 'picked-up'
        ? h('p', null, viaName(readiness.staffmor.via) + ' picked up Staffmor’s welcome job at ' + when(readiness.staffmor.at) + '. His introduction shows here when he reports.')
        : [h('p', null, needsPickup ? 'Your job is ready. Ask your AI app to pick it up.' : 'Staffmor starts when your AI app picks up his welcome job: he reads the office, introduces your team and suggests the first job.'), pickupSteps],
  );
  const devicesStep = !devicesDone && h(
    'section',
    { class: 'daily-setup-step devices-step', 'aria-labelledby': 'devices-step-head' },
    h('h3', { id: 'devices-step-head' }, (teamStep ? '2. ' : '') + 'Add Staffmor to your devices'),
    h('p', null, h('strong', null, 'This computer: '),
      install === 'prompt' ? 'add Staffmor as an app, so it opens in its own window from your Dock.'
      : install === 'menu' ? (menuInstruction() || 'use your browser’s menu to install this page as an app.')
      : install === 'ios' ? 'tap Share, then Add to Home Screen.'
      : 'this browser can’t add Staffmor as an app. Keep using it here, or open this office in Chrome, Edge or Safari.'),
    h('div', { class: 'btn-row' },
      install === 'prompt' && h('button', { class: 'btn primary', type: 'button', onclick: nativeInstall }, /Macintosh/.test(navigator.userAgent) ? 'Add to Dock' : 'Install Staffmor'),
      h('button', { class: 'btn', type: 'button', onclick: () => {
        local.set('staffmor.devices-later.' + officeTag(), true);
        render();
      } }, 'Keep using the browser'),
    ),
    h('p', null, h('strong', null, 'Paired devices: '), phoneReadiness().text, ' ', h('a', { href: homeHref() + '/devices' }, 'View devices')),
  );
  const setupOpen = S.setupOpen ?? (!teamReady || needsPickup);
  const setup = (teamStep || devicesStep) && h(
    'details',
    { class: 'panel daily-setup', open: setupOpen, ontoggle: (e) => (S.setupOpen = e.currentTarget.open) },
    h('summary', null, 'Team & devices'),
    h('div', { class: 'daily-setup-body' }, teamStep, devicesStep),
  );

  const setupView = automaticSetup || {status:'prepared',connected:false,verified:false,checklist:[],provider:null};
  const pendingOriginals = home?.originalRequests || [];
  const savedOriginal = setupView.originalRequest;
  if(savedOriginal) S.setupOriginalMessageId=savedOriginal.messageId;
  const originalChoice = !savedOriginal && !setupView.connected && pendingOriginals.length ? h('section',{'aria-label':'Continue an original saved request'},
    h('h3',null,'Your saved request'),h('p',null,'Choose the original to continue after connecting. Other saved work stays untouched.'),
    pendingOriginals.map(x=>h('label',{class:'field'},h('input',{id:'setup-original-'+x.id,type:'radio',name:'setup-original',value:x.id,checked:S.setupOriginalMessageId===x.id,onchange:()=>{S.setupOriginalMessageId=x.id;}}),h('span',null,x.text)))) : null;
  const step=setupStage({activation:o.org.activation,onboarding:automaticSetup,established});
  const guided=h('section',{class:'owner-setup-journey','data-setup-contract':SETUP_JOURNEY.version,'aria-labelledby':'setup-journey-heading'},
    h('h1',{id:'setup-journey-heading','data-owner-row':'setup-heading',tabindex:-1},'Set up your office'),
    h('ol',{class:'owner-setup-stages','aria-label':'Setup progress'},SETUP_JOURNEY.stages.map((x,i)=>h('li',{'aria-current':i===({office:1,connection:2,'first-task':3,result:3,existing:2}[step]??1)?'step':null},x))),
    h('section',{'aria-label':'Office activation'},h('h2',null,'Office'),h('p',{role:'status','data-office-active':String(Boolean(o.org.activation.working))},o.org.activation.working?'Active — your Staffmor office is licensed.':'Activate this office to continue.'),renderActivation()),
    devicesStep && h('section',{'aria-label':'Optional installation'},h('h2',null,'Keep Staffmor handy'),h('p',null,'Optional. You can keep using this browser.'),h('div',{class:'btn-row'},install==='prompt'&&h('button',{type:'button',class:'btn',onclick:nativeInstall},'Add to Dock'),h('button',{type:'button',class:'btn quiet',onclick:()=>{local.set('staffmor.devices-later.'+officeTag(),true);render();}},'Skip for now'))),
    o.org.activation.working && h('section',{'aria-label':'AI app connection'},h('h2',null,'Connection'),h('p',null,'An active Staffmor license is separate from your AI app connection.'),originalChoice,renderOfficeConnection(setupView)),
    savedOriginal && h('p',null,h('a',{class:'btn',href:chatHref(savedOriginal.channelId,savedOriginal.messageId)},'Open your original request')),
    h('p',{class:'hint'},'Access on another device is separate. ',h('a',{href:homeHref()+'/devices'},'Devices'),'.'),h('a',{class:'btn quiet',href:homeHref()},'Back to Home'));
  const needsSetup=step!=='existing' && step!=='result';
  const setupNext=needsSetup&&S.owner===true&&h('section',{class:'owner-setup-next','aria-label':'Next setup step'},h('strong',null,o.org.activation.working?'Office Active. Connect your AI app to receive replies.':'Finish setting up your office.'),h('a',{class:'btn primary',href:SETUP_JOURNEY.localRoute(o.org.id)},SETUP_JOURNEY.labels.continue));

  const count = inboxCount();
  const heading = h('div', { class: 'home-dashboard-heading' },
    h('h1', {id:'global-page-title',tabindex:-1}, o.org.name),
    h('p', null, today),
    guideText && h('p', { class: 'home-guidance' }, guideText),
  );
  const inboxFeedback=ownerInboxReadiness({connected:S.conn==='ok',failed:!!S.inboxError,verified:!!S.overview&&ownerInboxKnown(),count,visibleCount:S.overview?.needsOwner?.filter(i=>!currentOwnerAnswer(i)).length,busy:!!(ownerDecisionFlights.size||S.inboxClearing||S.inboxRefreshing),busySince:Math.min(...[...ownerDecisionFlights.values(),S.inboxClearing?S.inboxClearStarted:null,S.inboxRefreshing?S.inboxRefreshStarted:null].filter(Number.isFinite))});
  clearTimeout(inboxReadinessTimer);inboxReadinessTimer=null;if(inboxFeedback.nextCheckAt)inboxReadinessTimer=setTimeout(()=>render(),Math.max(0,inboxFeedback.nextCheckAt-Date.now()));
  const inboxState=inboxFeedback.state;
  return renderOwnerWorkspace({orgId:o.org.id,pageKey:S.route.view==='setup'?'setup':'home',companyName:o.org.name,logo:lookNow()?.logo,
    taskControls:ownerTaskControls,progressNote:S.route.view==='setup'?null:staleClearNote(),onTaskOpen:openConversationTask,overview:S.overview,renderBlocker:ownerBlockerView,canAnswer:S.owner===true&&S.conn==='ok'&&ownerInboxKnown(),agents:enabledSeats(),inboxState,inboxFeedback,onRetryInbox:refreshInboxHeader,inboxPendingCount:Number.isSafeInteger(count)&&count>=0?count:null,inboxZero:inboxState==='ready'&&count===0?reactionPortrait('inbox-zero',{home:true}):null,
    homeHref:homeHref(),settingsHref:homeHref()+'/settings',officeHref:officeFeedHref(),officeCurrent:false,taskTurn,requestStream,requestLead,requestDirection,renderBlockerRecord:ownerBlockerRecord,originalHref:item=>chatHref(item.channelId,item.id),
    requestDetail:item=>h('div',null,workItem(item,'needs'),ownerWorkspaceTaskDetail({orgId:o.org.id,taskId:item.id,channelId:item.channelId,onClose:()=>ownerWorkspace.close()})),
    content:S.route.view==='setup'?guided:null,
    notices:h('div',{class:'owner-workspace-notices'},officeUpdateNotice(),S.ownerWorkspaceNotice&&h('p',{role:'status'},S.ownerWorkspaceNotice),S.ownerDecisionRepair&&decisionContext({h,receipt:S.ownerDecisionRepair,originalHref:chatHref(S.ownerDecisionRepair.sourceChannelId,S.ownerDecisionRepair.itemId),onRetry:()=>repairOwnerDecision(S.ownerDecisionRepair)}),S.route.view!=='setup'&&setupNext,homeSendNotice(),companyBrandingIntro(),
      answeringItem()&&S.ownerWorkspaceNotice&&h('p',{class:'hint',role:'status'},S.ownerWorkspaceNotice),
      answeringItem()&&h('div',null,h('p',null,'Replying to the selected original request. Review your answer before sending.'),h('button',{type:'button',class:'btn quiet',onclick:()=>{S.ownerWorkspaceRequest=null;S.answering=null;S.ownerWorkspaceNotice=null;render();}},'Return to team composer'))),
    setup:h('div',{class:'owner-workspace-setup'},startersRow,
      (setup||!established)&&workbenchDisclosure('owner-setup',{},h('summary',null,'Apps & devices'),setup))});
}

function companyBrandingIntro(){
  const id=S.org?.org.id,key='staffmor.branding-intro.'+id;
  if(!id||S.owner!==true||local.get(key)!==true)return null;
  const done=()=>{local.remove(key);render();};
  return h('section',{class:'owner-branding-intro','aria-label':'Optional company branding'},
    h('strong',null,'Make this office yours'),h('p',null,'Add your company logo and choose colors. You can also do this later in Settings.'),
    h('div',{class:'btn-row'},h('button',{type:'button',class:'btn',onclick:()=>openLookEditor({onSaved:done})},'Add logo and colors'),h('button',{type:'button',class:'btn quiet',onclick:done},'Skip for now')));
}

const ownerWorkspacePorts = {task:null,history:null};
export function bindOwnerWorkspaceStreams({renderTaskTimeline,renderHistory}={}) {
  ownerWorkspacePorts.task=typeof renderTaskTimeline==='function'?renderTaskTimeline:null;
  ownerWorkspacePorts.history=typeof renderHistory==='function'?renderHistory:null;
  if(S.route?.view==='overview')render();
}
function ownerWorkspaceOriginal(item) {
  if(S.owner!==true||S.conn!=='ok'||!S.org)return null;
  return currentTaskNeeds().find(x=>x.id===item.id&&x.request?.id===item.request?.id&&x.channelId===item.channelId&&!currentOwnerAnswer(x))||null;
}
const blockerActionFlights=new Map(),blockerActionErrors=new Map();
function blockerActionKey(b){return 'staffmor.blocker-action.'+officeTag()+'.'+S.org?.org.id+'.'+ownerMemberId()+'.'+b.requestId+'.'+b.revision;}
function ownerBlockerView(item,compact=false){
 const b=item.blocker,k=blockerActionKey(b),feedback=blockerActionFeedback({blocker:b,busy:blockerActionFlights.has(k),error:blockerActionErrors.get(k)||''});
 if(feedback.clearStaleError)blockerActionErrors.delete(k);
 return renderWorkBlocker({h,blocker:b,compact,busy:feedback.busy,error:feedback.error,
  onRecordAction:recordOwnerBlockerAction,onOpenTask:id=>openConversationTask({id,channelId:b.conversationId}),onOpenConversation:id=>go(chatHref(id))});
}
function ownerBlockerRecord(item,compact=false){
 const b=item.blocker;
 return renderWorkBlocker({h,blocker:b,compact,onOpenTask:id=>openConversationTask({id,channelId:b.conversationId}),onOpenConversation:id=>go(chatHref(id))});
}
async function recordOwnerBlockerAction(b){
 const original=currentTaskNeeds().find(i=>i.blocker?.requestId===b.requestId&&i.blocker.revision===b.revision),orgId=S.org?.org.id;
 if(!original||S.owner!==true||S.conn!=='ok'||!original.blocker.canRecordAction)return;
 const k=blockerActionKey(b);if(blockerActionFlights.has(k))return;
 let saved=local.get(k);if(!saved){saved={clientId:newKey(),requestId:b.requestId,revision:b.revision};if(!local.set(k,saved))return toast('The retry key could not be saved. The blocker stays open.',{kind:'concern'});}
 blockerActionFlights.set(k,true);blockerActionErrors.delete(k);render();
 try{const out=await api('POST','/api/orgs/'+orgId+'/inbox/blocker-action',saved);checkedWorkBlocker(out.blocker,{requestId:b.requestId,itemId:b.itemId,revision:b.revision});if(typeof out.replayed!=='boolean')throw Error('The action receipt could not be verified.');
  if(S.org?.org.id!==orgId)return;await Promise.all([refreshOrg(),loadHome(),refreshInboxCount()]);if(S.route.view==='inbox')await loadInbox();
 }catch(e){if(S.org?.org.id===orgId){blockerActionErrors.set(k,e.message+' Your blocker and draft are kept.');if(e.code==='SUPERSEDED')local.remove(k);}}
 finally{blockerActionFlights.delete(k);if(S.org?.org.id===orgId)render();}
}
let inboxReadinessTimer=null;
const ownerDecisionFlights=new Map();
let ownerDecisionReadGeneration=0;
function ownerWorkspaceAnswer(item,decision=null){
 if(decision)return ownerWorkspaceDecision(item,decision);
 const original=ownerWorkspaceOriginal(item);if(!original)return;
 S.ownerWorkspaceRequest={orgId:S.org.org.id,itemId:original.id,requestId:original.request.id};S.answering=original.id;
 ownerWorkspace.open({kind:'request',id:original.id,requestId:original.request.id});render();
}
function ownerWorkspaceChat(item){return ownerWorkspaceDecision(item,'chat');}
async function ownerWorkspaceDecision(item,decision,{stay=false}={}){
 const original=ownerWorkspaceOriginal(item),orgId=S.org?.org.id;
 if(!original){toast('This original request changed or cannot be decided now.',{kind:'concern'});return null;}
 const key='staffmor.inbox-decision.'+officeTag()+'.'+orgId+'.'+ownerMemberId()+'.'+original.request.id;
 let intent=local.get(key);if(intent&&intent.decision!==decision){toast('The original decision is being checked. Retry that decision first.',{kind:'concern'});return null;}
 if(!intent){intent={clientId:newKey(),decision};if(!local.set(key,intent)){toast('The original retry key could not be saved. Your request is kept.',{kind:'concern'});return null;}}
 if(ownerDecisionFlights.has(key))return null;
 const decisionIdentity=decisionScope();decisionVisibility.begin(decisionIdentity,original.request.id,()=>ownerWorkspaceDecision(original,decision,{stay}));decisionVisibility.apply(document,decisionScope());
 ownerDecisionFlights.set(key,Date.now());S.ownerWorkspaceNotice=decision==='chat'&&!stay?'Recording your decision and opening the original chat…':'Recording your decision…';render();
 const readGeneration=++ownerDecisionReadGeneration;let readsActive=true;
 const shouldApply=()=>readsActive&&ownerDecisionReadGeneration===readGeneration&&S.org?.org.id===orgId;
 let receipt=null,deadline=null;
 const bounded=promise=>Promise.race([promise,new Promise((_,reject)=>{deadline=setTimeout(()=>{const e=new Error('Check current requests; this check does not repeat your decision.');e.code='DECISION_UNCONFIRMED';reject(e);},30000);})]).finally(()=>{clearTimeout(deadline);deadline=null;});
 try{
  const out=await bounded(api('POST','/api/orgs/'+orgId+'/work/'+original.id+'/decision',{...intent,requestId:original.request.id},{current:shouldApply}));
  receipt=checkedDecision(out.decision,{itemId:original.id,requestId:original.request.id,decision});
  decisionVisibility.confirm(decisionIdentity,original.request.id);
  if(!shouldApply())return receipt;
  S.ownerChatContext={orgId,...receipt};
  await bounded(Promise.all([refreshOrg(shouldApply),loadHome({shouldApply}),refreshInboxCount(shouldApply)]));
  if(!shouldApply())return receipt;
  const afterBlk=decision==='approve'?currentTaskNeeds().find(x=>x.id===original.id&&x.request?.id===original.request.id)?.blocker:null;
  if(afterBlk?.canRecordAction===true){
   await bounded(api('POST','/api/orgs/'+orgId+'/inbox/blocker-action',{clientId:newKey(),requestId:afterBlk.requestId,revision:afterBlk.revision},{current:shouldApply}));
   if(!shouldApply())return receipt;
   await bounded(Promise.all([refreshOrg(shouldApply),loadHome({shouldApply}),refreshInboxCount(shouldApply)]));
   if(!shouldApply())return receipt;
  }
  S.ownerWorkspaceRequest=null;S.answering=null;S.ownerWorkspaceNotice=null;ownerWorkspace.close();
  if(receipt.channelId&&decision==='chat'&&stay){S.ownerChatContext={orgId,...receipt};await refreshView();return receipt;}
  else if(receipt.channelId&&decision==='chat'){S.ownerChatContext={orgId,...receipt};go(chatHref(receipt.channelId)+'/thread/'+receipt.eventId);return receipt;}
  else if(receipt.channelId){S.ownerChatContext={orgId,...receipt};const who=original.assignee?.name||'The agent';toast(decision==='approve'?(original.blocker?.askKind==='action'?'Done. '+who+' checks it.':'Approved. '+who+' goes on.'):'Declined. The task is stopped.');await refreshView();return receipt;}
  else {S.ownerDecisionRepair=receipt;toast('Your decision is acknowledged. The chat handoff needs repair.',{kind:'concern'});render();return receipt;}
 }catch(e){
  if(!receipt)decisionVisibility.fail(decisionIdentity,original.request.id,e.message+' Your request is kept.');
  if(!shouldApply())return receipt;
  if(receipt){
   S.ownerChatContext={orgId,...receipt};
   S.ownerWorkspaceNotice='Your decision is recorded. Current task state could not be refreshed. Check current requests; this does not repeat the decision.';
  }else if(e.code==='DECISION_UNCONFIRMED'){
   S.ownerWorkspaceNotice='The original decision is still unconfirmed. Check current requests; this does not repeat the decision.';
  }else if(e.code==='SUPERSEDED'){
   local.remove(key);
   S.ownerWorkspaceNotice='This question changed or was already acknowledged. This click did not record a decision. Review the current request.';
   try{
    const overview=await bounded(api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/overview',undefined,{current:shouldApply}));
    if(!shouldApply())return null;
    S.overview=projectConfirmedOwnerCompletions(overview);S.ownerWorkspaceRequest=null;S.answering=null;
    if(ownerWorkspace.selectedTask===original.id)ownerWorkspace.close();
   }catch{
    if(!shouldApply())return null;
    S.ownerWorkspaceNotice+=' The current request could not be refreshed. Reopen Home to check it.';
   }
  }else S.ownerWorkspaceNotice=null;
  if(!receipt){decisionVisibility.fail(decisionIdentity,original.request.id,S.ownerWorkspaceNotice||e.message+' Your request is kept.');S.ownerWorkspaceNotice=null;}
  else if(S.ownerWorkspaceNotice)toast(S.ownerWorkspaceNotice,{kind:'concern'});
  render();
  return receipt;
 }
 finally{readsActive=false;clearTimeout(deadline);ownerDecisionFlights.delete(key);if(S.org?.org.id===orgId)render();}
}
function localDecisionReceipt(){
 if(S.route.view!=='channel'||!S.route.threadId)return null;
 const c=S.ownerChatContext?.orgId===S.org?.org.id?S.ownerChatContext:null;
 const fromThread=threadReads.view?.data?.root?.ownerDecision;
 const receipt=fromThread||c||channelById(S.route.channelId)?.ownerDecision;
 if(!receipt||receipt.channelId!==S.route.channelId||receipt.eventId!==S.route.threadId)return null;
 try{return checkedDecision(receipt,{channelId:S.route.channelId});}catch{return null;}
}
async function repairOwnerDecision(receipt){
 const orgId=S.org?.org.id;if(!orgId)return;
 try{
  const out=await api('POST','/api/orgs/'+orgId+'/inbox/decisions/'+receipt.requestId+'/repair',{}),r=checkedDecision(out.decision,{requestId:receipt.requestId});
  if(S.org?.org.id!==orgId)return;await refreshOrg();if(S.org?.org.id!==orgId)return;
  if(r.channelId){S.ownerDecisionRepair=null;S.ownerChatContext={orgId,...r};toast('The original chat handoff is repaired.');go(chatHref(r.channelId)+'/thread/'+r.eventId);}
  else {S.ownerDecisionRepair=r;toast('Your decision is acknowledged. The chat handoff needs repair.',{kind:'concern'});}
  render();
 }catch(e){if(S.org?.org.id===orgId)toast('Acknowledgement is retained. '+e.message,{kind:'concern'});}
}
function ownerChatNotice(){const receipt=localDecisionReceipt();if(!receipt)return null;
 return decisionContext({h,receipt,originalHref:chatHref(receipt.sourceChannelId,receipt.itemId),onReturn:()=>go(chatHref(receipt.channelId)),onRetry:()=>repairOwnerDecision(receipt)});
}
const nativeSkillControls=new Map();
function nativeSkillContext(input){if(!S.org||S.owner!==true||!input)return null;const slot=input.dataset.skillSlot||'main',home=input.id==='job-text',channelId=home?null:input.dataset.skillChannel||S.route.channelId,thread=slot==='corner'?null:S.route.threadId||null,task=slot==='corner'?null:S.route.selectedTaskId||conversationTasks.view.selectedTaskId||null;return JSON.stringify([officeTag(),S.org.org.id,ownerMemberId(),home?'home':channelId,home?null:thread,home?null:task,slot]);}
function nativeSkillRecommendationScope(input){const home=input?.id==='job-text',corner=input?.dataset.skillSlot==='corner',c=home?null:input?.dataset.skillChannel||S.route.channelId;return{orgId:S.org?.org.id,memberId:ownerMemberId(),conversationId:c,taskId:home||corner?null:S.route.selectedTaskId||(conversationTasks.view.data?.conversationId===c?conversationTasks.view.selectedTaskId:null)||null,threadId:home||corner?null:S.route.threadId||null};}
function nativeSkillRecommendationContext(input){const scope=nativeSkillRecommendationScope(input);if(S.owner!==true||!scope.orgId||!scope.memberId)return null;const data=conversationTasks.view.data,selected=!scope.threadId&&scope.taskId&&data?.conversationId===scope.conversationId&&(data.selectedSourceMessageId===scope.taskId||data.selectedTask?.id===scope.taskId)?data.selectedTask:null;let text=selected?[selected.title,selected.progress?.current].filter(Boolean).join(' '):'';
 if(scope.threadId){const root=threadReads.view?.data?.root;if(root?.id===scope.threadId&&root.channelId===scope.conversationId&&root.author==='owner'&&root.memberId===scope.memberId)text=root.text||'';}
 else if(!scope.taskId&&scope.conversationId&&channelById(scope.conversationId)){const last=(S.messages.get(scope.conversationId)||[]).filter(m=>m.author==='owner'&&m.memberId===scope.memberId&&m.channelId===scope.conversationId&&m.kind==='message'&&!m.replyTo).at(-1);text=last?.text||'';}
 return{currentChat:{...scope,authorized:Boolean(scope.conversationId&&text),source:'current-authorized-staffmor-conversation',text}};}
function nativeSkills(input=document.querySelector('.office-main>.office-console-dock textarea')){const context=nativeSkillContext(input);if(!context)return null;input.dataset.skillContext=context;let control=nativeSkillControls.get(context);if(!control){const orgId=S.org.org.id,member=ownerMemberId();control=createSkillsSurfaceControl({h,plannedCards:plannedSkillCards,recommendationScope:()=>nativeSkillRecommendationScope(input),recommendationContext:()=>nativeSkillRecommendationContext(input),onAddRole:role=>ownerCatalogUI.addRole(role),scope:()=>S.org?.org.id===orgId&&ownerMemberId()===member&&[...document.querySelectorAll('textarea[data-skill-context]')].some(x=>x.dataset.skillContext===context)?context:null,catalogScope:()=>S.owner===true&&S.org?.org.id===orgId&&ownerMemberId()===member?JSON.stringify([officeTag(),orgId,member]):null,organization:()=>S.org?.org.id,composer:()=>[...document.querySelectorAll('textarea[data-skill-context]')].find(x=>x.dataset.skillContext===context),readPage:input=>api('POST',orgPath()+'/catalog',input),changed:()=>render()});nativeSkillControls.set(context,control);}return control;}
function nativeSelectedSkills(text,input){const control=nativeSkills(input);return control?.forSend(text)||[];}
function openSkillsLibrary(ev){nativeSkills()?.browse(ev);}
const ownerCatalogUI=createDmCatalogUI({h,onUseSkill:role=>nativeSkills()?.use({key:role.key||role.id,name:role.name}),changed:()=>render(),scope:()=>S.org?S.org.org.id+':'+ownerMemberId():null,composerScope:()=>S.org?JSON.stringify([S.org.org.id,ownerMemberId(),S.route.view==='channel'?S.route.channelId:'home',S.route.view==='channel'?conversationTasks.view.selectedTaskId:null]):null,
 loadDirectory:()=>api('GET',orgPath()+'/dm-directory'),act:input=>api('POST',orgPath()+'/catalog',input),
 openAgent:async row=>{const orgId=S.org.org.id;try{const seat=enabledSeats().find(x=>x.id===row.id);if(!seat||seat.sharedOnly&&!(await loadOwnerDm(seat,true))?.effective)throw Error('This agent is not available in a private DM.');const known=S.org.channels.find(c=>c.id===row.channelId&&c.kind==='direct'&&c.seatId===row.id);if(known){ownerWorkspace.close();go(chatHref(known.id),{latestDirect:true});return;}const c=(await api('POST',orgPath()+'/directs',{seatId:row.id})).channel;if(S.org?.org.id!==orgId)return;await refreshOrg();if(S.org?.org.id===orgId){ownerWorkspace.close();go(chatHref(c.id),{latestDirect:true});}}catch(e){toast(e.message,{kind:'concern'});}},
 openGroup:row=>{ownerWorkspace.close();go(chatHref(row.channelId));}});
const catalogForms=new WeakSet();
const nativeSkillInputs=new WeakSet();
function bindCatalogComposer(){
 if(S.org&&S.owner===true)for(const input of document.querySelectorAll('.office-composer textarea'))if(['job-text','composer-text'].includes(input.id))nativeSkills(input);
 for(const control of nativeSkillControls.values())control.sync();if(!S.org||S.owner!==true)return;
 const input=document.querySelector('.office-main>.office-console-dock #job-text,.office-main>.office-console-dock #composer-text');const form=input?.form;if(!form)return;
 let controls=form.querySelector('.catalog-composer-controls');if(!controls){controls=h('div',{class:'catalog-composer-controls'});form.append(controls);}const skillControl=nativeSkills(input);let line=controls.querySelector('.catalog-composer-status');if(!line){line=h('p',{class:'catalog-composer-status',role:'status'});controls.append(line);}line.textContent=ownerCatalogUI.notice;
 let selectedHost=controls.querySelector('.canonical-selected-skills');if(!selectedHost){selectedHost=h('div',{class:'canonical-selected-skills'});controls.append(selectedHost);}selectedHost.replaceChildren(...[skillControl.selected()].filter(Boolean));
 if(!nativeSkillInputs.has(input)){nativeSkillInputs.add(input);input.addEventListener('input',()=>{if(!input.isConnected)return;const control=nativeSkills(input),selected=input.form?.querySelector('.canonical-selected-skills');if(control&&selected)selected.replaceChildren(...[control.selected()].filter(Boolean));});}
 if(catalogForms.has(form))return;catalogForms.add(form);form.addEventListener('submit',async e=>{if(!ownerCatalogUI.selected)return;e.preventDefault();e.stopImmediatePropagation();
 const org=S.org?.org.id,channelId=S.route.view==='channel'?S.route.channelId:(S.jobDraft.channelId||intakeRoom(S.org.channels)?.id),d=input.id==='job-text'?S.jobDraft:draftFor(composerDraftKey(channelId));
 if(d?.attachments?.some(a=>a.state!=='ready'||a.expiresAt&&Date.parse(a.expiresAt)<=Date.now())){line.textContent='Wait for your original attachments to finish. Your draft is kept.';return;}if(!d?.text?.trim()||d.sending)return;d.sending=true;saveDrafts();
 try{const out=await ownerCatalogUI.dispatch({text:d.text,channelId,clientId:d.clientId||newKey(),taskId:S.route.view==='channel'?conversationTasks.view.selectedTaskId:null,attachments:(d.attachments||[]).map(a=>a.uploadId)});if(['ACCEPTED_BY_COORDINATOR','ACCEPTED_IN_CONVERSATION'].includes(out?.state)&&S.org?.org.id===org&&d.text===out.submittedText){d.text='';d.attachments=[];d.clientId=newKey();await loadMessages(channelId);}}catch{}finally{d.sending=false;saveDrafts();render();}
 },true);
}
const STALE_TASK_MS=24*60*60*1000;
const staleClear={step:'idle',cut:0,org:null,queue:[],acked:[],left:[],pending:null,error:null,looked:null};
const staleClearKey=org=>'staffmor.stale-clear.'+org;
function staleClearSave(){
 const t=staleClear;if(!t.org)return;
 try{if(t.step==='running'||t.step==='stopped')sessionStorage.setItem(staleClearKey(t.org),JSON.stringify({cut:t.cut,queue:t.queue,acked:t.acked,left:t.left,pending:t.pending}));else sessionStorage.removeItem(staleClearKey(t.org));}catch{ }
}
function staleClearRestore(org){
 const t=staleClear;if(t.looked===org)return;t.looked=org;if(t.step!=='idle')return;
 try{
  const v=JSON.parse(sessionStorage.getItem(staleClearKey(org))||'null'),id=x=>typeof x==='string'&&x.length>0&&x.length<=200,rev=x=>/^[a-f0-9]{64}$/.test(x||'');
  if(!v)return;
  if(!Array.isArray(v.queue)||!v.queue.length||v.queue.length>500||!v.queue.every(q=>q&&id(q.id)&&rev(q.revision))||!Array.isArray(v.acked)||!v.acked.every(id)||!Array.isArray(v.left)||!v.left.every(x=>x&&id(x.id))||v.pending!==null&&!(v.pending&&id(v.pending.id)&&id(v.pending.clientId)&&rev(v.pending.revision))){sessionStorage.removeItem(staleClearKey(org));return;}
  Object.assign(t,{step:'stopped',org,cut:Number(v.cut)||0,queue:v.queue,acked:v.acked,left:v.left,pending:v.pending,error:'reload'});
 }catch{ }
}
function staleOpenRows(){const rows=new Map();for(const i of [...(S.overview?.needsOwner||[]),...(S.overview?.inProgress||[])])if(i&&typeof i.id==='string'&&!i.archived&&!rows.has(i.id))rows.set(i.id,i);return [...rows.values()];}
function staleOpenTasks(cut){
 const rows=staleOpenRows(),at=i=>Date.parse(i.updatedAt||i.createdAt);
 const stale=rows.filter(i=>/^[a-f0-9]{64}$/.test(i.revision||'')&&Number.isFinite(at(i))&&at(i)<cut);
 return {stale,kept:rows.length-stale.length,requests:stale.filter(i=>i.request?.id).length};
}
async function staleClearRun({stop=false}={}){
 const t=staleClear,org=S.org?.org.id;if(!org||S.owner!==true||S.conn!=='ok'||(t.step!=='confirm'&&t.step!=='stopped')||(stop&&t.step!=='stopped'))return;
 const here=()=>S.org?.org.id===org&&S.owner===true;
 if(t.step==='confirm')Object.assign(t,{queue:staleOpenTasks(t.cut).stale.map(i=>({id:i.id,revision:i.revision,state:i.state,report:i.lastReport?.id||null,title:i.title||String(i.task||i.text||'Task').split('\n')[0].slice(0,80)})),acked:[],left:[],pending:null});
 Object.assign(t,{step:'running',org,error:null});staleClearSave();render();
 const send=p=>api('POST',orgPath()+'/task-controls',{clientId:p.clientId,op:'archive',items:[{id:p.id,revision:p.revision}],confirmActive:true});
 const check=p=>api('GET',orgPath()+'/task-controls?'+new URLSearchParams({clientId:p.clientId}));
 const unknown=e=>e.status===404||e.code==='NOT_FOUND';
 const recover=async p=>{try{return await check(p);}catch(e){if(!unknown(e)||!here())throw e;return send(p);}};
 for(const q of t.queue){
  if(t.acked.includes(q.id)||t.left.some(x=>x.id===q.id))continue;
  if(!here())return;
  const held=t.pending?.id===q.id;
  if(stop&&!held)break;
  if(!held){t.pending={id:q.id,clientId:newKey(),revision:q.revision};staleClearSave();}
  try{
   try{await (held?(stop?check(t.pending):recover(t.pending)):send(t.pending));}
   catch(e){
    if(e.code!=='TASK_CHANGED'||stop)throw e;
    const fresh=await api('GET',orgPath()+'/overview');if(!here())return;S.overview=projectConfirmedOwnerCompletions(fresh);
    const now=staleOpenRows().find(i=>i.id===q.id);
    if(!now){t.left.push({id:q.id,title:q.title,gone:true});t.pending=null;staleClearSave();render();continue;}
    const at=Date.parse(now.updatedAt||now.createdAt);
    if(now.state!==q.state||(now.lastReport?.id||null)!==q.report||!Number.isFinite(at)||!(at<t.cut))throw e;
    t.pending={id:q.id,clientId:newKey(),revision:now.revision};staleClearSave();
    await send(t.pending);
   }
   t.acked.push(q.id);t.pending=null;
  }catch(e){
   if(!here())return;
   if(e.code==='OFFLINE'||!e.status){t.step='stopped';t.error='offline';staleClearSave();render();return;}
   if(stop&&unknown(e)){t.pending=null;staleClearSave();break;}
   t.left.push({id:q.id,title:q.title,why:e.message});t.pending=null;
  }
  staleClearSave();render();
 }
 try{const fresh=await api('GET',orgPath()+'/overview');if(here())S.overview=projectConfirmedOwnerCompletions(fresh);}catch{ }
 if(!here())return;t.step='done';staleClearSave();render();
}
function staleClearNote(){
 const t=staleClear;if(S.owner!==true||!S.overview||!S.org)return null;
 const idle=()=>{const org=t.org;Object.assign(t,{step:'idle',org:null,queue:[],acked:[],left:[],pending:null,error:null});if(org)try{sessionStorage.removeItem(staleClearKey(org));}catch{ }};
 if(t.org&&t.org!==S.org.org.id&&t.step!=='running')idle();
 staleClearRestore(S.org.org.id);
 const tasks=n=>n+(n===1?' task':' tasks'),can=S.conn==='ok';
 const focusNext=id=>requestAnimationFrame(()=>requestAnimationFrame(()=>document.getElementById(id)?.focus({preventScroll:true})));
 const reset=()=>{idle();render();focusNext('owner-progress-heading');};
 const stays=t.left.filter(x=>!x.gone),total=t.queue.length-(t.left.length-stays.length),untouched=total-t.acked.length-stays.length;
 if(t.step==='running')return h('div',{class:'owner-stale is-result',id:'owner-stale-tasks'},h('p',{role:'status'},'Archiving '+Math.min(t.acked.length+stays.length+1,total)+' of '+total+'…'));
 if(t.step==='done'||t.step==='stopped'){
  const left=stays.length?h('div',{class:'owner-stale-left'},h('p',null,tasks(stays.length)+(stays.length===1?' stays':' stay')+' on Home, changed since you confirmed or refused by the office:'),h('ul',null,...stays.slice(0,5).map(x=>h('li',null,x.title||'Task')),stays.length>5?h('li',null,'and '+(stays.length-5)+' more'):null)):null;
  return h('div',{class:'owner-stale is-result',id:'owner-stale-tasks'},
   h('p',{role:'status'},t.step==='stopped'?t.acked.length+' of '+total+' archived. Not confirmed for the rest: '+(t.error==='reload'?'this page was reloaded before it finished.':'Staffmor stopped answering.'):tasks(t.acked.length)+' archived from Home.'+(untouched>0?' '+untouched+' not touched.':'')+' Restore any of them from Task archive.'),left,
   h('div',{class:'owner-stale-actions'},
    t.step==='stopped'?h('button',{type:'button',class:'btn primary',id:'owner-stale-retry',disabled:!can,onclick:()=>staleClearRun()},'Retry'):h('button',{type:'button',class:'btn quiet',id:'owner-stale-archive',disabled:!can,onclick:()=>{reset();ownerTaskControls.open('archived');}},'Open Task archive'),
    t.step==='stopped'?h('button',{type:'button',class:'btn quiet',id:'owner-stale-stop',disabled:!can,onclick:()=>staleClearRun({stop:true})},'Stop here'):h('button',{type:'button',class:'btn quiet',id:'owner-stale-close',onclick:reset},'Close')));
 }
 const now=staleOpenTasks(t.step==='confirm'?t.cut:Date.now()-STALE_TASK_MS),n=now.stale.length;
 if(!n){if(t.step==='confirm')idle();return null;}
 if(t.step==='confirm'){
  const since=new Date(t.cut).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  return h('div',{class:'owner-stale is-confirm',id:'owner-stale-tasks',role:'group','aria-labelledby':'owner-stale-heading'},
   h('p',{id:'owner-stale-heading',class:'owner-stale-heading'},'Archive '+tasks(n)+' from Home?'),
   h('p',null,'No update since '+since+'.'+(now.requests?' '+now.requests+(now.requests===1?' is':' are')+' waiting on your answer.':'')+(now.kept?' '+tasks(now.kept)+' updated since '+(now.kept===1?'stays':'stay')+'.':'')),
   h('p',{class:'owner-stale-more'},'Pickup pauses; nothing is deleted. Restore any of them from Task archive.'),
   h('div',{class:'owner-stale-actions'},
    h('button',{type:'button',class:'btn primary',id:'owner-stale-confirm',disabled:!can,onclick:()=>staleClearRun()},'Archive '+tasks(n)),
    h('button',{type:'button',class:'btn quiet',id:'owner-stale-cancel',onclick:()=>{idle();render();focusNext('owner-stale-review');}},'Cancel')));
 }
 return h('div',{class:'owner-stale',id:'owner-stale-tasks'},
  h('p',null,n+' open'+(n===1?' task has':' tasks have')+' had no update for more than a day.'),
  h('button',{type:'button',class:'btn quiet',id:'owner-stale-review',disabled:!can,onclick:()=>{Object.assign(t,{step:'confirm',cut:Date.now()-STALE_TASK_MS,org:S.org.org.id,queue:[],acked:[],left:[],pending:null,error:null});render();focusNext('owner-stale-cancel');}},'Archive '+(n===1?'it':'them')+'…'));
}
const ownerTaskControls=createTaskControlsUI({identity:()=>S.org?.org.id?(S.org.org.id+(wpSide()==='personal'?':personal':'')):null,organization:()=>S.org?.org.id||null,available:()=>S.owner===true&&S.conn==='ok',changed:()=>render(),
 read:input=>api('GET',orgPath()+'/task-controls?'+new URLSearchParams({...input,domain:wpSide()})),check:input=>api('GET',orgPath()+'/task-controls?'+new URLSearchParams({clientId:input.clientId})),recover:async input=>{const org=S.org?.org.id;if(!org||S.owner!==true||S.conn!=='ok')throw Error('The original office is unavailable.');try{return await api('GET',orgPath()+'/task-controls?'+new URLSearchParams({clientId:input.clientId}));}catch(e){if(e.status!==404&&e.code!=='NOT_FOUND')throw e;if(S.org?.org.id!==org||S.owner!==true||S.conn!=='ok')throw Error('The original office changed.');return api('POST',orgPath()+'/task-controls',input);}},mutate:input=>api('POST',orgPath()+'/task-controls',input),
 refresh:async()=>{const orgId=S.org?.org.id;if(!orgId)return;const overview=await api('GET',orgPath()+'/overview');if(S.org?.org.id===orgId){S.overview=projectConfirmedOwnerCompletions(overview);if(conversationTasks.view.selectedTaskId)await conversationTasks.load();render();}},
 afterArchive:id=>conversationTasks.afterArchive(id),onCompleted:item=>{ownerCompletionProjection.remember(item);S.overview=projectConfirmedOwnerCompletions(S.overview);conversationTasks.recordCompletion(item);},
 openOriginal:item=>go(chatHref(item.channelId,item.id)),openTask:id=>{const task=ownerTaskControls.task(id);if(task)openConversationTask(task);}});
const nativeTaskChecks=new Map(),nativeTaskPauses=new Map();
let nativeTaskComposerScope=null;
function nativeTaskScope(){return S.owner===true&&S.org?JSON.stringify([officeTag(),S.org.org.id,ownerMemberId()]):null;}
function nativeTaskComposerState(view,channelId,taskId){
 const scope=nativeTaskScope();if(scope!==nativeTaskComposerScope){nativeTaskPauses.clear();nativeTaskComposerScope=scope;}
 if(!taskId)return {ready:true,paused:false,canSend:true,data:null,taskId:null};
 const key=JSON.stringify([scope,channelId,taskId]),data=view?.data;
 const ready=Boolean(scope&&view?.selectedTaskId===taskId&&data?.conversationId===channelId&&data.focus?.conversationId===channelId&&data.focus.sourceMessageId===data.selectedTask?.id&&(data.selectedSourceMessageId===taskId||data.selectedTask?.id===taskId));
 if(!ready){nativeTaskPauses.delete(key);return {ready:false,paused:false,canSend:false,data:null,taskId:null};}
 if(!view.loading&&!view.error&&!view.preview){nativeTaskPauses.delete(key);nativeTaskPauses.set(key,{paused:data.selectedTask?.taskControl?.executionStop?.dispatchAllowed===false,words:taskPausedWords(data.selectedTask)});while(nativeTaskPauses.size>8)nativeTaskPauses.delete(nativeTaskPauses.keys().next().value);}
 const pause=nativeTaskPauses.get(key),paused=pause?.paused===true;
 return {ready:true,paused,pauseWords:pause?.words||TASK_PAUSED_WORDS,canSend:!paused,data,taskId:data.selectedTask.id};
}
async function readNativeTaskProgress({conversationId,selectedTaskId}){
 const scope=nativeTaskScope(),orgId=S.org?.org.id,key=JSON.stringify([scope,conversationId,selectedTaskId]);
 if(!scope||!orgId||S.route.view!=='channel'||S.route.threadId||S.route.channelId!==conversationId){const e=Error('Task progress is unavailable with current office access.');e.code='NOT_ALLOWED';throw e;}
 const current=()=>scope&&nativeTaskScope()===scope&&S.route.view==='channel'&&!S.route.threadId&&S.route.channelId===conversationId;
 const state=nativeTaskChecks.get(key)||{failures:0,retry:null};nativeTaskChecks.set(key,state);
 if(state.retry!==null){clearTimeout(state.retry);state.retry=null;}
 while(nativeTaskChecks.size>8){const first=nativeTaskChecks.keys().next().value;if(first===key)break;clearTimeout(nativeTaskChecks.get(first).retry);nativeTaskChecks.delete(first);}
 const controller=new AbortController();let timer;
 try{
  const deadline=new Promise((resolve,reject)=>{timer=setTimeout(()=>{controller.abort();const e=Error('Task progress did not answer within 10 seconds. Your conversation and draft are kept.');e.code='TASK_PROGRESS_PENDING';reject(e);},10000);});
  const result=await Promise.race([api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/conversations/'+conversationId+'/tasks'+(selectedTaskId?'?selectedTaskId='+selectedTaskId:''),undefined,{signal:controller.signal,current:()=>current()&&!controller.signal.aborted}),deadline]);
  state.failures=0;return result;
 }catch(original){
  let e=original;
  if(controller.signal.aborted){e=Error('Task progress did not answer within 10 seconds. Your conversation and draft are kept.');e.code='TASK_PROGRESS_PENDING';}
  else if(e.code==='OFFLINE'){e=Error('Task progress could not be checked. Your conversation and draft are kept.');e.code='NETWORK';}
  const transient=['NETWORK','UNAVAILABLE','TASK_PROGRESS_PENDING'].includes(e.code)||[408,429].includes(e.status)||e.status>=500;
  if(current()&&transient&&++state.failures<=4)state.retry=setTimeout(()=>{state.retry=null;if(current()&&S.route.selectedTaskId===selectedTaskId&&!conversationTasks.view.loading&&conversationTasks.view.error)void conversationTasks.load(selectedTaskId);},Math.min(8000,1000*2**state.failures));
  throw e;
 }finally{clearTimeout(timer);}
}
const conversationTasks=createConversationTaskReader({foreground:()=>!document.hidden&&!S.menuOpen&&S.route.view==='channel'&&!S.route.threadId?{conversationId:S.route.channelId,taskId:S.route.selectedTaskId}:null,readTask:createNativeTaskRead({api,scope:readFloorScope,path:orgPath}),scope:()=>S.org?JSON.stringify([officeTag(),S.org.org.id,ownerMemberId()]):null,currentConversation:()=>S.route.view==='channel'&&!S.route.threadId?S.route.channelId:null,onChange:()=>render(),onSelected:(id,c)=>{if(S.route.view==='channel'&&S.route.channelId===c&&!S.route.threadId&&S.route.selectedTaskId!==id){keepReadingPlace(c,captureFeed());S.route.selectedTaskId=id;try{history.replaceState(history.state,'',chatHref(c)+(id?'/task/'+id:''));}catch{}}},read:readNativeTaskProgress});
const conversationProgress=createConversationProgressView({h,changed:()=>render(),onSelectTask:id=>{S.route.selectedTaskId=null;return conversationTasks.select(id);},onOpenOriginal:ref=>go(chatHref(ref.channelId,ref.messageId)),onTaskControl:(task,op='edit')=>ownerTaskControls.open(op,task.id),project:(task,conversationId)=>taskPanelCard(task,conversationId),plan:task=>taskPlanPanel(task),update:(u,conversationId)=>taskPanelUpdate(u,conversationId)});
function openConversationTask(item){const target=taskOpenTarget(item);ownerWorkspace.close();go(chatHref(target.conversationId)+'/task/'+target.taskId);}
const ownerWorkspace=createOwnerWorkspaceShell({h,changed:()=>render(),brand:()=>createStaffmorLoadingBrand({document}),
  onDecision:ownerWorkspaceAnswer,onChat:ownerWorkspaceChat,conversationDetail:()=>ownerCatalogUI.render(),
  onStaffmor:()=>corner?.open(),workspaceStatus:()=>({identity:JSON.stringify([officeTag(),S.org?.org.id,ownerMemberId(),S.owner]),state:S.conn,label:workspaceConnectionStatusDecision({conn:S.conn}).label,available:Boolean(S.update||S.updateCheck?.state==='available'),canChat:S.owner===true&&S.conn==='ok'}),
  workspaceMenu:ownerWorkspaceMenu,
  workspaceLinks:()=>h('div',null,corner?.launcher(),homeOperationalStatus(),h('a',{href:homeHref()},'Home'),
    ['team','devices','inbox'].map(v=>h('a',{href:homeHref()+'/'+v},v==='inbox'?'Original Answer inbox':v[0].toUpperCase()+v.slice(1))),
    (S.org?.channels||[]).filter(c=>c.kind==='direct'||c.conversation===true).map(c=>h('a',{href:chatHref(c.id)},conversationLabel(c)))),
  taskDetail:ownerWorkspaceTaskDetail,
  historyDetail:args=>{
    const port=ownerWorkspacePorts.history || (typeof renderHistory==='function'?renderHistory:null);
    const content=port?port(args):h('div',null,
      h('p',{role:'status'},'Office activity is not connected to this view yet. Your accessible conversations remain available.'),
      S.org.channels.filter(c=>(c.kind==='direct'||c.conversation===true)&&(!args.agentId||c.seatId===args.agentId)).map(c=>h('p',null,h('a',{href:chatHref(c.id)},conversationLabel(c)))));
    return content;
  }});

const REMOTE_OFFICE='';
const deviceLink={url:'',busy:false,error:'',copied:false};
async function makeDeviceLink(){
 if(deviceLink.busy)return;deviceLink.busy=true;deviceLink.error='';deviceLink.copied=false;render();
 try{const r=await api('POST','/api/owner/device-link',{});const base=/^(127\.0\.0\.1|localhost)$/.test(location.hostname)?REMOTE_OFFICE:location.origin;deviceLink.url=base+'/#owner='+r.code;}
 catch(e){deviceLink.error=e?.message||'The link could not be made.';}
 deviceLink.busy=false;render();
}
function deviceLinkBlock(){
 if(S.owner!==true)return null;
 if(!deviceLink.url)return h('div',{class:'owner-menu-device'},h('button',{type:'button',class:'btn primary',id:'device-link',disabled:deviceLink.busy?'':null,onclick:makeDeviceLink},deviceLink.busy?'Making a link…':'Open on another device'),deviceLink.error?h('p',{class:'owner-menu-note',role:'alert'},deviceLink.error):null);
 const copy=()=>{navigator.clipboard?.writeText(deviceLink.url).then(()=>{deviceLink.copied=true;render();},()=>{});};
 const qr=h('div',{class:'owner-device-qr',id:'device-link-qr'});try{qr.innerHTML=qrSvg(deviceLink.url,{pixels:176,ink:'#000',paper:'#fff',label:'QR code of the link for another device'});}catch(e){qr.textContent='';}
 return h('div',{class:'owner-menu-device'},h('p',{class:'owner-menu-note'},'Point your phone\u2019s camera at this, or copy the link. It works once, within 10 minutes.'),
  qr,
  h('input',{type:'text',class:'owner-device-link',id:'device-link-url',readonly:'',value:deviceLink.url,'aria-label':'Link for another device',onfocus:e=>e.target.select()}),
  h('div',{class:'owner-menu-update-actions'},h('button',{type:'button',class:'btn quiet',id:'device-link-copy',onclick:copy},deviceLink.copied?'Copied':'Copy'),navigator.share?h('button',{type:'button',class:'btn quiet',id:'device-link-share',onclick:()=>navigator.share({url:deviceLink.url}).catch(()=>{})},'Share'):null,h('button',{type:'button',class:'btn quiet',id:'device-link-done',onclick:()=>{deviceLink.url='';render();}},'Done')));
}
function ownerWorkspaceMenu({page,close}){
 if(page==='tools')return h('nav',{'aria-label':'Office tools'},['settings','team','devices'].map(v=>h('a',{href:homeHref()+'/'+v},({settings:'Settings',team:'Team',devices:'Apps & devices'})[v])),h('button',{type:'button',class:'owner-menu-row',id:'office-history-entry',onclick:()=>{close?.();ownerWorkspace.open({kind:'history'});}},'History'),h('a',{href:'#/'},'Companies'));
 const c=S.updateCheck,available=Boolean(S.update||c?.state==='available'),checking=c?.state==='checking';
 const message=releaseStatusText(c,S.releaseCheck,available)||'Updates have not been checked yet.';
 return h('section',{class:'owner-menu-about'},h('dl',{},[['Office',S.conn==='ok'?'Connected':S.conn==='connecting'?'Checking':'Unavailable'],['Interface',coreBuildLine()],...speedRows(officeSpeed.summary())].map(([k,v])=>h('div',{},h('dt',{},k),h('dd',{},v)))),
  h('div',{class:'owner-menu-update-actions'},h('button',{type:'button',class:'btn quiet',id:'check-updates',disabled:checking,onclick:checkForUpdates},'Check for updates'),available?h('button',{type:'button',class:'btn primary',id:'update-now',onclick:updateNow},'Refresh interface'):null,S.owner===true&&S.org&&powerModulesEnabled()?h('button',{type:'button',class:'btn quiet',id:'owner-menu-delivery',onclick:()=>{close?.();openDelivery();}},'Delivery'):null,S.owner===true&&S.org&&powerModulesEnabled()?h('button',{type:'button',class:'btn quiet',id:'owner-menu-papercuts',onclick:()=>{close?.();openPapercuts();}},'Papercuts'):null),
  h('p',{class:'owner-menu-note',role:'status'},message),S.releaseCheck&&['available','unknown'].includes(S.releaseCheck.state)&&(S.releaseCheck.state==='available'&&officeUpdate.data?.canUpdate?h('button',{type:'button',class:'btn primary',id:'office-update-menu',disabled:officeUpdate.pressing?'':null,onclick:pressUpdate},'Update'):h('p',{class:'owner-menu-note'},'In your existing Staffmor coordinator chat, say: “Update this existing Staffmor office, reopen it, and continue its saved work.” Keep this office and its original request.')),c?.at?h('p',{class:'owner-menu-note'},'Last checked '+new Date(c.at).toLocaleString()):null,
  h('details',{class:'owner-menu-diagnostics'},h('summary',{},'Technical details'),h('p',{},'Interface build: '+(PAGE_BUILD||'Not reported')),h('p',{},'Host build: '+(S.hostVersion?.build||'Not reported')),h('p',{},'Interface checks compare this window with its installed host. App connections are separate.'),homeOperationalStatus().querySelector('.home-connection-status')));
}
function coreBuildLine(){
 const b=core?.build();
 return b?b+' \u00b7 Rust core':'Rust core not loaded';
}
function ownerWorkspaceTaskDetail(args) {
  const port=ownerWorkspacePorts.task || (typeof renderTaskTimeline==='function'?renderTaskTimeline:null);
  return port?port(args):h('div',null,
    h('p',{role:'status'},'Live task activity is not connected to this view yet. Open the original conversation for its messages and attachments.'),
    (()=>{const item=[...(S.overview?.inProgress||[]),...(S.overview?.needsOwner||[]),...(S.overview?.results||[])].find(x=>x.id===args.taskId);return item?h('a',{href:chatHref(item.channelId,item.id)},'Open original task and artifacts'):h('p',null,'Original task unavailable.');})());
}


let homePairDialog = null;
let pairRetainedInput = null;
function openHomePair(kind) {
  if(homePairDialog)return;
  const opener=document.activeElement, input=document.querySelector('.office-composer-input'),caret=input&&[input.selectionStart,input.selectionEnd,input.selectionDirection];
  const close=()=>{
    if(!homePairDialog||homePairDialog.dialog!==dialog)return;
    homePairDialog=null;
    closeTopLayer(dialog,()=>{
      try{dialog.close();}catch{}
      dialog.remove();
      if(input?.isConnected&&caret)input.setSelectionRange(...caret);
      opener?.isConnected&&focusText(opener,{preventScroll:true});
    });
  };
  const dialog=h('dialog',{class:'comm-pair-dialog','aria-labelledby':'device-access-title'},h('header',{class:'comm-pair-head'},h('h2',{id:'device-access-title'},kind==='invite'?'Teammate access':'Access on another device'),h('button',{class:'btn quiet',type:'button',onclick:close},'Close')),
    h('p',null,kind==='invite'?'An existing teammate must have verified access to this office. A contact address alone does not grant membership.':'On your other phone or computer, open Staffmor and sign in with your checkout email. Follow the emailed link and confirm the intended office and device. This device stays connected.'),
    h('a',{class:'btn primary',href:'https://example.invalid/office/',target:'_blank',rel:'noopener noreferrer'},'Open Staffmor sign-in'));
  homePairDialog={dialog,close};prepareTopLayerDialog(dialog,close);document.body.append(dialog);dialog.showModal();dialog.querySelector('button').focus();
}

function homeOperationalStatus() {
  const d=devicesHere(),error=devicesErrorHere();
  return h('section',{class:'home-operational-status','aria-label':'Office connection and app updates'},
    (()=>{const officeSt=workspaceConnectionStatusDecision({conn:S.conn}),badApps=(d?.apps||[]).map(app=>({app,st:connectorAppState(app)})).filter(x=>x.st.state==='unreachable');if(!officeSt.show&&!error&&!badApps.length)return null;return h('div',{class:'home-connection-status'},h('h2',null,'Connections'),officeSt.show?h('p',{class:'home-office-connection',role:'status','data-connection-state':S.conn},officeSt.label):null,badApps.length?h('ul',{class:'home-app-connection-list'},badApps.map(x=>h('li',null,h('span',null,x.app.name),h('span',null,x.st.label)))):null,error?h('p',{class:'home-connection-note'},'App connections could not be checked.'):null);})(),
    h('div',{class:'home-app-update'},h('h2',null,'App updates'),renderVersion({home:true})));
}
const workbenchDisclosures = new Set();
function workbenchDisclosure(key, attrs, ...content) {
  const scope = JSON.stringify([officeTag(), S.org?.org.id, ownerMemberId(), key]);
  return h('details', {...attrs, 'data-disclosure':key, open:workbenchDisclosures.has(scope),
    ontoggle:e=>{if(e.currentTarget.open)workbenchDisclosures.add(scope);else workbenchDisclosures.delete(scope);}}, ...content);
}
function inboxCount() {
  const c = S.chats;
  if (!c || !S.org || S.chatsOrg !== S.org.org.id || !c.inbox || S.inboxError) return null;
  if(Number.isSafeInteger(c.inbox.pending)&&c.inbox.pending>=0&&Number.isSafeInteger(c.inbox.actionable)&&c.inbox.actionable>=0&&c.inbox.actionable<=c.inbox.pending)return c.inbox.actionable;
  return typeof c.inbox.pending==='number'?Math.max(0,c.inbox.pending-(S.overview?.needsOwner||[]).filter(i=>currentOwnerAnswer(i)).length):c.inbox.pending;
}

async function refreshHomeSent() {
  const s = S.homeSent;
  if (!s || !S.org || s.orgId !== S.org.org.id || Date.now() - s.at > 15 * 60 * 1000) return;
  try {
    const url = '/api/orgs/' + encodeURIComponent(s.orgId) + '/channels/' + encodeURIComponent(s.channelId) + '/messages?limit=4&around=' + encodeURIComponent(s.messageId);
    const m = (await api('GET', url)).messages.find((x) => x.id === s.messageId);
    if (!m) return;
    s.recipients = Array.isArray(m.recipients) ? m.recipients : null;
    s.delivery = m.delivery || null;
  } catch {
  }
}
function sentState(sent) {
  if (sent.staffmor) return sent.delivery ? workLine({ delivery: sent.delivery }) : null;
  const r = Array.isArray(sent.recipients) && sent.recipients.length ? sent.recipients : null;
  if (!r) return null;
  if (r.every((x) => x.state === 'replied')) return h('p', { class: 'message-status', 'data-state': 'replied' }, nameList(r.map((x) => x.name)) + ' replied');
  return receipt({ channelId: sent.channelId, recipients: r });
}


S.activationOpen = false;
let activationWatch = null;
function watchActivation() {
  if (activationWatch || !S.org || !S.org.service || S.org.service.state !== 'waiting') return;
  activationWatch = setTimeout(async () => {
    activationWatch = null;
    try {
      const orgId=S.org?.org.id, prior=JSON.stringify(S.org?.service);
      const active=document.activeElement, focusId=active?.id, selection=typeof active?.selectionStart==='number'?[active.selectionStart,active.selectionEnd,active.selectionDirection]:null, scroll=[...document.querySelectorAll('[data-owner-scroll],.owner-page-content')].map((e,i)=>[e.dataset.ownerScroll||'page-'+i,e.scrollTop]),winY=window.scrollY;
      const st = await api('GET', '/api/activation');
      if(S.org?.org.id!==orgId)return;
      S.org.service = st;
      if(st.state!=='done'&&prior===JSON.stringify(st)){watchActivation();return;}
      if (st.state === 'done') {
        await refreshOrg();
        toast(S.org.org.activation.working ? 'Office Active. Continue setup to connect your AI app.' : 'Approved, but this organization is still not activated.',{kind:S.org.org.activation.working?'success':'concern'});
      }
      render();
      if(focusId){const target=document.getElementById(focusId);focusText(target,{preventScroll:true},{preserveActive:true});if(selection&&target?.setSelectionRange)target.setSelectionRange(...selection);}
      const freshScroll=[...document.querySelectorAll('[data-owner-scroll],.owner-page-content')];for(const [key,y] of scroll){const target=freshScroll.find((e,i)=>(e.dataset.ownerScroll||'page-'+i)===key);if(target)target.scrollTop=y;}window.scrollTo(0,winY);
    } catch {
    }
    watchActivation();
  }, 2000);
}
const activationCall = (path) => async (ev) => {
  if (ev && ev.currentTarget) ev.currentTarget.disabled = true;
  try {
    S.org.service = await api('POST', path, path.endsWith('/start') ? { orgId: S.org.org.id } : {});
    S.activationError = null;
    if (path.endsWith('/refresh')) await refreshOrg();
  } catch (e) {
    S.activationError = e.message;
  }
  render();
};

function renderActivation() {
  const o = S.org;
  const a = o.org.activation;
  const svc = o.service || { available: false, state: 'idle', refresh: {} };
  if (a && a.working && svc.savedTeam) {
    const t = svc.savedTeam;
    const answer = (use) => async (ev) => {
      if (use && hasUnsentDraftText()) {
        S.activationError = 'You have unsent text in this office, so the team stays as it is. To use the team you chose when you signed up, clear that text; sending it keeps this team.';
        return render();
      }
      ev.currentTarget.disabled = true;
      try {
        await api('POST', '/api/activation/saved-team', { orgId: o.org.id, use });
        await refreshOrg();
        S.activationError = null;
        toast(use ? 'Your team is set up the way you chose when you signed up.' : 'Kept this team.',{kind:'success'});
      } catch (e) {
        S.activationError = e.message;
      }
      render();
    };
    return h(
      'section',
      { class: 'panel activation saved-team', 'aria-labelledby': 'saved-team-head' },
      h('h2', { id: 'saved-team-head' }, 'Use the team you chose when you signed up?'),
      h('p', null, (t.kind ? t.kind + ': ' : '') + 'you with ' + t.seats.length + (t.seats.length === 1 ? ' agent' : ' agents') + '. It replaces this starting team, which nobody has used yet.'),
      h('ul', { class: 'team-plain' }, t.seats.map((x) => h('li', null, h('strong', null, x.name), h('span', null, x.job)))),
      S.activationError && notice('error', S.activationError),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'button', id: 'use-saved-team', onclick: answer(true) }, 'Use that team'), h('button', { class: 'btn quiet', type: 'button', onclick: answer(false) }, 'Keep this team')),
    );
  }
  if (a && a.working) {
    const r = svc.refresh || {};
    if (!r.message) return null;
    const action = r.outcome === 'unavailable' ? h('button', { class: 'btn', type: 'button', onclick: activationCall('/api/activation/refresh') }, 'Check again now')
      : r.outcome === 'replaced' || r.outcome === 'unauthenticated' ? h('button', { class: 'btn', type: 'button', onclick: activationCall('/api/activation/start') }, 'Activate here again')
      : null;
    return h('section', { class: 'panel activation renewal', 'aria-label': 'Your Staffmor subscription' }, h('p', null, r.message), S.activationError && notice('error', S.activationError), action && h('div', { class: 'btn-row' }, action));
  }
  if (!a) return null;
  const onFile = async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      await api('PUT', '/api/license', JSON.parse(await file.text()));
      await refreshOrg();
      S.activationOpen = false;
      toast(S.org.org.activation.working ? 'Activated. Your team can start work.' : 'The license was saved, but this organization is still not activated.',{kind:S.org.org.activation.working?'success':'concern'});
    } catch (e) {
      S.activationError = e instanceof SyntaxError ? 'That file is not a license file (it is not valid JSON).' : e.message;
    }
    render();
  };
  const lapsed = a.id === 'lapsed';
  if (a.overLimit) {
    const o2 = S.org;
    return h(
      'section',
      { class: 'panel activation over-limit', 'aria-labelledby': 'activation-head' },
      h('h2', { id: 'activation-head' }, 'Your team has more people and agents than seats'),
      h('p', null, 'It uses ' + o2.counts.seatsUsed + ' of ' + o2.org.plan.enabledSeatLimit + ' seats, so new work, invitations and devices are paused. Nothing was removed. Archive an agent or remove a person, or move to a larger plan, and work resumes.'),
      h('div', { class: 'btn-row' }, h('a', { class: 'btn primary', href: '#/org/' + encodeURIComponent(o2.org.id) + '/team' }, 'Adjust the team')),
    );
  }
  if (svc.state === 'waiting' && svc.userCode && svc.orgId === o.org.id) {
    watchActivation();
    const until = new Date(svc.expiresAt);
    return h(
      'section',
      { class: 'panel activation waiting', 'aria-labelledby': 'activation-head' },
      h('h2', { id: 'activation-head' }, 'Approve this office in your Staffmor account'),
      h('p', null, 'Open the link to continue with your trusted Staffmor session or emailed sign-in link. Confirm the intended office and computer before approving.'),
      h('div', { class: 'btn-row' }, h('a', { class: 'btn primary', href: svc.verifyUrl, target: '_blank', rel: 'noopener noreferrer', id: 'approve-link' }, 'Open Staffmor to approve'), h('button', { class: 'btn quiet', type: 'button', onclick: activationCall('/api/activation/cancel') }, 'Cancel')),
      h('p', { class: 'hint', role: 'status' }, svc.message || 'This page updates by itself once you approve. The link works until ' + until.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.'),
    );
  }
  const viaAccount = svc.available && !S.activationFileOpen;
  return h(
    'section',
    { class: 'panel activation ' + a.id, 'aria-labelledby': 'activation-head' },
    h('h2', { id: 'activation-head' }, lapsed ? 'Your subscription has ended' : 'This office is a preview'),
    h('p', null, lapsed
      ? 'New work, invitations and connected devices are paused. Everything here stays readable and exportable. Renew to pick up where you left off.'
      : 'Your team and settings are saved. Activate to let Claude Code and Codex pick up work, invite people and connect your phone.'),
    a.problem && h('p', { class: 'hint' }, 'Why: ' + a.problem + '.'),
    svc.state === 'failed' && svc.message && notice('error', svc.message),
    viaAccount
      ? h(
          'div',
          { class: 'activation-steps' },
          S.activationError && notice('error', S.activationError),
          h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'button', id: 'activate-action', onclick: activationCall('/api/activation/start') }, svc.state === 'failed' ? 'Start a new approval' : lapsed ? 'Renew' : 'Activate'), h('button', { class: 'btn quiet', type: 'button', onclick: () => ((S.activationFileOpen = true), (S.activationOpen = true), render()) }, 'Install a license file instead')),
          h('p', { class: 'hint' }, 'You approve it in your Staffmor account; nothing to copy or download.'),
        )
      : S.activationOpen
      ? h(
          'div',
          { class: 'activation-steps' },
          S.activationError && notice('error', S.activationError),
          h('p', null, 'Install the license file for this organization from your Staffmor purchase.'),
          h('label', { class: 'btn primary' }, 'Install license file…', h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: onFile })),
          svc.available && h('button', { class: 'btn quiet', type: 'button', onclick: () => ((S.activationFileOpen = false), render()) }, 'Activate with your Staffmor account instead'),
        )
      : h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'button', id: 'activate-action', onclick: () => ((S.activationOpen = true), (S.activationError = null), render()) }, lapsed ? 'Renew' : 'Activate')),
  );
}

const PERSON_STATE = {
  active: ['ok', 'Member'],
  invited: ['wait', 'Invited · holds a seat'],
  expired: ['bad', 'Invitation expired'],
  removed: ['', 'Removed · history kept'],
};
S.inviteOpen = false;
function renderPeople(full) {
  const o = S.org;
  const members = o.members || [];
  const canInvite = officeWorking();
  const act = (m, action, done) => async () => {
    try {
      await api('POST', orgPath() + '/members/' + encodeURIComponent(m.id) + '/' + action, {});
      await refreshOrg();
      toast(done,{kind:'success'});
    } catch (e) {
      S.error = e.message;
    }
    render();
  };
  const invite = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const draft = { name: fd.get('name'), contact: fd.get('contact') };
    const hold = async () => {
      await api('POST', orgPath() + '/additions', { kind: 'person', draft });
      await loadAdditions();
      S.inviteOpen = false;
      toast(draft.name + ' is waiting for a seat. Upgrade, then finish adding them.');
    };
    try {
      if (full) await hold();
      else {
        try {
          await api('POST', orgPath() + '/members', draft);
          S.inviteOpen = false;
          toast(draft.name + ' is invited and holds a seat.',{kind:'success'});
        } catch (e) {
          if (e.code !== 'SEAT_LIMIT') throw e;
          await hold();
        }
      }
      await refreshOrg();
    } catch (e) {
      S.error = e.message;
    }
    render();
  };
  const renameSelf = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const owner = members.find((m) => m.role === 'owner');
    try {
      await api('PATCH', orgPath() + '/members/' + encodeURIComponent(owner.id), { name: fd.get('name') });
      await refreshOrg();
      toast('Saved.',{kind:'success'});
    } catch (e) {
      S.error = e.message;
    }
    render();
  };
  const owner = members.find((m) => m.role === 'owner');
  return h(
    'section',
    { class: 'panel people', 'aria-labelledby': 'people-head' },
    h('div', { class: 'section-top' }, h('div', null, h('h2', { id: 'people-head' }, 'People'))),
    h(
      'ul',
      { class: 'people-list' },
      members.map((m) => {
        const [cls, label] = PERSON_STATE[m.state] || ['', m.state];
        const actions = [];
        if (m.role !== 'owner' && (m.state === 'invited' || m.state === 'expired')) actions.push(h('button', { class: 'btn quiet', type: 'button', onclick: act(m, 'remove', 'Invitation revoked. The seat is free.') }, 'Revoke invitation'));
        if (m.role !== 'owner' && m.state === 'active') actions.push(h('button', { class: 'btn quiet danger', type: 'button', onclick: act(m, 'remove', m.name + ' is removed. Their history stays.') }, 'Remove'));
        if (m.state === 'removed' && canInvite && !full) actions.push(h('button', { class: 'btn quiet', type: 'button', onclick: act(m, 'reinvite', m.name + ' is invited again.') }, 'Invite again'));
        const joinable = devicesHere() && devicesHere().available && (m.state === 'invited' || m.state === 'active');
        if (joinable) actions.push(h('button', { class: 'btn quiet', type: 'button', 'data-pair-member': m.id, onclick: () => openHomePair(m.state === 'invited'?'invite':'device') }, m.state === 'invited' ? 'Access instructions' : 'Add a device'));
        const code = S.codes && S.codes[m.id];
        const devices = ((devicesHere() && devicesHere().devices) || []).filter((d) => d.memberId === m.id);
        return h(
          'li',
          { class: 'person ' + m.state },
          h('div', null, h('strong', null, m.role === 'owner' ? 'You' : m.name), m.role === 'owner' ? h('span', { class: 'hint' }, ' · shown to others as ' + m.name) : m.contact ? h('span', { class: 'hint' }, ' · ' + m.contact) : null),
          h('span', { class: 'chips' }, m.role === 'owner' ? h('span', { class: 'chip brass' }, 'Owner') : h('span', { class: 'chip ' + cls }, label), m.state === 'invited' && m.inviteExpiresAt ? h('span', { class: 'hint' }, 'until ' + when(m.inviteExpiresAt)) : null),
          actions.length ? h('span', { class: 'btn-row' }, actions) : null,
          devices.length > 0 && h('ul', { class: 'device-list', 'aria-label': (m.role === 'owner' ? 'Your' : m.name + "'s") + ' devices' }, devices.map((d) =>
            h('li', null, h('span', null, d.name), h('button', { class: 'btn quiet danger', type: 'button', onclick: () => disconnectDevice(d) }, 'Disconnect')))),
        );
      }),
    ),
    owner &&
      h(
        'form',
        { class: 'composer-row rename-self', onsubmit: renameSelf },
        h('label', { class: 'field' }, h('span', null, 'Your name, as people and agents see it'), h('input', { type: 'text', name: 'name', required: true, maxlength: S.meta.limits.seatName, value: owner.name })),
        h('button', { class: 'btn', type: 'submit' }, 'Save'),
      ),
    !canInvite
      ? h('p', { class: 'hint' }, 'Activate this office to invite people.')
      : S.inviteOpen
          ? h(
              'form',
              { class: 'form invite', onsubmit: invite },
              h('label', { class: 'field' }, h('span', null, 'Name'), h('input', { type: 'text', name: 'name', required: true, maxlength: S.meta.limits.seatName, autocomplete: 'name' })),
              h('label', { class: 'field' }, h('span', null, 'How you reach them (optional)'), h('input', { type: 'text', name: 'contact', maxlength: 120, placeholder: 'Email or phone, for your own reference' })),
              h('p', { class: 'hint' }, full
                ? 'All seats are in use: inviting keeps them waiting here until you upgrade. Nothing is added before your office has room.'
                : 'The invitation holds a seat for 7 days. They join from their own phone or computer with a code from you once device connections are available through the Staffmor service; until then the invitation waits.'),
              h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'submit' }, 'Invite'), h('button', { class: 'btn quiet', type: 'button', onclick: () => ((S.inviteOpen = false), render()) }, 'Cancel')),
            )
          : h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onclick: () => ((S.inviteOpen = true), render()) }, 'Invite a person')),
  );
}

async function loadDevices() {
  const orgId = S.org && S.org.org.id;
  const ticket = ++devicesTicket;
  const current = () => ticket === devicesTicket && S.org && S.org.org.id === orgId;
  try {
    const list = await api('GET', orgPath() + '/devices');
    if (!current()) return;
    S.devices = { ...list, orgId };
    S.devicesError = null;
  } catch (e) {
    if (!current()) return;
    S.devicesError = { orgId, message: e.message };
  }
}
let devicesTicket = 0;
const devicesHere = () => (S.devices && S.org && S.devices.orgId === S.org.org.id ? S.devices : null);
const devicesErrorHere = () => (S.devicesError && S.org && S.devicesError.orgId === S.org.org.id ? S.devicesError.message : null);
function phoneReadiness() {
  const d = devicesHere();
  const failed = devicesErrorHere();
  if (!d) return { ok: false, text: failed ? 'Couldn’t check right now (' + failed + ').' : 'Checking…' };
  const stale = failed ? ' The latest check didn’t finish (' + failed + '); this is what the office said before.' : '';
  if (!d.available) return { ok: false, text: 'Device pairing isn’t ready yet: this office isn’t activated for other computers and phones. You can keep working on this computer.' + stale };
  const note = (d.lastError ? ' The last check with the Staffmor service failed (' + d.lastError + ').' : '') + stale;
  const mine = (d.devices || []).filter((x) => x.memberId === ownerMemberId()).map((x) => x.name || 'A device');
  if (!mine.length) return { ok: false, text: 'No paired devices are recorded for you. Open Devices for the available pairing options.' + note };
  return { ok: true, text: mine.length + (mine.length === 1 ? ' device is' : ' devices are') + ' paired with this office.' + note };
}

async function disconnectDevice(d) {
  const orgId = S.org.org.id;
  try {
    const list = await api('POST', orgPath() + '/devices/' + encodeURIComponent(d.deviceId) + '/disconnect', {});
    if (S.org && S.org.org.id === orgId) {
      devicesTicket++;
      S.devices = { ...list, orgId };
      S.devicesError = null;
    }
    toast(d.name + ' is disconnected.',{kind:'success'});
  } catch (e) {
    S.error = e.message;
  }
  render();
}

async function loadAdditions() {
  try {
    S.additions = (await api('GET', orgPath() + '/additions')).additions;
  } catch {
    S.additions = S.additions || [];
  }
}
async function finishAddition(id, { returning = false } = {}) {
  try {
    const out = await api('POST', orgPath() + '/additions/' + encodeURIComponent(id) + '/finish', {});
    const name = out.addition.draft.name;
    toast(out.member ? name + ' is invited and holds a seat.' : name + ' has joined the team.',{kind:'success'});
  } catch (e) {
    if (e.code === 'SEAT_LIMIT') toast(returning ? 'Your office has no free seat yet. When your upgrade shows here, finish adding.' : 'There is still no free seat. Upgrade first, or free a seat.',{kind:'concern'});
    else if (e.code === 'ADDITION_CLOSED') toast('That addition was discarded.',{kind:'info'});
    else S.error = e.message;
  }
  await Promise.all([refreshOrg(), loadAdditions()]);
  render();
}
async function discardAddition(id) {
  try {
    await api('POST', orgPath() + '/additions/' + encodeURIComponent(id) + '/discard', {});
    toast('Discarded. Nothing was added.',{kind:'success'});
  } catch (e) {
    S.error = e.message;
  }
  await loadAdditions();
  render();
}
function renderAdditions() {
  const list = S.additions || [];
  if (!list.length) return null;
  return h(
    'div',
    { class: 'pending-additions', 'aria-labelledby': 'pending-head' },
    h('h3', { id: 'pending-head' }, 'Waiting for a seat'),
    h('p', { class: 'hint' }, 'Every seat is in use. Upgrade in your Staffmor account, then finish adding. Nothing is added until your office has room.'),
    h('ul', { class: 'people-list' }, list.map((x) => {
      const a = x.addition;
      return h(
        'li',
        { class: 'person waiting' + (S.route.additionId === a.id ? ' is-target' : ''), id: 'addition-' + a.id },
        h('div', null, h('strong', null, a.draft.name), h('span', { class: 'hint' }, a.kind === 'person' ? ' · person' + (a.draft.contact ? ' · ' + a.draft.contact : '') : ' · agent · ' + a.draft.job)),
        h('span', { class: 'btn-row' },
          x.upgradeUrl && h('a', { class: 'btn primary', href: x.upgradeUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Upgrade'),
          h('button', { class: 'btn', type: 'button', onclick: () => finishAddition(a.id) }, 'Finish adding'),
          h('button', { class: 'btn quiet', type: 'button', onclick: () => discardAddition(a.id) }, 'Discard')),
      );
    })),
  );
}

function coordinationKey(){return S.org ? S.org.org.id+':'+ownerMemberId() : null;}
function coordinationHere(){return S.coordination.get(coordinationKey())||null;}
async function loadCoordination(){
 const key=coordinationKey(),orgId=S.org?.org.id,memberId=ownerMemberId();if(!key||!orgId)return;
 const prior=S.coordination.get(key),ticket=(prior?.ticket||0)+1;S.coordination.set(key,{...prior,ticket});
 try{const value=await api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/coordination/workload');
  if(coordinationKey()!==key||S.coordination.get(key)?.ticket!==ticket)return;
  const data=checkedTeam(value,{orgId,memberId});if(!data)throw new Error('The original Team scope could not be verified.');
  S.coordination.set(key,{data,ticket,error:null});
 }catch(e){if(coordinationKey()===key&&S.coordination.get(key)?.ticket===ticket)S.coordination.set(key,{...(e.status===401||e.status===403?{}:prior),ticket,error:e.message});}
}
const flowGuidance=createStaffmorFlowGuidance({h,art:'/art/'});
const teamCoordination=createTeamCoordination({h,guide:flowGuidance.guide,base:()=>homeHref(),seatName:id=>seatById(id)?.name||'An authorized worker',connection:()=>S.conn});
function wpOrgProjection(org){
  const seats=projectTeam(org.seats,domainIndex(org),wpSide()),enabled=seats.filter(s=>s.enabled);
  const ids=new Set(seats.map(s=>s.id));
  return {...org,seats:seats.map(s=>({...s,reportsTo:ids.has(s.reportsTo)?s.reportsTo:null})),channels:org.channels.filter(c=>c.domain===wpSide()||(wpSide()==='work'&&!c.domain)),counts:{...org.counts,enabledSeats:enabled.length,seatsUsed:(org.counts.people||0)+enabled.length,claudeSeats:enabled.filter(s=>s.platform==='claude').length,chatgptSeats:enabled.filter(s=>s.platform==='chatgpt').length}};
}
async function wpAskPersonalAgent(){
  let room=officeFeedRoom();
  if(!room){await wpSetupPersonal();room=officeFeedRoom();if(!room)return;}
  const key=composerDraftKey(room.id),d=S.drafts.get(key);
  if(!d?.text?.trim()){S.drafts.set(key,{text:'I want a personal agent for ',target:'',clientId:newKey(),sending:false,error:null,replyTo:null,about:null,attachments:[],mentions:[]});saveDrafts();}
  go(chatHref(room.id));
}
function renderTeam(){
  const original=S.org,overview=S.overview;
  S.org=wpOrgProjection(original);S.overview=projectOverview(overview,wpIndex(),wpSide());
  try{const node=renderTeamManagement();node.dataset.wpTeam=wpSide();return node;}finally{S.org=original;S.overview=overview;}
}
function wpCoordination(data){
  if(!data)return data;
  const index=wpIndex(),side=wpSide(),pending=data.whatNeedsYou.pending.filter(x=>index.channels.get(x.channelId)===side);
  return {...data,agents:projectTeam(data.agents,index,side),work:projectOverview(data.work,index,side),whatNeedsYou:{...data.whatNeedsYou,pending,pendingCount:pending.length}};
}
function renderTeamManagement() {
  const o = S.org;
  const reveal = S.homeTeamAction;
  if (reveal?.orgId === o.org.id) requestAnimationFrame(() => {
    if (S.route.view !== 'team' || S.org?.org.id !== reveal.orgId) return;
    const target = reveal.action === 'invite' ? document.querySelector('form.invite input') : document.querySelector('[data-pair-member="' + ownerMemberId() + '"]');
    if (target) { const box = target.closest('details'); if (box) box.open = true; target.scrollIntoView({ block: 'center' }); focusText(target, { preventScroll: true }); S.homeTeamAction = null; }
  });
  const base = '#/org/' + encodeURIComponent(o.org.id);
  const section=S.route.teamSection||'overview',overview=section==='overview';
  const limit = o.org.plan.enabledSeatLimit;
  const full = limit != null && o.counts.seatsUsed >= limit;
  const enabled = enabledSeats();
  const archived = o.seats.filter((s) => !s.enabled);
  return h(
    'div',
    { class: 'team'+(overview?'':' team-section-view') },
    overview ? h(
      'header',
      { class: 'page-head' },
      h(
        'div',
        null,
        h('h1', null, o.org.name),
      ),
      h(
        'div',
        { class: 'btn-row' },
        h('a', { class: full ? 'btn' : 'btn primary', href: base + '/seat/new', title: full ? 'All seats are in use: the agent will wait until you upgrade' : null }, wpSide() === 'personal' ? 'Add a personal seat' : 'Add a seat'),
      ),
    ) : h('header',{class:'page-head team-section-head'},h('div',null,h('h1',{id:'global-page-title',tabindex:-1},section[0].toUpperCase()+section.slice(1)),h('p',{class:'sub'},o.org.name+' · Team'))),
    overview && o.org.plan.overLimitBy > 0 &&
      notice('info', 'This organization uses ' + o.org.plan.overLimitBy + ' more ' + (o.org.plan.overLimitBy === 1 ? 'seat' : 'seats') + ' than its ' + o.org.plan.enabledSeatLimit + '-seat pool for people and agents' + (o.org.plan.problem ? ' (' + o.org.plan.problem + ')' : '') + '. Nothing was removed. Archive an agent or remove a person to fit, or move to a larger plan; adding people or agents is paused until then.'),
    overview && full && !o.org.plan.overLimitBy && notice('info', 'All ' + limit + ' seats are in use. Archive an agent or remove a person to free one, or move to a larger plan.'),
    !overview && teamCoordination.render(wpCoordination(coordinationHere()?.data),section,{error:coordinationHere()?.error,refresh:async()=>{await loadCoordination();if(S.route.view==='team')render();}}),
    overview && renderAdditions(),
    overview && h('section', { class: 'panel wp-team', 'aria-label': 'Agents' },
      enabled.length ? enabled.map((s) => wpTeamRow(s, base)) : h('p', { class: 'hint' }, 'No seats yet. Add the first one.')),
    overview && archived.length > 0 && workbenchDisclosure('team-archived', { class: 'panel wp-team-archived' },
      h('summary', null, 'Archived \u00b7 ' + archived.length),
      archived.map((s) => h('div', { class: 'archived-row' },
        h('div', null, h('strong', null, s.name), ' \u00b7 ', s.job),
        h('button', { class: 'btn', type: 'button', disabled: full, title: full ? 'All seats are in use' : null, onclick: () => seatAction(s, 'enable') }, 'Re-enable')))),
    overview && workbenchDisclosure('team-people', { class: 'panel wp-team-more' }, h('summary', null, 'People'), renderPeople(full)),
    overview && workbenchDisclosure('team-org', { class: 'panel wp-team-more' }, h('summary', null, 'Org details'), renderOrgDetails()),
    section==='insights' && renderUsageHistory(),
  );
}
let wpTeamOpenSeat = null;
function wpTeamRow(s, base) {
  const open = wpTeamOpenSeat === s.id;
  const savePrompt = async (e) => {
    const text = e.target.value;
    if (text === (s.personality || '')) return;
    try { await api('PATCH', orgPath() + '/seats/' + encodeURIComponent(s.id), { personality: text }); await refreshOrg(); toast(s.name + ' is saved.', { kind: 'success' }); }
    catch (err) { toast(err.message || 'The core prompt could not be saved.'); }
    render();
  };
  return h('details', { class: 'wp-team-row', 'data-seat': s.id, open: open ? '' : null,
      ontoggle: (e) => { const was = wpTeamOpenSeat; wpTeamOpenSeat = e.currentTarget.open ? s.id : was === s.id ? null : was; if (wpTeamOpenSeat !== was) render(); } },
    h('summary', null, h('strong', null, s.name), h('span', { class: 'wp-team-job' }, s.job)),
    open ? h('div', { class: 'wp-team-edit' },
      seatProfilePanel.render(s),
      h('label', { class: 'field' }, h('span', null, 'Core prompt'),
        h('textarea', { name: 'personality', rows: 5, maxlength: S.meta.limits.personality, onchange: savePrompt }, s.personality || '')),
      h('a', { class: 'btn quiet', href: base + '/seat/' + encodeURIComponent(s.id) }, 'All settings')) : null);
}

function renderUsageHistory() {
  const u = USAGE.get(S.org.org.id);
  if (!u || !u.records || !u.records.length) return null;
  return h(
    'section',
    { class: 'panel usage-history', 'aria-labelledby': 'usage-head' },
    h('h2', { id: 'usage-head' }, 'Usage history'),
    h('p', { class: 'hint' }, 'Plan usage your agents reported in the Staffmor workspace, kept as history. It is not current usage.'),
    h('ul', null, u.records.map((r) => h('li', null,
      (seatById(r.seatId) || { name: r.who || 'An agent' }).name + ' · ' + [r.provider, r.plan].filter(Boolean).join(' ') + ' · ',
      r.windows.map((w) => (w.label || 'window') + ' ' + (w.usedPercent != null ? w.usedPercent + '% used' : '')).join(', ') || 'no windows',
      r.observedAt ? h('span', { class: 'hint' }, ' · seen ' + when(r.observedAt)) : null,
    ))),
  );
}

async function seatAction(seat, action) {
  try {
    await api('POST', orgPath() + '/seats/' + encodeURIComponent(seat.id) + '/' + action, {});
    await refreshOrg();
    toast(action === 'archive' ? seat.name + ' is archived. The seat is free.' : seat.name + ' is back on the team.',{kind:'success'});
    go('#/org/' + encodeURIComponent(S.org.org.id) + '/team');
  } catch (e) {
    S.error = e.message;
    render();
  }
}

function renderOrgDetails() {
  const o = S.org;
  const onSubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    try {
      await api('PATCH', orgPath(), { name: fd.get('name'), mission: fd.get('mission') });
      await refreshOrg();
      toast('Saved.',{kind:'success'});
      render();
    } catch (e) {
      S.error = e.message;
      render();
    }
  };
  return h(
    'section',
    { class: 'panel', 'aria-labelledby': 'details-head' },
    h('h2', { id: 'details-head' }, 'Organization details'),
    h(
      'form',
      { class: 'form', onsubmit: onSubmit, style: null },
      h('label', { class: 'field' }, h('span', null, 'Name'), h('input', { type: 'text', name: 'name', required: true, maxlength: S.meta.limits.orgName, value: o.org.name })),
      h('label', { class: 'field' }, h('span', null, 'What it is for'), h('textarea', { name: 'mission', maxlength: S.meta.limits.mission, value: o.org.mission })),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'submit' }, 'Save details')),
    ),
  );
}

const guidePickerFilters=new Map();
const seatEditorDrafts=new Map();
let lastCreatedOnboarding=null;
const desktopSessionsCache={orgId:null,loading:false,data:null,error:'',fetchedAt:0,reqId:0};
const seatOnboardingCache=new Map();
const seatConnectionState=new Map();

function seatSessionKind(seat){
  if(!seat)return null;
  if(seat.platform==='claude')return 'claude';
  if(seat.platform==='chatgpt')return 'chatgpt';
  if(seat.platform==='connector'){
    const label=String(seat.connector?.label||'');
    const cmd=String(seat.connector?.command||'');
    if(/customcli/i.test(label))return null;
    if(/google|antigravity/i.test(label)||/antigravity/i.test(cmd))return 'google-antigravity';
  }
  return null;
}

function desktopSessionLabel(s){
  const title=String(s?.title||'').trim();
  const raw=String(s?.cwd||'').replace(/\/+$/,'');
  const parts=raw?raw.split('/').filter(Boolean):[];
  const folder=parts.length>=2?parts.slice(-2).join('/'):(parts[0]||String(s?.folderLabel||'').trim());
  if(title&&folder&&folder.includes('/'))return title+' · '+folder;
  if(title&&folder&&folder.toLowerCase()!==title.toLowerCase())return title+' · '+folder;
  return title||folder||String(s?.id||'').slice(0,12);
}

function desktopSessionPayload(s){
  if(!s||!s.kind)return null;
  if(s.kind==='claude')return {kind:'claude',sessionId:s.sessionId,nativeDesktopId:s.nativeDesktopId,cwd:s.cwd};
  if(s.kind==='chatgpt')return {kind:'chatgpt',threadId:s.threadId,...(s.cwd?{cwd:s.cwd}:{})};
  if(s.kind==='google-antigravity')return {kind:'google-antigravity',conversationId:s.conversationId};
  return null;
}

function seatConnEntry(orgId,seatId){
  const key=orgId+':'+seatId;
  let entry=seatConnectionState.get(key);
  if(!entry){entry={selectedSessionId:'',binding:false,bindMessage:'',bindError:'',testing:false,testResult:null,testError:''};seatConnectionState.set(key,entry);}
  return entry;
}

function loadDesktopSessionsForOrg(force=false){
  const orgId=S.org?.org?.id;
  if(!orgId||S.owner!==true)return;
  if(!force&&desktopSessionsCache.orgId===orgId&&(desktopSessionsCache.loading||(desktopSessionsCache.data&&Date.now()-desktopSessionsCache.fetchedAt<20000)))return;
  const reqId=++desktopSessionsCache.reqId;
  desktopSessionsCache.orgId=orgId;
  desktopSessionsCache.loading=true;
  desktopSessionsCache.error='';
  api('GET',orgPath()+'/desktop-sessions').then(data=>{
    if(desktopSessionsCache.reqId!==reqId||S.org?.org?.id!==orgId)return;
    desktopSessionsCache.data={
      claude:Array.isArray(data?.claude)?data.claude:[],
      chatgpt:Array.isArray(data?.chatgpt)?data.chatgpt:[],
      'google-antigravity':Array.isArray(data?.['google-antigravity'])?data['google-antigravity']:[],
      observedAt:data?.observedAt||null,
    };
    desktopSessionsCache.fetchedAt=Date.now();
    desktopSessionsCache.loading=false;
    render();
  }).catch(()=>{
    if(desktopSessionsCache.reqId!==reqId||S.org?.org?.id!==orgId)return;
    if(!desktopSessionsCache.data)desktopSessionsCache.data={claude:[],chatgpt:[],'google-antigravity':[],observedAt:null};
    desktopSessionsCache.loading=false;
    render();
  });
}

function ensureSeatOnboarding(seat,force=false){
  const orgId=S.org?.org?.id;
  if(!orgId||!seat?.id||S.owner!==true)return null;
  const key=orgId+':'+seat.id;
  const cur=seatOnboardingCache.get(key);
  if(!force&&cur&&(cur.loading||cur.prompt||cur.loaded))return cur;
  const entry={loading:true,loaded:false,prompt:cur?.prompt||'',error:''};
  seatOnboardingCache.set(key,entry);
  api('GET',orgPath()+'/seats/'+encodeURIComponent(seat.id)+'/onboarding').then(res=>{
    if(S.org?.org?.id!==orgId)return;
    const prompt=String(res?.onboardingPrompt||res?.onboarding?.prompt||'').trim();
    seatOnboardingCache.set(key,{loading:false,loaded:true,prompt,error:''});
    if(lastCreatedOnboarding&&lastCreatedOnboarding.orgId===orgId&&lastCreatedOnboarding.seatId===seat.id&&prompt&&!lastCreatedOnboarding.prompt){
      lastCreatedOnboarding.prompt=prompt;
    }
    render();
  }).catch(()=>{
    if(S.org?.org?.id!==orgId)return;
    seatOnboardingCache.set(key,{loading:false,loaded:true,prompt:entry.prompt||'',error:''});
    render();
  });
  return entry;
}

async function copyOnboardingPrompt(seatName,prompt){
  const text=String(prompt||'').trim();
  if(!text)return;
  let copied=false;
  try{
    if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
      await navigator.clipboard.writeText(text);
      copied=true;
    }
  }catch{}
  if(!copied){
    try{
      const ta=document.createElement('textarea');
      ta.value=text;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';
      document.body.append(ta);ta.select();copied=document.execCommand('copy');ta.remove();
    }catch{}
  }
  toast(copied?'Copied onboarding prompt for '+seatName+'.':'Select and copy the onboarding prompt above.',{kind:copied?'success':'concern'});
}

async function runSeatBindSession(seat,sessionObj){
  const orgId=S.org?.org?.id;
  if(!orgId||!seat?.id||!sessionObj)return;
  const payload=desktopSessionPayload(sessionObj);
  if(!payload)return;
  const st=seatConnEntry(orgId,seat.id);
  if(st.binding)return;
  st.binding=true;st.bindError='';st.bindMessage='';
  render();
  try{
    const res=await api('POST',orgPath()+'/seats/'+encodeURIComponent(seat.id)+'/bind-session',payload);
    const delivered=Boolean(res?.onboardingDelivered);
    st.bindMessage=res?.message||(delivered?(seat.name+' linked and onboarding sent to Antigravity — no copy-paste needed.'):(seat.name+' linked to desktop session.'));
    st.onboardingDelivered=delivered;
    st.selectedSessionId='';
    if(res?.onboardingPrompt){
      seatOnboardingCache.set(orgId+':'+seat.id,{loading:false,loaded:true,prompt:String(res.onboardingPrompt),error:''});
    }
    if(lastCreatedOnboarding&&lastCreatedOnboarding.orgId===orgId&&lastCreatedOnboarding.seatId===seat.id){
      lastCreatedOnboarding.bound=true;
      lastCreatedOnboarding.boundMessage=st.bindMessage;
      lastCreatedOnboarding.onboardingDelivered=delivered;
      if(res?.onboardingPrompt)lastCreatedOnboarding.prompt=String(res.onboardingPrompt);
    }
    toast(st.bindMessage,{kind:'success'});
    desktopSessionsCache.fetchedAt=0;
    loadDesktopSessionsForOrg(true);
    await refreshOrg().catch(()=>{});
  }catch(e){
    st.bindError=(e&&e.message)||'Could not link desktop session.';
    toast(st.bindError,{kind:'concern'});
  }finally{
    st.binding=false;
    render();
  }
}

async function runSeatTestPing(seat){
  const orgId=S.org?.org?.id;
  if(!orgId||!seat?.id)return;
  const st=seatConnEntry(orgId,seat.id);
  if(st.testing)return;
  st.testing=true;st.testError='';
  render();
  try{
    const res=await api('POST',orgPath()+'/seats/'+encodeURIComponent(seat.id)+'/test-ping',{send:false});
    st.testResult=res;
  }catch(e){
    st.testError=(e&&e.message)||'Could not test connection.';
  }finally{
    st.testing=false;
    render();
  }
}

function renderTestPingChecks(res){
  if(!res)return null;
  const labels={workspaceReady:'Workspace',routeRegistered:'Route',commsHealthy:'Comms'};
  const pills=[];
  pills.push(h('span',{class:'seat-conn-pill '+(res.reachable||res.ok?'is-ok':'is-warn')},res.reachable||res.ok?'✓ Reachable':'! Needs attention'));
  if(res.checks&&typeof res.checks==='object'){
    for(const [k,v] of Object.entries(res.checks)){
      if(typeof v!=='boolean')continue;
      const lbl=labels[k]||k.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase());
      pills.push(h('span',{class:'seat-conn-pill '+(v?'is-ok':'is-warn')},(v?'✓ ':'! ')+lbl));
    }
  }
  const issues=Array.isArray(res.issues)?res.issues.filter(Boolean):[];
  return h('div',{class:'seat-conn-result','aria-live':'polite'},
    h('div',{class:'seat-conn-checks'},pills),
    issues.length?h('ul',{class:'seat-conn-issues'},issues.map(iss=>h('li',null,iss.summary||iss.detail||iss.code||'Check failed'))):null);
}

function renderDmConnectionCompact(seat){
  const orgId=S.org?.org?.id;
  if(!orgId||!seat||!seat.enabled||S.owner!==true)return null;
  const kind=seatSessionKind(seat);
  const st=seatConnEntry(orgId,seat.id);
  const act=activityFor(seat.id);
  const pulseReasons=(typeof workPulseState!=='undefined'&&workPulseState.orgId===orgId&&workPulseState.data?.commsHealth?.seatReasons)||null;
  const reason=pulseReasons?.[seat.id];
  const isOk=st.testResult?Boolean(st.testResult.reachable||st.testResult.ok):(!reason&&(act.state==='working'||act.state==='free'||act.state==='waiting'));
  const statusText=st.testResult?(isOk?'Reachable':'Needs attention'):reason?.shortLabel?reason.shortLabel:(act.state==='working'?'Active now':'Connected');
  const sessions=kind&&desktopSessionsCache.orgId===orgId&&Array.isArray(desktopSessionsCache.data?.[kind])?desktopSessionsCache.data[kind]:[];
  const appLabel=kind==='claude'?'Claude':kind==='chatgpt'?'ChatGPT':kind==='google-antigravity'?'Antigravity':'Desktop';
  let chosenId=st.selectedSessionId&&sessions.some(s=>s.id===st.selectedSessionId)?st.selectedSessionId:'';
  if(!chosenId&&sessions.length){
    const q=String(seat.name||'').trim().toLowerCase();
    const match=sessions.find(s=>String(s.title||'').trim().toLowerCase()===q||String(s.folderLabel||'').trim().toLowerCase()===q);
    chosenId=(match||sessions[0]).id;
    st.selectedSessionId=chosenId;
  }
  const chosen=sessions.find(s=>s.id===chosenId)||null;
  return h('div',{class:'dm-conn-compact','data-seat-conn':seat.id},
    h('div',{class:'dm-conn-row'},
      h('span',{class:'dm-conn-state '+(isOk?'is-ok':'is-warn')},
        h('i',{class:'dm-conn-dot','aria-hidden':'true'}),
        h('span',null,(seat.connector?.label||platformLabel(seat.platform,seat))+' · '+statusText)),
      h('button',{type:'button',class:'btn quiet dm-conn-test',disabled:st.testing?true:null,onclick:()=>runSeatTestPing(seat)},st.testing?'Testing…':'Test')),
    st.testError?h('p',{class:'seat-profile-error',role:'alert'},st.testError):null,
    st.testResult?renderTestPingChecks(st.testResult):null,
    kind?h('details',{class:'dm-conn-link',ontoggle:e=>{if(e.currentTarget.open)loadDesktopSessionsForOrg(false);}},
      h('summary',null,'Link '+appLabel+' session'),
      h('div',{class:'dm-conn-link-body'},
        sessions.length
          ? h('select',{class:'seat-profile-select','aria-label':appLabel+' desktop session',value:chosenId,disabled:st.binding?true:null,onchange:e=>{st.selectedSessionId=e.target.value;render();}},
              sessions.map(s=>h('option',{value:s.id,selected:s.id===chosenId||null},desktopSessionLabel(s))))
          : h('p',{class:'seat-profile-note'},desktopSessionsCache.loading?'Scanning '+appLabel+' sessions…':'No open '+appLabel+' sessions found.'),
        h('div',{class:'dm-conn-link-acts'},
          sessions.length?h('button',{type:'button',class:'btn primary',disabled:st.binding||!chosen?true:null,onclick:()=>runSeatBindSession(seat,chosen)},st.binding?'Linking…':'Link session'):null,
          h('button',{type:'button',class:'btn quiet',disabled:desktopSessionsCache.loading?true:null,onclick:()=>loadDesktopSessionsForOrg(true)},desktopSessionsCache.loading?'Scanning…':'Refresh')),
        st.bindMessage?h('p',{class:'seat-profile-note',role:'status'},st.bindMessage):null,
        st.bindError?h('p',{class:'seat-profile-error',role:'alert'},st.bindError):null)):null);
}

function openPersonalAddSeatPanel(){
  if(!S.org||S.owner!==true)return;
  const scope=S.org.org.id+':'+ownerMemberId();
  const narrow=window.innerWidth<=760;
  const key=scope+':'+(narrow?'phone':'desk');
  let state=groupRailStates.get(key);
  if(!state)groupRailStates.set(key,state={scope,menu:null,draft:null});
  const idp=narrow?'of-team':'of';
  Object.assign(state,{
    menu:null,
    draft:null,
    addSeat:{name:'',app:'google-antigravity',job:'',domain:'personal',selectedSessionId:'',sessions:null,sessionsLoading:false,needsSessionsFetch:true,busy:false,error:''},
    focusTarget:{id:idp+'-add-seat-name',form:true},
  });
  if(narrow){S.teamOpen=true;teamOpenedAt=performance.now();}
  render();
}

function renderSeatConnectionPanel(seat){
  const orgId=S.org?.org?.id;
  if(!orgId||!seat||!seat.enabled||S.owner===false)return null;
  const kind=seatSessionKind(seat);
  const st=seatConnEntry(orgId,seat.id);
  if(kind)loadDesktopSessionsForOrg(false);
  const onboardEntry=ensureSeatOnboarding(seat,false);
  const promptText=(lastCreatedOnboarding&&lastCreatedOnboarding.orgId===orgId&&lastCreatedOnboarding.seatId===seat.id&&lastCreatedOnboarding.prompt)||onboardEntry?.prompt||'';
  const sessions=kind&&desktopSessionsCache.orgId===orgId&&Array.isArray(desktopSessionsCache.data?.[kind])?desktopSessionsCache.data[kind]:[];
  const appLabel=kind==='claude'?'Claude':kind==='chatgpt'?'ChatGPT':kind==='google-antigravity'?'Antigravity':'Desktop';
  let chosenId=st.selectedSessionId&&sessions.some(s=>s.id===st.selectedSessionId)?st.selectedSessionId:'';
  if(!chosenId&&sessions.length){
    const q=String(seat.name||'').trim().toLowerCase();
    const match=sessions.find(s=>String(s.title||'').trim().toLowerCase()===q||String(s.folderLabel||'').trim().toLowerCase()===q);
    chosenId=(match||sessions[0]).id;
    st.selectedSessionId=chosenId;
  }
  const chosenSession=sessions.find(s=>s.id===chosenId)||null;
  return h('section',{class:'panel seat-connection','aria-labelledby':'seat-conn-head'},
    h('div',{class:'seat-conn-head'},
      h('h2',{id:'seat-conn-head'},'Desktop session & connection'),
      kind?h('button',{type:'button',class:'seat-conn-btn is-quiet',disabled:desktopSessionsCache.loading||st.binding||null,onclick:()=>loadDesktopSessionsForOrg(true)},desktopSessionsCache.loading?'Scanning…':'Refresh'):null),
    kind?h('div',{class:'seat-conn-block'},
      h('p',{class:'seat-conn-label'},'Link live '+appLabel+' desktop session'),
      sessions.length
        ? h('div',{class:'seat-conn-row'},
            h('select',{class:'seat-conn-select',id:'seat-conn-session-'+seat.id,'aria-label':'Unclaimed '+appLabel+' desktop sessions',value:chosenId,disabled:st.binding||null,onchange:e=>{st.selectedSessionId=e.target.value;render();}},
              sessions.map(s=>h('option',{value:s.id,selected:chosenId===s.id||null},desktopSessionLabel(s)))),
            h('button',{type:'button',class:'seat-conn-btn is-primary',id:'seat-conn-link-'+seat.id,disabled:st.binding||!chosenSession||null,onclick:()=>runSeatBindSession(seat,chosenSession)},st.binding?'Linking…':'Link session'))
        : h('p',{class:'seat-conn-note'},desktopSessionsCache.loading?'Scanning for unclaimed live '+appLabel+' sessions…':'No unclaimed live '+appLabel+' desktop sessions found right now. Open a chat in '+appLabel+' and click Refresh.'),
      st.bindMessage?h('p',{class:'seat-conn-note is-ok',role:'status'},st.bindMessage):null,
      st.bindError?h('p',{class:'seat-conn-note is-err',role:'alert'},st.bindError):null):null,
    h('div',{class:'seat-conn-block'},
      h('div',{class:'seat-conn-row'},
        h('button',{type:'button',class:'seat-conn-btn',id:'seat-conn-test-'+seat.id,disabled:st.testing||null,onclick:()=>runSeatTestPing(seat)},st.testing?'Testing…':'Test connection')),
      st.testError?h('p',{class:'seat-conn-note is-err',role:'alert'},st.testError):null,
      renderTestPingChecks(st.testResult)),
    h('div',{class:'seat-conn-block'},
      h('p',{class:'seat-conn-label'},st.onboardingDelivered?'Onboarding was sent straight to '+seat.name+' in Antigravity (copy only if you need to re-send)':'Give this to '+seat.name+' in their desktop chat to finish onboarding'),
      promptText
        ? [
            h('pre',{class:'seat-onboard-prompt'},promptText),
            h('div',{class:'seat-conn-row'},
              h('button',{type:'button',class:'seat-conn-btn',id:'seat-conn-copy-prompt-'+seat.id,onclick:()=>copyOnboardingPrompt(seat.name,promptText)},st.onboardingDelivered?'Copy prompt (optional)':'Copy onboarding prompt')),
          ]
        : h('p',{class:'seat-conn-note'},onboardEntry?.loading?'Preparing onboarding prompt…':'Onboarding prompt will appear once the seat workspace is ready.')));
}

function dmOnboardingBanner(channel,taskId){
  if(!channel||channel.kind!=='direct'||!channel.seatId||taskId||S.route.threadId||S.owner!==true)return null;
  const orgId=S.org?.org?.id;
  if(!lastCreatedOnboarding||lastCreatedOnboarding.dismissed||lastCreatedOnboarding.orgId!==orgId||lastCreatedOnboarding.seatId!==channel.seatId)return null;
  const seat=seatById(channel.seatId)||{id:channel.seatId,name:lastCreatedOnboarding.name||channel.name,platform:lastCreatedOnboarding.platform,enabled:true};
  const kind=seatSessionKind(seat);
  const st=seatConnEntry(orgId,seat.id);
  const onboardEntry=!lastCreatedOnboarding.prompt?ensureSeatOnboarding(seat,false):null;
  const promptText=lastCreatedOnboarding.prompt||onboardEntry?.prompt||'';
  if(kind&&!lastCreatedOnboarding.bound)loadDesktopSessionsForOrg(false);
  const sessions=kind&&!lastCreatedOnboarding.bound&&desktopSessionsCache.orgId===orgId&&Array.isArray(desktopSessionsCache.data?.[kind])?desktopSessionsCache.data[kind]:[];
  let chosenId=st.selectedSessionId&&sessions.some(s=>s.id===st.selectedSessionId)?st.selectedSessionId:'';
  if(!chosenId&&sessions.length){
    const q=String(seat.name||'').trim().toLowerCase();
    const match=sessions.find(s=>String(s.title||'').trim().toLowerCase()===q||String(s.folderLabel||'').trim().toLowerCase()===q);
    chosenId=(match||sessions[0]).id;
    st.selectedSessionId=chosenId;
  }
  const chosenSession=sessions.find(s=>s.id===chosenId)||null;
  const autoDelivered=Boolean(lastCreatedOnboarding.onboardingDelivered||st.onboardingDelivered);
  const bannerState=[lastCreatedOnboarding.bound?'bound':'open',autoDelivered?'sent':'manual',promptText.length,sessions.length,chosenId,st.binding?'b':'',st.testing?'t':'',st.testResult?String(st.testResult.ok):'',st.bindError,st.testError].join(':');
  return h('section',{class:'seat-onboard-banner',id:'dm-onboard-banner-'+seat.id,'data-onboard-state':bannerState,'aria-label':'Onboarding for '+seat.name},
    h('div',{class:'seat-onboard-head'},
      h('div',{class:'seat-onboard-title'},
        h('b',null,autoDelivered?seat.name+' is linked and onboarded in Antigravity — no copy-paste needed':'Give this to '+seat.name+' in their desktop chat to finish onboarding'),
        lastCreatedOnboarding.bound?h('span',{class:'seat-onboard-badge'},autoDelivered?'Sent':'Linked'):null),
      h('button',{type:'button',class:'seat-onboard-close','aria-label':'Dismiss onboarding banner',onclick:()=>{lastCreatedOnboarding.dismissed=true;render();}},'×')),
    autoDelivered?h('p',{class:'seat-conn-note is-ok'},'Staffmor sent the onboarding instructions straight into '+seat.name+'’s Antigravity chat.'):(promptText?h('pre',{class:'seat-onboard-prompt'},promptText):h('p',{class:'seat-conn-note'},onboardEntry?.loading?'Preparing onboarding prompt…':'Ready to onboard '+seat.name+'.')),
    h('div',{class:'seat-onboard-acts'},
      promptText&&!autoDelivered?h('button',{type:'button',class:'seat-conn-btn is-primary',id:'dm-copy-onboarding-'+seat.id,onclick:()=>copyOnboardingPrompt(seat.name,promptText)},'Copy onboarding prompt'):null,
      h('button',{type:'button',class:'seat-conn-btn',id:'dm-test-conn-'+seat.id,disabled:st.testing||null,onclick:()=>runSeatTestPing(seat)},st.testing?'Testing…':'Test connection')),
    kind&&!lastCreatedOnboarding.bound?h('div',{class:'seat-conn-row'},
      sessions.length
        ? [
            h('select',{class:'seat-conn-select',id:'dm-link-session-select-'+seat.id,'aria-label':'Live desktop sessions',value:chosenId,disabled:st.binding||null,onchange:e=>{st.selectedSessionId=e.target.value;render();}},
              sessions.map(s=>h('option',{value:s.id,selected:chosenId===s.id||null},desktopSessionLabel(s)))),
            h('button',{type:'button',class:'seat-conn-btn',id:'dm-link-session-btn-'+seat.id,disabled:st.binding||!chosenSession||null,onclick:()=>runSeatBindSession(seat,chosenSession)},st.binding?'Linking…':'Link desktop session'),
          ]
        : h('span',{class:'seat-conn-note'},desktopSessionsCache.loading?'Scanning for live desktop sessions…':'No unclaimed desktop sessions yet.'),
      h('button',{type:'button',class:'seat-conn-btn is-quiet',disabled:desktopSessionsCache.loading||st.binding||null,onclick:()=>loadDesktopSessionsForOrg(true)},'Refresh')):null,
    st.bindMessage?h('p',{class:'seat-conn-note is-ok',role:'status'},st.bindMessage):null,
    st.bindError?h('p',{class:'seat-conn-note is-err',role:'alert'},st.bindError):null,
    st.testError?h('p',{class:'seat-conn-note is-err',role:'alert'},st.testError):null,
    renderTestPingChecks(st.testResult));
}

function renderSeatEditor() {
  const o = S.org;
  const base = '#/org/' + encodeURIComponent(o.org.id);
  const isNew = S.route.seatId === 'new';
  const seat = isNew ? null : seatById(S.route.seatId);
  if (!isNew && !seat) return notice('error', 'That seat is not part of this organization.');
  const limit = o.org.plan.enabledSeatLimit;
  const full = isNew && limit != null && o.counts.seatsUsed >= limit;
  const below = new Set();
  if (seat) {
    const walk = (id) => enabledSeats().filter((s) => s.reportsTo === id).forEach((s) => (below.add(s.id), walk(s.id)));
    below.add(seat.id);
    walk(seat.id);
  }
  const managers = enabledSeats().filter((s) => !below.has(s.id));
  const caps = new Set([...S.meta.capabilitySuggestions, ...(seat ? seat.capabilities : [])]);
  const guideFilterKey=o.org.id+':'+(seat?.id||'new');
  const editorStamp=JSON.stringify(seat?[seat.name,seat.job,seat.personality,seat.platform,seat.capabilities,seat.reportsTo,seat.guide]:null);
  const priorEditor=seatEditorDrafts.get(guideFilterKey);
  const editor=priorEditor?.stamp===editorStamp?priorEditor:null;
  const chosen = new Set(editor ? editor.values.capabilities : seat ? seat.capabilities : []);
  const platform = editor ? editor.values.platform : seat ? seat.platform : 'unassigned';
  const newDomain = editor && editor.values.domain ? editor.values.domain : wpSide();
  const currentGuide = seat && seat.guide ? seat.guide.key : '';
  const guides = S.meta.guides ? S.meta.guides.choices : [];
  const savedGuideFilter=guidePickerFilters.get(guideFilterKey);
  const guideFilter=savedGuideFilter?.stamp===currentGuide?savedGuideFilter:{query:'',division:'',stamp:currentGuide};
  const rememberEditor=ev=>{
    const form=ev.currentTarget.closest?ev.currentTarget.closest('form')||ev.currentTarget:ev.currentTarget,fd=new FormData(form),carets={};
    for(const name of ['name','job','personality']){const n=form.elements.namedItem(name);if(n&&typeof n.selectionStart==='number')carets[name]=[n.selectionStart,n.selectionEnd];}
    seatEditorDrafts.set(guideFilterKey,{stamp:editorStamp,values:{name:fd.get('name'),job:fd.get('job'),personality:fd.get('personality'),platform:fd.get('platform'),domain:fd.get('domain')||wpSide(),reportsTo:fd.get('reportsTo')||'',capabilities:fd.getAll('cap'),connector:connectorFrom(fd)},carets,moreOpen:form.querySelector('.seat-more')?form.querySelector('.seat-more').open:undefined});
    const cf=form.querySelector('.connector-fields');if(cf)cf.hidden=cf.disabled=fd.get('platform')!=='connector';
  };
  const connectorFrom=fd=>fd.get('platform')==='connector'?{label:fd.get('c-label'),command:fd.get('c-command'),workspace:fd.get('c-workspace'),adapter:fd.get('c-adapter'),sandbox:fd.get('c-sandbox')}:fd.get('platform')==='google-antigravity'?{label:'Google'}:fd.get('platform')==='customcli'?{label:'contributor'}:null;
  const savedConnector=(editor&&editor.values.connector)||(seat&&seat.connector)||{};
  const connectorField=(label,name,key,props)=>h('label',{class:'field'},h('span',null,label),h('input',{type:'text',name,required:true,value:savedConnector[key]||'',...props}));
  const connectorChoice=(label,name,key,options)=>h('label',{class:'field'},h('span',null,label),h('select',{name,value:savedConnector[key]||options[0][0]},options.map(([v,t])=>h('option',{value:v},t))));
  const connectorFields=h('fieldset',{class:'field connector-fields',hidden:platform!=='connector',disabled:platform!=='connector'},
    h('legend',{class:'visually-hidden'},'Agent'),
    h('div',{class:'form-grid'},connectorField('Provider','c-label','label',{maxlength:60,placeholder:'Provider name'}),connectorField('Workspace folder','c-workspace','workspace',{maxlength:500,placeholder:'Full path to the agent’s folder'})),
    connectorField('Command','c-command','command',{maxlength:500,placeholder:'Full path to the agent program'}),
    h('div',{class:'form-grid'},connectorChoice('Runs as','c-adapter','adapter',[['session-host','Session host'],['exec','One run per message']]),connectorChoice('Sandbox','c-sandbox','sandbox',[['workspace-write','Workspace only, approvals declined'],['read-only','Read only, approvals declined']])));
  const editorText=(tag,name,props)=>{const n=h(tag,{...props,id:'seat-editor-'+guideFilterKey+'-'+name,name,value:editor?editor.values[name]:seat?seat[name]:''});const caret=editor?.carets[name];if(caret)n.setSelectionRange(...caret);return n;};

  const picker = h(
    'div',
    { class: 'capability-picker', role: 'group', 'aria-label': 'Capabilities' },
    [...caps].map((c) => h('label', null, h('input', { type: 'checkbox', name: 'cap', value: c, checked: chosen.has(c) }), c)),
  );
  const addCap = () => {
    const input = document.getElementById('new-cap');
    const text = input.value.trim().slice(0, S.meta.limits.capability);
    if (!text) return;
    const existing = [...picker.querySelectorAll('input')].find((i) => i.value.toLowerCase() === text.toLowerCase());
    if (existing) existing.checked = true;
    else picker.append(h('label', null, h('input', { type: 'checkbox', name: 'cap', value: text, checked: true }), text));
    input.value = '';
    focusText(input);
  };

  const onSubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const chosenDomain = isNew ? (fd.get('domain') || wpSide()) : undefined;
    const rawPlatform = fd.get('platform');
    const body = isNew ? { name: fd.get('name'), platform: fd.get('platform') } : {
      name: fd.get('name'),
      job: fd.get('job'),
      platform: rawPlatform,
      personality: fd.get('personality'),
      capabilities: fd.getAll('cap'),
      reportsTo: fd.get('reportsTo') || null,
    };
    if (isNew) body.domain = chosenDomain;
    if (body.platform === 'google-antigravity' || body.platform === 'customcli') body.platform = 'connector';
    const connector = connectorFrom(fd);
    if (connector) body.connector = connector;
    if (fd.get('guide') !== currentGuide) body.guide = fd.get('guide') || null;
    const button = ev.target.querySelector('button[type="submit"]');
    button.disabled = true;
    const hold = async () => {
      const draft = { name: body.name, job: body.job, platform: body.platform, personality: body.personality, capabilities: body.capabilities };
      await api('POST', orgPath() + '/additions', { kind: 'agent', draft, reportsTo: body.reportsTo });
      toast(body.name + ' is waiting for a seat. Upgrade, then finish adding them.');
      go(base + '/team');
    };
    try {
      if (isNew && full) return await hold();
      let createdRes = null;
      if (isNew) createdRes = await api('POST', orgPath() + '/seats', body).catch((e) => (e.code === 'SEAT_LIMIT' ? hold().then(() => Promise.reject(Object.assign(new Error('held'), { held: true }))) : Promise.reject(e)));
      else await api('PATCH', orgPath() + '/seats/' + encodeURIComponent(seat.id), body);
      await refreshOrg();
      if (isNew && createdRes?.seat?.id) {
        desktopSessionsCache.fetchedAt = 0;
        lastCreatedOnboarding = {
          orgId: S.org?.org?.id || null,
          seatId: createdRes.seat.id,
          name: createdRes.seat.name || body.name,
          platform: createdRes.seat.platform || body.platform,
          app: rawPlatform,
          domain: chosenDomain || 'work',
          bound: Boolean(createdRes.binding && createdRes.binding.bound !== false && createdRes.binding.ok !== false),
          boundMessage: createdRes.binding?.message || '',
          prompt: createdRes.onboardingPrompt || createdRes.onboarding?.prompt || '',
          dismissed: false,
        };
      }
      seatEditorDrafts.delete(guideFilterKey);
      toast(body.name + (isNew ? (chosenDomain === 'personal' ? ' joined Personal.' : ' has joined the team.') : ' is saved.'),{kind:'success'});
      go(base + '/team');
    } catch (e) {
      if (e.held) return;
      S.error = e.message;
      render();
    }
  };

  let confirmArchive = false;
  const archiveButton =
    seat &&
    seat.enabled &&
    h('button', {
      class: 'btn danger',
      type: 'button',
      onclick: (ev) => {
        if (!confirmArchive) {
          confirmArchive = true;
          ev.target.textContent = 'Archive ' + seat.name + '? Click again to confirm';
          return;
        }
        seatAction(seat, 'archive');
      },
    }, 'Archive this seat');

  const hasMore = Boolean((editor ? editor.values.personality : seat ? seat.personality : '') || (editor ? editor.values.capabilities.length : seat ? seat.capabilities.length : 0) || (editor ? editor.values.reportsTo : seat ? seat.reportsTo : '') || currentGuide || guideFilter.choice);
  const moreOpen = editor && editor.moreOpen != null ? editor.moreOpen : hasMore;
  const moreFields = h('details', { class: 'seat-more', open: moreOpen || null, ontoggle: rememberEditor },
    h('summary', null, 'More'),
    h('div', { class: 'seat-more-fields' },
      h('label', { class: 'field' }, h('span', null, 'Personality'), editorText('textarea', 'personality', { maxlength: S.meta.limits.personality, placeholder: 'Calm and exact. Confirms owners and deadlines, and asks before guessing.' })),
      h('div', { class: 'field' }, h('span', null, 'Capabilities'), picker, h('div', { class: 'composer-row' }, h('label', { class: 'field' }, h('span', { class: 'visually-hidden' }, 'Another capability'), h('input', { type: 'text', id: 'new-cap', maxlength: S.meta.limits.capability, placeholder: 'Add another capability', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addCap(); } } })), h('button', { class: 'btn', type: 'button', onclick: addCap }, 'Add'))),
      h('label', { class: 'field' }, h('span', null, 'Reports to'), h('select', { name: 'reportsTo', value: editor ? editor.values.reportsTo : seat && seat.reportsTo && !below.has(seat.reportsTo) ? seat.reportsTo : '' }, h('option', { value: '' }, 'You (owner)'), managers.map((m) => h('option', { value: m.id }, m.name + ' · ' + m.job)))),
      createGuidePicker({ h, choices: guides, value: guideFilter.choice ?? currentGuide, filter: guideFilter, changed: (filter) => guidePickerFilters.set(guideFilterKey, { ...filter, stamp: currentGuide }) }),
    ));

  return h(
    'div',
    { class: 'seat-editor' },
    h('p', null, h('a', { href: base + '/team' }, '← Team')),
    h('header', { class: 'page-head' }, h('div', null, h('h1', null, isNew ? (newDomain === 'personal' ? 'Add a personal seat' : 'Add a seat') : 'Edit ' + seat.name))),
    full && notice('info', 'All ' + limit + ' seats for people and agents are in use. Saving keeps this agent waiting until you upgrade; nothing is added before your office has room.'),
    seat && !seat.enabled && notice('info', seat.name + ' is archived. Re-enable the seat from the team page to give it work.'),
    h(
      'form',
      { class: 'panel form', onsubmit: onSubmit, oninput:rememberEditor, onchange:rememberEditor, onselect:rememberEditor },
      h(
        'div',
        { class: 'form-grid' },
        h('label', { class: 'field' }, h('span', null, 'Name'), editorText('input','name',{ type: 'text', required: true, maxlength: S.meta.limits.seatName })),
        isNew ? null : h('label', { class: 'field' }, h('span', null, 'Job'), editorText('input','job',{ type: 'text', required: true, maxlength: S.meta.limits.job, placeholder: 'Customer Support' })),
      ),
      h(
        'fieldset',
        { class: 'field', style: null },
        h('legend', { class: 'visually-hidden' }, 'Works on'),
        h('span', null, isNew ? 'App' : 'Works on'),
        h(
          'div',
          { class: 'capability-picker' },
          ...(isNew ? [
            h('label', null, h('input', { type: 'radio', name: 'platform', value: 'google-antigravity', checked: platform === 'google-antigravity' }), 'Google / Antigravity'),
            h('label', null, h('input', { type: 'radio', name: 'platform', value: 'customcli', checked: platform === 'customcli' }), 'contributor'),
          ] : []),
          S.meta.platforms.map((p) =>
            h('label', null, h('input', { type: 'radio', name: 'platform', value: p.id, checked: p.id === platform }), p.id === 'unassigned' ? 'Not chosen yet' : p.maker ? p.label + ' (' + p.maker + ')' : p.label),
          ),
        ),
      ),
      isNew ? h(
        'fieldset',
        { class: 'field', style: null },
        h('legend', { class: 'visually-hidden' }, 'Work, Personal or Both'),
        h('span', null, 'Space'),
        h(
          'div',
          { class: 'capability-picker', role: 'group', 'aria-label': 'Work, Personal or Both' },
          [['work', 'Work'], ['personal', 'Personal'], ['both', 'Both']].map(([v, label]) =>
            h('label', null, h('input', { type: 'radio', name: 'domain', value: v, checked: newDomain === v }), label)),
        ),
      ) : null,
      connectorFields,
      isNew ? null : moreFields,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'submit' }, isNew ? 'Add seat' : 'Save seat'), h('a', { class: 'btn quiet', href: base + '/team',onclick:()=>{seatEditorDrafts.delete(guideFilterKey);guidePickerFilters.delete(guideFilterKey);} }, 'Cancel'), archiveButton),
    ),
    seat && seat.enabled && S.owner !== false &&
      h('section', { class: 'panel seat-scope', 'aria-labelledby': 'seat-scope-head' },
        h('h2', { id: 'seat-scope-head' }, 'Where ' + seat.name + ' can read and write'),
        h('div', { class: 'capability-picker', role: 'group', 'aria-label': 'Work, Personal or Both' },
          [['work', 'Work'], ['personal', 'Personal'], ['both', 'Both']].map(([v, label]) =>
            h('label', null, h('input', { type: 'radio', name: 'seat-domain', value: v, checked: (seat.domain || 'work') === v, onchange: (e) => { if (e.target.checked) setSeatDomain(seat, v); } }), label))),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'seat-shared-only', checked: Boolean(seat.sharedOnly), onchange: (e) => setSeatScope(seat, e.target.checked) }), ' Shared rooms only'),
        h('small', null, 'On: ' + seat.name + '’s own key reads and writes only in rooms the whole office shares. Its one-to-one conversation, private rooms and agent conversations stay hidden from it, even where it is a member, and nothing written there reaches it' + (seat.sharedOnly && S.owner === true && loadOwnerDm(seat)?.enabled ? ', except your DM.' : '.')),
      ),
    seat && seat.enabled && S.owner !== false && renderSeatConnectionPanel(seat),
  );
}

async function setSeatDomain(seat, domain) {
  const orgId = S.org.org.id;
  try {
    await api('POST', '/api/orgs/' + encodeURIComponent(orgId) + '/seats/' + encodeURIComponent(seat.id) + '/domain', { domain });
    if (S.org && S.org.org.id === orgId) await refreshOrg();
    toast(seat.name + (domain === 'both' ? ' now works in Work and Personal.' : domain === 'personal' ? ' is now a Personal agent.' : ' is now a Work agent.'), { kind: 'success' });
  } catch (e) { toast(e.message, { kind: 'concern' }); }
  render();
}
async function setSeatScope(seat, sharedOnly) {
  const orgId = S.org.org.id;
  try {
    await api('POST', '/api/orgs/' + encodeURIComponent(orgId) + '/seats/' + encodeURIComponent(seat.id) + '/scope', { sharedOnly });
    if (S.org && S.org.org.id === orgId) await refreshOrg();
    toast(sharedOnly ? seat.name + ' now reads and writes in shared rooms only.' : seat.name + ' can read its own conversation and private rooms again.',{kind:'success'});
  } catch (e) {
    toast(e.message,{kind:'concern'});
  }
  ownerDms.delete(orgId + ':' + seat.id);
  render();
}

const ownerDms = new Map();
function loadOwnerDm(seat, fresh = false) {
  const key = S.org.org.id + ':' + seat.id, known = ownerDms.get(key);
  if (known && !fresh) return known instanceof Promise ? null : known;
  const url = '/api/orgs/' + encodeURIComponent(S.org.org.id) + '/seats/' + encodeURIComponent(seat.id) + '/owner-direct-scope';
  const p = api('GET', url).then(st => { ownerDms.set(key, st); if (!fresh) render(); return st; }, () => { ownerDms.set(key, {state:'unavailable', effective:false}); if (!fresh) render(); return null; });
  ownerDms.set(key, p);
  return fresh ? p : null;
}
const mediaCancelled=new Set(),mediaFiles=createMediaFilePool(),mediaFlights=new Map(),mediaControllers=new Map(),mediaCapabilities=new Map();
const mediaView=createMediaView({h,fit:()=>fitSoon()});
const mediaIdentity=(org,channel,upload)=>[org,channel,upload].join('|');
const mediaScope=()=>S.org?officeTag()+':'+S.org.org.id+':'+ownerMemberId()+':'+String(S.owner):null;
function currentMediaCapability(){return checkedMediaCapability(mediaCapabilities.get(mediaScope())?.value);}
async function loadMediaCapability(force=false) {
  const scope=mediaScope(),org=S.org?.org.id;if(!scope||S.owner===false)return checkedMediaCapability();
  const old=mediaCapabilities.get(scope);
  if(old?.pending)return old.pending;
  if(!force&&old?.at>Date.now()-15000)return checkedMediaCapability(old.value);
  const entry={...old};mediaCapabilities.set(scope,entry);
  entry.pending=api('GET','/api/orgs/'+encodeURIComponent(org)+'/media-capability').then(value=>{
    entry.value=checkedMediaCapability(value);entry.at=Date.now();
    if(mediaScope()===scope)render();return entry.value;
  }).catch(()=>{entry.value=checkedMediaCapability();entry.at=Date.now();return entry.value;}).finally(()=>{delete entry.pending;});
  return entry.pending;
}
function keepMediaChange(org,key,clientId,d,change) {
  change(d);
  if(draftsOrg===org&&mediaDraft(key)===d){saveDrafts();render();return;}
  const saved=local.get(draftsKey(org)),old=key==='home'?saved?.job:saved?.composer?.[key];
  if(old?.clientId!==clientId)return;
  local.set(draftsKey(org),{...saved,...(key==='home'?{job:{...old,attachments:mediaRefs(d.attachments)}}:{composer:{...saved.composer,[key]:{...old,attachments:mediaRefs(d.attachments)}}}),savedAt:new Date().toISOString()});
}
function chooseDraftImage(channelId,key,original=null,source='files') {
  const org=S.org.org.id,d=draftFor(key),scope=mediaScope();
  if(!original&&(d.attachments||[]).length>=4)return;
  const picker=document.createElement('input');picker.type='file';picker.accept=mediaAccept(currentMediaCapability());
  picker.multiple=!original&&source!=='camera';if(source==='camera'){picker.accept='image/jpeg,image/png,image/heic,video/mp4,video/quicktime';picker.setAttribute('capture','environment');}else if(source==='photos')picker.accept=picker.accept.split(',').filter(x=>x.startsWith('image/')||x==='.heic').join(',');picker.hidden=true;picker.dataset.chatMedia='picker';document.body.append(picker);
  picker.addEventListener('change',()=>{
    const chosen=[...(picker.files||[])].slice(0,4);
    if(chosen.length&&mediaScope()===scope&&draftsOrg===org&&mediaDraft(key)===d)void (async()=>{for(const file of chosen)await startDraftImage(org,channelId,key,d,file,original);})();
    picker.remove();
  },{once:true});picker.addEventListener('cancel',()=>picker.remove(),{once:true});picker.click();
}
async function startDraftImage(org,channel,key,d,file,original=null) {
  if(!original&&(d.attachments||[]).length>=4)return;
  const scope=mediaScope();
  const capability=await loadMediaCapability(true);
  if(mediaScope()!==scope||S.org?.org.id!==org||mediaDraft(key)!==d)return;
  let mime;try{mime=checkMediaFile(file,capability);}catch(e){d.error=e.message;render();return;}
  if(d.kept)Object.assign(d,{kept:false,clientId:newKey()});
  if(key==='home')d.channelId=channel;
  const clientId=d.clientId,uploadId=original?.uploadId||newKey(),id=mediaIdentity(org,channel,uploadId);
  if(mediaFlights.has(id))return;
  try{mediaFiles.set(id,file);}catch(e){d.error=e.message;render();return;}
  mediaCancelled.delete(id);
  d.attachments=original?(d.attachments||[]).map(a=>a.uploadId===uploadId?{...a,state:'uploading',error:null}:a):[...(d.attachments||[]),{uploadId,name:file.name,size:file.size,mime,state:'uploading'}];d.error=null;saveDrafts();render();
  const url='/api/orgs/'+encodeURIComponent(org)+'/channels/'+encodeURIComponent(channel)+'/media';
  const controller=new AbortController();mediaControllers.set(id,controller);
  const active=uploadMedia({file,uploadId,url,api:(method,path,body)=>api(method,path,body,{media:true,signal:controller.signal}),capability,expected:original,cancelled:()=>mediaCancelled.has(id),onProgress:receipt=>{
    if(mediaCancelled.has(id))return;
    keepMediaChange(org,key,clientId,d,x=>{x.attachments=(x.attachments||[]).map(a=>a.uploadId===uploadId?receipt:a);});
    if(receipt.state==='ready')mediaFiles.delete(id);
  }});mediaFlights.set(id,active);
  try{await active;}
  catch(error){if(!mediaCancelled.has(id))keepMediaChange(org,key,clientId,d,x=>{x.attachments=(x.attachments||[]).map(a=>a.uploadId===uploadId?{...a,state:'failed',error:error.message}:a);x.error=error.message;});}
  finally{
    mediaFlights.delete(id);mediaControllers.delete(id);
    if(mediaCancelled.has(id)){await api('DELETE',mediaURL(org,channel,uploadId),{},{media:true}).catch(()=>{});mediaCancelled.delete(id);mediaFiles.delete(id);}
  }
}
function removeDraftImage(channel,key,uploadId) {
  const org=S.org.org.id,d=draftFor(key),id=mediaIdentity(org,channel,uploadId);
  mediaCancelled.add(id);mediaControllers.get(id)?.abort();mediaFiles.delete(id);
  if(d.kept)Object.assign(d,{kept:false,clientId:newKey()});
  d.attachments=(d.attachments||[]).filter(a=>a.uploadId!==uploadId);d.error=null;saveDrafts();render();
  api('DELETE',mediaURL(org,channel,uploadId),{},{media:true}).catch(()=>{});
  focusText(document.getElementById(key==='home'?'job-text':'composer-text'),{preventScroll:true});
}
function draftMediaPreview(channel,a) {
  if(a.fileInfo?.kind==='document')return h('span',{class:'hint'},a.fileInfo.agentReadable?'Text ready':'Download-only');
  if(a.state!=='ready')return h('span',{class:'hint'},a.mime?.startsWith('video/')?'Video':a.mime?.startsWith('image/')?'Image':'File');
  return h('img',{src:mediaPreviewURL(S.org.org.id,channel.id,a),alt:a.name,onload:fitSoon});
}
function stagedDescriptor(channel,a){return {...a,url:mediaURL(S.org.org.id,channel.id,a.uploadId),...(a.preview?{preview:{...a.preview,url:mediaPreviewURL(S.org.org.id,channel.id,a)}}:{})};}
function mediaDraft(key){return key==='home'?S.jobDraft:S.drafts.get(key);}
function draftFor(channelId) {
  if(channelId==='home')return S.jobDraft;
  if (!S.drafts.has(channelId)) S.drafts.set(channelId, { text: '', target: '', clientId: newKey(), sending: false, error: null, replyTo: null, about: null });
  return S.drafts.get(channelId);
}

const isNeedsRoom = (c) => Boolean(c) && /^needs(-|$)/.test(c.name);
const channelById = (id) => (S.org ? S.org.channels.find((c) => c.id === id) : null) || null;
const ownerMemberId = () => ((S.org && S.org.members) || []).find((m) => m.role === 'owner')?.id || null;
const initialsOf = (name) => {
  const s = String(name || '').trim();
  if (!s) return '?';
  const parts = s.split(/[\s&.,·・/]+/).map((w) => (w.match(/[\p{L}\p{N}]/u) || [])[0]).filter(Boolean);
  if (parts.length >= 2) return (parts[0] + parts[1]).toUpperCase();
  if (parts.length === 1) return parts[0].toUpperCase();
  return [...s][0]?.toUpperCase() || '?';
};
const tagsIn = (text) => (String(text).match(/(^|[^\w@])@[A-Za-z][\w.-]*/g) || []).map((t) => t.slice(t.indexOf('@'))).join(' ');
const clipText = (t, n) => { const s = String(t || ''); const chars = Array.from(s); return chars.length > n ? chars.slice(0, n - 1).join('') + '…' : s; };
const nameList = (list) => (list.length <= 2 ? list.join(' and ') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]);
const WORK_WORDS = { 'waiting-for-assistant': 'Waiting to be picked up', working: 'Working', 'needs-owner': 'Needs your answer', done: 'Done', failed: "Couldn't finish", 'handed-off': 'Handed off', simulated: 'Routing check only (simulator)' };
const RECIPIENT_WORDS = { queued: 'Queued', delivered: 'Delivered', replied: 'Replied', 'accepted-active': 'Accepted into active work', started: 'Accepted as new work', read: 'Read', uncertain: 'Delivery not confirmed', declined: 'App refused this turn' };
const whereDelivered = (names, via) =>
  via === 'claude-code' ? 'In ' + names + '’s inbox' : via === 'codex' ? 'In ' + names + '’s queue' : 'Delivered to ' + names;
const RECIPIENT_PLACE = { 'claude-code': 'In inbox', codex: 'In queue' };
const placeOf = (r) => (r.place === 'inbox' ? 'claude-code' : r.place === 'queue' ? 'codex' : r.via === 'claude-code' || r.via === 'codex' ? r.via : null);
const RECEIPT = {
  queued: { label: (n) => 'Queued for ' + n, detail: () => 'Waiting for the connected app to accept this message. Reading not confirmed.' },
  delivered: {
    label: (n, r) => whereDelivered(n, placeOf(r)),
    detail: (r) => (placeOf(r) === 'codex' ? 'Waiting behind current work. Reading not confirmed.' : placeOf(r) === 'claude-code' ? 'The connected app received this message. Reading not confirmed.' : 'Reading not confirmed.'),
  },
  'accepted-active': { label: (n) => n + ' · Accepted into active work', detail: () => 'Accepted while the agent was working. Reading not confirmed.' },
  started: { label: (n) => n + ' · Accepted as new work', detail: () => 'The agent was free, so this started new work. Reading not confirmed.' },
  read: { label: (n) => n + ' · Read', detail: () => 'The agent confirmed reading this message.' },
  replied: { label: (n) => n + ' replied', detail: () => 'Open the agent’s reply.' },
  uncertain: { label: (n) => 'Delivery to ' + n + ' not confirmed', detail: () => 'The message is saved. Reading not confirmed.' },
  declined: { label: (n) => n + '’s app refused this turn', detail: (r) => 'The provider stopped the agent’s turn' + (r.reason ? ': “' + clipText(r.reason, 200) + '”' : '') + '. Your message is kept. Reading not confirmed.' },
};
const isChat = (channel) => Boolean(channel) && (!isNeedsRoom(channel) || channel.domain === 'personal');

function closeThread() {
  drawerMotion?.abort();
  threadBackMotion?.abort();
  if(!S.route.threadId)return;
  const back=navigationEntry?.threadReturn;
  pendingThreadCloseFocus={orgId:S.route.orgId,channelId:S.route.channelId,openerId:back?.openerId};
  if(back?.entryId&&back.orgId===S.route.orgId&&back.channelId===S.route.channelId)history.back();
  else go(chatHref(S.route.channelId));
}
function renderThread(channel) {
  const view=threadReads.view;
  const root=view?.data?.root,replies=view?.data?.replies||[];
  const original=root&&!root.ownerDecision&&renderMessage(root,{conversation:true,thread:true});
  if(original){
    original.classList.add('thread-original');
    if(root.text.length>600){
      original.querySelector('.body').textContent=clipText(root.text,320);
      const disclosureKey=JSON.stringify([S.route.orgId,ownerMemberId(),channel.id,root.id]);
      original.querySelector('.message-main').append(h('details',{class:'thread-full-message',open:expandedThreadRoots.has(disclosureKey),ontoggle:e=>{if(e.currentTarget.open)expandedThreadRoots.add(disclosureKey);else expandedThreadRoots.delete(disclosureKey);}},h('summary',null,'Read full original message'),h('p',{class:'body'},root.text)));
    }
  }
  const posted=new Set(replies.map(m=>m.clientId).filter(Boolean));
  const pending=outboxOf(channel.id).filter(x=>x.replyTo===S.route.threadId&&!posted.has(x.clientId));
  const byId=new Map(root?[[root.id,root],...replies.map(m=>[m.id,m])]:[]);
  const scope=JSON.stringify([S.route.orgId,ownerMemberId(),channel.id,S.route.threadId]);
  return h('section',{id:'thread-panel',class:'thread-panel conversation','aria-labelledby':'thread-heading','data-thread-scope':scope},
    h('header',{class:'thread-head','data-thread-back-region':''},h('h2',{id:'thread-heading',tabindex:'-1'},'Conversation in '+conversationLabel(channel)),!threadWide&&staffmorFeedback.guideOpener(openStaffmorGuide),h('button',{class:'btn quiet',type:'button',onclick:closeThread,'aria-label':'Close thread and return to conversation'},'×')),
    view?.phase!=='ready'&&h('div',{class:'thread-history-recovery',role:view?.phase==='failed'?'alert':'status'},
      h('p',null,view?.phase==='failed'?'Thread could not be refreshed. '+view.error:'Loading thread…'),
      view?.phase==='failed'&&h('button',{class:'btn quiet',type:'button',onclick:()=>threadReads.load(threadIdentity)},'Retry thread')),
    h('div',{class:'thread-feed',tabindex:'0','aria-label':'Original message and replies'},original,
      replies.map(m=>{const el=renderMessage(m,{conversation:true,thread:true});if(m.id===S.route.threadMessageId){el.classList.add('is-target');Object.assign(el.style,{outline:'2px solid var(--brass)',outlineOffset:'-2px',borderRadius:'6px'});}return el;}),
      pending.map(x=>x.message?renderMessage(x.message,{conversation:true,thread:true,receipt:chatReceipt(channel,x.message)}):renderPending(channel,x,byId)),
      view?.phase==='ready'&&!replies.length&&!pending.length&&h('p',{class:'hint'},root?.ownerDecision?'Use the chatbox to continue.':'No replies yet.')),
    h('button',{class:'btn quiet thread-write',type:'button',onclick:()=>focusText(document.getElementById('composer-text'),{preventScroll:true})},'Write a reply'));
}
function captureThread() {
  const panel=document.getElementById('thread-panel'),feed=panel?.querySelector('.thread-feed');
  if(!feed)return null;
  const top=feed.getBoundingClientRect().top;
  const first=[...feed.querySelectorAll('.msg[id]')].find(el=>el.getBoundingClientRect().bottom>top+1);
  return {scope:panel.dataset.threadScope,atBottom:feed.scrollHeight-feed.scrollTop-feed.clientHeight<=48,scrollTop:feed.scrollTop,
    anchor:first?{id:first.id,seq:Number(first.dataset.seq)||0,offset:first.getBoundingClientRect().top-top}:null};
}
function restoreThread(saved) {
  const panel=document.getElementById('thread-panel'),feed=panel?.querySelector('.thread-feed');
  if(!feed)return;
  saved=saved?.scope===panel.dataset.threadScope?saved:S.route.place?.thread;
  if(threadStick){threadStick=false;feed.scrollTop=feed.scrollHeight;}
  else if(saved?.scope===panel.dataset.threadScope) {
    if(saved.atBottom)feed.scrollTop=feed.scrollHeight;
    else restoreAnchoredScroll(feed,saved);
  }
}
let threadWidthObserver=null,threadWidthNode=null;
function watchThreadWidth() {
  const main=document.querySelector('.office-main');
  if(threadWidthNode===main&&S.route.threadId)return;
  threadWidthObserver?.disconnect();threadWidthObserver=null;threadWidthNode=null;
  if(!main||!S.route.threadId)return;
  threadWidthNode=main;
  threadWidthObserver=new ResizeObserver(entries=>{
    const wide=entries[0].contentRect.width>=820;
    if(wide!==threadWide&&S.route.threadId){threadWide=wide;render();}
  });
  threadWidthObserver.observe(main);
}
function focusWorkspaceSection(direction=1) {
  const sections=['.workspace-global-nav','.rail','.office-reading-body','#thread-panel','#staffmor-context','.office-console-dock']
    .map(s=>document.querySelector(s)).filter(el=>{if(!el||el.closest('[inert]'))return false;const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight;});
  if(!sections.length)return;
  const current=sections.findIndex(el=>el===document.activeElement||el.contains(document.activeElement));
  const next=sections[(current+direction+sections.length)%sections.length];
  next.tabIndex=-1;next.classList.add('workspace-section-focus');next.focus({preventScroll:true});
}
function restoreAnchoredScroll(feed,saved,box=null) {
  if(!sameTaskFeedPlace(saved,S.route.channelId,taskFeedSelection(channelById(S.route.channelId),S.route))){feed.scrollTop=chronologicalConversation(channelById(S.route.channelId))?feed.scrollHeight:0;return;}
  let anchor=saved.anchor&&document.getElementById(saved.anchor.id);
  if(anchor&&!feed.contains(anchor))anchor=null;
  if(!anchor&&saved.anchor?.seq){
    anchor=[...feed.querySelectorAll('.msg[data-seq]')].sort((a,b)=>Math.abs(Number(a.dataset.seq)-saved.anchor.seq)-Math.abs(Number(b.dataset.seq)-saved.anchor.seq))[0];
  }
  if(anchor)feed.scrollTop+=anchor.getBoundingClientRect().top-(box||feed.getBoundingClientRect()).top-(saved.anchor?.offset||0);
  else feed.scrollTop=saved.scrollTop||0;
}

function speakerOf(m) {
  if (m.author === 'owner') return !m.memberId || m.memberId === ownerMemberId() ? 'You' : ((S.org.members || []).find((x) => x.id === m.memberId) || { name: 'A teammate' }).name;
  if (m.author === 'staffmor') return m.intake ? m.intake.name : 'Staffmor';
  if (m.author === 'assistant') return m.speakerSeatId ? (seatById(m.speakerSeatId) || { name: 'Former agent' }).name : 'Staffmor';
  return 'Simulator';
}
function authorNamesOf(m) {
  if (!m) return [];
  if (m.author === 'owner') {
    const mid = m.memberId || ownerMemberId();
    const member = (S.org?.members || []).find((x) => x.id === mid);
    return member && member.name ? [member.name] : [];
  }
  if (m.author === 'staffmor') return [m.intake ? m.intake.name : 'Staffmor'].filter(Boolean);
  if (m.author === 'assistant') {
    if (!m.speakerSeatId) return ['Staffmor'];
    const seat = seatById(m.speakerSeatId);
    return seat && seat.name ? [seat.name] : [];
  }
  return [];
}

function chronologicalConversation(channel){return channel?.kind==='direct'||channel?.conversation===true||channel?.conversation===1||Boolean(channel?.id===S.route.channelId&&!S.route.threadId&&S.route.selectedTaskId)||officeChat(channel);}
function officeChat(channel){return Boolean(channel&&roomFilterable(channel)&&roomFilterFor(channel.id).kind==='all');}

const roomFilters=new Map();
function roomFilterable(channel){return Boolean(feedRoom(channel)&&!S.route.threadId&&!S.route.selectedTaskId);}
function roomFilterFor(channelId){if(!roomFilters.has(channelId))roomFilters.set(channelId,{kind:'foryou',mine:false,home:null});const f=roomFilters.get(channelId);if(f.kind==='tasks'||f.kind==='requests'){f.kind='foryou';f.sub=null;}f.mine=false;return f;}
const ownRow=m=>m.author==='owner'&&(!m.memberId||m.memberId===ownerMemberId());
function personalOffice(channel){return wpSide()==='personal'&&Boolean(channel)&&channel.id===officeFeedRoom()?.id;}
function forYouHere(i,channel){return Boolean(i)&&(i.channelId===channel.id||personalOffice(channel)&&wpIndex().channels.get(i.channelId)==='personal');}
function roomForYou(channel){const me=ownerMemberId(),all=personalOffice(channel);return forYou({messages:S.messages.get(channel.id)||[],rows:all&&S.overview?{...S.overview,needsOwner:(S.overview.needsOwner||[]).filter(i=>forYouHere(i,channel))}:S.overview,memberId:me,name:(S.org?.members||[]).find(x=>x.id===me)?.name,channelId:all?null:channel.id,own:ownRow});}
const forYouAwayKey=()=>'staffmor.foryou-away.v1:'+(S.org?.org.id||'')+':'+(ownerMemberId()||'');
function forYouAway(){try{const v=JSON.parse(localStorage.getItem(forYouAwayKey())||'{}');return {done:v.done||{},hidden:v.hidden||{}};}catch{return {done:{},hidden:{}};}}
function forYouAwaySave(v){for(const k of ['done','hidden']){const ids=Object.keys(v[k]);for(const id of ids.slice(0,Math.max(0,ids.length-300)))delete v[k][id];}try{localStorage.setItem(forYouAwayKey(),JSON.stringify(v));}catch{}forYouAwayPush();}
const forYouAwayStamp=x=>x==null?null:typeof x==='number'?{seq:x,t:null}:typeof x==='string'?{seq:null,t:Number.isFinite(Date.parse(x))?Date.parse(x):null}:{seq:Number.isSafeInteger(x.seq)?x.seq:null,t:typeof x.t==='string'?Date.parse(x.t):Number.isFinite(x.t)?x.t:null};
const forYouAwayNewer=(a,b)=>{if(a==null)return b;if(b==null)return a;const A=forYouAwayStamp(a),B=forYouAwayStamp(b);return (A.seq!=null&&B.seq!=null?B.seq>A.seq:A.t!=null&&B.t!=null&&B.t>A.t)?b:a;};
function forYouAwayMerge(into,from){let changed=false;for(const k of ['done','hidden']){for(const [key,rev] of Object.entries(from?.[k]||{})){const win=forYouAwayNewer(into[k][key],rev);if(win!==into[k][key]){into[k][key]=win;changed=true;}}}return changed;}
const dmFiltersByScope=new Map(),dmFiltersSaveInFlight=new Set(),dmFiltersRetryTimers=new Map(),dmFiltersPulledAt=new Map();
let dmFiltersLoadedScope=null,dmFiltersReadSeq=0;
function dmFiltersScopeKey(){return dmFiltersScopeKeyFor({tag:officeTag(),org:S.org,owner:S.owner,viewerMemberId:S.viewerMemberId});}
function dmFiltersStorageKey(scope){return scope?'staffmor.dmFilters.'+scope:null;}
function ensureDmFilterRecord(scope){
  if(!dmFiltersByScope.has(scope)){
    dmFiltersByScope.set(scope,parseStoredDmFilterRecord(local.get(dmFiltersStorageKey(scope))));
  }
  return dmFiltersByScope.get(scope);
}
function persistDmFilterRecord(scope,rec){
  dmFiltersByScope.set(scope,rec);
  local.set(dmFiltersStorageKey(scope),serializeDmFilterRecord(rec,{includeDirty:true}));
}
function scheduleDmFilterRetry(scope,delayMs=2000){
  if(dmFiltersRetryTimers.has(scope))return;
  const timer=setTimeout(()=>{
    dmFiltersRetryTimers.delete(scope);
    if(dmFiltersScopeKey()===scope&&S.org)void flushDmFilters(scope);
  },delayMs);
  if(typeof timer?.unref==='function')timer.unref();
  dmFiltersRetryTimers.set(scope,timer);
}
async function flushDmFilters(scope){
  if(!scope||!S.org||dmFiltersSaveInFlight.has(scope))return;
  const rec=ensureDmFilterRecord(scope);
  const payload=dmFilterSavePayload(rec);
  if(!payload)return;
  const timer=dmFiltersRetryTimers.get(scope);
  if(timer){clearTimeout(timer);dmFiltersRetryTimers.delete(scope);}
  dmFiltersSaveInFlight.add(scope);
  const saveCtx={saveSeq:rec.opSeq,fieldSeq:{...rec.fieldSeq},sentKeys:Object.keys(payload)};
  let flushAgain=false;
  try{
    const saved=await api('POST',orgPath()+'/dm-filters',payload);
    const cur=dmFiltersByScope.get(scope);
    if(cur){
      const out=resolveDmFilterSave(cur,saveCtx,true,saved);
      persistDmFilterRecord(scope,out.record);
      if(dmFiltersScopeKey()===scope&&out.changed){syncDmFiltersDom(out.record.filters);render();}
      flushAgain=Boolean(out.shouldFlushNext&&dmFiltersScopeKey()===scope);
    }
  }catch{
    const cur=dmFiltersByScope.get(scope);
    if(cur){
      const out=resolveDmFilterSave(cur,saveCtx,false);
      persistDmFilterRecord(scope,out.record);
      if(dmFiltersScopeKey()===scope&&out.shouldRetry)scheduleDmFilterRetry(scope);
    }
  }finally{
    dmFiltersSaveInFlight.delete(scope);
  }
  if(flushAgain)void flushDmFilters(scope);
}
function currentDmFilters(){
  const scope=dmFiltersScopeKey();if(!scope)return {...DEFAULT_DM_FILTERS};
  const rec=ensureDmFilterRecord(scope);
  if(dmFiltersLoadedScope!==scope&&S.org&&S.conn==='ok'){
    dmFiltersLoadedScope=scope;
    void pullDmFilters(true);
  }else if(rec.pending&&S.org&&S.conn==='ok'&&!dmFiltersSaveInFlight.has(scope)&&!dmFiltersRetryTimers.has(scope)){
    void flushDmFilters(scope);
  }
  return {...rec.filters};
}
function syncDmFiltersDom(next){
  for(const el of document.querySelectorAll('.conversation.is-direct')){
    el.setAttribute('data-room-kind','dm');
    el.setAttribute('data-show-thoughts',String(next.thoughts));
    el.setAttribute('data-show-office',String(next.office));
    el.setAttribute('data-show-steps',String(next.steps));
  }
  for(const k of ['thoughts','office','steps']){
    for(const btn of document.querySelectorAll('.dm-filter-btn[data-dm-filter="'+k+'"]')){
      const on=next[k]!==false;
      btn.setAttribute('aria-pressed',on?'true':'false');
      const base=(btn.getAttribute('aria-label')||'').trim();
      if(base)btn.title=base+' ('+(on?'showing':'hidden')+')';
    }
  }
}
async function pullDmFilters(force=false){
  const scope=dmFiltersScopeKey();if(!scope||!S.org)return;
  if(S.conn==='ok')dmFiltersLoadedScope=scope;
  if(ensureDmFilterRecord(scope).pending){
    await flushDmFilters(scope);
    if(dmFiltersScopeKey()!==scope)return;
  }
  const lastAt=dmFiltersPulledAt.get(scope)||0;
  if(!force&&Date.now()-lastAt<10000)return;
  dmFiltersPulledAt.set(scope,Date.now());
  const snapRec=ensureDmFilterRecord(scope);
  const readCtx={readSeq:++dmFiltersReadSeq,readStartSeq:snapRec.opSeq,readFieldSeq:{...snapRec.fieldSeq}};
  try{
    const got=await api('GET',orgPath()+'/dm-filters');
    if(dmFiltersScopeKey()!==scope)return;
    const out=resolveDmFilterRead(ensureDmFilterRecord(scope),got,readCtx);
    if(out.accepted){
      persistDmFilterRecord(scope,out.record);
      if(out.changed){syncDmFiltersDom(out.record.filters);render();}
    }
    if(out.shouldRetrySave&&!dmFiltersSaveInFlight.has(scope)&&!dmFiltersRetryTimers.has(scope)){
      void flushDmFilters(scope);
    }
  }catch{ }
}
function toggleDmFilter(key){
  if(!['thoughts','office','steps'].includes(key))return;
  const scope=dmFiltersScopeKey();
  if(!scope){
    const next={...DEFAULT_DM_FILTERS,[key]:!DEFAULT_DM_FILTERS[key]};
    syncDmFiltersDom(next);render();return;
  }
  const nextRec=applyDmFilterToggle(ensureDmFilterRecord(scope),key);
  if(!nextRec)return;
  persistDmFilterRecord(scope,nextRec);
  syncDmFiltersDom(nextRec.filters);
  render();
  if(S.org)void flushDmFilters(scope);
}
let forYouAwayPulledAt=0,forYouAwayPushTimer=null;
async function forYouAwayPull(force=false){if(!S.org||S.owner!==true)return;if(!force&&Date.now()-forYouAwayPulledAt<10000)return;forYouAwayPulledAt=Date.now();const key=forYouAwayKey();try{const got=await api('GET',orgPath()+'/foryou-away');if(forYouAwayKey()!==key)return;const v=forYouAway();if(forYouAwayMerge(v,got)){forYouAwaySaveLocal(v);render();}if(!forYouUndo&&forYouAwayMerge(got,v))forYouAwayPush();}catch{}}
function forYouAwaySaveLocal(v){try{localStorage.setItem(forYouAwayKey(),JSON.stringify(v));}catch{}}
function forYouAwayPush(){if(!S.org||S.owner!==true)return;clearTimeout(forYouAwayPushTimer);forYouAwayPushTimer=setTimeout(async()=>{const key=forYouAwayKey(),v=forYouAway();try{const got=await api('POST',orgPath()+'/foryou-away',v);if(forYouAwayKey()!==key)return;const cur=forYouAway();if(forYouAwayMerge(cur,got)){forYouAwaySaveLocal(cur);render();}}catch{}},300);}
function forYouAwayOf(channel,fy=roomForYou(channel)){
  const newest=new Map(),away=forYouAway(),ms=x=>{const t=Date.parse(x);return Number.isFinite(t)?t:null;};
  for(const x of S.messages.get(channel.id)||[])if(x.replyTo){const n=newest.get(x.replyTo)||{seq:0,t:null},t=ms(x.createdAt);newest.set(x.replyTo,{seq:Math.max(n.seq,x.seq||0),t:t!=null&&(n.t==null||t>n.t)?t:n.t});}
  const stamp=x=>x==null?null:typeof x==='number'?{seq:x}:typeof x==='string'?{t:ms(x),s:x}:x;
  const mark=m=>{const n=newest.get(m.id),t=ms(m.createdAt);return {key:m.id,rev:{seq:Math.max(m.seq||0,n?.seq||0),t:n?.t!=null&&(t==null||n.t>t)?n.t:t}};};
  const gone=(key,rev)=>{const r=stamp(rev);return Boolean(r)&&[away.done[key],away.hidden[key]].map(stamp).some(x=>Boolean(x)&&(x.seq!=null&&r.seq!=null?x.seq>=r.seq:x.t!=null&&r.t!=null?x.t>=r.t:x.s!=null&&x.s===r.s));};
  const base=m=>fy.needs.has(m.id)||fy.answers.has(m.id);
  return {fy,mark,gone,base,isAway:m=>{const k=mark(m);return gone(k.key,k.rev);}};
}
async function forYouPutAway(kind,key,rev,el){
  const row=el?.closest?.('.of-post');await ofLeave(row,kind);
  const before=ofPlaces(document.querySelector('.conversation .of-feed'));
  const v=forYouAway();v[kind==='done'?'done':'hidden'][key]=rev;forYouAwaySave(v);
  render();ofGlide(document.querySelector('.conversation .of-feed'),before);
  (document.querySelector('.conversation .of-feed .of-done, .conversation .of-feed .of-hide')||document.getElementById('room-filter-foryou'))?.focus({preventScroll:true});
}
const forYouClear=(key,rev,{needsHim=false}={})=>({hide:(_,el)=>forYouPutAway('hidden',key,rev,el),done:needsHim?null:(_,el)=>forYouPutAway('done',key,rev,el)});
const agentChatKey=()=>'staffmor.show-agent-chat.v1:'+(S.org?.org.id||'');
function agentChatShown(){try{return localStorage.getItem(agentChatKey())==='1';}catch{return false;}}
function setAgentChatShown(on){try{if(on)localStorage.setItem(agentChatKey(),'1');else localStorage.removeItem(agentChatKey());}catch{}render();document.getElementById('of-agent-chat')?.focus({preventScroll:true});}
function agentChatOf(channel,fy=roomForYou(channel)){
  const rows=S.messages.get(channel.id)||[],byId=new Map(rows.map(m=>[m.id,m]));
  const asks=new Set((S.overview?.needsOwner||[]).map(i=>i&&(i.request?.id||i.id)).filter(Boolean));
  const rootOf=m=>{let x=m;for(let i=0;i<50&&x.replyTo&&byId.has(x.replyTo);i++)x=byId.get(x.replyTo);return x.replyTo||x.id;};
  const kept=new Set(asks);
  for(const m of rows)if(m.author==='owner'||asks.has(m.id)||fy.needs.has(m.id)||m.kind!=='message'||!m.speakerSeatId&&m.author==='assistant')kept.add(rootOf(m));
  const toAgents=m=>(m.recipients||[]).some(r=>r&&(r.staffmor||(r.seatId&&r.seatId!==m.speakerSeatId)));
  const toAgent=m=>{const p=m.replyTo&&byId.get(m.replyTo);return Boolean(p&&p.author==='assistant'&&p.kind==='message'&&p.speakerSeatId);};
  return m=>m.kind==='message'&&m.author==='assistant'&&Boolean(m.speakerSeatId)&&(toAgents(m)||toAgent(m))
    &&!asks.has(m.id)&&!fy.needs.has(m.id)&&!fy.answers.has(m.id)&&!ownRow(m)&&!kept.has(rootOf(m));
}
function roomFilterTest(channel,f,kind=f.kind,quiet=true){
  const a=kind==='foryou'?forYouAwayOf(channel):null;
  const is={all:()=>true,shipped:()=>false,foryou:m=>a.base(m)&&!a.isAway(m)}[kind]||(()=>true);
  const agentChat=quiet&&S.owner===true&&feedRoom(channel)&&!agentChatShown()?agentChatOf(channel,a?.fy):null;
  const linkedId = S.route?.channelId === channel?.id ? S.route.messageId : null;
  return m=>!machineBooking(m)&&is(m)&&(!(agentChat&&agentChat(m)) || (linkedId && (m.id === linkedId || m.replyTo === linkedId)));
}
function agentChatSwitch(channel){
  if(S.owner!==true||!feedRoom(channel))return null;
  if(roomFilterFor(channel.id).kind!=='all')return null;
  const on=agentChatShown();
  return h('button',{type:'button',role:'switch',class:'of-switch of-agent-chat-switch',id:'of-agent-chat','aria-checked':String(on),'aria-label':'View Agent-to-Agent Chat',onclick:()=>setAgentChatShown(!on)},h('i',{class:'of-switch-track','aria-hidden':'true'}),h('span',{class:'of-switch-word'},'View Agent-to-Agent Chat'));
}
const roomHousekeeping=m=>m.kind==='note'&&Boolean(m.context?.taskControl);
function roomFilterRows(channel,rows){
  if(!roomFilterable(channel))return rows;
  const f=roomFilterFor(channel.id),kept=rows.filter(m=>!roomHousekeeping(m));
  return kept.filter(roomFilterTest(channel,f));
}
function setRoomFilter(channelId,change){
  const channel=channelById(channelId),f=roomFilterFor(channelId),next={...f,...change},feed=document.querySelector('.conversation .feed');
  if(change?.kind==='foryou')void forYouAwayPull();
  const plain=x=>x.kind==='foryou'&&!x.mine,place=feed&&captureFeed();
  if(next.kind==='shipped'){
    if(plain(f)&&place)next.home=place;
    S.feedEntry={messageId:null,saved:null};
  }else if(place){
    if(plain(f)&&!plain(next))next.home=place;
    if(plain(next)&&f.home?.channelId===channelId){S.feedEntry={saved:f.home};next.home=null;}
    else if(next.kind!==f.kind){
      S.feedEntry={messageId:null,saved:null};
    }
    else{
      const keep=roomFilterTest(channel,next),rowOf=new Map((S.messages.get(channelId)||[]).map(m=>['msg-'+m.id,m])),top=feed.getBoundingClientRect().top;
      const el=[...feed.querySelectorAll('.msg[id]')].find(x=>x.getBoundingClientRect().bottom>top+1&&rowOf.has(x.id)&&keep(rowOf.get(x.id)));
      S.feedEntry={saved:el?{...place,atTop:false,atBottom:false,anchor:{id:el.id,seq:Number(el.dataset.seq)||0,offset:el.getBoundingClientRect().top-top}}:{...place,anchor:null,scrollTop:0}};
    }
  }
  const switchedKind=next.kind!==f.kind;
  Object.assign(f,next);
  if(next.kind==='shipped')void loadShippedLines(true,true);
  const focusId=change.sub?'room-subfilter-'+change.sub:'room-filter-'+(change.kind||'mine');
  if(switchedKind){
    withViewTransition(()=>{document.getElementById(focusId)?.focus({preventScroll:true});render();},()=>{
      const target=document.getElementById('conversation-heading-'+channelId)||document.getElementById(focusId);
      target?.focus({preventScroll:true});
    });
  }else{
    document.getElementById(focusId)?.focus({preventScroll:true});
    render();
  }
}
function roomNeeds(channel){
  const fy=roomForYou(channel),loaded=S.messages.has(channel.id),awayOf=loaded?forYouAwayOf(channel,fy):null,roomRows=S.messages.get(channel.id)||[],here_=loaded?roomRows.filter(m=>fy.needs.has(m.id)&&!awayOf.isAway(m)).length:0;
  const haveIds=new Set(roomRows.map(m=>m.id)),hiddenOutside=loaded?(S.overview?.needsOwner||[]).filter(i=>forYouHere(i,channel)&&waitsOnHim(i)&&!haveIds.has(i.request?.id||i.id)&&awayOf.gone(i.request?.id||i.id,String(i.request?.createdAt||i.updatedAt||''))).length:0;
  const outside=loaded?Math.max(0,fy.outside-hiddenOutside):0;
  return here_+outside+(S.overview?.ownerItems||[]).length;
}
function roomFilterRow(channel,rows,head=null){
  if(!roomFilterable(channel))return null;
  const f=roomFilterFor(channel.id);
  const shown=roomFilterRows(channel,rows).length,page=latestPage(channel.id);
  const says={foryou:'What waits on you and what is moving now',shipped:'Finished work, newest first, with what changed',all:'The whole room as a chat, oldest to newest, including what agents say to each other'};
  const loaded=S.messages.has(channel.id),needs=roomNeeds(channel);
  const olderLink=()=>null;
  const shipNew=shippedNew();
  const pointer=f.kind==='foryou'&&shipNew?ofNote(h,{text:'',links:[{id:'of-shipped-open',label:'New in Shipped since you last looked \u203a',onclick:()=>setRoomFilter(channel.id,{kind:'shipped'})}]}):null;
  const note=
    f.kind==='shipped'?null:
    f.kind==='foryou'&&loaded&&!needs&&S.owner!==true?ofNote(h,{text:'Nothing needs you right now.'}):
    f.kind==='all'&&page?.more?ofNote(h,{text:'',links:[olderLink()]}):null;
  const chatAside=f.kind==='all'?agentChatSwitch(channel):null;
  return ofHead(h,{label:f.kind==='shipped'?'Shipped':conversationLabel(channel),hideHash:f.kind==='shipped',headingId:'conversation-heading-'+channel.id,feed:f.kind,needs,says,note:[(s=>s&&ofNote(h,{text:s}))(wpSignInLine(channel)),pointer,note],aside:chatAside,jump:head?head.querySelector('[data-reading-jump]'):null});
}
const readingJumpWas=new Map();
function roomFilterHead(head,channel,rows){const parts=roomFilterRow(channel,rows,head);return parts?h('header',{class:'conversation-head of-headwrap'},parts):head;}
function goBottomFeed(k){
  const room=officeFeedRoom();if(!room)return;
  if(ownerWorkspace?.detailOpen)ownerWorkspace.close();
  if(S.route.view==='channel'&&S.route.channelId===room.id&&roomFilterable(channelById(room.id)))setRoomFilter(room.id,{kind:k});
  else{S.route.selectedTaskId=null;go(chatHref(room.id));setRoomFilter(room.id,{kind:k});}
}

const workPulseState = { orgId: null, data: null, open: false, commsOpen: false, showAllCommits: false, waking: false, nudgingIds: new Set(), at: 0, busy: false };
const trackedMessageIds = new Set();
const trackingMessageIds = new Set();
const MIRROR_PREFIX_RE = /^\s*\[Mirrored from desktop(?:\s*[—–-]\s*[^\]]+)?\]\s*/i;
function isDesktopMirrored(m) { return Boolean(m && MIRROR_PREFIX_RE.test(String(m.text || ''))); }
function stripMirrorPrefix(s) { return String(s ?? '').replace(MIRROR_PREFIX_RE, ''); }
function isMessageTracked(m) {
  if (!m || !m.id) return false;
  if (trackedMessageIds.has(m.id)) return true;
  const items = workPulseState.orgId === S.org?.org?.id && Array.isArray(workPulseState.data?.items) ? workPulseState.data.items : [];
  return items.some((it) => it && it.kind === 'watch' && it.status !== 'completed' && (it.sourceMessageId === m.id || it.messageId === m.id));
}
async function trackMessageCommitment(m, channel) {
  if (!m || !m.id || !S.org || S.owner !== true || trackingMessageIds.has(m.id)) return;
  if (isMessageTracked(m)) {
    if (typeof toast === 'function') toast('Already tracked in Your open requests.');
    return;
  }
  trackingMessageIds.add(m.id);
  render();
  try {
    const body = { messageId: m.id };
    if (channel?.kind === 'direct' && channel.seatId) body.ownerSeatId = channel.seatId;
    else if (m.speakerSeatId) body.ownerSeatId = m.speakerSeatId;
    await api('POST', orgPath() + '/work-watches/from-message', body);
    trackedMessageIds.add(m.id);
    if (typeof toast === 'function') toast('Tracked in Your open requests.', { kind: 'success' });
    void loadWorkPulse(true);
  } catch (e) {
    if (typeof toast === 'function') toast(e?.message || 'Could not track this message.', { kind: 'concern' });
  } finally {
    trackingMessageIds.delete(m.id);
    render();
  }
}
async function loadWorkPulse(force = false) {
  if (!S.org || S.owner !== true || S.error) return;
  const orgId = S.org.org.id;
  if (workPulseState.busy) return;
  if (!force && workPulseState.orgId === orgId && Date.now() - workPulseState.at < 5000) return;
  workPulseState.busy = true;
  try {
    const data = await api('GET', orgPath() + '/work-pulse', undefined, { timeoutMs: 10000, priority: 'low' });
    if (S.org?.org.id !== orgId) return;
    const prev = JSON.stringify(workPulseState.data);
    if (workPulseState.orgId && workPulseState.orgId !== orgId) workPulseState.commsOpen = false;
    workPulseState.orgId = orgId;
    workPulseState.data = data;
    workPulseState.at = Date.now();
    if (JSON.stringify(data) !== prev && S.route.view === 'channel') render();
  } catch {
  } finally {
    workPulseState.busy = false;
  }
}
function workPulseStrip() {
  if (!S.org || S.owner !== true) return null;
  if (workPulseState.orgId !== S.org.org.id || Date.now() - workPulseState.at > 15000) void loadWorkPulse(false);
  const data = workPulseState.orgId === S.org.org.id ? workPulseState.data : null;
  const items = data?.items || [];
  if (!items.length) return null;
  const counts = data.counts || { active: items.length, running: 0, attention: 0, completedRecent: 0 };
  if (counts.running <= 0 && counts.attention <= 0) return null;
  const lead = items[0];
  const summaryParts = [];
  if (counts.running > 0) summaryParts.push(counts.running + ' running');
  if (counts.attention > 0) summaryParts.push(counts.attention + ' awaiting pickup');
  if (!summaryParts.length && counts.active > 0) summaryParts.push(counts.active + ' active');
  if (!summaryParts.length && counts.completedRecent > 0) summaryParts.push(counts.completedRecent + ' recently done');
  const dotCls = counts.attention > 0 ? 'of-pulse-dot is-warn' : counts.running > 0 ? 'of-pulse-dot is-live' : 'of-pulse-dot';
  const markDone = async (id) => {
    try {
      await api('POST', orgPath() + '/work-watches/' + encodeURIComponent(id) + '/advance', { status: 'completed' });
      void loadWorkPulse(true);
    } catch {}
  };
  return h('section', { class: 'of-pulse' + (workPulseState.open ? ' is-open' : ''), 'aria-label': 'Active work pulse' },
    h('button', {
      type: 'button',
      class: 'of-pulse-bar',
      'aria-expanded': workPulseState.open ? 'true' : 'false',
      onclick: () => { workPulseState.open = !workPulseState.open; render(); if (workPulseState.open) void loadWorkPulse(true); },
    },
      h('span', { class: dotCls, 'aria-hidden': 'true' }),
      h('span', { class: 'of-pulse-head' }, 'In flight · ' + summaryParts.join(' · ')),
      h('span', { class: 'of-pulse-preview' }, lead.ownerName + ': ' + lead.title),
      h('span', { class: 'of-pulse-chev', 'aria-hidden': 'true' }, workPulseState.open ? '▴' : '▾'),
    ),
    workPulseState.open ? h('div', { class: 'of-pulse-list' },
      items.map((it) => {
        const href = it.channelId ? (it.messageId ? chatHref(it.channelId) + '?message=' + encodeURIComponent(it.messageId) : chatHref(it.channelId)) : null;
        return h('article', { class: 'of-pulse-item is-' + it.status },
          h('div', { class: 'of-pulse-row' },
            h('span', { class: 'of-pulse-owner' }, it.ownerName),
            h('span', { class: 'of-pulse-title' }, it.title),
            h('span', { class: 'of-pulse-pill is-' + it.status }, it.statusLabel),
          ),
          it.latestLine ? h('p', { class: 'of-pulse-line' }, it.latestLine) : null,
          h('div', { class: 'of-pulse-actions' },
            href ? h('a', { class: 'of-pulse-link', href }, 'Open') : null,
            it.canMarkDone ? h('button', { type: 'button', class: 'of-pulse-done', onclick: () => markDone(it.id) }, 'Mark done') : null,
          ),
        );
      }),
    ) : null,
  );
}

function renderChannel() {
  const channel = channelById(S.route.channelId);
  if (!channel) return notice('error', 'That conversation is not part of this organization.');
  if (isNeedsRoom(channel) && channel.domain !== 'personal') return renderNeedsRoom(channel);
  const canonicalList = S.messages.get(channel.id) || [];
  const shell=selectedTaskShell(conversationTasks.view.data,{conversationId:channel.id,taskId:S.route.selectedTaskId,error:conversationTasks.view.error});
  const taskWindow=focusedTaskMessageWindow(conversationTasks.view.data,{conversationId:channel.id,selectedTaskId:S.route.selectedTaskId,sharedOffice:channel.kind==='room'&&!channel.conversation&&!channel.private});
  const list = taskWindow.focused?taskKeep(taskWindow.messages):canonicalList;
  const notes = new Map(list.filter((m) => m.kind === 'note').map((m) => [m.replyTo, m]));
  const feed = list.filter((m) => m.kind !== 'note' && !routeReceipt(m));
  const agentDm = channel.kind === 'direct' && Boolean(channel.seatId);
  const office=roomFilterable(channel);
  const teamRail=!S.route.selectedTaskId&&!S.route.threadId?officeRail():null;
  if(teamRail&&!office)teamRail.classList.add('of');
  const dmf=channel.kind==='direct'?currentDmFilters():null;
  const dmReadingJump=channel.kind==='direct'?h('button',{type:'button',class:'btn quiet workspace-top-action dm-reading-jump',hidden:readingJumpWas.get(channel.id)!==false?true:null,'data-reading-jump':channel.id,'aria-label':'Go to latest messages',title:'Go to latest messages',onclick:jumpToReadingLatest},h('span',{class:'reading-jump-new','data-reading-new':'',hidden:true}),h('span',{'aria-hidden':'true'},'↓')):null;
  const conversation=h('div', { class: 'channel conversation'+(channel.kind==='direct'?' is-direct':'')+(taskWindow.focused?' is-task-focused-office':'')+(office?' of':'')+(teamRail?' has-team-rail'+(office?' has-rail':''):''),'data-room-kind':channel.kind==='direct'?'dm':null,'data-show-thoughts':dmf?String(dmf.thoughts):null,'data-show-office':dmf?String(dmf.office):null,'data-show-steps':dmf?String(dmf.steps):null,'data-of-feed':office?(roomFilterFor(channel.id).kind==='all'?'chat':roomFilterFor(channel.id).kind):null,'data-selected-task-id':taskWindow.focused?S.route.selectedTaskId:null }, roomFilterHead(conversationHead(channel),channel,feed), teamRail, office&&roomFilterFor(channel.id).kind==='all'&&!S.route.threadId&&!S.route.selectedTaskId&&S.owner===true?workPulseStrip():null, arrivalFeedback(channel), conversationTasks.view.preview?h('div',{class:'task-cached-preview',role:'status'},h('p',{},conversationTasks.view.error?'Showing saved task messages. Updates could not be checked.':'Showing saved task messages. Checking for updates…'),conversationTasks.view.error?h('button',{type:'button',onclick:()=>conversationTasks.load(S.route.selectedTaskId)},'Try again'):null):null, shell&&!shell.ready?h('section',{class:'task-conversation-loading',role:conversationTasks.view.error?'alert':'status'},h('p',{},shell.message),conversationTasks.view.error?h('button',{type:'button',onclick:()=>conversationTasks.load(S.route.selectedTaskId)},'Try again'):null):renderFeed(channel, feed, notes), dmReadingJump, agentDm ? null : tutorialSlot(channel));
  dmSessionFollow(channel);
  if(teamRail||S.route.threadId||!(channel.kind==='direct'||channel.conversation||S.route.selectedTaskId))return conversation;
  const canonicalThrough=Math.max(0,...canonicalList.map(m=>m.seq||0),chatRows().find(r=>r.channelId===channel.id)?.lastSeq||0,chatRows().find(r=>r.channelId===channel.id)?.last?.seq||0);
  conversationTasks.ensure(S.route.selectedTaskId||null,canonicalThrough);
  const view=conversationTasks.view;if(channel.kind==='direct'&&channel.seatId&&view.data&&!view.data.items.length&&!view.selectedTaskId)return conversation;return h('div',{class:'conversation-with-task-progress'},conversation,conversationProgress.render(view.data,{loading:view.loading,error:view.error,conversationId:channel.id,open:S.route.selectedTaskId||null,onRetry:()=>conversationTasks.load(S.route.selectedTaskId)}));
}

const staffmorArrivals=createStaffmorArrivals({h,avatar:AVATAR,button:(label,onClick,attrs={})=>h('button',{type:'button',...attrs,onclick:onClick},label),feedback:staffmorFeedback,art:'/art/'});

const staffmorCaughtUp=createStaffmorCaughtUp({h});
function arrivalFeedback(channel){
 if(roomFilterable(channel)&&['foryou','shipped'].includes(roomFilterFor(channel.id).kind))return null;
 if(S.route.selectedTaskId&&channel.kind==='room'&&!channel.conversation&&!channel.private)return null;
 if(S.route.threadId)return null;
 const page=latestPage(channel.id),key=historyErrorKey(channel.id);
 if(!page||S.readErrors.has(key))return null;
 return staffmorArrivals({count:page.count,phase:page.latestFailure?'failed':'idle',revealing:page.checkingLatest,latestAvailable:page.count>0||Boolean(S.pinned),onLatest:jumpToLatest,onRetry:jumpToLatest,key:'arrivals:'+channel.id});
}

function historyFeedback(channel) {
 const error=S.readErrors.get(historyErrorKey(channel.id));if(!error||S.reconnecting||S.conn==='down')return null;
 return reactionFeedback.notice({reaction:'load-error',key:'history:'+channel.id,kind:'concern',message:'Couldn’t load this conversation. Your draft is kept. '+error,
 actions:[{key:'history-retry',label:'Retry',onClick:()=>retryHistory(channel.id)}],onGuide:openStaffmorGuide,className:'office-history-recovery',state:'failed'});
}

function agentConversations(channel) {
  if (channel.kind !== 'direct' || !channel.seatId) return null;
  const list = S.chats && S.chatsOrg === S.org.org.id ? (S.chats.agentConversations || {})[channel.seatId] || [] : null;
  const agent = seatById(channel.seatId) || { name: channel.name };
  const active = list ? list.filter((c) => c.unread > 0).length : 0;
  const names = (c) => c.participants.join(' · ');
  return h(
    'details',
    { class: 'agent-conversations' },
    h('summary', null,
      h('span', { class: 'agent-conversations-title' }, 'Agent conversations'),
      list && h('span', { class: 'agent-conversations-count' }, String(list.length)),
      active > 0 && h('span', { class: 'agent-conversations-activity' }, 'Peer activity: ' + active + (active === 1 ? ' unread discussion' : ' unread discussions'))),
    h('div', { class: 'agent-conversations-body' },
      !list
        ? h('p', { class: 'agent-conversations-note', role: 'status' }, 'Loading discussions…')
        : !list.length
          ? h('p', { class: 'agent-conversations-empty' }, 'No agent conversations to show.')
          : [
              h('p', { class: 'agent-conversations-note' }, 'Discussions involving ' + agent.name + '. Open the original conversation to read or reply.'),
              h('ul', { class: 'agent-conversations-list' }, list.map((c) =>
                h('li', { class: 'agent-conversation-row', 'data-channel-id': c.channelId },
                  h('div', { class: 'agent-conversation-copy' },
                    h('p', { class: 'agent-conversation-participants' }, names(c), c.unread > 0 && h('span', { class: 'agent-conversation-unread' }, c.unread + (c.unread === 1 ? ' unread update' : ' unread updates'))),
                    c.last && h('p', { class: 'agent-conversation-synopsis' }, c.last.who + ': ' + c.last.text),
                  ),
                  h('a', { class: 'agent-conversation-open', href: chatHref(c.channelId), 'aria-label': 'Open original conversation: ' + names(c) }, 'Open'),
                ))),
            ]),
  );
}

function commitNativeConversation(target,view,item){
 const c=nativeReactContext(),current=miniReact.ports.conversation.getSnapshot();
 if(current!==view||!nativeScopeAllowed(c)||!c.routePlain||c.blocked||!view.canView||!view.scopeSupported||c.identity!==view.identityKey||c.channelId!==view.channelId||c.generation!==view.generation)return false;
 const channel=channelById(c.channelId);if(!channel)return false;
 let node;
 if(item.kind==='header'){
  node=conversationHead(channel);
  const top=node.querySelector('[data-reading-jump]'),place=miniReact.capture();
  if(top){top.hidden=!place||place.channelId!==channel.id||Boolean(chronologicalConversation(channel)?place.atBottom:place.atTop);
   top.__on.click=()=>{if(miniReact.ports.conversation.getSnapshot()!==view)return;const feed=miniReact.feed();if(!feed)return;takeReadingOwnership();feed.scrollTop=chronologicalConversation(channel)?feed.scrollHeight:0;syncReadingJump();};}
 }else{
  if(item.kind!=='message'||!view.rows.some(r=>r===item.row))return false;
  const feed=S.messages.get(channel.id)||[],m=feed.find(m=>m.id===item.row.id&&m.seq===item.row.seq&&m.channelId===channel.id&&m.bodyComplete!==false&&typeof m.text==='string');if(!m)return false;
  const byId=new Map(feed.map(m=>[m.id,m])),direct=chronologicalConversation(channel),ordered=conversationRows(feed,direct),i=ordered.indexOf(m);
  if(i<0)return false;
  const lastOwn=conversationRows(feed,true).reverse().find(m=>m.author==='owner'&&(!m.memberId||m.memberId===ownerMemberId())&&m.kind==='message');
  const posted=new Set(feed.map(m=>m.clientId).filter(Boolean)),pending=outboxOf(channel.id).filter(x=>x.state!=='confirmed'&&!posted.has(x.clientId)&&pendingInFocusedTask(x,null));
  node=renderMessage(m,{conversation:true,direct,focusedTaskId:null,replyRef:replyRef(m,ordered[i-1],byId,channel),receipt:direct&&m.author==='owner'?chatReceipt(m,true):m===lastOwn&&!pending.length?chatReceipt(m,false):null});
 }
 patchNativePresentationChildren(target,[node]);return true;
}

function wpSignInLine(channel) {
  const a = channel && channel.kind !== 'direct' && channel.domain === 'personal' && (channel.seatIds || []).length === 1 ? seatById(channel.seatIds[0]) : null;
  return a && S.owner === true && (!a.platform || a.platform === 'unassigned') ? 'Signing in its coding assistant stays with you.' : null;
}
function conversationHead(channel) {
  const direct = channel.kind === 'direct';
  const shell=selectedTaskShell(conversationTasks.view.data,{conversationId:channel.id,taskId:S.route.selectedTaskId,error:conversationTasks.view.error});
  const taskSnapshot=conversationTasks.view;
  const taskData=taskSnapshot.data,taskFocus=S.route.selectedTaskId&&taskData?.conversationId===channel.id&&(taskData?.selectedSourceMessageId===S.route.selectedTaskId||taskData?.selectedTask?.id===S.route.selectedTaskId)?taskData.focus:null;
  const currentTask=!taskSnapshot.loading&&!taskSnapshot.error&&!taskSnapshot.preview&&taskFocus?taskData.selectedTask:null;
  const deliveryLine=currentTask?deliveryUncertaintyLabel(currentTask.deliveryUncertainty,{taskId:currentTask.id,stepId:currentTask.currentStepId,channelId:channel.id,assigneeId:currentTask.assignee?.seatId}):null;
  const canChange=Boolean(deliveryLine&&S.owner===true&&S.conn==='ok'&&assignmentLauncher(currentTask));
  const deliveryActor=ownerMemberId(),deliveryOrg=S.org?.org.id;
  const changeAssignee=()=>{const now=conversationTasks.view,t=now.data?.selectedTask;if(!canChange||S.owner!==true||S.conn!=='ok'||ownerMemberId()!==deliveryActor||S.org?.org.id!==deliveryOrg||now.loading||now.error||now.preview||S.route.channelId!==channel.id||S.route.selectedTaskId!==currentTask.id||t?.id!==currentTask.id||t.taskControl?.revision!==currentTask.taskControl.revision||t.assignmentControl?.revision!==currentTask.assignmentControl.revision||!assignmentLauncher(t))return;ownerTaskControls.open('edit',currentTask.id);};
  const seat = direct && channel.seatId ? seatById(channel.seatId) : null;
  const dmUsage = seat && !channel.staffmor ? seatWeeklyUsage(seat, usageView.data) : null;
  const mine = direct && channel.memberId && channel.memberId === ownerMemberId();
  const baseDirectAvatar = direct
    ? (channel.staffmor
        ? h('img', { src: AVATAR, alt: '' })
        : h('span', { class: 'conversation-avatar', 'data-seat-hue': typeof seatHueOf === 'function' ? seatHueOf(channel.name) : null, 'aria-hidden': 'true' }, initialsOf(channel.name)))
    : h('span', { class: 'conversation-avatar', 'aria-hidden': 'true' }, '#');
  const avatar = direct && !channel.staffmor && dmUsage
    ? renderAvatarRing(h, baseDirectAvatar, dmUsage, { size: 44, strokeWidth: 3, extraClass: 'is-dm-head' })
    : baseDirectAvatar;
  const sub = direct
    ? [channel.staffmor ? null : seat ? seat.job : null, mine ? 'only you and ' + channel.name : null].filter(Boolean).join(' · ')
    : channel.purpose;
  const signIn = direct ? null : wpSignInLine(channel);
  const p = S.preview && S.preview.channelId === channel.id ? S.preview : null;
  return h(
    'header',
    { class: 'conversation-head' },
    direct && S.owner !== false ? h('a', { class: 'of-dm-back', id: 'dm-office-back', 'aria-label': 'Office home', title: 'Office home', href: officeFeedHref() || homeHref() }, h('span', { 'aria-hidden': 'true' }, '\u2039')) : null,
    h(
      'div',
      { class: 'conversation-title' },
      avatar,
      h(
        'div',
        { class: direct ? 'conversation-title-stack' : null },
        h('h1', {id:'conversation-heading-'+channel.id,tabindex:-1}, shell?shell.title:conversationLabel(channel)),
        deliveryLine&&h('div',{class:'task-delivery-uncertain-line'},h('p',{class:'task-delivery-uncertain',role:'status'},(currentTask.assignee?.name||'Assigned agent')+' · '+deliveryLine),canChange&&h('button',{type:'button',class:'btn quiet task-delivery-assignee',onclick:changeAssignee},'Change assignee')),
        taskFocus?.aggregateOfficeRetained&&taskData?.selectedTask?.readBoundary&&h('p',{class:'sub',role:'status','data-task-read-status':''},conversationTasks.view.readError?null:taskData.selectedTask.readBoundary.countUnconfirmed?'Checking task unread…':taskData.selectedTask.readBoundary.unread?taskData.selectedTask.readBoundary.unread+' unread in this task':null),
        taskFocus&&h('p',{class:'sub','data-task-participants':channel.id},taskFocus.participants.map(p=>p.kind==='member'?'You':p.name).join(' · ')),
        taskFocus?.aggregateOfficeRetained&&h('a',{class:'btn quiet',href:chatHref(channel.id)},'Browse Office activity'),
        !shell && !direct && sub && h('p', { class: 'sub' }, sub),
        !shell && signIn && h('p', { class: 'sub', 'data-wp-sign-in': '' }, signIn),
        seat && seat.sharedOnly && !(direct && S.owner === true && loadOwnerDm(seat)?.effective) && h('p', { class: 'sub seat-scope-note' }, seat.name + ' takes part in shared rooms only, so messages here don’t reach ' + seat.name + '.'),
        direct && (seat || channel.staffmor) && S.owner !== false &&
          dmCurrentWork(channel,seat),
      ),
      direct&&(()=>{
        const popId='dm-profile-pop-'+channel.id.replace(/[^A-Za-z0-9_-]/g,'');
        const popScope=JSON.stringify([officeTag(),S.org?.org.id,ownerMemberId(),'dm-profile:'+channel.id]);
        const trig=h('button',{type:'button',class:'dm-profile-trigger',id:'dm-profile-trigger-'+channel.id,popovertarget:popId,'aria-label':'About this conversation',title:'About this conversation'},h('span',{'aria-hidden':'true'},'ⓘ'));
        const panel=h('div',{id:popId,popover:'auto',class:'dm-profile-popover of-popover',ontoggle:e=>{
          const open=e.newState==='open';
          if(open)workbenchDisclosures.add(popScope);else workbenchDisclosures.delete(popScope);
          trig.closest('.dm-profile-details')?.toggleAttribute('data-open',open);
        }},activityLine(seat?.id||'staffmor',channel.name),seat&&S.owner===true?seatProfilePanel.render(seat,{mine:mine?'Only you and '+channel.name:null,connection:renderDmConnectionCompact(seat)}):sub&&h('p',{class:'sub'},sub),
          (()=>{const bad=(p?.people||[]).map(x=>{const c=connectionState(x.connection),d=participantConnectionDecision({name:x.name,state:c.state});return d.show?h('span',{class:'participant-state comm-connection','data-state':d.state,title:x.detail},d.text):null;}).filter(Boolean);return bad.length?h('p',{class:'participant-states','aria-label':'Agents in this conversation'},bad):null;})(),agentConversations(channel),seat&&S.owner===true?seatProfilePanel.archiveButton(seat):null);
        bindPopoverFallback(trig,panel,e=>{const open=e.newState==='open';if(open)workbenchDisclosures.add(popScope);else workbenchDisclosures.delete(popScope);trig.closest('.dm-profile-details')?.toggleAttribute('data-open',open);});
        const wrap=h('div',{class:'dm-profile-details','data-disclosure':'dm-profile:'+channel.id,...(workbenchDisclosures.has(popScope)?{'data-open':''}:{})},trig,panel);
        if(workbenchDisclosures.has(popScope))queueMicrotask(()=>{if(panel.isConnected&&!isPopoverOpen(panel)){try{panel.showPopover({source:trig});}catch{try{panel.showPopover();}catch{panel.classList.add(':popover-open');}}}});
        return wrap;
      })(),
    ),
    h('div', { class: 'btn-row conversation-actions' },
      direct?renderDmFilterBar(h,currentDmFilters(),toggleDmFilter):null,
      !direct?h('button',{type:'button',class:'btn quiet workspace-top-action',hidden:readingJumpWas.get(channel.id)!==false?true:null,'data-reading-jump':channel.id,
        'aria-label':chronologicalConversation(channel)?'Go to latest messages':'Go to top of messages',title:chronologicalConversation(channel)?'Go to latest messages':'Go to top of messages',onclick:jumpToReadingLatest},h('span',{class:'reading-jump-new','data-reading-new':'',hidden:true}),officeChat(channel)?h('span',{class:'reading-jump-word'},'Latest'):null,h('span',{'aria-hidden':'true'},chronologicalConversation(channel)?'↓':'↑')):null,
      null),
  );
}

function officeFirstSentence(flat){
  const ends=/[.?!](?=\s|$)/g,short=/(?:^|[\s(])(?:e\.g|i\.e|approx|etc|vs|no|inc|mr|mrs|dr|st)$/i;let m;
  while((m=ends.exec(flat))){const upTo=m.index+1;if(upTo>150)return null;if(upTo<13)continue;if(flat[m.index]==='.'&&short.test(flat.slice(0,m.index)))continue;return flat.slice(0,upTo);}
  return null;
}
const officeSeen=new Map();
const officeTaskItem=m=>S.owner===false||!S.overview?null:[...(S.overview.needsOwner||[]),...(S.overview.inProgress||[]),...(S.overview.results||[])].find(i=>i&&i.id===m.id)||null;
const officeSteps=item=>{const p=item.progress||{},text=x=>typeof x==='string'?x.replace(/\s+/g,' ').trim():'';
  return {done:Array.isArray(p.completed)?p.completed.filter(x=>text(x)).length:0,current:text(p.current),next:text(p.next),blocker:text(p.blocker),over:item.state==='done'||item.state==='failed'};};
const SHOT_TYPES=['image/png','image/jpeg','image/webp','image/gif'];
const isShot=a=>Boolean(a&&typeof a.url==='string'&&/^\/api\/orgs\/[^/?#]+\/attachments\/[A-Za-z0-9_-]+$/.test(a.url)&&SHOT_TYPES.includes(a.mime)&&!a.preview&&!(a.fileInfo&&a.fileInfo.kind!=='image'));
const shotsOf=list=>(Array.isArray(list)?list:[]).filter(isShot).slice(0,6).map(a=>({id:a.id||null,url:a.url,name:String(a.name||''),keep:true}));
function createPhotoNoteOnServer(payload){
  return api('POST',orgPath()+'/photo-notes',payload).then(res=>{
    if(res?.note){
      const n=res.note;
      if(n.ownerItemId&&S.overview){
        const patch=arr=>(arr||[]).map(it=>{
          if(!it||it.id!==n.ownerItemId)return it;
          const prev=Array.isArray(it.photoNotes)?it.photoNotes:[];
          const next=prev.some(x=>x&&x.id===n.id)?prev.map(x=>x&&x.id===n.id?n:x):[...prev,n];
          return {...it,photoNotes:next};
        });
        S.overview={...S.overview,ownerItems:patch(S.overview.ownerItems),ownerApprovals:patch(S.overview.ownerApprovals)};
      }
      if(n.parentMessageId){
        for(const [cid,msgs] of S.messages){
          if(!Array.isArray(msgs)||!msgs.some(m=>m&&m.id===n.parentMessageId))continue;
          S.messages.set(cid,msgs.map(m=>{
            if(!m||m.id!==n.parentMessageId)return m;
            const prev=Array.isArray(m.photoNotes)?m.photoNotes:[];
            const next=prev.some(x=>x&&x.id===n.id)?prev.map(x=>x&&x.id===n.id?n:x):[...prev,n];
            return {...m,photoNotes:next};
          }));
        }
      }
      render();
    }
    return res;
  });
}
function decorateShotsWithPhotoNotes(shots,photoNotes){
  if(!Array.isArray(shots)||!shots.length||!Array.isArray(photoNotes)||!photoNotes.length)return shots;
  return shots.map((sh,idx)=>{
    const matching=photoNotes.filter(n=>{
      if(sh.id&&(n.attachmentId===sh.id||n.afterAttachmentId===sh.id||n.beforeAttachmentId===sh.id||n.replyAttachmentId===sh.id))return true;
      return !sh.id&&Number(n.shotIndex||0)===idx;
    });
    if(!matching.length)return sh;
    const afterNote=matching.find(n=>n.role==='after'&&n.beforeAttachmentUrl);
    if(afterNote){
      return {...sh,noteCount:matching.length,beforeShot:{id:afterNote.beforeAttachmentId||null,url:afterNote.beforeAttachmentUrl,name:afterNote.beforeAttachmentName||''}};
    }
    return {...sh,noteCount:matching.length};
  });
}
function photoNotesStripNode(photoNotes,shots,viewerCtx){
  if(!Array.isArray(photoNotes)||!photoNotes.length)return null;
  return h('div',{class:'of-photo-notes','data-photo-notes':String(photoNotes.length)},
    photoNotes.map(n=>{
      const isAfter=n.role==='after'&&Boolean(n.beforeAttachmentUrl);
      const shotIdx=Math.max(0,shots.findIndex(sh=>sh.id&&(sh.id===n.attachmentId||sh.id===n.afterAttachmentId||sh.id===n.beforeAttachmentId)));
      return h('button',{type:'button',class:'of-photo-note-row','data-photo-note-id':n.id,onclick:e=>{
        e.stopPropagation();
        if(typeof ofViewer==='function')ofViewer(h,shots,shotIdx,e.currentTarget,{...viewerCtx,focusNoteId:n.id,initialMode:isAfter?'compare':'before'});
      }},
        h('span',{class:'of-photo-note-pin','aria-hidden':'true'},String(n.pinNumber||1)),
        h('span',{class:'of-photo-note-body'},
          h('span',{class:'of-photo-note-meta'},
            h('strong',null,n.authorName||'the owner'),
            n.attachmentName?h('span',{class:'of-photo-note-file'},n.attachmentName):null,
            n.createdAt?h('time',{datetime:n.createdAt,title:new Date(n.createdAt).toLocaleString()},when(n.createdAt)):null),
          h('p',{class:'of-photo-note-text'},n.text)),
        h('span',{class:'of-photo-note-cta'},isAfter?'Compare':'View pin'));
    }));
}
const otherMedia=list=>(Array.isArray(list)?list:[]).filter(a=>!isShot(a));
const planNote=m=>Boolean(m?.context&&(m.context.taskPlanNote||m.context.taskPause||m.context.taskPlanAsk));
function officePost(m,{byId,prev=null,receiptFor=null,fresh=false}={}){
  const who=speakerOf(m),mine=ownRow(m),coordinator=(m.author==='staffmor'&&!m.intake)||(m.author==='assistant'&&!m.speakerSeatId),seat=m.speakerSeatId?seatById(m.speakerSeatId):null;
  const holder=m.toStaffmor?'Staffmor':(seatById(m.assigneeId)||(m.context&&m.context.to)||{name:'a seat'}).name;
  const verb=m.author==='staffmor'?((m.intake||planNote(m))?null:m.kind==='assignment'?'Welcome job':'Welcome'):m.kind==='assignment'?(m.toStaffmor?'gave Staffmor a job':'gave '+holder+' a task'):m.kind==='handoff'?'handed this to '+holder:m.kind==='report'?'reported':null;
  const work=feedWork(m,{conversation:true,direct:false}),asking=Boolean(work&&work.getAttribute&&work.getAttribute('data-feed-ask'));
  const ref=replyRef(m,prev,byId,channelById(m.channelId)),refLink=ref&&ref.querySelector?ref.querySelector('a'):null;
  const desktopMirrored=isDesktopMirrored(m);
  const text=stripMirrorPrefix(m.text||''),flat=text.replace(/\s+/g,' ').trim(),isTask=m.kind==='assignment'&&!asking,headed=asking||isTask;
  const sentence=officeFirstSentence(flat),first=sentence||(asking?flat:clipText(flat,140));
  const rest=!headed?text:sentence&&flat.length>sentence.length?flat.slice(sentence.length).trim():!sentence&&!asking&&flat.length>140?text:'';
  const state=work&&work.querySelector?work.querySelector('.feed-task-state'):null,chosen=m.context&&m.context.selectedSkills;
  let r=mine&&m.kind==='message'&&receiptFor===m.id?messageReceipt(m,{direct:false}):null;
  if(r&&typeof chatReceiptDecision==='function')r=chatReceiptDecision(r);
  if(r&&/ started on this$/.test(r.label||''))r={...r,label:r.label+'. The answer will show here.'};
  const rawDeliveryRows=m.author==='owner'&&m.kind==='message'?(m.recipients||[]).filter(x=>x&&x.seatId&&x.stage).map(x=>({seatId:x.seatId,name:x.name,stage:x.stage})):[];
  const probDeliveryRows=typeof problemDeliveryRows==='function'?problemDeliveryRows(rawDeliveryRows):rawDeliveryRows;
  const pulseSeatReasons=(typeof workPulseState!=='undefined'&&workPulseState&&workPulseState.orgId===S.org?.org?.id&&workPulseState.data?.commsHealth?.seatReasons)||null;
  let sent=null;
  if(m.author==='owner'&&m.kind==='message'&&probDeliveryRows.length){
    const hasSeatReason=Boolean(pulseSeatReasons&&probDeliveryRows.some(row=>{
      const st=row&&row.stage;if(!st||st.stage!=='sent')return false;
      const isUnreach=st.reason==='can’t be reached'||st.reason==="can't be reached"||st.quiet?.kind==='unreachable';
      return isUnreach&&typeof pulseSeatReasons[row.seatId]?.shortLabel==='string'&&pulseSeatReasons[row.seatId].shortLabel.trim().length>0;
    }));
    if(!hasSeatReason){
      sent=deliveryLine(probDeliveryRows);
    }else{
      const order=['no-answer','failed','declined','sent','received','working','replied'];
      const inLine=why=>String(why).replace(/[.!\s]+$/,'').replace(/^([A-Z])(?=[a-z])/,c=>c.toLowerCase());
      const groups=new Map();
      for(const row of probDeliveryRows){
        const st=row&&row.stage;if(!st)continue;
        const isUnreach=st.stage==='sent'&&(st.reason==='can’t be reached'||st.reason==="can't be reached"||st.quiet?.kind==='unreachable');
        const specific=isUnreach&&typeof pulseSeatReasons[row.seatId]?.shortLabel==='string'?pulseSeatReasons[row.seatId].shortLabel.trim():'';
        const key=specific?'sent':(st.quiet?'no-answer':st.stage);
        const word=specific?(st.word||'Sent')+' ('+specific+')':st.quiet?'No answer yet':st.reason?st.word+' ('+inLine(st.reason)+')':st.word;
        const k=key+'|'+word;
        if(!groups.has(k))groups.set(k,{key,word,names:[]});
        groups.get(k).names.push(row.name||'an agent');
      }
      const parts=[...groups.values()].sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key));
      sent=parts.length?{text:parts.map(g=>g.word+': '+g.names.join(', ')).join(' · '),state:parts[0].key}:null;
    }
  }
  const rawShots=shotsOf(m.attachments),msgPhotoNotes=Array.isArray(m.photoNotes)?m.photoNotes:[];
  const msgViewerCtx=rawShots.length?{parentMessageId:m.id,photoNotes:msgPhotoNotes,onCreatePhotoNote:S.owner===true?createPhotoNoteOnServer:null}:null;
  const msgShots=decorateShotsWithPhotoNotes(rawShots,msgPhotoNotes);
  const msgPhotoNotesNode=photoNotesStripNode(msgPhotoNotes,msgShots,msgViewerCtx);
  return {id:m.id,seq:m.seq||null,at:m.createdAt,time:when(m.createdAt),clock:messageDateText(new Date(m.createdAt),'clock'),timeTitle:messageDateText(new Date(m.createdAt),'title'),
    who:mine?'You':who,whoSeat:!mine&&seat?seat.id:null,initials:initialsOf(who),avatar:coordinator?AVATAR:null,own:mine,plainLinks:m.author!=='assistant',role:seat&&seat.job?seat.job:null,verb,
    edited:m.edited?'Edited '+(m.edited.edits===1?'once':m.edited.edits+' times')+', last '+messageDateText(new Date(m.edited.at),'title'):null,
    quote:refLink?{text:refLink.textContent,href:refLink.getAttribute('href')}:null,
    ask:asking?{question:first,node:work,decided:!work.querySelector('[id^="request-approve-"]')}:null,
    task:isTask?{title:first,kicker:'Task',state:state?state.textContent:null,node:(item=>item?ofSteps(h,officeSteps(item)):null)(officeTaskItem(m))}:(!asking&&work?{title:null,kicker:m.kind==='report'?'Report':'Task',state:state?state.textContent:null}:null),
    text:rest||null,quiet:headed,folds:headed&&rest.length>180,open:feedTextOpen.has(m.id),
    shots:msgShots,
    viewerCtx:msgViewerCtx,
    extra:[msgPhotoNotesNode,m.customerFacing&&h('span',{class:'chip customer-facing'},'customer-facing agent'),intakeHandledLine(m),otherMedia(m.attachments).length>0&&h('div',{class:'msg-attachments'},otherMedia(m.attachments).map(a=>mediaView.attachment(a,{key:[S.org.org.id,m.channelId,a.id,a.sha256,'main'].join('|')}))),
      m.reactions&&h('p',{class:'msg-reactions'},m.reactions.map((x)=>h('span',{class:'reaction',title:x.names.join(', ')},x.emoji+' '+x.count)))],
    skills:(Array.isArray(chosen)?chosen:Array.isArray(chosen&&chosen.skills)?chosen.skills:[]).map(x=>x&&x.name).filter(Boolean),
    inTask:Boolean(m.taskId&&m.taskId!==m.id&&!isTask),taskOf:m.taskId||null,
    desktopMirrored,
    canTrack:S.owner===true&&m.kind==='message'&&!m.intake&&!asking,
    tracked:isMessageTracked(m),
    tracking:trackingMessageIds.has(m.id),
    receipt:r&&!sent?{label:r.label,state:r.state,detail:r.detail}:null,delivery:sent,...messageDetailsSplit(m,false),canReply:S.owner!==false,isNew:fresh,m};
}
function officeRows(channel,ordered,byId,page,notes,kind,receiptFor,chat=null){
  const on={reply:p=>startReply(p.m),track:p=>trackMessageCommitment(p.m,channel),openThread:p=>go(chatHref(channel.id,p.id)),openTask:p=>openConversationTask({id:p.inTask&&p.taskOf?p.taskOf:p.id,channelId:channel.id}),
    toggleText:p=>{if(feedTextOpen.has(p.id))feedTextOpen.delete(p.id);else feedTextOpen.add(p.id);render();},who:agentWho};
  const after=(m)=>[notes.has(m.id)&&renderNote(notes.get(m.id)),page?.caughtUp?.floorSeq===m.seq?staffmorCaughtUp({confirmed:true,boundaryKey:readingScope(channel.id)+':'+page.caughtUp.through,key:'caught-up:'+channel.id}):null];
  const first=!officeSeen.has(channel.id),seen=officeSeen.get(channel.id)||new Set();officeSeen.set(channel.id,seen);
  const fresh=m=>{const is=!first&&!seen.has(m.id);seen.add(m.id);return is;};
  if(kind==='all'){const day=iso=>new Date(iso).toDateString(),plain=x=>x&&x.kind==='message';
    const items=[...(S.overview?.needsOwner||[]),...(S.overview?.inProgress||[]),...(S.overview?.results||[])];
    const taskById=new Map(items.map(x=>[x.id,x])),askById=new Map((S.overview?.needsOwner||[]).filter(x=>x.request?.id).map(x=>[x.request.id,x]));
    const sigHash = (str) => {
      let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
      for (let k = 0; k < str.length; k++) {
        const c = str.charCodeAt(k);
        h1 = Math.imul(h1 ^ c, 0x01000193);
        h2 = Math.imul(h2 ^ (c + k), 0x85ebca6b);
      }
      return str.length + ':' + (h1 >>> 0).toString(36) + ':' + (h2 >>> 0).toString(36);
    };
    const pulseReasonsSig=typeof workPulseState!=='undefined'&&workPulseState&&workPulseState.orgId===S.org?.org?.id?(workPulseState.data?.commsHealth?.seatReasons||null):null;
    const context=sigHash(JSON.stringify([S.owner,ownerMemberId(),S.org.seats?.map(x=>[x.id,x.name,x.job,x.platform,x.enabled]),S.org.members?.map(x=>[x.id,x.name,x.role]),new Date().toDateString(),pulseReasonsSig]));
    const approvals=chatApprovalItems(channel,ordered,page);
    const ts=x=>{const t=Date.parse(x._ownerApproval?(x.item.createdAt||x.item.clearedAt):x.m.createdAt);return Number.isFinite(t)?t:0;};
    const timeline=[...ordered.map((m,idx)=>({_msg:true,m,idx})),...approvals.map((a,idx)=>({...a,idx:ordered.length+idx}))].sort((a,b)=>ts(a)-ts(b)||a.idx-b.idx);
    let lastMsg=null;
    return timeline.map((entry,i)=>{
      const prevEntry=timeline[i-1],prev=prevEntry?(prevEntry._ownerApproval?prevEntry.item:prevEntry.m):null;
      const prevAt=prev?(prevEntry._ownerApproval?(prev.createdAt||prev.clearedAt):prev.createdAt):null;
      if(entry._ownerApproval){
        const ap=entry.item,apAt=ap.createdAt||ap.clearedAt;
        const newDay=!prev||day(prevAt)!==day(apAt);
        const signature=chat&&sigHash(JSON.stringify([context,'owner-approval',ap,newDay,S.conn,ownerAskBusy.has(ap.id),typeof ownerRevise!=='undefined'&&ownerRevise.open===ap.id?[ownerRevise.text,ownerRevise.error]:null]));
        const cached=chat?.previous?.__chatRows?.get(ap.id);
        if(cached?.signature===signature){chat.next.set(ap.id,cached);return cached.nodes;}
        const nodes=[newDay?ofDay(h,day(apAt)===new Date().toDateString()?'Today':messageDateText(new Date(apAt),'day')):null,
          ofLine(h,ownerItemChatPost(ap),on,{same:false})].flat(Infinity).filter(x=>x instanceof Node);
        chat?.next.set(ap.id,{signature,nodes});return nodes;
      }
      const m=entry.m,prevMsg=lastMsg;lastMsg=m;
      const same=Boolean(plain(m)&&prevEntry&&!prevEntry._ownerApproval&&plain(prev)&&speakerOf(prev)===speakerOf(m)&&ownRow(prev)===ownRow(m)&&Math.abs(Date.parse(m.createdAt)-Date.parse(prev.createdAt))<300000);
      const newDay=!prev||day(prevAt)!==day(m.createdAt),task=taskById.get(m.id),ask=askById.get(m.id),item=ask||task;
      const gap=historyGapCursor(page?.coverage,prevMsg,m);
      const signature=chat&&sigHash(JSON.stringify([context,m,prevMsg?.id,prevMsg?.kind,prevMsg?.createdAt,prevEntry?._ownerApproval?prev.id:null,speakerOf(prevMsg||m),ownRow(prevMsg||m),same,newDay,receiptFor===m.id,
        byId.get(m.replyTo),m.replyTo?resolveReplyTarget(m,{byId,namesOf:authorNamesOf}):null,taskById.get(m.replyTo),byId.get(m.handoffOf),task,ask,item&&S.answers.get(item.id),item&&currentOwnerAnswer(item),
        ask&&[S.conn,ownerInboxKnown(),feedBusy.has(m.id),requestCorrect.busy,requestCorrect.open===m.id?[requestCorrect.text,requestCorrect.error,requestCorrect.clientId]:null,requestCorrect.sent.get(m.id),
          requestCorrect.sent.has(m.id)&&outboxOf(requestCorrect.sent.get(m.id).channelId).find(x=>x.clientId===requestCorrect.sent.get(m.id).clientId),
          ask.blocker&&blockerActionFlights.has(blockerActionKey(ask.blocker)),ask.blocker&&blockerActionErrors.get(blockerActionKey(ask.blocker))],
        item&&[...(S.answerJournal?.values()||[])].filter(x=>x.itemId===item.id),
        S.handoff?.messageId===m.id?S.handoff:null,S.openDetails.has(m.id),feedTextOpen.has(m.id),notes.get(m.id),
        isMessageTracked(m),trackingMessageIds.has(m.id),
        gap,gap&&page?.loading,gap&&page?.error,gap&&heldSend(channel.id,prevMsg),gap&&heldSend(channel.id,m),
        page?.caughtUp?.floorSeq===m.seq?page.caughtUp:null]));
      const cached=chat?.previous?.__chatRows?.get(m.id);
      if(cached?.signature===signature){chat.next.set(m.id,cached);fresh(m);return cached.nodes;}
      const nodes=[renderHistoryGap(channel.id,page,prevMsg,m),newDay?ofDay(h,day(m.createdAt)===new Date().toDateString()?'Today':messageDateText(new Date(m.createdAt),'day')):null,
        ofLine(h,officePost(m,{byId,prev:prevMsg,receiptFor,fresh:fresh(m)}),on,{same:same&&!newDay}),after(m)].flat(Infinity).filter(x=>x instanceof Node);
      chat?.next.set(m.id,{signature,nodes});return nodes;
    });}
  if(kind==='foryou')forYouClearable.length=0;
  const fyAway=kind==='foryou'&&S.owner===true?forYouAwayOf(channel):null;
  const cleared=(p,m)=>{if(!fyAway)return p;const k=fyAway.mark(m),away=fyAway.gone(k.key,k.rev),needsHim=fyAway.fy.needs.has(m.id);if(!away)forYouClearable.push({kind:needsHim?'hidden':'done',key:k.key,rev:k.rev});return {...p,away,clear:forYouClear(k.key,k.rev,{away,needsHim})};};
  if(fyAway){const needs=fyAway.fy.needs,top=ordered.filter(m=>needs.has(m.id));if(top.length&&top.length<ordered.length)ordered=[...top,...ordered.filter(m=>!needs.has(m.id))];}
  return ordered.map((m,i)=>[renderHistoryGap(channel.id,page,ordered[i-1],m),ofPost(h,cleared(officePost(m,{byId,prev:ordered[i-1],receiptFor,fresh:fresh(m)}),m),on),after(m)]);
}
const forYouKept=new WeakMap();
const taskHeadline=i=>(t=>officeFirstSentence(t)||clipText(t,140))(apTitle(i.title||i.task||i.text));
function forYouWaitingPost(i){
  const rid=i.request?.id||null,id=rid||i.id,who=i.assignee?.name||'Staffmor',seat=i.assignee?.seatId?seatById(i.assignee.seatId):null,at=i.request?.createdAt||i.updatedAt;
  const flat=String(i.request?.text||i.text||i.task||i.title||'').replace(/\s+/g,' ').trim(),sentence=officeFirstSentence(flat),first=sentence||(rid?flat:clipText(flat,140));
  const rest=sentence&&flat.length>sentence.length?flat.slice(sentence.length).trim():!sentence&&!rid&&flat.length>140?flat:'';
  const stream=rid?requestStream(i,{place:'feed'}):null;
  const node=stream?h('div',{class:'feed-work','data-feed-work':id,'data-feed-ask':rid},h('div',{class:'feed-request','data-feed-request':rid},stream)):null;
  const base={id,taskId:i.id,channelId:i.channelId,seq:null,at,time:when(at),timeTitle:new Date(at).toLocaleString(),who,initials:initialsOf(who),avatar:i.assignee?.staffmor?AVATAR:null,own:false,role:seat?.job||null,
    text:rest||null,quiet:true,folds:rest.length>180,open:feedTextOpen.has(id),canReply:false,details:null,shots:shotsOf(i.request?.attachments)};
  return node?{...base,ask:{question:first,node,decided:!node.querySelector('[id^="request-approve-"]')}}:{...base,task:{kicker:'Waiting on you',title:first||taskHeadline(i),state:null,node:null}};
}
function forYouNews(){
  const visit=S.route,kept=forYouKept.get(visit)||new Map();forYouKept.set(visit,kept);
  const key=i=>i.id+'|'+i.updatedAt,results=(S.overview.results||[]).filter(i=>i&&!i.archived&&!i.dismissed&&(i.state==='done'||i.state==='failed'));
  const tell=[];
  for(const i of results)if(shippedUnseen(i)){kept.set(i.id,i);if(!document.hidden&&!shippedTold.has(key(i)))tell.push(i);}
  if(tell.length){tell.forEach(i=>shippedTold.add(key(i)));
    api('POST','/api/orgs/'+encodeURIComponent(S.org.org.id)+'/seen',{items:tell.map(i=>i.id)}).catch(()=>tell.forEach(i=>shippedTold.delete(key(i))));}
  const now=new Map(results.map(i=>[i.id,i])),ended=[...kept.keys()].map(id=>now.get(id)||kept.get(id)).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  const head=(i,id,at)=>{const who=i.assignee?.name||'Staffmor',seat=i.assignee?.seatId?seatById(i.assignee.seatId):null;
    return {id,taskId:i.id,channelId:i.channelId,seq:null,at,time:when(at),timeTitle:new Date(at).toLocaleString(),who,initials:initialsOf(who),avatar:i.assignee?.staffmor?AVATAR:null,own:false,role:seat?.job||null,quiet:true,canReply:false,details:null};};
  const quiet=(S.overview.inProgress||[]).filter(i=>i&&!i.archived&&taskQuietSince(i)&&!ownerLastWord(i));
  const late=(S.overview.inProgress||[]).filter(i=>i&&!i.archived&&!i.dismissed&&(r=>r&&r.status!=='healthy')(taskRoutine(i)));
  return [
    ...ended.map(i=>{const failed=i.state==='failed',report=String((failed&&i.reportedBy==='owner'?i.detail:i.lastReport?.text)||'').trim(),id='news-'+i.id;
      return {...head(i,id,i.updatedAt),task:{kicker:failed?'Could not finish':'Finished',title:taskHeadline(i),state:null,node:null},text:report||null,folds:report.length>220,open:feedTextOpen.has(id),shots:shotsOf(i.lastReport?.attachments)};}),
    ...quiet.map(i=>{const since=taskQuietSince(i),id='quiet-'+i.id;
      return {...head(i,id,since||i.updatedAt),task:{kicker:'Gone quiet',title:taskHeadline(i),state:null,node:taskTurn(i)},text:null,folds:false,open:false};}),
    ...late.map(i=>{const r=taskRoutine(i),overdue=r.status==='late',id='routine-'+i.id,at=(overdue?r.dueAt:r.lastAt)||i.updatedAt;
      const text=overdue?'Due '+routineClock(r.dueAt)+'. '+(r.lastAt?'Last run '+routineClock(r.lastAt)+'.':'No run reported yet.'):clipText(projectText(r.failedWhy)||r.failedWhy,220);
      return {...head(i,id,at),task:{kicker:overdue?'Routine late':'Routine failed',title:taskHeadline(i),state:null,node:null},text,folds:false,open:false};}),
  ];
}
const COULD_ASK='Look at what the team has finished and what is still open, and propose the three most valuable things we could do next. Give each as a result I would see, who would do it, and what would prove it is done.';
let personalHubUI=null;
const dmProposals={orgId:null,items:[],at:0,inflight:false,busyIds:new Set()};
function isPersonalSeatDm(channel){
  if(S.owner!==true||!channel||channel.kind!=='direct'||!channel.seatId||channel.staffmor)return false;
  const dom=wpIndex().seats.get(channel.seatId);
  return dom==='personal'||dom==='both';
}
async function loadDmProposals(force=false){
  const orgId=S.org?.org?.id;
  if(S.owner!==true||!orgId||dmProposals.inflight)return;
  if(!force&&dmProposals.orgId===orgId&&Date.now()-dmProposals.at<15000)return;
  dmProposals.inflight=true;
  try{
    const res=await api('GET',orgPath()+'/personal-hub/proposals?status=pending');
    if(S.org?.org?.id!==orgId)return;
    dmProposals.orgId=orgId;
    dmProposals.items=Array.isArray(res?.proposals)?res.proposals:[];
    dmProposals.at=Date.now();
    render();
  }catch{
    if(S.org?.org?.id===orgId){dmProposals.orgId=orgId;dmProposals.at=Date.now();}
  }finally{dmProposals.inflight=false;}
}
function invalidateDmProposals(){
  dmProposals.at=0;
  if(S.route.view==='channel'&&isPersonalSeatDm(channelById(S.route.channelId)))void loadDmProposals(true);
}
function dmProposalCountsText(p){
  const c=p?.counts||{},items=Array.isArray(p?.payload?.items)?p.payload.items:[];
  const meals=items.filter(x=>x&&x.section==='meals').length;
  const otherItems=Math.max(0,(c.items||0)-meals);
  const parts=[];
  if(c.staples)parts.push(c.staples+(c.staples===1?' grocery':' groceries'));
  if(meals)parts.push(meals+(meals===1?' meal':' meals'));
  if(otherItems)parts.push(otherItems+(otherItems===1?' item':' items'));
  if(c.workouts)parts.push(c.workouts+(c.workouts===1?' workout':' workouts'));
  if(c.metrics)parts.push(c.metrics+(c.metrics===1?' metric':' metrics'));
  if(c.hasNutrition)parts.push('nutrition targets');
  const countsStr=parts.join(' · ');
  const sum=String(p?.summary||'').trim();
  if(sum&&countsStr)return sum+' · '+countsStr;
  return sum||countsStr||'Ready to apply to Personal Hub';
}
async function resolveDmProposal(p,action){
  if(!p?.id||dmProposals.busyIds.has(p.id)||!S.org?.org?.id)return;
  dmProposals.busyIds.add(p.id);
  render();
  try{
    await api('POST',orgPath()+'/personal-hub/proposals/'+encodeURIComponent(p.id)+'/'+(action==='apply'?'apply':'dismiss'),{});
    dmProposals.items=dmProposals.items.filter(x=>x&&x.id!==p.id);
    dmProposals.at=Date.now();
    if(personalHubUI&&typeof personalHubUI.onLive==='function')personalHubUI.onLive();
    toast(action==='apply'?'Applied to Personal Hub':'Proposal dismissed');
  }catch(err){
    toast(err?.message||(action==='apply'?'Could not apply proposal':'Could not dismiss proposal'),{kind:'error'});
  }finally{
    dmProposals.busyIds.delete(p.id);
    render();
  }
}
function dmProposalBar(channel,taskId){
  if(taskId||S.route.threadId||!isPersonalSeatDm(channel))return null;
  const orgId=S.org?.org?.id;
  if(!orgId)return null;
  if(dmProposals.orgId!==orgId||Date.now()-dmProposals.at>15000)void loadDmProposals(false);
  if(dmProposals.orgId!==orgId)return null;
  const list=dmProposals.items.filter(p=>p&&p.status==='pending'&&(p.sourceSeatId===channel.seatId||p.channelId===channel.id));
  if(!list.length)return null;
  const seat=seatById(channel.seatId);
  const fallbackName=seat?.name||channel.name||'Agent';
  const stateKey=list.map(p=>p.id+':'+(dmProposals.busyIds.has(p.id)?'1':'0')).join(',');
  return h('section',{class:'ph-dm-proposals',id:'dm-proposal-bar-'+channel.id,'data-dm-proposal-state':stateKey,'aria-label':'Proposed Personal Hub updates'},
    list.map(p=>{
      const who=p.sourceSeatName||fallbackName;
      const busy=dmProposals.busyIds.has(p.id);
      const hue=typeof seatHueOf==='function'?seatHueOf(who):null;
      return h('div',{class:'ph-proposal-bar ph-dm-proposal-bar','data-proposal-id':p.id},
        h('div',{class:'ph-proposal-body'},
          h('span',{class:'ph-ag-dot','data-seat-hue':hue,'aria-hidden':'true'},initialsOf(who)),
          h('div',{class:'ph-proposal-copy'},
            h('p',{class:'ph-proposal-title'},h('strong',null,who+' proposed: '),p.title),
            h('p',{class:'ph-proposal-sub'},dmProposalCountsText(p)))),
        h('div',{class:'ph-proposal-acts'},
          h('button',{type:'button',class:'ph-btn-apply',disabled:busy||null,onclick:()=>void resolveDmProposal(p,'apply')},busy?'Applying…':'Apply to Hub'),
          h('button',{type:'button',class:'ph-text-act is-muted',disabled:busy||null,onclick:()=>void resolveDmProposal(p,'dismiss')},'No action')));
    }));
}
function forYouCould(channel){
  if(S.owner!==true)return null;
  const can=S.conn==='ok',blank=t=>/\[[^\]]+\]/.test(t);
  const send=text=>{queueSend(channel.id,{clientId:newKey(),attachments:[],addressed:true,recipients:[{kind:'staffmor'}],uploadChannelId:channel.id,conversationId:channel.id,text,target:'',replyTo:null,about:null,state:'sending',error:null,at:new Date().toISOString()});render();};
  const fill=text=>{const d=draftFor(channel.id);d.text=text;d.error=null;saveDrafts();if(personalOffice(channel)&&roomFilterFor(channel.id).kind!=='all')setRoomFilter(channel.id,{kind:'all'});else render();
    setTimeout(()=>{const box=[...document.querySelectorAll('textarea.office-composer-input')].find(x=>x.dataset.skillChannel===channel.id&&x.dataset.skillSlot==='main')||document.querySelector('.office-main textarea.office-composer-input');
      if(!box)return;focusText(box);const a=box.value.indexOf('['),b=box.value.indexOf(']',a);if(a>=0&&b>a)box.setSelectionRange(a,b+1);
      box.scrollTop=0;},0);};
  if(personalOffice(channel)){
    const getPersonalAgents=()=>{
      const list=projectTeam(enabledSeats(),wpIndex(),'personal').map(s=>({
        id:s.id,
        name:s.name,
        job:s.job||'',
        hasDm:Boolean((S.org?.channels||[]).some(c=>c.kind==='direct'&&c.seatId===s.id)),
      }));
      const score=a=>(/assistant|personal|chief|lead|planner/i.test(a.job)?2:0)+(a.hasDm?1:0);
      return list.sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));
    };
    const askPersonalAgent=async({seat,prompt})=>{
      const base=orgPath();
      if(seat&&seat.id){
        let dm=(S.org?.channels||[]).find(c=>c.kind==='direct'&&c.seatId===seat.id);
        if(!dm){
          const opened=await api('POST',base+'/directs',{seatId:seat.id});
          dm=opened?.channel||null;
          await refreshOrg();
          S.chats=await api('GET',base+'/chats').catch(()=>S.chats);
        }
        if(!dm?.id)throw new Error('Could not open conversation with '+seat.name+'.');
        const sent=await api('POST',base+'/channels/'+encodeURIComponent(dm.id)+'/messages',{text:prompt,clientId:newKey()});
        return {channelId:dm.id,messageId:sent?.message?.id||sent?.id||null,href:chatHref(dm.id),seatId:seat.id,seatName:seat.name};
      }
      const sent=await api('POST',base+'/channels/'+encodeURIComponent(channel.id)+'/messages',{text:'@Staffmor '+prompt,clientId:newKey()});
      return {channelId:channel.id,messageId:sent?.message?.id||sent?.id||null,href:chatHref(channel.id),seatId:null,seatName:'Staffmor'};
    };
    const getAllCodingAgents=()=>{
      const list=enabledSeats().filter(s=>s.runtime!=='simulator').map(s=>({
        id:s.id,
        name:s.name,
        job:s.job||'',
        platform:s.platform||'',
        domain:s.domain||'work',
      }));
      const score=a=>(a.domain==='personal'?3:0)+(/claude|chatgpt/i.test(a.platform)?2:1);
      return list.sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));
    };
    if(!personalHubUI)personalHubUI=createPersonalHubUI({h,api,orgPath,getOrgId:()=>S.org?.org?.id||null,render,toast:(msg,opts)=>toast(msg,opts),fillDraft:fill,openSkillsLibrary:ev=>openSkillsLibrary(ev),getAgents:getPersonalAgents,getAllCodingAgents,askAgent:askPersonalAgent,openChatHref:href=>{if(href)go(href);}});
    return personalHubUI.render(channel);
  }

  if (S.org) teamWork.open(S.org.org.id);
  if (S.org && (workPulseState.orgId !== S.org.org.id || Date.now() - workPulseState.at > 15000)) void loadWorkPulse(false);
  loadShippedLines();

  const nowMs=Date.now();
  const cleanWorkLine=(raw)=>{
    let s=String(raw||'').replace(/^\[(?:Automatic|Mirrored from desktop[^\]]*)\]\s*/i,'').replace(/^(?:@[A-Za-z0-9_-]+\s+)+/,'').replace(/\s+/g,' ').trim();
    if(!s||/^(working|working now|active|busy|live|online|running|awaiting work|in progress|replied|picked up|on it\.?)$/i.test(s))return '';
    return clipText(s,110);
  };
  const fmtSince=(val)=>{
    if(val==null)return null;
    const ms=typeof val==='number'?val:(nowMs-Date.parse(String(val)));
    if(!Number.isFinite(ms)||ms<0)return null;
    const min=Math.floor(ms/60000);
    if(min<1)return 'Just now';
    if(min<60)return min+'m';
    const hr=Math.floor(min/60),rem=min%60;
    return rem?hr+'h '+rem+'m':hr+'h';
  };
  const parseShipTag=(raw)=>{
    const text=String(raw||'').replace(/\s+/g,' ').trim();
    const m=text.match(/\b((?:nfl|nba|mlb|nhl|staffmor|office|bridge)\s+v\d[\w.-]*|v\d+\.\d+[\w.-]*)\b/i);
    if(!m)return {chip:null,norm:null,body:text,bare:false};
    const token=m[1];
    const norm=token.toLowerCase().replace(/\s+/g,' ');
    const chip=token.replace(/^(nfl|nba|mlb|nhl)\b/i,x=>x.toUpperCase()).replace(/^(staffmor|office|bridge)\b/i,x=>x.charAt(0).toUpperCase()+x.slice(1).toLowerCase());
    const stripped=text.replace(new RegExp('^\\s*'+token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*[:\\-–—]?\\s*','i'),'').trim();
    const withoutAny=text.replace(new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i'),'').replace(/[:\-–—.,;!?()\s]+/g,'').trim();
    const bare=!withoutAny;
    const body=stripped?(stripped.charAt(0).toUpperCase()+stripped.slice(1)):text;
    return {chip,norm,body,bare};
  };

  const seats=enabledSeats();
  const seatByIdMap=new Map(seats.map(s=>[s.id,s]));
  const chatsAll=S.chatsOrg===S.org?.org?.id?chatRows():[];
  const dmPreviewBySeat=new Map();
  for(const row of chatsAll){
    if(!row||!row.seatId||!row.last||typeof row.last.text!=='string')continue;
    const ts=Date.parse(row.last.at||'');
    if(Number.isFinite(ts)&&nowMs-ts>12*3600e3)continue;
    const line=cleanWorkLine(row.last.text);
    if(line&&!dmPreviewBySeat.has(row.seatId))dmPreviewBySeat.set(row.seatId,line);
  }
  const activeTaskBySeat=new Map();
  for(const t of (S.overview?.inProgress||[])){
    if(!t||t.archived||!t.assignee?.seatId)continue;
    const ts=Date.parse(t.updatedAt||t.createdAt||'');
    if(Number.isFinite(ts)&&nowMs-ts>24*3600e3)continue;
    const line=cleanWorkLine(taskHeadline(t));
    if(line&&!activeTaskBySeat.has(t.assignee.seatId))activeTaskBySeat.set(t.assignee.seatId,{line,task:t});
  }

  const workingNow=[];
  const seenWork=new Set();
  const workingSeatIds=new Set();
  const teamProjection=teamWork.get().data;
  const projAgents=Array.isArray(teamProjection?.agents)?teamProjection.agents:[];
  const pulseItems=(workPulseState.orgId===S.org?.org?.id && Array.isArray(workPulseState.data?.items)) ? workPulseState.data.items : [];
  const openCommitments=pulseItems.filter(it=>it&&it.kind==='watch'&&it.source==='owner-auto'&&it.status!=='completed');
  const openCommitRunningSeatIds=new Set(openCommitments.filter(it=>it.ownerSeatId&&['running','working','active','live'].includes(String(it.status||'').toLowerCase())).map(it=>it.ownerSeatId));

  for(const it of pulseItems){
    if(!it || !['running','working','active','live','woken','escalated'].includes(String(it.status||'').toLowerCase()))continue;
    if(it.kind==='watch'&&it.source==='owner-auto'){
      if(it.ownerSeatId&&['running','working','active','live'].includes(String(it.status||'').toLowerCase()))workingSeatIds.add(it.ownerSeatId);
      continue;
    }
    const key='pulse:'+(it.id||it.title);
    if(seenWork.has(key))continue;
    const line=cleanWorkLine(it.title)||cleanWorkLine(it.latestLine)||'Active run';
    seenWork.add(key);
    const ownerName=it.ownerName||'Team';
    if(it.ownerSeatId){seenWork.add('seat:'+it.ownerSeatId);workingSeatIds.add(it.ownerSeatId);}
    const act=it.ownerSeatId?activityFor(it.ownerSeatId):null;
    const since=it.job?.ranMs!=null?fmtSince(it.job.ranMs):(act?.startedAt?fmtSince(act.startedAt):null);
    const dm=it.ownerSeatId?S.org?.channels?.find(c=>c.kind==='direct'&&c.seatId===it.ownerSeatId):null;
    workingNow.push({
      key,
      seatId:it.ownerSeatId||null,
      warmChannelId:it.channelId||dm?.id||null,
      who:ownerName,
      line,
      since,
      onclick:()=>it.channelId?go(chatHref(it.channelId,it.threadId||null)):(dm?go(chatHref(dm.id)):openClis()),
    });
  }
  for(const ag of projAgents){
    if(!ag||ag.state!=='working'||!ag.seatId||seenWork.has('seat:'+ag.seatId)||openCommitRunningSeatIds.has(ag.seatId))continue;
    const seat=seatByIdMap.get(ag.seatId);
    if(!seat)continue;
    seenWork.add('seat:'+ag.seatId);
    workingSeatIds.add(ag.seatId);
    const act=activityFor(ag.seatId);
    const taskHit=activeTaskBySeat.get(ag.seatId);
    const line=cleanWorkLine(ag.workSummary)||cleanWorkLine(ag.task?.stepLine||ag.task?.taskTitle||ag.task?.title)||cleanWorkLine(ag.doing)||taskHit?.line||dmPreviewBySeat.get(ag.seatId)||'Active turn';
    const since=fmtSince(ag.startedAt||act?.startedAt||ag.task?.since||null);
    const dm=S.org?.channels?.find(c=>c.kind==='direct'&&c.seatId===ag.seatId);
    workingNow.push({
      key:'seat:'+ag.seatId,
      seatId:ag.seatId,
      warmChannelId:dm?.id||null,
      who:seat.name,
      line,
      since,
      onclick:()=>go(dm?chatHref(dm.id):homeHref()+'/direct/'+encodeURIComponent(ag.seatId)),
    });
  }
  for(const s of seats){
    if(seenWork.has('seat:'+s.id)||openCommitRunningSeatIds.has(s.id))continue;
    const act=activityFor(s.id);
    if(act.state==='working'){
      const taskHit=activeTaskBySeat.get(s.id);
      const line=taskHit?.line||cleanWorkLine(act.label)||dmPreviewBySeat.get(s.id)||'Active turn';
      seenWork.add('seat:'+s.id);
      workingSeatIds.add(s.id);
      const dm=S.org?.channels?.find(c=>c.kind==='direct'&&c.seatId===s.id);
      workingNow.push({
        key:'seat:'+s.id,
        seatId:s.id,
        warmChannelId:dm?.id||null,
        who:s.name,
        line,
        since:act.startedAt?fmtSince(act.startedAt):null,
        onclick:()=>go(dm?chatHref(dm.id):homeHref()+'/direct/'+encodeURIComponent(s.id)),
      });
    }
  }
  const commsHealth = workPulseState.orgId === S.org?.org?.id ? (workPulseState.data?.commsHealth || null) : null;
  const commsIssues = commsHealth && Array.isArray(commsHealth.issues) ? commsHealth.issues : [];
  const blockedSeatIds = new Set(Array.isArray(commsHealth?.blockedSeatIds) ? commsHealth.blockedSeatIds : []);
  const freeSeats=seats.filter(s=>!workingSeatIds.has(s.id)&&!blockedSeatIds.has(s.id));

  const shipTs=x=>{const t=Date.parse(x&&x.updatedAt);return Number.isFinite(t)?t:-Infinity;};
  const shipLines=shippedLineItems().map(m=>{
    const said=(t=>t.charAt(0).toUpperCase()+t.slice(1))(String(m.text||'').replace(/^\s*Shipped\s*:\s*/i,'').trim());
    const title=officeFirstSentence(said.replace(/\s+/g,' '))||clipText(said.replace(/\s+/g,' '),120);
    return {id:'shipped-'+m.id,who:speakerOf(m)||'Release',line:title,updatedAt:m.createdAt,source:'line',onclick:()=>goBottomFeed('shipped')};
  });
  const shipTasks=shippedItems().map(i=>{
    const who=(i.assignee&&i.assignee.name)||'Staffmor';
    const raw=String(i.title||i.task||i.text||'').replace(/\s+/g,' ').trim();
    const title=i.source==='approve'?(raw||'Approved ask'):(officeFirstSentence(raw)||clipText(raw,120));
    return {
      id:i.id,
      who,
      line:title,
      updatedAt:i.updatedAt||i.createdAt,
      source:i.source||'task',
      onclick:()=>goBottomFeed('shipped'),
    };
  });
  const cleanShipMd=(raw)=>{
    let s=String(raw||'');
    s=s.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
      .replace(/\*\*([^*]+)\*\*/g,'$1')
      .replace(/__([^_]+)__/g,'$1')
      .replace(/`([^`]+)`/g,'$1')
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:!?)]|$)/g,'$1$2')
      .replace(/\*\*/g,'')
      .replace(/^\s*(?:#{1,6}\s+|>\s+|[-*•–—]\s+|\d+[.)]\s+)+/,'')
      .replace(/\s+/g,' ')
      .replace(/\.+$/,'')
      .trim();
    const cm=s.match(/^content\s+([a-z0-9-]+?)(?:-\d{8})?$/i);
    if(cm){
      const topic=cm[1].replace(/-/g,' ').replace(/\b(nba|nfl|mlb|nhl|dfs|seo)\b/ig,x=>x.toUpperCase());
      s=topic.charAt(0).toUpperCase()+topic.slice(1)+' content published';
    }
    return s;
  };
  const shipPulse=(workPulseState.orgId===S.org?.org?.id&&Array.isArray(workPulseState.data?.shippedTodayItems)?workPulseState.data.shippedTodayItems:[]).map(it=>{
    const raw=String(it.title||'').replace(/^\s*Shipped\s*:\s*/i,'').replace(/\s+/g,' ').trim();
    const title=officeFirstSentence(raw)||clipText(raw,120)||'Shipped item';
    return {
      id:'pulse-ship-'+(it.messageId||it.id),
      who:it.who||'Team',
      line:title,
      updatedAt:it.at,
      source:it.source||'pulse',
      onclick:()=>goBottomFeed('shipped'),
    };
  });
  const shippedRaw=[...shipTasks,...shipLines,...shipPulse].sort((x,y)=>shipTs(y)-shipTs(x)||((y.source==='approve'?1:0)-(x.source==='approve'?1:0)));
  const richTagTimes=new Map();
  const parsedShipped=[];
  const seenShipId=new Set();
  for(const r of shippedRaw){
    if(!r.id||seenShipId.has(r.id))continue;
    seenShipId.add(r.id);
    const p=parseShipTag(cleanShipMd(r.line));
    const ts=shipTs(r);
    if(p.norm&&!p.bare){
      const arr=richTagTimes.get(p.norm)||[];
      arr.push(ts);
      richTagTimes.set(p.norm,arr);
    }
    parsedShipped.push({...r,chip:p.chip,norm:p.norm,body:p.body,bare:p.bare,ts});
  }
  const cleanShipBody=(raw)=>cleanShipMd(raw);
  const hasRichShipped=parsedShipped.some(r=>!r.bare);
  const shippedClean=[];
  const seenBareTag=new Set();
  const seenShipKey=new Set();
  for(const r of parsedShipped){
    if(r.bare&&r.norm){
      if(hasRichShipped)continue;
      const richHits=richTagTimes.get(r.norm)||[];
      if(richHits.some(t=>Math.abs(t-r.ts)<=24*3600e3))continue;
      if(seenBareTag.has(r.norm))continue;
      seenBareTag.add(r.norm);
    }
    const cleanBody=cleanShipBody(r.body);
    const body=cleanBody||r.body;
    const dupKey=(r.chip||'')+'|'+body.toLowerCase();
    if(seenShipKey.has(dupKey))continue;
    seenShipKey.add(dupKey);
    shippedClean.push({...r,body});
  }
  const todayStart=new Date();todayStart.setHours(0,0,0,0);
  const todayMs=todayStart.getTime();
  const shippedTodayList=shippedClean.filter(r=>r.ts>=todayMs);
  const pulseShippedToday=Number(workPulseState.data?.counts?.shippedToday)||0;
  const shippedTodayCount=Math.max(shippedTodayList.length,pulseShippedToday,workPulseState.data?.counts?.completedRecent||0);
  const shippedShown=shippedClean.slice(0,6);

  const commitAttention=openCommitments.filter(it=>it.status==='escalated'||it.status==='blocked'||it.status==='woken').length;
  const isBrandNew=workingNow.length===0&&openCommitments.length===0&&shippedShown.length===0&&commsIssues.length===0&&((S.messages.get(channel.id)||[]).length<3);
  if(isBrandNew){
    return h('div',{class:'of-home-wrap'},
      h('section',{class:'of-home','aria-label':'Office home'},
        h('header',{class:'of-home-state'},h('h2',{class:'of-home-headline'},'For You')),
        h('p',{class:'of-home-idle'},'Everything is quiet. Send a message below or open an agent from the Team list.')));
  }

  const needs=roomNeeds(channel);
  const freeLabel=(()=>{
    if(!freeSeats.length)return '';
    const names=freeSeats.slice(0,3).map(s=>s.name);
    if(freeSeats.length===1)return names[0]+' is free';
    if(freeSeats.length===2)return names[0]+' and '+names[1]+' are free';
    if(freeSeats.length===3)return names[0]+', '+names[1]+' and '+names[2]+' are free';
    return names[0]+', '+names[1]+' and '+(freeSeats.length-2)+' more are free';
  })();
  const markPulseDone=async(id)=>{
    try{
      await api('POST',orgPath()+'/work-watches/'+encodeURIComponent(id)+'/advance',{status:'completed'});
      if(typeof toast==='function')toast('Marked done.');
      void loadWorkPulse(true);
    }catch(e){
      if(typeof toast==='function')toast(e?.message||'Could not mark done.',{kind:'concern'});
    }
  };
  const nudgeCommitment=async(it)=>{
    if(!it||!it.id||workPulseState.nudgingIds.has(it.id))return;
    workPulseState.nudgingIds.add(it.id);
    render();
    try{
      const out=await api('POST',orgPath()+'/work-watches/'+encodeURIComponent(it.id)+'/nudge',{});
      const who=Array.isArray(out?.nudgedNames)&&out.nudgedNames.length?out.nudgedNames.join(' & '):(it.ownerDisplay||it.ownerName||'team');
      if(typeof toast==='function')toast('Nudged '+who+'.',{kind:'success'});
      await loadWorkPulse(true);
    }catch(e){
      if(typeof toast==='function')toast(e?.message||'Could not nudge right now.',{kind:'concern'});
    }finally{
      workPulseState.nudgingIds.delete(it.id);
      render();
    }
  };
  const scrollToCommitments=()=>{document.getElementById('of-home-commitments')?.scrollIntoView({behavior:'smooth',block:'start'});};
  const scrollToActive=()=>{document.getElementById('of-home-active')?.scrollIntoView({behavior:'smooth',block:'start'});};
  const toggleComms=()=>{workPulseState.commsOpen=!workPulseState.commsOpen;render();};
  const claudeOfflineIssue=commsIssues.find(i=>i&&i.code==='CLAUDE_DESKTOP_OFFLINE')||null;
  const wakeClaudeDesktop=async(seatId='all')=>{
    if(workPulseState.waking)return;
    workPulseState.waking=true;
    render();
    try{
      const out=await api('POST',orgPath()+'/comms-health/wake',{seatId});
      toast(out?.message||'Opened Claude Desktop.',{kind:out?.ok===false?'concern':'success'});
      await loadWorkPulse(true);
    }catch(e){
      toast(e?.message||'Could not open Claude Desktop.',{kind:'concern'});
    }finally{
      workPulseState.waking=false;
      render();
    }
  };
  const commsHasError=commsIssues.some(i=>i&&i.severity==='error');
  const commsSummary=commsIssues.length
    ? commsIssues.slice(0,2).map(i=>i&&i.summary).filter(Boolean).join(' · ')+(commsIssues.length>2?' · +'+(commsIssues.length-2)+' more':'')
    : '';
  const openFreeAgents=()=>{
    const rail=window.innerWidth>=1120?document.querySelector('.owner-main-columns > .of-rail, .conversation > .of-rail'):null;
    if(rail&&rail.getBoundingClientRect().width>40){
      rail.scrollIntoView({behavior:'smooth',block:'nearest'});
      const focusable=rail.querySelector('.of-rail-find, .of-agent-open');
      if(focusable)focusable.focus({preventScroll:true});
      return;
    }
    openTeam();
  };

  const heroTitle=needs>0?'Overview':'For You';
  const shownCommitments=workPulseState.showAllCommits?openCommitments:openCommitments.slice(0,8);
  const commitSummary=(()=>{
    const blk=openCommitments.filter(it=>it.status==='blocked').length;
    const esc=openCommitments.filter(it=>it.status==='escalated').length;
    const parts=[];
    if(esc)parts.push(esc+' escalated');
    if(blk)parts.push(blk+' blocked');
    if(!parts.length)parts.push('Tracked until shipped');
    return parts.join(' · ');
  })();

  return h('div',{class:'of-home-wrap'},
    h('section',{class:'of-home'+(needs>0?' has-needs':''),'aria-label':'Office home'},
      h('header',{class:'of-home-state'},
        h('h2',{class:'of-home-headline'},heroTitle),
        h('div',{class:'of-home-tally'},
          openCommitments.length
            ? h('button',{type:'button',class:'of-home-stat'+(commitAttention?' is-warn':''),onclick:scrollToCommitments,title:'Jump to open requests'},
                commitAttention?h('i',{class:'of-home-dot is-warn','aria-hidden':'true'}):null,
                h('b',null,openCommitments.length.toLocaleString()),
                h('small',null,openCommitments.length===1?'open request':'open requests'))
            : null,
          h('button',{type:'button',class:'of-home-stat'+(workingNow.length?' is-live':''),title:'Jump to active now',onclick:scrollToActive},
            workingNow.length?h('i',{class:'of-home-dot','aria-hidden':'true'}):null,
            h('b',null,workingNow.length.toLocaleString()),
            h('small',null,'working')),
          h('button',{type:'button',class:'of-home-stat',onclick:()=>goBottomFeed('shipped')},
            h('b',null,(shippedTodayCount||shippedShown.length).toLocaleString()),
            h('small',null,shippedTodayCount>0?'shipped today':'shipped')))),

      openCommitments.length
        ? h('section',{class:'of-home-commits'+(commitAttention?' has-attention':''),id:'of-home-commitments','aria-label':'Your open requests'},
            h('div',{class:'of-home-label'},
              h('span',null,'Your open requests'),
              h('span',{class:'of-commit-sub'},commitSummary)),
            h('div',{class:'of-commit-list'},shownCommitments.map(it=>{
              const href=it.channelId?(it.messageId?chatHref(it.channelId)+'?message='+encodeURIComponent(it.messageId):chatHref(it.channelId)):null;
              const askedAge=fmtSince(it.ageMs!=null?it.ageMs:it.askedAt);
              const nudging=workPulseState.nudgingIds.has(it.id);
              const ownerText=it.ownerDisplay||it.ownerName||'Agent';
              return h('article',{class:'of-commit-row is-'+it.status,key:it.id},
                h('span',{class:'of-commit-dot is-'+it.status,'aria-hidden':'true'}),
                h('div',{class:'of-commit-main'},
                  h('div',{class:'of-commit-top'},
                    h('b',{class:'of-commit-title'},it.title),
                    h('span',{class:'of-commit-pill is-'+it.status},it.statusLabel)),
                  h('div',{class:'of-commit-meta'},
                    h('span',{class:'of-commit-who'},ownerText),
                    askedAge?h('span',{class:'of-commit-age'},' · asked '+askedAge+' ago'):null),
                  it.latestLine?h('p',{class:'of-commit-line'},it.latestLine):null),
                h('div',{class:'of-commit-acts'},
                  it.canNudge?h('button',{type:'button',class:'of-commit-btn is-nudge',disabled:nudging?true:null,onclick:()=>nudgeCommitment(it)},nudging?'Nudging…':'Nudge'):null,
                  href?h('a',{class:'of-commit-btn',href},'Open'):null,
                  it.canMarkDone?h('button',{type:'button',class:'of-commit-btn',onclick:()=>markPulseDone(it.id)},'Done'):null));
            })),
            openCommitments.length>8
              ? h('button',{type:'button',class:'of-commit-more',onclick:()=>{workPulseState.showAllCommits=!workPulseState.showAllCommits;render();}},workPulseState.showAllCommits?'Show fewer':'Show all ('+openCommitments.length+')')
              : null)
        : null,

      h('section',{class:'of-home-now'+(workingNow.length?' is-active':''),id:'of-home-active','aria-label':'Active now'},
        h('div',{class:'of-home-label'},
          h('span',null,'Active now')),
        workingNow.length
          ? h('div',{class:'of-home-agents'},workingNow.slice(0,6).map(w=>
              h('button',{type:'button',class:'of-home-agent',key:w.key,'data-warm-channel':w.warmChannelId||null,onclick:w.onclick},
                h('span',{class:'of-home-av is-live','data-seat-hue':typeof seatHueOf==='function'?seatHueOf(w.who):null,'aria-hidden':'true'},initialsOf(w.who)),
                h('span',{class:'of-home-who'},h('b',null,w.who),h('span',{title:w.line},w.line)),
                w.since?h('span',{class:'of-home-since'},w.since):null)))
          : h('p',{class:'of-home-idle'},openCommitments.length?'No other active runs right now.':'No active runs right now.'),
        freeSeats.length
          ? h('div',{class:'of-home-also'},
              h('button',{type:'button',class:'of-home-free-btn',onclick:openFreeAgents,title:'View available agents'},
                h('span',{class:'of-home-free-stack','aria-hidden':'true'},
                  freeSeats.slice(0,5).map(s=>h('span',{class:'of-home-free-av','data-seat-hue':typeof seatHueOf==='function'?seatHueOf(s.name):null},initialsOf(s.name))),
                  freeSeats.length>5?h('span',{class:'of-home-free-av is-more'},'+'+(freeSeats.length-5)):null),
                h('span',{class:'of-home-free-label'},freeLabel)))
          : null,
        commsIssues.length
          ? h('div',{class:'of-home-comms-alert'+(commsHasError?' is-error':' is-warn')+(workPulseState.commsOpen?' is-open':''),role:'status','aria-live':'polite'},
              h('div',{class:'of-home-comms-bar'},
                h('span',{class:'of-home-comms-dot'+(commsHasError?' is-error':' is-warn'),'aria-hidden':'true'}),
                h('span',{class:'of-home-comms-head'},
                  h('b',null,'Comms alert'),
                  commsSummary?h('span',{class:'of-home-comms-sum'},' · '+commsSummary):null),
                h('div',{class:'of-home-comms-actions'},
                  claudeOfflineIssue?h('button',{type:'button',class:'of-home-comms-wake',disabled:workPulseState.waking?true:null,onclick:()=>wakeClaudeDesktop('all')},workPulseState.waking?'Opening…':'Open Claude Desktop'):null,
                  h('button',{type:'button',class:'of-home-comms-toggle','aria-expanded':workPulseState.commsOpen?'true':'false',onclick:toggleComms},workPulseState.commsOpen?'Hide':'Details'))),
              workPulseState.commsOpen
                ? h('ul',{class:'of-home-comms-list'},commsIssues.map((iss,idx)=>
                    h('li',{class:'of-home-comms-item'+(iss.severity==='error'?' is-error':' is-warn'),key:(iss.code||'issue')+'-'+(iss.seatId||idx)},
                      h('span',{class:'of-home-comms-item-dot'+(iss.severity==='error'?' is-error':' is-warn'),'aria-hidden':'true'}),
                      h('div',{class:'of-home-comms-item-copy'},
                        h('b',null,iss.summary||'Comms issue'),
                        iss.detail?h('span',null,iss.detail):null))))
                : null)
          : null),

      h('section',{class:'of-home-shipped','aria-label':'Shipped today'},
        h('div',{class:'of-home-label'},
          h('span',null,shippedTodayList.length?'Shipped today':'Recently shipped'),
          h('button',{type:'button',class:'of-home-label-act',onclick:()=>goBottomFeed('shipped')},'See all')),
        shippedShown.length
          ? h('ol',{class:'of-home-tl'},shippedShown.map((r,idx)=>
              h('li',{class:idx===0?'is-first':null,key:r.id},
                h('button',{type:'button',class:'of-home-tl-btn',onclick:r.onclick},
                  h('div',{class:'of-home-tl-meta'},
                    r.updatedAt?h('time',{datetime:r.updatedAt},when(r.updatedAt)):null,
                    h('span',{class:'of-home-by'},(r.updatedAt?' · ':'')+(r.who||'Release'))),
                  h('p',null,
                    r.chip?h('span',{class:'of-home-chip'},r.chip):null,
                    r.bare?'Published release':r.body)))))
          : h('p',{class:'of-home-tl-empty'},'Finished work lands here with what changed.'))));
}
const forYouClearable=[];
let forYouQuietOpen=false,forYouUndo=null,forYouBar='away';
const FY_CLEAR_HELP='Nothing is answered or deleted: cleared items stay in chat and reappear if something new happens.';
function forYouQuietGroup(cards){
  const list=cards.filter(Boolean);if(!list.length)return null;
  return h('details',{class:'of-quiet',id:'of-quiet',open:forYouQuietOpen?true:null,ontoggle:e=>{forYouQuietOpen=e.currentTarget.open;}},
    h('summary',{class:'of-quiet-line'},list.length+(list.length===1?' task':' tasks')+' gone quiet'),list);
}
function forYouClearEnd(){
  if(forYouUndo)return h('div',{class:'of-clearall is-undo',id:'of-clearall'},h('button',{type:'button',class:'of-clearall-btn',id:'of-clear-undo',onclick:forYouUndoNow},'Undo'),
    h('p',{class:'of-clearall-help',role:'status'},'Cleared '+forYouUndo.n+(forYouUndo.n===1?' row':' rows')+' from For you.'));
  if(!forYouClearable.length)return null;
  return [h('div',{class:'of-clearall is-fresh is-'+forYouBar,id:'of-clearall'},h('button',{type:'button',class:'of-clearall-btn',id:'of-clearall-btn','aria-describedby':'of-clearall-help',onclick:forYouClearAll},'Clear all'),
    h('p',{class:'of-clearall-help',id:'of-clearall-help'},FY_CLEAR_HELP)),h('div',{class:'of-clearall-end','aria-hidden':'true'})];
}
function forYouClearAll(){
  const list=forYouClearable.slice();if(!list.length)return;
  const v=forYouAway(),prev=[];
  for(const x of list){const k=x.kind==='done'?'done':'hidden';prev.push({k,key:x.key,was:Object.prototype.hasOwnProperty.call(v[k],x.key)?v[k][x.key]:undefined});v[k][x.key]=x.rev;}
  for(const k of ['done','hidden']){const ids=Object.keys(v[k]);for(const id of ids.slice(0,Math.max(0,ids.length-300)))delete v[k][id];}
  forYouAwaySaveLocal(v);forYouUndo={n:list.length,prev};forYouBar='natural';
  render();
  const feed=document.querySelector('.conversation .of-feed');if(feed)feed.scrollTop=0;
  document.getElementById('of-clear-undo')?.focus({preventScroll:true});
}
function forYouUndoNow(){
  const u=forYouUndo;if(!u)return;forYouUndo=null;
  const v=forYouAway();for(const x of u.prev){if(x.was===undefined)delete v[x.k][x.key];else v[x.k][x.key]=x.was;}
  forYouAwaySaveLocal(v);render();
  document.getElementById('of-clearall-btn')?.focus({preventScroll:true});
}
function forYouCommit(e){
  if(!forYouUndo)return;
  if(e&&e.type==='keydown'&&['Tab','Shift','Control','Alt','Meta'].includes(e.key))return;
  if(e&&e.target&&e.target.closest&&e.target.closest('#of-clear-undo'))return;
  forYouUndo=null;forYouAwayPush();
  const el=document.getElementById('of-clearall');if(el&&el.classList.contains('is-undo'))el.remove();
}
document.addEventListener('pointerdown',forYouCommit,true);document.addEventListener('keydown',forYouCommit,true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)forYouCommit(null);});
function forYouFloat(feed){
  const bar=feed&&feed.querySelector(':scope > .of-clearall:not(.is-undo)'),end=feed&&feed.querySelector(':scope > .of-clearall-end');
  if(!bar||!end)return;
  const natural=end.getBoundingClientRect().top<=feed.getBoundingClientRect().bottom+1,next=natural?'natural':feed.scrollTop>=feed.clientHeight?'held':'away';
  if(bar.classList.contains('is-fresh'))requestAnimationFrame(()=>requestAnimationFrame(()=>bar.classList.remove('is-fresh')));
  if(next===forYouBar&&bar.classList.contains('is-'+next))return;
  forYouBar=next;bar.classList.remove('is-natural','is-held','is-away');bar.classList.add('is-'+next);
}
function ofTrackCut(feed){
  if(!feed||!feed.classList.contains('of-feed'))return;
  for(const a of feed.querySelectorAll(':scope > .of-project')){
    const head=a.querySelector(':scope > .of-project-head'),track=a.querySelector(':scope .of-track');if(!head||!track)continue;
    const cut=track.getBoundingClientRect().top<head.getBoundingClientRect().bottom-0.5;
    if(track.classList.contains('is-cut')!==cut)track.classList.toggle('is-cut',cut);
  }
}
function ofEdgeCut(feed){
  if(!feed.classList.contains('is-chat')&&!feed.parentElement?.classList.contains('is-direct'))return;
  const under=feed.scrollTop>1&&feedClearBox(feed).top<=feed.getBoundingClientRect().top+0.5;
  if(feed.classList.contains('is-under')!==under)feed.classList.toggle('is-under',under);
}
function ofAfterDraw(feed){if(!feed){watchFoot(null);return;}forYouFloat(feed);ofTrackCut(feed);ofEdgeCut(feed);watchFoot(feed);}

const apTitle=t=>String(t||'').split(/\r?\n/).map(x=>x.replace(/\s+/g,' ').trim()).find(Boolean)||'';
const agentHref=seatId=>{if(!seatId||!S.org)return null;const c=S.org.channels.find(x=>x.kind==='direct'&&x.seatId===seatId);return c?chatHref(c.id):homeHref()+'/direct/'+encodeURIComponent(seatId);};
const agentWho=p=>p&&!p.own?agentHref(p.whoSeat||(S.org?.seats||[]).find(x=>x.name===p.who)?.id):null;
function agentWork(seatId){
  const ov=S.overview||{},mine=i=>i&&!i.archived&&i.assignee?.seatId===seatId;
  const asks=(ov.needsOwner||[]).filter(i=>mine(i)&&waitsOnHim(i)),askIds=new Set(asks.map(i=>i.id)),byId=new Map();
  for(const i of [...(ov.needsOwner||[]),...(ov.inProgress||[])])if(mine(i)&&!i.dismissed&&i.state!=='done'&&i.state!=='failed'&&!askIds.has(i.id)&&!byId.has(i.id))byId.set(i.id,i);
  const working=[...byId.values()].filter(i=>{const r=taskRoutine(i);return !r||r.status!=='healthy';}).sort((a,b)=>Date.parse(b.updatedAt||0)-Date.parse(a.updatedAt||0));
  const done=(ov.results||[]).filter(i=>mine(i)&&!i.dismissed&&i.state==='done').sort((a,b)=>Date.parse(b.updatedAt||0)-Date.parse(a.updatedAt||0));
  return {asks,working,done};
}
const agentAll=new Set();
const agentOpen=(channel,taskId)=>!taskId&&channel?.kind==='direct'&&Boolean(channel.seatId)&&S.owner===true&&Boolean(S.overview);
function agentAskIds(channel){return agentOpen(channel,null)?new Set(agentWork(channel.seatId).asks.map(i=>i.request?.id||i.id)):new Set();}
let agentLandAt=null,agentLit=null;
function agentPanel(channel){
  const w=agentWork(channel.seatId);
  if(!w.asks.length&&!w.working.length&&!w.done.length)return null;
  const on={openTask:p=>openConversationTask({id:p.taskId||p.id,channelId:p.channelId}),toggleText:p=>{if(feedTextOpen.has(p.id))feedTextOpen.delete(p.id);else feedTextOpen.add(p.id);render();}};
  const line=(i,meta,id)=>h('li',null,h('button',{type:'button',class:'ap-line',id,onclick:()=>openConversationTask({id:i.id,channelId:i.channelId})},
    h('span',{class:'ap-line-title'},clipText(apTitle(i.title||i.task||i.text)||'A task',140)),h('span',{class:'ap-line-meta'+(meta==='Working'?' is-working':'')},meta)));
  const doing=i=>i.idle?'Idle since '+String(i.lastActivityAt||'').slice(0,10):taskQuietSince(i)&&!ownerLastWord(i)?'Gone quiet':projectAnswered(i)?'You answered':i.state==='working'||i.lastReport?'Working':i.claim&&!i.claim.endedAt?'Picked up':'Not started';
  const folded=w.working.filter(i=>['Not started','Gone quiet'].includes(doing(i))),active=w.working.filter(i=>!folded.includes(i));
  const more=folded.length?h('details',{class:'ap-rest','data-disclosure':'dm-more:'+channel.id},h('summary',{},h('span',{},folded.length+' more'),h('span',{class:'ap-fold-counts'},': '+folded.filter(i=>doing(i)==='Not started').length+' not started, '+folded.filter(i=>doing(i)==='Gone quiet').length+' gone quiet'),' ',h('strong',{class:'ap-fold-show'},'Show'),h('strong',{class:'ap-fold-hide'},'Hide')),h('ul',{class:'ap-lines'},folded.map(i=>line(i,doing(i),'ap-work-'+i.id)))):null;
  const all=agentAll.has(channel.seatId),done=all?w.done:w.done.slice(0,1),lit=agentLit&&Date.now()<agentLit.until?agentLit.id:null;
  return h('section',{class:'of ap-panel',id:'ap-panel','aria-label':'What '+channel.name+' needs from you and has done'},
    w.asks.length?h('div',{class:'ap-part'},h('h2',{class:'ap-label'},'Needs you'),w.asks.map(i=>{const id=i.request?.id||i.id,post=forYouWaitingPost(i),title=apTitle(i.title||i.task||i.text),t=taskOpenTarget({id:i.id,channelId:i.channelId});
      const inTask=Boolean(post.ask)&&id!==i.id,el=ofPost(h,{...post,inTask,quote:inTask&&title?{text:'On task: '+clipText(title,120),href:chatHref(t.conversationId)+'/task/'+t.taskId}:null},on);
      el.id='ap-ask-'+id;el.dataset.apAsk=id;if(lit===id)el.classList.add('is-landed');return el;})):null,
    w.working.length?h('div',{class:'ap-part'},h('h2',{class:'ap-label'},'Working on'),h('ul',{class:'ap-lines'},active.map(i=>line(i,doing(i),'ap-work-'+i.id))),more):null);
}
function dmCurrentWork(channel,seat){
 return h('p',{class:'dm-current-work'},activityMark(seat?.id||'staffmor',channel.name,true));
}
function agentTop(channel,taskId,page){
  if(!agentOpen(channel,taskId))return null;
  const panel=agentPanel(channel);if(!panel)return null;
  return [panel];
}
function agentEmpty(channel){
  if(!agentOpen(channel,null)||!S.messages.has(channel.id))return null;
  const w=agentWork(channel.seatId),any=w.asks.length||w.working.length||w.done.length;
  return h('p',{class:'ap-none',role:'status'},any?'No messages with '+channel.name+' yet.':channel.name+' has nothing waiting on you, no work in hand and no messages yet.');
}
function agentPress(r,e){agentLandAt=r&&r.askId&&r.state==='you'?{seatId:r.id,askId:r.askId,at:Date.now()}:null;
  const hash=e?.currentTarget?.hash;if(hash&&!agentLandAt)explicitDirectEntry={hash,orgId:S.org?.org.id};}
const apSettled=new WeakSet();
function agentPlace(feed,saved){
  const ch=channelById(S.route.channelId);
  if(!feed||!ch||ch.kind!=='direct'||!ch.seatId||S.route.threadId||apSettled.has(S.route)||!feed.querySelector(':scope > .ap-panel'))return false;
  const ready=S.historyReady.get((S.org?.org.id||'')+':'+ch.id),settle=()=>{if(ready?.route===S.route)apSettled.add(S.route);};
  if(agentLandAt&&Date.now()-agentLandAt.at>20000)agentLandAt=null;
  if(agentLandAt&&agentLandAt.seatId===ch.seatId){
    const el=feed.querySelector('[data-ap-ask="'+CSS.escape(agentLandAt.askId)+'"]');
    const part=el&&el.closest('.ap-part'),first=Boolean(part)&&part.querySelector(':scope > .of-post')===el,at=first?part:el;
    if(el){S.feedEntry=null;S.feedStick=false;feed.scrollTop+=at.getBoundingClientRect().top-feed.getBoundingClientRect().top-(first?0:12);
      if(!agentLit||agentLit.id!==agentLandAt.askId||Date.now()>=agentLit.until){agentLit={id:agentLandAt.askId,until:Date.now()+2600};el.classList.add('is-landed');
        setTimeout(()=>{for(const x of document.querySelectorAll('.ap-panel .is-landed'))x.classList.remove('is-landed');},2600);}
      settle();if(apSettled.has(S.route))agentLandAt=null;return true;}
  }
  settle();return false;
}
const ownerRevise={open:null,text:'',error:''};
function ownerAskControls(i,who){
  const busy=ownerAskBusy.has(i.id),off=S.conn!=='ok'||busy,isOpen=ownerRevise.open===i.id;
  const focusEl=id=>requestAnimationFrame(()=>requestAnimationFrame(()=>focusText(document.getElementById(id),{preventScroll:true})));
  const openRevise=()=>{
    if(ownerRevise.open!==i.id){ownerRevise.text='';ownerRevise.error='';}
    ownerRevise.open=isOpen?null:i.id;
    render();
    if(!isOpen)requestAnimationFrame(()=>requestAnimationFrame(()=>{const inp=document.getElementById('ask-revise-input-'+i.id);inp?.closest('.of-revise-form')?.scrollIntoView({block:'nearest'});focusText(inp,{preventScroll:true});}));
  };
  const submitRevise=(e)=>{
    if(e)e.preventDefault();
    const note=String(ownerRevise.text||'').trim();
    if(!note){ownerRevise.error='Tell '+who+' what to revise.';render();focusEl('ask-revise-input-'+i.id);return;}
    ownerRevise.error='';
    void ownerItemDecide(i,'revise',note);
  };
  return h('div',{class:'of-ask-controls'},
    h('div',{class:'request-stream-actions',role:'group','aria-label':'Answer '+who},
      feedActionButton({h,kind:'approve',id:'ask-approve-'+i.id,label:'Say yes to '+who,visibleLabel:'Yes, go ahead',showLabel:true,disabled:off,busy,onActivate:()=>ownerItemDecide(i,'approve')}),
      feedActionButton({h,kind:'chat',id:'ask-revise-open-'+i.id,label:'Ask '+who+' to revise',visibleLabel:'Revise',showLabel:true,disabled:off,busy,onActivate:openRevise}),
      feedActionButton({h,kind:'deny',id:'ask-deny-'+i.id,label:'Say no to '+who,visibleLabel:'No',showLabel:true,disabled:off,busy,onActivate:()=>ownerItemDecide(i,'deny')})),
    isOpen?h('form',{class:'of-revise-form',onsubmit:submitRevise},
      h('textarea',{id:'ask-revise-input-'+i.id,class:'of-revise-input',rows:2,maxlength:2000,placeholder:'Tell '+who+' what to revise…','aria-label':'Revision notes for '+who,value:ownerRevise.text,disabled:busy?true:null,oninput:e=>{ownerRevise.text=e.target.value;if(ownerRevise.error){ownerRevise.error='';render();}},onkeydown:e=>{if(e.key==='Enter'&&!e.shiftKey&&!(e.isComposing||e.keyCode===229)){e.preventDefault();submitRevise();}}}),
      ownerRevise.error?h('p',{class:'of-revise-err',role:'alert'},ownerRevise.error):null,
      h('div',{class:'of-revise-bar'},
        h('button',{type:'submit',class:'of-revise-send',id:'ask-revise-send-'+i.id,disabled:off?true:null},busy?'Sending…':'Send revision'),
        h('button',{type:'button',class:'of-revise-cancel',id:'ask-revise-cancel-'+i.id,onclick:()=>{ownerRevise.open=null;ownerRevise.text='';ownerRevise.error='';render();focusEl('ask-revise-open-'+i.id);}},'Cancel'))):null);
}
function fmtHarnessDuration(ms){
  const n=Number(ms);
  if(!Number.isFinite(n)||n<=0)return '';
  if(n<1000)return Math.round(n)+'ms';
  if(n<60000)return (n/1000).toFixed(1)+'s';
  const m=Math.floor(n/60000),s=Math.round((n%60000)/1000);
  return m+'m '+s+'s';
}
function fmtHarnessMetricValue(k,v){
  if(typeof v==='boolean')return v?'yes':'no';
  if(typeof v==='number'){
    if(/profit|delta|ev|usd/i.test(k)&&!/pct|rate/i.test(k))return (v>=0?'+$':'-$')+Math.abs(v).toLocaleString();
    if(/ms$/i.test(k)&&Math.abs(v)>=1000)return (v/1000).toFixed(1)+'s';
    return v.toLocaleString();
  }
  return String(v);
}
function ownerItemReceiptsNode(i){
  const rt=i?.redTeam||null,hr=i?.harnessReceipt||null;
  if(!rt&&!hr)return null;
  const cards=[];
  if(hr){
    const tone=!hr.ok?'is-fail':hr.alertTriggered?'is-warn':'is-ok';
    const badge=!hr.ok?'$0 Harness fail':hr.alertTriggered?'$0 Harness alert':'$0 Harness pass';
    const openByDefault=!hr.ok||Boolean(hr.alertTriggered);
    const summaryBits=[];
    if(hr.gatesTotal>0)summaryBits.push(hr.gatesPassed+'/'+hr.gatesTotal+' gates');
    const metricEntries=Object.entries(hr.metrics||{});
    const pickKeys=metricEntries.slice(0,2);
    for(const [k,v] of pickKeys)summaryBits.push(k.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase()+': '+fmtHarnessMetricValue(k,v));
    const dur=fmtHarnessDuration(hr.durationMs);
    if(dur)summaryBits.push(dur);
    const shortSha=hr.commitSha?String(hr.commitSha).slice(0,7):'';
    const shortCorpus=hr.corpusSha256?String(hr.corpusSha256).slice(0,10):'';
    cards.push(h('details',{class:'of-receipt-card of-harness-card '+tone,'data-harness-run':hr.id,open:openByDefault?true:null},
      h('summary',{class:'of-receipt-summary'},
        h('span',{class:'of-receipt-badge'},badge),
        h('strong',{class:'of-receipt-who'},hr.harnessName||'Harness'),
        summaryBits.length?h('span',{class:'of-receipt-meta'},summaryBits.join(' · ')):null,
        shortSha?h('code',{class:'of-receipt-sha'},shortSha):null),
      h('div',{class:'of-receipt-body'},
        Array.isArray(hr.alerts)&&hr.alerts.length?h('div',{class:'of-harness-alerts'},
          hr.alerts.map(a=>h('p',{class:'of-harness-alert-row'},'Alert: ',a.label||(a.metric+' '+a.op+' '+a.threshold)))):null,
        Array.isArray(hr.gates)&&hr.gates.length?h('ul',{class:'of-harness-gates'},
          hr.gates.map(g=>h('li',{class:'of-harness-gate '+(g.ok?'is-ok':'is-fail')},
            h('span',{class:'of-harness-gate-mark','aria-hidden':'true'},g.ok?'✓':'✕'),
            h('span',{class:'of-harness-gate-name'},g.name),
            g.detail?h('span',{class:'of-harness-gate-detail'},g.detail):null))):null,
        metricEntries.length?h('dl',{class:'of-harness-metrics'},
          metricEntries.flatMap(([k,v])=>[h('dt',{},k),h('dd',{},fmtHarnessMetricValue(k,v))])):null,
        h('p',{class:'of-receipt-proof'},
          [shortSha?'commit '+shortSha:null,shortCorpus?'corpus '+shortCorpus:null,'exit '+hr.exitCode,hr.id].filter(Boolean).join(' · ')),
        hr.reportPath?h('p',{class:'of-receipt-proof'},'Report: ',hr.reportPath):null)));
  }
  if(rt){
    const v=rt.verdict||'info';
    const tone=rt.status==='pending'?'is-pending':rt.status==='unavailable'?'is-info':(v==='blocker'||v==='fail'?'is-fail':v==='concern'?'is-warn':v==='clear'||v==='pass'?'is-ok':'is-info');
    const badge=rt.status==='pending'
      ?'Red-team pending'
      :rt.status==='unavailable'
        ?'Red-team unavailable'
        :rt.crossVendor
          ?({pass:'Red-team pass',clear:'Red-team pass',concern:'Red-team concern',blocker:'Red-team blocker',fail:'Red-team fail'})[v]||'Red-team note'
          :'Same-vendor review';
    const provText=rt.authorProviderLabel&&rt.reviewerProviderLabel
      ?(rt.authorProviderLabel+' → '+rt.reviewerProviderLabel)
      :(rt.authorProviderLabel?'Built: '+rt.authorProviderLabel:'');
    const openByDefault=rt.status==='reviewed'&&(v==='concern'||v==='blocker'||v==='fail');
    const ts=rt.reviewedAt||rt.dispatchedAt;
    cards.push(h('details',{class:'of-receipt-card of-redteam-card '+tone,'data-redteam-status':rt.status,'data-cross-vendor':rt.crossVendor?'1':'0',open:openByDefault?true:null},
      h('summary',{class:'of-receipt-summary'},
        h('span',{class:'of-receipt-badge'},badge),
        provText?h('span',{class:'of-receipt-prov '+(rt.crossVendor?'is-cross':'is-same')},provText):null,
        rt.reviewerSeatName?h('strong',{class:'of-receipt-who'},rt.reviewerSeatName):null,
        ts?h('time',{class:'of-receipt-at',datetime:ts,title:new Date(ts).toLocaleString()},when(ts)):null),
      h('div',{class:'of-receipt-body'},
        rt.text?h('p',{class:'of-receipt-text'},rt.text):null,
        rt.status==='pending'?h('p',{class:'of-receipt-text'},'Blind raw-data falsification sent to '+(rt.reviewerSeatName||'cross-vendor reviewer')+'. Informational only — does not block approval.'):null,
        rt.status==='unavailable'?h('p',{class:'of-receipt-text'},'No enabled seat from a different AI provider was available for cross-vendor review.'):null,
        rt.status==='reviewed'&&!rt.crossVendor?h('p',{class:'of-receipt-proof'},'Note: author and reviewer run on the same provider ('+(rt.authorProviderLabel||'same vendor')+').'):null,
        rt.proof?h('p',{class:'of-receipt-proof'},'Proof: ',rt.proof):null,
        rt.graderCommand?h('p',{class:'of-receipt-proof'},'Grader: ',rt.graderCommand):null,
        Array.isArray(rt.rawProofPaths)&&rt.rawProofPaths.length?h('p',{class:'of-receipt-proof'},'Raw inputs: ',rt.rawProofPaths.join(', ')):null)));
  }
  return h('div',{class:'of-verify-stack','data-verify-receipts':String(cards.length)},cards);
}
function ownerItemNotesNode(i){
  const promotedNoteId=i?.redTeam?.noteId||null;
  const notes=(Array.isArray(i?.reviewerNotes)?i.reviewerNotes:[]).filter(n=>!promotedNoteId||n.id!==promotedNoteId);
  if(!notes.length)return null;
  const labelOf=v=>({info:'Review note',concern:'Review concern',blocker:'Blocker',clear:'Review clear',pass:'Review pass',fail:'Review fail'})[v]||'Review note';
  const toneOf=v=>v==='blocker'||v==='fail'?'is-fail':v==='concern'?'is-warn':v==='clear'||v==='pass'?'is-ok':'is-info';
  return h('div',{class:'of-reviewer-notes','data-reviewer-notes':String(notes.length)},
    notes.map(n=>h('div',{class:'of-reviewer-note '+toneOf(n.verdict)},
      h('div',{class:'of-reviewer-note-head'},
        h('span',{class:'of-reviewer-note-badge'},labelOf(n.verdict)),
        h('strong',{class:'of-reviewer-note-who'},n.seatName||'Reviewer'),
        n.providerLabel?h('span',{class:'of-receipt-prov '+(n.crossVendor?'is-cross':'is-same')},n.providerLabel):null,
        n.createdAt?h('time',{class:'of-reviewer-note-at',datetime:n.createdAt,title:new Date(n.createdAt).toLocaleString()},when(n.createdAt)):null),
      h('p',{class:'of-reviewer-note-text'},n.text),
      n.proof?h('p',{class:'of-reviewer-note-proof'},'Proof: ',n.proof):null)));
}
function ownerItemChatPost(i){
  const seat=i.speakerSeatId?seatById(i.speakerSeatId):null,who=seat?seat.name:i.speaker||'Staffmor',at=i.createdAt||i.clearedAt;
  const chip=i.customerFacing?[h('span',{class:'chip customer-facing'},'customer-facing agent')]:[],rest=otherMedia(i.attachments);
  const media=rest.length>0?[h('div',{class:'msg-attachments'},rest.map(a=>mediaView.attachment(a,{key:[S.org.org.id,i.id,a.id,a.sha256,'chat-ask'].join('|')})))]:[];
  const rawShots=shotsOf(i.attachments),pNotes=Array.isArray(i.photoNotes)?i.photoNotes:[];
  const vCtx=rawShots.length?{ownerItemId:i.id,photoNotes:pNotes,onCreatePhotoNote:S.owner===true?createPhotoNoteOnServer:null}:null;
  const shots=decorateShotsWithPhotoNotes(rawShots,pNotes);
  const photoNotesNode=photoNotesStripNode(pNotes,shots,vCtx);
  const receiptsNode=ownerItemReceiptsNode(i),notesNode=ownerItemNotesNode(i),notesArr=[photoNotesNode,receiptsNode,notesNode].filter(Boolean);
  const approved=i.clearedBy==='owner-approve'&&i.clearedAt;
  const askNode=approved?h('p',{class:'of-approved','data-approved-at':i.clearedAt},'Approved · ',h('time',{datetime:i.clearedAt,title:new Date(i.clearedAt).toLocaleString()},when(i.clearedAt))):i.decidable?(typeof ownerAskControls==='function'?ownerAskControls(i,who):h('div',{class:'request-stream-actions',role:'group','aria-label':'Answer '+who},
    feedActionButton({h,kind:'approve',id:'ask-approve-'+i.id,label:'Say yes to '+who,visibleLabel:'Yes, go ahead',showLabel:true,disabled:S.conn!=='ok'||ownerAskBusy.has(i.id),busy:ownerAskBusy.has(i.id),onActivate:()=>ownerItemDecide(i,'approve')}),
    feedActionButton({h,kind:'deny',id:'ask-deny-'+i.id,label:'Say no to '+who,visibleLabel:'No',showLabel:true,disabled:S.conn!=='ok'||ownerAskBusy.has(i.id),busy:ownerAskBusy.has(i.id),onActivate:()=>ownerItemDecide(i,'deny')}))):null;
  return {id:i.id,seq:null,at,time:when(at),clock:messageDateText(new Date(at),'clock'),timeTitle:new Date(at).toLocaleString(),
    who,whoSeat:seat?seat.id:null,initials:initialsOf(who),avatar:seat?null:AVATAR,own:false,role:seat?.job||null,
    text:i.text,quiet:false,folds:false,open:true,canReply:false,details:null,shots,viewerCtx:vCtx,
    extra:chip.length||media.length||notesArr.length?[...chip,...media,...notesArr]:null,
    ask:askNode?{question:null,node:askNode,decided:Boolean(approved)}:null};
}
function chatApprovalItems(channel,ordered,page){
  if(S.owner!==true||!S.overview||!feedRoom(channel))return [];
  const main=officeFeedRoom();if(main&&channel.id!==main.id)return [];
  const ov=projectOverview(S.overview,wpIndex(),wpSide())||{};
  const byId=new Map();
  for(const i of ov.ownerItems||[])if(i&&i.kind==='ask'&&i.decidable)byId.set(i.id,i);
  for(const i of ov.ownerApprovals||[])if(i&&i.kind==='ask'&&i.clearedBy==='owner-approve')byId.set(i.id,i);
  const all=[...byId.values()].filter(i=>Number.isFinite(Date.parse(i.createdAt||i.clearedAt)));
  if(!all.length)return [];
  if(!page?.more||!ordered.length)return all.map(item=>({_ownerApproval:true,item}));
  const firstMs=Date.parse(ordered[0].createdAt),lastMs=Date.parse(ordered[ordered.length-1].createdAt);
  const recent=new Set(all.filter(i=>{const t=Date.parse(i.clearedAt||i.createdAt);return Number.isFinite(lastMs)&&t>=lastMs-86400e3;}).sort((a,b)=>Date.parse(b.clearedAt||b.createdAt)-Date.parse(a.clearedAt||a.createdAt)).slice(0,20).map(i=>i.id));
  return all.filter(i=>{
    if(!i.clearedAt||recent.has(i.id))return true;
    const t=Date.parse(i.createdAt||i.clearedAt),c=Date.parse(i.clearedAt);
    return Number.isFinite(firstMs)&&(t>=firstMs||(Number.isFinite(c)&&c>=firstMs));
  }).map(item=>({_ownerApproval:true,item}));
}
function ownerItemPost(i){
  const seat=i.speakerSeatId?seatById(i.speakerSeatId):null,who=seat?seat.name:i.speaker||'Staffmor',at=i.createdAt;
  const chip=i.customerFacing?[h('span',{class:'chip customer-facing'},'customer-facing agent')]:[],rest=otherMedia(i.attachments);
  const media=rest.length>0?[h('div',{class:'msg-attachments'},rest.map(a=>mediaView.attachment(a,{key:[S.org.org.id,i.id,a.id,a.sha256,'ask'].join('|')})))]:[];
  const rawShots=shotsOf(i.attachments),pNotes=Array.isArray(i.photoNotes)?i.photoNotes:[];
  const vCtx=rawShots.length?{ownerItemId:i.id,photoNotes:pNotes,onCreatePhotoNote:S.owner===true?createPhotoNoteOnServer:null}:null;
  const shots=decorateShotsWithPhotoNotes(rawShots,pNotes);
  const photoNotesNode=photoNotesStripNode(pNotes,shots,vCtx);
  const receiptsNode=ownerItemReceiptsNode(i),notesNode=ownerItemNotesNode(i),notesArr=[photoNotesNode,receiptsNode,notesNode].filter(Boolean);
  return {id:i.id,seq:null,at,time:when(at),timeTitle:new Date(at).toLocaleString(),who,initials:initialsOf(who),avatar:seat?null:AVATAR,own:false,role:seat?.job||null,
    text:i.text,canReply:false,details:null,shots,viewerCtx:vCtx,
    ...(pNotes.length&&i.decidable?{isAsk:true}:{}),
    extra:chip.length||media.length||notesArr.length?[...chip,...media,...notesArr]:null,
    clear:i.decidable?null:{done:(_,el)=>ownerItemDone(i.id,el)},
    ...(i.decidable?{extra:[...chip,...media,...notesArr,ownerAskControls(i,who)]}:{})};
}
const ownerAskBusy=new Set(),ownerItemDecisions=new Map();
function applyOwnerItemDecisions(ov){
  if(!ov||!ownerItemDecisions.size)return ov;
  const orgId=S.org?.org?.id||null,now=Date.now();
  let items=ov.ownerItems||[],approvals=ov.ownerApprovals||[],changed=false;
  const itemIds=new Set(items.map(x=>x?.id).filter(Boolean));
  for(const [id,rec] of ownerItemDecisions){
    if(rec.orgId&&orgId&&rec.orgId!==orgId)continue;
    const settled=!itemIds.has(id)&&(rec.decision!=='approve'||approvals.some(x=>x&&x.id===id));
    if((settled&&now-rec.at>15000)||now-rec.at>120000){ownerItemDecisions.delete(id);continue;}
    if(itemIds.has(id)){items=items.filter(x=>x&&x.id!==id);changed=true;}
    if(rec.decision==='approve'&&rec.item&&!approvals.some(x=>x&&x.id===id)){approvals=[rec.item,...approvals];changed=true;}
  }
  return changed?{...ov,ownerItems:items,ownerApprovals:approvals}:ov;
}
async function ownerItemDecide(i,decision,note=null){
  if(ownerAskBusy.has(i.id)||ownerItemDecisions.has(i.id))return;
  const seat=i.speakerSeatId?seatById(i.speakerSeatId):null,who=seat?seat.name:i.speaker||'the agent';
  const optimistic=decision==='approve'?{...i,clearedAt:new Date().toISOString(),clearedBy:'owner-approve',decidable:false}:null;
  const rev=typeof ownerRevise!=='undefined'?ownerRevise:null;
  const savedRevise=decision==='revise'&&rev?{open:rev.open,text:rev.text}:null;
  if(rev&&rev.open===i.id){rev.open=null;rev.text='';rev.error='';}
  ownerAskBusy.add(i.id);
  ownerItemDecisions.set(i.id,{orgId:S.org?.org?.id||null,decision,item:optimistic,at:Date.now()});
  if(S.overview)S.overview=applyOwnerItemDecisions(S.overview);
  render();
  try{const res=await api('POST',orgPath()+'/owner-items/'+encodeURIComponent(i.id)+'/decide',note!=null?{decision,note}:{decision});
    if(decision==='approve'&&res?.item){
      ownerItemDecisions.set(i.id,{orgId:S.org?.org?.id||null,decision,item:res.item,at:Date.now()});
      if(S.overview)S.overview={...S.overview,ownerApprovals:[res.item,...(S.overview.ownerApprovals||[]).filter(x=>x&&x.id!==res.item.id)]};
    }
    if(decision==='approve'){shippedLines.at=0;void loadShippedLines(true,true);}
    if(decision==='revise'&&typeof toast==='function')toast('Revision sent to '+who+' · tracked in open requests');
    void loadWorkPulse(true);
  }catch(e){
    ownerItemDecisions.delete(i.id);
    if(savedRevise&&rev){rev.open=i.id;rev.text=savedRevise.text;rev.error=e.message;}
    if(S.overview){
      const nextItems=(S.overview.ownerItems||[]).some(x=>x&&x.id===i.id)?S.overview.ownerItems:[i,...(S.overview.ownerItems||[])];
      const nextApprovals=decision==='approve'?(S.overview.ownerApprovals||[]).filter(x=>x&&x.id!==i.id):S.overview.ownerApprovals;
      S.overview={...S.overview,ownerItems:nextItems,ownerApprovals:nextApprovals};
    }
    S.error=e.message;
    if(typeof toast==='function')toast(e.message,{kind:'concern'});
  }
  ownerAskBusy.delete(i.id);render();
}
async function ownerItemDone(id,el){
  ownerItemDecisions.set(id,{orgId:S.org?.org?.id||null,decision:'done',item:null,at:Date.now()});
  try{await ofLeave(el?.closest?.('.of-post'),'done');await api('POST',orgPath()+'/owner-items/'+encodeURIComponent(id)+'/done',{});
    if(S.overview)S.overview=applyOwnerItemDecisions(S.overview);}
  catch(e){ownerItemDecisions.delete(id);S.error=e.message;}
  render();
}
function forYouMore(channel,ordered){
  if(S.owner!==true||(!S.overview&&!personalOffice(channel))||(!S.messages.has(channel.id)&&!personalOffice(channel)))return null;
  if(personalOffice(channel)&&!S.overview)return {top:[],rest:[forYouCould(channel)]};
  const ov=projectOverview(S.overview,wpIndex(),wpSide())||{};
  const on={toggleText:p=>{if(feedTextOpen.has(p.id))feedTextOpen.delete(p.id);else feedTextOpen.add(p.id);render();},who:agentWho};
  const items=(ov.ownerItems||[]).map(i=>ofPost(h,ownerItemPost(i),{...on,openTask:null}));
  const needsHead=items.length&&!personalOffice(channel)?h('h2',{class:'of-needs-heading'},items.length===1?'1 item needs your call':items.length+' items need your call'):null;
  return {top:[needsHead,items],rest:[forYouClearEnd(),forYouCould(channel)]};
}
let forYouDrawn=null;
function officeEmpty(channel,office,kind,ordered,page){
  if(office&&kind==='foryou'){const fm=forYouDrawn;forYouDrawn=null;return fm&&fm.rest;}  
  if(office&&kind==='shipped')shippedLines.shownAt=Date.now();  
  const pulseShippedCount=workPulseState.orgId===S.org?.org?.id&&Array.isArray(workPulseState.data?.shippedTodayItems)?workPulseState.data.shippedTodayItems.length:0;
  if(office&&kind==='shipped')return shippedItems().length||shippedLineItems().length||pulseShippedCount||!S.overview?(loadShippedLines(),null):(loadShippedLines(),ofEmpty(h,{line:'Nothing shipped yet.',sub:'Finished work lands here with what changed.'}));
  return null;
}
function officeRail(sheet=false){
  if(S.owner===false||!S.org)return null;
  teamWork.open(S.org.org.id);
  const teamProjection=teamWork.get().data;
  const chats=S.chatsOrg===S.org.org.id?S.chats:null,directOf=seatId=>S.org.channels.find(c=>c.kind==='direct'&&c.seatId===seatId)||null;
  // All rows and groups in this draw share a snapshot. Rebuild on the next draw.
  const index=wpIndex(),side=wpSide();
  const team=projectTeam(chats&&chats.team?chats.team:enabledSeats().map(x=>({seatId:x.id,name:x.name,job:x.job,channelId:directOf(x.id)?.id||null,unread:0,kind:'direct'})),index,side);
  const pinned=projectTeam((chats&&chats.pinned||[]).filter(r=>r&&r.kind==='direct'&&r.seatId&&!r.staffmor),index,side);
  const first=(list,ok)=>{const by=new Map();for(const i of list||[])if(i&&!i.archived&&i.assignee&&i.assignee.seatId&&ok(i)&&!by.has(i.assignee.seatId))by.set(i.assignee.seatId,i);return by;};
  const asks=first(projectOverview(S.overview,index,side)?.needsOwner,waitsOnHim);
  const row=(r,isPinned)=>{const a=activityFor(r.seatId),ask=asks.get(r.seatId),seatObj=seatById(r.seatId),usage=seatObj?seatWeeklyUsage(seatObj,usageView.data):null;
    return teamRow({id:r.seatId,name:r.name,initials:initialsOf(r.name),usage,askId:ask?(ask.request?.id||ask.id):null,pinned:isPinned,unread:r.unread>0,raw:r,selected:Boolean(sheet&&r.channelId&&S.route&&S.route.channelId===r.channelId),
      href:r.channelId?chatHref(r.channelId):homeHref()+'/direct/'+encodeURIComponent(r.seatId)},teamProjection,{needsYou:Boolean(ask||a.state==='waiting')});};
  const groups=[{label:pinned.length?'Pinned':null,drag:'pinned',rows:pinned.map(r=>row(r,true))},{label:pinned.length?'Team':null,drag:'team',rows:team.filter(r=>r&&r.seatId).map(r=>row(r,false))}];
  const all=groups.flatMap(g=>g.rows),working=all.filter(r=>r.state==='working').length;
  const workSummary=teamProjection?teamSummary(all):(teamWork.get().error?'Team status unavailable':'Checking team…'),miniHolds=holdLines(teamProjection),openWork=r=>{if(r.work?.task)openConversationTask({id:r.work.task.taskId,channelId:r.work.task.channelId});};
  const sm=wpSide()==='personal'?{channelId:officeFeedRoom()?.id||null,unread:0}:chats&&chats.staffmor,smAct=activityFor('staffmor');
  const lead=sm?[{label:null,rows:[{id:'staffmor',name:'Staffmor',initials:'S',avatar:AVATAR,state:smAct.state==='working'?'working':'free',line:smAct.state==='working'?'Working':'',unread:sm.unread>0,pin:false,href:sm.channelId?chatHref(sm.channelId):wpSide()==='personal'?homeHref():homeHref()+'/direct/staffmor'}]}]:[]; 
  const scope=S.org.org.id+':'+ownerMemberId(),alive=()=>S.org?.org.id+':'+ownerMemberId()===scope;
  const key=scope+':'+(sheet?'phone':'desk');let state=groupRailStates.get(key);if(!state)groupRailStates.set(key,state={scope,menu:null,draft:null});
  const archivedSeats=(S.org.seats||[]).filter(s=>s&&!s.enabled);
  const quickAddSeat=async({name,app,job,domain,desktopSession})=>{
    const chosenDomain=domain||wpSide()||'work';
    const body={name,platform:(app==='google-antigravity'||app==='customcli')?'connector':app,domain:chosenDomain};
    if(job)body.job=job;
    if(app==='google-antigravity')body.connector={label:'Google'};
    else if(app==='customcli')body.connector={label:'contributor'};
    if(desktopSession)body.desktopSession=desktopSession;
    const res=await api('POST',orgPath()+'/seats',body);
    await refreshOrg();
    S.chats=withLayout(await api('GET',orgPath()+'/chats').catch(()=>S.chats));
    desktopSessionsCache.fetchedAt=0;
    const createdSeatId=res?.seat?.id||null;
    const isBound=Boolean(res?.binding&&res.binding.bound!==false&&res.binding.ok!==false);
    if(createdSeatId){
      lastCreatedOnboarding={
        orgId:S.org?.org?.id||null,
        seatId:createdSeatId,
        name:res?.seat?.name||name,
        platform:res?.seat?.platform||body.platform,
        app,
        domain:chosenDomain,
        bound:isBound,
        boundMessage:res?.binding?.message||'',
        onboardingDelivered:Boolean(res?.onboardingDelivered),
        prompt:res?.onboardingPrompt||res?.onboarding?.prompt||'',
        dismissed:false,
      };
    }
    const appLabel=app==='google-antigravity'?'Antigravity':app==='customcli'?'contributor':app==='chatgpt'?'ChatGPT':'Claude';
    const domainTag=chosenDomain==='personal'?' (Personal)':chosenDomain==='both'?' (Work & Personal)':'';
    if(chosenDomain==='personal'&&wpSide()!=='personal'){wpPreference()?.set('personal');}
    toast(name+' added on '+appLabel+domainTag+(res?.onboardingDelivered?' and onboarded automatically.':isBound?' and linked to desktop session.':'.'),{kind:'success'});
    if(sheet)S.teamOpen=false;
    if(createdSeatId){
      const existingDm=S.org?.channels?.find(c=>c.kind==='direct'&&c.seatId===createdSeatId);
      go(existingDm?chatHref(existingDm.id):homeHref()+'/direct/'+encodeURIComponent(createdSeatId));
    }else render();
  };
  const quickArchiveSeat=async(r)=>{
    const seatObj=(S.org.seats||[]).find(x=>x&&x.id===r.id)||{id:r.id,name:r.name};
    await api('POST',orgPath()+'/seats/'+encodeURIComponent(seatObj.id)+'/archive',{});
    await refreshOrg();
    S.chats=withLayout(await api('GET',orgPath()+'/chats').catch(()=>S.chats));
    if(S.route?.channelId&&S.org.channels.find(c=>c.id===S.route.channelId)?.seatId===seatObj.id){
      const room=S.org?.channels.find(c=>feedRoom(c));if(room)go(chatHref(room.id));
    }
    toast(seatObj.name+' is archived.',{kind:'success',actions:[{key:'seat-unarchive',label:'Undo',onClick:async()=>{try{await api('POST',orgPath()+'/seats/'+encodeURIComponent(seatObj.id)+'/enable',{});await refreshOrg();S.chats=withLayout(await api('GET',orgPath()+'/chats').catch(()=>S.chats));render();toast(seatObj.name+' is back on the team.',{kind:'success'});}catch(e){toast(e.message);}}}]});
    render();
  };
  const quickRestoreSeat=async(s)=>{
    await api('POST',orgPath()+'/seats/'+encodeURIComponent(s.id)+'/enable',{});
    await refreshOrg();
    S.chats=withLayout(await api('GET',orgPath()+'/chats').catch(()=>S.chats));
    toast(s.name+' is back on the team.',{kind:'success'});
    render();
  };
  const railRooms=[];
  const options={title:'Team',summary:null,holds:miniHolds,rooms:railRooms,rows:all,lead:lead.flatMap(g=>g.rows),archived:archivedSeats,groups:(chats?.teamGroups||[]).map(g=>({...g,seats:g.seats.filter(id=>projectTeam([{id}],index,side).length>0)})).filter(g=>g.seats.length),state,scope,defaultDomain:wpSide(),fetchDesktopSessions:S.owner===true?()=>api('GET',orgPath()+'/desktop-sessions'):null,onOpen:(r,e)=>{if(alive()){agentPress(r,e);if(sheet)S.teamOpen=false;}},onOpenRoom:()=>{if(sheet)S.teamOpen=false;},onPin:r=>{if(alive())void groupRailMove(r,{list:r.pinned?'team':'pinned',index:r.pinned?0:pinned.length});},onMove:(r,to)=>{if(alive())void groupRailMove(r,to);},onAction:action=>{if(alive())void groupRailAction(action);},onState:()=>{if(alive())render();},onDelivery:S.owner===true&&powerModulesEnabled()&&wpSide()!=='personal'?()=>{if(alive())openDelivery();}:null,onClis:S.owner===true&&powerModulesEnabled()?()=>{if(alive())openClis();}:null,onAddSeat:S.owner===true?quickAddSeat:null,onArchiveSeat:S.owner===true?quickArchiveSeat:null,onRestoreSeat:S.owner===true?quickRestoreSeat:null,addSeatFullHref:homeHref()+'/seat/new'};
  const rail=opts=>{
    const node=ofTeamRail(h,opts);
    if(wpSide()==='personal'&&!all.length){
      node.querySelectorAll(':scope .of-rail-group,:scope ul.tg-list[data-drag="team"],:scope footer.tg-foot').forEach(e=>e.remove());
      if(!state.addSeat&&(officeFeedRoom()||opts.onClose)){
        const railIdp=opts.idp||'of';
        node.append(h('section',{class:'work-personal-empty'},
          h('p',{},'No personal agents yet.'),
          h('button',{type:'button',class:'btn primary',onclick:()=>{
            Object.assign(state,{menu:null,draft:null,addSeat:{name:'',app:'google-antigravity',job:'',domain:'personal',selectedSessionId:'',sessions:null,sessionsLoading:false,needsSessionsFetch:true,busy:false,error:''},focusTarget:{id:railIdp+'-add-seat-name',form:true}});
            render();
          }},'Add personal agent')));
      }
    }
    return node;
  };
  if(!sheet)return rail(options);
  return {dots:[...all.filter(r=>r.state==='you'),...all.filter(r=>r.state==='working')].slice(0,4).map(r=>r.state),summary:null,
    draw:()=>rail({...options,onClose:closeTeam,find:{value:S.teamFind||'',onInput:v=>{S.teamFind=v;}},idp:'of-team'})};
}
const SHEET_IN_MS=180;let teamOpenedAt=0;
function sheetEntrance(page,openedAt){const since=performance.now()-openedAt;if(since>=SHEET_IN_MS)page.style.animation='none';else page.style.animationDelay=-Math.round(since)+'ms';}
document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||!e.target.closest?.('a.owner-home-link'))return;
  const room=S.org?.channels.find(c=>feedRoom(c));if(!room)return;
  S.teamOpen=false;usageView.open=false;if(swarmsView.open)closeSwarms(true);if(clisView.open)closeClis(true);if(papercutsView.open)closePapercuts(true);if(deliveryView.open)closeDelivery(true);
  const f=roomFilterFor(room.id);if(f.kind!=='foryou'||f.mine){Object.assign(f,{kind:'foryou',mine:false});S.feedEntry={messageId:null,saved:null};void forYouAwayPull();}
},true);
function openTeam(){if(S.org)void teamWork.event(S.org.org.id);S.teamOpen=true;teamOpenedAt=performance.now();S.teamFind='';render();setTimeout(()=>document.getElementById('of-team-rail-back')?.focus({preventScroll:true}),80);}
function closeTeam(){if(!S.teamOpen)return;S.teamOpen=false;render();setTimeout(()=>(document.getElementById('of-bottom-team')||document.getElementById('dm-office-back'))?.focus({preventScroll:true}),80);}
function teamSheet(){
  if(!S.teamOpen)return null;const team=officeRail(true);if(!team){S.teamOpen=false;return null;}
  const page=h('div',{class:'of of-team-sheet',id:'of-team-sheet',role:'dialog','aria-modal':'true','aria-label':'Team',onkeydown:e=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();e.stopPropagation();closeTeam();}}},team.draw());
  sheetEntrance(page,teamOpenedAt);
  attachPullToDismiss(page,closeTeam);
  const bar=document.querySelector('.owner-topbar');if(bar&&window.innerWidth<=760){page.style.top=Math.max(0,Math.round(bar.getBoundingClientRect().bottom))+'px';
   requestAnimationFrame(()=>{const b=document.querySelector('.owner-topbar');if(b&&page.isConnected)page.style.top=Math.max(0,Math.round(b.getBoundingClientRect().bottom))+'px';});}
  return [h('button',{type:'button',class:'of-team-scrim',tabindex:'-1','aria-label':'Close the team list',onclick:closeTeam}),page];
}
async function readTeamUsage(background=false){
  if(background&&usageView.preloadFlight)return usageView.preloadFlight;
  const run=(async()=>{
    const prevFp=usageRingFingerprint(usageView.data);
    try{
      const next=await api('GET','/api/team-usage');
      usageView.data=next;
      usageView.lastFetchAt=Date.now();
      usageView.error='';
      const nextFp=usageRingFingerprint(next);
      if(usageView.open)scheduleScrollSafeRender(usageView);
      else if(clisView.open||prevFp!==nextFp)render();
    }catch(e){
      if(!background){
        usageView.error=e&&e.message||'The usage summary could not be read.';
        if(usageView.open||clisView.open)render();
      }
    }
  })();
  if(background){
    usageView.preloadFlight=run.finally(()=>{if(usageView.preloadFlight===run)usageView.preloadFlight=null;});
    return usageView.preloadFlight;
  }
  return run;
}
usageView.load=()=>readTeamUsage(true);
function ensureUsagePreload(orgId){
  if(!orgId||S.owner!==true)return;
  if(usageView.preloadOrgId!==orgId){
    usageView.preloadOrgId=orgId;
    void readTeamUsage(true);
  }else if(!usageView.data&&!usageView.preloadFlight){
    void readTeamUsage(true);
  }
  if(!usageView.preloadTimer){
    usageView.preloadTimer=setInterval(()=>{
      if(document.hidden||S.owner!==true||!S.org||S.conn!=='ok'||usageView.busy)return;
      void readTeamUsage(true);
    },60000);
  }
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&S.owner===true&&S.org&&S.conn==='ok'&&!usageView.busy&&(Date.now()-(usageView.lastFetchAt||0))>=60000){
    void readTeamUsage(true);
  }
});
function openUsage(){withViewTransition(()=>{usageView.open=true;usageView.openedAt=performance.now();usageView.error='';usageView.scrollTop=0;usageView.resetScroll=true;render();},()=>document.getElementById('of-usage-back')?.focus({preventScroll:true}));readTeamUsage();}
function closeUsage(){if(!usageView.open)return;clearInterval(usageView.timer);usageView.timer=null;clearTimeout(usageView.deferredPollTimer);usageView.deferredPollTimer=null;withViewTransition(()=>{usageView.open=false;usageView.scrollTop=0;usageView.resetScroll=false;render();},()=>document.getElementById('of-bottom-usage')?.focus({preventScroll:true}));}
async function refreshUsage(){
  if(usageView.busy)return;
  if(!usageView.data){await readTeamUsage();return;}
  const ids=(usageView.data.accounts||[]).filter(a=>a.probe).map(a=>a.id);
  for(let i=0;i<ids.length;i++){
    usageView.busy={id:ids[i],at:i+1,of:ids.length};render();
    try{
      const r=await api('POST','/api/team-usage/probe',{account:ids[i]});
      usageView.notes[ids[i]]={ok:Boolean(r&&r.ok),line:r&&r.line||''};
      if(r&&r.account&&usageView.data){usageView.data={...usageView.data,now:r.now||usageView.data.now,accounts:usageView.data.accounts.map(a=>a.id===r.account.id?r.account:a)};}
    }catch(e){usageView.notes[ids[i]]={ok:false,line:e&&e.message||'no answer'};}
  }
  usageView.busy=null;await readTeamUsage();
}
async function readClis(){
  try{clisView.data=await api('GET','/api/clis');clisView.error='';}
  catch(e){clisView.error=e&&e.message||'The CLIs could not be read.';}
  if(clisView.openId)await readClisJob(clisView.openId,false);
  if(clisView.open)render();
}
async function readClisJob(id,draw=true){
  try{const d=await api('GET','/api/clis/job?id='+encodeURIComponent(id));if(clisView.openId===id)clisView.detail=d;}
  catch(e){if(clisView.openId===id)clisView.detail={error:e&&e.message||'That job could not be read.'};}
  if(draw&&clisView.open)render();
}
function openClis(){withViewTransition(()=>{clisView.open=true;clisView.openedAt=performance.now();clisView.error='';render();},()=>document.getElementById('of-clis-back')?.focus({preventScroll:true}));readClis();if(!usageView.data)void readTeamUsage(false);clearInterval(clisView.timer);clisView.timer=setInterval(()=>{if(clisView.open)readClis();else{clearInterval(clisView.timer);clisView.timer=null;}},30000);}
function closeClis(quiet){if(!clisView.open)return;clearInterval(clisView.timer);clisView.timer=null;if(quiet){clisView.open=false;clisView.openId=null;clisView.detail=null;return;}withViewTransition(()=>{clisView.open=false;clisView.openId=null;clisView.detail=null;render();},()=>(document.getElementById('of-team-rail-clis')||document.getElementById('of-rail-clis'))?.focus({preventScroll:true}));}
function clisSheet(){
  if(!clisView.open)return null;
  const page=h('div',{class:'of of-clis-sheet',id:'of-clis-sheet',role:'dialog','aria-modal':'true','aria-labelledby':'of-clis-title',onkeydown:e=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();e.stopPropagation();closeClis();}}},
    ofClis(h,{data:clisView.data,usage:usageView.data,usageBusy:usageView.busy,usageError:usageView.error,onUsageRefresh:()=>void refreshUsage(),tab:clisView.tab,open:clisView.openId,detail:clisView.detail,error:clisView.error,
      onTab:t=>{clisView.tab=t;clisView.top=true;render();},
      onOpen:id=>{if(clisView.openId===id){clisView.openId=null;clisView.detail=null;render();return;}clisView.openId=id;clisView.detail=null;render();readClisJob(id);},
      onRetry:()=>readClis(),
      onClose:()=>closeClis()}));
  sheetEntrance(page,clisView.openedAt||0);
  attachPullToDismiss(page,()=>closeClis());
  const was=document.getElementById('of-clis-sheet'),keep=was&&!clisView.top?was.scrollTop:0;clisView.top=false;
  if(keep)queueMicrotask(()=>{const el=document.getElementById('of-clis-sheet');if(el&&el!==was)el.scrollTop=keep;});
  const bar=document.querySelector('.owner-topbar');if(bar&&window.innerWidth<=760)page.style.top=Math.max(0,Math.round(bar.getBoundingClientRect().bottom))+'px';
  return [h('button',{type:'button',class:'of-clis-scrim',tabindex:'-1','aria-label':'Close CLIs',onclick:()=>closeClis()}),page];
}

function usageBottomBar(){
  const owner=S.owner===true,room=officeFeedRoom(),isPersonal=wpSide()==='personal';
  if(!owner&&!room) return null;
  const cur=room&&S.route.view==='channel'&&S.route.channelId===room.id?roomFilterFor(room.id).kind:null;
  const needs=room?roomNeeds(room):0;
  const icon=id=>h('span',{class:'of-bottom-ico',id:'of-ico-'+id,'aria-hidden':'true'});
  const lbl=text=>h('span',{class:'of-bottom-label','aria-hidden':'true'},text);
  const feedBtn=(k,name)=>h('button',{type:'button',class:'of-bottom-btn',id:'room-filter-'+k,title:name,'aria-label':k==='foryou'&&needs>0?name+', '+needs+(needs===1?' thing needs you':' things need you'):k==='shipped'&&shippedNew()&&cur!=='shipped'?name+', new since you last looked':name,'aria-pressed':String(cur===k),disabled:room?null:true,onclick:()=>goBottomFeed(k)},icon(k),lbl(name),
    k==='foryou'&&needs>0?h('span',{class:'of-count','aria-hidden':'true'},needs>99?'99+':String(needs)):null,
    k==='shipped'&&shippedNew()&&cur!=='shipped'?h('span',{class:'of-dot','aria-hidden':'true'}):null);
  return h('nav',{class:'of-bottom-bar'+(isPersonal?' is-personal':''),id:'usage-bottom-bar','aria-label':isPersonal?'Personal':'Office'},
    feedBtn('foryou',isPersonal?'Home':'For You'),
    !isPersonal?feedBtn('shipped','Shipped'):null,
    owner?h('button',{type:'button',class:'of-bottom-btn',id:'of-bottom-skills',title:'Skills','data-warm-panel':'skills','aria-label':'Skills',onclick:ev=>openSkillsLibrary(ev)},icon('skills'),lbl('Skills')):null,
    owner?h('button',{type:'button',class:'of-bottom-btn',id:'of-bottom-team',title:'Team','aria-label':'Team','aria-haspopup':'dialog','aria-expanded':String(Boolean(S.teamOpen)),onclick:openTeam},icon('team'),lbl('Team')):null,
    owner&&!isPersonal?h('button',{type:'button',class:'of-bottom-btn',id:'of-bottom-usage',title:'Usage','aria-label':'Usage','aria-haspopup':'dialog','aria-expanded':String(Boolean(usageView.open)),onclick:openUsage},icon('usage'),lbl('Usage')):null,
    owner&&!isPersonal&&powerModulesEnabled()?h('button',{type:'button',class:'of-bottom-btn',id:'of-bottom-swarms',title:'Swarms','aria-label':'Swarms','aria-haspopup':'dialog','aria-expanded':String(Boolean(swarmsView.open)),onclick:()=>openSwarms()},icon('swarms'),lbl('Swarms'),activeSwarmsCount()>0?h('span',{class:'of-count','aria-hidden':'true'},String(activeSwarmsCount())):null):null,
    feedBtn('all','Chat'));
}
async function readPapercutsView(){
  if(!S.org)return;
  try{papercutsView.data=await api('GET',orgPath()+'/papercuts');papercutsView.error='';}
  catch(e){papercutsView.error=e&&e.message||'Papercuts could not be read.';}
  if(papercutsView.open)render();
}
function openPapercuts(){
  papercutsView.open=true;papercutsView.openedAt=performance.now();papercutsView.error='';papercutsView.formError='';
  render();readPapercutsView();
  setTimeout(()=>document.getElementById('of-papercuts-back')?.focus({preventScroll:true}),80);
}
function closePapercuts(quiet){
  if(!papercutsView.open)return;
  papercutsView.open=false;papercutsView.showLog=false;papercutsView.landingKey=null;papercutsView.landingState=null;papercutsView.formError='';
  if(quiet)return;
  render();
  setTimeout(()=>(usageView.open?document.getElementById('of-usage-papercuts'):document.getElementById('of-could-papercuts')||document.getElementById('of-bottom-usage'))?.focus({preventScroll:true}),80);
}
async function submitPapercutLog(body){
  if(!S.org||papercutsView.submitting)return;
  papercutsView.submitting=true;papercutsView.formError='';render();
  try{
    const res=await api('POST',orgPath()+'/papercuts',body);
    papercutsView.showLog=false;
    toast(res&&res.message||'Papercut logged.',{kind:'success'});
    await readPapercutsView();
  }catch(e){
    papercutsView.formError=e&&e.message||'Could not log papercut.';
  }finally{
    papercutsView.submitting=false;
    if(papercutsView.open)render();
  }
}
async function submitPapercutLand(body){
  if(!S.org||(papercutsView.landingState&&papercutsView.landingState.busy))return;
  papercutsView.landingState={busy:true,error:''};render();
  try{
    const res=await api('POST',orgPath()+'/papercuts/land',body);
    papercutsView.landingKey=null;papercutsView.landingState=null;
    toast(res&&res.message||'Papercut marked landed.',{kind:'success'});
    await readPapercutsView();
  }catch(e){
    papercutsView.landingState={busy:false,error:e&&e.message||'Could not land papercut.'};
    if(papercutsView.open)render();
  }
}
function papercutsSheet(){
  if(!papercutsView.open)return null;
  const page=h('div',{class:'of of-papercuts-sheet',id:'of-papercuts-sheet',role:'dialog','aria-modal':'true','aria-labelledby':'of-papercuts-title',onkeydown:e=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();e.stopPropagation();closePapercuts();}}},
    ofPapercuts(h,{
      data:papercutsView.data,
      error:papercutsView.error,
      showLog:papercutsView.showLog,
      submitting:papercutsView.submitting,
      formError:papercutsView.formError,
      landingKey:papercutsView.landingKey,
      landingState:papercutsView.landingState,
      onToggleLog:()=>{papercutsView.showLog=!papercutsView.showLog;papercutsView.formError='';render();},
      onSubmitLog:submitPapercutLog,
      onOpenLand:key=>{papercutsView.landingKey=key;papercutsView.landingState={busy:false,error:''};render();},
      onLandCancel:()=>{papercutsView.landingKey=null;papercutsView.landingState=null;render();},
      onLandSubmit:submitPapercutLand,
      onRefresh:readPapercutsView,
      onClose:()=>closePapercuts(),
    }));
  sheetEntrance(page,papercutsView.openedAt||0);
  attachPullToDismiss(page,()=>closePapercuts());
  const bar=document.querySelector('.owner-topbar');if(bar&&window.innerWidth<=760)page.style.top=Math.max(0,Math.round(bar.getBoundingClientRect().bottom))+'px';
  return [h('button',{type:'button',class:'of-clis-scrim of-papercuts-scrim',tabindex:'-1','aria-label':'Close papercuts',onclick:()=>closePapercuts()}),page];
}
async function readDeliveryView(){
  if(!S.org)return;
  try{deliveryView.data=await api('GET',orgPath()+'/pipelines');deliveryView.error='';}
  catch(e){deliveryView.error=e&&e.message||'Delivery pipelines could not be read.';}
  if(deliveryView.open)render();
}
function openDelivery(){
  deliveryView.open=true;deliveryView.openedAt=performance.now();deliveryView.error='';
  render();void readDeliveryView();
  clearInterval(deliveryView.timer);
  deliveryView.timer=setInterval(()=>{if(deliveryView.open)void readDeliveryView();else{clearInterval(deliveryView.timer);deliveryView.timer=null;}},30000);
  setTimeout(()=>document.getElementById('of-delivery-back')?.focus({preventScroll:true}),80);
}
function closeDelivery(quiet){
  if(!deliveryView.open)return;
  clearInterval(deliveryView.timer);deliveryView.timer=null;
  deliveryView.open=false;deliveryView.inspect=null;
  if(quiet)return;
  render();
  setTimeout(()=>(document.getElementById('of-team-rail-delivery')||document.getElementById('of-rail-delivery')||document.getElementById('of-bottom-team'))?.focus({preventScroll:true}),80);
}
async function runDeliveryReconcile(){
  if(!S.org||deliveryView.reconciling)return;
  deliveryView.reconciling=true;deliveryView.error='';render();
  try{
    await api('POST',orgPath()+'/pipelines/reconcile',{});
    await readDeliveryView();
    toast('Reconciled handbacks and deploy proof.',{kind:'success'});
  }catch(e){
    deliveryView.error=e&&e.message||'Reconcile failed.';
  }finally{
    deliveryView.reconciling=false;
    if(deliveryView.open)render();
  }
}
async function inspectDeliveryAsk(id){
  if(!S.org||!id)return;
  deliveryView.inspect={kind:'ask',id,loading:true,data:null,error:''};render();
  try{
    const data=await api('GET',orgPath()+'/owner-items/'+encodeURIComponent(id));
    if(deliveryView.inspect&&deliveryView.inspect.id===id)deliveryView.inspect={kind:'ask',id,loading:false,data,error:''};
  }catch(e){
    if(deliveryView.inspect&&deliveryView.inspect.id===id)deliveryView.inspect={kind:'ask',id,loading:false,data:null,error:e&&e.message||'Could not load Approve card.'};
  }
  if(deliveryView.open)render();
}
async function inspectDeliveryRun(id){
  if(!S.org||!id)return;
  deliveryView.inspect={kind:'run',id,loading:true,data:null,error:''};render();
  try{
    const data=await api('GET',orgPath()+'/harness-runs/'+encodeURIComponent(id));
    if(deliveryView.inspect&&deliveryView.inspect.id===id)deliveryView.inspect={kind:'run',id,loading:false,data,error:''};
  }catch(e){
    if(deliveryView.inspect&&deliveryView.inspect.id===id)deliveryView.inspect={kind:'run',id,loading:false,data:null,error:e&&e.message||'Could not load harness receipt.'};
  }
  if(deliveryView.open)render();
}
async function clearDeliveryCarryover(pipId){
  if(!S.org||!pipId||deliveryView.busyId)return;
  deliveryView.busyId=pipId;render();
  try{
    await api('POST',orgPath()+'/pipelines/'+encodeURIComponent(pipId)+'/carryover/clear',{});
    await readDeliveryView();
    toast('Carryover dismissed.',{kind:'success'});
  }catch(e){
    deliveryView.error=e&&e.message||'Could not clear carryover.';
  }finally{
    deliveryView.busyId=null;
    if(deliveryView.open)render();
  }
}
function deliverySheet(){
  if(!deliveryView.open)return null;
  const page=h('div',{class:'of of-delivery-sheet',id:'of-delivery-sheet',role:'dialog','aria-modal':'true','aria-labelledby':'of-delivery-title',onkeydown:e=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();e.stopPropagation();closeDelivery();}}},
    ofDeliveryView(h,{
      data:deliveryView.data,
      error:deliveryView.error,
      filter:deliveryView.filter,
      reconciling:deliveryView.reconciling,
      busyId:deliveryView.busyId,
      inspect:deliveryView.inspect,
      onFilter:f=>{deliveryView.filter=f;render();},
      onRefresh:()=>void readDeliveryView(),
      onReconcile:()=>void runDeliveryReconcile(),
      onInspectAsk:id=>void inspectDeliveryAsk(id),
      onInspectRun:id=>void inspectDeliveryRun(id),
      onCloseInspect:()=>{deliveryView.inspect=null;render();},
      onClearCarryover:id=>void clearDeliveryCarryover(id),
      onClose:()=>closeDelivery(),
    }));
  sheetEntrance(page,deliveryView.openedAt||0);
  attachPullToDismiss(page,()=>closeDelivery());
  const bar=document.querySelector('.owner-topbar');if(bar&&window.innerWidth<=760)page.style.top=Math.max(0,Math.round(bar.getBoundingClientRect().bottom))+'px';
  return [h('button',{type:'button',class:'of-clis-scrim of-delivery-scrim',tabindex:'-1','aria-label':'Close delivery',onclick:()=>closeDelivery()}),page];
}
function scheduleScrollSafeRender(state){
  if(!state||!state.open)return render();
  const since=Date.now()-(state.lastUserScrollAt||0);
  if(since>=700){render();return;}
  clearTimeout(state.deferredPollTimer);
  state.deferredPollTimer=setTimeout(()=>{state.deferredPollTimer=null;if(state.open)render();},Math.max(120,750-since));
}
function usageSheetKey(){
  const d=usageView.data;
  return JSON.stringify([
    d?.now||'',
    d?.runner?1:0,
    d?.stale||null,
    (d?.accounts||[]).map(a=>[
      a.id,a.limited?1:0,a.stale?1:0,a.error||'',a.seenAt||'',
      a.running?.title||'',a.running?.stopped?1:0,a.running?.startedAt||'',
      (a.windows||[]).map(w=>[w.key,w.used,w.resetsAt,w.past?1:0]),
      a.pacing?.status||'',a.pacing?.badge||'',
    ]),
    usageView.busy?`${usageView.busy.id}:${usageView.busy.at}/${usageView.busy.of}`:'',
    usageView.error||'',
    usageView.filter||'all',
    usageView.notes,
    [...usageView.expandedCards].sort(),
  ]);
}
function pickDefaultSwarm(list){
  if(!Array.isArray(list)||!list.length)return null;
  const isLive=s=>s.status==='running'||s.status==='synthesizing';
  return list.find(s=>isLive(s)&&!s.parentSwarmId)||list.find(isLive)||list.find(s=>!s.parentSwarmId)||list[0];
}
function swarmsSheetKey(){
  const list=swarmsView.data?.swarms||[];
  const activeId=swarmsView.observatorySwarmId||pickDefaultSwarm(list)?.id||'';
  const obs=activeId?(swarmsView.observatoryDetail?.id===activeId?swarmsView.observatoryDetail:list.find(s=>s.id===activeId)||null):null;
  return JSON.stringify([
    swarmsView.viewMode||'stage',
    activeId,
    swarmsView.selectedWorkerId||'',
    swarmsView.motionPaused?1:0,
    swarmsView.obsTab||'highlights',
    swarmsView.signalFilter||'top',
    swarmsView.showAllSignals?1:0,
    swarmsView.showFullSynthesis?1:0,
    swarmsView.launcherTuningOpen?1:0,
    swarmsView.busy?1:0,
    swarmsView.busySwarmId||'',
    swarmsView.error||'',
    swarmsView.draft,
    list.map(s=>[s.id,s.status,s.updatedAt,s.counts,s.metrics?.findingsCount||0]),
    obs
      ? [
          obs.updatedAt||'',obs.status||'',obs.verificationStatus||'',obs.counts,obs.metrics,obs.synthesisText?obs.synthesisText.length:0,
          (obs.workers||[]).map(w=>[w.id,w.status,w.updatedAt,w.lastHeartbeatAt,w.currentFocus,w.subagentsActive,w.subagentsDone,(w.subagents||[]).length,w.checksPassed,w.resultSummary]),
          (obs.findings||[]).map(f=>[f.id,f.updatedAt,f.crossModelConfirmed?1:0,(f.corroboratedBy||[]).length,(f.challengedBy||[]).length]),
          (obs.childBranches||[]).map(b=>[b.id,b.status]),
          swarmsView.observatoryTree?.swarmCount||0,
          swarmsView.observatoryTree?.totals||null,
        ]
      : null,
    swarmsView.viewMode==='launch'
      ? [
          swarmsView.rosterData?.pacingSummary||'',
          (swarmsView.rosterData?.roster||[]).map(r=>[r.seatId,r.score,r.remainingPct,r.eligible?1:0,r.resetText]),
          swarmsView.rosterData?.recommendedIds||[],
        ]
      : null,
  ]);
}
function usageSheet(){
  if(!usageView.open)return null;
  const page=h('div',{class:'of of-usage-sheet',id:'of-usage-sheet',role:'dialog','aria-modal':'true','aria-labelledby':'of-usage-title',onkeydown:e=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();e.stopPropagation();closeUsage();}}},
    ofUsageView(h,{
      data:usageView.data,
      busy:usageView.busy,
      notes:usageView.notes,
      error:usageView.error,
      filter:usageView.filter,
      expandedCards:usageView.expandedCards,
      onFilter:k=>{if(usageView.filter===k)return;usageView.filter=k;usageView.scrollTop=0;usageView.resetScroll=true;render();},
      onToggleExpand:(id,open)=>{if(open)usageView.expandedCards.add(id);else usageView.expandedCards.delete(id);},
      onRefresh:refreshUsage,
      onOpenSwarms:()=>{clearInterval(usageView.timer);usageView.timer=null;usageView.open=false;openSwarms({mode:'excess'});},
      onClose:closeUsage,
      onBodyScroll:e=>{
        const curTop=e.currentTarget.scrollTop;
        if(!usageView.resetScroll){
          if(Math.abs(curTop-(usageView.scrollTop||0))>2){usageView.lastUserScrollAt=Date.now();usageView.scrollGuardGen++;}
          usageView.scrollTop=curTop;
        }
      },
      onUserScrollIntent:()=>{usageView.lastUserScrollAt=Date.now();usageView.scrollGuardGen++;},
    }));
  page.__sheetKey=usageSheetKey();
  sheetEntrance(page,usageView.openedAt||0);
  attachPullToDismiss(page,closeUsage,{
    canDismiss:()=>{
      const body=page.querySelector('.of-usage-body');
      return !body||body.scrollTop<=0;
    },
  });
  const bar=document.querySelector('.owner-topbar');
  if(bar&&window.innerWidth<=760){
    const topPx=Math.max(0,Math.round(bar.getBoundingClientRect().bottom))+'px';
    page.style.top=topPx;
    requestAnimationFrame(()=>{const b=document.querySelector('.owner-topbar');if(b&&page.isConnected&&window.innerWidth<=760)page.style.top=Math.max(0,Math.round(b.getBoundingClientRect().bottom))+'px';});
  }
  return [h('button',{type:'button',class:'of-usage-scrim',tabindex:'-1','aria-label':'Close usage',onclick:closeUsage}),page];
}

function activeSwarmsCount(){
  const list=swarmsView.data&&Array.isArray(swarmsView.data.swarms)?swarmsView.data.swarms:[];
  return list.filter(s=>s.status==='running'||s.status==='synthesizing').length;
}
function swarmRosterQuery(){
  const dr=swarmsView.draft;
  const qs=new URLSearchParams({
    mode:dr.mode||'excess',
    scale:dr.scale||'focused',
    providerDiversity:dr.providerDiversity===false?'0':'1',
    crossModelMatrix:dr.crossModelMatrix===false?'0':'1',
    includePersonal:dr.includePersonal?'1':'0',
  });
  if(dr.scale==='focused'||!dr.scale)qs.set('count',String(dr.workerCount||3));
  if(dr.coordinatorSeatId)qs.set('coordinator',dr.coordinatorSeatId);
  if(dr.goal&&dr.goal.trim())qs.set('goal',dr.goal.trim().slice(0,240));
  return qs.toString();
}
async function readSwarmsRoster({quiet=false}={}){
  if(!S.org||swarmsView.rosterLoading)return;
  swarmsView.rosterLoading=true;
  try{swarmsView.rosterData=await api('GET',orgPath()+'/swarms/roster?'+swarmRosterQuery());}
  catch(e){if(!quiet)swarmsView.error=e&&e.message||'Could not load seat headroom roster.';}
  finally{swarmsView.rosterLoading=false;}
  if(swarmsView.open)scheduleScrollSafeRender(swarmsView);
  else if(quiet)render();
}
async function readSwarmObservatory(swarmId){
  if(!S.org||!swarmId)return;
  const prevKey=swarmsView.open?swarmsSheetKey():'';
  try{
    const [det,tr]=await Promise.all([
      api('GET',orgPath()+'/swarms/'+encodeURIComponent(swarmId)),
      api('GET',orgPath()+'/swarms/'+encodeURIComponent(swarmId)+'/tree'),
    ]);
    if(swarmsView.observatorySwarmId===swarmId){
      swarmsView.observatoryDetail=det&&det.swarm||null;
      swarmsView.observatoryTree=tr&&tr.tree||null;
    }
  }catch(e){swarmsView.error=e&&e.message||'Could not load Swarm Observatory.';}
  if(swarmsView.open&&swarmsSheetKey()!==prevKey)scheduleScrollSafeRender(swarmsView);
}
async function openSwarmObservatory(swarmId){
  swarmsView.viewMode='stage';
  swarmsView.observatorySwarmId=swarmId;
  swarmsView.selectedWorkerId=null;
  swarmsView.obsTab='highlights';
  swarmsView.signalFilter='top';
  swarmsView.showAllSignals=false;
  swarmsView.showFullSynthesis=false;
  swarmsView.observatoryDetail=(swarmsView.data?.swarms||[]).find(s=>s.id===swarmId)||null;
  swarmsView.observatoryTree=null;
  swarmsView.scrollTop=0;
  swarmsView.resetScroll=true;
  render();
  await readSwarmObservatory(swarmId);
}
async function readSwarmsView({background=false}={}){
  if(!S.org)return;
  const prevKey=swarmsView.open?swarmsSheetKey():'';
  try{
    const reqs=[
      api('GET',orgPath()+'/swarms'),
      api('GET',orgPath()+'/swarms/roster?'+swarmRosterQuery()),
    ];
    if(swarmsView.observatorySwarmId){
      reqs.push(api('GET',orgPath()+'/swarms/'+encodeURIComponent(swarmsView.observatorySwarmId)));
      reqs.push(api('GET',orgPath()+'/swarms/'+encodeURIComponent(swarmsView.observatorySwarmId)+'/tree'));
    }
    const [listRes,rosRes,detRes,treeRes]=await Promise.all(reqs);
    swarmsView.data=listRes;
    swarmsView.rosterData=rosRes;
    if(detRes&&detRes.swarm)swarmsView.observatoryDetail=detRes.swarm;
    if(treeRes&&treeRes.tree)swarmsView.observatoryTree=treeRes.tree;
    const list=Array.isArray(listRes?.swarms)?listRes.swarms:[];
    if(swarmsView.viewMode==='stage'&&list.length){
      const curExists=swarmsView.observatorySwarmId&&list.some(s=>s.id===swarmsView.observatorySwarmId);
      if(!curExists){
        const pick=pickDefaultSwarm(list);
        swarmsView.observatorySwarmId=pick.id;
        swarmsView.observatoryDetail=pick;
        swarmsView.observatoryTree=null;
        void readSwarmObservatory(pick.id);
      }else if(!detRes&&swarmsView.observatoryDetail?.id!==swarmsView.observatorySwarmId){
        void readSwarmObservatory(swarmsView.observatorySwarmId);
      }
    }
    swarmsView.error='';
  }catch(e){swarmsView.error=e&&e.message||'Could not load Staffmor Swarms.';}
  if(swarmsView.open){
    if(background&&swarmsSheetKey()===prevKey)return;
    scheduleScrollSafeRender(swarmsView);
  }
}
function openSwarms(prefill=null){
  const hasPrefill=Boolean(prefill&&typeof prefill==='object');
  if(hasPrefill){
    Object.assign(swarmsView.draft,prefill);
    swarmsView.viewMode='launch';
  }else{
    swarmsView.viewMode='stage';
    const list=Array.isArray(swarmsView.data?.swarms)?swarmsView.data.swarms:[];
    if(list.length&&(!swarmsView.observatorySwarmId||!list.some(s=>s.id===swarmsView.observatorySwarmId))){
      const pick=pickDefaultSwarm(list);
      swarmsView.observatorySwarmId=pick.id;
      swarmsView.observatoryDetail=pick;
    }
  }
  const curChan=S.route.view==='channel'?channelById(S.route.channelId):null;
  if(!swarmsView.draft.channelId&&curChan&&curChan.kind==='room')swarmsView.draft.channelId=curChan.id;
  withViewTransition(()=>{swarmsView.open=true;swarmsView.openedAt=performance.now();swarmsView.error='';swarmsView.scrollTop=0;swarmsView.resetScroll=true;render();},()=>{
    if(swarmsView.viewMode==='launch')document.getElementById('swm-goal-input')?.focus({preventScroll:true});
  });
  void readSwarmsView();
  clearInterval(swarmsView.timer);
  swarmsView.timer=setInterval(()=>{if(swarmsView.open)void readSwarmsView({background:true});else{clearInterval(swarmsView.timer);swarmsView.timer=null;}},15000);
}
function closeSwarms(quiet){
  if(!swarmsView.open)return;
  clearInterval(swarmsView.timer);swarmsView.timer=null;
  clearTimeout(swarmsView.deferredPollTimer);swarmsView.deferredPollTimer=null;
  swarmsView.scrollTop=0;swarmsView.resetScroll=false;
  if(quiet){swarmsView.open=false;return;}
  withViewTransition(()=>{swarmsView.open=false;render();},()=>document.getElementById('of-bottom-swarms')?.focus({preventScroll:true}));
}
function parseLocalSwarmCmd(raw){
  const text=String(raw||'').trim();
  if(!/^\/swarm(?:\s|$)/i.test(text))return null;
  const rest=text.replace(/^\/swarm\s*/i,'').trim();
  if(!rest)return {openOnly:true,autoStart:false,mode:'excess',scale:'focused',workerCount:3,createRoom:false,providerDiversity:true,includePersonal:false,goal:''};
  let mode='excess',scale='focused',targetAgents=null,coordinatorSeatId='',autoStart=false,workerCount=3,createRoom=false,providerDiversity=true,includePersonal=false;
  const toks=rest.split(/\s+/),goalToks=[];
  for(let i=0;i<toks.length;i++){
    const t=toks[i];
    if(t==='--go'||t==='--run'||t==='--now'){autoStart=true;continue;}
    if(t==='--excess'||t==='--surplus'||t==='--squeeze'){mode='excess';continue;}
    if(t==='--general'||t==='--balanced'){mode='general';continue;}
    if(t==='--moonshot'||t==='--100'||t==='--massive'){scale='moonshot';targetAgents=100;continue;}
    if(t==='--deep'||t==='--24'){scale='deep';targetAgents=24;continue;}
    if(t==='--focused'){scale='focused';continue;}
    const msc=/^--scale=(focused|deep|moonshot)$/i.exec(t);if(msc){scale=msc[1].toLowerCase();continue;}
    const mta=/^--(?:agents|target)=([0-9]{1,3})$/i.exec(t);if(mta){targetAgents=Number(mta[1]);if(targetAgents>=50)scale='moonshot';else if(targetAgents>=12)scale='deep';continue;}
    const mc=/^--(?:coord|coordinator|master)=([a-z0-9_.-]+)$/i.exec(t);if(mc){coordinatorSeatId=mc[1];continue;}
    if(t==='--room'||t==='--new-room'){createRoom=true;continue;}
    if(t==='--personal'||t==='--all-domains'){includePersonal=true;continue;}
    if(t==='--no-diversity'){providerDiversity=false;continue;}
    const mn=/^(?:--n|--workers)=([0-9]{1,2})$/i.exec(t);
    if(mn){workerCount=Number(mn[1]);continue;}
    if((t==='-n'||t==='--n'||t==='--workers')&&i+1<toks.length&&/^[0-9]{1,2}$/.test(toks[i+1])){workerCount=Number(toks[++i]);continue;}
    goalToks.push(t);
  }
  return {openOnly:false,autoStart,mode,scale,targetAgents,coordinatorSeatId,workerCount,createRoom,providerDiversity,includePersonal,goal:goalToks.join(' ').trim()};
}
async function launchSwarmDirect(opts){
  if(!S.org||swarmsView.busy)return null;
  swarmsView.busy=true;swarmsView.error='';render();
  try{
    const res=await api('POST',orgPath()+'/swarms',opts);
    const sw=res&&res.swarm;
    toast(sw?`Swarm launched: ${sw.metrics?.targetAgents||sw.targetAgents||sw.counts?.total||0} effective agents (${sw.counts?.total||0} squads) in #${sw.channelName||'room'}.`:'Swarm started.',{kind:'success'});
    await refreshOrg();
    if(sw&&swarmsView.open){
      swarmsView.viewMode='stage';
      swarmsView.observatorySwarmId=sw.id;
      swarmsView.observatoryDetail=sw;
      swarmsView.selectedWorkerId=null;
      swarmsView.obsTab='highlights';
    }
    await readSwarmsView();
    return sw;
  }catch(e){
    swarmsView.error=e&&e.message||'Could not start swarm.';
    toast(swarmsView.error,{kind:'error'});
    return null;
  }finally{
    swarmsView.busy=false;
    render();
  }
}
async function launchSwarmFromSheet(){
  const dr=swarmsView.draft;
  const goal=String(dr.goal||'').trim();
  if(!goal)return;
  const slices=dr.showCustomSlices?String(dr.slicesText||'').split('\n').map(s=>s.trim()).filter(Boolean):[];
  const body={
    goal,
    mode:dr.pinnedSeatIds&&dr.pinnedSeatIds.length?'custom':(dr.mode||'excess'),
    scale:dr.scale||'focused',
    workloadClass:dr.workloadClass||'api-research',
    crossModelMatrix:dr.crossModelMatrix!==false,
    requireVerification:Boolean(dr.requireVerification),
    providerDiversity:dr.providerDiversity!==false,
    includePersonal:Boolean(dr.includePersonal),
    createRoom:Boolean(dr.createRoom),
    ...(dr.scale==='focused'&&!(dr.pinnedSeatIds&&dr.pinnedSeatIds.length)?{workerCount:dr.workerCount||3}:{}),
    ...(dr.coordinatorSeatId?{coordinatorSeatId:dr.coordinatorSeatId}:{}),
    ...(dr.channelId&&!dr.createRoom?{channelId:dr.channelId}:{}),
    ...(dr.pinnedSeatIds&&dr.pinnedSeatIds.length?{seatIds:dr.pinnedSeatIds}:{}),
    ...(slices.length?{slices}:{}),
  };
  const sw=await launchSwarmDirect(body);
  if(sw){
    swarmsView.draft.goal='';
    swarmsView.draft.slicesText='';
    swarmsView.draft.pinnedSeatIds=[];
    render();
  }
}
async function runSwarmAction(swarmId,pathSuffix,body,successMsg){
  if(!S.org||swarmsView.busySwarmId)return null;
  swarmsView.busySwarmId=swarmId;swarmsView.error='';render();
  try{
    const res=await api('POST',orgPath()+'/swarms/'+encodeURIComponent(swarmId)+pathSuffix,body||{});
    if(successMsg)toast(successMsg,{kind:'success'});
    await readSwarmsView();
    return res;
  }catch(e){
    swarmsView.error=e&&e.message||'Swarm action failed.';
    toast(swarmsView.error,{kind:'error'});
    return null;
  }finally{
    swarmsView.busySwarmId=null;
    if(swarmsView.open)render();
  }
}
function swarmsSheet(){
  if(!swarmsView.open)return null;
  const rooms=(S.org?.channels||[]).filter(c=>c.kind==='room'&&c.domain!=='personal');
  const curChan=S.route.view==='channel'?channelById(S.route.channelId):null;
  const currentRoomId=curChan&&curChan.kind==='room'?curChan.id:(rooms.find(r=>r.name==='general')?.id||rooms[0]?.id||'');
  const swarmList=swarmsView.data?.swarms||[];
  const resolvedId=swarmsView.observatorySwarmId||pickDefaultSwarm(swarmList)?.id||null;
  const obsSwarm=resolvedId?(swarmsView.observatoryDetail?.id===resolvedId?swarmsView.observatoryDetail:(swarmList.find(s=>s.id===resolvedId)||null)):null;
  const setMode=next=>{
    swarmsView.viewMode=next;
    swarmsView.scrollTop=0;
    swarmsView.resetScroll=true;
    render();
    if(next==='launch'){
      void readSwarmsRoster({quiet:true});
      requestAnimationFrame(()=>document.getElementById('swm-goal-input')?.focus({preventScroll:true}));
    }else if(next==='stage'&&resolvedId&&swarmsView.observatoryDetail?.id!==resolvedId){
      void readSwarmObservatory(resolvedId);
    }
  };
  const page=h('div',{class:'of of-swarms-sheet',id:'of-swarms-sheet',role:'dialog','aria-modal':'true','aria-labelledby':'of-swarms-title',onkeydown:e=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();e.stopPropagation();if(swarmsView.viewMode!=='stage'&&swarmList.length){setMode('stage');}else closeSwarms();}}},
    ofSwarmsView(h,{
      data:swarmsView.data,
      rosterData:swarmsView.rosterData,
      draft:swarmsView.draft,
      error:swarmsView.error,
      busy:swarmsView.busy,
      busySwarmId:swarmsView.busySwarmId,
      viewMode:swarmsView.viewMode,
      observatorySwarm:obsSwarm,
      observatoryTree:swarmsView.observatoryTree,
      selectedWorkerId:swarmsView.selectedWorkerId,
      motionPaused:swarmsView.motionPaused,
      obsTab:swarmsView.obsTab,
      signalFilter:swarmsView.signalFilter,
      showAllSignals:swarmsView.showAllSignals,
      showFullSynthesis:swarmsView.showFullSynthesis,
      launcherTuningOpen:swarmsView.launcherTuningOpen,
      rooms,
      currentRoomId,
      onDraftChange:patch=>{
        const rosterChanged='mode' in patch||'scale' in patch||'workerCount' in patch||'coordinatorSeatId' in patch||'providerDiversity' in patch||'crossModelMatrix' in patch||'includePersonal' in patch;
        Object.assign(swarmsView.draft,patch);
        render();
        if(rosterChanged)void readSwarmsRoster();
      },
      onTogglePinSeat:seatId=>{
        const cur=new Set(swarmsView.draft.pinnedSeatIds||[]);
        if(cur.has(seatId))cur.delete(seatId);else cur.add(seatId);
        swarmsView.draft.pinnedSeatIds=[...cur];
        render();
      },
      onResetPins:()=>{swarmsView.draft.pinnedSeatIds=[];render();},
      onLaunch:()=>void launchSwarmFromSheet(),
      onRefresh:()=>void readSwarmsView(),
      onClose:()=>closeSwarms(),
      onSetViewMode:setMode,
      onOpenObservatory:id=>void openSwarmObservatory(id),
      onCloseObservatory:()=>setMode('history'),
      onSelectWorker:wid=>{swarmsView.selectedWorkerId=swarmsView.selectedWorkerId===wid?null:wid;render();},
      onToggleMotion:()=>{swarmsView.motionPaused=!swarmsView.motionPaused;render();},
      onObsTabChange:tab=>{swarmsView.obsTab=tab;render();},
      onSignalFilterChange:flt=>{swarmsView.signalFilter=flt;swarmsView.showAllSignals=false;render();},
      onToggleAllSignals:()=>{swarmsView.showAllSignals=!swarmsView.showAllSignals;render();},
      onToggleFullSynthesis:()=>{swarmsView.showFullSynthesis=!swarmsView.showFullSynthesis;render();},
      onToggleLauncherTuning:open=>{swarmsView.launcherTuningOpen=Boolean(open);},
      onOpenThread:sw=>{closeSwarms(true);go(chatHref(sw.channelId,sw.rootMessageId||null));},
      onAddWorker:id=>void runSwarmAction(id,'/workers',{},'Drafted next highest-headroom seat into swarm.'),
      onFailoverWorker:(id,wid)=>void runSwarmAction(id,'/workers/'+encodeURIComponent(wid)+'/failover',{reason:'Reassigned to next highest-headroom backup seat'},'Failed over slice to next best-quota seat.'),
      onSpawnBranch:async (sw,opts)=>{
        const res=await runSwarmAction(sw.id,'/branch',opts,'Spawned Wave '+((sw.waveNumber||1)+1)+' cross-model branch!');
        if(res&&res.branch)void openSwarmObservatory(res.branch.id);
      },
      onSpawnVerifier:async sw=>{
        const res=await runSwarmAction(sw.id,'/branch',{role:'verifier',scale:'focused',goal:`Blind cross-model verification of Wave ${sw.waveNumber||1} deliverables for: ${sw.title}`},'Launched Wave '+((sw.waveNumber||1)+1)+' cross-model Blind Verifier!');
        if(res&&res.branch)void openSwarmObservatory(res.branch.id);
      },
      onVerifyPass:id=>void runSwarmAction(id,'/verify',{status:'pass',note:'Verified from Swarm Observatory'},'Blind verification gate marked PASS ✓'),
      onSynthesize:id=>void runSwarmAction(id,'/synthesize',{},'Synthesis requested from Swarm Master.'),
      onStop:id=>void runSwarmAction(id,'/stop',{reason:'Stopped by owner'},'Swarm stopped.'),
      onBodyScroll:e=>{
        const curTop=e.currentTarget.scrollTop;
        if(!swarmsView.resetScroll){
          if(Math.abs(curTop-(swarmsView.scrollTop||0))>2){swarmsView.lastUserScrollAt=Date.now();swarmsView.scrollGuardGen++;}
          swarmsView.scrollTop=curTop;
        }
      },
      onUserScrollIntent:()=>{swarmsView.lastUserScrollAt=Date.now();swarmsView.scrollGuardGen++;},
    }));
  page.__sheetKey=swarmsSheetKey();
  sheetEntrance(page,swarmsView.openedAt||0);
  attachPullToDismiss(page,()=>closeSwarms(),{canDismiss:()=>{const b=page.querySelector('.swm-body');return !b||b.scrollTop<=0;}});
  const bar=document.querySelector('.owner-topbar');
  if(bar&&window.innerWidth<=760){page.style.top=Math.max(0,Math.round(bar.getBoundingClientRect().bottom))+'px';}
  return [h('button',{type:'button',class:'of-swarms-scrim',tabindex:'-1','aria-label':'Close Swarms',onclick:()=>closeSwarms()}),page];
}

const desktopView = { seatId: null, channelId: null, poll: null, view: null, drawn: null, keys: '', rows: [], whole: false, missed: 0, nodes: new Map() };
function closeDesktopWindow() {
  if (desktopView.poll) clearInterval(desktopView.poll);
  Object.assign(desktopView, { poll: null, reading: null, seatId: null, channelId: null, view: null, drawn: null, keys: '', rows: [], missed: 0 }); desktopView.nodes.clear();
}
function desktopElapsed(since) {
  const t = Date.parse(since || ''); if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + (s % 60) + 's';
}
function localLinkNodes(label, raw) {
  let path = String(raw).trim().replace(/^file:\/\//, '');
  try { path = decodeURIComponent(path); } catch {   }
  const base = path.replace(/\/+$/, '').split('/').pop(), lab = String(label).replace(/^[`* ]+|[`* ]+$/g, '');
  const code = h('code', { class: 'dm-path' }, path);
  return lab === '' || lab === base || lab === path ? [code] : [label + ' (', code, ')'];
}
function desktopTextNodes(text) {
  const src = stripMirrorPrefix(text);
  const nodes = [];
  const re = /\*\*\*([^*]+(?:\*(?!\*\*)[^*]*)*)\*\*\*|\*\*([^*]+(?:\*(?!\*)[^*]*)*)\*\*|\*([^*\n]+?)\*|\[([^\]\n]{0,240})\]\((?:(https?:\/\/[^\s)]+|#\/?[^\s)]+)|<((?:\/|~\/|file:\/\/)[^>\n]+)>|((?:\/|~\/|file:\/\/)[^)\n]+?))\)|(https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*)/g;
  const pushInlineProse = (prose) => {
    let at = 0;
    for (const m of prose.matchAll(re)) {
      if (m.index > at) nodes.push(prose.slice(at, m.index));
      if (m[1] !== undefined) nodes.push(h('strong', null, h('em', null, m[1])));
      else if (m[2] !== undefined) nodes.push(h('strong', null, m[2]));
      else if (m[3] !== undefined) nodes.push(h('em', null, m[3]));
      else if (m[5] !== undefined) {
        const ext = /^https?:\/\//i.test(m[5]) && !/^https?:\/\/(?:(?:www\.)?staffmor\.com\/office\/?|relay\.staffmor\.com\/(?:office\/?)?)/i.test(m[5]);
        nodes.push(h('a', ext ? { href: m[5], target: '_blank', rel: 'noopener noreferrer' } : { href: m[5] }, m[4]));
      }
      else if (m[8] !== undefined) {
        let url = m[8], trail = '';
        while (/[.,;:!?'"\]]$/.test(url)) { trail = url.slice(-1) + trail; url = url.slice(0, -1); }
        const ext = !/^https?:\/\/(?:(?:www\.)?staffmor\.com\/office\/?|relay\.staffmor\.com\/(?:office\/?)?)/i.test(url);
        nodes.push(h('a', ext ? { href: url, target: '_blank', rel: 'noopener noreferrer' } : { href: url }, url));
        if (trail) nodes.push(trail);
      }
      else nodes.push(...localLinkNodes(m[4], m[6] ?? m[7]));
      at = m.index + m[0].length;
    }
    if (at < prose.length) nodes.push(prose.slice(at));
  };
  const segments = splitCodeFences(src);
  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    if (seg.type === 'fence') {
      nodes.push(renderCodeBlock(h, seg.code, { lang: seg.lang, inlineParent: true }));
      continue;
    }
    let chunk = seg.text;
    if (si > 0 && segments[si - 1].type === 'fence') chunk = chunk.replace(/^\n/, '');
    if (si + 1 < segments.length && segments[si + 1].type === 'fence') chunk = chunk.replace(/\n$/, '');
    if (!chunk) continue;
    for (const part of splitInlineCodeSpans(chunk)) {
      if (part.type === 'code') nodes.push(h('code', { class: 'of-inline-code' }, part.code));
      else pushInlineProse(part.text);
    }
  }
  return nodes;
}
function linkifyPlainText(text) {
  const src = stripMirrorPrefix(text);
  if (!/https?:\/\//i.test(src)) return src;
  const re = /(https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*)/gi;
  const nodes = [];
  let at = 0;
  for (const m of src.matchAll(re)) {
    if (m.index > at) nodes.push(src.slice(at, m.index));
    let url = m[1], trail = '';
    while (/[.,;:!?'"\]]$/.test(url)) { trail = url.slice(-1) + trail; url = url.slice(0, -1); }
    const ext = !/^https?:\/\/(?:(?:www\.)?staffmor\.com\/office\/?|relay\.staffmor\.com\/(?:office\/?)?)/i.test(url);
    nodes.push(h('a', ext ? { href: url, target: '_blank', rel: 'noopener noreferrer' } : { href: url }, url));
    if (trail) nodes.push(trail);
    at = m.index + m[0].length;
  }
  if (at < src.length) nodes.push(src.slice(at));
  return nodes;
}
function desktopBlocks(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  const LI = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const isRule = (l) => /^ {0,3}([-*_])( *\1){2,} *$/.test(l);
  const isRow = (l) => /^\s*\|.*\|\s*$/.test(l);
  const isSep = (l) => /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{0,}:?\s*\|?\s*$/.test(l) && l.includes('-');
  const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const withBreaks = (ls) => ls.flatMap((l, n) => (n ? [h('br'), ...desktopTextNodes(l)] : desktopTextNodes(l)));
  const special = (l, next) => /^\s*(?:`{3,}|~{3,})/.test(l) || /^#{1,6}\s/.test(l) || isRule(l) || LI.test(l) || /^\s*>/.test(l) || (isRow(l) && next !== undefined && isSep(next));
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const openFence = /^\s*(`{3,}|~{3,})([^\n]*)$/.exec(l);
    if (openFence && (openFence[1][0] === '~' || !openFence[2].includes('`'))) {
      const fChar = openFence[1][0], fLen = openFence[1].length, lang = openFence[2].trim().split(/\s+/)[0] || '';
      const closeRe = new RegExp('^\\s*' + fChar + '{' + fLen + ',}\\s*$');
      const body = []; i++;
      while (i < lines.length && !closeRe.test(lines[i])) body.push(lines[i++]);
      if (i < lines.length) i++;
      out.push(renderCodeBlock(h, plainCodeText(body.join('\n')), { lang, inlineParent: false, blockClass: 'dw-code' })); continue;
    }
    const hd = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (hd) { out.push(h('p', { class: 'dw-h dw-h' + Math.min(hd[1].length, 4), role: 'heading', 'aria-level': String(hd[1].length) }, ...desktopTextNodes(hd[2]))); i++; continue; }
    if (isRule(l)) { out.push(h('hr', { class: 'dw-rule' })); i++; continue; }
    if (isRow(l) && i + 1 < lines.length && isSep(lines[i + 1])) {
      const head = cells(l), align = cells(lines[i + 1]).map((c) => (/:$/.test(c) ? (/^:/.test(c) ? 'is-center' : 'is-right') : null));
      i += 2; const rows = [];
      while (i < lines.length && isRow(lines[i])) rows.push(cells(lines[i++]));
      out.push(h('div', { class: 'dw-table-wrap' }, h('table', { class: 'dw-table' },
        h('thead', null, h('tr', null, head.map((c, n) => h('th', { class: align[n] }, ...desktopTextNodes(c))))),
        h('tbody', null, rows.map((r) => h('tr', null, head.map((_, n) => h('td', { class: align[n] }, ...desktopTextNodes(r[n] ?? '')))))))));
      continue;
    }
    if (/^\s*>/.test(l)) {
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*> ?/, ''));
      out.push(h('blockquote', { class: 'dw-quote' }, ...desktopBlocks(q.join('\n')))); continue;
    }
    if (LI.test(l)) {
      const stack = [];
      while (i < lines.length) {
        const m = LI.exec(lines[i]);
        if (!m) {
          if (!lines[i].trim()) { let j = i + 1; while (j < lines.length && !lines[j].trim()) j++; if (j < lines.length && LI.test(lines[j])) { i = j; continue; } break; }
          if (/^\s+\S/.test(lines[i]) && stack.length && !special(lines[i], lines[i + 1])) { const li = stack[stack.length - 1].li; li.append(h('br'), ...desktopTextNodes(lines[i].trim())); i++; continue; }
          break;
        }
        const ind = m[1].replace(/\t/g, '    ').length, ord = /\d/.test(m[2]);
        while (stack.length && ind < stack[stack.length - 1].ind) stack.pop();
        let top = stack[stack.length - 1];
        if (!top || ind > top.ind || top.ord !== ord) {
          const list = ord ? h('ol', { class: 'dw-list', start: parseInt(m[2], 10) !== 1 ? parseInt(m[2], 10) : null }) : h('ul', { class: 'dw-list' });
          if (top && ind <= top.ind) stack.pop();
          const parent = stack[stack.length - 1];
          if (parent && parent.li) parent.li.append(list); else out.push(list);
          top = { ind, ord, list, li: null }; stack.push(top);
        }
        top.li = h('li', null, ...desktopTextNodes(m[3])); top.list.append(top.li); i++;
      }
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !(para.length && special(lines[i], lines[i + 1]))) para.push(lines[i++]);
    out.push(h('p', null, ...withBreaks(para)));
  }
  return out;
}
function dmSessionSeat(channel) {
  if (!channel || channel.kind !== 'direct' || !channel.seatId || S.owner !== true || S.route.selectedTaskId || S.route.threadId) return null;
  const seat = seatById(channel.seatId);
  return seat && (seat.platform === 'claude' || seat.platform === 'chatgpt' || seat.platform === 'connector') ? seat : null;
}
function dmSessionFollow(channel) {
  const seat = dmSessionSeat(channel);
  if (!seat) return null;
  if (desktopView.seatId !== seat.id) {
    closeDesktopWindow(); desktopView.seatId = seat.id;
    void readDesktopWindow();
    desktopView.poll = setInterval(() => {
      const c = S.route.view === 'channel' ? channelById(S.route.channelId) : null;
      if (!c || dmSessionSeat(c)?.id !== desktopView.seatId) { if (++desktopView.missed > 1) closeDesktopWindow(); return; }
      desktopView.missed = 0; if (!document.hidden) void readDesktopWindow();
    }, 2000);
  }
  return seat;
}
const sessionNorm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
function sessionPlaces(view, rows, whole, channelId) {
  const placed = [], used = new Set(), first = rows.length ? Date.parse(rows[0].createdAt) : Infinity;
  const rowAt = rows.map((m) => Date.parse(m.createdAt));
  const showOfficeTurns = currentDmFilters().office !== false;
  const turns = ((view && view.turns) || []).filter((t) => showOfficeTurns || t.via !== 'team');
  const rowChannels = [...new Set(rows.map((m) => (m && typeof m.channelId === 'string' ? m.channelId : '')).filter(Boolean))];
  const dmChannelId = typeof channelId === 'string' && channelId ? channelId : (rowChannels.length === 1 ? rowChannels[0] : null);
  const inDm = (m) => !dmChannelId || !m.channelId || m.channelId === dmChannelId;
  const sameThread = (a, b) => !b.replyTo || b.replyTo === a.id || (a.replyTo && b.replyTo === a.replyTo);
  const hisRow = new Map(), span = new Set(), foreign = new Set();
  const lastTurn = turns.length ? turns[turns.length - 1] : null;
  const answerOf = (r) => {
    let last = -1;
    for (let k = r + 1; k < rows.length; k++) {
      if (!inDm(rows[k])) continue;
      if (rows[k].author === 'owner') break;
      if (rows[k].author === 'assistant' && sameThread(rows[r], rows[k])) last = k;
    }
    return last;
  };
  const nextOwnerOf = (r) => {
    for (let k = r + 1; k < rows.length; k++) if (inDm(rows[k]) && rows[k].author === 'owner') return k;
    return -1;
  };
  for (const turn of turns) {
    if (!turn.via) continue;
    if (turn.channelId && dmChannelId && turn.channelId !== dmChannelId) { foreign.add(turn); continue; }
    if (turn.messageId) {
      const r = rows.findIndex((m) => m.id === turn.messageId && !used.has(m.id) && inDm(m));
      if (r >= 0) {
        used.add(rows[r].id); hisRow.set(turn, r);
        const a = answerOf(r); for (let k = r; k <= (a < 0 ? r : a); k++) if (inDm(rows[k])) span.add(k);
      } else {
        foreign.add(turn);
      }
      continue;
    }
    const at = Date.parse(turn.at); if (!Number.isFinite(at) || (!whole && at < first - 60e3)) continue;
    const want = sessionNorm(turn.user).slice(0, 120);
    for (let r = 0; want && r < rows.length; r++) { const m = rows[r];
      if (inDm(m) && m.author === 'owner' && !used.has(m.id) && Math.abs(rowAt[r] - at) < 6 * 3600e3 && (sessionNorm(m.text).slice(0, 120) === want || (want.length > 24 && sessionNorm(m.text).startsWith(want.slice(0, 60))))) {
        used.add(m.id); hisRow.set(turn, r); const a = answerOf(r); for (let k = r; k <= (a < 0 ? r : a); k++) if (inDm(rows[k])) span.add(k); break; } }
  }
  for (const turn of turns) {
    if (foreign.has(turn)) continue;
    if (turn.via && (turn.channelId || turn.messageId) && !hisRow.has(turn)) continue;
    const at = Date.parse(turn.at);
    let anchor = hisRow.has(turn) ? hisRow.get(turn) : -1, his = anchor >= 0;
    if (!his && (!Number.isFinite(at) || (!whole && at < first - 60e3))) continue;
    const answer = his ? answerOf(anchor) : -1;
    if (anchor < 0) for (let r = rows.length - 1; r >= 0; r--) if (rowAt[r] <= at) { anchor = r; break; }
    if (anchor < 0 && !whole) continue;
    const narr = turn.narration || [], times = turn.narrationAt || [], steps = turn.steps || [];
    const placedSteps = steps.length && steps.every((x) => Number.isInteger(x.after));
    const pieces = []; let last = Number.isFinite(at) ? at : (anchor >= 0 ? rowAt[anchor] : 0);  
    const stepAt = (x) => { const t = Date.parse(x.at); return Number.isFinite(t) ? t : last; };
    for (let k = 0; k <= narr.length; k++) {
      if (placedSteps) for (const x of steps) if (x.after === k) { last = stepAt(x); pieces.push({ kind: 'step', x, t: last }); }
      if (k < narr.length) { const t = Date.parse(times[k]); if (Number.isFinite(t)) last = t; pieces.push({ kind: 'line', k, t: last }); }
    }
    if (!placedSteps) for (const x of steps) pieces.push({ kind: 'step', x, t: stepAt(x) });
    const working = his && !turn.done, nextOwner = his ? nextOwnerOf(anchor) : -1, queuedAt = nextOwner;
    const ownRow = (k) => inDm(rows[k]) && (queuedAt < 0 || k < queuedAt || (rows[k].author === 'assistant' && rows[k].replyTo === rows[anchor].id));
    const replies = []; if (working) for (let k = anchor + 1; k < rows.length; k++) if (ownRow(k) && rows[k].author === 'assistant' && sameThread(rows[anchor], rows[k])) replies.push(k);
    const nonPickupReplies = replies.filter((k) => !['pickup', 'progress'].includes(rows[k]?.context?.turnPhase));
    const final = nonPickupReplies.length > 1 ? nonPickupReplies[nonPickupReplies.length - 1] : (nonPickupReplies.length === 1 && replies.length > 1 ? nonPickupReplies[0] : -1);
    const workAfterFinal = final >= 0 && (
      (view && view.live && turn === lastTurn && Date.parse(view.live.since || view.live.turnAt) > rowAt[final]) ||
      steps.some((x) => { const st = Date.parse(x.at); return Number.isFinite(st) && st > rowAt[final]; })
    );
    const workAfterAnswer = !working && his && answer >= 0 && (
      (view && view.live && turn === lastTurn && Date.parse(view.live.since || view.live.turnAt) > rowAt[answer]) ||
      steps.some((x) => {
        const st = Date.parse(x.at);
        return Number.isFinite(st) && st > rowAt[answer] + 2000 && (nextOwner < 0 || st < rowAt[nextOwner]);
      })
    );
    const cutoff = !his ? -1 : !working ? (workAfterAnswer ? nextOwner : answer) : (final >= 0 && !workAfterFinal ? final : -1);
    const where = (t) => { let r = anchor; for (let k = anchor + 1; k < rows.length && rowAt[k] <= t; k++) if (!his || ownRow(k)) r = k; return r; };
    const segs = []; let seg = null;
    for (const pc of pieces) { const r = Math.max(seg ? seg.r : anchor, where(pc.t));
      if (his ? cutoff >= 0 && r >= cutoff : span.has(r)) continue;
      if (!seg || seg.r !== r) { seg = { r, pieces: [] }; segs.push(seg); } seg.pieces.push(pc); }
    if ((!segs.length || segs[0].r !== anchor) && (his || !span.has(anchor))) segs.unshift({ r: anchor, pieces: [] });
    if (!segs.length) continue;
    segs.forEach((g, n) => {
      const lines = g.pieces.filter((pc) => pc.kind === 'line'), base = lines.length ? lines[0].k : 0;
      const part = { key: turn.key + (n ? '#' + n : ''), at: turn.at, via: turn.via, done: turn.done,
        user: n ? '' : turn.user, images: n ? undefined : turn.images,
        narration: lines.map((pc) => narr[pc.k]),
        steps: g.pieces.filter((pc) => pc.kind === 'step').map((pc) => (placedSteps ? { ...pc.x, after: Math.max(0, pc.x.after - base) } : pc.x)),
        tasks: n === segs.length - 1 ? turn.tasks : null };
      if (n && !part.narration.length && !part.steps.length) return;
      placed.push({ turn: part, anchorId: g.r < 0 ? '' : rows[g.r].id, showUser: !his && n === 0 });
    });
  }
  return placed;
}
const sessionKeys = (view, places) => (places || []).map((p) => p.turn.key + '>' + p.anchorId + (p.showUser ? '+u' : '')).join(',') + (view && view.live ? '|live' : '');
function sessionInline(channel, ordered, avatar) {
  const seat = dmSessionFollow(channel), view = seat && desktopView.view;
  const rows = ordered.filter((m) => Number.isFinite(Date.parse(m.createdAt)));  
  const page = latestPage(channel.id), whole = Boolean(page && S.messages.has(channel.id) && !page.more);  
  const places = view && view.turns ? sessionPlaces(view, rows, whole, channel.id) : [];
  desktopView.channelId = channel.id; desktopView.rows = rows; desktopView.whole = whole; desktopView.keys = sessionKeys(view, places);
  if (!places.length && !(view && view.live && !rows.length)) return null;
  const after = new Map(), activeTurnKeys = new Set(); let since = Infinity;
  for (const p of places) {
    activeTurnKeys.add(p.turn.key);
    const node = sessionTurnNode(p.turn, p.showUser);
    if (!after.has(p.anchorId)) after.set(p.anchorId, []);
    after.get(p.anchorId).push(node); since = Math.min(since, Date.parse(p.turn.at));
  }
  for (const key of desktopView.nodes.keys()) if (!activeTurnKeys.has(key)) desktopView.nodes.delete(key);
  if (!after.size && rows.length) return null;
  const live = view.live ? h('div', { class: 'office-dm-reply-progress ds-live', role: 'status' }, avatar,
    h('div', { class: 'ds-live-line' }, h('span', { class: 'ds-dot', 'aria-hidden': 'true' }), h('span', { class: 'ds-live-name', title: view.live.label || '' }, 'Working · ' + (view.live.name || view.live.label || '')),
      h('time', { class: 'ds-timer', 'data-th-since': view.live.since || view.live.turnAt }, desktopElapsed(view.live.since || view.live.turnAt)))) : null;
  return { after, since, live };
}
function sessionTurnNode(turn, showUser) {
  let node = desktopView.nodes.get(turn.key);
  if (!node) { node = h('div', { class: 'ds-turn', 'data-turn': turn.key }); desktopView.nodes.set(turn.key, node); }
  const sig = JSON.stringify(turn) + (showUser ? '+u' : '');
  node.__showUser = showUser;
  if (node.__sig !== sig) { node.__sig = sig; drawSessionTurn(node, turn, showUser); }
  return node;
}
const stepBase = (p) => { const parts = String(p).replace(/\/+$/, '').split('/').filter(Boolean); return parts.length ? parts[parts.length - 1] : String(p); };
const stepShortPaths = (t) => String(t ?? '').replace(/(["'])((?:~|\/)[^"'\n]*\/[^"'\n]*)\1/g, (_, q, p) => stepBase(p)).replace(/(^|[\s=(:<>|;&])((?:~\/|\/)[^\s"'|;&<>()]+)/g, (_, pre, p) => pre + stepBase(p));
function sessionStepParts(st) {
  const name = st.name || '', rest = !st.target && st.label && st.label !== name && st.label.startsWith(name + ' ') ? st.label.slice(name.length + 1) : '';
  const target = st.target || (rest ? stepShortPaths(rest).replace(/\s+/g, ' ').trim().slice(0, 60) : '');
  const detail = st.detail || (rest && rest !== target ? rest : '');
  return { name: name || st.label || '', target, detail };
}
function sessionStepRow(st, k, opened) {
  const { name, target, detail } = sessionStepParts(st), cls = 'dw-step' + (st.ok === false ? ' is-failed' : '');
  const head = [h('b', null, name), target ? h('span', { class: 'th-target' }, ' · ' + target) : null];
  if (!detail) return h('p', { class: cls }, head);
  const dk = k + ':d:' + (st.at || '') + ':' + name + ':' + target;
  return h('details', { class: cls + ' dw-step-more', 'data-k': dk, open: opened && opened.has(dk) ? true : null }, h('summary', null, head), h('pre', { class: 'th-detail' }, detail));
}
function drawSessionTurn(node, turn, showUser) {
  const opened = new Set([...node.querySelectorAll('details[data-k][open]')].map((d) => d.dataset.k));  
  node.replaceChildren();
  const orgId = S.org && S.org.org.id;
  const summary = /^This session is being continued from a previous conversation/.test(turn.user || '');
  if (showUser && !summary && (turn.user || (turn.images && turn.images.length))) {
    const mine = h('div', { class: 'ds-user' }, turn.user ? h('p', null, turn.user) : null);
    if (turn.images && turn.images.length && orgId) mine.append(h('div', { class: 'dw-images' }, turn.images.map((im) => desktopImage(orgId, desktopView.seatId, im))));
    const at = Date.parse(turn.at), when = Number.isFinite(at) ? new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    node.append(h('div', { class: 'ds-user-head' }, h('strong', null, 'You'), when ? h('time', { datetime: turn.at }, when) : null), h('div', { class: 'ds-user-row' }, mine));
  }
  const work = h('div', { class: 'ds-work' });
  for (const line of turn.narration || []) work.append(h('div', { class: 'dw-narration dw-md' }, ...desktopBlocks(line)));
  if (turn.steps && turn.steps.length) {
    const steps = turn.steps, placed = steps.every((s) => Number.isInteger(s.after));
    const group = (list, k) => { const failed = list.filter((x) => x.ok === false).length;
      const det = h('details', { class: 'dw-steps' + (failed ? ' has-failed' : ''), 'data-k': k, open: opened.has(k) ? true : null }, h('summary', null, 'Ran ' + list.length + (list.length === 1 ? ' step' : ' steps') + (failed ? ' (' + failed + ' failed)' : '')));
      for (const st of list) det.append(sessionStepRow(st, k, opened));
      return det; };
    if (!placed) work.append(group(steps, turn.key + ':all'));
    else { const lines = [...work.querySelectorAll(':scope > .dw-narration')]; let i = 0;
      while (i < steps.length) { const at = steps[i].after, run = []; while (i < steps.length && steps[i].after === at) run.push(steps[i++]);
        const before = lines[at], g = group(run, turn.key + ':' + at); if (before) work.insertBefore(g, before); else work.append(g); } }
  }
  if (turn.tasks && turn.tasks.length) {
    const list = h('div', { class: 'dw-tasks' });
    for (const t of turn.tasks) list.append(h('p', { class: 'dw-task is-' + t.status }, t.text));
    work.append(list);
  }
  if (work.childNodes.length) node.append(work);
}
function drawDesktopWindow(name, data) {
  const view = (data && data.view) || null, sig = JSON.stringify(view);
  if (sig === desktopView.drawn) return;
  desktopView.drawn = sig; desktopView.view = view;
  const feed = document.querySelector('.conversation .feed'); if (!feed) return;
  const places = view && view.turns ? sessionPlaces(view, desktopView.rows || [], desktopView.whole, desktopView.channelId) : [];
  if (sessionKeys(view, places) !== desktopView.keys) { render(); return; }
  const end = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60;
  for (const p of places) { const n = desktopView.nodes.get(p.turn.key); if (n && n.isConnected) sessionTurnNode(p.turn, p.showUser); }
  const name2 = feed.querySelector('.ds-live .ds-live-name'); if (name2 && view && view.live) { name2.textContent = 'Working · ' + (view.live.name || view.live.label || ''); name2.title = view.live.label || ''; }
  const timer = feed.querySelector('.ds-live .ds-timer'); if (timer && view && view.live) timer.dataset.thSince = view.live.since || view.live.turnAt;
  if (end) feed.scrollTop = feed.scrollHeight;
}
function desktopImage(orgId, seatId, im) {
  const src = '/api/orgs/' + encodeURIComponent(orgId) + '/desktop-image/' + encodeURIComponent(seatId) + '/' + encodeURIComponent(im.id);
  const img = h('img', { src, alt: 'Image', loading: 'lazy', decoding: 'async' });
  let tries = 0; img.addEventListener('error', () => { if (++tries <= 5) setTimeout(() => { img.src = src + '?t=' + tries; }, 2000 * tries); });
  return h('a', { class: 'dw-image', href: src, target: '_blank', rel: 'noopener' }, img);
}
async function readDesktopWindow() {
  if (!desktopView.seatId || !S.org) return;
  const seatId = desktopView.seatId, orgId = S.org.org.id, at = Date.now();
  const pending = desktopView.reading;
  if (pending?.seatId === seatId && pending.orgId === orgId && at >= pending.at && at - pending.at < 10000) return;
  const request = desktopView.reading = { seatId, orgId, at };
  try {
    const data = await api('GET', '/api/orgs/' + encodeURIComponent(orgId) + '/desktop-view/' + encodeURIComponent(seatId));
    if (desktopView.reading === request && desktopView.seatId === seatId && S.org?.org.id === orgId) drawDesktopWindow(data.name, data);
  } catch { /* the next tick retries */ }
  finally { if (desktopView.reading === request) desktopView.reading = null; }
}
const thoughtsPath=(org,viewer)=>'/api/orgs/'+encodeURIComponent(org)+'/thoughts'+(viewer?'/'+encodeURIComponent(viewer):'');
function thoughtsTake(d){
  if(!d)return;
  if(Array.isArray(d.lines)){const have=new Set(thoughtsView.lines.map(l=>l.n));for(const l of d.lines)if(!have.has(l.n))thoughtsView.lines.push(l);
    thoughtsView.lines.sort((a,b)=>a.n-b.n);if(thoughtsView.lines.length>400)thoughtsView.lines.splice(0,thoughtsView.lines.length-400);}
  if(typeof d.state==='string')thoughtsView.state=d.state;
  if(Number.isFinite(d.through))thoughtsView.through=Math.max(thoughtsView.through,d.through);
  if(typeof d.turnAt==='string'||d.turnAt===null)thoughtsView.turnAt=d.turnAt;
  if(Number.isFinite(d.turnFrom))thoughtsView.turnFrom=d.turnFrom;
}
async function openThoughts(seatId,attempt=1){
  if(!S.org||S.owner!==true)return;
  if(attempt===1){stashThoughts(); clearInterval(thoughtsView.poll);}
  const had=attempt===1?restoreThoughts(seatId):(thoughtsView.lines.length>0);
  const want=attempt===1?performance.now():thoughtsView.openedAt;
  if(attempt===1){Object.assign(thoughtsView,{open:true,openedAt:want,org:S.org.org.id,seatId,state:had?thoughtsView.state:'opening'});if(had)render();}
  try{
    if(thoughtsView.viewer){ await readThoughts(); }
    else { const d=await api('POST',thoughtsPath(thoughtsView.org),{seatId}); if(!thoughtsView.open||thoughtsView.openedAt!==want)return; thoughtsView.viewer=d.viewer||null;thoughtsTake(d); stashThoughts(); }
    if(thoughtsView.state==='live'){clearInterval(thoughtsView.poll);thoughtsView.poll=setInterval(()=>{if(!live||live.readyState!==1)void readThoughts();},2000);}
  }catch(e){
    if(thoughtsView.openedAt===want){
      const dec=thoughtsOpenErrorDecision({hadCache:had,attempt,status:e?.status});
      if(dec.retry){setTimeout(()=>{if(thoughtsView.open&&thoughtsView.openedAt===want&&thoughtsView.seatId===seatId)void openThoughts(seatId,attempt+1);},dec.delayMs);return;}
      if(dec.showError)thoughtsView.state='error';
    }
  }
  if(thoughtsView.open&&thoughtsView.openedAt===want)render();
}
async function readThoughts(){
  if(!thoughtsView.open||!thoughtsView.viewer||thoughtsView.reading)return;
  thoughtsView.reading=true;const viewer=thoughtsView.viewer;
  try{
    const d=await api('GET',thoughtsPath(thoughtsView.org,viewer)+'?after='+thoughtsView.through);
    if(thoughtsView.viewer===viewer){const before=thoughtsView.through,state=thoughtsView.state,turnAt=thoughtsView.turnAt,turnFrom=thoughtsView.turnFrom;thoughtsTake(d);if(thoughtsView.through!==before||thoughtsView.state!==state||thoughtsView.turnAt!==turnAt||thoughtsView.turnFrom!==turnFrom)render();}
  }catch(e){
    if(thoughtsView.viewer===viewer&&e&&e.status===404&&thoughtsView.open){
      const org=thoughtsView.org,seatId=thoughtsView.seatId,openedAt=thoughtsView.openedAt;
      thoughtsView.viewer=null;
      const cached=thoughtsCache.get(seatId); if(cached&&cached.viewer===viewer)cached.viewer=null;
      try{
        const d=await api('POST',thoughtsPath(org),{seatId});
        if(thoughtsView.open&&thoughtsView.openedAt===openedAt&&thoughtsView.seatId===seatId&&!thoughtsView.viewer){
          thoughtsView.viewer=d.viewer||null;
          thoughtsView.lines=[];thoughtsView.through=0;thoughtsTake(d);stashThoughts();
          if(thoughtsView.state==='live'){clearInterval(thoughtsView.poll);thoughtsView.poll=setInterval(()=>{if(!live||live.readyState!==1)void readThoughts();},2000);}
          render();
        }
      }catch{   }
    }
  }
  finally{thoughtsView.reading=false;}
}
function closeThoughts(){
  if(!thoughtsView.open)return;
  stashThoughts(); clearInterval(thoughtsView.poll);
  Object.assign(thoughtsView,{open:false,seatId:null,viewer:null,lines:[],poll:null,state:'opening',through:0,turnAt:null,turnFrom:0});
}
addEventListener('pagehide',()=>{if(thoughtsView.open&&thoughtsView.viewer)fetch(thoughtsPath(thoughtsView.org,thoughtsView.viewer),{method:'DELETE',headers:{'Content-Type':'application/json'},body:'{}',keepalive:true}).catch(()=>{});});
setInterval(()=>{if(thoughtsView.open&&thoughtsView.viewer&&!document.hidden)void readThoughts();},30e3);
setInterval(()=>{for(const t of document.querySelectorAll('time[data-th-since]')){const sinceMs=Date.parse(t.dataset.thSince);if(!Number.isFinite(sinceMs))continue;
  const pin=t.classList.contains('th-since')&&thoughtsView.seatId?thoughtsPin.get(thoughtsView.seatId):null;
  const ms=Math.max(0,t.__maxMs||0,pin?pin.maxMs:0,Date.now()-sinceMs);t.__maxMs=ms;if(pin)pin.maxMs=ms;
  const v=elapsed(ms);if(t.textContent!==v)t.textContent=v;}},1e3);
function thoughtsSeat(channel){
  if(S.owner!==true||!S.org||!channel||channel.kind!=='direct'||!channel.seatId||S.route.threadId)return null;
  const seat=seatById(channel.seatId);return seat&&(!seat.platform||['claude','chatgpt','connector'].includes(seat.platform))?seat.id:null;
}
function thoughtsFollow(channel){
  const want=thoughtsSeat(channel);
  if(thoughtsView.open&&thoughtsView.org!==S.org?.org.id)closeThoughts();
  if(want&&!thoughtsView.open)queueMicrotask(()=>{if(!thoughtsView.open&&thoughtsSeat(S.route.view==='channel'?channelById(S.route.channelId):null)===want)void openThoughts(want);});
}
const ASK_BEFORE_TURN_MS=60000,OWNER_RUN_GAP_MS=1800000;
const normAnswer=(t)=>String(t??'').replace(/\s+/g,' ').trim();
const isWorkingReceipt=(m)=>/^connector-working-/.test(String(m?.clientId||''));
const thoughtsLook={say:(l)=>h('div',{class:'th-said dw-narration dw-md','data-n':l.n},...desktopBlocks(l.text)),bodyClass:'th-ds'};
function thoughtsInline(channel,ordered,avatar,pendingRows=[]){
  const seatId=channel.seatId,lines=thoughtsView.lines,act=activityFor(seatId),working=act.state==='working';
  if(!working)thoughtsPin.delete(seatId);
  if(!thoughtsView.open||thoughtsView.seatId!==seatId||!lines.length&&!working)return null;
  const onToggle=(key,open)=>thoughtsOpen.set(key,open),turns=new Map(),shown=(key)=>thoughtsOpen.has(key)?thoughtsOpen.get(key):false;  
  const replies=ordered.filter(m=>m.author==='assistant'&&m.kind==='message'&&m.channelId===channel.id&&Number.isFinite(Date.parse(m.createdAt)));
  let i=0,last=-Infinity,prevReply=null;
  for(const m of replies){
    // An empty turn has no UI. Don't scan the entire DM for its owner when the
    // next step belongs to a later reply. Preserve the preceding reply boundary.
    if(i===lines.length)break;
    const nextAt=Date.parse(lines[i].at);
    if((Number.isFinite(nextAt)?nextAt:last)>Date.parse(m.createdAt)){prevReply=m;continue;}
    const own=ordered.filter(x=>x.author==='owner'&&x.channelId===channel.id&&Number.isFinite(Date.parse(x.createdAt))&&(prevReply?x.seq!=null&&prevReply.seq!=null?x.seq>prevReply.seq:Date.parse(x.createdAt)>Date.parse(prevReply.createdAt):true)&&(x.seq!=null&&m.seq!=null?x.seq<m.seq:Date.parse(x.createdAt)<=Date.parse(m.createdAt)));
    let q=(m.replyTo&&ordered.find(x=>x.id===m.replyTo&&x.author==='owner'))||null;
    if(!q)for(let k=own.length-1;k>=0;k--){if(q&&Date.parse(q.createdAt)-Date.parse(own[k].createdAt)>OWNER_RUN_GAP_MS)break;q=own[k];}
    const end=Date.parse(m.createdAt),from=q?Date.parse(q.createdAt):NaN,mine=[];prevReply=m;
    const said=normAnswer(m.text);
    while(i<lines.length){const t=Date.parse(lines[i].at),at=Number.isFinite(t)?t:last;if(at>end)break;last=at;const l=lines[i++];if(!(at<from)&&!(said&&(l.kind==='text'||l.kind==='thinking')&&normAnswer(l.text)===said))mine.push(l);}
    const key='th:'+seatId+':'+m.id,node=ofThoughtProcess(h,{key,lines:mine,shown,onToggle,...thoughtsLook});if(node)turns.set(m.id,node);
  }
  const rest=lines.slice(i),prev=replies.at(-1),after=prev?Date.parse(prev.createdAt):-Infinity,key='th:'+seatId+':after:'+(prev?.id||'');
  const ownAfter=ordered.filter(m=>m.author==='owner'&&m.channelId===channel.id&&Number.isFinite(Date.parse(m.createdAt))&&(prev?m.seq!=null&&prev.seq!=null?m.seq>prev.seq:Date.parse(m.createdAt)>after:true));
  const sendAfter=pendingRows.filter(x=>x&&x.state==='sending'&&Number.isFinite(Date.parse(x.at))).map(x=>({id:x.clientId,clientId:x.clientId,createdAt:x.at}));
  const newest=[...ownAfter,...sendAfter].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)).at(-1)||null;
  const aStartMs=Date.parse(act.startedAt||''),exactMs=working&&act.exactStart&&Number.isFinite(aStartMs)?aStartMs:NaN;
  const turnStartMs=Number.isFinite(exactMs)?exactMs:working?Date.parse(thoughtsView.turnAt||''):NaN;
  const stale=Boolean(newest&&Number.isFinite(turnStartMs)&&Date.parse(newest.createdAt)<turnStartMs-ASK_BEFORE_TURN_MS);
  const asked=stale?null:newest;
  let turnLines=rest,scoped=false;
  if(asked||stale){
    const askedMs=asked?Date.parse(asked.createdAt):turnStartMs;let rLast=last,openTools=0;turnLines=[];
    for(const l of rest){
      const t=Date.parse(l.at),at=Number.isFinite(t)?t:rLast;if(Number.isFinite(t))rLast=t;
      if(at<askedMs)continue;
      if(l.kind==='result'){if(!openTools)continue;openTools--;}else if(l.kind==='tool')openTools++;
      turnLines.push(l);
    }
  }else if(working&&thoughtsView.turnFrom>0){
    turnLines=rest.filter(l=>l.n>=thoughtsView.turnFrom&&!(Date.parse(l.at)<exactMs));scoped=true;
  }else if(Number.isFinite(exactMs)){
    turnLines=rest.filter(l=>!(Date.parse(l.at)<exactMs));scoped=true;
  }
  const inTurn=new Set(turnLines),earlierLines=scoped?rest.filter(l=>!inTurn.has(l)):[];
  const earlier=earlierLines.length?ofThoughtProcess(h,{key:'th:'+seatId+':earlier:'+(prev?.id||''),lines:earlierLines,shown,onToggle,...thoughtsLook}):null;
  const live=(node)=>node&&h('div',{class:'office-dm-reply-progress th-live'},avatar,h('div',{class:'th-col'},earlier,node));
  const answerRow=prev&&!isWorkingReceipt(prev)&&Boolean(prev.replyTo&&ordered.some(x=>x.id===prev.replyTo&&x.author==='owner'));
  if(working&&!asked&&!stale&&answerRow&&!(Number.isFinite(turnStartMs)&&turnStartMs>after))return {turns,step:live(ofThoughtProcess(h,{key,lines:rest,shown,onToggle,...thoughtsLook}))};
  let since,nowMs=Date.now();
  if(working){
    const anchor=(asked?'asked:'+(asked.clientId||asked.id||asked.createdAt):stale?'start:'+turnStartMs:'turn:'+(prev?.id||''))+(Number.isFinite(exactMs)?'@'+exactMs:'');
    const prevPin=thoughtsPin.get(seatId),same=Boolean(prevPin&&prevPin.org===S.org?.org.id&&prevPin.anchor===anchor);
    let candMs=NaN;
    if(thoughtsView.state!=='opening'){
      const firstMs=turnLines.map(l=>Date.parse(l.at)).find(Number.isFinite);
      if(asked){
        const askedMs=Date.parse(asked.createdAt);
        candMs=Number.isFinite(firstMs)?Math.max(askedMs,firstMs):askedMs;
      }else if(stale){
        candMs=turnStartMs;
      }else{
        const vTurnMs=Date.parse(thoughtsView.turnAt||''),aStartMs=Date.parse(act.startedAt||''),aObsMs=Date.parse(act.observedAt||'');
        candMs=Number.isFinite(exactMs)?exactMs:Number.isFinite(vTurnMs)?vTurnMs:Number.isFinite(aStartMs)?aStartMs:Number.isFinite(firstMs)?firstMs:aObsMs;
      }
    }
    const sinceMs=same?prevPin.sinceMs:candMs;
    if(Number.isFinite(sinceMs)){
      const maxMs=Math.max(0,same?prevPin.maxMs:0,nowMs-sinceMs);
      thoughtsPin.set(seatId,{org:S.org?.org.id,anchor,sinceMs,maxMs});
      since=new Date(sinceMs).toISOString();
      nowMs=sinceMs+maxMs;
    }
  }
  const now=working?ofThoughtStep(h,{key,lines:turnLines,since,now:nowMs,shown,onToggle,...thoughtsLook}):ofThoughtProcess(h,{key,lines:turnLines,shown,onToggle,...thoughtsLook});
  const tEl=now&&working?now.querySelector?.('time.th-since'):null;if(tEl&&thoughtsPin.has(seatId))tEl.__maxMs=thoughtsPin.get(seatId).maxMs;
  return {turns,step:live(now)};
}
const shippedItems=()=>{
  const out=[],byId=new Map();
  const put=x=>{
    if(!x||!x.id)return;
    if(x.source==='office-task'&&typeof x.id==='string'&&x.id.startsWith('task:')&&byId.has(x.id.slice(5)))return;
    const prev=byId.get(x.id);
    if(!prev){byId.set(x.id,x);out.push(x);}
    else if((!prev.attachments||!prev.attachments.length)&&x.attachments?.length){Object.assign(prev,{attachments:x.attachments});}
  };
  for(const i of (S.overview?.results||[]))if(i&&i.state==='done'&&!i.archived)put(i);
  for(const i of (S.shippedCurrent||[]))put({
    id:i.id,state:'done',title:i.what,updatedAt:i.when,createdAt:i.createdAt||null,approvedAt:i.approvedAt||null,
    assignee:{name:i.by,...(i.speakerSeatId?{seatId:i.speakerSeatId}:{})},
    liveBuild:i.liveBuild,source:i.source,
    attachments:Array.isArray(i.attachments)&&i.attachments.length?i.attachments:undefined,
    lastReport:i.summary?{text:i.summary}:undefined,
  });
  for(const i of (S.overview?.ownerApprovals||[])){
    if(!i||i.kind!=='ask'||i.clearedBy!=='owner-approve'||!i.clearedAt)continue;
    const lines=String(i.text||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    const title=lines[0]||'Approved ask',rest=lines.slice(1).join('\n');
    put({
      id:'approve:'+i.id,state:'done',title,updatedAt:i.clearedAt,createdAt:i.createdAt||null,approvedAt:i.clearedAt,
      assignee:{name:i.speaker||'Staffmor',...(i.speakerSeatId?{seatId:i.speakerSeatId}:{})},
      source:'approve',
      attachments:Array.isArray(i.attachments)&&i.attachments.length?i.attachments:undefined,
      lastReport:rest?{text:rest}:undefined,
    });
  }
  return out;
};
const ROUTE_NOISE=/^(?:completed:\s*no new verified milestone|(?:current:\s*)?(?:native\s+)?\w+\s+turn\s+(?:started|ended)\b|\w+ turn (?:started|ended):)/i;
const projectText=t=>String(t||'').split(/\n+/).map(x=>x.trim()).filter(x=>x&&!ROUTE_NOISE.test(x)).map(x=>x.replace(/^(?:current|now|next|completed)\s*:\s*/i,'').trim()).filter(x=>x&&!ROUTE_NOISE.test(x)).join(' ').replace(/\s+/g,' ').trim();
const projectTitle=t=>String(t||'').split(/\r?\n/).map(x=>x.replace(/\s+/g,' ').trim()).find(Boolean)||'';
const projectAsks=i=>i.state==='needs-owner'&&waitsOnHim(i),projectAnswered=i=>i.state==='needs-owner'&&!projectAsks(i);
const projectStage=i=>i.state==='done'?'done':i.state==='failed'?'stopped':projectAsks(i)?'you':projectAnswered(i)||i.lastReport||i.state==='working'?'working':i.claim&&!i.claim.endedAt?'picked':'assigned';
function projectTold(i,who){
  const hhmm=t=>t&&Number.isFinite(Date.parse(t))?' at '+new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
  const d=i.blocker?.decision,a=i.answer;
  const said=d?({approve:'You said yes',deny:'You said no',chat:'You asked to talk it over'}[d.decision]||'You answered')+hhmm(d.at):typeof a?.text==='string'&&a.text?'You answered'+hhmm(a.createdAt||a.at)+': '+clipText(projectText(a.text),90):'You answered';
  return said+'. '+who+' has it now.';
}
function taskIdle(i){
  if(i?.state!=='working'||!i.assignee?.seatId||i.assignee.staffmor)return null;
  const a=activityFor(i.assignee.seatId);
  if(!a||a.state==='working'||a.state==='waiting'||!(a.state==='ready'||a.state==='idle'||(a.observedAt&&!a.unavailable)))return null;
  const t=[a.observedAt,i.lastReport?.createdAt].filter(x=>typeof x==='string'&&Number.isFinite(Date.parse(x))).sort().pop();
  return t||null;
}
function ownerLastWord(i){
  if(S.owner!==true||!i?.id)return null;
  const since=Date.parse(taskQuietSince(i)||i.lastReport?.createdAt||i.claim?.claimedAt||0)||0,own=ownerMemberId();let last=null;
  for(const m of S.messages.get(i.channelId)||[])if(own&&m.memberId===own&&(m.taskId===i.id||(i.taskId&&m.taskId===i.taskId)||m.replyTo===i.id)&&Date.parse(m.createdAt)>since&&(!last||m.createdAt>last.at))last={at:m.createdAt,nudge:m.text===TASK_NUDGE_TEXT};
  const n=taskNudgesHere().get(i.id);if(n?.acked&&Date.parse(n.at)>since&&(!last||n.at>=last.at))last={at:n.at,nudge:true};
  return last;
}
function projectCard(i,on){
  const st=projectStage(i),steps=officeSteps(i),who=i.assignee?.name||'Staffmor',seat=i.assignee?.seatId?seatById(i.assignee.seatId):null,title=projectTitle(i.title||i.task||i.text);
  const answered=projectAnswered(i),said=projectText(i.lastReport&&i.lastReport.text),now=answered?projectTold(i,who):st==='done'?'':projectText(steps.current),ask=st==='you'?projectText(i.request?.text||i.lastReport?.text):'';
  const next=answered||st==='done'?'':projectText(steps.blocker||steps.next),at=(answered&&(i.blocker?.decision?.at||i.answer?.createdAt))||i.updatedAt||i.claim?.claimedAt||null,told=ownerLastWord(i),idle=st==='working'&&!told&&!taskQuietSince(i)?taskIdle(i):null;
  const ends=projectEnds(i,st,who);
  return ofProject(h,{id:i.id,channelId:i.channelId,title:officeFirstSentence(title)||clipText(title,140),who,initials:initialsOf(who),avatar:i.assignee?.staffmor?AVATAR:null,role:seat?.job||null,
    at,time:at?when(at):'',timeTitle:at?new Date(at).toLocaleString():null,stage:st,steps:steps.done,line:ends?ends:told&&!told.nudge&&st!=='done'?'You wrote at '+new Date(told.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'. Waiting for '+who+'.':idle?'Not working now · last word '+when(idle)+'. '+clipText(now||officeFirstSentence(said)||said,150):clipText(now||officeFirstSentence(said)||said,180),idle:Boolean(idle),
    question:ask?clipText(officeFirstSentence(ask)||ask,180):null,next:next&&next!==now&&!(now||said).includes(next.slice(0,60))?clipText(next,140):null,blocked:Boolean(steps.blocker),quiet:st==='working'&&Boolean(taskQuietSince(i))&&!told,turn:st==='done'?null:on.panel&&taskClosable(i)&&!taskQuietSince(i)&&!projectAsks(i)?[taskTurn(i),taskEndRow(i,{closeOnly:true})]:taskTurn(i),shots:shotsOf(ask?(i.request?.attachments||i.lastReport?.attachments):i.lastReport?.attachments)},on);
}
const taskSub=f=>f?.sub==='routines'?'routines':'projects';
const taskProjectsState={org:null,data:null,loading:false,error:null,at:0,pages:new Map(),busy:new Set(),memberships:new Map(),moves:new Map(),moveBusy:new Set(),moveErrors:new Map()};
function projectScope(){
 const org=S.org?.org.id,side=wpSide();
 if(taskProjectsState.org!==org||taskProjectsState.side!==side)Object.assign(taskProjectsState,{org,side,data:null,loading:false,error:null,at:0,pages:new Map(),busy:new Set(),memberships:new Map(),moves:new Map(),moveBusy:new Set(),moveErrors:new Map()});
 return taskProjectsState;
}
async function loadTaskProjects(force=false){
 if(S.owner!==true||!S.org)return;
 const state=projectScope(),org=state.org;
 if(state.loading||!force&&state.at&&Date.now()-state.at<5000)return;
 state.loading=true;
 const side=state.side;
 try{const data=await api('GET','/api/orgs/'+encodeURIComponent(org)+'/task-projects?side='+side);if(projectScope().org!==org||state.side!==side)return;
  if(data.version!==1||!Array.isArray(data.projects)||!Array.isArray(data.needsOwner)||!Array.isArray(data.routines)||!data.unfiled)throw Error('The project reply could not be verified.');
  const changed=state.data?.revision!==data.revision;state.data=data;state.error=null;state.at=Date.now();
  if(changed){state.memberships.clear();for(const id of [...state.pages.keys()])await loadProjectChildren({id:id==='unfiled'?null:id},state.pages.get(id)?.all===true);}
 }catch(e){if(projectScope().org===org&&state.side===side){state.error=e.message;state.at=Date.now();}}
 finally{if(projectScope().org===org&&state.side===side){state.loading=false;render();}}
}
async function loadProjectChildren(project,all=false){
 const state=projectScope(),org=state.org,key=project.id||'unfiled';if(state.busy.has(key))return;
 state.busy.add(key);const old=state.pages.get(key);
 try{
  let page=await api('GET','/api/orgs/'+encodeURIComponent(org)+'/task-projects/'+encodeURIComponent(key)+'/children?side='+state.side+'&limit=5'),children=page.children;
  if(all)while(page.next){const next=await api('GET','/api/orgs/'+encodeURIComponent(org)+'/task-projects/'+encodeURIComponent(key)+'/children?side='+state.side+'&limit=100&cursor='+encodeURIComponent(page.next));if(next.revision!==page.revision)throw Error('The project changed. Open it again.');children=children.concat(next.children);page=next;}
  if(projectScope().org===org)state.pages.set(key,{...page,children,all,error:null});
 }catch(e){if(projectScope().org===org)state.pages.set(key,{...(old||{children:[],components:[],next:null,total:0}),error:e.message});}
 finally{if(projectScope().org===org){state.busy.delete(key);render();}}
}
function currentTaskNeeds(){
 const data=taskProjectsState.org===S.org?.org.id&&taskProjectsState.side===wpSide()?taskProjectsState.data:null;
 return data&&!(S.overview&&overviewReadAt>taskProjectsState.at)?data.needsOwner:(S.overview?.needsOwner||[]);
}
function projectAnswer(item){
 S.answering=item.id;
 if(item.blocker){go(homeHref()+'/inbox/'+encodeURIComponent(item.request.id));return;}
 S.projectAnswerSelection={orgId:S.org.org.id,viewChannelId:S.route.channelId,itemId:item.id,requestId:item.request.id};render();
 focusText(document.getElementById('answer-'+item.id));
}
const taskPlans={org:null};
const PLAN_WHY={closed:'This task is closed.',stopped:'This task is stopped. Restore it first.','not-open':'Nobody holds this task now.','not-paused':'This task is not paused.',paused:'This task is paused. Resume it first.',planned:'This task already has its steps.'};
function taskPlanScope(){
 const org=S.org?.org.id;
 if(taskPlans.org!==org)Object.assign(taskPlans,{org,plans:new Map(),loading:new Set(),busy:new Set(),errors:new Map(),rowError:null,correct:null,closing:null,notes:null,notesAt:0,notesBusy:false,notesError:null});
 return taskPlans;
}
async function loadTaskPlan(id,force=false){
 const st=taskPlanScope(),org=st.org,had=st.plans.get(id);
 if(!org||S.owner!==true||!id||st.loading.has(id)||!force&&had&&Date.now()-had.at<5000)return;
 st.loading.add(id);
 try{const p=await api('GET',orgPath()+'/task-plans/'+encodeURIComponent(id));if(taskPlanScope().org!==org)return;
  if(p?.version!==1||!Array.isArray(p.steps))throw Error('The task’s steps could not be checked.');st.plans.set(id,{plan:p,at:Date.now()});st.errors.delete(id);}
 catch(e){if(taskPlanScope().org===org){st.plans.set(id,{plan:had?.plan||null,at:Date.now()});st.errors.set(id,e.status===404?null:e.message);}}
 finally{if(taskPlanScope().org===org){st.loading.delete(id);render();}}
}
async function taskPlanRefresh(back){
 await Promise.all([loadTaskProjects(true),...[...taskPlanScope().plans.keys()].map(id=>loadTaskPlan(id,true))]);render();
 if(back)requestAnimationFrame(()=>document.getElementById(back)?.focus({preventScroll:true}));
}
async function taskPlanOp(op,taskId){
 const st=taskPlanScope(),org=st.org,key=taskId||'all';if(!org||S.owner!==true||st.busy.has(key))return;
 const back=document.activeElement?.id||null;
 st.busy.add(key);st.rowError=null;st.errors.delete(key);render();
 try{const r=await api('POST',orgPath()+'/task-plans',{clientId:newKey(),op,...(taskId?{taskId}:{})});
  if(r?.done===false){st.rowError=PLAN_WHY[r.why]||'Nothing changed.';st.errors.set(key,st.rowError);}
  if(op==='restore'||op==='restore-all')st.notesAt=0;}
 catch(e){if(taskPlanScope().org===org){st.rowError=(op==='pause'?'Not paused: ':op==='resume'?'Not resumed: ':'Not sent: ')+String(e.message||'the office did not answer').replace(/\.$/,'')+'.';st.errors.set(key,st.rowError);}}
 finally{if(taskPlanScope().org===org){st.busy.delete(key);await taskPlanRefresh(back);}}
}
async function taskPlanEnd(plan,op){
 const st=taskPlanScope(),org=st.org,id=plan.taskId;if(st.busy.has(id))return;
 st.busy.add(id);st.errors.delete(id);st.closing=null;render();
 try{const r=await api('POST',orgPath()+'/task-ends',{clientId:newKey(),op,items:[plan.stepId]}),x=(r.items||[])[0];
  if(x&&!x.ended)st.errors.set(id,x.why==='asks-you'?'This task is waiting on your answer first.':'This task had moved on and was left as it is.');
  try{S.overview=projectConfirmedOwnerCompletions(await api('GET',orgPath()+'/overview'));}catch{}}
 catch(e){if(taskPlanScope().org===org)st.errors.set(id,'Not sent: '+String(e.message||'the office did not answer').replace(/\.$/,'')+'. Nothing changed.');}
 finally{if(taskPlanScope().org===org){st.busy.delete(id);await taskPlanRefresh('task-pause-open-'+id);}}
}
function taskPlanCorrect(plan,send=false){
 const st=taskPlanScope();
 if(!send){st.correct=st.correct?.taskId===plan.taskId?null:{taskId:plan.taskId,text:'',clientId:null};render();requestAnimationFrame(()=>focusText(document.getElementById('task-correct-text-'+plan.taskId)));return;}
 const c=st.correct,text=c?.text.trim();if(!c||!text||S.conn!=='ok')return;
 const clientId=c.clientId||(c.clientId=newKey());
 const stored=queueSend(plan.channelId,{clientId,attachments:[],text,target:'',replyTo:plan.taskId,about:null,state:'sending',error:null,at:new Date().toISOString()});
 if(!stored){st.errors.set(plan.taskId,'Sending, but this device could not save it. Your words stay here until it is confirmed.');render();return;}
 st.correct=null;render();setTimeout(()=>taskPlanRefresh('task-correct-'+plan.taskId),1500);
}
function taskPlanPanel(task){
 if(S.owner!==true||!task?.id)return null;
 const st=taskPlanScope();loadTaskPlan(task.id);
 const got=st.plans.get(task.id),plan=got?.plan;if(!plan||!plan.human)return st.errors.get(task.id)?h('p',{class:'tp-error',role:'alert'},st.errors.get(task.id)):null;
 const close=p=>{if(st.closing!==p.taskId){st.closing=p.taskId;render();requestAnimationFrame(()=>document.getElementById('task-close-'+p.taskId)?.focus());return;}taskPlanEnd(p,'close');};
 const view=renderTaskPlanView(h,{plan,busy:st.busy.has(plan.taskId),error:st.errors.get(plan.taskId)||st.errors.get(task.id)||null,correcting:st.correct?.taskId===plan.taskId?st.correct.text:null,
  closing:st.closing===plan.taskId,onPause:id=>taskPlanOp('pause',id),onResume:id=>taskPlanOp('resume',id),onAskAgain:id=>taskPlanOp('ask-again',id),onAccept:p=>taskPlanEnd(p,'accept'),onClose:close,
  onKeep:()=>{st.closing=null;render();requestAnimationFrame(()=>document.getElementById('task-close-'+plan.taskId)?.focus());},
  onCorrect:taskPlanCorrect,onCorrectText:v=>{if(st.correct)st.correct.text=v;},onCorrectCancel:()=>{st.correct=null;render();}});
 return view;
}
function agentNotesSection(){
 if(S.owner!==true||!S.org)return null;
 const st=taskPlanScope(),org=st.org;
 if(!st.notesBusy&&Date.now()-st.notesAt>30000){st.notesBusy=true;
  api('GET',orgPath()+'/task-plans?view=agent-notes&limit=100').then(d=>{if(taskPlanScope().org===org){st.notes=d;st.notesError=null;}},e=>{if(taskPlanScope().org===org)st.notesError=e.message;})
   .finally(()=>{if(taskPlanScope().org===org){st.notesBusy=false;st.notesAt=Date.now();render();}});}
 return renderAgentNotes(h,{data:st.notes,busy:st.busy.has('all')||(st.notes?.items||[]).some(n=>st.busy.has(n.id)),error:st.notesError||st.errors.get('all')||null,
  onRestore:n=>taskPlanOp('restore',n.id),onRestoreAll:()=>taskPlanOp('restore-all',null),onOpen:n=>openConversationTask({id:n.id,channelId:n.channelId})});
}
function officeProjects(channel){
 const state=projectScope();loadTaskProjects();
 if(taskSub(roomFilterFor(channel.id))!=='routines')return officeMine(channel);
 if(!state.data)return ofEmpty(h,{line:state.error?'Projects unavailable.':'Loading projects…',sub:state.error||'All tasks in every conversation.',links:state.error?[{label:'Retry',onclick:()=>loadTaskProjects(true)}]:[]});
 const plans=taskPlanScope(),view=onlyNeeds=>renderTaskProjects(h,{data:state.data,pages:state.pages,busy:state.busy,error:state.error||plans.rowError,onlyNeeds,busyPlans:plans.busy,onPause:id=>taskPlanOp('pause',id),onResume:id=>taskPlanOp('resume',id),onAskAgain:id=>taskPlanOp('ask-again',id),onToggle:p=>{const key=p.id||'unfiled';if(state.pages.has(key)){state.pages.delete(key);render();}else loadProjectChildren(p);},onMore:p=>loadProjectChildren(p,true),onOpen:p=>openConversationTask({id:p.rootId||p.id,channelId:p.channelId}),onAnswer:projectAnswer,time:at=>new Date(at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})});
 if(taskSub(roomFilterFor(channel.id))==='routines')return [view(true),...state.data.routines.map(i=>routineCard(i,{open:p=>openConversationTask({id:p.id,channelId:p.channelId}),answer:()=>projectAnswer(i),who:agentWho})),!state.data.routines.length?ofEmpty(h,{line:'No routines.',sub:'Scheduled work appears here with its last and next run.'}):null];
 return view(false);
}
let staffmorAskedAt=0;
let mineConfirm=null;const mineClearing=new Set();
async function clearMyTask(i){
 if(mineConfirm!==i.id){mineConfirm=i.id;render();setTimeout(()=>{if(mineConfirm===i.id){mineConfirm=null;render();}},5000);return;}
 mineConfirm=null;if(mineClearing.has(i.id)||S.owner!==true)return;mineClearing.add(i.id);render();
 const org=S.org?.org.id,title=String(i.task||i.text||'Task').split('\n')[0].slice(0,60);
 const reload=async()=>{const fresh=await api('GET',orgPath()+'/overview');if(S.org?.org.id===org)S.overview=projectConfirmedOwnerCompletions(fresh);};
 try{
  await api('POST',orgPath()+'/task-controls',{clientId:newKey(),op:'archive',items:[{id:i.id,revision:i.revision}],confirmActive:true});
  await reload().catch(()=>{});
  toast('Cleared: '+title,{kind:'success',actions:[{key:'task-unclear-'+i.id,label:'Undo',onClick:async()=>{try{
   const list=await api('GET',orgPath()+'/task-controls?list=archived'),row=(list.items||list.tasks||[]).find(x=>x.id===i.id);
   if(!row)throw Error('That task is no longer in the archive.');
   await api('POST',orgPath()+'/task-controls',{clientId:newKey(),op:'restore',items:[{id:row.id,revision:row.revision}],confirmResume:false,resumeCheckpoint:row.resumeCheckpoint});
   await reload();render();toast('Back in Tasks: '+title,{kind:'success'});}catch(e){toast(e.message);}}}]});
 }catch(e){toast(e.message);}
 finally{mineClearing.delete(i.id);render();}
}
const TASK_POKE_TEXT='Where does this stand? Reply here in one line: done, what is left, or what you need from me.';
const minePoked=new Map();
function pokedNow(){const now=Date.now();for(const [k,t] of minePoked)if(now-t>=10*60*1000)minePoked.delete(k);return new Set(minePoked.keys());}
function pokeMyTask(i){
 if(S.owner!==true||S.conn!=='ok'||!i?.channelId||pokedNow().has(i.id))return;
 minePoked.set(i.id,Date.now());
 queueSend(i.channelId,{clientId:newKey(),attachments:[],text:TASK_POKE_TEXT,target:'',replyTo:i.id,about:null,state:'sending',error:null,at:new Date().toISOString()});
 setTimeout(render,10*60*1000+50);render();
}
function suggestsDismissedKey(){return 'staffmor.suggests-dismissed.'+officeTag()+'.'+(S.org?.org.id||'');}
function suggestsDismissed(){try{return local.get(suggestsDismissedKey())||{};}catch{return{};}}
function suggestsActed(s){if(!s||s.kind==='ask')return;try{const d=suggestsDismissed();d[s.id]=s.rev;local.set(suggestsDismissedKey(),d);}catch{}}
function officeMine(channel){
 const now=Date.now(),mine=myTasks(S.overview,now),asked=now-staffmorAskedAt<10*60*1000;
 const suggested=suggestions({overview:S.overview,seats:enabledSeats(),now,canAsk:S.conn==='ok'&&!asked,dismissed:suggestsDismissed()}).map(x=>x.act==='ask'&&asked?{...x,line:'Asked Staffmor. His answer comes in the Office'}:x);
 const ask=()=>{staffmorAskedAt=Date.now();queueSend(channel.id,{clientId:newKey(),attachments:[],addressed:true,recipients:[{kind:'staffmor'}],uploadChannelId:channel.id,conversationId:channel.id,text:COULD_ASK,target:'',replyTo:null,about:null,state:'sending',error:null,at:new Date().toISOString()});render();};
 const when=at=>{const d=new Date(at);return (d.toDateString()===new Date().toDateString()?'':messageDateText(d,'short')+', ')+messageDateText(d,'clock');};
 return renderMyTasks(h,{mine,suggested,when,ofCould,onOpen:i=>openConversationTask({id:i.id,channelId:i.channelId}),onAnswer:i=>openConversationTask({id:i.id,channelId:i.channelId}),onDm:x=>{const href=agentHref(x.id);if(href)go(href);},onAsk:ask,onClear:S.owner===true?clearMyTask:null,onPoke:S.owner===true&&S.conn==='ok'?pokeMyTask:null,poked:pokedNow(),confirming:mineConfirm,clearing:mineClearing});
}
function projectMoveStorage(id){return 'staffmor.project-move.'+officeTag()+'.'+S.org?.org.id+'.'+id;}
async function saveProjectMove(id,record,assignment,retry=false){
 const state=projectScope(),org=state.org;if(state.moveBusy.has(id))return;
 const storage=projectMoveStorage(id),saved=local.get(storage);
 const intent=retry?saved:{clientId:newKey(),taskId:id,revision:record.projectRevision,...assignment};
 if(!intent)return;
 if(saved&&!retry){state.moveErrors.set(id,'An earlier move is unconfirmed. Retry it before starting another.');render();return;}
 if(!saved&&!local.set(storage,intent)){state.moveErrors.set(id,'The move could not be saved. Nothing was changed.');render();return;}
 state.moveBusy.add(id);state.moveErrors.delete(id);render();
 try{const out=await api('POST','/api/orgs/'+encodeURIComponent(org)+'/task-projects/move',intent);
  if(projectScope().org!==org)return;
  if(out.taskId!==record.taskId||typeof out.projectRevision!=='string'||!('projectId' in out))throw Error('The move receipt could not be verified.');
  local.remove(storage);state.moves.delete(id);state.memberships.delete(id);await loadTaskProjects(true);
 }catch(e){if(projectScope().org===org){state.moveErrors.set(id,e.message);if(['PROJECT_CHANGED','INVALID_INPUT','NOT_ALLOWED','NOT_FOUND'].includes(e.code)){local.remove(storage);state.memberships.delete(id);}}}
 finally{if(projectScope().org===org){state.moveBusy.delete(id);render();}}
}
function projectMoveControl(task){
 if(S.owner!==true||!S.org)return null;
 const state=projectScope(),org=state.org,id=task.rootId||task.id,record=state.memberships.get(id);
 if(!record){state.memberships.set(id,{loading:true});api('GET','/api/orgs/'+encodeURIComponent(org)+'/task-projects/membership/'+encodeURIComponent(id)).then(data=>{if(projectScope().org===org){state.memberships.set(id,data);render();}},e=>{if(projectScope().org===org){state.memberships.set(id,{error:e.message});render();}});return h('p',{class:'hint'},'Loading project…');}
 if(record.loading)return h('p',{class:'hint'},'Loading project…');
 if(record.error)return h('p',{role:'alert'},record.error);
 const form=state.moves.get(id)||{choice:record.projectId||'',title:'',parentId:''};state.moves.set(id,form);
 const busy=state.moveBusy.has(id),saved=local.get(projectMoveStorage(id));
 return h('section',{class:'otp-project-move','aria-label':'Task project'},h('label',null,'Project',h('select',{id:'task-project-select-'+id,'aria-label':'Task project',value:form.choice,disabled:busy,onchange:e=>{form.choice=e.target.value;render();}},h('option',{value:''},'Not in a project'),record.projects.map(p=>h('option',{value:p.id},(p.parentId?(record.projects.find(x=>x.id===p.parentId)?.title||'')+' › ':'')+p.title)),h('option',{value:'new'},'New project…'))),
 form.choice==='new'?[h('label',null,'Project name',h('input',{id:'task-project-name-'+id,value:form.title,maxlength:120,oninput:e=>form.title=e.target.value})),h('label',null,'Part of',h('select',{id:'task-project-parent-'+id,value:form.parentId,onchange:e=>form.parentId=e.target.value},h('option',{value:''},'No parent project'),record.projects.filter(p=>!p.parentId).map(p=>h('option',{value:p.id},p.title))))]:null,
 h('button',{type:'button',disabled:busy,onclick:()=>saveProjectMove(id,record,form.choice==='new'?{project:{title:form.title,parentId:form.parentId||null}}:{projectId:form.choice||null})},busy?'Saving…':'Save project'),
 saved?h('button',{type:'button',disabled:busy,onclick:()=>saveProjectMove(id,record,null,true)},'Retry saved move'):null,state.moveErrors.get(id)?h('p',{role:'alert'},state.moveErrors.get(id)):null);
}
function routineClock(iso){
  const d=new Date(iso),day=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime(),n=Math.round((day(d)-day(new Date()))/864e5),time=messageDateText(d,'clock');
  return n===0?time:n===-1?'yesterday '+time:n===1?'tomorrow '+time:when(iso);
}
function routineCard(i,on){
  const r=taskRoutine(i),who=i.assignee?.name||'Staffmor',seat=i.assignee?.seatId?seatById(i.assignee.seatId):null,title=projectTitle(i.title||i.task||i.text);
  const at=iso=>iso?{at:iso,time:routineClock(iso),title:new Date(iso).toLocaleString()}:null,said=projectText(r.status==='failed'?r.failedWhy:r.lastText);
  const ask=projectAsks(i)?projectText(i.request?.text||i.lastReport?.text):'';
  return ofRoutine(h,{id:i.id,channelId:i.channelId,title:officeFirstSentence(title)||clipText(title,140),who,initials:initialsOf(who),avatar:i.assignee?.staffmor?AVATAR:null,role:seat?.job||null,
    at:null,time:'',timeTitle:null,status:r.status,state:{healthy:'Healthy',late:'Late',failed:'Failed'}[r.status],every:r.everyText||null,
    last:r.lastAt?{...at(r.lastAt),line:said?clipText(officeFirstSentence(said)||said,150):''}:null,next:r.status==='late'?null:at(r.nextAt),due:r.status==='late'?at(r.dueAt):null,
    question:ask?clipText(officeFirstSentence(ask)||ask,180):null,asks:projectAsks(i),shots:shotsOf(ask?(i.request?.attachments||i.lastReport?.attachments):i.lastReport?.attachments)},on);
}
function taskPanelCard(task,conversationId){
  const office=[...(S.overview?.needsOwner||[]),...(S.overview?.inProgress||[]),...(S.overview?.results||[]),...(S.overview?.closed||[])].find(i=>i&&i.id===task.id);
  const on={answer:()=>{const room=S.org?.channels.find(c=>feedRoom(c));if(room){S.route.selectedTaskId=null;go(chatHref(room.id));setRoomFilter(room.id,{kind:'foryou'});}},panel:true};
  if(office&&S.owner===true)return [taskRoutine(office)?routineCard(office,on):projectCard(office,on),projectMoveControl(office)];
  const st=['done','completed','shipped'].includes(task.state)?'done':['failed','stopped'].includes(task.state)?'stopped':['working','needs-owner'].includes(task.state)?'working':'assigned';
  const who=task.assignee?.name||(task.assignee?.staffmor?'Staffmor':'Staffmor'),seat=task.assignee?.seatId?seatById(task.assignee.seatId):null,title=projectTitle(task.title);
  const last=(task.updates||[]).findLast(u=>u&&u.kind==='report'&&!ROUTE_NOISE.test(String(u.text||''))),said=projectText(last?.text),at=task.updatedAt||null;
  return [projectMoveControl(task),ofProject(h,{id:task.id,channelId:conversationId,title:officeFirstSentence(title)||clipText(title,140),who,initials:initialsOf(who),avatar:task.assignee?.staffmor?AVATAR:null,role:seat?.job||null,
    at,time:at?when(at):'',timeTitle:at?new Date(at).toLocaleString():null,stage:st,steps:0,line:clipText(officeFirstSentence(said)||said,180),question:null,next:null,blocked:false,quiet:false,turn:null},{})];
}
function taskPanelUpdate(u,conversationId){
  const text=projectText(u.text);if(!text)return null;
  const m=(S.messages.get(conversationId)||[]).find(x=>x.id===u.id),who=m?(ownRow(m)?'You':speakerOf(m)):null;
  const word={assignment:'asked',report:'reported',handoff:'handed it on',message:'said'}[u.kind]||'';
  return {who,word:who?word:word?word.charAt(0).toUpperCase()+word.slice(1):'',text:clipText(officeFirstSentence(text)||text,160)};
}
const shippedLines={org:null,at:0,items:[],loading:false,pending:false,shownAt:0,current:''};
async function loadShippedLines(soon=false,force=false){
  const org=S.org?.org.id;if(!org)return;
  if(shippedLines.loading){if(force)shippedLines.pending=true;return;}
  if(!force&&shippedLines.org===org&&Date.now()-shippedLines.at<(soon?4000:60000))return;
  shippedLines.loading=true;shippedLines.pending=false;let changed=false;
  if (!(S.shippedCurrent||[]).length) { try { const last = JSON.parse(localStorage.getItem('shipped-cache:'+org)||'null'); if (Array.isArray(last)) S.shippedCurrent = last; } catch {} }
  const curSig=list=>(list||[]).map(i=>i.id+'@'+(i.when||'')+'#'+(i.attachments?.length||0)).join();
  const applyCurrent=got=>{
    if(!got||S.org?.org.id!==org)return;
    S.shippedCurrent=(got.items||[]).slice(0,200);
    try{localStorage.setItem('shipped-cache:'+org,JSON.stringify(S.shippedCurrent));}catch{}
    const nextCur=curSig(S.shippedCurrent);
    if(nextCur!==shippedLines.current){shippedLines.current=nextCur;if(S.route.view==='channel')render();}
  };
  const sc=api('GET','/api/orgs/'+encodeURIComponent(org)+'/shipped-current?limit=200').then(applyCurrent,()=>null);
  try{
    const d=await api('GET','/api/orgs/'+encodeURIComponent(org)+'/search?q=Shipped&limit=100');
    const hits=(d.hits||[]).filter(x=>/^\s*\[\[Shipped\]\]\s*:/i.test(x.snippet||'')).slice(0,24),items=[];
    const found=await Promise.all(hits.map(async x=>{  
      let m=(S.messages.get(x.channelId)||[]).find(r=>r.id===x.messageId);
      if(!m){try{const pg=await api('GET','/api/orgs/'+encodeURIComponent(org)+'/channels/'+encodeURIComponent(x.channelId)+'/messages?around='+encodeURIComponent(x.messageId)+'&limit=3');m=(pg.messages||[]).find(r=>r.id===x.messageId);}catch{}}
      return m&&/^\s*Shipped\s*:/i.test(m.text||'')?m:null;
    }));
    for(const m of found)if(m)items.push(m);
    changed=items.map(m=>m.id).join()!==shippedLines.items.map(m=>m.id).join();
    shippedLines.org=org;shippedLines.at=Date.now();shippedLines.items=items;
  }catch{}finally{
    await sc;
    shippedLines.org=org;shippedLines.at=Date.now();
    shippedLines.loading=false;
    if(changed&&S.route.view==='channel')render();
    if(shippedLines.pending){shippedLines.pending=false;void loadShippedLines(true,true);}
  }
}
const shippedLineItems=()=>shippedLines.org===S.org?.org.id?shippedLines.items:[];
const shippedUnseen=i=>!i.source&&(!i.seenAt||Date.parse(i.updatedAt)>Date.parse(i.seenAt));
const shippedMarked=new WeakMap(),shippedTold=new Set(),shippedNew=()=>shippedItems().some(i=>shippedUnseen(i)&&!shippedTold.has(i.id+'|'+i.updatedAt));
const SHIPPED_DRAW=30,shippedDrawn=new WeakMap();
function shippedRows(channel){
  const items=shippedItems(),visit=S.route,marked=shippedMarked.get(visit)||new Set();shippedMarked.set(visit,marked);
  const key=i=>i.id+'|'+i.updatedAt,tell=items.filter(i=>shippedUnseen(i)&&!shippedTold.has(key(i)));
  for(const i of items)if(shippedUnseen(i))marked.add(i.id);
  if(tell.length&&S.owner!==false){tell.forEach(i=>shippedTold.add(key(i)));
    api('POST','/api/orgs/'+encodeURIComponent(S.org.org.id)+'/seen',{items:tell.map(i=>i.id)}).catch(()=>tell.forEach(i=>shippedTold.delete(key(i))));}
  const on={openTask:p=>openConversationTask({id:p.id,channelId:p.channelId}),toggleText:p=>{if(feedTextOpen.has(p.id))feedTextOpen.delete(p.id);else feedTextOpen.add(p.id);render();},who:agentWho};
  const day=iso=>new Date(iso).toDateString();
  loadShippedLines();
  const lines=shippedLineItems().map(m=>{const said=(t=>t.charAt(0).toUpperCase()+t.slice(1))(String(m.text||'').replace(/^\s*Shipped\s*:\s*/i,'').trim()),title=officeFirstSentence(said.replace(/\s+/g,' '))||clipText(said.replace(/\s+/g,' '),140),rest=said.slice(title.length).trim(),who=speakerOf(m),seat=m.speakerSeatId?seatById(m.speakerSeatId):null;
    return {line:true,id:'shipped-'+m.id,messageId:m.id,channelId:m.channelId,updatedAt:m.createdAt,who,seat,title,rest};});
  const pulseShips=(workPulseState.orgId===S.org?.org?.id&&Array.isArray(workPulseState.data?.shippedTodayItems)?workPulseState.data.shippedTodayItems:[]).map(it=>{
    const said=String(it.title||'').replace(/^\s*Shipped\s*:\s*/i,'').trim();
    const clean=said?(said.charAt(0).toUpperCase()+said.slice(1)):'Shipped item';
    const title=officeFirstSentence(clean.replace(/\s+/g,' '))||clipText(clean.replace(/\s+/g,' '),140);
    const rest=clean.slice(title.length).trim();
    const who=it.who||'Team';
    const seat=(S.org?.seats||[]).find(s=>s&&s.name&&s.name.toLowerCase()===who.toLowerCase())||null;
    return {line:true,id:'pulse-ship-'+(it.messageId||it.id),messageId:it.messageId||null,channelId:it.channelId||null,updatedAt:it.at,who,seat,title,rest,source:it.source||'pulse'};
  });
  const ts=x=>{const t=Date.parse(x&&x.updatedAt);return Number.isFinite(t)?t:-Infinity;};
  const allRaw=[...items.map(i=>({...i,line:false})),...lines,...pulseShips].sort((x,y)=>ts(y)-ts(x)||((y.source==='approve'?1:0)-(x.source==='approve'?1:0)));
  const stripMd=s=>String(s||'')
    .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/\*\*([^*]+)\*\*/g,'$1')
    .replace(/__([^_]+)__/g,'$1')
    .replace(/`([^`]+)`/g,'$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:!?)]|$)/g,'$1$2')
    .replace(/\*\*/g,'')
    .replace(/^\s*(?:#{1,6}\s+|>\s+|[-*•–—]\s+|\d+[.)]\s+)+/,'')
    .replace(/\s+/g,' ')
    .trim();
  const parseTag=(raw)=>{
    const text=stripMd(raw);
    const m=text.match(/\b((?:nfl|nba|mlb|nhl|staffmor|office|bridge)\s+v\d[\w.-]*|v\d+\.\d+[\w.-]*)\b/i);
    if(!m)return {chip:null,norm:null,body:text,bare:false};
    const tok=m[1],norm=tok.toLowerCase().replace(/\s+/g,' ');
    const chip=tok.replace(/^(nfl|nba|mlb|nhl)\b/i,x=>x.toUpperCase()).replace(/^(staffmor|office|bridge)\b/i,x=>x.charAt(0).toUpperCase()+x.slice(1).toLowerCase());
    const stripped=text.replace(new RegExp('^\\s*'+tok.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*[:\\-–—]?\\s*','i'),'').trim();
    const withoutAny=text.replace(new RegExp(tok.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i'),'').replace(/[:\-–—.,;!?()\s]+/g,'').trim();
    const bare=!withoutAny;
    const body=stripped?(stripped.charAt(0).toUpperCase()+stripped.slice(1)):text;
    return {chip,norm,body,bare};
  };
  const cleanBody=(raw)=>{
    let s=String(raw||'').replace(/\.+$/,'').trim();
    const cm=s.match(/^content\s+([a-z0-9-]+?)(?:-\d{8})?$/i);
    if(cm){const t=cm[1].replace(/-/g,' ').replace(/\b(nba|nfl|mlb|nhl|dfs|seo)\b/ig,x=>x.toUpperCase());s=t.charAt(0).toUpperCase()+t.slice(1)+' content published';}
    return s;
  };
  const parsed=allRaw.map(i=>{
    const rawTitle=i.line?i.title:String(i.title||i.task||i.text||'').replace(/\s+/g,' ').trim();
    const p=parseTag(rawTitle);
    return {...i,_p:p,_ts:ts(i)};
  });
  const richTimes=new Map();
  for(const r of parsed)if(r._p.norm&&!r._p.bare){const a=richTimes.get(r._p.norm)||[];a.push(r._ts);richTimes.set(r._p.norm,a);}
  const all=[],seenKey=new Set();
  for(const r of parsed){
    if(r._p.bare&&r._p.norm&&(richTimes.get(r._p.norm)||[]).some(t=>Math.abs(t-r._ts)<=24*3600e3))continue;
    const body=cleanBody(r._p.body)||r._p.body;
    const dk=(r._p.chip||'')+'|'+body.toLowerCase().slice(0,90);
    if(seenKey.has(dk))continue;
    seenKey.add(dk);
    all.push({...r,_chip:r._p.chip,_body:r._p.bare?'Published release':body});
  }
  const drawn=shippedDrawn.get(visit)||SHIPPED_DRAW,shown=all.slice(0,drawn);
  return [...shown.map((i,n)=>{
    const prev=all[n-1],newDay=!prev||day(prev.updatedAt)!==day(i.updatedAt),dayLine=newDay?ofDay(h,day(i.updatedAt)===new Date().toDateString()?'Today':new Date(i.updatedAt).toLocaleDateString([],{weekday:'long',month:'long',day:'numeric'})):null;
    const seat=i.line?i.seat:(i.assignee&&i.assignee.seatId?seatById(i.assignee.seatId):null);
    const who=i.line?i.who:((i.assignee&&i.assignee.name)||'Staffmor');
    const isApprove=!i.line&&i.source==='approve';
    const rawFull=i.line?String(i.title||'').trim():String(i.title||i.task||i.text||'').trim();
    const report=i.line?(i.rest||''):String((i.lastReport&&i.lastReport.text)||'').trim();
    const room=!i.line&&i.channelId&&i.channelId!==channel.id?channelById(i.channelId):null;
    const detailWords=report||(i.completion&&i.completion.ownerMarked?'You marked this complete. The agent reported no outcome.':'');
    const summaryTitle=clipText(officeFirstSentence(i._body)||i._body,108)||'Shipped item';
    const fullBodyText=stripMd(rawFull).length>summaryTitle.length+6?stripMd(rawFull):'';
    const atts=i.line?null:(i.attachments||i.lastReport?.attachments||null);
    const shots=atts?shotsOf(atts):null,restMedia=atts?otherMedia(atts):[];
    const media=restMedia.length>0?[h('div',{class:'msg-attachments'},restMedia.map(a=>mediaView.attachment(a,{key:[S.org.org.id,i.id,a.id,a.sha256,'shipped'].join('|')})))]:null;
    const stepsNode=null;
    const whoHref=seat?agentWho({whoSeat:seat.id}):null;
    const isOpen=feedTextOpen.has(i.id);
    const shotCount=Array.isArray(shots)?shots.length:0;
    const kindTag=isApprove?'Approved':(room?'in '+(feedRoom(room)?conversationLabel(room):(room.name||conversationLabel(room))):null);
    const avatarNode=typeof ofAvatar==='function'
      ? ofAvatar(h,{who,initials:initialsOf(who),avatar:(i.assignee&&i.assignee.staffmor)||who==='Staffmor'?AVATAR:null},true)
      : h('span',{class:'of-av is-small','aria-hidden':'true'},initialsOf(who));
    const shotsNode=shots&&shots.length
      ? (typeof ofShots==='function'
          ? ofShots(h,shots,{id:i.id})
          : h('div',{class:'of-shots'},shots.map(s=>h('img',{src:s.url,alt:s.name||''}))))
      : null;
    return [dayLine,
      h('details',{class:'of-post of-ship-acc'+(marked.has(i.id)?' is-unseen':''),id:'msg-'+i.id,open:isOpen?true:null,ontoggle:e=>{if(e.currentTarget.open)feedTextOpen.add(i.id);else feedTextOpen.delete(i.id);}},
        h('summary',{class:'of-ship-sum'},
          avatarNode,
          h('div',{class:'of-ship-main'},
            h('div',{class:'of-ship-headline'},
              i._chip?h('span',{class:'of-home-chip'},i._chip):null,
              h('span',{class:'of-ship-title'},summaryTitle)),
            h('div',{class:'of-ship-meta'},
              h('span',{class:'of-ship-who'},who),
              h('span',{'aria-hidden':'true'},'·'),
              h('time',{datetime:i.updatedAt,title:new Date(i.updatedAt).toLocaleString()},when(i.updatedAt)),
              kindTag?[h('span',{'aria-hidden':'true'},'·'),h('span',{class:'of-ship-tag'},kindTag)]:null,
              shotCount?[h('span',{'aria-hidden':'true'},'·'),h('span',{class:'of-ship-tag'},shotCount+(shotCount===1?' image':' images'))]:null)),
          h('span',{class:'of-ship-chev','aria-hidden':'true'})),
        h('div',{class:'of-ship-body'},
          fullBodyText?h('p',{class:'of-ship-text'},fullBodyText):null,
          detailWords?h('p',{class:'of-ship-detail'},detailWords):null,
          !fullBodyText&&!detailWords&&!shotsNode&&!media&&!stepsNode?h('p',{class:'of-ship-detail'},'Completed '+(i.updatedAt?new Date(i.updatedAt).toLocaleString():'')+(who?' by '+who:'')+'.'):null,
          stepsNode,
          shotsNode,
          media,
          (whoHref||(i.channelId&&i.messageId))?h('div',{class:'of-ship-links'},
            i.channelId&&i.messageId?h('a',{class:'of-ship-link',href:chatHref(i.channelId)+'?message='+encodeURIComponent(i.messageId)},'Open message'):null,
            whoHref?h('a',{class:'of-ship-link',href:whoHref},'Message '+who):null):null))];
  }),all.length>shown.length?ofNote(h,{text:'',links:[{id:'of-shipped-older',label:'Older shipped \u203a',onclick:()=>{shippedDrawn.set(visit,drawn+SHIPPED_DRAW);render();}}]}):null];
}
function dmOfficeRows(channel){
  if(channel?.kind!=='direct'||S.owner!==true||!S.org)return [];
  const office=S.org.channels.find(c=>feedRoom(c));if(!office||office.id===channel.id)return [];
  const asked=dmOfficeRows.asked||(dmOfficeRows.asked=new Set());
  if(!S.messages.has(office.id)){if(!asked.has(office.id)){asked.add(office.id);queueMicrotask(()=>loadMessages(office.id).then(()=>render(),()=>{}));}return [];}
  const rows=S.messages.get(office.id)||[],kept=dmOfficeRows.kept||(dmOfficeRows.kept=new WeakMap()),was=kept.get(rows);
  if(was&&was.overview===S.overview&&was.found.has(channel.id)){loadDmThreadReplies(channel,office,was.found.get(channel.id));return was.found.get(channel.id);}
  const needs=roomForYou(office).needs,noise=/^\s*(?:\S+ (?:turn (?:started|ended)|work queued)\b|completed:\s*no new verified milestone)/i;
  const isAgent=channel.staffmor?m=>(m.author==='staffmor'&&!m.intake)||(m.author==='assistant'&&!m.speakerSeatId):m=>m.author==='assistant'&&m.speakerSeatId===channel.seatId;
  const toAgent=channel.staffmor?m=>m.toStaffmor===true||(m.recipients||[]).some(r=>r&&r.staffmor===true):m=>m.assigneeId===channel.seatId||(m.recipients||[]).some(r=>r&&r.seatId===channel.seatId);
  const answered=new Set(rows.filter(n=>n.kind==='note'&&n.author==='staffmor'&&n.replyTo&&/^Owner reports taking the requested action/.test(String(n.text||''))).map(n=>n.replyTo));
  const once=dmOfficeRows.once||(dmOfficeRows.once=new Set());
  const found=selectDmOfficeRows(rows,{isAgent,toAgent,ownRow,namesOf:authorNamesOf,needs,answered,once,machineBooking,noiseRe:noise});
  for(const m of found)once.add(m.id);
  const entry=was&&was.overview===S.overview?was:{overview:S.overview,found:new Map()};entry.found.set(channel.id,found);kept.set(rows,entry);
  loadDmThreadReplies(channel,office,found);
  return found;
}
const dmThreadState={key:null,phase:'idle',roots:[],repliesByRoot:{},channelId:null,fetchedAt:0,maxSeq:0,loadedDm:null};
function loadDmThreadReplies(channel,office,found){
  if(!channel.seatId&&!channel.staffmor)return;
  const firstLoad=dmThreadState.loadedDm!==channel.id;
  const seat=channel.staffmor?null:channel.seatId;
  const makeReq=(vis,extra,isFirst)=>{
    if(typeof buildDmThreadRequest==='function'){
      return buildDmThreadRequest({found:vis,extraRoots:extra,channelId:channel.id,loadedDm:isFirst?null:channel.id,stateChannelId:dmThreadState.channelId,maxSeq:dmThreadState.maxSeq,seat,cap:200});
    }
    const ids=[];const seen=new Set();
    for(const m of vis||[]){const id=typeof m==='string'?m:m?.id;if(id&&!seen.has(id)){seen.add(id);ids.push(id);}}
    const visCap=ids.length>200?ids.slice(-200):ids;const kept=new Set(visCap);
    const ex=[];const exSeen=new Set();
    if(!isFirst&&dmThreadState.channelId===channel.id)for(const m of extra||[]){const id=typeof m==='string'?m:m?.id;if(id&&!kept.has(id)&&!exSeen.has(id)){exSeen.add(id);ex.push(id);}}
    const room=Math.max(0,200-visCap.length);const rootIds=[...visCap,...(ex.length>room?ex.slice(-room):ex)];
    const sinceSeq=isFirst?0:dmThreadState.maxSeq;
    const params={roots:rootIds.join(','),sinceSeq:String(sinceSeq),seatRoots:isFirst?'1':'0'};if(seat)params.seat=seat;
    return {firstLoad:isFirst,rootIds,sinceSeq,params};
  };
  const req=makeReq(found,dmThreadState.roots,firstLoad);
  const key=[S.org.org.id,office.id,channel.id,channel.seatId||'staffmor',req.rootIds.join(',')].join('|');
  if(dmThreadState.key===key&&(dmThreadState.phase==='loading'||(dmThreadState.phase==='ready'&&Date.now()-dmThreadState.fetchedAt<15000)))return;
  dmThreadState.key=key;dmThreadState.phase='loading';dmThreadState.channelId=channel.id;dmThreadState.fetchedAt=Date.now();
  const query=new URLSearchParams(req.params);
  queueMicrotask(()=>{api('GET','/api/orgs/'+encodeURIComponent(S.org.org.id)+'/channels/'+encodeURIComponent(office.id)+'/dm-thread-replies?'+query).then(data=>{
    if(dmThreadState.key!==key)return;
    const isAgent=channel.staffmor?m=>(m.author==='staffmor'&&!m.intake)||(m.author==='assistant'&&!m.speakerSeatId):m=>m.author==='assistant'&&m.speakerSeatId===channel.seatId;
    const fresh={};
    for(const [rootId,list] of Object.entries(data.repliesByRoot||{})){const kept=(list||[]).filter(m=>['message','report'].includes(m.kind)&&!machineBooking(m)&&(ownRow(m)||isAgent(m)));if(kept.length)fresh[rootId]=kept;}
    if(firstLoad){
    const officeRows=[...(S.messages.get(office.id)||[]),...(data.roots||[])],needs=roomForYou(office).needs;
    const toAgent=channel.staffmor?m=>m.toStaffmor===true||(m.recipients||[]).some(r=>r&&r.staffmor===true):m=>m.assigneeId===channel.seatId||(m.recipients||[]).some(r=>r&&r.seatId===channel.seatId);
    const visIds=found.map(m=>m.id);
    if(typeof selectDmExtraRoots==='function'){
      dmThreadState.roots=selectDmExtraRoots(data.roots||[],{visibleIds:visIds,repliesByRoot:fresh,officeRows,isAgent,toAgent,ownRow,needs});
    }else{
      const byId=new Map(officeRows.map(m=>[m.id,m]));
      const toHim=m=>Boolean(m.replyTo&&byId.has(m.replyTo)&&ownRow(byId.get(m.replyTo)))||needs.has(m.id);
      dmThreadState.roots=(data.roots||[]).filter(m=>!visIds.includes(m.id)&&(ownRow(m)?(toAgent(m)||(fresh[m.id]||[]).some(isAgent)):isAgent(m)&&['message','report'].includes(m.kind)&&toHim(m)));
    }
    dmThreadState.repliesByRoot=fresh;
    const nextReq=makeReq(found,dmThreadState.roots,false);
    dmThreadState.key=[S.org.org.id,office.id,channel.id,channel.seatId||'staffmor',nextReq.rootIds.join(',')].join('|');
    }else{
    for(const [rootId,list] of Object.entries(fresh)){const have=new Map((dmThreadState.repliesByRoot[rootId]||[]).map(m=>[m.id,m]));for(const m of list)have.set(m.id,m);dmThreadState.repliesByRoot[rootId]=[...have.values()].sort((a,b)=>(a.seq||0)-(b.seq||0));}
    }
    if(Number.isSafeInteger(data.throughSeq))dmThreadState.maxSeq=firstLoad?data.throughSeq:Math.max(dmThreadState.maxSeq,data.throughSeq);
    dmThreadState.loadedDm=channel.id;dmThreadState.phase='ready';render();
  },()=>{if(dmThreadState.key===key)dmThreadState.phase='failed';});});
}
const taskKept=new WeakMap();
function taskKeep(rows){
  const visit=S.route;let kept=taskKept.get(visit);if(!kept){kept=new Map();taskKept.set(visit,kept);}
  for(const m of rows)kept.set(m.id,m);
  const all=[...kept.values()].sort((a,b)=>(a.seq||0)-(b.seq||0));
  if(all.length>400)for(const m of all.splice(0,all.length-400))kept.delete(m.id);
  return all;
}
const dmLifeline=createDmLifelineLoader({api,orgId:()=>S.org?.org.id||null,isOwner:()=>S.owner===true,render:()=>render()});
function routeReceipt(m){return S.owner===true&&m.author==='assistant'&&/^\s*(?:\S+ (?:turn (?:started|ended)|work queued)\b|completed:\s*no new verified milestone)/i.test(String(m.text||''));}
// Keep the source rows intact for offline access, read coverage, edits and
// reply targets. Only the latest owner DM uses a moving DOM window. While the
// reader is in history, keep its first row stable, including on new arrivals.
const DM_PAGE_ROWS=100;
function dmWindowStart(rows,page,previous){
  let start=Math.max(0,rows.length-DM_PAGE_ROWS);
  const entry=S.feedEntry,anchor=entry?.messageId||entry?.saved?.anchor?.id?.replace(/^msg-/,'')||S.pinned?.messageId;
  const focused=previous&&previous!==document.activeElement&&previous.contains(document.activeElement);
  if(start&&previous&&(!entry||entry.saved)&&previous.querySelector(':scope > .msg[data-seq]')&&(!page.followingLatest||focused||previous.querySelector('details[open]'))){
    // A fully revealed window must accept prepended network pages too.
    start=page.dmFirst?Math.max(0,Math.min(start,rows.findIndex(m=>m.id===page.dmFirst))):0;
  }
  if(start&&anchor){
    const at=rows.findIndex(m=>m.id===anchor);
    if(at>=0)start=Math.min(start,Math.max(0,at-10));
  }
  if(entry?.saved&&!anchor&&!entry.saved.atBottom)start=0;
  // Keep the join visible if a cached stretch and the latest page meet at
  // the window boundary. A page fetched into that gap stays between its rows.
  if(start&&start===rows.length-DM_PAGE_ROWS&&page.coverage?.length&&rows[start-1].channelId===rows[start].channelId&&historyGapCursor(page.coverage,rows[start-1],rows[start]))start--;
  while(start&&rows[start].dmThreadRoot)start--;
  page.dmFirst=start?rows[start].id:null;
  return start;
}
function dmEarlierButton(rows,start,page){
  const next=start>DM_PAGE_ROWS?rows[start-DM_PAGE_ROWS].id:null;
  return h('button',{class:'btn quiet',type:'button','data-dm-earlier':'true','data-dm-key':'dm-earlier',onclick:e=>{
    const feed=e.currentTarget.closest('.feed'),route=S.route;
    if(feed!==document.querySelector('.conversation .feed')||page!==latestPage(route.channelId))return;
    const place=olderPlace(),focused=e.currentTarget===document.activeElement;
    takeReadingOwnership();page.dmFirst=next;
    route.olderAtRevision=route.readingRevision;
    render();keepOlderPlace(place,route,route.readingRevision);
    if(focused)document.querySelector('.conversation .feed')?.focus({preventScroll:true});
  }},'Show earlier messages');
}
// Keep the fingerprint on the retained article itself. Detached rows, unrelated
// rooms and other members can never populate this draw's cache.
function dmMessageRow(m,ctx,cache){
  if(!cache||m.channelId!==cache.channelId||m.kind!=='message'||m.context?.about||m.intake||m.dmThreadRoot||m.delivery||m.attachments?.length||cache.turns?.has(m.id))return renderMessage(m,ctx);
  const seat=m.via&&seatById(m.speakerSeatId);
  const signature=JSON.stringify([m,cache.date,speakerOf(m),seat&&platformLabel(seat.platform,seat),ctx.replyRef?.outerHTML,ctx.receipt?.outerHTML,
    feedTextOpen.has(m.id),S.openDetails.has(m.id),isMessageTracked(m),trackingMessageIds.has(m.id)]);
  const old=cache.previous.get('msg-'+m.id);
  if(old?.__dmSignature===signature&&!old.classList.contains('is-target'))return old;
  const node=renderMessage(m,ctx);
  node.__dmSignature=signature;
  return node;
}
function renderFeed(channel, feed, notes) {
  const byId = new Map(feed.map((m) => [m.id, m]));
  const lastOwn = conversationRows(feed,true).reverse().find((m) => m.author === 'owner' && (!m.memberId || m.memberId === ownerMemberId()) && m.kind === 'message');
  const empty = !S.messages.has(channel.id)
    ? ''
    : channel.kind !== 'direct'
    ? 'No messages yet. Write to the conversation or mention a participant.'
    : channel.staffmor ? 'Ask Staffmor anything: plans, what to do next, who should do what.' : 'This is your conversation with ' + channel.name + '. Everything you write here goes to ' + channel.name + '.';
  const readError = S.readErrors.get(historyErrorKey(channel.id));
  const preview=!S.route.selectedTaskId&&!feed.length&&S.chatsOrg===S.org?.org.id?conversationPreview({channel,row:chatRows().find(r=>r.channelId===channel.id),threadId:S.route.threadId}):null;
  const directEmpty = !readError && S.messages.has(channel.id) && channel.kind === 'direct' && h('div', { class: 'comm-dm-empty' },
    channel.staffmor ? h('img', { class: 'comm-dm-avatar', src: AVATAR, alt: '' }) : h('span', { class: 'comm-dm-avatar', 'aria-hidden': 'true' }, initialsOf(channel.name)),
    h('div', null, h('h2', null, 'Say hello to ' + channel.name), h('p', null, 'Send your first direct message to ' + channel.name + '.'),
      h('button', { class: 'btn', type: 'button', onclick: () => focusText(document.getElementById('composer-text')) }, 'Write a message')));
  const posted = new Set(feed.map((m) => m.clientId).filter(Boolean));
  const taskId=channel.kind==='room'&&!channel.conversation&&!channel.private?S.route.selectedTaskId:null;
  const pending = outboxOf(channel.id).filter((x) => x.state !== 'confirmed' && !posted.has(x.clientId) && pendingInFocusedTask(x,taskId));
  const apAsk=taskId?new Set():agentAskIds(channel),fromOffice=channel.kind==='direct'&&!taskId?dmOfficeRows(channel).filter(m=>!apAsk.has(m.id)):[];for(const m of fromOffice)byId.set(m.id,m);
  if(channel.kind==='direct'&&!taskId&&(dmThreadState.phase==='ready'||dmThreadState.loadedDm===channel.id)&&dmThreadState.channelId===channel.id)for(const m of dmThreadState.roots)if(!byId.has(m.id)&&!apAsk.has(m.id)){fromOffice.push(m);byId.set(m.id,m);}
  let direct=chronologicalConversation(channel),ordered=roomFilterRows(channel,conversationRows(fromOffice.length?[...feed,...fromOffice]:feed,direct)).filter(m=>!apAsk.has(m.id)),page=latestPage(channel.id);
  if(channel.kind==='direct'&&!taskId&&(dmThreadState.phase==='ready'||dmThreadState.loadedDm===channel.id)&&dmThreadState.channelId===channel.id){for(const list of Object.values(dmThreadState.repliesByRoot))for(const m of list)byId.set(m.id,m);ordered=nestDmThreadReplies(ordered,dmThreadState.repliesByRoot);}
  const replied=lastOwn&&feed.some(m=>m.seq>lastOwn.seq&&m.author==='assistant'&&m.kind==='message');
  const waiting=channel.kind==='direct'&&!replied&&lastOwn&&directWorking(lastOwn,channel.id);
  const pendingRows=pending.toSorted((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const office=roomFilterable(channel)&&!taskId,officeKind=office?roomFilterFor(channel.id).kind:null;
  const chatScope=office&&officeKind==='all'&&S.owner===true&&!corner?.state.open?readingScope(channel.id)+':chat':null;
  const oldChat=chatScope?document.querySelector('.conversation .feed[data-chat-scope]'):null;
  const chat=chatScope?{scope:chatScope,previous:oldChat?.dataset.chatScope===chatScope?oldChat:null,next:new Map()}:null;
  const dmScope=page&&!office&&direct&&!taskId&&channel.kind==='direct'&&S.owner===true&&!corner?.state.open?readingScope(channel.id)+':dm':null;
  const oldDm=dmScope?document.querySelector('.conversation.is-direct .feed[data-dm-scope]'):null;
  const dmPrev=dmScope&&oldDm?.dataset.dmScope===dmScope?oldDm:null;
  const phHubMode=office&&officeKind==='foryou'&&personalOffice(channel)&&S.owner===true&&!corner?.state.open;
  const phScope=phHubMode?readingScope(channel.id)+':phub':null;
  const oldPh=phScope?document.querySelector('.conversation .feed[data-phub-scope]'):null;
  const phPrev=phScope&&oldPh?.dataset.phubScope===phScope?oldPh:null;
  const fyHomeMode=office&&officeKind==='foryou'&&!personalOffice(channel)&&S.owner===true&&!corner?.state.open;
  const fyScope=fyHomeMode?readingScope(channel.id)+':fyhome':null;
  const oldFy=fyScope?document.querySelector('.conversation .feed[data-fy-scope]'):null;
  const fyPrev=fyScope&&oldFy?.dataset.fyScope===fyScope?oldFy:null;
  if(S.org&&S.owner===true&&!phHubMode&&(workPulseState.orgId!==S.org.org.id||Date.now()-workPulseState.at>15000))void loadWorkPulse(false);
  const queuedRows=pendingRows.map(x=>renderPending(channel,x,byId));
  const dmAvatar=()=>channel.staffmor?h('img',{class:'message-avatar',src:AVATAR,alt:''}):h('span',{class:'message-avatar','data-seat-hue':typeof seatHueOf==='function'?seatHueOf(channel.name):null,'aria-hidden':'true'},initialsOf(channel.name));
  const inline=direct&&!taskId&&channel.kind==='direct'&&channel.seatId?thoughtsInline(channel,ordered,dmAvatar(),pendingRows):null;
  const sess=direct&&!taskId&&channel.kind==='direct'&&channel.seatId?sessionInline(channel,ordered,dmAvatar()):null;
  const late=sess?new Set(ordered.filter(m=>Date.parse(m.createdAt)>=sess.since).map(m=>m.id)):null;
  const start=dmScope?dmWindowStart(ordered,page,dmPrev):0;
  const visible=start?ordered.slice(start):ordered;
  const earlier=start?dmEarlierButton(ordered,start,page):null;
  let cache=null;
  if(dmScope){
    const {locale,timeZone}=new Intl.DateTimeFormat().resolvedOptions();
    cache={channelId:channel.id,date:[new Date().toDateString(),locale,timeZone],turns:inline?.turns,previous:new Map()};
    if(dmPrev)for(const node of dmPrev.children)if(node.__dmSignature)cache.previous.set(node.id,node);
  }
  const savedRows=office&&officeKind==='shipped'?shippedRows(channel):office?officeRows(channel,ordered,byId,page,notes,officeKind,lastOwn&&!pending.length?lastOwn.id:null,chat):visible.map((m,i)=>{
    const away=m.channelId!==channel.id,prev=visible[i-1];
    const ctx={conversation:true,direct,dmThread:Boolean(m.dmThreadRoot),
      dmThreadRootMsg:m.dmThreadRoot?dmThreadTitleMsg(m,byId,id=>(S.messages.get(m.channelId)||[]).find(x=>x&&x.id===id)||null):null,
      elsewhere:away?channelById(m.channelId):null,focusedTaskId:taskId,focusedTaskTitle:conversationTasks.view.data?.selectedTask?.title,
      replyRef:replyRef(m,prev,byId,channel),receipt:away?null:direct&&m.author==='owner'?chatReceipt(m,true):m===lastOwn&&!pending.length?chatReceipt(m,false):null};
    return [!taskId&&!away&&!(prev&&prev.channelId!==channel.id)&&renderHistoryGap(channel.id,page,prev,m),
      dmMessageRow(m,ctx,cache),notes.has(m.id)&&renderNote(notes.get(m.id)),
      !direct&&page?.caughtUp?.floorSeq===m.seq?staffmorCaughtUp({confirmed:true,boundaryKey:readingScope(channel.id)+':'+page.caughtUp.through,key:'caught-up:'+channel.id}):null];
  });
  if(inline)for(const n of [savedRows].flat(Infinity))if(n instanceof Element&&inline.turns.has(n.id.slice(4))&&!(late&&late.has(n.id.slice(4))))n.querySelector(':scope>.message-main>.body')?.before(inline.turns.get(n.id.slice(4)));
  const feedRows=sess?[savedRows].flat(Infinity).flatMap(n=>n instanceof Element&&n.id&&sess.after.has(n.id.slice(4))?[n,...sess.after.get(n.id.slice(4))]:[n]):savedRows;
  const showLifeline=direct&&!taskId&&channel.kind==='direct'&&S.owner===true&&(Boolean(channel.seatId)||Boolean(channel.staffmor))&&typeof dmLifeline!=='undefined';
  if(showLifeline)dmLifeline.ensure(channel);
  const lifeRows=showLifeline?dmLifeline.rowsFor(channel.id):[];
  const lifeState=showLifeline?dmLifeline.stateFor(channel.id):null;
  let renderedFeedRows=feedRows,lifeMore=null;
  if(showLifeline&&lifeRows.length){
    const dmGroups=[];const renderedIds=new Set(ordered.map(m=>m.id));
    for(let i=0;i<visible.length;i++){
      const m=visible[i],slotNodes=[savedRows[i]].flat(Infinity).flatMap(n=>n instanceof Element&&n.id&&sess?.after.has(n.id.slice(4))?[n,...sess.after.get(n.id.slice(4))]:[n]).filter(x=>x instanceof Node);
      if(!slotNodes.length)continue;
      if(m.dmThreadRoot&&dmGroups.length)dmGroups[dmGroups.length-1].nodes.push(...slotNodes);
      else dmGroups.push({atMs:Date.parse(m.createdAt)||0,nodes:slotNodes});
    }
    const lifelineNodes=lifeRows.filter(r=>!renderedIds.has(r.id)&&(!start||!(Date.parse(r.at)<Date.parse(visible[0].createdAt)))).map(r=>({row:r,node:renderLifelineRow(h,r,{when,messageDateText,desktopTextNodes,plainTextNodes:linkifyPlainText,onApproveOpen:row=>{const room=officeFeedRoom();if(room){S.route.selectedTaskId=null;go(chatHref(room.id));setRoomFilter(room.id,{kind:row.approveTab||'foryou'});}}})}));
    renderedFeedRows=mergeLifelineIntoFeed({dmGroups,lifelineNodes,excludeIds:renderedIds});
    if(lifeState&&(lifeState.hasMore||lifeState.olderError))lifeMore=renderLifelineMore(h,{loading:lifeState.loadingOlder,error:lifeState.olderError,onLoadOlder:()=>{const place=olderPlace();void dmLifeline.loadOlder(channel).then(()=>keepOlderPlace(place,S.route,S.route.readingRevision||0));}});
  }
  const top=sess?.after.get('')||[];
  const workingRow=(sess?sess.live:inline?.step)||directChat.replyProgress({show:Boolean(waiting),key:waiting?.messageId+':'+waiting?.turnId,label:channel.name+' is working on your message',avatar:dmAvatar()}); 

  const children=[
    dmOnboardingBanner(channel,taskId),
    feed.length || pending.length || fromOffice.length || lifeRows.length || (direct && (top.length || sess?.live || inline?.step)) || (office && officeKind === 'foryou' && personalOffice(channel)) || (office && officeKind === 'shipped') || (office && officeKind === 'all' && chatApprovalItems(channel, ordered, page).length > 0)
      ? [
          ...(direct?[earlier||lifeMore,!start&&top,renderedFeedRows,queuedRows,workingRow]:[queuedRows.toReversed(),(forYouDrawn=office&&officeKind==='foryou'?forYouMore(channel,ordered):null)?.top,savedRows,officeEmpty(channel,office,officeKind,ordered,page)]),
        ]
      : preview ? h('article',{class:'conversation-message-preview','data-message-preview':preview.messageId},h('small',{},'Latest saved message'+(preview.who?' · '+preview.who:'')),h('p',{},preview.text),h('small',{role:'status'},readError?'Message history is unavailable. Retry above.':'Updating message history…')) : readError ? null : agentEmpty(channel) || directEmpty || h('div', { class: 'empty' }, empty),
    page?.loading&&!page.loading.gap ? h('p',{class:'history-page-status',role:'status'},'Loading older messages…') : page?.error&&!page.error.gap ? h('div',{class:'history-page-status',role:'alert'},'Older messages could not be loaded. ',h('span',{role:'alert'},'Scroll up to try again.')) : null
  ].flat(Infinity).filter(x=>x instanceof Node);
  const phKey=phScope?(personalHubUI?.renderKey?.()||'')+'|'+((forYouDrawn?.top?[forYouDrawn.top].flat(Infinity).filter(Boolean).map(n=>n?.id||'1').join(','):''))+'|'+queuedRows.length:null;
  const fyKey=fyScope?children.map(n=>n.outerHTML||n.textContent||'').join(''):null;
  const freshFeed=h('section',
    { class: 'feed'+(office?' of-feed'+(officeKind==='all'?' is-chat':''):''), tabindex:'0', 'aria-label': 'Messages', 'data-selected-task-id':taskId||null,'data-chat-scope':chatScope,'data-dm-scope':dmScope,'data-phub-scope':phScope,'data-fy-scope':fyScope,'data-task-read-key':taskId?conversationTasks.view.presentationKey:null,...paneDrop(channel),onscroll: (e)=>{ onFeedScroll(e); const el=e.currentTarget; if (el.scrollHeight-el.scrollTop-el.clientHeight<240) { const v=S.route, d2=shippedDrawn.get(v)||SHIPPED_DRAW; if ((shippedItems().length+shippedLineItems().length)>d2) { shippedDrawn.set(v,d2+SHIPPED_DRAW); render(); } } },onwheel:manualReadingIntent,ontouchstart:manualReadingIntent,onpointerdown:manualReadingIntent,onkeydown:manualReadingIntent },...(chat?.previous||dmPrev||phPrev||fyPrev?[]:children));
  if(phScope)freshFeed.__phKey=phKey;
  if(fyScope)freshFeed.__fyKey=fyKey;
  if(chat){freshFeed.__chatRows=chat.next;if(chat.previous)freshFeed.__chatCommit={live:chat.previous,fresh:freshFeed,nodes:children};}
  if(dmPrev){freshFeed.__dmCommit={live:dmPrev,fresh:freshFeed,nodes:children};}
  if(phPrev){freshFeed.__phCommit={live:phPrev,fresh:freshFeed,nodes:children,key:phKey};}
  if(fyPrev){freshFeed.__fyCommit={live:fyPrev,fresh:freshFeed,nodes:children,key:fyKey};}
  return freshFeed;
}

const heldSend=(channelId,m)=>Boolean(m&&outboxOf(channelId).some(x=>x.state==='confirmed'&&x.message?.id===m.id));
function renderHistoryGap(channelId,page,previous,current){
 if(heldSend(channelId,previous)||heldSend(channelId,current))return null;
 const cursor=historyGapCursor(page?.coverage,previous,current);if(!cursor)return null;
 const loading=page?.loading?.gap&&page.loading.cursor===cursor,error=page?.error?.gap&&page.error.cursor===cursor;
 const older=previous.seq<current.seq?previous:current,newer=previous.seq<current.seq?current:previous;
  return h('div',{class:'history-page-status history-gap','data-history-gap-before':cursor,'data-history-gap-anchor':'msg-'+current.id},
   h('button',{id:'history-gap-'+channelId+'-'+older.id,class:'btn quiet',type:'button','aria-disabled':page?.loading?'true':'false','aria-busy':loading?'true':'false',onclick:()=>{if(!page?.loading)loadOlderMessages(channelId,cursor,current.id);}},loading?'Loading messages in between…':error?'Retry loading messages in between':'Load messages in between'),
  error&&h('p',{role:'alert'},'These messages could not be loaded. Your reading position is kept.'),loading&&h('span',{role:'status'},' Loading…'));
}

function aboutRef(m, ctx) {
  const a = m.context && m.context.about, room = a && a.channelId && !ctx.thread && !ctx.corner ? channelById(m.channelId) : null;
  if (!room || room.kind !== 'direct' || !room.seatId) return null;
  const place = channelById(a.channelId), where = place ? conversationLabel(place) : a.label, said = a.messageId ? (S.messages.get(a.channelId) || []).find((x) => x.id === a.messageId) : null;
  const words = said ? 'About ' + (said.author === 'owner' ? 'your' : speakerOf(said) + '’s') + ' message in ' + where + ': “' + clipText(String(said.text || '').replace(/\s+/g, ' '), 80) + '”' : 'About ' + (a.messageId ? 'a message in ' : '') + where;
  return h('p', { class: 'chat-system reply-ref about-ref' }, h('a', { href: chatHref(a.channelId, a.threadId || a.messageId || undefined) }, words));
}
function replyRef(m, prev, byId, room = null) {
  if (!m.replyTo) return null;
  const root = byId.get(m.replyTo) || null;
  const target = resolveReplyTarget(m, { byId, namesOf: authorNamesOf });
  if (room && feedRoom(room)) {
    if (prev && (target ? prev.id === target.id : prev.id === m.replyTo)) return null;
    const line = rowAbout(m, { root, answered: target, memberId: ownerMemberId(), own: ownRow, nameOf: speakerOf, taskTitle: (id) => { const i = [...(S.overview?.needsOwner || []), ...(S.overview?.inProgress || []), ...(S.overview?.results || [])].find((x) => x.id === id); return i ? String(i.title || i.task || '') : ''; } });
    return line ? h('p', { class: 'chat-system reply-ref' }, h('a', { href: chatHref(m.channelId, target ? target.id : m.replyTo) }, line)) : null;
  }
  if (!target || (prev && (prev.id === target.id || (target.id === m.replyTo && prev.replyTo === m.replyTo) || (m.dmThreadRoot && prev.dmThreadRoot === m.dmThreadRoot && target.id === m.dmThreadRoot)))) return null;
  return h('p', { class: 'chat-system reply-ref' }, h('a', { href: chatHref(m.channelId, target.id) }, 'Reply to ' + speakerOf(target) + ': “' + clipText(target.text.replace(/\s+/g, ' '), 80) + '”'));
}

function receipt(m) {
  const waiting = (m.recipients || []).filter((r) => r.state !== 'replied');
  if (!waiting.length) return null;
  const by = (state) => waiting.filter((r) => r.state === state);
  const names = (list) => nameList(list.map((r) => r.name));
  const people = S.preview && S.preview.channelId === m.channelId ? S.preview.people : [];
  const offline = by('queued').some((r) => (people.find((p) => p.name === r.name) || {}).state === 'disconnected');
  const parts = [];
  for (const r of waiting) { const w = waitingReason(r); if (w && r.state !== 'queued') parts.push(w); }
  const seatReasons = workPulseState.orgId === S.org?.org?.id ? (workPulseState.data?.commsHealth?.seatReasons || null) : null;
  if (by('queued').length) parts.push(...by('queued').map((r) => {
    const label = r.unreachable === true && r.seatId && typeof seatReasons?.[r.seatId]?.shortLabel === 'string' ? seatReasons[r.seatId].shortLabel.trim() : '';
    return label ? 'Sent (' + label + '): ' + (r.name || 'the agent') : waitingReason(r);
  }));
  for (const via of ['claude-code', 'codex', null]) {
    const here = by('delivered').filter((r) => placeOf(r) === via);
    if (here.length) parts.push(whereDelivered(names(here), via));
  }
  for (const state of ['accepted-active', 'started', 'read']) if (by(state).length) parts.push(RECEIPT[state].label(names(by(state))));
  for (const state of ['uncertain', 'declined']) for (const r of by(state)) parts.push(RECEIPT[state].label(r.name, r));
  if (offline) parts.push('not connected, your message will wait');
  const tone = by('declined').length ? 'error' : by('queued').length || by('uncertain').length ? 'queued' : 'delivered';
  return h('p', { class: 'message-status', 'data-state': tone }, parts.join(' · '));
}
function chatReceipt(m,direct=false) {
  let receipt = chatReceiptDecision(messageReceipt(m,{direct})); if (!receipt) return null;
  const seatReasons = workPulseState.orgId === S.org?.org?.id ? (workPulseState.data?.commsHealth?.seatReasons || null) : null;
  if (seatReasons && receipt.state !== 'declined' && receipt.state !== 'uncertain' && Array.isArray(receipt.unreachable) && receipt.unreachable.length > 0) {
    const deliveredSet = new Set(['delivered', 'accepted-active', 'started', 'read', 'replied']);
    const unreachRows = (m.recipients || []).filter((r) => r && !deliveredSet.has(r.state) && r.unreachable === true);
    const hasSpecific = unreachRows.some((r) => r.seatId && typeof seatReasons[r.seatId]?.shortLabel === 'string' && seatReasons[r.seatId].shortLabel.trim());
    if (hasSpecific) {
      const groups = new Map();
      const details = [];
      for (const r of unreachRows) {
        const sr = r.seatId ? seatReasons[r.seatId] : null;
        const shortLabel = typeof sr?.shortLabel === 'string' && sr.shortLabel.trim() ? sr.shortLabel.trim() : 'can’t be reached';
        const word = 'Sent (' + shortLabel + ')';
        if (!groups.has(word)) groups.set(word, []);
        groups.get(word).push(r.name || 'an agent');
        if (typeof sr?.detail === 'string' && sr.detail.trim() && !details.includes(sr.detail.trim())) details.push(sr.detail.trim());
      }
      const upgradedLabel = [...groups.entries()].map(([w, names]) => w + ': ' + names.join(', ')).join(' · ');
      const upgradedDetail = details.length ? details.join(' ') : receipt.detail;
      receipt = { ...receipt, label: upgradedLabel, detail: upgradedDetail };
    }
  }
  if(direct)return directChat.receipt({key:m.id,label:receipt.label,state:receipt.state,detail:receipt.detail});
  return h('p', { class: 'message-status office-message-status comm-message-receipt', 'data-state': receipt.state, title: receipt.detail },
    h('span', { class: 'comm-receipt-word' }, receipt.label), h('span', { class: 'visually-hidden' }, receipt.detail));
}

function workLine(m) {
  const d = m.delivery;
  if (!d) return null;
  const c = d.claim && d.claim.active && !d.claim.expired ? d.claim : null;
  const paused = d.state === 'waiting-for-assistant' ? pausedLabel() : null;
  return h('p', { class: 'chat-system', 'data-state': d.state }, paused || WORK_WORDS[d.state] || d.state, c ? ' · picked up in ' + viaName(c.via) + ' ' + when(c.claimedAt) : '');
}

function renderPending(channel, x, byId) {
  const target = x.replyTo ? byId.get(x.replyTo) : null;
  const holder = x.target ? (x.target === 'staffmor' ? null : seatById(x.target)) : null;
  const head = [h('span', { class: 'who' }, 'You')];
  if (x.target) head.push(h('span', null, holder ? 'gave ' + holder.name + ' a task' : 'gave Staffmor a job'));
  const draft=draftFor(threadDraftKey(channel.id,x.replyTo));
  const composerEmpty = !draft.text.trim()&&!draft.attachments?.length;
  const feedback=sendStateFeedback(channel.id,x);
  const actions=x.state==='sending'?[]:[
    x.state==='failed'&&{label:'Retry',onClick:()=>retrySend(channel.id,x.clientId)},
    composerEmpty&&{label:'Edit',onClick:()=>editSend(channel.id,x.clientId)},
    x.text&&{label:'Copy',onClick:copyText(x.text,'Message copied')},
    {label:'Discard',onClick:()=>discardSend(channel.id,x.clientId)}];
  const status=x.state==='sending'?h('div',{class:'message-status office-message-status pending-status','data-state':'sending',role:'status'},'Sending…'):channel.kind==='direct'?directChat.receipt({key:x.clientId,label:x.state==='sending'?'Sending…':x.error||'Not confirmed',state:x.state==='sending'?'pending':'uncertain',actions:actions.filter(Boolean).map(a=>h('button',{type:'button',class:'btn quiet',onclick:a.onClick},a.label))}):h('div',{class:'message-status office-message-status pending-status','data-state':x.state,role:x.state==='sending'?'status':'alert'},
    reactionFeedback.notice({key:'send:'+channel.id+':'+x.clientId,...feedback,actions,live:false}));
  return h(
    'article',
    { class: 'msg message speaker-you is-pending', 'data-pending': x.state, 'data-client-id': x.clientId },
    h('span', { class: 'message-avatar', 'aria-hidden': 'true' }, initialsOf('You')),
    h('div', { class: 'message-main' },
      h('div', { class: 'msg-head' }, head),
      target && h('p', { class: 'chat-system reply-ref' }, 'Reply to ' + speakerOf(target) + ': “' + clipText(target.text.replace(/\s+/g, ' '), 80) + '”'),
      x.text&&h('p', { class: 'body' }, x.text),
      x.attachments?.length>0&&h('div',{class:'msg-attachments'},x.attachments.map(a=>mediaView.attachment(stagedDescriptor(channel,a),{key:mediaIdentity(S.org.org.id,channel.id,a.uploadId),staged:true}))),
      status,
      x.state==='rejected'&&x.errorCode&&h('details',{class:'send-error-details'},h('summary',null,'Details'),h('p',null,'Office response: '+x.errorCode))),
  );
}

const feedBusy = new Set();
const feedTextOpen = new Set();
async function feedRefresh() {
  if (!S.org || S.owner !== true) return;
  const orgId = S.org.org.id;
  try { const x = await api('GET', orgPath() + '/overview'); if (S.org?.org.id === orgId) { S.overview = projectConfirmedOwnerCompletions(x); render(); } } catch {   }
}
async function feedDecide(item, decision) {
  const id = item.request?.id; if (!id || feedBusy.has(id)) return;
  feedBusy.add(id);
  render();
  try {
    const receipt = await (decision === 'chat' ? ownerWorkspaceChat(item) : ownerWorkspaceAnswer(item, decision));
    if (decision === 'approve' && receipt) { shippedLines.at = 0; void loadShippedLines(true, true); }
  } finally {
    feedBusy.delete(id);
    await feedRefresh();
  }
}
function feedRoom(c) { return Boolean(c && c.kind === 'room' && !c.conversation && !c.staffmor && (wpSide() === 'personal' ? c.domain === 'personal' : !isNeedsRoom(c) && c.domain !== 'personal' && !c.private)); }
function officeFeedRoom() { const rooms = S.org ? S.org.channels.filter(feedRoom) : []; return rooms.find((c) => c.name === 'general') || rooms[0] || null; }
function officeFeedHref() { const c = officeFeedRoom(); return c ? chatHref(c.id) : null; }
function officeFeedCurrent() { const c = officeFeedRoom(), r = S.route; return Boolean(c && r.view === 'channel' && r.channelId === c.id && !r.threadId && !r.selectedTaskId); }
const feedSeen = new Map();
function feedNewAbove(place) {
  const id = S.route.channelId, channel = channelById(id);
  if (S.route.view !== 'channel' || S.route.threadId || S.route.selectedTaskId || !feedRoom(channel) || !S.messages.has(id)) return 0;
  const all = (S.messages.get(id) || []).filter((m) => m.kind !== 'note'), newest = Math.max(0, ...all.map((m) => m.seq || 0));
  const atNewest = place && place.channelId === id && (chronologicalConversation(channel) ? place.atBottom : place.atTop);
  if (!feedSeen.has(id) || atNewest) { feedSeen.set(id, newest); return 0; }
  const seen = feedSeen.get(id), me = ownerMemberId();
  return roomFilterRows(channel, all).filter((m) => (m.seq || 0) > seen && !(m.author === 'owner' && (!m.memberId || m.memberId === me))).length;
}
const requestCorrect={open:null,text:'',clientId:null,busy:false,error:'',sent:new Map()};
async function requestCorrectSend(item){
  const r=requestCorrect,id=item?.request?.id,text=r.text.trim(),orgId=S.org?.org.id;
  if(!id||!text||r.busy||S.owner!==true||S.conn!=='ok')return;
  r.busy=true;r.error='';render();
  try{
    const agent=item.assignee?.name||'the agent';
    if(!item.channelId){r.error='Not sent. Open the task to reply to '+agent+'. Your words are kept.';return;}
    const where={channelId:item.channelId,replyTo:item.id,href:chatHref(item.channelId,item.id),to:agent,fallback:false};
    const clientId=r.clientId||(r.clientId=newKey());
    const stored=queueSend(where.channelId,{clientId,attachments:[],text,target:'',replyTo:where.replyTo,about:null,state:'sending',error:null,at:new Date().toISOString()});
    r.sent.set(id,{channelId:where.channelId,href:where.href,clientId,acked:false,to:where.to,fallback:where.fallback});
    if(!stored){r.error='Sending, but this device could not save it. Your words stay here until it is confirmed.';return;}
    r.open=null;r.text='';r.clientId=null;
  }catch(e){if(S.org?.org.id===orgId)r.error='Not sent. '+e.message;}
  finally{r.busy=false;if(S.org?.org.id===orgId)render();}
}
let taskEndHeld=null,taskEndsOpen=false,taskEndNote=null;
const taskEndSent=new Map();
const taskEndsOffered=i=>Boolean(i&&i.ending&&typeof i.ending==='object');
const taskGoneQuiet=i=>Boolean(taskEndsOffered(i)&&taskQuietSince(i)&&!ownerLastWord(i)&&!taskEndSent.has(i.id));
const taskClosable=i=>Boolean(taskEndsOffered(i)&&['working','waiting-for-assistant'].includes(i.state)&&!i.ending.closedAt&&!taskEndSent.has(i.id));
function taskEndHold(op,items,e,bulk=false){
  e?.stopPropagation();
  if(taskEndHeld)taskEndCommit();
  const list=items.filter(i=>op==='close'?taskClosable(i):taskQuietSince(i)&&!taskEndSent.has(i.id));if(!list.length)return;
  taskEndHeld={op,ids:list.map(i=>i.id),who:[...new Set(list.map(i=>i.assignee?.name||'Staffmor'))],reason:'',clientId:newKey(),bulk};
  taskEndNote=null;render();
  document.getElementById('task-end-undo')?.focus({preventScroll:true});
}
function taskEndUndo(e){e?.stopPropagation();taskEndHeld=null;render();document.getElementById(taskEndsOpen?'task-ends-toggle':'task-ends-wrap-all')?.focus({preventScroll:true});}
async function taskEndCommit(leaving=false){
  const held=taskEndHeld;if(!held||!S.org)return;taskEndHeld=null;
  const url=orgPath()+'/task-ends',body={clientId:held.clientId,op:held.op,items:held.ids,...(held.op==='close'&&held.reason.trim()?{reason:held.reason.replace(/\s+/g,' ').trim().slice(0,200)}:{})};
  if(leaving){try{fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:true}).catch(()=>{});}catch{}return;}
  for(const id of held.ids)taskEndSent.set(id,{op:held.op});
  render();
  try{
    const r=await api('POST',url,body),missed=(r.items||[]).filter(x=>!x.ended);
    if(missed.length)taskEndNote={text:missed.length===1?'1 task had moved on and was left as it is.':missed.length+' tasks had moved on and were left as they are.'};
    try{S.overview=projectConfirmedOwnerCompletions(await api('GET',orgPath()+'/overview'));}catch{}
  }catch(err){taskEndNote={text:'Not sent: '+String(err?.message||'the office did not answer').replace(/\.$/,'')+'. Nothing changed.',error:true};}
  for(const id of held.ids)taskEndSent.delete(id);
  render();
}
function taskEndNext(e){
  if(!taskEndHeld){if(taskEndNote&&!taskEndNote.error&&e?.type==='pointerdown'&&!e.target?.closest?.('#task-ends'))taskEndNote=null;return;}
  if(e&&e.type==='keydown'&&['Tab','Shift','Control','Alt','Meta'].includes(e.key))return;
  if(e&&e.target&&e.target.closest&&e.target.closest('[data-task-end-held]'))return;
  taskEndCommit();
}
document.addEventListener('pointerdown',taskEndNext,true);document.addEventListener('keydown',taskEndNext,true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)taskEndCommit(true);});
addEventListener('pagehide',()=>taskEndCommit(true));
function taskEndHeldRow(held){
  const n=held.ids.length,many=n>1;
  const text=held.op==='close'?(many?'Closing '+n+' tasks.':'Closing this task.'):(many?'Asking '+n+' tasks to wrap up.':'Asking '+held.who[0]+' to wrap up.');
  return h('div',{class:'owner-task-turn of-ends-held','data-task-end-held':'',role:'status'},
    h('span',null,text),
    h('button',{type:'button',class:'of-act of-ends-undo',id:'task-end-undo',onclick:taskEndUndo},'Undo'),
    held.op==='close'?h('input',{type:'text',class:'of-ends-reason',id:'task-end-reason',maxlength:'200',autocomplete:'off',placeholder:'Reason (optional)','aria-label':'Reason for closing, optional',value:held.reason,
      oninput:e=>{held.reason=e.currentTarget.value;},onkeydown:e=>{if(e.key==='Enter'){e.preventDefault();taskEndCommit();}}}):null);
}
function taskEndRow(item,{closeOnly=false}={}){
  const who=item.assignee?.name||'Staffmor',can=S.conn==='ok'?null:true;
  if(taskEndHeld&&!taskEndHeld.bulk&&taskEndHeld.ids.includes(item.id))return taskEndHeldRow(taskEndHeld);
  const sent=taskEndSent.get(item.id);
  if(sent)return h('div',{class:'owner-task-turn',role:'status'},h('span',null,sent.op==='close'?'Closing…':'Asking '+who+' to wrap up…'));
  return h('div',{class:'owner-task-turn of-ends-row'},
    closeOnly?null:h('button',{type:'button',class:'of-act of-ends-wrap',id:'task-wrap-'+item.id,disabled:can,title:'Sends '+who+' one message: finish now with the result, or say what is left and stop.',onclick:e=>taskEndHold('wrap-up',[item],e)},'Wrap up'),
    h('button',{type:'button',class:'of-act of-ends-close',id:'task-close-'+item.id,disabled:can,title:'Ends this task as it is. Nothing is deleted.',onclick:e=>taskEndHold('close',[item],e)},'Close'));
}
function taskQuietLine(quiet,on){
  const held=taskEndHeld&&taskEndHeld.bulk?taskEndHeld:null,n=quiet.length,can=S.conn==='ok'?null:true;
  if(!n&&!held&&!taskEndNote)return null;
  const sep=()=>h('span',{class:'of-ends-sep','aria-hidden':'true'},'·');
  const line=held?taskEndHeldRow(held):n?h('div',{class:'of-ends-line'},
    h('button',{type:'button',class:'of-ends-toggle',id:'task-ends-toggle','aria-expanded':String(taskEndsOpen),'aria-controls':'task-ends-list',onclick:()=>{taskEndsOpen=!taskEndsOpen;render();}},
      h('i',{class:'of-ends-dot','aria-hidden':'true'}),n+' gone quiet'),
    sep(),h('button',{type:'button',class:'of-act of-ends-all',id:'task-ends-wrap-all',disabled:can,title:'Sends each agent one message: finish now with the result, or say what is left and stop.',onclick:e=>taskEndHold('wrap-up',quiet,e,true)},'Wrap up all'),
    sep(),h('button',{type:'button',class:'of-act of-ends-all',id:'task-ends-close-all',disabled:can,title:'Ends them as they are. Nothing is deleted.',onclick:e=>taskEndHold('close',quiet,e,true)},'Close all')):null;
  return h('section',{class:'of-ends',id:'task-ends','aria-label':'Tasks gone quiet'},line,
    taskEndNote?h('p',{class:'of-ends-note'+(taskEndNote.error?' is-error':''),role:taskEndNote.error?'alert':'status'},taskEndNote.text):null,
    n&&taskEndsOpen&&!held?h('div',{class:'of-ends-list',id:'task-ends-list'},quiet.map(i=>projectCard(i,on))):null);
}
function projectEnds(i,st,who){
  const e=taskEndsOffered(i)?i.ending:null;if(!e)return '';
  if(e.closedAt)return 'You closed this at '+when(e.closedAt)+(e.closedReason?': '+e.closedReason:'.');
  if(st!=='done'&&st!=='stopped'&&e.wrapAt&&!taskQuietSince(i)&&Date.parse(e.wrapAt)>=Date.parse(i.updatedAt||0))return 'You asked '+who+' to wrap up at '+when(e.wrapAt)+'. Waiting for '+who+'.';
  return '';
}
const TASK_NUDGE_TEXT='Please continue this task. If something is in the way, tell me in one sentence what you need from me.';
const taskNudgeKey=org=>'staffmor.task-nudges.'+org;
let taskNudges=null;
function taskNudgesHere(){
  const org=S.org?.org.id;if(!org)return new Map();
  if(taskNudges?.org!==org){
    let saved=null;try{saved=JSON.parse(sessionStorage.getItem(taskNudgeKey(org))||'null');}catch{saved=null;}
    const ok=([id,v])=>/^msg_[a-z0-9]+$/.test(id)&&v&&typeof v.clientId==='string'&&v.clientId.length<=80&&/^chan_[a-z0-9]+$/.test(v.channelId||'')&&Number.isFinite(Date.parse(v.at));
    taskNudges={org,map:new Map(saved&&typeof saved==='object'?Object.entries(saved).filter(ok).slice(0,200).map(([id,v])=>[id,{clientId:v.clientId,channelId:v.channelId,at:v.at,acked:v.acked===true}]):[])};
  }
  return taskNudges.map;
}
function taskNudgesSave(){try{if(taskNudges)sessionStorage.setItem(taskNudgeKey(taskNudges.org),JSON.stringify(Object.fromEntries(taskNudges.map)));}catch{ }}
function taskNudge(item){
  if(S.owner!==true||S.conn!=='ok'||!item?.channelId||!taskQuietSince(item)&&!taskIdle(item))return;
  const map=taskNudgesHere(),n=map.get(item.id)||{clientId:newKey(),channelId:item.channelId,at:new Date().toISOString(),acked:false};
  if(n.acked)return;
  map.set(item.id,n);taskNudgesSave();
  queueSend(n.channelId,{clientId:n.clientId,attachments:[],text:TASK_NUDGE_TEXT,target:'',replyTo:item.id,about:null,state:'sending',error:null,at:n.at});
  render();
}
function taskTurn(item){
  if(S.owner!==true||!item?.id)return null;
  if(taskEndsOffered(item)&&taskQuietSince(item))return taskEndRow(item);
  if(taskEndsOffered(item)&&item.ending.wrapAt&&Date.parse(item.ending.wrapAt)>=Date.parse(item.updatedAt||0))return null;
  const map=taskNudgesHere(),n=map.get(item.id),who=item.assignee?.name||'the agent';
  if(!taskQuietSince(item)&&!taskIdle(item)){if(n){map.delete(item.id);taskNudgesSave();}return null;}
  const ask=label=>h('button',{type:'button',class:'btn quiet owner-task-nudge',id:'task-nudge-'+item.id,disabled:S.conn!=='ok'||!item.channelId?true:null,onclick:e=>{e.stopPropagation();taskNudge(item);}},label);
  if(!n)return h('div',{class:'owner-task-turn'},ask('Ask '+who+' to continue'));
  const post=outboxOf(n.channelId).find(x=>x.clientId===n.clientId);
  if(!n.acked&&(post?.state==='confirmed'||(S.messages.get(n.channelId)||[]).some(m=>m.clientId===n.clientId))){n.acked=true;taskNudgesSave();}
  if(n.acked)return h('div',{class:'owner-task-turn',role:'status'},h('span',null,'You asked '+who+' to continue at '+when(n.at)+'.'));
  if(!post){map.delete(item.id);taskNudgesSave();return h('div',{class:'owner-task-turn'},ask('Ask '+who+' to continue'));}
  if(post.state==='sending')return h('div',{class:'owner-task-turn',role:'status'},h('span',null,'Asking '+who+'…'));
  return h('div',{class:'owner-task-turn',role:'alert'},h('span',null,post.state==='rejected'||post.sendOutcome==='rejected'?'Not sent.':'Not confirmed. It may have arrived.'),ask('Retry'));
}
function requestLead(item){
  const b=item?.blocker,who=item?.assignee?.name||'The agent',d=b?.decision?.decision||null;
  if(!item?.request?.id)return '';
  if(!d)return b?.askKind==='action'?who+' needs you to do something.':who+' needs a yes or no from you.';
  if(b.canRecordAction===true)return who+' is waiting on you.';
  if(d==='deny')return 'You said no. '+who+' is on hold.';
  if(d==='chat')return 'You asked for changes. '+who+' is on hold.';
  return feedTaskState(item);
}
function requestDirection(item){
  const b=item?.blocker,who=item?.assignee?.name||'The agent';
  if(!item?.request?.id||!b)return '';
  if(!b.decision?.decision&&b.askKind==='action')return 'Do it, then press Done. '+who+' checks it and goes on.';
  if(!b.decision?.decision||b.canRecordAction!==true)return '';
  return requestNeeds(item)?.action?'When you’ve done what '+who+' asked, press Done.':'Press Done and '+who+' goes on.';
}
const REQUEST_ACTION_DEFAULTS=['Review the exact request above with Staffmor in the original conversation and take the supported action it specifies. The assigned worker must then verify recovery.','Review this original worker request with Staffmor. Take the supported action it specifies; acknowledgement alone is not recovery.'];
function requestNeeds(item){
  const b=item?.blocker;if(!b||!(b.decision?.decision?b.canRecordAction===true:b.askKind==='action'))return null;
  const said=String(b.ownerAction||'').trim(),action=REQUEST_ACTION_DEFAULTS.includes(said)?'':said,limit=String(b.limitation||'').trim();
  return action||limit?{action,limit,native:b.actionKind==='original-native-app'}:null;
}
function requestStream(item,{extra=null,place='home'}={}){
  const b=item?.blocker,id=item?.request?.id;
  if(!id||S.owner!==true)return null;
  const r=requestCorrect,who=item.assignee?.name||'The agent',can=S.conn==='ok'&&ownerInboxKnown(),decided=b?.decision?.decision||null;
  const key=b?blockerActionKey(b):null,clearing=key?blockerActionFlights.has(key):false,clearError=key?blockerActionErrors.get(key)||'':'';
  const deciding=feedBusy.has(id),toClear=!!decided&&b.canRecordAction===true,step=!decided&&b?.askKind==='action';
  const focusNext=target=>requestAnimationFrame(()=>requestAnimationFrame(()=>focusText(document.getElementById(target),{preventScroll:true})));
  const sent=r.sent.get(id),post=sent?outboxOf(sent.channelId).find(x=>x.clientId===sent.clientId):null;
  if(sent&&!sent.acked&&(post?.state==='confirmed'||(S.messages.get(sent.channelId)||[]).some(m=>m.clientId===sent.clientId))){sent.acked=true;if(r.open===id&&r.clientId===sent.clientId){r.open=null;r.text='';r.clientId=null;r.error='';}}
  const thread=sent?h('a',{href:sent.href},post&&['failed','rejected'].includes(post.state)?'Retry in the conversation':'Open the conversation'):null;
  const state=place==='feed'?requestLead(item):'';
  const record=async()=>{await recordOwnerBlockerAction(b);await feedRefresh();(document.getElementById('request-correct-open-'+id)||document.getElementById('owner-workspace-heading'))?.focus({preventScroll:true});};
  const note=!sent?null
    :sent.acked?h('p',{class:'request-stream-note',role:'status'},'Sent to '+sent.to+'.'+(sent.fallback&&sent.to!==who?' '+who+' is not connected.':''))
    :post?.state==='sending'?h('p',{class:'request-stream-note',role:'status'},'Sending to '+sent.to+'…')
    :h('p',{class:'request-stream-note',role:'status'},'Not confirmed. ',thread);
  const correct=feedActionButton({h,kind:'chat',id:'request-correct-open-'+id,label:decided||step?'Message '+who+' about this request':'Ask '+who+' for changes',visibleLabel:decided||step?'Message '+who:'Revise',showLabel:true,disabled:!can,busy:deciding||r.busy,
    onActivate:()=>{if(r.open!==id){r.text='';r.clientId=null;}r.open=id;r.error='';render();focusNext('request-correct-'+id);}});
  const actions=h('div',{class:'request-stream-actions',role:'group','aria-label':'Actions for this request'},
    decided?null:feedActionButton({h,kind:'approve',id:'request-approve-'+id,label:step?'Say it is done; '+who+' checks it':'Say yes to this request',visibleLabel:step?'Done':'Yes, go ahead',showLabel:true,disabled:!can,busy:deciding,onActivate:()=>feedDecide(item,'approve')}),
    decided?null:feedActionButton({h,kind:'deny',id:'request-deny-'+id,label:'Say no and stop this task',visibleLabel:'No, stop',showLabel:true,disabled:!can,busy:deciding,onActivate:()=>feedDecide(item,'deny')}),
    toClear?h('button',{type:'button',class:'btn primary request-clear-open',id:'next-step-'+b.requestId,disabled:S.conn!=='ok'||clearing?true:null,'aria-busy':String(clearing),onclick:record},clearing?'Recording…':'Done'):null,
    correct,
    extra);
  return h('div',{class:'request-stream','data-request-stream':id,'data-next-step':toClear||b?.state==='checking'?b.requestId:null},
    state?h('p',{class:'request-lead',role:'status'},state):null,
    state&&requestDirection(item)?h('p',{class:'request-direction'},requestDirection(item)):null,
    requestNeeds(item)?h('div',{class:'request-stream-details',id:'request-needs-'+id},
      requestNeeds(item).action?h('p',null,h('strong',null,requestNeeds(item).native?'In the original app: ':'What it needs: '),requestNeeds(item).action):null,
      requestNeeds(item).limit?h('p',null,requestNeeds(item).limit):null):null,
    actions,
    clearError?h('p',{class:'request-stream-note',role:'alert'},clearError):null,
    note,
    r.open===id?h('form',{class:'request-correct',onsubmit:e=>{e.preventDefault();requestCorrectSend(item);}},
      h('input',{type:'text',id:'request-correct-'+id,class:'request-correct-input',maxlength:2000,autocomplete:'off',value:r.text,placeholder:decided?'Message '+who:'Tell '+who+' what to change','aria-label':decided?'Message for '+who:'Changes for '+who,'aria-describedby':decided?null:'request-correct-hint-'+id,disabled:r.busy?true:null,oninput:e=>{if(e.target.value!==r.text)r.clientId=null;r.text=e.target.value;}}),
      h('button',{type:'submit',class:'btn primary',id:'request-correct-send-'+id,disabled:r.busy||!can?true:null},r.busy?'Sending…':decided?'Send follow-up':'Send changes'),
      h('button',{type:'button',class:'btn quiet',id:'request-correct-cancel-'+id,onclick:()=>{r.open=null;r.text='';r.clientId=null;r.error='';render();focusNext('request-correct-open-'+id);}},'Cancel'),
      decided&&!r.text?h('button',{type:'button',class:'btn quiet request-ask-what',id:'request-ask-what-'+id,onclick:()=>{r.text='What do you need from me? One plain sentence, please.';r.clientId=null;render();focusNext('request-correct-'+id);}},'Not sure what '+who+' needs? Ask'):null,
      decided?null:h('p',{class:'request-stream-note',id:'request-correct-hint-'+id},'Your words go to '+who+' as your answer, and the task goes on with them.'),
      r.error?h('p',{class:'request-stream-note',role:'alert'},r.error):null):null);
}
function feedWork(m, ctx) {
  if (!ctx.conversation || ctx.thread || ctx.corner || ctx.focusedTaskId || S.owner !== true || !S.overview) return null;
  if ((m.channelId !== S.route.channelId && !ctx.elsewhere) || S.route.threadId || S.route.selectedTaskId || !feedRoom(channelById(m.channelId))) return null;
  const waiting = S.overview.needsOwner || [], all = [...waiting, ...(S.overview.inProgress || [])];
  const task = ctx.elsewhere ? null : all.find((i) => i.id === m.id && !i.archived) || null;
  const ask = waiting.find((i) => i.request?.id === m.id) || null;
  if (!task && !ask) return null;
  return h('div', { class: 'feed-work', 'data-feed-work': m.id, 'data-feed-ask': ask ? ask.request.id : null },
    task ? h('div', { class: 'feed-task', 'data-feed-task': task.id },
      h('p', { class: 'feed-task-line' }, h('strong', { class: 'feed-task-state' }, feedTaskState(task)), h('span', { class: 'feed-task-agent' }, task.assignee?.name || 'Nobody yet')),
      feedTaskProgress({ h, item: task, scope: S.org.org.id, className: 'feed-task-progress' }),
      ownerTaskControls.row(task)) : null,
    ask ? h('div', { class: 'feed-request', 'data-feed-request': ask.request.id },
      requestStream(ask, { place: 'feed' })) : null);
}
function intakeHandledLine(m) {
  const x = m.intake && m.intake.handled;
  if (!x) return null;
  return h('p', { class: 'intake-handled', id: 'intake-handled-' + m.id }, 'Handled, no Discord reply needed · ' + x.name + ' · ', h('time', { datetime: x.at, title: messageDateText(new Date(x.at), 'title') }, when(x.at)), x.reason ? ' — ' + x.reason : '');
}
function renderMessage(m, ctx = {}) {
  const focusedSummary=focusedRecordSummary(m,ctx.focusedTaskId,ctx.focusedTaskTitle);
  const who = speakerOf(m);
  const head = [h('span', { class: 'who' }, who)];
  if (m.author === 'staffmor' && !m.intake && !planNote(m)) head.push(h('span', { class: 'chip brass' }, m.kind === 'assignment' ? 'Welcome job' : 'Welcome'));
  if (m.customerFacing) head.push(h('span', { class: 'chip customer-facing' }, 'customer-facing agent'));
  const holder = m.toStaffmor ? 'Staffmor' : (seatById(m.assigneeId) || (m.context && m.context.to) || { name: 'a seat' }).name;
  if (m.kind === 'assignment' && m.author !== 'staffmor') head.push(h('span', null, m.toStaffmor ? 'gave Staffmor a job' : 'gave ' + holder + ' a task'));
  if (m.kind === 'handoff') head.push(h('span', null, 'handed this to ' + holder));
  if (m.kind === 'report') head.push(h('span', null, 'reported'));
  if (isDesktopMirrored(m)) head.push(h('span', { class: 'msg-desktop-pill', title: 'Mirrored from desktop app' }, 'Desktop'));
  head.push(h('time', { datetime: m.createdAt, title: messageDateText(new Date(m.createdAt),'title') }, when(m.createdAt)));
  if (m.edited) head.push(h('span', { class: 'edited', title: 'Edited ' + (m.edited.edits === 1 ? 'once' : m.edited.edits + ' times') + ', last ' + messageDateText(new Date(m.edited.at),'title') }, 'edited'));
  const reply = S.owner !== false&&!ctx.thread ? (ctx.elsewhere ? h('button', { id:'reply-'+m.id,class: 'msg-reply', type: 'button', 'aria-label': 'Reply to ' + who + ' in ' + conversationLabel(ctx.elsewhere), onclick: () => go(chatHref(m.channelId, m.replyTo || m.id)) }, 'Reply in ' + conversationLabel(ctx.elsewhere)) : h('button', { id:'reply-'+m.id,class: 'msg-reply', type: 'button', 'aria-label': 'Reply to ' + who, onclick: () => ctx.corner?cornerReply(m):startReply(m) }, 'Reply')) : null;
  const tracked = isMessageTracked(m), tracking = trackingMessageIds.has(m.id);
  const trackBtn = S.owner === true && !ctx.corner && !ctx.thread && m.kind === 'message' && !m.intake
    ? h('button', { id: 'track-' + m.id, class: 'msg-track' + (tracked ? ' is-tracked' : ''), type: 'button', 'aria-pressed': String(tracked), disabled: tracking ? true : null, title: tracked ? 'Tracked in Your open requests' : 'Track in Your open requests', onclick: () => trackMessageCommitment(m, channelById(m.channelId)) }, tracking ? 'Tracking…' : tracked ? 'Tracked ✓' : 'Track')
    : null;
  const work = feedWork(m, ctx), asking = Boolean(work && work.getAttribute && work.getAttribute('data-feed-ask'));
  const long = String(m.text || '').length > (asking ? 240 : 2000), folded = long && !feedTextOpen.has(m.id);
  const content = [
    h('div', { class: 'msg-head' }, head),
    ctx.elsewhere ? h('p', { class: 'chat-system reply-ref dm-elsewhere' }, h('a', { href: m.replyTo ? chatHref(m.channelId) + '/thread/' + encodeURIComponent(m.replyTo) + '/' + encodeURIComponent(m.id) : chatHref(m.channelId, m.id) }, dmWhereLabel({ place: conversationLabel(ctx.elsewhere), dmThread: Boolean(ctx.dmThread), root: ctx.dmThreadRootMsg }))) : null,
    ctx.replyRef,
    aboutRef(m, ctx),
    asking ? work : null,
    h('p', { class: 'body' + (asking ? ' is-asked' : '') + (folded ? ' is-folded' : ''), id: asking ? 'ask-text-' + m.id : null }, ctx.corner?cornerMessageBody(m):focusedSummary??(m.author==='assistant'?desktopTextNodes(m.text):linkifyPlainText(m.text))),
    intakeHandledLine(m),
    long ? h('button', { type: 'button', class: 'btn quiet ask-text-toggle', id: 'ask-text-toggle-' + m.id, 'aria-expanded': String(!folded), 'aria-controls': 'ask-text-' + m.id, onclick: () => { if (feedTextOpen.has(m.id)) feedTextOpen.delete(m.id); else feedTextOpen.add(m.id); render(); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('ask-text-toggle-' + m.id)?.focus({ preventScroll: true }))); } }, folded ? 'Show all of what ' + who + ' wrote' : 'Show less') : null,
    ofShots(h, shotsOf(m.attachments), { id: (ctx.corner ? 'corner-' : ctx.thread ? 'thread-' : ctx.focusedTaskId ? 'full-' : 'row-') + m.id, full: Boolean(ctx.focusedTaskId && !ctx.corner && !ctx.thread) }),
    otherMedia(m.attachments).length > 0 && h('div', { class: 'msg-attachments' }, otherMedia(m.attachments).map(a=>mediaView.attachment(a,{key:[S.org.org.id,m.channelId,a.id,a.sha256,ctx.corner?'corner':ctx.thread?'thread':'main'].join('|')}))),
    m.reactions && h('p', { class: 'msg-reactions' }, m.reactions.map((r) => h('span', { class: 'reaction', title: r.names.join(', ') }, r.emoji + ' ' + r.count))),
    ctx.conversation ? null : workLine(m),
    ctx.receipt,
    asking ? null : work,
    ...(d=>[h('div',{class:'message-actions','data-message-actions':m.id},reply,trackBtn,d.details),d.detailBlock])(messageDetailsSplit(m,focusedSummary!==null)),
  ];
  const props = { class: 'msg ' + m.kind + (m.author === 'assistant' ? ' from-assistant' : '') + (ctx.dmThread ? ' dm-thread-reply' : ''), id: (ctx.corner?'corner-msg-':ctx.thread?'thread-msg-':'msg-') + m.id, 'data-seq': m.seq || null };
  if (!ctx.conversation) return h('article', props, content);
  const mine = m.author === 'owner' && (!m.memberId || m.memberId === ownerMemberId());
  const agent = m.author === 'assistant' || m.author === 'staffmor';
  const coordinator = (m.author === 'staffmor' && !m.intake) || (m.author === 'assistant' && !m.speakerSeatId);
  props.class += mine ? ' speaker-you' : agent ? ' speaker-agent' : m.author === 'owner' ? ' speaker-person' : ' speaker-system';
  const avatar = coordinator
    ? h('img', { class: 'message-avatar is-staffmor', src: AVATAR, alt: '' })
    : h('span', { class: 'message-avatar', 'data-seat-hue': !mine && typeof seatHueOf === 'function' ? seatHueOf(who) : null, 'aria-hidden': 'true' }, initialsOf(who));
  return h('article', props, avatar, h('div', { class: 'message-main' }, content));
}

const IMPORTED_STATUS = { unread: 'not confirmed there', acknowledged: 'read', working: 'working on it', answered: 'answered' };
const IMPORTED_REQUEST = {
  pending: 'Still waiting on you.',
  cleared: 'You cleared it there.',
  'resolved-by-requester': 'Marked resolved by whoever asked.',
  answered: 'You answered it here.',
  open: 'Your request: not everyone answered.',
  closed: 'Your request: you closed it.',
};
function messageDetails(m,includeOriginal=false) {
  const rows = [];
  if(includeOriginal)rows.push(h('p',{class:'body'},m.text));
  if (m.kind === 'handoff' && m.context) {
    const c = m.context;
    rows.push(h('div', { class: 'context' }, h('b', null, 'Original task'), ' ', h('span', { class: 'body' }, c.task || '')));
    rows.push(h('p', null, 'From ', seatTag(m.fromSeatId, c.from && c.from.seatId ? { name: c.from.name, platform: c.from.platform } : null), ' to ', seatTag(m.assigneeId, c.to && c.to.seatId ? { name: c.to.name, platform: c.to.platform } : null), c.crossPlatform ? ' · ' + platformLabel(c.from.platform) + ' to ' + platformLabel(c.to.platform) : '', ' ', realWorkChip(m)));
  }
  const tech=[];
  if (m.delivery) rows.push(deliveryRow(m));
  if (m.recipients && m.recipients.length) {
    const plain=r=>{const t=r.at?' '+when(r.at):'';return {queued:'waiting to be delivered',delivered:(placeOf(r)==='codex'?'in their queue since':'received')+t+', not read yet','accepted-active':'taken into the work in hand'+t+', not read yet',started:'started on it'+t,read:'read'+t,replied:'replied'+t,uncertain:'delivery not confirmed; the message is saved',declined:'their app refused this turn; the message is kept'}[r.state]||String(r.state||'');};
    rows.push(h('ul', { class: 'recipient-states', 'aria-label': 'Who this reached' }, m.recipients.map((r) => h('li', null, r.name + ' \u00b7 ' + plain(r)))));
    tech.push(h('ul', { class: 'recipient-states' }, m.recipients.map((r) => h('li', null, r.name + ': ' + ((r.state === 'delivered' && RECIPIENT_PLACE[placeOf(r)]) || RECIPIENT_WORDS[r.state] || r.state) + (RECEIPT[r.state] && r.state !== 'replied' ? ' \u2014 ' + RECEIPT[r.state].detail(r) : '')))));
  }
  if (m.context && m.context.about) rows.push(h('p', null, 'Asked about ' + m.context.about.label + '.'));
  if (m.imported) {
    const i = m.imported;
    rows.push(h('p', null, 'Brought in from ' + i.from + (i.room ? ' (' + i.room + ')' : '') + '.' + (i.request ? ' ' + (IMPORTED_REQUEST[i.request.state] || '') : '')));
    if (i.recipients && i.recipients.length) rows.push(h('ul', { class: 'recipient-states', 'aria-label': 'Who this reached there' }, i.recipients.map((r) => h('li', null, r.name + ': ' + (IMPORTED_STATUS[r.status] || r.status) + (r.at ? ' · ' + when(r.at) : '')))));
  }
  if (m.via) {
    const seat = seatById(m.speakerSeatId);
    tech.push(h('p', null, 'Posted through ' + viaName(m.via) + (seat ? ' for ' + seat.name + ' (' + platformLabel(seat.platform, seat) + ')' : ' for Staffmor') + '.'));
  }
  const all=m.recipients||[],stands=!ownRow(m)||!all.length?'':all.every(r=>r.state==='read'||r.state==='replied')?'Read':all.every(r=>['delivered','accepted-active','started','read','replied'].includes(r.state))?'Delivered':'Not delivered to everyone yet';
  rows.unshift(h('p', { class: 'message-when' }, (ownRow(m) ? 'Sent ' : speakerOf(m) + ' \u00b7 ') + when(m.createdAt) + (stands ? ' \u00b7 ' + stands : '')));
  rows.push(h('details', { class: 'message-tech' }, h('summary', null, 'Technical details'), tech, h('p', { class: 'hint' }, 'Record ' + m.id)));
  return h(
    'details',
    { class: 'message-details office-message-details', open: S.openDetails.has(m.id), ontoggle: (e) => (e.currentTarget.open ? S.openDetails.add(m.id) : S.openDetails.delete(m.id)) },
    h('summary', {'aria-label':'Details for message from '+speakerOf(m)}, 'Details'),
    h('div', { class: 'message-detail-body office-message-detail-body' }, rows),
  );
}
function messageDetailsSplit(m,includeOriginal=false){
  const d=messageDetails(m,includeOriginal),body=d.querySelector(':scope > .message-detail-body'),open=S.openDetails.has(m.id);
  if(body)body.remove();
  d.__on.toggle=e=>{const now=e.currentTarget.open;if(now===S.openDetails.has(m.id))return;if(now)S.openDetails.add(m.id);else S.openDetails.delete(m.id);render();};
  return {details:d,detailBlock:open&&body?h('div',{class:'message-detail-block'},body):null};
}

let directViewportPlace=null;
function takeReadingOwnership() {
 const r=S.route;if(r.view!=='channel'||r.threadId)return;
 r.userInteracted=true;r.readingRevision=(r.readingRevision||0)+1;
 S.feedEntry=null;S.feedStick=false;S.directFollowTarget=null;directViewportPlace=null;
 const page=latestPage(r.channelId);if(page)page.followingLatest=false;
}
function manualReadingIntent(e) {
 const feed=e.currentTarget;
 if(feed!==document.querySelector('.conversation .feed')||S.route.view!=='channel'||S.route.threadId||!feed.getBoundingClientRect().height)return;
 if(e.target?.closest?.('input,textarea,select,[contenteditable="true"]'))return;
 if(e.type==='keydown'&&!['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key))return;
 takeReadingOwnership();
}
function syncReadingJump(place=captureFeed()) {
 const button=document.querySelector('[data-reading-jump]');if(!button)return;
 const direct=chronologicalConversation(channelById(S.route.channelId));
 button.hidden=S.route.view!=='channel'||Boolean(S.route.threadId)||button.dataset.readingJump!==S.route.channelId||!place||place.channelId!==S.route.channelId||Boolean(direct?place.atBottom:place.atTop);
 readingJumpWas.set(S.route.channelId,button.hidden);
 const count=button.querySelector('[data-reading-new]');
 if(count){const above=feedNewAbove(place),n=button.hidden?0:above,words=n?n+' new':'',label=direct?'Go to latest messages':'Go to top of messages';
  if(count.textContent!==words)count.textContent=words;count.hidden=!n;button.toggleAttribute('data-has-new',n>0);button.setAttribute('aria-label',n?label+', '+n+' new':label);button.title=n?label+', '+n+' new':label;}
}
function jumpToReadingLatest() {
 const feed=document.querySelector('.conversation .feed'),r=S.route;
 if(r.view!=='channel'||r.threadId||!feed||!feed.getBoundingClientRect().height)return;
 takeReadingOwnership();
 const page=latestPage(r.channelId);
 if(page?.count>0)return jumpToLatest();
 const direct=chronologicalConversation(channelById(r.channelId));feed.scrollTop=direct?feed.scrollHeight:0;
 if(page){page.followingLatest=!S.pinned;page.followedRowId=page.followingLatest?(direct?[...feed.querySelectorAll('.msg[id][data-seq]')].at(-1):feed.querySelector('.msg[id][data-seq]'))?.id||null:null;}
 syncReadingJump();keepReadingPlace(r.channelId);markRead(r.channelId);
}
let nextCapturedFeedId = 1;
const capturedFeedIdOf = (el) => (el ? (el.__capturedFeedId || (el.__capturedFeedId = nextCapturedFeedId++)) : 0);
function captureFeed() {
  const shared=miniReact.capture();if(shared)return shared;
 const feed=document.querySelector('.conversation .feed');if(!feed)return null;
 const box=feed.getBoundingClientRect();
 if(!box.height)return S.route.threadId?S.route.parentFeed||null:null;
 const plainBox={top:box.top,height:box.height,width:box.width};
 if(feed.dataset.phubScope||feed.dataset.fyScope||feed.querySelector('[data-personal-hub]')){
  const place={personalHub:true,channelId:S.route.channelId,projectionTaskId:null,atTop:feed.scrollTop<4,atBottom:false,followingDirect:false,newestId:null,newestVisible:false,anchor:null,scrollTop:feed.scrollTop};
  Object.defineProperty(place,'capturedFeedId',{value:capturedFeedIdOf(feed)});Object.defineProperty(place,'capturedBox',{value:plainBox});
  return place;
 }
 const direct=chronologicalConversation(channelById(S.route.channelId))&&!S.route.threadId;
 const viewportKey=innerWidth+':'+(window.visualViewport?.height||innerHeight)+':'+(window.visualViewport?.offsetTop||0);
 const projectionTaskId=feed.closest('.is-task-focused-office')?.dataset.selectedTaskId||null;
 if(direct&&sameTaskFeedPlace(directViewportPlace,S.route.channelId,projectionTaskId)&&directViewportPlace.viewportKey!==viewportKey)return directViewportPlace;
 const top=box.top,rows=[...feed.querySelectorAll('.msg[id],.office-task-projects .otp-task[id],.office-task-projects .otp-component[id],.office-task-projects .otp-answer[id]')],rects=new Map();
 const rect=el=>{if(!rects.has(el))rects.set(el,el.getBoundingClientRect());return rects.get(el);};
 const newest=chronologicalConversation(channelById(S.route.channelId))?[...feed.querySelectorAll('.msg[id][data-seq]')].at(-1):null,newestBox=newest&&rect(newest);
 let first;
 if(feed.dataset.chatScope){let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(rect(rows[mid]).bottom>top+1)hi=mid;else lo=mid+1;}first=rows[lo];}
 else first=rows.find(el=>rect(el).bottom>top+1);

 const place={channelId:S.route.channelId,projectionTaskId,atTop:feed.scrollTop<4,atBottom:feed.scrollHeight-feed.scrollTop-feed.clientHeight<=4,followingDirect:chronologicalConversation(channelById(S.route.channelId))&&Boolean(latestPage(S.route.channelId)?.followingLatest),newestId:newest?.id||null,newestVisible:Boolean(newestBox&&newestBox.bottom>box.top&&newestBox.top<box.bottom),anchor:first?{id:first.id,seq:Number(first.dataset.seq)||0,offset:rect(first).top-top}:null,scrollTop:feed.scrollTop};
 Object.defineProperty(place,'capturedFeedId',{value:capturedFeedIdOf(feed)});Object.defineProperty(place,'capturedBox',{value:plainBox});
 place.followingOwnRequest=Boolean(!S.route.threadId&&!S.pinned&&place.followingDirect&&place.newestVisible&&newest?.classList.contains('speaker-you'));
 if(S.route.threadId)S.route.parentFeed=place;
 if(direct)directViewportPlace={...place,viewportKey};else directViewportPlace=null;
 return place;
}
function restoreFeed(saved) {
  if(miniReact.feed())return;
 const feed=document.querySelector('.conversation .feed');if(!feed)return;
 const box=feed.getBoundingClientRect();if(!box.height)return;
 directViewportPlace=null;
 if(agentPlace(feed,saved))return;
 if(!S.feedEntry&&!S.feedStick&&(feed.__chatUnchanged||feed.__phUnchanged)&&saved?.capturedFeedId&&saved.capturedFeedId===feed.__capturedFeedId&&saved.capturedBox.top===box.top&&saved.capturedBox.height===box.height&&saved.capturedBox.width===box.width&&saved.scrollTop===feed.scrollTop)return saved;
 if(!S.feedEntry&&!S.feedStick&&saved?.personalHub&&saved.channelId===S.route.channelId){
  const targetTop=saved.scrollTop||0;
  feed.scrollTop=targetTop;
  queueMicrotask(()=>{if(feed.isConnected&&Math.abs(feed.scrollTop-targetTop)>1)feed.scrollTop=targetTop;});
  return saved;
 }
 if(S.feedEntry){const entry=S.feedEntry;
  if(entry.saved){S.feedEntry=null;restoreAnchoredScroll(feed,entry.saved,box);return;}
  const target=entry.messageId&&document.getElementById('msg-'+entry.messageId);
  if(target){S.feedEntry=null;target.classList.add('is-target');feedPlaceRow(feed,target,entry.align||'start');return;}
  if(entry.messageId&&S.pinned?.messageId===entry.messageId&&!S.route.userInteracted)return;
  S.feedEntry=null;
  feed.scrollTop=chronologicalConversation(channelById(S.route.channelId))?feed.scrollHeight:0;return;
 }
 if(chronologicalConversation(channelById(S.route.channelId))){
  S.directFollowTarget=null;
  if(S.feedStick||saved?.atBottom||saved?.followingOwnRequest||!saved||saved.channelId!==S.route.channelId){S.feedStick=false;feed.scrollTop=feed.scrollHeight;return;}
  restoreAnchoredScroll(feed,saved,box);return;
 }
 if(S.feedStick||saved?.atTop||!saved||saved.channelId!==S.route.channelId){S.feedStick=false;feed.scrollTop=0;return;}
 restoreAnchoredScroll(feed,saved,box);
}
function dropFilesOrSay(e, d, orgId, where) {
  const got = filesFromDrop(e.dataTransfer);
  if (got.files.length) return got.files;
  if (d) d.error = NOT_SAVED;
  if (orgId) void api('POST', '/api/orgs/' + orgId + '/drop-note', dropShape(e.dataTransfer, where)).catch(() => {});
  return [];
}
function acceptDroppedFiles(channel, files) {
  if (!channel || !files.length) return;
  const key = composerDraftKey(channel.id), d = draftFor(key);
  if (files.length > 4 || (d.attachments||[]).length + files.length > 4) { d.error = 'Attach up to four files.'; saveDrafts(); render(); return; }
  void (async () => { for (const file of files) await startDraftImage(S.org.org.id, channel.id, key, d, file); })();
}
const paneDrop = (channel) => ({
  ondragover: (e) => { if ([...e.dataTransfer?.types||[]].includes('Files')) { e.preventDefault(); e.currentTarget.classList.add('is-drop-target'); } },
  ondragleave: (e) => { e.currentTarget.classList.remove('is-drop-target'); },
  ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('is-drop-target'); const d = channel ? draftFor(composerDraftKey(channel.id)) : null; const files = dropFilesOrSay(e, d, S.org?.org?.id, 'pane'); if (!files.length) { if (d) { saveDrafts(); render(); } return; } acceptDroppedFiles(channel, files); },
});
function onFeedScroll(e) {
 if(e.currentTarget!==document.querySelector('.conversation .feed'))return;
 ofAfterDraw(e.currentTarget);
 if(S.route.view!=='channel'||S.route.threadId)return;
 const pageNow=latestPage(S.route.channelId),place=captureFeed(),direct=chronologicalConversation(channelById(S.route.channelId)),newest=direct?[...e.currentTarget.querySelectorAll('.msg[id][data-seq]')].at(-1):e.currentTarget.querySelector('.msg[id][data-seq]');
 if(pageNow){const withinNewest=place?.anchor?.id===newest?.id;pageNow.followingLatest=!S.pinned&&(direct?place?.atBottom:(place?.atTop||withinNewest));pageNow.followedRowId=pageNow.followingLatest?newest?.id||null:null;}
 syncReadingJump(place);
 keepReadingPlace(S.route.channelId);markRead(S.route.channelId);
 const feed=e.currentTarget,page=latestPage(S.route.channelId);
 const kindNow=roomFilterFor(S.route.channelId).kind;
 const paged=!S.route.selectedTaskId&&(!roomFilterable(channelById(S.route.channelId))||!['foryou','shipped'].includes(kindNow));
 if(paged&&direct&&feed.scrollTop<160&&(S.route.readingRevision||0)>0&&S.route.olderAtRevision!==S.route.readingRevision){
   const earlier=feed.querySelector(':scope > [data-dm-earlier]');
   if(earlier){earlier.click();return;}
 }
 // The visible DM error asks for another upward scroll. Retry only its
 // original cursor. The revision guard still consumes one attempt per gesture.
 const retryDm=direct&&feed.dataset.dmScope&&page?.error?.gap===false&&page.error.cursor===page.minimumSeq;
 if(paged&&channelById(S.route.channelId)&&(!direct||(S.route.readingRevision||0)>0)&&(direct?feed.scrollTop<160:feed.scrollHeight-feed.scrollTop-feed.clientHeight<160)&&page?.more&&!page.loading&&(!page.error||retryDm)&&S.route.olderAtRevision!==(S.route.readingRevision||0)){S.route.olderAtRevision=S.route.readingRevision||0;loadOlderMessages(S.route.channelId);}
}
async function jumpToLatest() {
 if(S.route.view!=='channel'||S.route.threadId)return;
 const channelId=S.route.channelId,route=S.route,page=latestPage(channelId);
 if(page.fetchingLatest)return;
 takeReadingOwnership();
 const readingRevision=route.readingRevision||0;
 const originalPlace=captureFeed(),checked=S.historyReady.get(historyErrorKey(channelId)),currentRow=chatRows().find(r=>r.channelId===channelId);
 const revealThrough=Math.max(checked?.boundary?.observedThroughSeq||0,currentRow?.lastSeq||currentRow?.last?.seq||0);
 const cached=checked?.route===route&&(S.messages.get(channelId)||[]).find(m=>m.seq===revealThrough&&m.kind!=='note');
 const since=page.revealedThrough??revealThrough;
 consumeArrivalWindow(page,revealThrough);page.latestFailure=false;
 if(cached){
  const batch=(S.messages.get(channelId)||[]).filter(m=>m.kind!=='note'&&m.seq>since&&m.seq<=revealThrough);
  checked.catchUp={through:revealThrough,anchorId:cached.id,anchorSeq:cached.seq,floorSeq:batch.length?Math.min(...batch.map(m=>m.seq)):cached.seq};
  S.pinned=null;S.feedEntry={messageId:chronologicalConversation(channelById(channelId))?null:cached.id,saved:null};page.followingLatest=true;S.feedStick=false;
  render();keepReadingPlace(channelId);markRead(channelId);return;
 }
 page.fetchingLatest=true;page.checkingLatest=true;render();
 try{const loaded=await loadMessages(channelId,{route,latest:true,revealThrough});
  if(loaded&&S.route===route&&(route.readingRevision||0)===readingRevision){S.pinned=null;S.feedEntry={messageId:null,saved:null};page.latestFailure=false;page.followingLatest=true;
    const ready=S.historyReady.get(historyErrorKey(channelId));
    const rows=(ready?.latestBatch?.messages||[]).filter(m=>m.kind!=='note').sort((a,b)=>b.seq-a.seq);
    const anchor=rows.find(m=>m.seq===revealThrough);if(ready?.route===route&&anchor&&revealThrough<=ready.latestBatch?.through){ready.catchUp={through:revealThrough,anchorId:anchor.id,anchorSeq:anchor.seq,floorSeq:Math.min(...rows.filter(m=>m.seq<=revealThrough).map(m=>m.seq))};if(rows[0].seq>revealThrough){S.feedEntry={messageId:anchor.id,saved:null};page.followingLatest=false;}}
    if(chronologicalConversation(channelById(channelId))){S.feedEntry={messageId:null,saved:null};S.feedStick=true;}
    render();keepReadingPlace(channelId);markRead(channelId);}
 }catch{if(S.route===route){page.latestFailure=true;if(!cached&&(route.readingRevision||0)===readingRevision)S.feedEntry={saved:originalPlace};render();}}
 finally{page.fetchingLatest=false;page.checkingLatest=false;if(S.route===route)render();}
}
const previewKey = (channelId, d) => channelId + '|' + (d.replyTo || '') + '|' + tagsIn(d.text);
let previewTimer = null;
async function loadPreview(channelId, force = false) {
  if (!S.org || S.owner === false || !channelById(channelId)) return;
  const d = draftFor(composerDraftKey(channelId));
  const key = previewKey(channelId, d);
  if (!force && S.preview && S.preview.key === key && Date.now() - S.preview.at < 10000) return;
  const route = S.route;
  if (!S.preview || S.preview.key !== key) { S._previewSince = Date.now(); setTimeout(() => { if (S.preview && S.preview.key !== key) render(); }, 5100); }
  const q = new URLSearchParams();
  if (d.replyTo) q.set('replyTo', d.replyTo);
  if (tagsIn(d.text)) q.set('text', tagsIn(d.text));
  try {
    const out = await api('GET', orgPath() + '/channels/' + encodeURIComponent(channelId) + '/recipient' + (q.toString() ? '?' + q : ''));
    if (S.route !== route || previewKey(channelId, draftFor(composerDraftKey(channelId))) !== key) return;
    const same = S.preview && S.preview.key === key && JSON.stringify([S.preview.to, S.preview.people]) === JSON.stringify([out.to, out.people]);
    S.preview = { channelId, key, to: out.to, people: out.people, at: Date.now() };
    if (!same) render();
  } catch (e) {
    if (e.status === 404 && d.replyTo && S.route === route) {
      if(route.threadId){if(threadReads.view?.phase!=='failed')threadReads.load(threadIdentity);return;}
      d.replyTo = null;
      saveDrafts();
      render();
    }
  }
}
function schedulePreview(channelId) {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => loadPreview(channelId), 250);
}
function startReply(m) {
  const inFeed=feedRoom(channelById(m.channelId))&&S.route.view==='channel'&&S.route.channelId===m.channelId&&!S.route.threadId&&!S.route.selectedTaskId;
  if(!inFeed&&S.route.view==='channel'&&isChat(channelById(m.channelId))){
    const rootId=m.replyTo||m.id;
    pendingThreadReturn={orgId:S.org.org.id,channelId:m.channelId,rootId,hash:location.hash,entryId:navigationEntry?.id,openerId:'reply-'+m.id};
    S.contextOpen=false;
    const d=draftFor(threadDraftKey(m.channelId,rootId));d.replyTo=rootId;d.target='';d.answering=m.replyTo?m.id:null;
    saveDrafts();go(chatHref(m.channelId)+'/thread/'+encodeURIComponent(rootId));return;
  }
  const d = draftFor(m.channelId);
  if (inFeed && d.target && d.text.trim()) return toast('You are writing a task. Send it or clear the box before replying; your draft is kept.', { kind: 'concern' });
  d.replyTo = m.id;
  d.replyIn = inFeed ? 'feed' : null;
  d.target = '';
  saveDrafts();
  focusText(document.getElementById('composer-text'), { preventScroll: true });
  render();
  loadPreview(m.channelId);
  focusText(document.getElementById('composer-text'));
  requestAnimationFrame(replyRowInView);
}
function cancelReply(channelId) {
  if(S.route.threadId){closeThread();return;}
  const d = draftFor(channelId);
  d.replyTo = null;
  saveDrafts();
  render();
  loadPreview(channelId);
  focusText(document.getElementById('composer-text'));
}

function taskBoxAgents(channel,d,{thread=false,inCorner=false,broadcast=null}={}){
  const taskId=!inCorner&&!thread&&S.route.selectedTaskId;if(!taskId||!feedRoom(channel)||S.owner!==true)return null;
  if(selectedMentionRecipients(d).length||broadcast?.selection||d.target||d.replyTo)return null;
  const box=nativeTaskComposerState(conversationTasks.view,channel.id,taskId);if(!box.ready)return null;
  const seats=(box.data?.focus?.participants||[]).filter(p=>p.kind==='seat'&&p.id);
  const item=[...(S.overview?.needsOwner||[]),...(S.overview?.inProgress||[]),...(S.overview?.results||[])].find(x=>x&&x.id===taskId),owner=item?.assignee?.seatId;
  const mine=owner?seats.filter(p=>p.id===owner):[];
  if(item?.assignee?.staffmor)return [{kind:'staffmor',name:'Staffmor'}];
  const to=mine.length?mine:seats;
  return to.length?to.map(p=>({kind:'seat',id:p.id,name:p.name})):[{kind:'staffmor',name:'Staffmor'}];
}
function recipientLine(channel, d) {
  if (d.target) {
    const seat = d.target === 'staffmor' ? null : seatById(d.target);
    return h('div', { class: 'composer-recipient' }, h('p', null, seat ? 'A task for ' : 'A job for ', h('strong', null, seat ? seat.name : 'Staffmor')));
  }
  const p = S.preview;
  if (!p || p.channelId !== channel.id || p.key !== previewKey(channel.id, d)) {
    const chk = recipientCheckingDecision({ since: S._previewSince, now: Date.now() });
    return h('div', { class: 'composer-recipient' }, chk.show ? h('p', null, chk.text) : null);
  }
  if (!p.to.length) {
    return h('div', { class: 'composer-recipient' }, h('p', null, 'To ', h('strong', null, conversationLabel(channel))), h('span', { class: 'connection-status' }, 'No agent is notified. Tag @Staffmor or an agent to bring them in.'));
  }
  const states = p.to.map(r => connectionState(r.connection).state);
  const connLine = composerConnectionDecision({ states });
  return h(
    'div',
    { class: 'composer-recipient' },
    h('p', null, 'To ', h('strong', null, nameList(p.to.map((r) => r.name)))),
    connLine.show ? h('span', { class: 'connection-status comm-connection', 'data-state': connLine.state }, connLine.text) : null,
  );
}

const fineEnter = typeof matchMedia === 'function' ? matchMedia('(pointer: fine)') : { matches: true };

function officeComposer({ cls, label, onsubmit, busy = false, consoleContext = null, context = [], input, address = null, actions = [], send, secondary = null, status = [], direct = false, attachmentControl = null, previews = [], onDrop = null }) {
  const inputId = input && input.querySelector ? (input.querySelector('textarea') || {}).id : null;
  if (inputId && LIVE.has(inputId)) LIVE.get(inputId).submit = onsubmit;
  const submit = (e) => {
    const x = inputId && LIVE.get(inputId);
    return (x && x.submit ? x.submit : onsubmit)(e);
  };
  if(attachmentControl?.tagName==='BUTTON')attachmentControl.className='btn quiet office-direct-upload';
  const controls=secondary||actions.length ? (()=>{
    const popId='office-composer-menu-'+String(inputId||'main').replace(/[^A-Za-z0-9_-]/g,'');
    const trig=h('button',{type:'button',class:'office-composer-more-btn',popovertarget:popId,'aria-label':'Message controls',title:'Message controls'},'Controls');
    const panel=h('div',{id:popId,popover:'auto',class:'office-composer-menu of-popover is-above',ontoggle:e=>{trig.closest('.office-composer-more')?.toggleAttribute('data-open',e.newState==='open');}},secondary,actions);
    bindPopoverFallback(trig,panel,e=>{trig.closest('.office-composer-more')?.toggleAttribute('data-open',e.newState==='open');});
    return h('div',{class:'office-composer-more'},trig,panel);
  })() : null;
  send.dataset.sendBlocked=String(send.disabled);
  send.dataset.sendAttachments=String(previews.length>0);
  const form=h(
    'form',
    { class: 'office-composer office-console office-reference-composer ' + cls, onsubmit: submit, 'aria-label': label, 'aria-busy': busy ? 'true' : null, 'data-console-context': consoleContext, ...(onDrop?{ondragover:e=>{if([...e.dataTransfer?.types||[]].includes('Files'))e.preventDefault();},ondrop:onDrop}:{}) },
    h('div', { class: 'office-composer-context' }, context,previews),
    input,
    h('div', { class: 'office-composer-toolbar' },
      h('div', { class: 'office-composer-address' }, address),
      h('div', { class: 'office-composer-secondary' }, attachmentControl,controls),
      h('div', { class: 'office-composer-actions' }, send)),
    h('div', { class: 'office-composer-status' }, status),
  );
  updateComposerSend(form);
  return form;
}
function updateComposerSend(form) {
  const input=form?.querySelector('.office-composer-input'),send=form?.querySelector('.office-composer-send');
  if(input&&send)send.disabled=send.dataset.sendBlocked==='true'||(!input.value.trim()&&send.dataset.sendAttachments!=='true');
}
const LIVE = new Map();
function composerInput({ id, label, send, mentions = false, ...attrs }) {
  const on = {};
  const rest = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on') && typeof v === 'function') on[k.slice(2).toLowerCase()] = v;
    else rest[k] = v;
  }
  LIVE.set(id, { ...(LIVE.get(id) || {}), send, mentions, on });
  const live = () => LIVE.get(id) || { on: {} };
  const dispatch = (type) => (e) => {
    const fn = live().on[type];
    if (fn) fn(e);
    if(type==='input'||type==='compositionend')updateComposerSend(e.target.form);
    if (type === 'input' || type === 'compositionend') fitInput();
  };
  return h(
    'label',
    { class: 'field' },
    h('span', { class: 'visually-hidden' }, label),
    h('textarea', {
      id,
      class: 'office-composer-input',
      rows: 3,
      autocorrect: 'on',
      autocapitalize: 'sentences',
      spellcheck: 'true',
      inputmode: 'text',
      ...rest,
      oninput: dispatch('input'),
      onblur: dispatch('blur'),
      onfocus: dispatch('focus'),
      onpaste: dispatch('paste'),
      onkeyup: dispatch('keyup'),
      oncompositionstart: e=>{corner?.composition(true);dispatch('compositionstart')(e);},
      oncompositionend: e=>{dispatch('compositionend')(e);corner?.composition(false);},
      onkeydown: (e) => {
        const { send, mentions } = live();
        if (mentions && MENTION.items.length && !(e.isComposing || e.keyCode === 229)) {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            MENTION.active = (MENTION.active + (e.key === 'ArrowDown' ? 1 : MENTION.items.length - 1)) % MENTION.items.length;
            return drawMentions(e.target);
          }
          if (e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault();
            return insertMention(e.target, MENTION.items[MENTION.active]);
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            return closeMentions();
          }
        }
        if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
        if (e.metaKey || e.ctrlKey || (fineEnter.matches && !e.shiftKey && !e.altKey)) {
          e.preventDefault();
          send(e);
        }
      },
    }),
  );
}

const tagFor = (name, all) => {
  const words = name.replace(/\./g, '').split(/\s+/).filter((w) => w.length > 1 && !/^dr$/i.test(w) && /^[\p{L}\p{N}]/u.test(w));
  const clean = (s) => String(s || '').replace(/[^\p{L}\p{N}_.-]/gu, '');
  const first = clean(words[0] || name);
  const clash = first && all.some((o) => o !== name && o.replace(/\./g, '').split(/\s+/).some((w) => clean(w).toLowerCase() === first.toLowerCase()));
  const last = clean(words[words.length - 1] || first);
  return clash && last ? last : first;
};
const localBroadcastHosts=new Map();
function checkedBroadcastSend(v){return v&&typeof v.snapshotId==='string'&&Object.hasOwn(BROADCAST_LABELS,v.token)?{snapshotId:v.snapshotId,token:v.token}:null;}
function activeMemberNames(){return (S.org?.members||[]).filter(m=>m&&m.state!=='removed').map(m=>m.name).filter(Boolean);}
function draftBroadcastOptions(d,{direct=false,home=false}={}){
 if(direct||S.owner!==true)return {allowTyped:false};
 const nonBroadcast=resolveMentionText(d.text,withoutBroadcastMentions(d.mentions||[]),mentionCandidates().filter(c=>c.recipient.kind!=='broadcast'),[],{expandGroups:false,people:activeMemberNames()});
 return {allowTyped:true,allowCombined:!home,hasOtherRecipients:nonBroadcast.recipients.length>0,dismissed:d.dismissedBroadcast||null,requestId:d.clientId};
}
function localBroadcastDraft(d,key,{direct=false}={}){
 const intent=direct?null:broadcastDraft(d.text,d.mentions||[],draftBroadcastOptions(d,{direct,home:key==='home'})),identity=JSON.stringify([officeTag(),S.org?.org.id,ownerMemberId()]);
 for(const [id,entry]of localBroadcastHosts)if(entry.identity!==identity){entry.host.dispose();localBroadcastHosts.delete(id);}
 const id=JSON.stringify([identity,key,d.clientId]);let entry=localBroadcastHosts.get(id);
 if(!intent){entry?.host.clear();return {node:null,selection:null,blocked:false};}
 if(S.owner!==true||intent.blocked){return {node:h('p',{role:'status'},intent.reason||'Only the authenticated owner can select a broadcast.'),selection:null,blocked:true};}
 if(!entry){
  const orgId=S.org.org.id,memberId=ownerMemberId();
  const host=createBroadcastComposerHost({context:()=>({owner:S.owner===true&&S.org?.org.id===orgId&&ownerMemberId()===memberId,orgId,memberId,scopeKey:id,officeName:S.org?.org.name}),resolve:input=>api('POST','/api/orgs/'+encodeURIComponent(orgId)+'/broadcasts/resolve',input),changed:()=>render(),remove:()=>{const input=document.getElementById(key==='home'?'job-text':'composer-text'),wasActive=document.activeElement===input,range=input?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null;const cur=broadcastDraft(d.text,d.mentions||[],draftBroadcastOptions(d,{direct,home:key==='home'}));d.mentions=withoutBroadcastMentions(d.mentions);if(cur?.typed&&cur.token)d.dismissedBroadcast=cur.token;saveDrafts();render();const current=document.getElementById(key==='home'?'job-text':'composer-text');focusText(current,{preventScroll:true},wasActive?{preserveActive:true}:undefined);if(current&&range)current.setSelectionRange(...range);}});
  entry={host,identity};localBroadcastHosts.set(id,entry);
 }
 void entry.host.select(intent.token,intent.requestId).catch(()=>{});
 const selection=entry.host.selection;
 return {node:entry.host.node,selection,blocked:!selection||selection.empty};
}
function checkedDraftMentions(entries,recipients=false){return Array.isArray(entries)?entries.filter(x=>x&&(recipients?['staffmor','seat','member']:['staffmor','seat','member','broadcast']).includes((recipients?x:x.recipient)?.kind)).map(x=>({...x})):[];}
function rebaseDraftMentions(before,after,entries=[]){
 let a=0,b=before.length,c=after.length;while(a<b&&a<c&&before[a]===after[a])a++;while(b>a&&c>a&&before[b-1]===after[c-1]){b--;c--;}
 const delta=c-b;return entries.flatMap(e=>{let start=e.start,end=e.end;if(end<=a){}else if(start>=b){start+=delta;end+=delta;}else return [];return after.slice(start,end)===e.token?[{...e,start,end}]:[];});
}
function activeIncompleteMentionStart(text,caret){
 if(typeof text!=='string'||!text)return -1;
 const pos=Number.isInteger(caret)?caret:text.length;
 const m=mentionQuery(text,pos);
 if(!m||!m.query)return -1;
 const q=m.query;
 const hit=mentionCandidates().some(c=>c.name.toLowerCase().startsWith(q)||c.name.toLowerCase().split(/[\s.&]+/).some(w=>w.startsWith(q))||c.tag.toLowerCase().startsWith(q))
  ||activeMemberNames().some(name=>name.toLowerCase().startsWith(q)||name.toLowerCase().split(/[\s.&]+/).some(w=>w.startsWith(q)));
 return hit?m.start:-1;
}
function draftMentionResolution(d,{ignoreTrailingAll=false,suppressIncomplete=false,caret=null}={}){
 const ignoreUnmatchedAt=suppressIncomplete?activeIncompleteMentionStart(d.text,caret):-1;
 return resolveMentionText(d.text,withoutBroadcastMentions(d.mentions||[]),mentionCandidates().filter(c=>c.recipient.kind!=='broadcast'),[],{expandGroups:true,ignoreTrailingAll,ignoreUnmatchedAt,people:activeMemberNames()});
}
function selectedMentionRecipients(d){return draftMentionResolution(d).recipients;}
function mentionWarningDetails(plan){
 if(!plan||plan.blocked)return null;
 const parts=[];
 if(plan.emptyGroups?.length){
  const toks=plan.emptyGroups.map(g=>g.token);
  parts.push(toks.join(', ')+(toks.length===1?' matches':' match')+' no agents in this office');
 }
 if(plan.unmatched?.length){
  const toks=plan.unmatched;
  parts.push(toks.join(', ')+(toks.length===1?' matches':' match')+' no agent here');
 }
 return parts.length?parts.join('; '):null;
}
function mentionWarningText(plan){
 if(!plan||plan.blocked)return '';
 const count=(plan.emptyGroups?.length||0)+(plan.unmatched?.length||0);
 return count?' · '+count+' unmatched':'';
}
function mentionWarningBanner(plan){
 if(!plan||plan.blocked)return null;
 const emptyToks=(plan.emptyGroups||[]).map(g=>g.token);
 const unmatchedToks=plan.unmatched||[];
 if(!emptyToks.length&&!unmatchedToks.length)return null;
 const tagChips=toks=>toks.flatMap((t,i)=>i?[', ',h('code',{class:'mw-tag'},t)]:[h('code',{class:'mw-tag'},t)]);
 const nodes=[h('strong',null,'Heads up: ')];
 if(emptyToks.length){
  nodes.push(...tagChips(emptyToks),(emptyToks.length===1?' matches':' match')+' no agents in this office');
 }
 if(unmatchedToks.length){
  if(emptyToks.length)nodes.push('; ');
  nodes.push(...tagChips(unmatchedToks),(unmatchedToks.length===1?' matches':' match')+' no agent here');
 }
 nodes.push(' and will not notify anyone.');
 return h('div',{class:'reply-context mention-warning-context',role:'status','data-mention-warning':'1'},h('p',null,...nodes));
}
function formatRecipientList(recipients){
 const names=recipients.map(r=>r.kind==='staffmor'?'Staffmor':S.org.seats.find(s=>s.id===r.id)?.name||'Unavailable recipient');
 if(names.length>5)return recipients.length+' agents ('+names.slice(0,4).join(', ')+' +'+(names.length-4)+' more)';
 return names.join(', ')||'Staffmor';
}
function mentionPreview(d,{caret=null}={}){const plan=draftMentionResolution(d,{ignoreTrailingAll:true,suppressIncomplete:true,caret});const recipients=S.owner===true&&d===S.jobDraft?[...new Map([{kind:'staffmor'},...plan.recipients].map(r=>[r.kind+':'+(r.id||''),r])).values()]:plan.recipients;return plan.blocked?plan.message:'To '+formatRecipientList(recipients)+mentionWarningText(plan);}
function updateTypedPreview(box){const d=box.id==='job-text'?S.jobDraft:S.drafts.get(box.dataset.draftKey||composerDraftKey(S.route.channelId));if(!d)return;const target=box.form?.querySelector('.office-console-recipient-now'),about=box.id==='job-text'?homeReplyAbout(d):null;const isHome=box.id==='job-text',direct=!isHome&&channelById(S.route.channelId)?.kind==='direct';const bc=direct?null:broadcastDraft(d.text,d.mentions||[],draftBroadcastOptions(d,{direct,home:isHome}));if(target)target.textContent=about?about.line:bc&&!bc.blocked?'To @'+bc.token:mentionPreview(d,{caret:box.selectionStart});}
function mentionReceiptMatches(message,item){if(item.conversationId&&message?.channelId!==item.conversationId)return false;if(item.taskId&&message?.taskId!==item.taskId)return false;const actual=message?.context?.addressing?.recipients;if(!Array.isArray(actual))return false;const names=x=>x.map(r=>r.kind+':'+(r.id||'')).sort().join('|');const selected=item.recipients?.length?item.recipients:[{kind:'staffmor'}];const expected=!item.conversationId&&!item.taskId&&S.owner===true?[...new Map([{kind:'staffmor'},...selected].map(r=>[r.kind+':'+(r.id||''),r])).values()]:selected;return names(actual)===names(expected);}
const MENTION = { items: [], active: 0, start: -1 };
function mentionCandidates() {
  const focus=S.route.selectedTaskId&&conversationTasks.view.data?.focus;
  const taskSeats=new Set((focus?.participants||[]).filter(p=>p.kind==='seat').map(p=>p.id));
  const seats = projectTeam(enabledSeats(),wpIndex(),wpSide()), here = S.org && S.org.channels.find(c => c.id === S.route.channelId);
  const reads = x => here && (here.kind === 'room' && !here.private && !here.conversation || here.kind === 'direct' && here.seatId === x.id);
  const names = ['Staffmor', ...seats.map((x) => x.name)];
  return [{ name:'Staffmor',tag:'Staffmor',job:'Coordinator',recipient:{kind:'staffmor'} },...(S.owner===true?Object.entries(BROADCAST_LABELS).map(([tag,name])=>({tag,name,job:'Review broadcast recipients',recipient:{kind:'broadcast',id:tag}})):[]), ...seats.filter(x=>!x.sharedOnly||reads(x)||focus?.audience==='shared-office'&&taskSeats.has(x.id)).map((x) => ({recipient:{kind:'seat',id:x.id}, name: x.name, tag: tagFor(x.name, names), job: x.job, platform: x.platform || null, connector: x.connector || null, groupFamily: seatGroupFamily(x) }))];
}
function updateMentions(box) {
  updateTypedPreview(box);
  const host = document.getElementById('mention-suggest');
  if (!host) return;
  const upto = box.value.slice(0, box.selectionStart);
  const m = mentionQuery(upto);
  if (!m) return closeMentions();
  const q = m.query;
  MENTION.start = m.start;
  MENTION.items = mentionCandidates().filter((c) => !q || c.name.toLowerCase().startsWith(q) || c.name.toLowerCase().split(/[\s.&]+/).some((w) => w.startsWith(q)) || c.tag.toLowerCase().startsWith(q)).slice(0, 6);
  MENTION.active = 0;
  if (!MENTION.items.length) return closeMentions();
  drawMentions(box);
}
function drawMentions(box) {
  const host = document.getElementById('mention-suggest');
  if (!host) return;
  host.hidden = false;
  box.setAttribute('aria-expanded', 'true');
  box.setAttribute('aria-activedescendant', 'mention-' + MENTION.active);
  host.replaceChildren(...MENTION.items.map((c, i) =>
    h('button', { type: 'button', class: 'mention-option', id: 'mention-' + i, role: 'option', 'aria-selected': String(i === MENTION.active), tabindex: '-1',
      onmousedown: (e) => e.preventDefault(), onclick: () => insertMention(box, c) }, '@' + c.tag, h('span', { class: 'hint' }, ' ' + c.name + (c.job ? ' · ' + c.job : '')))));
  const picked = host.children[MENTION.active];
  if (picked) {
    const top = picked.offsetTop, bottom = top + picked.offsetHeight;
    if (top < host.scrollTop) host.scrollTop = top;
    else if (bottom > host.scrollTop + host.clientHeight) host.scrollTop = bottom - host.clientHeight;
  }
}
function closeMentions() {
  const host = document.getElementById('mention-suggest');
  if (host && !host.hidden) {
    host.hidden = true;
    host.replaceChildren();
  }
  const box = document.getElementById('job-text')||document.getElementById('composer-text');
  box?.setAttribute('aria-expanded', 'false');
  box?.removeAttribute('aria-activedescendant');
  MENTION.items = [];
}
function insertMention(box, c) {
  const end = box.selectionStart;
  const text = box.value.slice(0, MENTION.start) + '@' + c.tag + ' ' + box.value.slice(end);
  const caret = MENTION.start + c.tag.length + 2;
  box.value = text;
  box.setSelectionRange(caret, caret);
  closeMentions();
  box.dispatchEvent(new Event('input', { bubbles: true }));
  LIVE.get(box.id)?.on.mention?.({start:caret-c.tag.length-2,end:caret-1,token:'@'+c.tag,recipient:c.recipient});
  focusText(box);
}
function sendButton(label, disabled) {
  return h('button', { class: 'btn primary office-composer-send office-console-send', type: 'submit', disabled: disabled || null, title: label }, h('span', { class: 'office-send-glyph', 'aria-hidden': 'true' }), h('span', { class: 'visually-hidden' }, label));
}
function replyInDmTarget(channel,d){
  if(!(S.owner===true&&feedRoom(channel)&&d&&d.replyTo))return null;
  const m=(S.messages.get(channel.id)||[]).find(x=>x.id===d.replyTo),seat=m&&m.author==='assistant'&&m.speakerSeatId?enabledSeats().find(s=>s.id===m.speakerSeatId&&!s.sharedOnly):null;
  return seat?{message:m,seat}:null;
}
async function sendReplyInDm(channel,key,d,{message,seat}){
  const orgId=S.org.org.id;
  d.sending=true;render();
  try{
    let dm=S.org.channels.find(c=>c.kind==='direct'&&c.seatId===seat.id);
    if(!dm){dm=(await api('POST',orgPath()+'/directs',{seatId:seat.id})).channel;if(S.org?.org.id!==orgId)return;await refreshOrg();if(S.org?.org.id!==orgId)return;}
    const item={clientId:d.clientId,attachments:[],text:d.text,target:'',replyTo:null,about:{channelId:channel.id,messageId:message.id},dmReplyOf:{messageId:message.id,name:seat.name},state:'sending',error:null,at:new Date().toISOString()};
    S.drafts.set(key,{text:'',target:'',clientId:newKey(),sending:false,error:null,replyTo:null,about:null});
    if(!queueSend(dm.id,item)){S.drafts.set(key,Object.assign(d,{clientId:item.clientId,kept:true,sending:false}));saveDrafts();render();return;}
  }catch(e){d.sending=false;d.error=e.message;saveDrafts();}
  render();focusText(document.getElementById('composer-text'));
}
function officeBoxWritesToStaffmor(channel,d,{thread=false,inCorner=false,broadcast=null}={}){
  return Boolean(officeBoxToStaffmor(channel,{thread,inCorner})&&!d.target&&!d.replyTo&&!broadcast?.selection&&!selectedMentionRecipients(d).length);
}
function officeBoxToStaffmor(channel,{thread=false,inCorner=false}={}){return Boolean(S.owner===true&&feedRoom(channel)&&!thread&&!inCorner&&!S.route.threadId&&!S.route.selectedTaskId);}
function submitComposer(channel,{key,d,broadcast,thread,inCorner},ev){
    const direct=channel.kind==='direct';
    if (ev) ev.preventDefault();
    const swarmCmd=S.owner===true&&!inCorner&&!d.attachments?.length?parseLocalSwarmCmd(d.text):null;
    if(swarmCmd){
      S.drafts.set(key,{text:'',target:'',clientId:newKey(),sending:false,error:null,replyTo:thread?S.route.threadId:null,about:null});
      saveDrafts();
      const targetChannelId=channel.kind==='room'?channel.id:'';
      if(swarmCmd.autoStart&&swarmCmd.goal){
        void launchSwarmDirect({
          goal:swarmCmd.goal,
          mode:swarmCmd.mode,
          workerCount:swarmCmd.workerCount,
          createRoom:swarmCmd.createRoom,
          providerDiversity:swarmCmd.providerDiversity,
          includePersonal:swarmCmd.includePersonal,
          ...(targetChannelId&&!swarmCmd.createRoom?{channelId:targetChannelId}:{}),
        }).then(sw=>{if(sw)go(chatHref(sw.channelId,sw.rootMessageId||null));});
      }else{
        openSwarms({
          goal:swarmCmd.goal||swarmsView.draft.goal,
          mode:swarmCmd.mode,
          workerCount:swarmCmd.workerCount,
          createRoom:swarmCmd.createRoom,
          providerDiversity:swarmCmd.providerDiversity,
          includePersonal:swarmCmd.includePersonal,
          ...(targetChannelId?{channelId:targetChannelId}:{}),
        });
      }
      render();
      return;
    }
    if (broadcast.blocked||(!d.text.trim()&&!d.attachments?.length)||d.attachments?.some(a=>a.state!=='ready'||a.expiresAt&&Date.parse(a.expiresAt)<=Date.now())||thread&&!threadReads.view?.data) return;
    const plan=draftMentionResolution(d);if(!broadcast.selection&&plan.blocked){d.error=plan.message;saveDrafts();render();return;}
    const selectedRoute=!inCorner&&S.route.selectedTaskId;
    const taskBox=nativeTaskComposerState(conversationTasks.view,channel.id,selectedRoute),taskData=taskBox.data;
    const verifiedTask=selectedRoute&&taskBox.ready?taskBox.taskId:null;
    const selected=selectedMentionRecipients(d),parties=(verifiedTask?taskData.focus.participants.map(p=>({kind:p.kind,...(p.id?{id:p.id}:{})})):null)||channel.participantIds||(channel.kind==='direct'?[{kind:'member',id:ownerMemberId()},channel.staffmor?{kind:'staffmor'}:{kind:'seat',id:channel.seatId}]:null);
    const identity=a=>a.map(r=>r.kind+':'+(r.id||'')).sort().join('|');
    const same=!selected.length||parties&&selected.every(r=>parties.some(p=>identity([p])===identity([r])));
    if(selectedRoute&&!verifiedTask){d.error='This task conversation is not verified yet. Check task progress before sending. Your draft is kept.';saveDrafts();render();return;}
    if(verifiedTask&&!(!direct&&d.target)&&taskBox.paused){d.error=taskBox.pauseWords;d.errorRoute=selectedRoute;saveDrafts();render();return;}
    const linkedTask=inCorner||!direct&&d.target?null:verifiedTask;
    let selectedSkillKeys;try{selectedSkillKeys=nativeSelectedSkills(d.text,[...document.querySelectorAll('textarea.office-composer-input')].find(x=>x.dataset.skillSlot===(inCorner?'corner':'main')&&x.dataset.skillChannel===channel.id));if(selectedSkillKeys.length&&broadcast.selection)throw Error('Selected skills require this original conversation Send. Your draft is kept.');}catch(e){d.error=e.message;saveDrafts();render();return;}
    const dmReply=!thread&&!inCorner&&d.replyTo&&d.dm===d.replyTo?replyInDmTarget(channel,d):null;
    if(dmReply){
      const hold=broadcast.selection?'A broadcast is not a reply sent in DM. Remove the broadcast tag, or send it in the Office.'
        :selected.length?'A reply sent in DM goes to '+dmReply.seat.name+' only. Remove the @ name, or send it in the Office.'
        :selectedSkillKeys.length?'A reply sent in DM is words only. Remove the skill, or send it in the Office.'
        :d.attachments?.length?'A reply sent in DM is words only. Remove the file, or send it in the Office.':null;
      if(hold){d.error=hold+' Your draft and your choice are kept.';saveDrafts();render();return;}
      sendReplyInDm(channel,key,d,dmReply);return;
    }
    const toStaffmor=officeBoxToStaffmor(channel,{thread,inCorner})&&!selected.length&&!broadcast.selection&&!d.target&&!d.replyTo&&!linkedTask;
    const toTask=linkedTask?(taskBoxAgents(channel,d,{thread,inCorner,broadcast})||[]).map(({kind,id})=>id?{kind,id}:{kind}):[];
    const asTask=!direct&&Boolean(d.target)&&!selectedSkillKeys.length;
    const item = {
      clientId: d.clientId,
      ...(selectedSkillKeys.length?{selectedSkillKeys}:{}),
      attachments:mediaRefs(d.attachments),
      ...(broadcast.selection?{broadcast:broadcast.selection,uploadChannelId:channel.id}:!direct&&!asTask&&(selected.length||selectedSkillKeys.length||toStaffmor||toTask.length)?{addressed:true,recipients:toStaffmor?[{kind:'staffmor'}]:selected.length?selected:toTask.length?toTask:selected,uploadChannelId:channel.id,conversationId:channel.id}:direct&&selectedSkillKeys.length?{addressed:true,recipients:parties.filter(p=>p.kind!=='member'),uploadChannelId:channel.id,conversationId:channel.id}:{}),
      ...(linkedTask?{taskId:linkedTask}:{}),
      text: d.text,
      target: broadcast.selection||direct||selectedSkillKeys.length ? '' : d.target || '',
      replyTo: broadcast.selection||d.target && !direct ? null : d.replyTo || null,
      ...(!broadcast.selection&&!(d.target&&!direct)&&d.replyTo&&d.answering?{answering:d.answering}:{}),
      about: !broadcast.selection&&same&&d.about && channel.staffmor ? d.about : null,
      state: 'sending',
      error: null,
      at: new Date().toISOString(),
    };
    S.drafts.set(key, { text: '', target: '', clientId: newKey(), sending: false, error: null, replyTo: thread?S.route.threadId:null, about: null });
    if(!inCorner){if(thread)threadStick=true;else {S.feedEntry=null;S.feedStick=true;if(direct)latestPage(channel.id).followingLatest=true;}}
    if (!queueSend(channel.id, item)) {
      S.drafts.set(key, Object.assign(d, { clientId: item.clientId, kept: true }));
      saveDrafts();
    }
    if(inCorner)corner.refresh();
    render();
    focusText(document.getElementById('composer-text'));
}

function editComposerText(channel,d,text,{inCorner=false,input=null}={}){
  if(!inCorner)S.route.userInteracted=true;
  const before=tagsIn(d.text);
  const direct=channel.kind==='direct';
  const prevBc=direct?null:broadcastDraft(d.text,d.mentions||[],draftBroadcastOptions(d,{direct}));
  const prevPlan=direct?null:draftMentionResolution(d,{ignoreTrailingAll:true,suppressIncomplete:true});
  const prevWarn=mentionWarningDetails(prevPlan);
  const prevHasAddr=Boolean(prevPlan?.recipients?.length||prevWarn);
  const wasSwarm=/^\/swarm(?:\s|$)/i.test(String(d.text||'').trim());
  d.mentions=rebaseDraftMentions(d.text,text,d.mentions);d.text=text;
  if(d.dismissedBroadcast&&!new RegExp('@'+d.dismissedBroadcast+'\\b','i').test(text))delete d.dismissedBroadcast;
  const isSwarm=/^\/swarm(?:\s|$)/i.test(String(text||'').trim());
  if(d.kept)Object.assign(d,{kept:false,clientId:newKey()});
  const nextBc=direct?null:broadcastDraft(d.text,d.mentions||[],draftBroadcastOptions(d,{direct}));
  const nextPlan=direct?null:draftMentionResolution(d,{ignoreTrailingAll:true,suppressIncomplete:true,caret:input?.selectionStart});
  const nextWarn=mentionWarningDetails(nextPlan);
  const nextHasAddr=Boolean(nextPlan?.recipients?.length||nextWarn);
  saveDrafts();if(tagsIn(d.text)!==before)schedulePreview(channel.id);
  if(S.owner===true&&!inCorner&&isSwarm&&!swarmsView.rosterData&&!swarmsView.rosterLoading){void readSwarmsRoster({quiet:true});}
  if((S.owner===true&&!inCorner&&wasSwarm!==isSwarm)||(prevBc?.token||null)!==(nextBc?.token||null)||Boolean(prevBc?.blocked)!==Boolean(nextBc?.blocked)||prevWarn!==nextWarn||prevHasAddr!==nextHasAddr)render();
  if(input&&!direct)updateMentions(input);
}

function teamAssignContext(channel,key,d,{broadcast,thread,inCorner},sendOriginal){
 const stamp=assignmentStamp(channel,d),saved=teamAssignmentHints.get(key);
 if(!saved||saved.stamp!==stamp)return null;
 const org=S.org?.org.id,member=ownerMemberId(),valid=()=>S.owner===true&&S.org?.org.id===org&&ownerMemberId()===member&&draftFor(key)===d&&assignmentStamp(channel,d)===stamp;
 const match=saved.match,owner=seatById(match.assigneeId)?.name||'An agent',target=seatById(d.target)?.name||'that agent';
 const input=[...document.querySelectorAll('textarea.office-composer-input')].find(x=>x.dataset.skillSlot==='main'&&x.dataset.skillChannel===channel.id);
 let skills=false;try{skills=nativeSelectedSkills(d.text,input).length>0;}catch{skills=true;}
 const blocked=Boolean(d.attachments?.length||selectedMentionRecipients(d).length||skills);
 return assignmentHint(h,{match,ownerName:owner,targetName:target,blocked,
  onAnyway:()=>{if(!valid())return;teamAssignmentHints.delete(key);sendOriginal();},
  onAdd:()=>{if(blocked||!valid()||d.attachments?.length||selectedMentionRecipients(d).length)return;
   try{const liveInput=[...document.querySelectorAll('textarea.office-composer-input')].find(x=>x.dataset.skillSlot==='main'&&x.dataset.skillChannel===channel.id);if(nativeSelectedSkills(d.text,liveInput).length)return;}catch{return;}
   const item={clientId:d.clientId,text:d.text,target:'',taskId:match.taskId,replyTo:match.id,state:'sending',error:null,at:new Date().toISOString()};
   if(!queueSend(match.channelId,item)){d.error='The reply could not be queued. Your draft is kept.';render();return;}
   S.drafts.set(key,{text:'',target:'',clientId:newKey(),sending:false,error:null,replyTo:null,about:null});teamAssignmentHints.delete(key);saveDrafts();render();
  }});
}
async function teamCheckedSubmit(channel,context,ev){
 if(ev)ev.preventDefault();const {key,d,broadcast,thread,inCorner}=context;
 if(inCorner||thread||channel.kind==='direct'||!d.target||d.target==='staffmor'||d.replyTo||broadcast.selection||!d.text.trim())return submitComposer(channel,context);
 const stamp=assignmentStamp(channel,d);if(teamAssignmentFlights.has(key))return;
 const org=S.org.org.id,member=ownerMemberId();teamAssignmentFlights.set(key,stamp);
 let match=null;
 try{const out=await api('POST',orgPath()+'/assign-check',{text:d.text,assigneeId:d.target,channelId:channel.id});match=out.similarOpenTasks?.[0]||null;}
 catch{ }
 finally{teamAssignmentFlights.delete(key);}
 if(S.owner!==true||S.org?.org.id!==org||ownerMemberId()!==member||assignmentStamp(channel,d)!==stamp||draftFor(key)!==d)return;
 if(match){teamAssignmentHints.set(key,{stamp,match});render();return;}
 return submitComposer(channel,context);
}
function renderComposer(channel, {corner:inCorner=false}={}) {
  const key=inCorner?channel.id:composerDraftKey(channel.id);
  const d = draftFor(key);
  const direct = channel.kind === 'direct';
  const broadcast=localBroadcastDraft(d,key,{direct});
  const thread=!inCorner&&Boolean(S.route.threadId);
  if(thread){d.replyTo=S.route.threadId;d.target='';}
  const list = S.messages.get(channel.id) || [];
  if(!thread&&!inCorner&&d.replyTo&&d.replyIn==='feed'&&S.route.selectedTaskId){d.replyTo=null;d.replyIn=null;}
  const replyingTo = thread ? threadReads.view?.data?.root : d.replyTo ? list.find((m) => m.id === d.replyTo) : null;
  const dmTarget = !thread&&!inCorner ? replyInDmTarget(channel,d) : null, inDm = Boolean(dmTarget&&d.dm===d.replyTo);
  const send=ev=>teamCheckedSubmit(channel,{key,d,broadcast,thread,inCorner},ev);
  const selectedComposerTask=!inCorner&&S.route.selectedTaskId,taskBox=nativeTaskComposerState(conversationTasks.view,channel.id,selectedComposerTask);
  if(d.errorRoute&&d.errorRoute!==selectedComposerTask){d.error=null;delete d.errorRoute;saveDrafts();}
  const pausedFollowup=Boolean(selectedComposerTask&&taskBox.paused&&!(!direct&&d.target));
  const taskBlocked=Boolean(selectedComposerTask&&!taskBox.ready);
  const composerSend=sendButton('Send',taskBlocked||broadcast.blocked||thread&&!threadReads.view?.data||d.attachments?.some(a=>a.state!=='ready'||a.expiresAt&&Date.parse(a.expiresAt)<=Date.now()));
  if(pausedFollowup){composerSend.setAttribute('aria-disabled','true');composerSend.setAttribute('aria-describedby','task-paused-words');}
  const composerPlan=!direct&&!broadcast.selection?draftMentionResolution(d,{ignoreTrailingAll:true,suppressIncomplete:true}):null;
  const composerWarn=composerPlan?mentionWarningText(composerPlan):'';
  return officeComposer({
    cls: 'composer',
    direct,
    attachmentControl:h('button',{type:'button','aria-label':'Attach files',disabled:(d.attachments||[]).length>=4,onclick:()=>chooseDraftImage(channel.id,key)},'+'),
    previews:(d.attachments||[]).map(a=>inCorner?cornerMedia(channel,key,a):directChat.preview({image:draftMediaPreview(channel,a),name:a.name+(a.state==='ready'?'':a.state==='failed'?' · choose again':' · uploading'),onRemove:()=>removeDraftImage(channel.id,key,a.uploadId)})),
    onDrop:e=>{e.preventDefault();const files=dropFilesOrSay(e,d,S.org?.org?.id,'console');if(!files.length){render();return;}if(files.length>4){d.error='Attach up to four files.';render();return;}void(async()=>{for(const file of files)await startDraftImage(S.org.org.id,channel.id,key,d,file);})();},
    consoleContext: 'channel',
    label: thread ? 'Reply in '+conversationLabel(channel) : direct ? 'Message ' + channel.name : 'Message ' + conversationLabel(channel),
    onsubmit: send,
    busy: false,
    context: [
      d.error&&Object.assign(sendError(d.error),d.errorRoute?{id:'task-paused-words'}:{}),
      (!d.error||!d.errorRoute)&&pausedFollowup&&h('div',{class:'reply-context task-paused-context',role:'status',id:'task-paused-words'},h('p',null,taskBox.pauseWords.replace(' Your draft is kept.',''))),
      selectedComposerTask&&!taskBox.ready&&h('div',{class:'reply-context task-check-context',role:conversationTasks.view.error?'alert':'status'},h('p',null,conversationTasks.view.error||'Checking task progress. Each read times out after 10 seconds. Your draft is kept.'),h('button',{type:'button',class:'btn quiet',disabled:conversationTasks.view.loading,onclick:()=>conversationTasks.load(selectedComposerTask)},conversationTasks.view.loading?'Checking task progress…':'Check task progress')),
      broadcast.node,
      mentionWarningBanner(composerPlan),
      S.owner===true&&!inCorner&&/^\/swarm(?:\s|$)/i.test(String(d.text||'').trim())?renderSwarmSlashHint(h,{
        text:d.text,
        roster:swarmsView.rosterData?.roster||swarmsView.data?.roster||[],
        recommended:swarmsView.rosterData?.recommended||[],
        onOpenLauncher:()=>{
          const cmd=parseLocalSwarmCmd(d.text)||{};
          S.drafts.set(key,{text:'',target:'',clientId:newKey(),sending:false,error:null,replyTo:thread?S.route.threadId:null,about:null});saveDrafts();
          openSwarms({goal:cmd.goal||'',mode:cmd.mode||'excess',workerCount:cmd.workerCount||3,createRoom:Boolean(cmd.createRoom),providerDiversity:cmd.providerDiversity!==false,includePersonal:Boolean(cmd.includePersonal),...(channel.kind==='room'?{channelId:channel.id}:{})});
        },
        onQuickLaunch:()=>{
          const cmd=parseLocalSwarmCmd(d.text);
          if(!cmd||!cmd.goal)return;
          S.drafts.set(key,{text:'',target:'',clientId:newKey(),sending:false,error:null,replyTo:thread?S.route.threadId:null,about:null});saveDrafts();render();
          void launchSwarmDirect({goal:cmd.goal,mode:cmd.mode,workerCount:cmd.workerCount,createRoom:cmd.createRoom,providerDiversity:cmd.providerDiversity,includePersonal:cmd.includePersonal,...(channel.kind==='room'&&!cmd.createRoom?{channelId:channel.id}:{})}).then(sw=>{if(sw)go(chatHref(sw.channelId,sw.rootMessageId||null));});
        },
      }):null,
      teamAssignContext(channel,key,d,{broadcast,thread,inCorner},()=>submitComposer(channel,{key,d,broadcast,thread,inCorner})),
      d.replyTo &&
        h('div', { class: 'reply-context'+(inDm?' is-dm':''), 'data-reply-route': inDm?'dm':'thread' },
          inDm
            ? h('p', null, 'To ', h('strong', null, dmTarget.seat.name), ' in your DM, about: “' + clipText(dmTarget.message.text.replace(/\s+/g, ' '), 90) + '”')
            : h('p', null, 'Replying to ', h('strong', null, replyingTo ? speakerOf(replyingTo) : 'a message'), replyingTo&&!replyingTo.ownerDecision ? ': “' + clipText(replyingTo.text.replace(/\s+/g, ' '), 90) + '”' : ''),
          dmTarget&&h('button', { class: 'btn quiet', type: 'button', id: 'reply-route-toggle', onclick: () => { d.dm = inDm ? null : d.replyTo; render(); focusText(document.getElementById('composer-text')); } }, inDm ? 'Send in the Office instead' : 'Send in DM instead'),
          h('button', { class: 'btn quiet', type: 'button', onclick: () => inCorner?((d.replyTo=null),saveDrafts(),render()):cancelReply(channel.id) }, thread?'Back to conversation':'Cancel reply')),
      d.about && channel.staffmor &&
        h('div', { class: 'reply-context about-context' },
          h('p', null, 'About ', h('strong', null, d.about.label)),
          h('button', { class: 'btn quiet', type: 'button', onclick: () => ((d.about = null), saveDrafts(), render(), focusText(document.getElementById('composer-text'))) }, 'Remove')),
      h('div', { class: 'mention-suggest', id: 'mention-suggest', role: 'listbox', 'aria-label': 'Bring in an agent', hidden: true }),
    ],
    input: composerInput({
      id: 'composer-text','data-skill-slot':inCorner?'corner':'main','data-skill-channel':channel.id,
      label: thread ? 'Reply in '+conversationLabel(channel) : direct ? 'Message '+channel.name : 'Message '+conversationLabel(channel),
      send,
      mentions: !direct,onMention:entry=>{d.mentions=appendBroadcastMention(d.mentions||[],entry,newKey());if(entry?.recipient?.kind==='broadcast')delete d.dismissedBroadcast;saveDrafts();render();},
      ...(direct ? {} : { 'aria-controls': 'mention-suggest', 'aria-autocomplete': 'list', 'aria-expanded': 'false' }),
      ...(pausedFollowup||d.errorRoute?{'aria-describedby':'task-paused-words'}:{}),
      name: 'text',
      maxlength: S.meta.limits.message,
      value: d.text,
      placeholder: thread ? 'Reply in '+conversationLabel(channel)+'…' : direct ? 'Message ' + channel.name + '…' : inDm ? 'Message ' + dmTarget.seat.name + '…' : d.replyTo && replyingTo ? (replyingTo.author === 'owner' ? 'Write a reply…' : 'Reply to ' + speakerOf(replyingTo) + '…') : officeBoxToStaffmor(channel,{thread,inCorner}) ? 'Message Staffmor…' : 'Message ' + conversationLabel(channel) + '…',
      oninput: (e) => {
        editComposerText(channel,d,e.target.value,{inCorner,input:e.target});
      },
      onblur: () => setTimeout(() => { if (document.activeElement?.id !== 'composer-text') closeMentions(); }, 150),
    }),
    address: (()=>{return broadcast.selection?h('p',{class:'office-console-recipient-now'},'To @'+broadcast.selection.token+' · '+broadcast.selection.count+(broadcast.selection.count===1?' recipient':' recipients')):composerPlan&&composerPlan.recipients.length?h('p',{class:'office-console-recipient-now'},'To '+formatRecipientList(composerPlan.recipients)+composerWarn):composerWarn?h('p',{class:'office-console-recipient-now'},(officeBoxWritesToStaffmor(channel,d,{thread,inCorner,broadcast})?'To Staffmor':'To '+conversationLabel(channel))+composerWarn):inCorner?h('div',{class:'composer-recipient'},h('p',null,'To ',h('strong',null,'Staffmor'))):
      officeBoxWritesToStaffmor(channel,d,{thread,inCorner,broadcast})?h('div',{class:'composer-recipient'},h('p',null,'To ',h('strong',null,'Staffmor')),h('span',{class:'connection-status'},'@ an agent to bring them in.'))
        :taskBoxAgents(channel,d,{thread,inCorner,broadcast})?.length?h('div',{class:'composer-recipient'},h('p',null,'To ',h('strong',null,taskBoxAgents(channel,d,{thread,inCorner,broadcast}).map(r=>r.name).join(', '))),h('span',{class:'connection-status'},'on this task. @ anyone else to bring them in.'))
        :recipientLine(channel, d);})(),
    send: composerSend,
    status: [draftStatus(d.text)],
  });
}

const HISTORY_PAGE = 10;
async function loadInbox({shouldApply=()=>true}={}) {
  const orgId = S.org?.org.id;
  if (!orgId) return;
  const path = orgPath(),scope=JSON.stringify([orgId,ownerMemberId()]);
  try {
    const inbox = await api('GET', path + '/inbox?historyOffset=' + (S.inboxHistoryOffset || 0) + '&historyLimit=' + HISTORY_PAGE);
    if (shouldApply()&&JSON.stringify([S.org?.org.id,ownerMemberId()])===scope){S.inbox=inbox;S.inboxScope=scope;}
  } catch (e) {
    if (!shouldApply()||JSON.stringify([S.org?.org.id,ownerMemberId()])!==scope) return;
    S.inbox = S.inbox || null;
    S.inboxNotice = e.message;
  }
}

async function refreshInboxCount(shouldApply=()=>true) {
  const orgId = S.org.org.id;
  try {
    const fresh = await api('GET', orgPath() + '/chats',undefined,{current:shouldApply});
    if (shouldApply() && S.chats && S.chatsOrg === orgId && S.org.org.id === orgId) {
      const badgeState=()=>JSON.stringify([S.chats.inbox,notificationRows(S.chats).map(r=>[r.channelId,r.unread,r.lastReadSeq,r.throughSeq??r.lastSeq??r.last?.seq??0]),['pinned','others','team'].map(k=>(S.chats[k]||[]).map(r=>r.channelId||'seat-'+r.seatId)),S.chats.teamGroups]);
      const before=badgeState();
      S.chats.inbox = fresh.inbox;
      const layoutWriter=chatsWriter(orgId);
      if(!layoutWriter.saving&&!layoutWriter.queue.length&&Array.isArray(fresh.teamGroups))S.chats.teamGroups=fresh.teamGroups;
      const canonical=fresh.notifications?.version===1&&Array.isArray(fresh.notifications.channels)
        &&(!S.chats.notifications||Date.parse(fresh.notifications.observedAt)>=Date.parse(S.chats.notifications.observedAt));
      if(canonical){
       S.chats.notifications=fresh.notifications;
       const key=r=>r.channelId||'seat-'+r.seatId;
       const reconcile=(before,after)=>{
        const allowed=new Map(after.map(r=>[key(r),r])),kept=(before||[]).filter(r=>allowed.has(key(r))),ids=new Set(kept.map(key));
        return [...kept,...after.filter(r=>!ids.has(key(r)))].map(r=>({...r,conversations:allowed.get(key(r))?.conversations??r.conversations}));
       };
       for(const group of ['pinned','others','team'])if(Array.isArray(fresh[group]))S.chats[group]=reconcile(S.chats[group],fresh[group]);
       if(Object.hasOwn(fresh,'staffmor'))S.chats.staffmor=fresh.staffmor&&S.chats.staffmor?.channelId===fresh.staffmor.channelId?S.chats.staffmor:fresh.staffmor;
       if(fresh.agentConversations)S.chats.agentConversations=fresh.agentConversations;
      }
      const checked=notificationRows(fresh);
      for(const row of chatRows()){
       const next=notificationRow(checked,row.channelId);if(!next)continue;
       const through=next.throughSeq??next.lastSeq??next.last?.seq??0;
       if(through>=(row.throughSeq??row.lastSeq??row.last?.seq??0)&&(next.lastReadSeq??0)>=(row.lastReadSeq??0)){
        row.unread=next.unread;row.lastReadSeq=next.lastReadSeq;row.lastSeq=through;row.throughSeq=through;row.firstUnread=next.firstUnread;
        if(next.last&&typeof next.last==='object')row.last=next.last;
        if(typeof row.reason==='string'&&/^\d+ unread$/.test(row.reason))row.reason=row.unread?row.unread+' unread':null;
       }
      }
      S.inboxError = null;
      return before!==badgeState();
    }
    return false;
  } catch {
    if (shouldApply() && S.org && S.org.org.id === orgId) S.inboxError = true;
  }
}

async function clearInbox() {
  const box = S.inbox;
  if (!box || !box.pending.length || S.inboxClearing) return;
  const orgId = S.org.org.id, path = orgPath();
  if (S.inboxClearOrg !== orgId) S.inboxClear = null;
  S.inboxClearOrg = orgId;
  S.inboxClear = S.inboxClear || { throughSeq: Math.max(...box.pending.map((p) => p.seq)), clientId: 'inbox-clear-' + newKey() };
  const operation = S.inboxClear;
  const current = () => S.org?.org.id === orgId && draftsOrg === orgId;
  S.inboxClearing = true;S.inboxClearStarted=Date.now();
  S.inboxNotice = null;
  render();
  try {
    const out = await api('POST', path + '/inbox/clear', operation);
    if (!current()) return;
    S.inbox = out.inbox;
    S.inboxClear = null;
    await loadInbox();
    if (!current()) return;
    S.inboxNotice = out.cleared ? 'Cleared. Those requests are in Office, still unanswered.' : 'Nothing new to clear.';
    const [overview] = await Promise.all([api('GET', path + '/overview'), refreshInboxCount()]);
    if (!current()) return;
    S.overview=projectConfirmedOwnerCompletions(overview);
    saveDrafts();
  } catch (e) {
    if (!current()) return;
    S.inboxNotice = "Couldn't confirm the clear: " + e.message + ' Trying again is safe.';
  } finally {
    S.inboxClearing = false;S.inboxClearStarted=null;
    if (current()) render();
  }
}

function inboxEntry(e) {
  const done = e.disposition === 'completed'&&!e.blocker;
  const synopsis = clipText(String(e.question || '').replace(/\s+/g, ' ').trim(), 140);
  return h(
    'li',
    { class: 'inbox-entry ' + (done ? 'is-completed' : 'is-cleared') },
    h('span', { class: 'inbox-entry-mark', 'aria-hidden': 'true' }, done ? '✓' : '–'),
    h('div', { class: 'inbox-entry-body' },e.blocker&&ownerBlockerView({blocker:e.blocker}),
      h('p', { class: 'inbox-synopsis' }, h('span', { class: 'visually-hidden' }, done ? 'Completed: ' : 'Cleared: '), synopsis),
      h('p', { class: 'inbox-entry-meta' }, h('span', { class: 'inbox-entry-state' }, e.decision ? 'Acknowledged · '+({approve:'Approved',deny:'Declined',chat:'Chat'})[e.decision.decision] : done ? 'Completed' : 'Cleared'), ' · ' + e.from + ' · ', h('time', { datetime: e.at, title: new Date(e.at).toLocaleString() }, when(e.at)), ' · ', h('a', { class: 'inbox-source', href: chatHref(e.channelId, e.itemId), 'aria-label': 'Open the request from ' + e.from }, 'Open')),
      e.decision&&decisionContext({h,receipt:checkedDecision(e.decision),originalHref:chatHref(e.channelId,e.itemId),onReturn:e.decision.channelId?()=>go(chatHref(e.decision.channelId)+'/thread/'+e.decision.eventId):null,onRetry:()=>repairOwnerDecision(e.decision)}),
    ),
  );
}
const HISTORY_RECENT = 5;
function inboxHistory(box) {
  if (!box) return null;
  const c = box.historyCounts || { total: box.history.length, completed: box.history.filter((e) => e.disposition === 'completed').length, cleared: box.history.filter((e) => e.disposition !== 'completed').length };
  const offset = box.historyOffset || 0;
  const more = Boolean(S.inboxHistoryOpen);
  const go = async (open, to) => {
    S.inboxHistoryOpen = open;
    S.inboxHistoryOffset = Math.max(0, to);
    await loadInbox();
    render();
  };
  const head = h('div', { class: 'inbox-col-head' },
    h('h2', { id: 'inbox-history-head' }, 'Office'),
    c.total > 0 && h('p', { class: 'inbox-history-counts' }, c.completed + ' completed · ' + c.cleared + ' cleared'),
  );
  if (!c.total) return [head, h('p', { class: 'hint' }, 'What you answer or clear shows here.')];
  const rows = more ? box.history : box.history.slice(0, HISTORY_RECENT);
  return [
    head,
    h('ul', { class: 'inbox-entries' + (more ? ' is-expanded' : ' is-recent') }, rows.map(inboxEntry)),
    more
      ? h('div', { class: 'inbox-history-pager' },
          h('button', { class: 'btn quiet', type: 'button', disabled: offset === 0 || null, onclick: () => go(true, offset - HISTORY_PAGE) }, 'Newer'),
          h('span', { class: 'hint' }, (offset + 1) + '–' + Math.min(offset + box.history.length, c.total) + ' of ' + c.total),
          h('button', { class: 'btn quiet', type: 'button', disabled: offset + HISTORY_PAGE >= c.total || null, onclick: () => go(true, offset + HISTORY_PAGE) }, 'Older'),
          h('button', { class: 'btn quiet', type: 'button', onclick: () => go(false, 0) }, 'Show less'),
        )
      : c.total > HISTORY_RECENT && h('button', { class: 'btn quiet inbox-history-more', type: 'button', onclick: () => go(true, 0) }, 'Show more history'),
  ];
}

const answerInboxHeader=createAnswerInboxHeader({h,button:(text,callback,attrs)=>h('button',{type:'button',...attrs,onclick:callback},text),avatar:AVATAR});
async function refreshInboxHeader(){
  if(S.inboxRefreshing)return;
  const route=S.route,orgId=S.org.org.id,path=orgPath();
  const here=()=>S.route===route&&S.org?.org.id===orgId;
  S.inboxRefreshing=true;S.inboxRefreshStarted=Date.now();render();
  try{await Promise.all([loadInbox(),refreshInboxCount()]);const overview=await api('GET',path+'/overview');if(here())S.overview=projectConfirmedOwnerCompletions(overview);}
  catch(e){if(here()){S.inboxNotice=e.message;S.inboxError=true;}}
  finally{S.inboxRefreshing=false;S.inboxRefreshStarted=null;render();}
}

function renderInbox() {
  const box = S.inbox;
  const items = new Map(currentTaskNeeds().map((i) => [i.id, i]));
  const requestCard=p=>{const item=items.get(p.itemId),node=item&&item.request?.id===p.requestId ? workItem(item,'needs') : h('li',{class:'work-item'},h('strong',null,p.from),p.blocker?ownerBlockerView({blocker:p.blocker}):h('p',{class:'body'},p.question));node.setAttribute('data-inbox-request',p.requestId);node.setAttribute('tabindex','-1');return node;};
  const narrow = phoneQuery.matches;
  const show = narrow ? S.inboxView || 'pending' : 'both';
  const selected = show === 'history' ? answeringItem() : null;
  if (selected && S.answers.has(selected.id)) answerDraft(selected);
  const earlier = selected && earlierAnswerReading(selected);
  const pending = h(
    'section',
    { class: 'inbox-pending', 'aria-labelledby': 'inbox-pending-head', hidden: show === 'history' || null },
    h('div', { class: 'inbox-col-head' }, h('h2', { id: 'inbox-pending-head' }, 'Waiting on you')),
    S.inboxNotice && h('p', { class: 'hint inbox-notice', role: 'status' }, S.inboxNotice),
    (S.unsentAnswers || []).length > 0 && h('ul', { class: 'inbox-unsent', 'aria-label': 'Answers not sent' }, S.unsentAnswers.map((u, i) => h('li', { class: 'inbox-unsent-item' },
      h('p', null, 'Not sent: your answer' + (u.who ? ' to ' + u.who : '') + (u.question ? ' about “' + clipText(u.question.replace(/\s+/g, ' '), 60) + '”' : '') + ' (that question was answered or closed): “' + clipText(u.text.replace(/\s+/g, ' '), 90) + '”'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', type: 'button', onclick: copyText(u.text, 'Copied') }, 'Copy'),
        h('button', { class: 'btn quiet', type: 'button', onclick: () => (S.unsentAnswers.splice(i, 1), saveDrafts(), render()) }, 'Discard'))))),
    !box || !S.overview
      ? h('p', { class: 'hint' }, 'Checking what is waiting on you…')
      : box.pending.length
        ? h('ul', { class: 'work-list' }, box.pending.map(requestCard))
        : h('div', { class: 'inbox-zero' }, reactionPortrait('inbox-zero',{home:true}), h('h3', null, 'Inbox Zero'), h('p', null, 'Nothing needs your answer right now.')),
    box && box.pending.length > 0 && h('p', { class: 'hint inbox-footnote' }, 'Clear all only tidies this inbox. It answers, approves and closes nothing, and new requests still arrive here.'),
  );
  const history = h(
    'section',
    { class: 'inbox-history', 'aria-labelledby': 'inbox-history-head', hidden: show === 'pending' || null },
    inboxHistory(box),
  );
  return h(
    'div',
    { class: 'answer-inbox' },
    answerInboxHeader({onRefresh:refreshInboxHeader,refreshing:S.inboxRefreshing===true,onClear:S.inboxClearing||S.owner===true&&S.conn==='ok'&&box?.pending.length>0?clearInbox:null,clearing:S.inboxClearing===true,onGuide:openStaffmorGuide}),
    S.route.requestId && box && !originalInboxRequest(box,S.route.requestId) && h('p',{class:'hint',role:'status'},'This original question is no longer pending. Your drafts are kept. ',h('a',{href:homeHref()+'/inbox'},'See current questions')),
    narrow &&
      h('div', { class: 'inbox-switch', role: 'group', 'aria-label': 'Show' },
        h('button', { type: 'button', 'aria-pressed': String(show === 'pending'), onclick: () => ((S.inboxView = 'pending'), render()) }, 'Pending'),
        h('button', { type: 'button', 'aria-pressed': String(show === 'history'), onclick: () => ((S.inboxView = 'history'), render()) }, 'Office')),
    earlier && h('section', {class:'work-item', 'aria-label':'Kept answers for the selected question'}, earlier),
    h('div', { class: 'inbox-columns' }, pending, history),
  );
}

function renderNeedsRoom(channel) {
  if (channel.retired) return renderRetiredRoom(channel);
  const waiting = (S.overview && S.overview.needsOwner) || [];
  const list = S.messages.get(channel.id) || [];
  const notes = new Map(list.filter((m) => m.kind === 'note').map((m) => [m.replyTo, m]));
  const feed = list.filter((m) => m.kind !== 'note');
  return h(
    'div',
    { class: 'channel needs-room' },
    h('header', { class: 'page-head' }, h('div', null, h('h1', null, conversationLabel(channel)), channel.purpose && h('p', { class: 'sub' }, channel.purpose))),
    h(
      'section',
      { class: 'panel work needs', 'aria-labelledby': 'needs-room-head' },
      h('h2', { id: 'needs-room-head' }, 'Waiting on you', ' ', h('span', { class: 'count' }, waiting.length)),
      !S.overview
        ? h('p', { class: 'hint' }, 'Checking what is waiting on you…')
        : waiting.length
          ? h('ul', { class: 'work-list' }, waiting.map((i) => workItem(i, 'needs')))
          : h('div', { class: 'daily-empty needs-empty' }, pose('ready', '', 'pose-sm'), h('p', null, 'Nothing needs your answer.')),
    ),
    feed.length > 0 &&
      h(
        'details',
        { class: 'panel needs-history', open: Boolean(S.needsHistoryOpen), ontoggle: (e) => (S.needsHistoryOpen = e.currentTarget.open) },
        h('summary', null, 'Resolved items (' + feed.length + (feed.length === 1 ? ' message)' : ' messages)')),
        h('section', { class: 'feed', 'aria-label': 'Messages' }, feed.map((m) => {
          const el = renderMessage(m);
          el.id = 'msg-' + m.id;
          return [el, notes.has(m.id) && renderNote(notes.get(m.id))];
        })),
      ),
  );
}

function renderRetiredRoom(channel) {
  const list = (S.messages.get(channel.id) || []).filter((m) => m.kind !== 'note');
  return h('div', { class: 'channel needs-room' },
    h('header', { class: 'page-head' }, h('div', null, h('h1', null, conversationLabel(channel)),
      h('p', { class: 'sub', id: 'retired-room-note' }, 'Archived. Asks and alerts now come to ', (room => room ? h('a', { href: chatHref(room.id), onclick: (e) => { e.preventDefault(); go(chatHref(room.id)); setRoomFilter(room.id, { kind: 'foryou' }); } }, 'For you') : 'For you')(S.org?.channels.find((c) => feedRoom(c))), '.'))),
    h('section', { class: 'feed', 'aria-label': 'Messages' }, list.map((m) => { const el = renderMessage(m); el.id = 'msg-' + m.id; return el; })));
}

function seatTag(seatId, snapshot) {
  const s = seatById(seatId) || snapshot;
  if (!s) return h('span', { class: 'route' }, h('strong', null, 'Staffmor'), h('span', { class: 'chip brass' }, 'Coordinator'));
  return h('span', { class: 'route' }, h('strong', null, s.name), s.platform ? platformChip(s.platform) : null);
}

function deliveryRow(m) {
  const d = m.delivery;
  if (!d) return null;
  const c = d.claim && d.claim.active && !d.claim.expired ? d.claim : null;
  const release = async (ev) => {
    ev.target.disabled = true;
    try {
      await api('POST', orgPath() + '/work/' + encodeURIComponent(m.id) + '/release', {});
      await Promise.all([loadMessages(m.channelId), refreshOrg()]);
      toast('Released. Any assistant can pick it up again.',{kind:'success'});
    } catch (e) {
      S.error = e.message;
    }
    render();
  };
  return h(
    'div',
    { class: 'delivery' },
    stateChip(d.state),
    h('span', null, d.detail),
    c &&
      h(
        'span',
        { class: 'claim' },
        h('span', { class: 'chip via' }, (VIA_LABEL[c.via] || 'An assistant') + (c.worker ? ' · ' + c.worker : '') + ' holds this'),
        h('span', { class: 'hint' }, 'picked up ' + when(c.claimedAt) + ' when you asked'),
        h('button', { class: 'btn quiet danger', type: 'button', title: 'Use this if the assistant stopped working on it', onclick: release }, 'Release'),
      ),
  );
}

function canHandOff(m) {
  return (m.kind === 'assignment' || m.kind === 'handoff') && m.delivery && !['handed-off', 'done', 'failed'].includes(m.delivery.state);
}

function realWorkChip(m) {
  const list = S.messages.get(m.channelId) || [];
  const prev = list.find((x) => x.id === m.handoffOf);
  const a = prev && prev.delivery && prev.delivery.claim;
  const b = m.delivery && m.delivery.claim;
  if (!a || !b || a.via === b.via) return null;
  return h('span', { class: 'chip' }, 'Reported pickup: ' + (VIA_LABEL[a.via] || a.via) + ' → ' + (VIA_LABEL[b.via] || b.via));
}

function renderNote(n) {
  const staffmor = n.author === 'staffmor';
  return h(
    'article',
    { class: 'msg note', 'aria-label': staffmor ? 'Staffmor note' : 'Simulator note' },
    h('div', { class: 'msg-head' }, h('span', { class: 'who' }, staffmor ? 'Staffmor' : 'Simulator · routing check'), h('time', { datetime: n.createdAt }, when(n.createdAt))),
    h('p', { class: 'body' }, n.text),
  );
}

function renderHandoffForm(m) {
  const st = S.handoff;
  const holder = m.toStaffmor ? null : m.assigneeId;
  const choices = enabledSeats().filter((x) => x.id !== holder);
  const holderSeat = seatById(holder);
  const send = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    st.seatId = fd.get('seat');
    st.text = fd.get('note');
    st.sending = true;
    st.error = null;
    render();
    try {
      const target = st.seatId === 'staffmor' ? { toStaffmor: true } : { assigneeId: st.seatId };
      await api('POST', orgPath() + '/channels/' + encodeURIComponent(m.channelId) + '/messages', { clientId: st.clientId, text: st.text, handoffOf: m.id, ...target });
      S.handoff = null;
      await Promise.all([loadMessages(m.channelId), refreshOrg()]);
      toast('Handed off.',{kind:'success'});
    } catch (e) {
      st.sending = false;
      st.error = e.message;
    }
    render();
  };
  const preferred = choices.find((x) => holderSeat && x.platform !== holderSeat.platform && x.platform !== 'unassigned');
  return h(
    'form',
    { class: 'handoff-form', onsubmit: send },
    st.error && notice('error', st.error),
    h(
      'label',
      { class: 'field' },
      h('span', null, 'Hand this task to'),
      h(
        'select',
        { name: 'seat', required: true, value: st.seatId || (preferred ? preferred.id : '') },
        h('option', { value: '' }, 'Choose who takes over'),
        holder !== null && h('option', { value: 'staffmor' }, 'Staffmor · coordinator'),
        choices.map((x) => h('option', { value: x.id }, x.name + ' · ' + x.job + ' · ' + platformLabel(x.platform))),
      ),
    ),
    h(
      'label',
      { class: 'field' },
      h('span', null, 'What should they do next?'),
      h('textarea', { id: 'handoff-note', name: 'note', required: true, maxlength: S.meta.limits.message, value: st.text, oninput: (e) => (st.text = e.target.value), placeholder: 'Turn the outline into the customer email and keep it under 150 words.' }),
      h('small', null, 'The original task and this note travel with the handoff.'),
    ),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', type: 'submit', disabled: st.sending }, st.sending ? 'Handing off…' : st.error ? 'Try again' : 'Hand off'), h('button', { class: 'btn quiet', type: 'button', onclick: () => ((S.handoff = null), render()) }, 'Cancel')),
  );
}

function guideSteps(o) {
  const base = '#/org/' + encodeURIComponent(o.org.id);
  const enabled = o.seats.filter((x) => x.enabled);
  const limit = o.org.plan.enabledSeatLimit;
  const template = S.meta.templates.find((t) => t.id === o.org.templateId);
  return [
    { id: 'team', t: 'Your team is ready', d: (template ? template.name : 'Imported org chart') + ' · ' + o.counts.seatsUsed + (limit == null ? ' seats' : ' of ' + limit + ' seats') + ', you included', done: enabled.length > 0 },
    ...(o.org.activation && !o.org.activation.working
      ? [{
          id: 'activate',
          t: o.org.activation.id === 'lapsed' ? 'Renew to resume work' : 'Activate this office',
          d: o.org.activation.id === 'lapsed' ? 'Records stay readable; new work is paused' : 'Preview: assistants start after activation',
          done: false,
          say: o.org.activation.id === 'lapsed' ? 'Your records are all here. Renew, and your team picks up where it left off.' : 'Your team is set up. Activate this office with your Staffmor purchase, and Claude Code and Codex can pick up work.',
          action: { href: base, label: o.org.activation.id === 'lapsed' ? 'Renew' : 'Activate' },
        }]
      : []),
    {
      id: 'mix',
      t: 'Claude and ChatGPT on one team',
      d: o.counts.claudeSeats + ' on Claude · ' + o.counts.chatgptSeats + ' on ChatGPT',
      done: o.counts.claudeSeats > 0 && o.counts.chatgptSeats > 0,
      say: 'Your team need not choose one AI. Put each seat on Claude or ChatGPT, whichever suits its work.',
      action: { href: base + '/team', label: 'Choose platforms' },
    },
    {
      id: 'assistant',
      t: 'Open this folder in Claude Code or Codex',
      d: o.counts.reports ? o.counts.reports + (o.counts.reports === 1 ? ' report' : ' reports') + ' from your assistant' : 'Not yet: nothing runs until you do',
      done: o.counts.reports > 0,
      say: 'I have left a welcome job for your assistant. Open this workspace folder in Claude Code or Codex and say "Check Staffmor for work." It reads my notes, asks you a few questions here and puts the team to work.',
      action: { href: base, label: 'Show me how' },
    },
    {
      id: 'job',
      t: 'Give Staffmor a job',
      d: o.counts.ownerAssignments ? o.counts.ownerAssignments + (o.counts.ownerAssignments === 1 ? ' job so far' : ' jobs so far') : 'Waiting for your first one',
      done: o.counts.ownerAssignments > 0,
      say: 'Tell me the outcome you want, in a sentence or two. I will plan it and hand the pieces to the right seats.',
      action: { href: base, label: 'Give Staffmor a job' },
    },
    {
      id: 'handoff',
      t: 'Hand work across platforms',
      d: o.counts.handoffs ? o.counts.handoffs + (o.counts.handoffs === 1 ? ' handoff' : ' handoffs') + ' so far' : 'None yet',
      done: o.counts.handoffs > 0,
      say: 'When a job needs another seat, hand it over, from a Claude seat to a ChatGPT seat or back. The original task travels with it.',
    },
  ];
}

function renderGuide(drawer = false) {
  const steps = guideSteps(S.org);
  const current = steps.find((x) => !x.done) || null;
  return h(
    'aside',
    drawer
      ? { class: 'guide as-drawer', id: 'staffmor-guide', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'guide-title', onkeydown: trapGuideFocus }
      : { class: 'guide', id: 'staffmor-guide', 'aria-labelledby': 'guide-title' },
    h(
      'div',
      { class: 'guide-inner' },
      h('div', { class: 'guide-head' }, h('img', { src: AVATAR, alt: '' }), h('div', { class: 'who' }, h('strong', { id: 'guide-title' }, 'Staffmor'), h('span', null, 'Coordinator and setup guide · included, never one of your seats')), h('button', { class: 'guide-close', type: 'button', 'aria-label': 'Close guide', title: 'Close guide', onclick: hideGuide }, '×')),
      h('p', { class: 'say' }, current ? current.say : 'Everything is in order. Give me the next job whenever you are ready.'),
      current &&
        current.action &&
        h('a', { class: 'btn primary', href: current.action.href, download: current.action.download ? '' : null, onclick: current.action.download ? () => setTimeout(() => refreshOrg().then(render).catch(() => {}), 900) : null }, current.action.label),
      h(
        'ol',
        { class: 'steps' },
        steps.map((x) =>
          h(
            'li',
            { class: (x.done ? 'done' : '') + (current && current.id === x.id ? ' current' : '') },
            h('span', { class: 'mark', 'aria-hidden': 'true' }, x.done ? '✓' : ''),
            h('div', null, h('div', { class: 't' }, x.t, h('span', { class: 'visually-hidden' }, x.done ? ' (done)' : ' (to do)')), h('div', { class: 'd' }, x.d)),
          ),
        ),
      ),
      h('p', { class: 'guide-foot' }, "Staffmor's lines here are written guidance from the product. The thinking and the work are done by your own Claude Code or Codex."),
    ),
  );
}

if ('serviceWorker' in navigator && window.isSecureContext && PAGE_BUILD) {
  let swReloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const editingSeatOpen = Boolean(typeof document !== 'undefined' && document.querySelector('[id^="seat-editor-"]') && seatEditorDrafts.size > 0);
    if (swReloading) return;
    if (!bootDone || hasUnsentText() || editingSeatOpen || document.querySelector('dialog[open]')) {
      S.update = true;
      render();
      return;
    }
    swReloading = true;
    location.reload();
  });
  const registerSw = () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
      swRegRef = reg;
      if (reg?.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      reg?.addEventListener?.('updatefound', () => {
        const next = reg.installing;
        if (!next) return;
        next.addEventListener('statechange', () => {
          if (next.state === 'installed' && navigator.serviceWorker.controller) {
            try { next.postMessage({ type: 'SKIP_WAITING' }); } catch {}
          }
        });
      });
    }).catch(() => {});
  };
  if (document.readyState === 'complete') {
    if ('requestIdleCallback' in window) requestIdleCallback(registerSw, { timeout: 1000 }); else setTimeout(registerSw, 250);
  } else {
    window.addEventListener('load', () => {
      if ('requestIdleCallback' in window) requestIdleCallback(registerSw, { timeout: 1000 }); else setTimeout(registerSw, 250);
    });
  }
}
const PENDING_APP_CLAIM_KEY = 'staffmor.pendingAppClaim';
function captureClaimAppHash() {
  const m = /^#claim-app=(.+)$/.exec(location.hash || '');
  if (!m) return false;
  let decoded = '';
  try { decoded = decodeURIComponent(m[1]).trim(); } catch { decoded = ''; }
  if (decoded && /^https?:\/\/.+\/handoff\/ho_[0-9a-f]{48}\/?$/i.test(decoded)) {
    try { localStorage.setItem(PENDING_APP_CLAIM_KEY, decoded); } catch {}
  }
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}
let pendingClaimInFlight = false;
async function maybeResumePendingAppClaim() {
  if (pendingClaimInFlight || S.owner !== true || !S.org?.org?.id || S.conn !== 'ok') return;
  let pending = '';
  try { pending = String(localStorage.getItem(PENDING_APP_CLAIM_KEY) || '').trim(); } catch { return; }
  if (!pending) return;
  const tut = tutorialHere();
  if (tut && tut.tutorial && tut.tutorial.state === 'active') {
    if (!S.pendingClaimNoted) {
      S.pendingClaimNoted = true;
      toast('Finish connecting your coding app — your handed-off app is ready to claim right after.', { kind: 'info' });
    }
    return;
  }
  pendingClaimInFlight = true;
  try {
    const orgId = S.org.org.id;
    if (wpSide() !== 'personal') wpPreference()?.set('personal');
    let personalRoom = (S.org.channels || []).find((c) => c.kind === 'room' && !c.conversation && !c.staffmor && c.domain === 'personal') || null;
    if (!personalRoom) {
      const made = await api('POST', '/api/orgs/' + encodeURIComponent(orgId) + '/personal-room', { intent: 'create-personal-room' });
      const snap = await api('GET', '/api/orgs/' + encodeURIComponent(orgId));
      if (S.org?.org?.id !== orgId) return;
      S.org = snap;
      personalRoom = (S.org.channels || []).find((c) => c.id === made?.channelId || (c.kind === 'room' && !c.conversation && !c.staffmor && c.domain === 'personal')) || null;
    }
    if (!personalRoom) return;
    const f = roomFilterFor(personalRoom.id);
    if (f.kind !== 'foryou' || f.mine) Object.assign(f, { kind: 'foryou', mine: false });
    if (S.route.view !== 'channel' || S.route.channelId !== personalRoom.id) {
      go(chatHref(personalRoom.id));
      return;
    }
    if (!personalHubUI) {
      render();
    }
    if (!personalHubUI) {
      setTimeout(() => { void maybeResumePendingAppClaim(); }, 180);
      return;
    }
    try { localStorage.removeItem(PENDING_APP_CLAIM_KEY); } catch {}
    S.pendingClaimNoted = false;
    if (typeof personalHubUI.openAppsClaim === 'function') personalHubUI.openAppsClaim(pending);
  } catch (err) {
    toast(err?.message || 'Could not open handoff claim window', { kind: 'concern' });
  } finally {
    pendingClaimInFlight = false;
  }
}

async function signInFromLink() {
  const m = /^#owner=([0-9a-z]{1,12}\.[0-9a-f]{40})(?:&next=(.+))?$/.exec(location.hash);
  if (!m) return;
  let nextHash = '';
  if (m[2]) { try { nextHash = decodeURIComponent(m[2]); } catch {} }
  history.replaceState(null, '', location.pathname + location.search + (nextHash && nextHash.startsWith('#') ? nextHash : ''));
  try {
    S.owner = (await api('POST', '/api/owner/session', { code: m[1] })).owner;
  } catch (e) {
    S.owner = false;
    S.ownerProblem = e.code === 'OFFLINE' ? null : e.message;
  }
}
window.addEventListener('hashchange', route);
setInterval(() => {
  if (!document.hidden) recheckOffice();
}, 15000);
document.addEventListener('visibilitychange', wake);
window.addEventListener('online', wake);
for (const change of ['online', 'offline']) window.addEventListener(change, () => { if (REMOTE_PAGE && S.conn === 'down') render(); });
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    wake();
    if (live) { live.close(); live = null; liveFor = null; }
    liveListen();
    void poll({ parallel: true });
  }
});
drawerMotion=createLocalDrawerMotion({
  app:$app,getScope:()=>officeTag()+'|'+String(S.org?.org.id)+'|'+String(ownerMemberId())+'|'+location.hash,
  isPhone:()=>menuQuery.matches,isOpen:()=>S.menuOpen,commit:open=>{S.menuOpen=open;},
  blocked:()=>Boolean(S.guideOpen||S.contextOpen||homePairDialog||threadBackMotion?.previewing||S.conn!=='ok'),
  onPreview:active=>{if(active)cancelAllDwell();else if(drawerRenderPending){drawerRenderPending=false;queueMicrotask(render);}},
});
threadBackMotion = createLocalThreadBack({
  app:$app,getScope:()=>officeTag()+'|'+String(S.org?.org.id)+'|'+String(ownerMemberId())+'|'+location.hash,
  enabled:()=>menuQuery.matches&&Boolean(S.route.threadId)&&!threadWide,
  blocked:()=>Boolean(S.guideOpen||S.contextOpen||S.menuOpen||drawerMotion?.previewing||homePairDialog||S.conn!=='ok'),
  restoreParent:()=>{
    const back=navigationEntry?.threadReturn,parent=back?.entryId&&navigationPlaces.get(back.entryId);
    const saved=parent?.scope===navigationEntry?.scope?parent.feed:S.route.parentFeed;
    const feed=document.querySelector('#workspace-reading .conversation .feed');
    if(feed&&saved)restoreAnchoredScroll(feed,saved);
  },
  commit:closeThread,
  changed:()=>{if(threadBackRenderPending){threadBackRenderPending=false;queueMicrotask(render);}},
});
function releaseControlPress(flush=true){
  if(controlPressTimer){clearTimeout(controlPressTimer);controlPressTimer=null;}
  controlPressActive=false;controlPressOrigin=null;
  if(flush&&controlRenderPending){controlRenderPending=false;setTimeout(()=>{if(!controlPressActive)render();},0);}
}
function beginControlPress(e){
  const el=e.target?.closest?.('button,a[href],summary,label,[role="button"],[role="tab"]');
  if(!el||!$app.contains(el)||el.disabled||el.getAttribute('aria-disabled')==='true')return;
  const pt=e.touches?.[0]||e;
  controlPressOrigin=typeof pt.clientX==='number'?{x:pt.clientX,y:pt.clientY}:null;
  controlPressActive=true;
  if(controlPressTimer)clearTimeout(controlPressTimer);
  controlPressTimer=setTimeout(()=>releaseControlPress(true),900);
}
function moveControlPress(e){
  if(!controlPressActive||!controlPressOrigin)return;
  const pt=e.touches?.[0]||e;
  if(typeof pt.clientX==='number'&&Math.hypot(pt.clientX-controlPressOrigin.x,pt.clientY-controlPressOrigin.y)>12)releaseControlPress(true);
}
function endControlPress(){
  if(!controlPressActive)return;
  if(controlPressTimer)clearTimeout(controlPressTimer);
  controlPressTimer=setTimeout(()=>releaseControlPress(true),220);
}
document.addEventListener('touchstart',beginControlPress,{capture:true,passive:true});
document.addEventListener('pointerdown',beginControlPress,{capture:true,passive:true});
document.addEventListener('touchmove',moveControlPress,{capture:true,passive:true});
document.addEventListener('pointermove',moveControlPress,{capture:true,passive:true});
document.addEventListener('touchend',endControlPress,{capture:true,passive:true});
document.addEventListener('pointerup',endControlPress,{capture:true,passive:true});
for(const ev of ['touchcancel','pointercancel','keydown'])document.addEventListener(ev,()=>releaseControlPress(true),{capture:true,passive:true});
document.addEventListener('click',()=>{
  const pending=controlRenderPending;
  if(controlPressTimer){clearTimeout(controlPressTimer);controlPressTimer=null;}
  controlPressActive=false;controlPressOrigin=null;
  if(pending)setTimeout(()=>{if(controlRenderPending&&!controlPressActive){controlRenderPending=false;render();}},0);
},false);
window.addEventListener('hashchange',()=>releaseControlPress(false));
const cornerPresenter=createStaffmorCornerDM({h,avatar:AVATAR});
const cornerInvocation=createStaffmorInvocation({h,avatar:AVATAR});
const cornerFeedback=createStaffmorInvocationFeedback();
const cornerContext=()=>({scope:officeTag()+'|'+String(S.org?.org.id)+'|'+String(ownerMemberId())+'|'+String(S.owner===true),destination:JSON.stringify([S.route.view,S.route.channelId||null,S.route.threadId||null,S.route.slot||null,answeringItem()?.id||null])});
function cornerAbout(){return S.route.view==='channel'?{channelId:S.route.channelId,...(S.route.threadId?{messageId:S.route.threadId}:{})}:{view:['devices','settings','inbox','team'].includes(S.route.view)?S.route.view:'overview'};}
function cornerSummary(){
 const scope=cornerContext().scope;
 if(!cornerSummaries.has(scope)){
  const key='staffmor-corner-summary:'+scope;
  cornerSummaries.set(scope,createLocalSummaryAction({orgId:S.org.org.id,memberId:ownerMemberId(),read:()=>local.get(key),write:value=>local.set(key,value),makeId:newKey,
   api:(kind,body)=>api('POST',orgPath()+'/staffmor-summary'+(kind==='status'?'/status':''),body)}));
 }
 return cornerSummaries.get(scope);
}
async function requestCornerSummary(){
 if(!corner?.state.open||!corner.state.channel||S.owner===false)return;
 const action=cornerSummary(),about=cornerAbout();
 const promise=action.request(about);corner.refresh();
 try{await promise;await refreshCornerData();}catch{ }
 corner.refresh();
}
let cornerDataBusy=false;
async function refreshCornerData(){
 if(cornerDataBusy||!corner?.state.open||!corner.state.channel)return;
 const channel=corner.state.channel,scope=cornerContext().scope;cornerDataBusy=true;
 try{
  const page=await api('GET',orgPath()+'/channels/'+encodeURIComponent(channel.id)+'/messages?limit=50&latest=1');
  if(cornerContext().scope!==scope)return;
  setMessages(channel.id,page.messages,{coverage:page.coverage});pruneOutbox(channel.id,page.messages);cornerReads.bind(scope,channel.id,page);
  if(cornerContext().scope!==scope)return;
  const action=cornerSummary();if(action.record?.status&&!action.busy)await action.status().catch(()=>{});
  corner.state.error=null;corner.refresh();
 }catch(e){if(cornerContext().scope===scope){corner.state.error=e.message;corner.refresh();}}
 finally{cornerDataBusy=false;}
}
const cornerReads=createLocalCornerReads({memberId:ownerMemberId,
 active:key=>Boolean(corner?.state.open&&corner.state.channel&&key===cornerContext().scope+'|'+corner.state.channel.id),
 send:(channelId,seq)=>api('POST',orgPath()+'/channels/'+encodeURIComponent(channelId)+'/read',{seq}),
 onReceipt:(receipt,rows)=>{
  for(const row of notificationRows(S.chats).filter(row=>row.channelId===receipt.channelId)){
   const latest=Math.max(row.throughSeq||0,row.lastSeq||row.last?.seq||0,...(S.messages.get(receipt.channelId)||rows).map(m=>m.seq||0));
   if(latest<=receipt.observedThroughSeq){row.unread=receipt.unread;row.lastReadSeq=receipt.lastReadSeq;row.firstUnread=receipt.firstUnread;row.throughSeq=receipt.observedThroughSeq;}
  }
  render();
 }});
let cornerReadFrame=false;
function queueCornerRead(retry=false){
 if(cornerReadFrame)return;cornerReadFrame=true;
 requestAnimationFrame(async()=>{cornerReadFrame=false;
  if(!corner?.state.open||document.hidden||S.menuOpen||S.guideOpen||document.querySelector('dialog[open]'))return;
  const feed=document.querySelector('#staffmor-corner .office-assistant-feed');if(!feed)return;
  const box=feed.getBoundingClientRect(),seqs=[];
  for(const row of feed.querySelectorAll('.msg[data-seq]'))if(displayedRow(row.getBoundingClientRect(),box,box))seqs.push(Number(row.dataset.seq));
  cornerReads.present(seqs);const before=cornerReads.error;await cornerReads.read({retry});if(before!==cornerReads.error)corner.refresh();
 });
}
function cornerMedia(channel,key,a){
 const identity=mediaIdentity(S.org.org.id,channel.id,a.uploadId),file=mediaFiles.get(identity);
 const expired=a.expiresAt&&Date.parse(a.expiresAt)<=Date.now(),state=expired?'expired':a.state==='ready'?'ready':a.state==='failed'?'failed':'uploading';
 const src=state==='ready'?mediaPreviewURL(S.org.org.id,channel.id,a):null;
 return cornerPresenter.attachment({id:a.uploadId,name:a.name,kind:a.kind||'image',state,progress:state==='uploading'&&Number.isFinite(a.next)&&a.size?a.next/a.size*100:null,error:a.error,
  preview:!expired&&src?h('img',{src,alt:a.name}):null,onCancel:()=>removeDraftImage(channel.id,key,a.uploadId),onRemove:()=>removeDraftImage(channel.id,key,a.uploadId),
  onRetry:state==='failed'?()=>file?startDraftImage(S.org.org.id,channel.id,key,draftFor(key),file,a):chooseDraftImage(channel.id,key,a):null});
}
function cornerReply(message){
 if(!corner.state.channel||message.channelId!==corner.state.channel.id)return;
 const draft=draftFor(corner.state.channel.id);draft.replyTo=message.id;saveDrafts();corner.focus(true);render();
}
function cornerMessageBody(message){
 const text=String(message.text||''),nodes=[],pattern=/\[([^\]\n]{1,240})\]\(([^\s)]+)\)/g;
 const pushCornerProse=chunk=>{
  let at=0;
  for(const match of chunk.matchAll(pattern)){
   nodes.push(chunk.slice(at,match.index));let target;
   try{
    const url=new URL(match[2],location.origin),parts=url.hash.match(/^#\/org\/([^/]+)\/channel\/([^/]+)(?:\/([^/]+))?$/);
    if(url.origin===location.origin&&url.pathname==='/'&&parts&&parts[1]===S.org.org.id&&channelById(parts[2]))target=chatHref(parts[2],parts[3]||null);
   }catch{}
   nodes.push(target?h('a',{href:target,onclick:e=>{e.preventDefault();if(corner.navigate(()=>go(target)))go(target);}},match[1]):match[0]);at=match.index+match[0].length;
  }
  if(at<chunk.length)nodes.push(chunk.slice(at));
 };
 const segments=splitCodeFences(text);
 for(let si=0;si<segments.length;si++){
  const seg=segments[si];
  if(seg.type==='fence'){nodes.push(renderCodeBlock(h,seg.code,{lang:seg.lang,inlineParent:true}));continue;}
  let chunk=seg.text;
  if(si>0&&segments[si-1].type==='fence')chunk=chunk.replace(/^\n/,'');
  if(si+1<segments.length&&segments[si+1].type==='fence')chunk=chunk.replace(/\n$/,'');
  if(!chunk)continue;
  for(const part of splitInlineCodeSpans(chunk)){
   if(part.type==='code')nodes.push(h('code',{class:'of-inline-code'},part.code));
   else pushCornerProse(part.text);
  }
 }
 return nodes;
}
function drawCornerFeed(state){
 queueCornerRead();
 const channel=state.channel,feed=channel?conversationRows(S.messages.get(channel.id)||[],true):[],byId=new Map(feed.map(m=>[m.id,m]));
 const posted=new Set(feed.map(m=>m.clientId)),pending=channel?outboxOf(channel.id).filter(x=>x.state!=='confirmed'&&!posted.has(x.clientId)):[];
 const action=cornerSummary(),status=action.currentStatus;
 const labels={unverified:'Previous request. Current status is not yet checked.',waiting:'Request sent. Waiting for Staffmor.',working:'Staffmor is working on this request.',uncertain:'Delivery is not yet confirmed.',refused:'Staffmor could not accept this request.',complete:'Catch-up complete.',stale:'This catch-up is from an earlier context.'};
 const lastOwn=feed.findLast(m=>m.author==='owner'),working=lastOwn&&directWorking(lastOwn,channel.id);
 return h('section',{class:'office-assistant-feed',tabindex:0,'aria-label':'Staffmor conversation',onscroll:()=>queueCornerRead()},
  ...feed.map(m=>renderMessage(m,{conversation:true,direct:true,corner:true,receipt:m.author==='owner'?chatReceipt(m,true):null})),
  ...pending.map(x=>renderPending(channel,x,byId)),
  action.record&&!feed.some(m=>m.id===action.record.status?.messageId)?h('article',{class:'msg speaker-you','data-summary-client-id':action.record.clientId},h('div',{class:'message-main'},h('div',{class:'msg-head'},'You'),h('p',{class:'body'},'Summarize what I missed.'),h('p',{class:'office-dm-receipt'},action.busy?'Sending request…':'Original request not yet confirmed.'))):null,
  working&&directChat.replyProgress({show:true,key:working.messageId+':'+working.turnId,label:'Staffmor is working on your message',avatar:h('img',{class:'message-avatar',src:AVATAR,alt:''})}),
  state.loading?h('p',{role:'status'},'Opening your Staffmor conversation…'):null,
  state.error?h('div',{class:'office-assistant-recovery',role:'status'},state.error,h('button',{type:'button',class:'btn quiet',onclick:()=>refreshCornerData()},'Check again')):null,
  cornerReads.error?h('div',{class:'office-assistant-recovery',role:'status'},cornerReads.error,h('button',{type:'button',class:'btn quiet',onclick:()=>queueCornerRead(true)},'Try saving read position again')):null,
  status?h('div',{class:'office-assistant-recovery','data-summary-state':status.state},labels[status.state],status.asOf?h('p',{},'Context as of '+when(status.asOf)):null):null,
  action.error?h('div',{class:'office-assistant-recovery',role:'status'},action.error):null,
  cornerPresenter.summaryChoice({onSummarize:requestCornerSummary,disabled:action.busy,unavailable:S.owner===false||!channel}));
}
corner=createLocalCornerController({h,presenter:cornerPresenter,invocation:cornerInvocation,feedback:cornerFeedback,context:cornerContext,onClosed:args=>ownerWorkspace.finishStaffmor(args),
 resolve:async()=>{
  if(S.owner===false)throw new Error('Open your owner window to use your private Staffmor chat.');
  const scope=cornerContext().scope,out=await api('POST',orgPath()+'/directs',{});
  if(scope!==cornerContext().scope)throw new Error('This office changed. Open its current chat.');
  const c=out.channel;if(!c||c.kind!=='direct'||!c.staffmor)throw new Error('Your private Staffmor conversation could not be verified.');
  if(!channelById(c.id))S.org.channels.push(c);return c;
 },load:()=>refreshCornerData(),drawFeed:drawCornerFeed,drawPrivate:channel=>renderComposer(channel,{corner:true}),drawMain:renderConsole,decorateMain:()=>{ },media:mediaView,fit:()=>{fitInput();watchConsole();},save:saveDrafts});

const intentWarmAt=new Map(),intentWarmInflight=new Set();
let intentTimer=null,intentTargetKey=null;
function warmChannelNow(channelId){
  if(!channelId||!S.org||S.owner!==true||S.conn!=='ok'||S.route?.channelId===channelId)return;
  if(!channelById(channelId))return;
  const orgId=S.org.org.id,k=orgId+':'+channelId,now=Date.now();
  if(intentWarmInflight.has(k)||(now-(intentWarmAt.get(k)||0))<15000)return;
  intentWarmInflight.add(k);
  intentWarmAt.set(k,now);
  while(intentWarmAt.size>48)intentWarmAt.delete(intentWarmAt.keys().next().value);
  void api('GET',messagesQuery(channelId)).then(data=>{
    if(S.org?.org.id!==orgId||!data||!Array.isArray(data.messages))return;
    setMessages(channelId,data.messages,{coverage:data.coverage});
    acceptHistoryPage(channelId,data,{});
  }).catch(()=>{intentWarmAt.delete(k);}).finally(()=>{intentWarmInflight.delete(k);});
}
function warmPanelNow(panel){
  if(!panel||!S.org||S.owner!==true||S.conn!=='ok')return;
  const k='panel:'+S.org.org.id+':'+panel,now=Date.now();
  if((now-(intentWarmAt.get(k)||0))<15000)return;
  intentWarmAt.set(k,now);
  try{
    if(panel==='papercuts')void readPapercutsView();
    else if(panel==='usage')void readTeamUsage();
    else if(panel==='clis')void readClis();
    else if(panel==='skills'){const ctrl=nativeSkills();if(ctrl&&(!ctrl.view?.entries?.length||ctrl.view.state==='unknown'))void ctrl.refresh();}
  }catch{}
}
function extractWarmTarget(el){
  const host=el?.closest?.('[data-warm-channel],[data-warm-panel],a[href*="/channel/chan_"]');
  if(!host||!$app.contains(host))return null;
  const ch=host.dataset?.warmChannel||((host.getAttribute?.('href')||'').match(/\/channel\/(chan_[a-z0-9]+)/i)||[])[1]||null;
  if(ch)return {kind:'channel',id:ch,key:'c:'+ch};
  const panel=host.dataset?.warmPanel||null;
  if(panel)return {kind:'panel',id:panel,key:'p:'+panel};
  return null;
}
function scheduleIntentWarm(el,immediate){
  const t=extractWarmTarget(el);
  if(!t)return;
  if(immediate){
    if(intentTimer){clearTimeout(intentTimer);intentTimer=null;intentTargetKey=null;}
    if(t.kind==='channel')warmChannelNow(t.id); else warmPanelNow(t.id);
    return;
  }
  if(intentTargetKey===t.key&&intentTimer)return;
  if(intentTimer)clearTimeout(intentTimer);
  intentTargetKey=t.key;
  intentTimer=setTimeout(()=>{intentTimer=null;intentTargetKey=null;if(t.kind==='channel')warmChannelNow(t.id);else warmPanelNow(t.id);},50);
}
document.addEventListener('pointerover',e=>{if(e.pointerType!=='touch')scheduleIntentWarm(e.target,false);},{passive:true});
document.addEventListener('pointerout',e=>{if(intentTimer&&extractWarmTarget(e.target)?.key===intentTargetKey){clearTimeout(intentTimer);intentTimer=null;intentTargetKey=null;}},{passive:true});
document.addEventListener('focusin',e=>{scheduleIntentWarm(e.target,false);},{passive:true});
document.addEventListener('pointerdown',e=>{scheduleIntentWarm(e.target,true);},{capture:true,passive:true});

document.addEventListener('pointerdown',e=>{if(corner.state.open&&e.target.closest('#workspace-reading'))corner.focus(false,{restoreFocus:false});});
document.addEventListener('focusin',e=>{if(corner.state.open&&e.target.closest('#workspace-reading'))corner.focus(false,{restoreFocus:false});});
trackViewport();
route();
announceUpdate();

function taskTimeline(context,label){
 agentTimeline??=createAgentTimeline({read:(c,after,orgId)=>api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/agent-streams?'+new URLSearchParams(c.history?{history:'1',filter:c.filter||'all',...(c.agentId?{agentId:c.agentId}:{}),...(c.dateFrom?{dateFrom:c.dateFrom}:{}),...(c.dateTo?{dateTo:c.dateTo}:{})}:{channel:c.channelId,...(c.taskId?{task:c.taskId}:{})})+'&after='+after),steer:r=>api('POST',orgPath()+'/agent-streams/steer',r),getDraft:()=>document.querySelector('.office-console-dock .office-composer-input')?.value||document.querySelector('#composer-text')?.value||''});
 return agentTimeline.panel(context,{label,orgId:S.org.org.id});
}

export function renderTaskTimeline({orgId,taskId,channelId,onClose}){if(orgId!==S.org?.org?.id)return h('p',{},'This original office is unavailable.');const node=taskTimeline({channelId,taskId},'Progress task details');node.open=true;return node;}
export function renderHistory({orgId,actors,openSource}){
 officeHistoryHost??=createOfficeHistoryHost({current:()=>({orgId:S.org?.org.id,scopeKey:JSON.stringify([officeTag(),S.org?.org.id,ownerMemberId(),S.owner]),allowed:S.owner===true}),
  read:({orgId,query,...page})=>api('GET','/api/orgs/'+encodeURIComponent(orgId)+'/history-page?'+new URLSearchParams({...query,...page}))});
 const people=[...(S.org?.members||[]).filter(m=>m.state==='active').map(m=>({id:m.id,name:m.name||'Office member'})),...(actors||[])];
 const groups=(S.org?.channels||[]).filter(c=>c.kind==='group'||c.conversation===true&&Array.isArray(c.seatIds)&&c.seatIds.length>1).map(c=>({id:c.id,name:c.name}));
 const tasks=[...new Map([...(S.overview?.needsOwner||[]),...(S.overview?.inProgress||[]),...(S.overview?.results||[])].filter(t=>t?.id).map(t=>[t.id,{id:t.id,name:String(t.title||t.task||'Task').replace(/\s+/g,' ').trim().slice(0,110)}])).values()];
 const node=officeHistoryHost.render({orgId,actors,people,groups,tasks,openSource}),notes=agentNotesSection();
 return notes?h('div',{class:'tp-history'},notes,node):node;
}


