export function waitingReason(r) {
  const name = (r && r.name) || 'the agent';
  if (!r) return 'Saved \u00b7 waiting for ' + name;
  if (r.state === 'accepted-active') return name + ' is finishing a turn, arrives when it ends';
  if (r.state === 'started' || r.state === 'delivered' || r.state === 'read') return null;
  if (r.state === 'declined') return 'Saved \u00b7 waiting for ' + name + ': held' + (r.reason ? ' \u2014 ' + String(r.reason).replace(/[.!\s]+$/, '') : '');
  if (r.state === 'uncertain') return 'Saved \u00b7 waiting for ' + name + ': the office stalled and is retrying';
  if (r.state === 'queued') {
    if (r.unreachable === true || r.reason) return 'Saved \u00b7 waiting for ' + name + ': can\u2019t be reached' + (r.reason ? ' (' + String(r.reason).replace(/[.!\s]+$/, '') + ')' : '');
    return 'Saved \u00b7 waiting for ' + name + ': waiting to be delivered';
  }
  return 'Saved \u00b7 waiting for ' + name;
}
export function checkingReason(since, now = Date.now()) {
  return since && now - since > 5000 ? 'Still checking who this reaches: waiting for the office to answer.' : 'Checking recipient\u2026';
}
