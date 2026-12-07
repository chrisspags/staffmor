const id=(x,p)=>typeof x==='string'&&new RegExp('^'+p+'_[a-z2-7]{20}$').test(x);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const text=(x,n)=>typeof x==='string'&&x.length>0&&x.length<=n;
const bad=()=>{throw Error('The original blocker recovery receipt could not be verified.');};
export function checkedWorkBlocker(x,{requestId,itemId,conversationId,revision,channels}={}){
 if(!plain(x)||x.version!==1||!id(x.requestId,'msg')||!id(x.itemId,'msg')||!id(x.taskId,'msg')||!id(x.conversationId,'chan')
  ||!Number.isSafeInteger(x.revision)||x.revision<1||!(/^[a-z][a-z0-9-]{0,63}$/).test(x.code)
  ||!['owner-decision','provide-context','original-native-app','office-connection','unsupported'].includes(x.actionKind)
  ||!text(x.reason,1000)||!text(x.ownerAction,600)||!(x.limitation===null||text(x.limitation,600))
  ||!['blocked','checking','held','resolved','superseded'].includes(x.state)||!date(x.createdAt)||!date(x.updatedAt)
  ||typeof x.canRecordAction!=='boolean'||typeof x.resumeAllowed!=='boolean'
  ||!plain(x.assignee)||!text(x.assignee.name,120)||typeof x.assignee.staffmor!=='boolean'||!(x.assignee.staffmor?x.assignee.seatId===null:id(x.assignee.seatId,'seat'))
  ||requestId&&x.requestId!==requestId||itemId&&x.itemId!==itemId||conversationId&&x.conversationId!==conversationId||revision&&x.revision!==revision||channels&&!channels.has(x.conversationId))bad();
 if(x.decision!==null&&(!plain(x.decision)||!['approve','deny','chat'].includes(x.decision.decision)||!id(x.decision.eventId,'msg')||!date(x.decision.at)||typeof x.decision.authorityActive!=='boolean'||!(x.decision.handoffError===null||text(x.decision.handoffError,200))))bad();
 const receipt=r=>plain(r)&&id(r.id,'msg')&&date(r.at);
 if(x.ownerActionRecorded!==null&&!receipt(x.ownerActionRecorded)||x.recovery!==null&&(!receipt(x.recovery)||!text(x.recovery.detail,600)))bad();
 if(x.state==='checking'&&!x.ownerActionRecorded||x.state==='resolved'&&(!x.ownerActionRecorded||!x.recovery)||x.canRecordAction&&(x.state!=='blocked'||x.decision?.decision!=='approve'||!x.decision.authorityActive||x.decision.handoffError)||x.resumeAllowed&&(x.state!=='resolved'||!x.recovery||x.decision?.decision!=='approve'||!x.decision.authorityActive))bad();
 return structuredClone(x);
}
export function unresolvedWorkBlocker(x){return !!x&&!['resolved','superseded'].includes(x.state);}
