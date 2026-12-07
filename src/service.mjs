export const DEFAULT_SERVICE_URL = '';
const TIMEOUT_MS = 15000;

export function serviceUrlFrom(env = process.env) {
  const raw = env.STAFFMOR_SERVICE_URL || DEFAULT_SERVICE_URL;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const local = u.protocol === 'http:' && u.hostname === '127.0.0.1';
  if ((u.protocol !== 'https:' && !local) || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) return null;
  return u.origin;
}

export class ServiceUnavailable extends Error {
  constructor(message, { status = null, code = null, retryAfterMs = 0 } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

export function serviceClient(baseUrl, { fetchImpl = fetch } = {}) {
  const call = async (method, pathname, body, token) => {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    let res;
    try {
      res = await fetchImpl(baseUrl + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new ServiceUnavailable('The Staffmor service could not be reached (' + (e.name === 'TimeoutError' ? 'timed out' : 'no connection') + ').');
    }
    let parsed = null;
    const text = await res.text().catch(() => '');
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      if (res.status < 500) throw new ServiceUnavailable('The Staffmor service gave an answer this office could not read (' + res.status + ').');
    }
    return { status: res.status, body: parsed, headers: res.headers, code: parsed && parsed.error ? parsed.error.code : null };
  };
  return {
    createActivation: (fields) => call('POST', '/api/desktop/v1/activations', fields),
    pollActivation: (activationId, pollSecret) => call('POST', '/api/desktop/v1/activations/' + encodeURIComponent(activationId) + '/poll', { pollSecret }),
    refreshLicense: (desktopToken) => call('POST', '/api/desktop/v1/license', {}, desktopToken),
    createPairing: (token, fields) => call('POST', '/api/relay/v1/pairings', fields, token),
    getPairing: (token, pairingId) => call('GET', '/api/relay/v1/pairings/' + encodeURIComponent(pairingId), undefined, token),
    deletePairing: (token, pairingId) => call('DELETE', '/api/relay/v1/pairings/' + encodeURIComponent(pairingId), undefined, token),
    putState: (token, devices) => call('PUT', '/api/relay/v1/state', { devices }, token),
    ownerContext: (token, fields) => call('PUT','/api/relay/v1/owner-context',fields,token),
    inbox: (token, nextMs) => call('GET', '/api/relay/v1/inbox?next=' + Math.round(nextMs), undefined, token),
    wakeMark: (token) => call('GET', '/api/relay/v1/wake', undefined, token),
    postResult: (token, deviceId, actionId, result) => call('POST', '/api/relay/v1/inbox/' + encodeURIComponent(deviceId) + '/' + encodeURIComponent(actionId), result, token),
    devices: (token) => call('GET', '/api/relay/v1/devices', undefined, token),
    deleteDevice: (token, deviceId) => call('DELETE', '/api/relay/v1/devices/' + encodeURIComponent(deviceId), undefined, token),
    deleteMemberDevices: (token, memberId) => call('DELETE', '/api/relay/v1/members/' + encodeURIComponent(memberId) + '/devices', undefined, token),
  };
}
