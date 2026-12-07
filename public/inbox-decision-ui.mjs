import {checkedWorkBlocker} from './work-blocker-contract.mjs';
const id=(x,p)=>typeof x==='string'&&new RegExp('^'+p+'_[a-z2-7]{20}$').test(x);
export function checkedDecision(x,{itemId,requestId,decision,channelId}={}){
 if(!x||x.version!==1||!id(x.itemId,'msg')||!id(x.requestId,'msg')||!id(x.eventId,'msg')||!id(x.sourceChannelId,'chan')||!(x.channelId===null||id(x.channelId,'chan'))
  ||!['approve','deny','chat'].includes(x.decision)||!Number.isFinite(Date.parse(x.at))||typeof x.title!=='string'||x.title.length>200||typeof x.question!=='string'||x.question.length>1000
  ||!['handoff-unavailable','queued','delivered','picked-up','working','replied','declined','uncertain'].includes(x.state)||typeof x.connected!=='boolean'||typeof x.canRetry!=='boolean'||typeof x.fallback!=='boolean'
  ||!x.recipient||typeof x.recipient.name!=='string'||x.recipient.name.length>120||typeof x.recipient.staffmor!=='boolean'||!(x.recipient.staffmor?x.recipient.seatId===null:id(x.recipient.seatId,'seat'))
  ||!(x.workItemId===null||id(x.workItemId,'msg'))||(x.decision!=='approve'&&x.workItemId!==null)
  ||itemId&&x.itemId!==itemId||requestId&&x.requestId!==requestId||decision&&x.decision!==decision||channelId&&x.channelId!==channelId)throw Error('The original decision receipt could not be verified.');
 if(x.blocker!=null)checkedWorkBlocker(x.blocker,{itemId:x.itemId,requestId:x.requestId,conversationId:x.sourceChannelId});
 return structuredClone(x);
}
export function decisionPrompt(x){if(x.blocker&&x.blocker.state!=='resolved'&&x.decision==='approve')return 'Approved. Waiting for the assigned agent to pick it up and confirm.';return x.decision==='approve'?'Approved. The agent can continue with this request.':x.decision==='deny'?'Declined. What would you like instead?':'Got it. Use the chatbox to continue when you are ready.';}
export function decisionStatus(x){if(x.blocker&&x.state!=='handoff-unavailable'&&x.blocker.state!=='resolved')return x.blocker.state==='checking'?'Checking recovery':({approve:'Approved; waiting for the agent to pick it up',deny:'Declined; work on hold',chat:'Discussion requested; work paused'})[x.decision];return ({'handoff-unavailable':'Saved; handoff unavailable. Retry below.',queued:x.connected?'Queued; waiting for pickup':'Queued; agent is offline',delivered:'Sent; waiting for agent pickup','picked-up':'Agent picked this up',working:'Working',replied:'Agent replied',declined:'Agent declined the handoff',uncertain:'Saved; check that the agent saw this.'})[x.state];}
const topicDisclosure=new Set();
export function decisionContext({h,receipt,originalHref,onReturn,onRetry}){
 const old=typeof document==='undefined'?null:document.querySelector('.owner-chat-context[data-owner-decision="'+receipt.eventId+'"] .owner-topic-details');
 const expanded=old?old.open:topicDisclosure.has(receipt.eventId);
 const title=receipt.title.trim(),short=title.length>100?title.slice(0,97).trimEnd()+'…':title;
 const label={approve:'Approved request',deny:'Declined request',chat:'Request discussion'}[receipt.decision];
 return h('aside',{class:'owner-chat-context',role:'note','data-owner-decision':receipt.eventId,'data-owner-request':receipt.requestId},
  h('div',{class:'owner-topic-heading'},h('span',{class:'owner-topic-eyebrow'},label),h('h3',{},short)),
  h('div',{class:'owner-topic-meta'},h('span',{role:'status'},receipt.recipient.name+' · '+decisionStatus(receipt)),
   h('details',{class:'owner-topic-details','data-disclosure':'decision-topic:'+receipt.eventId,open:expanded?'':null,ontoggle:e=>{if(!e.currentTarget.isConnected)return;if(e.currentTarget.open){topicDisclosure.add(receipt.eventId);if(topicDisclosure.size>64)topicDisclosure.delete(topicDisclosure.values().next().value);}else topicDisclosure.delete(receipt.eventId);}},h('summary',{},'Request details'),h('div',{class:'owner-topic-record'},h('h4',{},title),h('p',{},decisionPrompt(receipt)),receipt.question&&h('p',{class:'owner-topic-question'},receipt.question),h('a',{href:originalHref},'Original task/request'),
    h('div',{class:'owner-topic-actions'},onReturn?h('button',{type:'button',class:'btn quiet',onclick:onReturn},'Return to conversation draft'):null,receipt.canRetry&&onRetry?h('button',{type:'button',class:'btn quiet',onclick:onRetry},'Retry handoff'):null)))));
}
