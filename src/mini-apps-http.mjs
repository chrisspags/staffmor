import fs from 'node:fs';
import path from 'node:path';
import {
  listMiniApps,
  getMiniApp,
  createMiniApp,
  publishMiniAppVersion,
  updateMiniAppMeta,
  rollbackMiniAppVersion,
  rotateMiniAppToken,
  setMiniAppPasscode,
  resetMiniAppState,
  deleteMiniApp,
  listMiniAppRequests,
  listMiniAppReleases,
  submitMiniAppRequest,
  forwardMiniAppRequestToAgent,
  resolveMiniAppRequest,
  buildMiniAppTransferBundle,
  importMiniAppBundle,
  buildTakeoverTweakPrompt,
  createMiniAppHandoff,
  cancelMiniAppHandoff,
  resolveMiniAppByHandoffToken,
  claimMiniAppHandoff,
  pickDefaultMaintainerSeat,
  resolveMiniAppByToken,
  touchMiniAppOpened,
  attemptMiniAppUnlock,
  verifyUnlockProof,
  unlockCookieName,
  readMiniAppState,
  writeMiniAppState,
  getMiniAppHtml,
  buildHostedSdkScript,
  buildOfflineSdkScript,
  injectSdkIntoHtml,
  buildAppIconSvg,
  MINI_APP_SDK_GUIDE,
  MINI_APP_LIMITS,
} from './mini-apps-store.mjs';

const MINI_APP_API_RE = /^\/api\/mini-app\/(ma_[0-9a-f]{48})(\/|$)/;
const MINI_APP_HANDOFF_API_RE = /^\/api\/mini-app-handoff\/(ho_[0-9a-f]{48})(\/|$)/;
const MINI_APP_PAGE_RE = /^\/a\/(ma_[0-9a-f]{48})\/?$/;
const MINI_APP_HANDOFF_PAGE_RE = /^\/handoff\/(ho_[0-9a-f]{48})\/?$/;
const MINI_APP_BODY_LIMIT = 2048 * 1024;

export const MINI_APP_ANY_CALLER = Object.freeze([
  'POST ^\\/api\\/orgs\\/([^/]+)\\/mini-apps$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/mini-apps\\/import$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/mini-apps\\/claim-handoff$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/mini-apps\\/([^/]+)\\/versions$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/mini-apps\\/([^/]+)\\/requests\\/([^/]+)\\/resolve$',
  'PATCH ^\\/api\\/orgs\\/([^/]+)\\/mini-apps\\/([^/]+)$',
  'POST ^\\/api\\/mini-app\\/(ma_[0-9a-f]{48})\\/unlock$',
  'POST ^\\/api\\/mini-app\\/(ma_[0-9a-f]{48})\\/requests$',
  'PUT ^\\/api\\/mini-app\\/(ma_[0-9a-f]{48})\\/state$',
  'PATCH ^\\/api\\/mini-app\\/(ma_[0-9a-f]{48})\\/state$',
  'DELETE ^\\/api\\/mini-app\\/(ma_[0-9a-f]{48})\\/state$',
  'POST ^\\/api\\/mini-app-handoff\\/(ho_[0-9a-f]{48})\\/claim$',
]);

export function isMiniAppApiPath(pathname) {
  const p = String(pathname || '');
  return MINI_APP_API_RE.test(p) || MINI_APP_HANDOFF_API_RE.test(p);
}

export function matchMiniAppPageToken(pathname) {
  const m = MINI_APP_PAGE_RE.exec(String(pathname || ''));
  return m ? m[1] : null;
}

export function matchMiniAppHandoffToken(pathname) {
  const m = MINI_APP_HANDOFF_PAGE_RE.exec(String(pathname || ''));
  return m ? m[1] : null;
}

function isDisallowedHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === '127.0.0.1' || h === 'localhost') return false;
  if (h === '0.0.0.0' || h === '::1' || h === '::' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (h.includes(':') && /^(fe[89ab]|fc|fd)/i.test(h)) return true;
  return false;
}

