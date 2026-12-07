const NS = 'http://www.w3.org/2000/svg';
const valid = value => value === 'work' || value === 'personal';
export function createWorkPersonalPreference({ storage, officeId, memberId }) {
  if (!officeId || !memberId) throw new Error('Work/Personal needs an exact office and person.');
  const key = 'staffmor:work-personal:' + encodeURIComponent(officeId) + ':' + encodeURIComponent(memberId);
  let value = 'work';
  try { const saved = storage.getItem(key); if (valid(saved)) value = saved; } catch {}
  return {
    get: () => value,
    set(next) {
      if (!valid(next)) throw new Error('Choose Work or Personal.');
      value = next;
      try { storage.setItem(key, value); return { value, persisted: true }; }
      catch { return { value, persisted: false }; }
    },
  };
}
function icon(doc, side) {
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const shapes = side === 'work'
    ? [['rect', { x:3, y:7, width:18, height:13, rx:2 }], ['path', { d:'M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18' }]]
    : [['circle', { cx:12, cy:8, r:4 }], ['path', { d:'M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7' }]];
  for (const [tag, attrs] of shapes) {
    const node=doc.createElementNS(NS, tag);
    for(const [name,value] of Object.entries(attrs)) node.setAttribute(name,String(value));
    svg.append(node);
  }
  return svg;
}
export function workPersonalToggle({ document:doc, side, counts, busy=false, onChange }) {
  if (!valid(side)) throw new Error('An explicit Work/Personal scope is required.');
  const group=doc.createElement('div'); group.className='work-personal-toggle';
  group.setAttribute('role','group'); group.setAttribute('aria-label','Work or Personal');
  for (const value of ['work','personal']) {
    const label=value === 'work' ? 'Work' : 'Personal';
    const button=doc.createElement('button'); button.type='button'; button.dataset.side=value;
    button.disabled=busy; button.setAttribute('aria-pressed',String(value === side));
    button.setAttribute('aria-label',label); button.title=label; button.append(icon(doc,value));
    const count=counts?.[value];
    if(value !== side && Number.isSafeInteger(count) && count > 0) {
      const badge=doc.createElement('span'); badge.className='work-personal-count';
      badge.textContent=count > 99 ? '99+' : String(count); badge.setAttribute('aria-hidden','true');
      button.append(badge); button.setAttribute('aria-label',label+', '+count+' waiting for you');
    }
    button.addEventListener('click',()=>{ if(value !== side && !busy) onChange(value); });
    group.append(button);
  }
  return group;
}
