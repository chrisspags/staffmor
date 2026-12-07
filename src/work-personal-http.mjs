const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
function jobRoute({method, suffix, headers, remoteAddress}) {
  if (method !== 'POST' || headers['x-staffmor-remote'] !== undefined) return false;
  if (suffix === '/thoughts/jobs') return !headers.authorization && LOOPBACK.has(remoteAddress);
  return /^\/thoughts\/(?:steps|jobs\/job_[0-9a-f]{20}\/end)$/.test(suffix) && /^Bearer sjb_[0-9a-f]{48}$/.test(String(headers.authorization || ''));
}
export function personalRouteBoundary({pathname, method, headers = {}, remoteAddress, fromOwner, storeFor, viewerFor, refuse}) {
  if (pathname === '/api/orgs' && !fromOwner) throw refuse(403, 'OWNER_ONLY', 'The office directory is available only in the owner’s signed-in window.');
  const match = /^\/api\/orgs\/([^/]+)(\/.*)?$/.exec(pathname);
  if (!match || fromOwner) return;
  const store = storeFor(match[1]);
  const suffix = match[2] || '';
  if (jobRoute({method, suffix, headers, remoteAddress})) return;
  const viewer = viewerFor(store);
  const memberDmFilterRoute = Boolean(viewer.member?.id) && ((method === 'GET' && suffix === '') || ((method === 'GET' || method === 'POST') && suffix === '/dm-filters'));
  if (viewer.local || !(viewer.seatId || viewer.staffmor || viewer.connector || memberDmFilterRoute)) {
    throw refuse(401, 'OFFICE_KEY_REQUIRED', 'Use your office key or the owner’s signed-in window.');
  }
  if (method === 'GET' && suffix === '/members') return;
  if (/^\/(?:members|preferences|appearance)(?:\/|$)/.test(suffix)) {
    throw refuse(403, 'OWNER_ONLY', 'This office metadata is available only in the owner’s signed-in window.');
  }
}
export function jobSeatBoundary({store, seatId, refuse}) {
  if (store.db.prepare('SELECT 1 FROM wp_personal_seats WHERE seat_id = ?').get(seatId)
    && !store.db.prepare('SELECT 1 FROM wp_both_seats WHERE seat_id = ?').get(seatId)) throw refuse(404, 'NOT_FOUND', 'That agent is not on this team.');
}