export function parseSafeHandoffUrl(rawUrl, refuse) {
  const raw = String(rawUrl || '').trim();
  if (!raw) throw refuse(422, 'INVALID_HANDOFF_URL', 'Paste a Staffmor handoff link (/handoff/ho_…).');
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw refuse(422, 'INVALID_HANDOFF_URL', 'That is not a valid handoff link URL.');
  }
  const host = String(u.hostname || '').toLowerCase();
  const isLoopback = host === '127.0.0.1' || host === 'localhost';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopback)) {
    throw refuse(422, 'INVALID_HANDOFF_URL', 'Handoff links must use https:// (or local http://127.0.0.1).');
  }
  if (isDisallowedHost(host)) {
    throw refuse(422, 'INVALID_HANDOFF_URL', 'That handoff link address is not allowed.');
  }
  const mPage = /^\/handoff\/(ho_[0-9a-f]{48})\/?$/.exec(u.pathname);
  const mApi = /^\/api\/mini-app-handoff\/(ho_[0-9a-f]{48})(?:\/claim)?\/?$/.exec(u.pathname);
  const token = (mPage && mPage[1]) || (mApi && mApi[1]) || null;
  if (!token) {
    throw refuse(422, 'INVALID_HANDOFF_URL', 'That link is not a Staffmor Mini-App handoff URL (/handoff/ho_…).');
  }
  return {
    origin: u.origin,
    token,
    claimEndpoint: `${u.origin}/api/mini-app-handoff/${encodeURIComponent(token)}/claim`,
  };
}

