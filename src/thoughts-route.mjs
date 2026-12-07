export function decideThoughtsRoute({ platform = 'claude', provider = null, hasSession = false, logFound = false, hasSteps = false, liveJob = false, taskId = null } = {}) {
  if (hasSteps && (platform !== 'claude' || taskId || (liveJob && !logFound))) return 'steps';
  if (platform !== 'claude' || (provider && provider !== 'claude')) return hasSteps ? 'steps' : 'not-here';
  if (!hasSession) return hasSteps ? 'steps' : 'none';
  if (logFound) return 'log';
  return hasSteps ? 'steps' : 'not-here';
}
