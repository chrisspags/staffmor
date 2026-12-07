import {
  createHarness,
  updateHarness,
  deleteHarness,
  listHarnesses,
  listHarnessRuns,
  getHarnessRun,
  runHarness,
} from './harnesses.mjs';

export const HARNESS_ANY_CALLER = Object.freeze([
  'GET ^\\/api\\/orgs\\/([^/]+)\\/harnesses$',
  'GET ^\\/api\\/orgs\\/([^/]+)\\/harnesses\\/([^/]+)\\/runs$',
  'GET ^\\/api\\/orgs\\/([^/]+)\\/harness-runs\\/([^/]+)$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/harnesses\\/([^/]+)\\/run$',
]);

function requireOrgCaller(req, viewer, refuse) {
  if (!req.fromOwner && !viewer?.seatId) {
    throw refuse(403, 'NOT_ALLOWED', 'Harnesses require the owner session or an enabled seat key.');
  }
}

export function harnessesRoutes({ workspace, viewerOf, readJson, obj, ownerOnly, refuse, BODY_LIMIT, liveTell, livePushMessage }) {
  return [
    ['GET', /^\/api\/orgs\/([^/]+)\/harnesses$/, (m, req, url) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const includeDisabled = url.searchParams.get('all') === '1' || url.searchParams.get('includeDisabled') === '1';
      return { body: { harnesses: listHarnesses(store, { includeDisabled }) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/harnesses$/, async (m, req) => {
      if (!req.fromOwner) throw ownerOnly('Only the owner can register a deterministic harness command.');
      const store = workspace.get(m[1]);
      const input = obj(
        await readJson(req, BODY_LIMIT),
        'The harness',
        ['name', 'lane', 'description', 'command', 'cwd', 'scheduleEvery', 'wakeSeatId', 'channelId', 'timeoutSec', 'alertRules', 'receiptMode', 'enabled'],
        ['name', 'command', 'cwd'],
      );
      const harness = createHarness(store, input);
      liveTell(m[1]);
      return { status: 201, body: { harness } };
    }],
    ['PATCH', /^\/api\/orgs\/([^/]+)\/harnesses\/([^/]+)$/, async (m, req) => {
      if (!req.fromOwner) throw ownerOnly('Only the owner can update a deterministic harness.');
      const store = workspace.get(m[1]);
      const input = obj(
        await readJson(req, BODY_LIMIT),
        'The harness update',
        ['lane', 'description', 'command', 'cwd', 'scheduleEvery', 'wakeSeatId', 'channelId', 'timeoutSec', 'alertRules', 'receiptMode', 'enabled'],
        [],
      );
      const harness = updateHarness(store, decodeURIComponent(m[2]), input);
      liveTell(m[1]);
      return { body: { harness } };
    }],
    ['DELETE', /^\/api\/orgs\/([^/]+)\/harnesses\/([^/]+)$/, (m, req) => {
      if (!req.fromOwner) throw ownerOnly('Only the owner can remove or disable a deterministic harness.');
      const store = workspace.get(m[1]);
      const out = deleteHarness(store, decodeURIComponent(m[2]));
      liveTell(m[1]);
      return { body: out };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/harnesses\/([^/]+)\/runs$/, (m, req, url) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const limit = Number(url.searchParams.get('limit') || 30);
      return { body: { runs: listHarnessRuns(store, decodeURIComponent(m[2]), { limit }) } };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/harness-runs\/([^/]+)$/, (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      return { body: { run: getHarnessRun(store, decodeURIComponent(m[2])) } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/harnesses\/([^/]+)\/run$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const raw = await readJson(req, BODY_LIMIT).catch(() => ({}));
      const input = raw && typeof raw === 'object' ? obj(raw, 'The harness run', ['trigger', 'wakeOnFail', 'pipelineId', 'pipelineName', 'cycleDeadlineAt', 'candidateRef', 'baselineRef'], []) : {};
      const out = await runHarness(store, decodeURIComponent(m[2]), {
        trigger: input.trigger || 'manual',
        seatId: viewer?.seatId || null,
        wakeOnFail: input.wakeOnFail !== false,
        pipelineId: input.pipelineId ?? null,
        pipelineName: input.pipelineName ?? null,
        cycleDeadlineAt: input.cycleDeadlineAt ?? null,
        candidateRef: input.candidateRef ?? null,
        baselineRef: input.baselineRef ?? null,
      });
      if (out.wake?.woke && out.wake.message && out.wake.roomId) {
        try { livePushMessage(m[1], out.wake.roomId, out.wake.message); } catch {}
      }
      liveTell(m[1]);
      return { status: 201, body: { run: out.run, wake: { woke: Boolean(out.wake?.woke), ...(out.wake?.suppressedOngoingIncident ? { suppressedOngoingIncident: true } : {}), seatId: out.wake?.seatId || null, messageId: out.wake?.messageId || null } } };
    }],
  ];
}
