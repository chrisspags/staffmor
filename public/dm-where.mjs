export function firstWords(text, n = 8) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return '';
  return words.length > n ? words.slice(0, n).join(' ') + '…' : words.join(' ');
}
export function dmWhereLabel({ place = '', dmThread = false, root = null } = {}) {
  if (!place) return null;
  const lead = firstWords(root && root.text);
  return dmThread && lead ? 'In ' + place + ' · thread: ' + lead : 'In ' + place;
}

export function dmThreadTitleMsg(m, byId, fallback = null) {
  if (!m) return null;
  const get = (id) => (id && byId && typeof byId.get === 'function' ? byId.get(id) || null : null);
  const root = get(m.replyTo) || (typeof fallback === 'function' ? fallback(m.replyTo) : null);
  if (root) return root;
  return !m.replyTo || m.dmThreadRoot === m.replyTo ? get(m.dmThreadRoot) : null;
}
