import fs from 'node:fs';
import path from 'node:path';
import {
  assertPersonalHubAccess,
  readPersonalHub,
  readHouseholdHub,
  createHubItem,
  updateHubItem,
  deleteHubItem,
  listDismissedHubItems,
  createHubProposal,
  listHubProposals,
  applyHubProposal,
  dismissHubProposal,
  createStaple,
  updateStaple,
  toggleStaple,
  markStoreOrdered,
  applyGroceryReceipt,
  deleteStaple,
  updateHubSettings,
  importIcsToHub,
  syncHubBatch,
  createOrRotateShare,
  revokeShare,
  resolveHouseholdShare,
  upsertFitnessWorkout,
  deleteFitnessWorkout,
  upsertFitnessMetricDay,
  importFitnessPayload,
  createOrRotateFitnessIntake,
  revokeFitnessIntake,
  resolveFitnessIntakeToken,
} from './personal-hub-store.mjs';
import { enrichItemView, computeStapleView } from './personal-hub-core.mjs';

const HOUSEHOLD_API_RE = /^\/api\/household\/(sh_[0-9a-f]{48})(\/|$)/;
const HOUSEHOLD_PAGE_RE = /^\/h\/(sh_[0-9a-f]{48})\/?$/;
const FITNESS_INTAKE_API_RE = /^\/api\/fitness-intake\/(fi_[0-9a-f]{48})\/?$/;
const FITNESS_CONNECT_PAGE_RE = /^\/f\/(fi_[0-9a-f]{48})\/?$/;
const FITNESS_IMPORT_LIMIT = 12 * 1024 * 1024;

export const FITNESS_INTAKE_CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Fitness-Source',
  'Access-Control-Max-Age': '86400',
});

function readRawText(req, maxBytes = FITNESS_IMPORT_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > maxBytes) {
        done = true;
        const err = new Error(`Fitness payload must be ${Math.round(maxBytes / (1024 * 1024))} MB or smaller.`);
        err.status = 413;
        err.code = 'BODY_TOO_LARGE';
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!done) {
        done = true;
        resolve(Buffer.concat(chunks).toString('utf8'));
      }
    });
    req.on('error', (e) => {
      if (!done) {
        done = true;
        reject(e);
      }
    });
  });
}

export const PERSONAL_HUB_ANY_CALLER = Object.freeze([
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/items$',
  'PATCH ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/items\\/([^/]+)$',
  'DELETE ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/items\\/([^/]+)$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/staples$',
  'PATCH ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/staples\\/([^/]+)$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/staples\\/([^/]+)\\/toggle$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/staples\\/mark-ordered$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/staples\\/receipt$',
  'DELETE ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/staples\\/([^/]+)$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/settings$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/ics-import$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/sync$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/proposals$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/fitness\\/workouts$',
  'DELETE ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/fitness\\/workouts\\/([^/]+)$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/fitness\\/metrics$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/personal-hub\\/fitness\\/import$',
  'POST ^\\/api\\/fitness-intake\\/(fi_[0-9a-f]{48})\\/?$',
  'POST ^\\/api\\/household\\/(sh_[0-9a-f]{48})\\/staples$',
  'POST ^\\/api\\/household\\/(sh_[0-9a-f]{48})\\/staples\\/([^/]+)\\/toggle$',
  'POST ^\\/api\\/household\\/(sh_[0-9a-f]{48})\\/staples\\/mark-ordered$',
  'POST ^\\/api\\/household\\/(sh_[0-9a-f]{48})\\/items$',
  'POST ^\\/api\\/household\\/(sh_[0-9a-f]{48})\\/items\\/([^/]+)\\/toggle$',
  'POST ^\\/api\\/household\\/(sh_[0-9a-f]{48})\\/fridge-audit$',
]);

export function isHouseholdApiPath(pathname) {
  return HOUSEHOLD_API_RE.test(String(pathname || ''));
}

export function isFitnessIntakeApiPath(pathname) {
  return FITNESS_INTAKE_API_RE.test(String(pathname || ''));
}

export function matchFitnessIntakeApiToken(pathname) {
  const m = FITNESS_INTAKE_API_RE.exec(String(pathname || ''));
  return m ? m[1] : null;
}

export function matchFitnessConnectPageToken(pathname) {
  const m = FITNESS_CONNECT_PAGE_RE.exec(String(pathname || ''));
  return m ? m[1] : null;
}

export function matchHouseholdPageToken(pathname) {
  const m = HOUSEHOLD_PAGE_RE.exec(String(pathname || ''));
  return m ? m[1] : null;
}

