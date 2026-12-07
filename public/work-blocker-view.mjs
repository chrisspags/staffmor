const STATES = new Set(['blocked', 'checking', 'held', 'resolved', 'superseded']);
const MESSAGE = /^msg_[A-Za-z0-9_-]+$/;
const CHANNEL = /^chan_[A-Za-z0-9_-]+$/;
const text = value => typeof value === 'string' ? value : '';
const bounded = (value, limit = 280) => {
  if (value.length <= limit) return value;
  const prefix = value.slice(0, limit - 1), end = prefix.lastIndexOf(' ');
  return prefix.slice(0, end > limit * .65 ? end : prefix.length) + '…';
};
const receipt = value => !!value && MESSAGE.test(value.id || '');
const stamp = value => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}).format(date)
    : null;
};

export function blockerPresentation(blocker) {
  const b = blocker;
  const valid = b?.version === 1 && STATES.has(b.state)
    && MESSAGE.test(b.requestId || '') && MESSAGE.test(b.itemId || '')
    && MESSAGE.test(b.taskId || '') && CHANNEL.test(b.conversationId || '')
    && text(b.reason).trim() && text(b.reason).length <= 1000
    && text(b.ownerAction).trim() && text(b.ownerAction).length <= 600;
  if (!valid) return {state:'unavailable', label:'Details unavailable', note:'The current blocker could not be verified. Keep this task blocked and review it with Staffmor.', canRecord:false};
  const who = text(b.assignee?.name).trim() || 'Assigned worker';
  if (b.state === 'resolved' && !receipt(b.recovery))
    return {state:'unavailable', label:'Recovery unverified', note:'A verified recovery record is unavailable. This view cannot confirm that the task can continue.', canRecord:false};
  if (b.state === 'checking' && !receipt(b.ownerActionRecorded))
    return {state:'unavailable', label:'Action unverified', note:'The action record could not be verified. Keep this task blocked and review it with Staffmor.', canRecord:false};
  if (b.state === 'resolved') return {state:'resolved', label:'Recovery verified', note:who + ' verified the recovery. This does not mark the task complete.', canRecord:false};
  if (b.state === 'checking') return {state:'checking', label:'Checking', note:'Your action is recorded. ' + who + ' must verify that this original task can continue.', canRecord:false};
  if (b.state === 'held') return {state:'held', label:'On hold', note:b.decision?.decision === 'deny' ? 'The request was declined. The blocked action will not run.' : 'This task is on hold. No recovery has been verified.', canRecord:false};
  if (b.state === 'superseded') return {state:'superseded', label:'Request changed', note:'This earlier request is no longer actionable. Review the current task with Staffmor.', canRecord:false};
  let note = 'Approved; waiting for the agent to pick it up and confirm the issue is cleared.';
  if (b.decision?.handoffError) note = 'Your decision is recorded, but its conversation handoff is unavailable. This task remains blocked.';
  else if (b.decision?.authorityActive === false) note = 'Your current office access does not allow this action. This task remains blocked.';
  else if (b.decision?.decision === 'chat') note = 'Discuss the next step with Staffmor. No recovery action has been confirmed.';
  else if (b.canRecordAction === true) note = 'If you have taken the action below, record it here. ' + who + ' must then verify recovery.';
  return {state:'blocked', label:'Blocked', note, canRecord:b.canRecordAction === true};
}

