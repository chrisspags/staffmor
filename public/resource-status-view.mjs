const states = new Set(['free', 'held', 'needs-recovery']);
const instant = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const safe = value => typeof value === 'string' && value.length <= 500;

export function resourceStatusModel(snapshot, {authorityBound = false, elapsedMs = 0, staleAfterMs = 30000, actors = []} = {}) {
  if (!snapshot || !['shadow', 'enforced'].includes(snapshot.mode) ||
      snapshot.enforced !== (snapshot.mode === 'enforced') || !instant(snapshot.serverAsOf) ||
      !Array.isArray(snapshot.resources) || snapshot.resources.length > 20 ||
      !Number.isFinite(elapsedMs) || elapsedMs < 0 || !Number.isFinite(staleAfterMs) || staleAfterMs <= 0)
    throw Error('Resource state has not been verified.');
  const ids = new Set(), observedAt = Date.parse(snapshot.serverAsOf) + elapsedMs;
  const authoritative = authorityBound === true && snapshot.enforced === true;
  const fresh = elapsedMs < staleAfterMs;
  const name = seatId => { const n = actors.find(a => a.id === seatId)?.name; return safe(n) && n ? n : null; };
  const rows = snapshot.resources.map(r => {
    if (!r || !safe(r.id) || !r.id || ids.has(r.id) || !safe(r.name) || !r.name || !states.has(r.state) ||
        !Number.isSafeInteger(r.revision) || r.revision < 0 || !Number.isSafeInteger(r.generation) || r.generation < 0 ||
        !instant(r.updatedAt) || !Array.isArray(r.waiters) || r.waiters.length > 1000 ||
        r.holder != null && (typeof r.holder !== 'object' || Array.isArray(r.holder)) ||
        r.state === 'held' && (!r.holder || !instant(r.leaseUntil))) throw Error('Resource state has not been verified.');
    ids.add(r.id);
    const expired = r.state === 'held' && Date.parse(r.leaseUntil) <= observedAt;
    const recovery = expired || r.state === 'needs-recovery';
    const status = recovery ? 'Needs recovery' : !fresh ? 'Status stale' : !authoritative ? 'Existing guard applies' : r.state === 'held' ? 'Claimed' : 'Free';
    const holder = r.holder ? name(r.holder.seatId) || (r.holder.seatId ? 'Assigned agent' : 'Holder details restricted') : null;
    const scope = r.holder && safe(r.holder.scope) ? r.holder.scope : null;
    const waiters = r.waiters.map(w => {
      if (!w || !safe(w.requestId) || !safe(w.seatId) || typeof w.eligible !== 'boolean' ||
          w.scope != null && !safe(w.scope)) throw Error('Resource queue has not been verified.');
      return {requestId: w.requestId, name: name(w.seatId) || 'Assigned agent', scope: w.scope, eligible: w.eligible};
    });
    return {id: r.id, name: r.name, status, available: authoritative && fresh && r.state === 'free',
      holder, scope, leaseUntil: instant(r.leaseUntil) ? r.leaseUntil : null, waiters,
      revision: r.revision, generation: r.generation,
      explanation: recovery ? 'Cleanup must be verified before another claim.' : !fresh ? 'Check for updates before using this status.' : !authoritative ? 'The current safety guard still decides availability.' : holder ? 'The holder releases after its recorded safe boundary.' : 'No current lease is recorded.'};
  });
  return {rows, serverAsOf: snapshot.serverAsOf, authoritative, fresh,
    notice: authoritative ? 'Routine resource activity stays here. Urgent requests go directly to the current holder.' : 'Availability shown here is informational while the current safety guard stays in charge.'};
}

export function createResourceStatusView({document = globalThis.document, actors = []} = {}) {
  const node = document.createElement('section'); node.className = 'oh-resources'; node.setAttribute('aria-label', 'Current resource status');
  const heading = document.createElement('h3'); heading.textContent = 'Resources';
  const checked = document.createElement('p'); checked.className = 'or-checked';
  const notice = document.createElement('p'); notice.className = 'or-notice';
  const list = document.createElement('ul'); list.className = 'or-list';
  node.append(heading, checked, notice, list);
  let disposed = false;
  function setSnapshot(snapshot, options = {}) {
    if (disposed) return;
    let model;
    try { model = resourceStatusModel(snapshot, {...options, actors}); }
    catch(e) { unavailable('Resource state could not be verified. The current guard still applies.'); throw e; }
    const openQueues = new Set([...list.querySelectorAll('details[open]')].map(x => x.dataset.resource));
    const focusedQueue = list.contains(document.activeElement) ? document.activeElement?.closest('details')?.dataset.resource : null;
    const fragment = document.createDocumentFragment();
    for (const r of model.rows) {
      const li = document.createElement('li'); li.className = 'or-row'; li.dataset.resource = r.id;
      const top = document.createElement('div'); top.className = 'or-top';
      const title = document.createElement('strong'); title.textContent = r.name;
      const status = document.createElement('span'); status.className = 'or-status'; status.textContent = r.status; status.dataset.state = r.available ? 'free' : r.status === 'Claimed' ? 'held' : 'unknown';
      top.append(title, status); li.append(top);
      const detail = document.createElement('p'); detail.className = 'or-detail';
      detail.textContent = r.holder ? [r.holder, r.scope].filter(Boolean).join(' · ') : r.explanation; li.append(detail);
      if (r.leaseUntil) {
        const lease = document.createElement('p'); lease.className = 'or-meta';
        lease.textContent = 'Lease expiry '; const time = document.createElement('time'); time.dateTime = r.leaseUntil; time.textContent = new Date(r.leaseUntil).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', second: '2-digit'}); lease.append(time); li.append(lease);
      }
      if (r.holder && !r.available) { const p = document.createElement('p'); p.className = 'or-meta'; p.textContent = r.explanation; li.append(p); }
      if (r.waiters.length) {
        const queue = document.createElement('details'); queue.dataset.resource = r.id; queue.open = openQueues.has(r.id);
        const summary = document.createElement('summary'); summary.textContent = `${r.waiters.length} waiting`;
        const items = document.createElement('ol');
        for (const w of r.waiters) { const item = document.createElement('li'); item.textContent = [w.name, w.scope, w.eligible ? 'Eligible' : 'Waiting on prerequisite'].filter(Boolean).join(' · '); items.append(item); }
        queue.append(summary, items); li.append(queue);
      }
      fragment.append(li);
    }
    checked.textContent = 'Checked ' + new Date(model.serverAsOf).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
    notice.textContent = model.notice; list.replaceChildren(fragment);
    if (focusedQueue) [...list.querySelectorAll('details')].find(x => x.dataset.resource === focusedQueue)?.querySelector('summary')?.focus({preventScroll: true});
    return model;
  }
  function unavailable(message = 'Resource status is unavailable. Check for updates before using the current guard.') {
    if (disposed) return; list.replaceChildren(); checked.textContent = ''; notice.textContent = message;
  }
  return {node, setSnapshot, unavailable, dispose() { disposed = true; node.replaceChildren(); }};
}
