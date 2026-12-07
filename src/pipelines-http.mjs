import {
  listPipelines,
  getPipeline,
  upsertPipeline,
  recordPipelineChampion,
  rolloverPipeline,
  clearPipelineCarryover,
  deletePipeline,
  dismissDiscoveredHandoff,
  sweepDeliveryPipelines,
  reconcilePipelineDiscovery,
  flushPendingDecisionWakes,
} from './pipelines.mjs';

export const PIPELINE_ANY_CALLER = Object.freeze([
  'GET ^\\/api\\/orgs\\/([^/]+)\\/pipelines$',
  'GET ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/([^/]+)$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pipelines$',
  'PATCH ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/([^/]+)$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/([^/]+)\\/champion$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/([^/]+)\\/rollover$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/([^/]+)\\/carryover\\/clear$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/discovered\\/([^/]+)\\/dismiss$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/sweep$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/reconcile$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/wakes\\/flush$',
  'DELETE ^\\/api\\/orgs\\/([^/]+)\\/pipelines\\/([^/]+)$',
]);

function requireOrgCaller(req, viewer, refuse) {
  if (!req.fromOwner && !viewer?.seatId && !viewer?.staffmor) {
    throw refuse(403, 'NOT_ALLOWED', 'Delivery pipelines require the owner session or an enabled seat key.');
  }
}

export function pipelinesRoutes({ workspace, viewerOf, readJson, readBody, obj, refuse, BODY_LIMIT, usage, liveTell, livePushMessage }) {
  return [
    ['GET', /^\/api\/orgs\/([^/]+)\/pipelines$/, (m, req, url) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const product = url.searchParams.get('product') || null;
      const includeDisabled = url.searchParams.get('all') === '1' || url.searchParams.get('includeDisabled') === '1';
      return { body: listPipelines(store, { product, includeDisabled }) };
    }],
    ['GET', /^\/api\/orgs\/([^/]+)\/pipelines\/([^/]+)$/, (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      return { body: getPipeline(store, decodeURIComponent(m[2])) };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pipelines$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const input = obj(
        await readJson(req, BODY_LIMIT),
        'The delivery pipeline',
        [
          'id', 'name', 'title', 'product', 'cadence', 'deadlineAt',
          'ownerSeatId', 'ownerSeat', 'releaseSeatId', 'releaseSeat',
          'coordinatorSeatId', 'coordinatorSeat', 'channelId', 'channel',
          'harnessId', 'baselineRef', 'baselineScore', 'milestones', 'config', 'notes', 'enabled',
        ],
        ['name'],
      );
      const out = upsertPipeline(store, input, { viewer });
      liveTell(m[1]);
      return { status: out.created ? 201 : 200, body: out };
    }],
    ['PATCH', /^\/api\/orgs\/([^/]+)\/pipelines\/([^/]+)$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const input = obj(
        await readJson(req, BODY_LIMIT),
        'The delivery pipeline update',
        [
          'title', 'product', 'cadence', 'deadlineAt',
          'ownerSeatId', 'ownerSeat', 'releaseSeatId', 'releaseSeat',
          'coordinatorSeatId', 'coordinatorSeat', 'channelId', 'channel',
          'harnessId', 'baselineRef', 'baselineScore', 'milestones', 'config', 'notes', 'enabled',
        ],
        [],
      );
      const out = upsertPipeline(store, { ...input, id: decodeURIComponent(m[2]) }, { viewer });
      liveTell(m[1]);
      return { body: out };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pipelines\/([^/]+)\/champion$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const input = obj(
        await readJson(req, BODY_LIMIT),
        'The pipeline champion update',
        ['ref', 'summary', 'score', 'state', 'harnessRunId', 'approveItemId', 'releaseId', 'decisionNote', 'liveVerifiedArtifact'],
        [],
      );
      const out = recordPipelineChampion(store, decodeURIComponent(m[2]), input, {
        viewer,
        onMessage: (chId, msg) => { try { livePushMessage(m[1], chId, msg); } catch {} },
      });
      liveTell(m[1]);
      return { body: out };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pipelines\/([^/]+)\/rollover$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const rawBody = await readBody(req, BODY_LIMIT);
      const input = rawBody.trim() ? obj(JSON.parse(rawBody), 'The pipeline rollover', ['nextDeadlineAt', 'newBaselineRef', 'newBaselineScore'], []) : {};
      const out = rolloverPipeline(store, decodeURIComponent(m[2]), {
        ...input,
        viewer,
        onMessage: (chId, msg) => { try { livePushMessage(m[1], chId, msg); } catch {} },
      });
      liveTell(m[1]);
      return { body: out };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pipelines\/([^/]+)\/carryover\/clear$/, (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const out = clearPipelineCarryover(store, decodeURIComponent(m[2]), { viewer });
      liveTell(m[1]);
      return { body: out };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pipelines\/reconcile$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const rawBody = await readBody(req, BODY_LIMIT);
      const input = rawBody.trim()
        ? obj(JSON.parse(rawBody), 'The pipeline discovery reconcile', ['handoffDir', 'deployQueueDir', 'product', 'lookbackDays', 'notify'], [])
        : {};
      const out = await reconcilePipelineDiscovery(store, {
        handoffDir: input.handoffDir ?? null,
        deployQueueDir: input.deployQueueDir ?? null,
        product: input.product ?? null,
        lookbackDays: input.lookbackDays ?? 8,
        notify: input.notify === true,
        onMessage: (chId, msg) => { try { livePushMessage(m[1], chId, msg); } catch {} },
      });
      liveTell(m[1]);
      return { body: out };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pipelines\/discovered\/([^/]+)\/dismiss$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const rawBody = await readBody(req, BODY_LIMIT);
      const input = rawBody.trim()
        ? obj(JSON.parse(rawBody), 'The discovered handoff dismissal', ['reason', 'restore'], [])
        : {};
      const out = dismissDiscoveredHandoff(store, decodeURIComponent(m[2]), {
        reason: input.reason ?? null,
        restore: input.restore === true,
        viewer: req.fromOwner ? { owner: true } : viewer,
      });
      liveTell(m[1]);
      return { body: out };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pipelines\/wakes\/flush$/, (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const flushed = flushPendingDecisionWakes(store, {
        onMessage: (chId, msg) => { try { livePushMessage(m[1], chId, msg); } catch {} },
      });
      if (flushed.length) liveTell(m[1]);
      return { body: { flushed } };
    }],
    ['POST', /^\/api\/orgs\/([^/]+)\/pipelines\/sweep$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const rawBody = await readBody(req, BODY_LIMIT);
      const input = rawBody.trim() ? obj(JSON.parse(rawBody), 'The pipeline sweep', ['now'], []) : {};
      const nowMs = input.now != null ? (typeof input.now === 'number' ? input.now : Date.parse(String(input.now))) : store.clock().getTime();
      const usageSnap = typeof usage?.snapshot === 'function' ? usage.snapshot() : null;
      const out = sweepDeliveryPipelines(store, {
        now: Number.isFinite(nowMs) ? nowMs : store.clock().getTime(),
        usageSnapshot: usageSnap,
        onMessage: (chId, msg) => { try { livePushMessage(m[1], chId, msg); } catch {} },
      });
      if (out.acted.length) liveTell(m[1]);
      return { body: out };
    }],
    ['DELETE', /^\/api\/orgs\/([^/]+)\/pipelines\/([^/]+)$/, (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const out = deletePipeline(store, decodeURIComponent(m[2]));
      liveTell(m[1]);
      return { body: out };
    }],
  ];
}
