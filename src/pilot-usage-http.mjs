import {
  getPilotUsageConfig,
  setPilotUsageOptIn,
  computeWeeklyUsage,
  sendOptInWeeklyUsage,
  verifyPilotIngestToken,
  ingestPilotUsageReport,
  listPilotUsageReports,
} from './pilot-usage.mjs';

export const PILOT_USAGE_ANY_CALLER = Object.freeze([
  'GET ^\\/api\\/orgs\\/([^/]+)\\/pilot-usage$',
  'GET ^\\/api\\/orgs\\/([^/]+)\\/pilot-usage\\/reports$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pilot-usage\\/reports$',
]);

export function isPilotUsageIngestPath(pathname) {
  return /^\/api\/orgs\/[^/]+\/pilot-usage\/reports$/.test(String(pathname || ''));
}

function requireNonCustomerCaller(req, viewer, store, refuse) {
  if (req.fromOwner) return;
  if (!viewer?.seatId) throw refuse(403, 'NOT_ALLOWED', 'Pilot usage requires the owner session or an enabled seat key.');
  if (typeof store.sharedOnly === 'function' && store.sharedOnly(viewer.seatId)) {
    throw refuse(403, 'NOT_ALLOWED', 'Customer-facing seats cannot read internal usage summaries.');
  }
}

export function pilotUsageRoutes({ workspace, viewerOf, readJson, obj, ownerOnly, refuse, BODY_LIMIT, liveTell }) {
  return [
    ['GET', /^\/api\/orgs\/([^/]+)\/pilot-usage$/, (m, req, url) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireNonCustomerCaller(req, viewer, store, refuse);
      const days = Number(url.searchParams.get('days') || 7);
      return {
        body: {
          config: getPilotUsageConfig(store),
          summary: computeWeeklyUsage(store, { days }),
        },
      };
    }],
    ['PUT', /^\/api\/orgs\/([^/]+)\/pilot-usage\/opt-in$/, async (m, req) => {
      if (!req.fromOwner) throw ownerOnly('Only the owner can change opt-in weekly usage settings.');
      const store = workspace.get(m[1]);
      const input = obj(
        await readJson(req, BODY_LIMIT),
        'The opt-in settings',
        ['optIn', 'label', 'reportUrl', 'reportToken', 'rotateIngestToken'],
        [],
      );
      const out = setPilotUsageOptIn(store, input);
      liveTell(m[1]);
      return { body: out };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pilot-usage\/send$/, async (m, req) => {
      if (!req.fromOwner) throw ownerOnly('Only the owner can send an opt-in weekly usage report.');
      const store = workspace.get(m[1]);
      const raw = await readJson(req, BODY_LIMIT).catch(() => ({}));
      const input = raw && typeof raw === 'object' ? obj(raw, 'The send options', ['days'], []) : {};
      const out = await sendOptInWeeklyUsage(store, { days: input.days ?? 7 });
      liveTell(m[1]);
      return { body: out };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/pilot-usage\/reports$/, (m, req, url) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireNonCustomerCaller(req, viewer, store, refuse);
      const limit = Number(url.searchParams.get('limit') || 100);
      return { body: listPilotUsageReports(store, { limit }) };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pilot-usage\/reports$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const auth = String(req.headers.authorization || '');
      const bearer = /^Bearer (\S+)$/.exec(auth)?.[1] || '';
      const validToken = verifyPilotIngestToken(store, bearer);
      if (!validToken) {
        const viewer = viewerOf(req, store);
        requireNonCustomerCaller(req, viewer, store, refuse);
      }
      const payload = await readJson(req, BODY_LIMIT);
      const report = ingestPilotUsageReport(store, payload);
      liveTell(m[1]);
      return { status: 201, body: { report } };
    }],
  ];
}
