export function retainTurnEvent(ledger, notification, at) {
  const p=notification.params||{}, turnId=p.turn?.id||p.turnId;
  const event=notification.method==='turn/started'?'UserPromptSubmit':
    notification.method==='turn/completed'?(p.turn?.status==='interrupted'?'Interrupt':'Stop'):
    notification.method==='staffmor/approval-unavailable'?'ApprovalUnavailable':
    notification.method==='thread/status/changed'&&p.status?.activeFlags?.includes('waitingOnApproval')?'ApprovalWait':null;
  if(!event || !p.threadId || !turnId) return false;
  const key=JSON.stringify([p.threadId,turnId]), prev=ledger[key];
  if(prev && (['Stop','Interrupt'].includes(prev.event) || prev.event===event || prev.at>at)) return false;
  const priorPending=[...(prev?.priorPending||[]),...(['ApprovalWait','ApprovalUnavailable'].includes(prev?.event)?[{threadId:prev.threadId,turnId:prev.turnId,event:prev.event,at:prev.at,reported:prev.reported}]:[])].slice(-2);
  ledger[key]={threadId:p.threadId,turnId,event,at,reported:[],...(priorPending.length?{priorPending}:{})};
  return true;
}

export function scopedTurnReports(ledger, deliveries) {
  const events = Object.values(ledger).flatMap(e => [...(e.priorPending || []), e]);
  if (!events.length) return [];

  // Group only this poll's confirmed starts. Separate keys avoid collisions and
  // keep receipt order inside a turn, even when threads reuse turn IDs.
  const starts = Object.values(deliveries).filter(d =>
    d.transport === 'codex-staffmor' && d.status === 'delivered' && d.outcome === 'started');
  const index = new Map();
  for (const [threadId, rows] of Map.groupBy(starts, d => d.turn?.threadId)) {
    index.set(threadId, Map.groupBy(rows, d => d.turn?.turnId));
  }

  const reports = [];
  for (const event of events) {
    const matches = index.get(event.threadId)?.get(event.turnId);
    if (!matches) continue;
    for (const { noticeId } of matches) {
      if (!event.reported.includes(noticeId)) reports.push({ event, noticeIds: [noticeId] });
    }
  }
  return reports;
}