function parseCookies(req) {
  const out = {};
  const raw = String(req?.headers?.cookie || '');
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function unlockProofFromReq(req, appRow) {
  const hdr = String(req?.headers?.['x-mini-app-unlock'] || '').trim();
  if (hdr) return hdr;
  const cookies = parseCookies(req);
  return cookies[unlockCookieName(appRow)] || '';
}

function escapeHtmlAttr(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export const MINI_APP_FRAME_CSP =
  "sandbox allow-scripts allow-forms allow-downloads allow-modals allow-popups allow-popups-to-escape-sandbox; " +
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
  "img-src data: blob:; font-src data:; media-src data: blob:; " +
  "connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";

export const MINI_APP_HOST_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; " +
  "connect-src 'self'; font-src 'self'; frame-src 'self'; " +
  "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

export function serveMiniAppPage({ req, res, token, workspace, publicDir, build, securityHeaders }) {
  const found = resolveMiniAppByToken(workspace, token);
  if (!found) {
    const html =
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>App unavailable</title></head><body style="font-family:-apple-system,system-ui,sans-serif;padding:48px 24px;max-width:480px;margin:0 auto;color:#1b2420">' +
      '<h1 style="font-size:1.35rem;margin:0 0 8px">This app link is not active.</h1>' +
      '<p style="color:#52615b;line-height:1.5">Ask the person who shared it with you for an active link from Staffmor.</p></body></html>';
    res.writeHead(404, {
      ...securityHeaders,
      'Content-Security-Policy': MINI_APP_HOST_CSP,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Length': Buffer.byteLength(html),
    });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  touchMiniAppOpened(found.store, found.app.id);
  const raw = fs.readFileSync(path.join(publicDir, 'mini-app.html'), 'utf8');
  const html = raw
    .replaceAll('__STAFFMOR_BUILD__', escapeHtmlAttr(build))
    .replaceAll('__MINI_APP_TITLE__', escapeHtmlAttr(found.app.title))
    .replaceAll('__MINI_APP_ACCENT__', escapeHtmlAttr(found.app.accent_color || '#12372D'))
    .replaceAll('__MINI_APP_TOKEN__', encodeURIComponent(token));
  const buf = Buffer.from(html, 'utf8');
  res.writeHead(200, {
    ...securityHeaders,
    'Content-Security-Policy': MINI_APP_HOST_CSP,
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Length': buf.length,
  });
  return res.end(req.method === 'HEAD' ? undefined : buf);
}

export function serveMiniAppHandoffPage({ req, res, token, workspace, publicDir, build, securityHeaders }) {
  const found = resolveMiniAppByHandoffToken(workspace, token);
  if (!found) {
    const html =
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Handoff unavailable</title></head><body style="font-family:-apple-system,system-ui,sans-serif;padding:48px 24px;max-width:480px;margin:0 auto;color:#1b2420">' +
      '<h1 style="font-size:1.35rem;margin:0 0 8px">This handoff link is not active.</h1>' +
      '<p style="color:#52615b;line-height:1.5">It may have been canceled or already replaced. Ask the sender for a fresh Staffmor handoff link.</p></body></html>';
    res.writeHead(404, {
      ...securityHeaders,
      'Content-Security-Policy': MINI_APP_HOST_CSP,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Length': Buffer.byteLength(html),
    });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  if (found.claimed) {
    const html =
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Already taken over</title></head><body style="font-family:-apple-system,system-ui,sans-serif;padding:48px 24px;max-width:480px;margin:0 auto;color:#1b2420">' +
      '<h1 style="font-size:1.35rem;margin:0 0 8px">Already taken over</h1>' +
      '<p style="color:#52615b;line-height:1.5">This app has already been claimed by its new owner and detached from the sender\'s Staffmor.</p></body></html>';
    res.writeHead(410, {
      ...securityHeaders,
      'Content-Security-Policy': MINI_APP_HOST_CSP,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Length': Buffer.byteLength(html),
    });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  const raw = fs.readFileSync(path.join(publicDir, 'handoff.html'), 'utf8');
  const html = raw
    .replaceAll('__STAFFMOR_BUILD__', escapeHtmlAttr(build))
    .replaceAll('__MINI_APP_TITLE__', escapeHtmlAttr(found.app.title))
    .replaceAll('__MINI_APP_ACCENT__', escapeHtmlAttr(found.app.accent_color || '#12372D'))
    .replaceAll('__HANDOFF_TOKEN__', encodeURIComponent(token));
  const buf = Buffer.from(html, 'utf8');
  res.writeHead(200, {
    ...securityHeaders,
    'Content-Security-Policy': MINI_APP_HOST_CSP,
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Length': buf.length,
  });
  return res.end(req.method === 'HEAD' ? undefined : buf);
}

function readMacDownloadMeta(downloadsDir) {
  if (!downloadsDir) return null;
  try {
    const mac = JSON.parse(fs.readFileSync(path.join(downloadsDir, 'mac.json'), 'utf8'));
    const file = mac && typeof mac.file === 'string' && /^[A-Za-z0-9._-]+\.zip$/.test(mac.file) ? mac.file : null;
    if (!file) return null;
    if (!fs.existsSync(path.join(downloadsDir, file))) return null;
    return { build: mac.build || '', file, size: mac.size || 0, url: '/download/' + encodeURIComponent(file) };
  } catch {
    return null;
  }
}

export function miniAppsRoutes({ workspace, viewerOf, readJson, refuse, liveTell, livePushMessage, downloadsDir = null }) {
  const requireOrgActor = (req, orgId, { ownerOnly = false, ownerOnlyMessage = 'Only the owner can do this.' } = {}) => {
    const store = workspace.get(orgId);
    if (req.fromOwner) {
      return { store, isOwner: true, seatId: null, actorName: 'Owner' };
    }
    if (ownerOnly) throw refuse(403, 'OWNER_ONLY', ownerOnlyMessage);
    const viewer = viewerOf(req, store);
    if (!viewer?.seatId) {
      throw refuse(403, 'AUTH_REQUIRED', 'Use the owner window or an enabled seat key to manage mini-apps.');
    }
    const seat = store.enabledSeat(viewer.seatId);
    if (!seat) throw refuse(403, 'NOT_ALLOWED', 'That seat is unavailable.');
    return { store, isOwner: false, seatId: seat.id, actorName: seat.name || 'Agent' };
  };

  const requirePublicApp = (token, { req = null, requireUnlocked = false } = {}) => {
    const found = resolveMiniAppByToken(workspace, token);
    if (!found) throw refuse(404, 'NOT_FOUND', 'This mini-app link is not active.');
    if (requireUnlocked && found.app.passcode_hash) {
      const proof = unlockProofFromReq(req, found.app);
      if (!verifyUnlockProof(found.app, proof)) {
        throw refuse(401, 'PASSCODE_REQUIRED', 'Enter the passcode to open this mini-app.');
      }
    }
    return found;
  };

  return [
    ['GET', /^\/api\/orgs\/([^/]+)\/mini-apps\/sdk$/, (m, req) => {
      requireOrgActor(req, m[1]);
      return { body: { guide: MINI_APP_SDK_GUIDE, limits: MINI_APP_LIMITS } };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/mini-apps$/, (m, req) => {
      const { store } = requireOrgActor(req, m[1]);
      return { body: { apps: listMiniApps(store, { includeToken: true }), limits: MINI_APP_LIMITS } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps$/, async (m, req) => {
      const { store, seatId, actorName } = requireOrgActor(req, m[1]);
      const input = await readJson(req, MINI_APP_BODY_LIMIT);
      const app = createMiniApp(store, input, { actorName, seatId });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { app, sdkGuide: MINI_APP_SDK_GUIDE } };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)$/, (m, req) => {
      const { store } = requireOrgActor(req, m[1]);
      return { body: { app: getMiniApp(store, m[2], { includeHtml: true, includeVersions: true, includeToken: true }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/versions$/, async (m, req) => {
      const { store, seatId, actorName } = requireOrgActor(req, m[1]);
      const input = await readJson(req, MINI_APP_BODY_LIMIT);
      const app = publishMiniAppVersion(store, m[2], input, { actorName, seatId });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { app } };
    }],
    ['PATCH', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)$/, async (m, req) => {
      const { store, isOwner } = requireOrgActor(req, m[1]);
      const input = await readJson(req, 64 * 1024);
      const app = updateMiniAppMeta(store, m[2], input, { isOwner });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { app } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/rollback$/, async (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can roll back a mini-app version.' });
      const input = await readJson(req, 8192);
      const app = rollbackMiniAppVersion(store, m[2], input?.version, { actorName: 'Owner' });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { app } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/rotate-token$/, (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can rotate a mini-app link.' });
      const app = rotateMiniAppToken(store, m[2]);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { app } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/passcode$/, async (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can set or clear a mini-app passcode.' });
      const input = await readJson(req, 4096);
      const app = setMiniAppPasscode(store, m[2], input?.passcode ?? null);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { app } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/reset-state$/, (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can clear saved mini-app data.' });
      const out = resetMiniAppState(store, m[2]);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: out };
    }],
    ['DELETE', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)$/, (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can delete a mini-app.' });
      const out = deleteMiniApp(store, m[2]);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: out };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/import$/, async (m, req) => {
      const { store, seatId, actorName } = requireOrgActor(req, m[1]);
      const input = await readJson(req, MINI_APP_BODY_LIMIT);
      const bundle = input?.bundle && typeof input.bundle === 'object' ? input.bundle : input;
      const app = importMiniAppBundle(store, bundle, {
        actorName,
        seatId,
        maintainerSeatId: Object.hasOwn(input || {}, 'maintainerSeatId') ? input.maintainerSeatId : undefined,
        title: input?.title || null,
        recipientName: input?.recipientName ?? null,
        draft: input?.draft === true,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { app, tweakPrompt: buildTakeoverTweakPrompt(app) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/claim-handoff$/, async (m, req) => {
      const { store, seatId, actorName } = requireOrgActor(req, m[1]);
      const input = await readJson(req, 32 * 1024);
      const parsed = parseSafeHandoffUrl(input?.handoffUrl ?? input?.url, refuse);
      const orgName = typeof store?.orgRow === 'function' ? (store.orgRow()?.name || '') : '';
      const claimedBy = String(input?.claimedBy || orgName || actorName || 'New Staffmor owner').trim().slice(0, 80);

      let remoteResp;
      try {
        remoteResp = await fetch(parsed.claimEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ claimedBy }),
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        });
      } catch (err) {
        throw refuse(502, 'HANDOFF_FETCH_FAILED', `Could not reach the sender's handoff link (${err?.message || 'network error'}).`);
      }

      let remoteJson = null;
      try { remoteJson = await remoteResp.json(); } catch {}
      if (!remoteResp.ok || !remoteJson?.bundle) {
        const msg = remoteJson?.error?.message || `Handoff link returned HTTP ${remoteResp.status}.`;
        const code = remoteJson?.error?.code || (remoteResp.status === 410 ? 'HANDOFF_CLAIMED' : 'HANDOFF_CLAIM_FAILED');
        throw refuse(remoteResp.status === 410 || remoteResp.status === 404 ? remoteResp.status : 502, code, msg);
      }

      let targetMaintainerId = undefined;
      if (Object.hasOwn(input || {}, 'maintainerSeatId')) {
        targetMaintainerId = input.maintainerSeatId || null;
      } else if (seatId) {
        targetMaintainerId = seatId;
      } else {
        const autoSeat = pickDefaultMaintainerSeat(store);
        if (autoSeat) targetMaintainerId = autoSeat.id;
      }

      const app = importMiniAppBundle(store, remoteJson.bundle, {
        actorName,
        seatId,
        maintainerSeatId: targetMaintainerId,
        title: input?.title || null,
        recipientName: input?.recipientName ?? null,
        draft: input?.draft === true,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return {
        status: 201,
        body: {
          app,
          tweakPrompt: buildTakeoverTweakPrompt(app),
          claimedFrom: parsed.origin,
          claimedAt: remoteJson.claimedAt || new Date().toISOString(),
        },
      };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/handoff$/, async (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can hand off a mini-app.' });
      let input = {};
      try { input = await readJson(req, 8192); } catch { input = {}; }
      const out = createMiniAppHandoff(store, m[2], {
        includeData: input?.includeData !== false,
        detachNow: input?.detachNow === true,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: out };
    }],
    ['DELETE', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/handoff$/, (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can cancel a mini-app handoff.' });
      const app = cancelMiniAppHandoff(store, m[2]);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { app } };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/requests$/, (m, req, url) => {
      const { store } = requireOrgActor(req, m[1]);
      const limit = url?.searchParams?.get('limit');
      return { body: { requests: listMiniAppRequests(store, m[2], { limit: limit ? Number(limit) : 25 }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/requests\/([^/]+)\/resolve$/, async (m, req) => {
      const { store } = requireOrgActor(req, m[1]);
      const input = await readJson(req, 8192);
      const request = resolveMiniAppRequest(store, m[2], m[3], input);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { request } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/requests\/([^/]+)\/forward$/, async (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can forward recipient feedback to an agent.' });
      let input = {};
      try { input = await readJson(req, 8192); } catch { input = {}; }
      const out = forwardMiniAppRequestToAgent(store, m[2], m[3], {
        seatId: input?.seatId || null,
        note: input?.note || '',
        onMessage: typeof livePushMessage === 'function' ? (chId, msg) => livePushMessage(m[1], chId, msg) : null,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: out };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/export$/, (m, req, url) => {
      const { store } = requireOrgActor(req, m[1]);
      const appView = getMiniApp(store, m[2], { includeHtml: true, includeVersions: false, includeToken: false });
      const row = store.db.prepare('SELECT * FROM mini_apps WHERE id = ?').get(appView.id);
      const includeData = url?.searchParams?.get('includeData') === '1';
      const initialState = includeData ? readMiniAppState(store, row.id).state : null;
      const standalone = injectSdkIntoHtml(appView.html, buildOfflineSdkScript(row, initialState));
      const safeName = (appView.title.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'mini-app') + '.html';
      return {
        raw: Buffer.from(standalone, 'utf8'),
        type: 'text/html; charset=utf-8',
        headers: {
          'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': "sandbox; default-src 'none'",
        },
      };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/transfer$/, (m, req, url) => {
      const { store } = requireOrgActor(req, m[1]);
      const row = store.db.prepare('SELECT * FROM mini_apps WHERE id = ?').get(m[2]);
      if (!row) throw refuse(404, 'NOT_FOUND', 'That mini-app was not found.');
      const includeData = url?.searchParams?.get('includeData') === '1';
      const bundle = buildMiniAppTransferBundle(store, row, { includeData });
      const safeName = (row.title.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'mini-app') + '.staffmor-app.json';
      return {
        raw: Buffer.from(JSON.stringify(bundle, null, 2), 'utf8'),
        type: 'application/json; charset=utf-8',
        headers: {
          'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': "sandbox; default-src 'none'",
        },
      };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/mini-apps\/([^/]+)\/preview$/, (m, req) => {
      const { store } = requireOrgActor(req, m[1], { ownerOnly: true, ownerOnlyMessage: 'Only the owner can preview paused mini-apps.' });
      const appView = getMiniApp(store, m[2], { includeHtml: true, includeVersions: false, includeToken: false });
      const row = store.db.prepare('SELECT * FROM mini_apps WHERE id = ?').get(appView.id);
      const html = injectSdkIntoHtml(appView.html, buildHostedSdkScript(row, { preview: true }));
      return {
        raw: Buffer.from(html, 'utf8'),
        type: 'text/html; charset=utf-8',
        headers: {
          'Content-Security-Policy': MINI_APP_FRAME_CSP,
          'X-Frame-Options': 'SAMEORIGIN',
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],

    ['GET', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/meta$/, (m, req) => {
      const { store, app } = requirePublicApp(m[1]);
      const locked = Boolean(app.passcode_hash) && !verifyUnlockProof(app, unlockProofFromReq(req, app));
      const maintainerId = app.maintainer_seat_id || app.created_by_seat_id || null;
      const maintainerSeat = maintainerId && typeof store.enabledSeat === 'function' ? store.enabledSeat(maintainerId) : null;
      const rawFm = app.allow_recipient_requests === 0 ? 'off' : String(app.feedback_mode || 'agent').toLowerCase();
      const feedbackMode = rawFm === 'owner' || rawFm === 'off' ? rawFm : 'agent';
      const canRequestChanges = feedbackMode === 'owner'
        ? true
        : (feedbackMode === 'agent' && Boolean(maintainerSeat && maintainerSeat.runtime !== 'simulator'));
      const releases = listMiniAppReleases(store, app.id, { limit: 6 });
      const latestChangelog = releases[0]?.changelog || '';
      const handoffPath = app.handoff_token_plain && !app.handoff_claimed_at ? '/handoff/' + app.handoff_token_plain : null;
      return {
        body: {
          id: app.id,
          title: app.title,
          recipientName: app.recipient_name || '',
          summary: app.summary || '',
          icon: app.icon || '✨',
          accentColor: app.accent_color || '#12372D',
          version: Number(app.current_version || 1),
          latestChangelog,
          releases,
          updatedAt: app.updated_at,
          hasPasscode: Boolean(app.passcode_hash),
          locked,
          canRequestChanges,
          feedbackMode,
          maintainerName: maintainerSeat?.name || app.maintainer_name || '',
          allowHandoff: app.allow_handoff !== 0,
          handoffPath,
        },
      };
    }],
    ['GET', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/requests$/, (m, req) => {
      const { store, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      const requests = listMiniAppRequests(store, app.id, { limit: 15 }).map((r) => ({
        id: r.id,
        text: r.text,
        status: r.status,
        dispatched: Boolean(r.noticeMessageId),
        agentReply: r.agentReply,
        resolvedVersion: r.resolvedVersion,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt,
      }));
      const releases = listMiniAppReleases(store, app.id, { limit: 6 });
      return {
        body: {
          currentVersion: Number(app.current_version || 1),
          latestChangelog: releases[0]?.changelog || '',
          releases,
          requests,
        },
      };
    }],
    ['POST', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/requests$/, async (m, req) => {
      const { store, orgId, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      const input = await readJson(req, 8192);
      const out = submitMiniAppRequest(store, app, input?.text, {
        onMessage: typeof livePushMessage === 'function' ? (chId, msg) => livePushMessage(orgId, chId, msg) : null,
      });
      if (typeof liveTell === 'function') liveTell(orgId);
      return { status: 201, body: out };
    }],
    ['GET', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/handoff$/, (m, req, url) => {
      const { store, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      if (app.allow_handoff === 0) throw refuse(403, 'HANDOFF_DISABLED', 'Self-contained download is turned off for this app.');
      const includeData = url?.searchParams?.get('includeData') !== '0';
      const initialState = includeData ? readMiniAppState(store, app.id).state : null;
      const standalone = injectSdkIntoHtml(getMiniAppHtml(store, app), buildOfflineSdkScript(app, initialState));
      const safeName = (app.title.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'mini-app') + '.html';
      return {
        raw: Buffer.from(standalone, 'utf8'),
        type: 'text/html; charset=utf-8',
        headers: {
          'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],
    ['GET', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/transfer$/, (m, req, url) => {
      const { store, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      if (app.allow_handoff === 0) throw refuse(403, 'HANDOFF_DISABLED', 'Ownership transfer export is turned off for this app.');
      const includeData = url?.searchParams?.get('includeData') !== '0';
      const bundle = buildMiniAppTransferBundle(store, app, { includeData });
      const safeName = (app.title.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'mini-app') + '.staffmor-app.json';
      return {
        raw: Buffer.from(JSON.stringify(bundle, null, 2), 'utf8'),
        type: 'application/json; charset=utf-8',
        headers: {
          'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],
    ['POST', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/unlock$/, async (m, req) => {
      const { app } = requirePublicApp(m[1]);
      const input = await readJson(req, 2048);
      const res = attemptMiniAppUnlock(app, input?.passcode);
      if (!res.ok) throw refuse(401, 'WRONG_PASSCODE', 'Incorrect passcode. Try again.');
      const headers = {};
      if (res.proof) {
        const secure = req.headers['x-forwarded-proto'] === 'https' || req.headers['x-staffmor-remote'] === '1' ? '; Secure' : '';
        headers['Set-Cookie'] = `${unlockCookieName(app)}=${encodeURIComponent(res.proof)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${secure}`;
      }
      return { headers, body: { unlocked: true, proof: res.proof } };
    }],
    ['GET', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/frame$/, (m, req) => {
      const { store, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      const rawHtml = getMiniAppHtml(store, app);
      const html = injectSdkIntoHtml(rawHtml, buildHostedSdkScript(app, { preview: false }));
      return {
        raw: Buffer.from(html, 'utf8'),
        type: 'text/html; charset=utf-8',
        headers: {
          'Content-Security-Policy': MINI_APP_FRAME_CSP,
          'X-Frame-Options': 'SAMEORIGIN',
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],
    ['GET', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/state$/, (m, req) => {
      const { store, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      return { body: readMiniAppState(store, app.id) };
    }],
    ['PUT', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/state$/, async (m, req) => {
      const { store, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      const input = await readJson(req, MINI_APP_BODY_LIMIT);
      const payload = input && typeof input === 'object' && Object.hasOwn(input, 'state') ? input.state : input;
      return { body: writeMiniAppState(store, app.id, payload, { merge: false }) };
    }],
    ['PATCH', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/state$/, async (m, req) => {
      const { store, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      const input = await readJson(req, MINI_APP_BODY_LIMIT);
      const payload = input && typeof input === 'object' && Object.hasOwn(input, 'patch') ? input.patch : input;
      return { body: writeMiniAppState(store, app.id, payload, { merge: true }) };
    }],
    ['DELETE', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/state$/, (m, req) => {
      const { store, app } = requirePublicApp(m[1], { req, requireUnlocked: true });
      return { body: writeMiniAppState(store, app.id, {}, { merge: false }) };
    }],
    ['GET', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/manifest\.webmanifest$/, (m) => {
      const { app } = requirePublicApp(m[1]);
      const token = encodeURIComponent(m[1]);
      const manifest = {
        name: app.title,
        short_name: app.title.slice(0, 18),
        description: app.summary || `${app.title} — shared via Staffmor`,
        start_url: `/a/${token}`,
        scope: `/a/${token}`,
        display: 'standalone',
        background_color: '#F7F8F6',
        theme_color: app.accent_color || '#12372D',
        icons: [
          { src: `/api/mini-app/${token}/icon.svg`, sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
          { src: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
        ],
      };
      return {
        raw: Buffer.from(JSON.stringify(manifest), 'utf8'),
        type: 'application/manifest+json; charset=utf-8',
        headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
      };
    }],
    ['GET', /^\/api\/mini-app\/(ma_[0-9a-f]{48})\/icon\.svg$/, (m) => {
      const { app } = requirePublicApp(m[1]);
      return {
        raw: Buffer.from(buildAppIconSvg(app), 'utf8'),
        type: 'image/svg+xml; charset=utf-8',
        headers: {
          'Cache-Control': 'private, max-age=300',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],

    ['GET', /^\/api\/mini-app-handoff\/(ho_[0-9a-f]{48})\/meta$/, (m) => {
      const found = resolveMiniAppByHandoffToken(workspace, m[1]);
      if (!found) throw refuse(404, 'NOT_FOUND', 'This handoff link is not active.');
      const stateInfo = readMiniAppState(found.store, found.app.id);
      return {
        body: {
          id: found.app.id,
          title: found.app.title,
          recipientName: found.app.recipient_name || '',
          summary: found.app.summary || '',
          icon: found.app.icon || '✨',
          accentColor: found.app.accent_color || '#12372D',
          version: Number(found.app.current_version || 1),
          includeData: found.app.handoff_include_data !== 0,
          hasSavedData: Number(stateInfo.stateBytes || 2) > 2,
          stateBytes: Number(stateInfo.stateBytes || 2),
          detachMode: found.app.handoff_detach_mode || 'on_claim',
          createdAt: found.app.handoff_created_at || found.app.updated_at,
          claimed: found.claimed,
          claimedAt: found.app.handoff_claimed_at || null,
          macDownload: readMacDownloadMeta(downloadsDir),
        },
      };
    }],
    ['GET', /^\/api\/mini-app-handoff\/(ho_[0-9a-f]{48})\/preview$/, (m) => {
      const found = resolveMiniAppByHandoffToken(workspace, m[1]);
      if (!found) throw refuse(404, 'NOT_FOUND', 'This handoff link is not active.');
      if (found.claimed) throw refuse(410, 'HANDOFF_CLAIMED', 'This handoff link has already been claimed by its new owner.');
      const rawHtml = getMiniAppHtml(found.store, found.app);
      const html = injectSdkIntoHtml(rawHtml, buildHostedSdkScript(found.app, { preview: true }));
      return {
        raw: Buffer.from(html, 'utf8'),
        type: 'text/html; charset=utf-8',
        headers: {
          'Content-Security-Policy': MINI_APP_FRAME_CSP,
          'X-Frame-Options': 'SAMEORIGIN',
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],
    ['POST', /^\/api\/mini-app-handoff\/(ho_[0-9a-f]{48})\/claim$/, async (m, req) => {
      const found = resolveMiniAppByHandoffToken(workspace, m[1]);
      if (!found) throw refuse(404, 'NOT_FOUND', 'This handoff link is not active.');
      let input = {};
      try { input = await readJson(req, 4096); } catch { input = {}; }
      const out = claimMiniAppHandoff(found.store, found.app, { claimedBy: input?.claimedBy || '' });
      if (typeof liveTell === 'function') liveTell(found.orgId);
      return { body: out };
    }],
    ['GET', /^\/api\/mini-app-handoff\/(ho_[0-9a-f]{48})\/standalone$/, (m, req, url) => {
      const found = resolveMiniAppByHandoffToken(workspace, m[1]);
      if (!found) throw refuse(404, 'NOT_FOUND', 'This handoff link is not active.');
      if (found.claimed) throw refuse(410, 'HANDOFF_CLAIMED', 'This handoff link has already been claimed by its new owner.');
      const wantClaim = url?.searchParams?.get('claim') === '1';
      let htmlSource = '';
      let initialState = null;
      if (wantClaim) {
        const claimed = claimMiniAppHandoff(found.store, found.app, { claimedBy: 'Standalone HTML copy' });
        htmlSource = claimed.bundle.app.html;
        initialState = claimed.bundle.initialState;
        if (typeof liveTell === 'function') liveTell(found.orgId);
      } else {
        htmlSource = getMiniAppHtml(found.store, found.app);
        initialState = found.app.handoff_include_data !== 0 ? readMiniAppState(found.store, found.app.id).state : null;
      }
      const standalone = injectSdkIntoHtml(htmlSource, buildOfflineSdkScript(found.app, initialState));
      const safeName = (found.app.title.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'mini-app') + '.html';
      return {
        raw: Buffer.from(standalone, 'utf8'),
        type: 'text/html; charset=utf-8',
        headers: {
          'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],
    ['GET', /^\/api\/mini-app-handoff\/(ho_[0-9a-f]{48})\/transfer$/, (m, req, url) => {
      const found = resolveMiniAppByHandoffToken(workspace, m[1]);
      if (!found) throw refuse(404, 'NOT_FOUND', 'This handoff link is not active.');
      if (found.claimed) throw refuse(410, 'HANDOFF_CLAIMED', 'This handoff link has already been claimed by its new owner.');
      const wantClaim = url?.searchParams?.get('claim') === '1';
      let bundle;
      if (wantClaim) {
        const claimed = claimMiniAppHandoff(found.store, found.app, { claimedBy: 'Staffmor transfer bundle' });
        bundle = claimed.bundle;
        if (typeof liveTell === 'function') liveTell(found.orgId);
      } else {
        bundle = buildMiniAppTransferBundle(found.store, found.app, { includeData: found.app.handoff_include_data !== 0 });
      }
      const safeName = (found.app.title.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'mini-app') + '.staffmor-app.json';
      return {
        raw: Buffer.from(JSON.stringify(bundle, null, 2), 'utf8'),
        type: 'application/json; charset=utf-8',
        headers: {
          'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
          'Cache-Control': 'no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],
  ];
}
