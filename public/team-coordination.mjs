import {currentPresence} from './communication-state.mjs';

export function checkedTeam(data, {orgId, memberId}) {
  if (!data || data.version !== 1 || data.orgId !== orgId || data.memberId !== memberId
      || !Array.isArray(data.whatNeedsYou?.pending) || data.whatNeedsYou.pendingCount !== data.whatNeedsYou.pending.length
      || !Array.isArray(data.resources?.resources) || !Array.isArray(data.agents)
      || !Array.isArray(data.work?.inProgress) || !Array.isArray(data.work?.needsOwner) || !Array.isArray(data.work?.results)
      || data.resources.resources.some(r=>!['mini-heavy-cpu','mini-browser'].includes(r.id)||!['free','held','needs-recovery'].includes(r.state)||!Array.isArray(r.waiters))) return null;
  return data;
}
export function originalInboxRequest(inbox, requestId) {
  return requestId && Array.isArray(inbox?.pending) ? inbox.pending.find(x => x.requestId === requestId) || null : null;
}
export function resourceLabel(resource, enforced) {
  if (resource.state === 'needs-recovery') return 'Needs verified cleanup';
  if (!enforced) return resource.holder ? 'Reservation recorded' : 'Availability not yet verified';
  return resource.state === 'held' ? 'In use' : resource.state === 'free' ? 'Available' : 'Not yet verified';
}
export function assignmentLabel(a) {
  if(a?.state==='delivered-awaiting-acceptance')return a.delivery?.kind==='queue' ? 'Queued; waiting for worker acceptance' : a.delivery?.kind==='inbox' ? 'Saved for agent; waiting for worker acceptance' : 'Reached agent; waiting for worker acceptance';
  return ({'assigned-awaiting-delivery':'Assigned; waiting for delivery',
    'delivery-uncertain':'Delivery is not confirmed','delivery-blocked':'Delivery needs recovery',
    'accepted-awaiting-resource-or-start':'Accepted; waiting for resources or verified start',
    'working-with-start-evidence':'Worker confirmed this task started',
    'blocked-with-next-actor':'Waiting on your answer','done-with-result':'Finished; original result recorded',
    'failed-with-reason':'Could not finish; original report recorded',
    'stale-unverified':'Current work is not verified','superseded-original-step':'Handed off to the next original step',
    'closed-without-result-receipt':'Closed; original result receipt is missing'})[a?.state] || 'Assignment is not verified';
}
export function teamFingerprint(data) {
  if (!data) return null;
  const {serverAsOf, resources, ...rest} = data;
  const {serverAsOf: resourceAsOf, ...resourceState} = resources;
  return JSON.stringify({...rest, resources: resourceState});
}