export function renderWorkBlocker({h, blocker, onRecordAction, onOpenTask, onOpenConversation, busy=false, error='', compact=false}) {
  const b = blocker, p = blockerPresentation(b);
  const id = 'work-blocker-' + (MESSAGE.test(b?.requestId || '') ? b.requestId : 'unavailable');
  const button = (label, onclick, attrs={}) => h('button', {type:'button', class:'btn wb-link', ...attrs, onclick}, label);
  const links = [];
  if (MESSAGE.test(b?.taskId || '') && typeof onOpenTask === 'function')
    links.push(button('View task', () => onOpenTask(b.taskId, b), {'aria-label':'View original task'}));
  if (CHANNEL.test(b?.conversationId || '') && typeof onOpenConversation === 'function')
    links.push(button('Open conversation', () => onOpenConversation(b.conversationId, b), {'aria-label':'Open original task conversation'}));
  const reason = text(b?.reason), excerpt = compact ? bounded(reason) : reason;
  const record = [];
  if (b?.decision?.eventId && MESSAGE.test(b.decision.eventId)) {
    const decisionLabel = {approve:'Request approved', deny:'Request declined', chat:'Conversation requested'}[b.decision.decision] || 'Decision recorded';
    record.push(h('li', {}, h('span', {}, decisionLabel), stamp(b.decision.at) && h('time', {datetime:b.decision.at}, stamp(b.decision.at))));
  }
  if (receipt(b?.ownerActionRecorded)) record.push(h('li', {}, h('span', {}, 'Your action recorded'), stamp(b.ownerActionRecorded.at) && h('time', {datetime:b.ownerActionRecorded.at}, stamp(b.ownerActionRecorded.at))));
  if (receipt(b?.recovery)) record.push(h('li', {}, h('span', {}, 'Original worker verified recovery'), stamp(b.recovery.at) && h('time', {datetime:b.recovery.at}, stamp(b.recovery.at))));
  const unavailable = p.state === 'unavailable';
  const actionButton = p.canRecord && typeof onRecordAction === 'function'
    ? button(busy ? 'Recording your action…' : 'Confirm action completed', () => onRecordAction(b), {
        class:'btn primary wb-record-action', disabled:busy, 'aria-describedby':id + '-state-note'
      }) : null;
  return h('section', {
    class:'work-blocker' + (compact ? ' work-blocker-compact' : ''),
    'data-blocker-state':p.state, 'data-blocker-request':b?.requestId || '',
    'data-blocker-task':b?.taskId || '', 'data-blocker-conversation':b?.conversationId || '',
    'aria-labelledby':id + '-heading', 'aria-busy':String(!!busy)
  },
    h('header', {class:'wb-heading'},
      h('h3', {id:id + '-heading', class:'wb-status'}, p.label),
      text(b?.assignee?.name) ? h('span', {class:'wb-assignee'}, text(b.assignee.name)) : null
    ),
    !unavailable ? h('p', {class:'wb-reason'}, excerpt) : null,
    h('p', {id:id + '-state-note', class:'wb-state-note', role:'status'}, p.note),
    !unavailable && !['resolved', 'superseded'].includes(p.state) ? h('div', {class:'wb-owner-action'},
      h('h4', {}, b.actionKind === 'original-native-app' ? 'In the original app' : 'What you can do'),
      h('p', {}, text(b.ownerAction)),
      text(b.limitation) ? h('p', {class:'wb-limitation'}, text(b.limitation)) : null
    ) : null,
    actionButton ? h('div', {class:'wb-confirm'}, actionButton, h('p', {}, 'Records your action only. It does not grant permission or confirm recovery.')) : null,
    text(error) ? h('p', {class:'wb-error', role:'alert'}, text(error)) : null,
    (reason !== excerpt || record.length || receipt(b?.recovery)) ? h('details', {class:'wb-details'},
      h('summary', {}, 'Reason and record'),
      reason !== excerpt ? h('p', {class:'wb-full-reason'}, reason) : null,
      receipt(b?.recovery) && text(b.recovery.detail) ? h('p', {class:'wb-recovery-detail'}, text(b.recovery.detail)) : null,
      record.length ? h('ol', {class:'wb-record'}, record) : null
    ) : null,
    links.length ? h('nav', {class:'wb-links', 'aria-label':'Original task and conversation'}, links) : null
  );
}

export function blockerActionFeedback({blocker,jobs=null,busy=false,error=''}) {
 const recovered=blocker?.state==='resolved'&&receipt(blocker.recovery)&&receipt(blocker.ownerActionRecorded);
 if(recovered||blocker?.state==='superseded')return {busy:false,error:'',clearStaleError:true};
 const scoped=Array.isArray(jobs)?jobs.filter(j=>j.payload?.type==='blocker-action'&&j.payload.requestId===blocker?.requestId&&j.payload.revision===blocker?.revision):null;
 const latest=scoped?.at(-1);
 const checking=blocker?.state==='checking'&&receipt(blocker.ownerActionRecorded);
 if(latest?.status==='applied'&&checking)return {busy:false,error:'',clearStaleError:true};
 return {busy:latest?!['applied','rejected'].includes(latest.status):busy,
  error:error||(latest?.status==='rejected'?'The action was refused. Review the current original request; your draft is kept.':''),clearStaleError:false};
}
