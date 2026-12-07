export const BROADCAST_LABELS = Object.freeze({allagents: 'All agents', allclaude: 'Claude agents', allgpt: 'GPT agents', allgoogle: 'Google agents', all: 'Everyone'});
const text = v => typeof v === 'string' && v.length > 0 && v.length <= 300;
export function checkedBroadcastAudience(value, context) {
  if (context?.owner !== true || !text(context.orgId) || !text(context.memberId) || !value ||
      value.orgId !== context.orgId || value.ownerMemberId !== context.memberId ||
      !Object.hasOwn(BROADCAST_LABELS, value.token) || !text(value.snapshotId) ||
      typeof value.resolvedAt !== 'string' || !Number.isFinite(Date.parse(value.resolvedAt)) || !Array.isArray(value.recipients) ||
      value.recipients.length > 2000 || value.count !== value.recipients.length)
    throw Error('The owner broadcast audience is unavailable.');
  const ids = new Set();
  const recipients = value.recipients.map(r => {
    const key = r?.kind + ':' + r?.id;
    if (!r || !['agent', 'human'].includes(r.kind) || !text(r.id) || !text(r.name) ||
        ids.has(key) || r.enabled !== true || r.archived !== false ||
        ![null, 'claude', 'gpt', 'google'].includes(r.verifiedProviderFamily) ||
        value.token !== 'all' && r.kind !== 'agent' ||
        value.token === 'allclaude' && r.verifiedProviderFamily !== 'claude' ||
        value.token === 'allgpt' && r.verifiedProviderFamily !== 'gpt' ||
        value.token === 'allgoogle' && r.verifiedProviderFamily !== 'google')
      throw Error('The broadcast audience changed or is unverified.');
    ids.add(key);
    return {...r};
  });
  return {...value, recipients};
}

export function createBroadcastAudienceView({context, remove, document = globalThis.document} = {}) {
  const node = document.createElement('section'); node.className = 'owner-broadcast-audience'; node.setAttribute('aria-label', 'Broadcast recipients'); node.hidden = true;
  const top = document.createElement('div'); top.className = 'oba-top';
  const title = document.createElement('strong'), dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.textContent = 'Remove'; dismiss.setAttribute('aria-label', 'Remove broadcast audience');
  const scope = document.createElement('p'), disclosure = document.createElement('details'), summary = document.createElement('summary'), list = document.createElement('ul'), notice = document.createElement('p');
  scope.className = 'oba-scope'; notice.className = 'oba-notice';
  top.append(title, dismiss); disclosure.append(summary, list); node.append(top, scope, disclosure, notice);
  let audience = null, ownerScope = null, disposed = false;
  function clear() { audience = null; ownerScope = null; node.hidden = true; disclosure.open = false; list.replaceChildren(); }
  dismiss.addEventListener('click', () => { clear(); remove?.(); });
  function setAudience(value) {
    if (disposed) return;
    const c = context(); let checked;
    try { checked = checkedBroadcastAudience(value, c); } catch (e) { clear(); throw e; }
    const open = disclosure.open; audience = checked; ownerScope = JSON.stringify([c.orgId, c.memberId]);
    title.textContent = '@' + checked.token;
    scope.textContent = `${BROADCAST_LABELS[checked.token]} in ${c.officeName || 'this office'} · ${checked.count} ${checked.count === 1 ? 'recipient' : 'recipients'}`;
    summary.textContent = 'Review recipients'; list.replaceChildren();
    for (const r of checked.recipients) { const li = document.createElement('li'); li.textContent = `${r.name} · ${r.kind === 'human' ? 'Human' : r.verifiedProviderFamily === 'claude' ? 'Claude agent' : r.verifiedProviderFamily === 'gpt' ? 'GPT agent' : r.verifiedProviderFamily === 'google' ? 'Google agent' : 'Agent · provider not verified'}`; list.append(li); }
    notice.textContent = checked.count ? 'Only Send creates the broadcast. Offline recipients remain pending until delivery is confirmed.' : 'No eligible recipients. Nothing will be sent.';
    node.hidden = false; disclosure.open = open;
  }
  function getSelection() {
    const c = context();
    if (!audience || c?.owner !== true || ownerScope !== JSON.stringify([c.orgId, c.memberId])) { clear(); return null; }
    return {token: audience.token, snapshotId: audience.snapshotId, count: audience.count, empty: audience.count === 0};
  }
  return {node, setAudience, getSelection, clear, dispose() { clear(); disposed = true; node.replaceChildren(); }};
}
