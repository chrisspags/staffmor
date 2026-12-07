import {
  rankSeatsForSwarm,
  selectSeatsForSwarm,
  planSwarmAllocation,
  resolveDefaultCoordinatorSeat,
  parseSwarmSlashCommand,
  listSwarms,
  getSwarm,
  getSwarmTree,
  createSwarm,
  addSwarmWorker,
  reportSwarmWorker,
  failoverSwarmWorker,
  upsertSwarmSubagents,
  recordSwarmFinding,
  branchSwarm,
  heartbeatSwarmWorker,
  verifySwarm,
  synthesizeSwarm,
  stopSwarm,
} from './swarms-store.mjs';

export const SWARM_ANY_CALLER = Object.freeze([
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/workers$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/workers\\/([^/]+)\\/report$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/workers\\/([^/]+)\\/failover$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/workers\\/([^/]+)\\/subagents$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/workers\\/([^/]+)\\/heartbeat$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/findings$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/branch$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/verify$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/synthesize$',
  'POST ^\\/api\\/orgs\\/([^/]+)\\/swarms\\/([^/]+)\\/stop$',
]);

function requireOrgCaller(req, viewer, refuse) {
  if (!req.fromOwner && !viewer?.seatId) {
    throw refuse(401, 'SEAT_KEY', 'Staffmor Swarms requires the owner session or an enabled seat key.');
  }
}