export function createTeamCoordination({h, guide, base, seatName, connection = () => 'connecting', now = Date.now}) {
  const source = item => base() + '/channel/' + encodeURIComponent(item.channelId) + '/' + encodeURIComponent(item.id);
  const requestLink = p => base() + '/inbox/' + encodeURIComponent(p.requestId);
  const attention = (data, compact = false) => h('section', {class:'panel team-attention', 'aria-label':'What needs you'},
    h('h2', null, 'What needs you ', h('span', {class:'count'}, data.whatNeedsYou.pendingCount)),
    data.whatNeedsYou.pending.length ? h('ul', {class:'work-list'}, data.whatNeedsYou.pending.slice(0, compact ? 2 : 5).map(p =>
      h('li', {class:'work-item', 'data-original-request':p.requestId}, h('strong', null, p.from), h('p', {class:'body'}, p.question),
        h('a', {class:'btn quiet', href:requestLink(p)}, 'Open this question'))))
      : h('p', {class:'hint'}, 'Nothing needs your answer right now.'),
    data.whatNeedsYou.pending.length > (compact ? 2 : 5) ? h('a', {class:'btn quiet', href:base()+'/inbox'}, 'Open Answer inbox') : null);
  const workList = (items, label) => h('section', {class:'panel'}, h('h2', null, label),
    items.length ? h('ul', {class:'work-list'}, items.map(item => h('li', {class:'work-item'},
      h('strong', null, item.assignee?.name || 'Your team'), h('p', {class:'body'}, item.task),
      h('p', {class:'hint'}, item.assignment ? assignmentLabel(item.assignment) : 'Reported state: '+item.state),
      item.lastReport?.text ? h('p', {class:'body'}, item.lastReport.text) : null,
      h('a', {class:'btn quiet', href:source(item)}, 'Open original work')))) : h('p', {class:'hint'}, 'No work is reported in this section.'));
  function resources(data) {
    const state = data.resources, enforced = state.mode === 'enforced' && state.enforced === true;
    return h('section', {class:'team-resources', 'aria-label':'Shared resources'},
      h('ul', {class:'work-list'}, state.resources.map((r,index) => h('li', {class:'work-item', 'data-resource-id':r.id},
        index===0 ? guide({surface:'assets',id:'team-resource-guide',show:true,title:r.name,copy:resourceLabel(r,enforced),details:null})
          : [h('h3', null, r.name), h('p', {class:'body'}, resourceLabel(r,enforced))],
        r.holder ? h('p', null, 'Held by ', r.holder.seatId ? seatName(r.holder.seatId) : 'an authorized worker',
          r.holder.scope ? ': '+r.holder.scope : '') : null,
        r.holder?.releaseCondition ? h('p', {class:'hint'}, 'Release after: '+r.holder.releaseCondition) : null,
        r.next ? h('p', {class:'hint'}, 'Next: '+seatName(r.next.seatId)+(r.next.scope ? ' · '+r.next.scope : '')) : null,
        h('details', {class:'team-resource-details'}, h('summary', null, 'Reservation details'),
          index===0 ? [h('p',{class:'hint'},enforced ? 'See who is using the Mini and what they are waiting for.' : 'Reservations are recorded here. Availability is not verified yet.'),
            h('p',{class:'hint'},'A missing heartbeat keeps a reservation held until cleanup is verified. Opening this view does not reserve or release anything.')] : null,
          h('p', {class:'hint'}, 'Updated '+new Date(r.updatedAt).toLocaleString()),
          r.leaseUntil ? h('p', {class:'hint'}, 'Heartbeat lease through '+new Date(r.leaseUntil).toLocaleString()+'. Expiry does not release running work.') : null,
          r.waiters.length ? h('ol', null, r.waiters.map(w => h('li', null,
            seatName(w.seatId), w.scope ? ': '+w.scope : '', !w.eligible ? ' · '+w.blockedReason : ' · Eligible after the current holder releases'))) : h('p', {class:'hint'}, 'No visible waiting requests.'))))));
  }
  function roster(data, verified = true) {
    return h('section', {class:'panel', 'aria-label':'Agent work and connection observations'}, h('h2', null, 'Your team'),
      h('ul', {class:'work-list'}, data.agents.map(a => {
        const current = currentPresence(a.observation,data.presence?.freshForMs,{connection:verified?connection():'unverified',version:data.presence?.version,now:now()});
        return h('li', {class:'work-item'}, h('h3', null, a.name), h('p', {class:'hint'}, a.job),
          h('p', {class:'comm-activity', 'data-state':current.state}, current.label),
          a.currentWork.length ? a.currentWork.map(item => h('p', null, h('a', {href:source(item)}, item.task)))
            : h('p', {class:'hint'}, 'No current work has been reported.'),
          current.observedAt ? h('details', null, h('summary', null, 'Observation'), h('p', {class:'hint'}, 'Observed '+new Date(current.observedAt).toLocaleString())) : null);
      })));
  }
  function render(data, section, {error = null, refresh = null} = {}) {
    return h('div', {class:'team-coordination'},
      h('nav', {class:'btn-row team-section-nav', 'aria-label':'Team sections'}, ['overview','work','resources','insights'].map(key =>
        h('a', {class:'btn'+(section===key?' primary':''), href:base()+'/team/'+key, 'aria-current':section===key?'page':null}, key[0].toUpperCase()+key.slice(1)))),
      error ? h('p', {class:'hint',role:'status'}, 'Couldn’t refresh Team. '+(data ? 'The last checked information is shown. ' : '')+error) : null,
      !data ? (error ? h('p', {class:'hint',role:'status'}, 'Current team and resource state is not verified.') : null)
        : section==='resources' ? resources(data)
        : section==='work' ? [workList(data.work.inProgress,'Current reported work'),workList(data.work.needsOwner,'Waiting on an answer'),workList(data.work.results,'Reported results')]
        : section==='insights' ? h('section', {class:'panel'}, h('h2',null,'Original work and results'), h('p',null,'Review the original reports to understand what changed.'), h('a',{class:'btn quiet',href:base()+'/team/work'},'Open work and results'))
        : [attention(data),roster(data,!error),h('a',{class:'btn',href:base()+'/team/resources'},'See shared resources')],
      null);
  }
  function home(data, error = null) {
    if (!data) return null;
    return h('section', {class:'panel team-home-summary'},
      error ? h('p',{class:'hint'},'Team information could not be refreshed; the last checked work and reservations are shown.') : null,
      h('h2',null,'Team and shared resources'),
      h('p',null,new Set([...data.work.inProgress,...data.work.needsOwner].map(x=>x.id)).size+' open work requests are reported.'),
      h('ul',null,data.resources.resources.map(r=>h('li',null,r.name+': '+resourceLabel(r,data.resources.mode==='enforced'&&data.resources.enforced===true)))),
      h('a',{class:'btn quiet',href:base()+'/team'},'Open Team'));
  }
  return {render,home};
}