export function serveFitnessConnectPage({ req, res, token, workspace, publicDir, build, securityHeaders }) {
  const found = resolveFitnessIntakeToken(workspace, token);
  if (!found) {
    const html =
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta name="robots" content="noindex, nofollow"><meta name="color-scheme" content="light dark">' +
      '<title>Fitness connect link unavailable</title></head><body><h1>This fitness connect link is not active.</h1>' +
      '<p>Open Staffmor Personal → Fitness to generate a fresh link.</p></body></html>';
    res.writeHead(404, {
      ...securityHeaders,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Length': Buffer.byteLength(html),
    });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  const raw = fs.readFileSync(path.join(publicDir, 'fitness-connect.html'), 'utf8');
  const html = raw.replaceAll('__STAFFMOR_BUILD__', build);
  const buf = Buffer.from(html, 'utf8');
  res.writeHead(200, {
    ...securityHeaders,
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Length': buf.length,
  });
  return res.end(req.method === 'HEAD' ? undefined : buf);
}

export function serveHouseholdPage({ req, res, token, workspace, publicDir, build, securityHeaders }) {
  const found = resolveHouseholdShare(workspace, token);
  if (!found) {
    const html =
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Household link unavailable</title></head><body><h1>This household link is not active.</h1>' +
      '<p>Ask the owner for a fresh link from Staffmor Personal.</p></body></html>';
    res.writeHead(404, {
      ...securityHeaders,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Length': Buffer.byteLength(html),
    });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  const raw = fs.readFileSync(path.join(publicDir, 'household.html'), 'utf8');
  const html = raw.replaceAll('__STAFFMOR_BUILD__', build);
  const buf = Buffer.from(html, 'utf8');
  res.writeHead(200, {
    ...securityHeaders,
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Length': buf.length,
  });
  return res.end(req.method === 'HEAD' ? undefined : buf);
}

export function personalHubRoutes({ workspace, viewerOf, readJson, refuse, BODY_LIMIT, liveTell }) {
  const requireHub = (req, orgId, { ownerOnly = false, ownerOnlyMessage = 'Only the owner can manage the Household share link.' } = {}) => {
    const store = workspace.get(orgId);
    if (ownerOnly && !req.fromOwner) {
      throw refuse(403, 'OWNER_ONLY', ownerOnlyMessage);
    }
    const viewer = req.fromOwner ? null : viewerOf(req, store);
    const access = assertPersonalHubAccess(store, { fromOwner: req.fromOwner === true, viewer });
    return { store, access };
  };

  const requireShare = (token) => {
    const found = resolveHouseholdShare(workspace, token);
    if (!found) throw refuse(404, 'NOT_FOUND', 'This household link is not active.');
    return found;
  };

  return [
    ['GET', /^\/api\/orgs\/([^/]+)\/personal-hub$/, (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      return { body: readPersonalHub(store, { includeShareToken: access.isOwner }) };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/personal-hub\/dismissed$/, (m, req, url) => {
      const { store } = requireHub(req, m[1]);
      const limit = url?.searchParams?.get('limit');
      const items = listDismissedHubItems(store, { limit: limit ? Number(limit) : 100 });
      return { body: { items, count: items.length } };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/personal-hub\/proposals$/, (m, req, url) => {
      const { store } = requireHub(req, m[1]);
      const status = url?.searchParams?.get('status') || 'pending';
      const limit = url?.searchParams?.get('limit');
      const proposals = listHubProposals(store, { status, limit: limit ? Number(limit) : 30 });
      return { body: { proposals } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/proposals$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, Math.max(BODY_LIMIT || 0, 512 * 1024));
      const seat = access.seatId && typeof store.seat === 'function' ? store.seat(access.seatId) : null;
      const proposal = createHubProposal(store, input, {
        actor: access.actor,
        seatId: access.seatId || null,
        seatName: seat?.name || '',
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { proposal, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/proposals\/([^/]+)\/apply$/, (m, req) => {
      const { store, access } = requireHub(req, m[1], {
        ownerOnly: true,
        ownerOnlyMessage: 'Only the owner can apply proposed changes to Personal Hub.',
      });
      const out = applyHubProposal(store, m[2], { actor: access.actor });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: true }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/proposals\/([^/]+)\/dismiss$/, (m, req) => {
      const { store, access } = requireHub(req, m[1], {
        ownerOnly: true,
        ownerOnlyMessage: 'Only the owner can dismiss Personal Hub proposals.',
      });
      const out = dismissHubProposal(store, m[2], { actor: access.actor });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: true }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/items$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, BODY_LIMIT);
      const item = createHubItem(store, input, { actor: access.actor });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { item: enrichItemView(item), hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['PATCH', /^\/api\/orgs\/([^/]+)\/personal-hub\/items\/([^/]+)$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, BODY_LIMIT);
      const item = updateHubItem(store, m[2], input, { actor: access.actor });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { item: enrichItemView(item), hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['DELETE', /^\/api\/orgs\/([^/]+)\/personal-hub\/items\/([^/]+)$/, (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const out = deleteHubItem(store, m[2]);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/staples$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, BODY_LIMIT);
      const staple = createStaple(store, input, { actor: access.actor });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { staple: computeStapleView(staple), hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['PATCH', /^\/api\/orgs\/([^/]+)\/personal-hub\/staples\/([^/]+)$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, BODY_LIMIT);
      const staple = updateStaple(store, m[2], input, { actor: access.actor });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { staple: computeStapleView(staple), hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/staples\/([^/]+)\/toggle$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, 4096);
      const staple = toggleStaple(store, m[2], {
        action: input?.action || 'toggle',
        actor: access.actor,
        daysAgo: input?.daysAgo ?? null,
        lastBoughtAt: input?.lastBoughtAt ?? null,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { staple: computeStapleView(staple), hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/staples\/mark-ordered$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, 4096);
      const out = markStoreOrdered(store, { storeName: input?.store || null, actor: access.actor });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/staples\/receipt$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, 256 * 1024);
      const out = applyGroceryReceipt(store, {
        text: input?.text ?? input?.receipt ?? '',
        store: input?.store || 'Whole Foods',
        addUnknown: Boolean(input?.addUnknown),
        actor: access.actor,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['DELETE', /^\/api\/orgs\/([^/]+)\/personal-hub\/staples\/([^/]+)$/, (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const out = deleteStaple(store, m[2]);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/settings$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, 512 * 1024);
      const settings = updateHubSettings(store, input, { actor: access.actor });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { settings, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/ics-import$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, 1024 * 1024);
      const out = importIcsToHub(store, {
        icsText: input?.icsText ?? input?.ics ?? '',
        windowDays: input?.windowDays ?? 60,
        visibility: input?.visibility || 'household',
        source: input?.source || 'ics',
        actor: access.actor,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/sync$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, Math.max(BODY_LIMIT || 0, 512 * 1024));
      const out = syncHubBatch(store, {
        items: input?.items ?? [],
        staples: input?.staples ?? [],
        workouts: input?.workouts ?? [],
        metrics: input?.metrics ?? [],
        householdName: input?.householdName,
        nutrition: input?.nutrition,
        source: input?.source || access.actor,
        verifiedAt: input?.verifiedAt || null,
        actor: access.actor,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/fitness\/workouts$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, BODY_LIMIT);
      const out = upsertFitnessWorkout(store, input, { actor: access.actor, defaultSource: input?.source || 'manual' });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: out.created ? 201 : 200, body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['DELETE', /^\/api\/orgs\/([^/]+)\/personal-hub\/fitness\/workouts\/([^/]+)$/, (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const out = deleteFitnessWorkout(store, m[2]);
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/fitness\/metrics$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, BODY_LIMIT);
      const metric = upsertFitnessMetricDay(store, input, { actor: access.actor, defaultSource: input?.source || 'manual' });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { metric, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/fitness\/import$/, async (m, req) => {
      const { store, access } = requireHub(req, m[1]);
      const input = await readJson(req, FITNESS_IMPORT_LIMIT);
      const rawContent = input?.content ?? input?.payload ?? input?.data ?? input;
      const out = importFitnessPayload(store, rawContent, {
        format: input?.format || 'auto',
        defaultSource: input?.source || 'apple_health',
        windowDays: Number(input?.windowDays) || 90,
        actor: access.actor,
      });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: access.isOwner }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/fitness\/intake-token$/, async (m, req) => {
      const { store } = requireHub(req, m[1], { ownerOnly: true });
      const input = await readJson(req, 4096);
      if (input?.action === 'revoke') {
        const out = revokeFitnessIntake(store);
        if (typeof liveTell === 'function') liveTell(m[1]);
        return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: true }) } };
      }
      const intake = createOrRotateFitnessIntake(store, { label: input?.label || 'Fitness intake' });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { intake, hub: readPersonalHub(store, { includeShareToken: true }) } };
    }],
    ['POST', /^\/api\/fitness-intake\/(fi_[0-9a-f]{48})\/?$/, async (m, req) => {
      const found = resolveFitnessIntakeToken(workspace, m[1]);
      if (!found) throw refuse(404, 'NOT_FOUND', 'This fitness intake link is not active.');
      const rawText = await readRawText(req, FITNESS_IMPORT_LIMIT);
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      const defaultSource = reqUrl.searchParams.get('source') || req.headers['x-fitness-source'] || 'apple_health';
      const format = reqUrl.searchParams.get('format') || 'auto';
      const out = importFitnessPayload(found.store, rawText, {
        format,
        defaultSource,
        windowDays: Number(reqUrl.searchParams.get('windowDays')) || 90,
        actor: 'intake',
      });
      if (typeof liveTell === 'function') liveTell(found.orgId);
      return {
        status: 201,
        body: { ok: true, ...out },
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store, max-age=0',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/personal-hub\/share$/, async (m, req) => {
      const { store } = requireHub(req, m[1], { ownerOnly: true });
      const input = await readJson(req, 4096);
      if (input?.action === 'revoke') {
        const out = revokeShare(store);
        if (typeof liveTell === 'function') liveTell(m[1]);
        return { body: { ...out, hub: readPersonalHub(store, { includeShareToken: true }) } };
      }
      const share = createOrRotateShare(store, { label: input?.label || 'Partner link' });
      if (typeof liveTell === 'function') liveTell(m[1]);
      return { status: 201, body: { share, hub: readPersonalHub(store, { includeShareToken: true }) } };
    }],

    ['GET', /^\/api\/household\/(sh_[0-9a-f]{48})$/, (m) => {
      const { store } = requireShare(m[1]);
      return {
        body: readHouseholdHub(store),
        headers: { 'Cache-Control': 'no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow' },
      };
    }],
    ['POST', /^\/api\/household\/(sh_[0-9a-f]{48})\/staples$/, async (m, req) => {
      const { store, orgId } = requireShare(m[1]);
      const input = await readJson(req, 16384);
      const staple = createStaple(store, { ...input, status: input?.status || 'need' }, { actor: 'partner' });
      if (typeof liveTell === 'function') liveTell(orgId);
      return { status: 201, body: { staple: computeStapleView(staple), household: readHouseholdHub(store) } };
    }],
    ['POST', /^\/api\/household\/(sh_[0-9a-f]{48})\/staples\/([^/]+)\/toggle$/, async (m, req) => {
      const { store, orgId } = requireShare(m[1]);
      const input = await readJson(req, 4096);
      const staple = toggleStaple(store, m[2], {
        action: input?.action || 'toggle',
        actor: 'partner',
        daysAgo: input?.daysAgo ?? null,
        lastBoughtAt: input?.lastBoughtAt ?? null,
      });
      if (typeof liveTell === 'function') liveTell(orgId);
      return { body: { staple: computeStapleView(staple), household: readHouseholdHub(store) } };
    }],
    ['POST', /^\/api\/household\/(sh_[0-9a-f]{48})\/staples\/mark-ordered$/, async (m, req) => {
      const { store, orgId } = requireShare(m[1]);
      const input = await readJson(req, 4096);
      const out = markStoreOrdered(store, { storeName: input?.store || null, actor: 'partner' });
      if (typeof liveTell === 'function') liveTell(orgId);
      return { body: { ...out, household: readHouseholdHub(store) } };
    }],
    ['POST', /^\/api\/household\/(sh_[0-9a-f]{48})\/items$/, async (m, req) => {
      const { store, orgId } = requireShare(m[1]);
      const input = await readJson(req, 16384);
      const item = createHubItem(store, input, { actor: 'partner', forceVisibility: 'household' });
      if (typeof liveTell === 'function') liveTell(orgId);
      return { status: 201, body: { item: enrichItemView(item), household: readHouseholdHub(store) } };
    }],
    ['POST', /^\/api\/household\/(sh_[0-9a-f]{48})\/items\/([^/]+)\/toggle$/, async (m, req) => {
      const { store, orgId } = requireShare(m[1]);
      const input = await readJson(req, 4096);
      const patch = {};
      if (input?.status === 'open' || input?.status === 'in_progress' || input?.status === 'done') {
        patch.status = input.status;
      }
      if (typeof input?.calendarAdded === 'boolean') {
        const current = readPersonalHub(store).items.find((x) => x.id === m[2] && x.visibility === 'household');
        const nextMeta = { ...(current?.meta || {}) };
        if (input.calendarAdded) nextMeta.calendarAddedAt = new Date().toISOString();
        else delete nextMeta.calendarAddedAt;
        patch.meta = nextMeta;
      }
      if (!Object.keys(patch).length) patch.status = 'done';
      const item = updateHubItem(store, m[2], patch, { actor: 'partner', householdOnly: true });
      if (typeof liveTell === 'function') liveTell(orgId);
      return { body: { item: enrichItemView(item), household: readHouseholdHub(store) } };
    }],
    ['POST', /^\/api\/household\/(sh_[0-9a-f]{48})\/fridge-audit$/, async (m, req) => {
      const { store, orgId } = requireShare(m[1]);
      const input = await readJson(req, 512 * 1024);
      updateHubSettings(store, {
        fridgeAudit: {
          note: input?.note || '',
          photoDataUrl: input?.photoDataUrl || null,
          by: 'partner',
        },
      });
      if (typeof liveTell === 'function') liveTell(orgId);
      return { status: 201, body: { household: readHouseholdHub(store) } };
    }],
  ];
}