export function swarmsRoutes({ workspace, viewerOf, readJson, refuse, BODY_LIMIT, usage, liveTell, livePushMessage }) {
  const onMsgFor = (orgId) => (chId, msg) => {
    try { livePushMessage(orgId, chId, msg); } catch {}
  };

  return [
    ['GET', /^\/api\/orgs\/([^/]+)\/swarms\/roster$/, (m, req, url) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const snap = usage?.snapshot ? usage.snapshot() : null;
      const mode = url.searchParams.get('mode') || 'excess';
      const scale = url.searchParams.get('scale') || 'focused';
      const targetAgents = Number(url.searchParams.get('targetAgents') || 0) || null;
      const count = Number(url.searchParams.get('count') || 0) || null;
      const goal = url.searchParams.get('goal') || '';
      const providerDiversity = url.searchParams.get('providerDiversity') !== '0' && url.searchParams.get('providerDiversity') !== 'false';
      const crossModelMatrix = url.searchParams.get('crossModelMatrix') !== '0' && url.searchParams.get('crossModelMatrix') !== 'false';
      const includePersonal = url.searchParams.get('includePersonal') === '1' || url.searchParams.get('includePersonal') === 'true';
      const includeProtected = url.searchParams.get('includeProtected') === '1' || url.searchParams.get('includeProtected') === 'true';
      const allowThrottled = url.searchParams.get('allowThrottled') === '1' || url.searchParams.get('allowThrottled') === 'true';
      const coordinatorParam = url.searchParams.get('coordinator') || '';
      const preferredProviders = (url.searchParams.get('providers') || '').split(',').map((s) => s.trim()).filter(Boolean);
      const excludeSeatIds = (url.searchParams.get('exclude') || '').split(',').map((s) => s.trim()).filter(Boolean);

      const defaultCoord = resolveDefaultCoordinatorSeat(store, { explicit: coordinatorParam || null });
      const effectiveExclude = defaultCoord ? [...new Set([...excludeSeatIds, defaultCoord.id])] : excludeSeatIds;

      const ranked = rankSeatsForSwarm(store, snap, {
        mode,
        scale,
        goal,
        includePersonal,
        includeProtected,
        allowThrottled,
        preferredProviders,
        excludeSeatIds: effectiveExclude,
      });
      const plan = planSwarmAllocation(ranked, {
        scale,
        targetAgents,
        workerCount: count,
        providerDiversity,
        crossModelMatrix,
        excludeSeatIds: effectiveExclude,
      });
      const allCoordinators = (store.snapshot().seats || [])
        .filter((s) => s && s.enabled && !s.staffmor && !s.sharedOnly)
        .map((s) => ({ seatId: s.id, seatName: s.name, job: s.job || '' }));
      return {
        body: {
          mode,
          scale: plan.scale,
          targetAgents: plan.targetAgents,
          squadCount: plan.squadCount,
          modelMix: plan.modelMix,
          providerDiversity,
          crossModelMatrix,
          includePersonal,
          defaultCoordinator: defaultCoord ? { seatId: defaultCoord.id, seatName: defaultCoord.name, job: defaultCoord.job || '' } : null,
          coordinators: allCoordinators,
          pacingSummary: snap?.pacing?.summaryLine || '',
          pacingMode: snap?.pacing?.mode || 'no-data',
          usageAsOf: snap?.now || null,
          recommendedIds: plan.squads.map((r) => r.seatId),
          recommended: plan.squads,
          roster: ranked,
        },
      };
    }],

    ['GET', /^\/api\/orgs\/([^/]+)\/swarms$/, (m, req, url) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const status = url.searchParams.get('status') || null;
      const limit = Number(url.searchParams.get('limit') || 25);
      const snap = usage?.snapshot ? usage.snapshot() : null;
      const mode = url.searchParams.get('mode') || 'excess';
      const ranked = rankSeatsForSwarm(store, snap, { mode });
      const recommended = selectSeatsForSwarm(ranked, { count: 3, providerDiversity: true });
      return {
        body: {
          swarms: listSwarms(store, { status, limit }),
          pacingSummary: snap?.pacing?.summaryLine || '',
          pacingMode: snap?.pacing?.mode || 'no-data',
          usageAsOf: snap?.now || null,
          recommendedIds: recommended.map((r) => r.seatId),
          roster: ranked,
        },
      };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw refuse(400, 'INVALID_BODY', 'Provide a JSON object to start a swarm.');
      }

      let merged = { ...body };
      if (typeof body.command === 'string' && body.command.trim()) {
        const parsed = parseSwarmSlashCommand(body.command);
        if (parsed && parsed.goal) {
          merged = {
            ...parsed,
            ...body,
            goal: body.goal || parsed.goal,
          };
        }
      }

      const snap = usage?.snapshot ? usage.snapshot() : null;
      const swarm = createSwarm(store, merged, {
        usageSnapshot: snap,
        viewer,
        onMessage: onMsgFor(m[1]),
      });
      liveTell(m[1]);
      return { status: 201, body: { swarm } };
    }],

    ['GET', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)$/, (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const swarm = getSwarm(store, decodeURIComponent(m[2]), { includeEvents: true, includeMessages: true });
      return { body: { swarm } };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/workers$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const snap = usage?.snapshot ? usage.snapshot() : null;
      const out = addSwarmWorker(store, decodeURIComponent(m[2]), body || {}, {
        usageSnapshot: snap,
        viewer,
        onMessage: onMsgFor(m[1]),
      });
      liveTell(m[1]);
      return { status: 201, body: out };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/workers\/([^/]+)\/report$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const swarm = reportSwarmWorker(store, decodeURIComponent(m[2]), decodeURIComponent(m[3]), body || {}, {
        viewer,
        onMessage: onMsgFor(m[1]),
      });
      liveTell(m[1]);
      return { body: { swarm } };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/workers\/([^/]+)\/failover$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const snap = usage?.snapshot ? usage.snapshot() : null;
      const out = failoverSwarmWorker(store, decodeURIComponent(m[2]), decodeURIComponent(m[3]), body || {}, {
        usageSnapshot: snap,
        viewer,
        onMessage: onMsgFor(m[1]),
      });
      liveTell(m[1]);
      return { body: out };
    }],

    ['GET', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/tree$/, (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const tree = getSwarmTree(store, decodeURIComponent(m[2]));
      return { body: { tree } };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/workers\/([^/]+)\/subagents$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const swarm = upsertSwarmSubagents(store, decodeURIComponent(m[2]), decodeURIComponent(m[3]), body || {}, { viewer });
      liveTell(m[1]);
      return { body: { swarm } };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/findings$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const out = recordSwarmFinding(store, decodeURIComponent(m[2]), body || {}, { viewer });
      liveTell(m[1]);
      return { status: 201, body: out };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/branch$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const snap = usage?.snapshot ? usage.snapshot() : null;
      const out = branchSwarm(store, decodeURIComponent(m[2]), body || {}, {
        usageSnapshot: snap,
        viewer,
        onMessage: onMsgFor(m[1]),
      });
      liveTell(m[1]);
      return { status: 201, body: out };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/workers\/([^/]+)\/heartbeat$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const swarm = heartbeatSwarmWorker(store, decodeURIComponent(m[2]), decodeURIComponent(m[3]), body || {}, { viewer });
      liveTell(m[1]);
      return { body: { swarm } };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/verify$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const swarm = verifySwarm(store, decodeURIComponent(m[2]), body || {}, {
        viewer,
        onMessage: onMsgFor(m[1]),
      });
      liveTell(m[1]);
      return { body: { swarm } };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/synthesize$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const swarm = synthesizeSwarm(store, decodeURIComponent(m[2]), body || {}, {
        viewer,
        onMessage: onMsgFor(m[1]),
      });
      liveTell(m[1]);
      return { body: { swarm } };
    }],

    ['POST', /^\/api\/orgs\/([^/]+)\/swarms\/([^/]+)\/stop$/, async (m, req) => {
      const store = workspace.get(m[1]);
      const viewer = viewerOf(req, store);
      requireOrgCaller(req, viewer, refuse);
      const body = await readJson(req, BODY_LIMIT);
      const swarm = stopSwarm(store, decodeURIComponent(m[2]), body || {}, {
        viewer,
        onMessage: onMsgFor(m[1]),
      });
      liveTell(m[1]);
      return { body: { swarm } };
    }],
  ];
}
