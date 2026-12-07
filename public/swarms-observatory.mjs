
const SVG_NS = 'http://www.w3.org/2000/svg';
const cx = (...a) => a.filter(Boolean).join(' ');

const PROVIDER_META = Object.freeze({
  claude: { label: 'Claude', cls: 'is-claude', short: 'CL' },
  gemini: { label: 'Gemini', cls: 'is-gemini', short: 'GM' },
  gpt: { label: 'GPT', cls: 'is-gpt', short: 'GP' },
  customcli: { label: 'contributor', cls: 'is-customcli', short: 'MU' },
  other: { label: 'Agent', cls: 'is-other', short: 'AG' },
});

const ROLE_BADGES = Object.freeze({
  explorer: 'Explorer',
  critic: 'Critic',
  verifier: 'Verifier',
  scout: 'Scout',
  synthesizer: 'Synthesis',
  specialist: 'Specialist',
});

const FINDING_PRIORITY = Object.freeze({
  breakthrough: 0,
  challenge: 1,
  frontier: 2,
  evidence: 3,
});

const STAGE_STARS = Object.freeze(
  Array.from({ length: 28 }, (_, i) => {
    const a = (i * 137.508 * Math.PI) / 180;
    const rad = 0.24 + 0.72 * Math.sqrt((i + 0.5) / 28);
    const x = Math.round((460 + Math.cos(a) * 430 * rad) * 10) / 10;
    const y = Math.round((245 + Math.sin(a) * 218 * rad) * 10) / 10;
    const r = i % 5 === 0 ? 1.5 : i % 3 === 0 ? 1.15 : 0.85;
    const tier = i % 4 === 0 ? 'is-bright' : i % 2 === 0 ? 'is-mid' : 'is-dim';
    return { x, y, r, tier };
  }),
);

export function provMeta(p) {
  return PROVIDER_META[String(p || 'other').toLowerCase()] || PROVIDER_META.other;
}

function initials(name) {
  const cleaned = String(name || '?').replace(/^(?:Dr|Mr|Ms|Mrs)\.\s+/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return cleaned.slice(0, 2).toUpperCase();
}

function fmtHeartbeatAge(iso) {
  if (!iso) return '';
  const sec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (!Number.isFinite(sec)) return '';
  if (sec < 60) return `${sec}s ago`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function workerStatusText(status) {
  switch (status) {
    case 'assigned': return 'Dispatched';
    case 'working': return 'Working';
    case 'waiting': return 'Waiting';
    case 'done': return 'Done';
    case 'failed': return 'Failed';
    default: return status || 'Active';
  }
}

function compactLine(text, max = 140) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

function sortFindingsBySignal(list) {
  return [...list].sort((a, b) => {
    const aScore = (a.crossModelConfirmed ? -2 : 0)
      + ((a.kind === 'challenge' || (a.challengedBy && a.challengedBy.length)) ? -1 : 0)
      + (FINDING_PRIORITY[a.kind] ?? 4);
    const bScore = (b.crossModelConfirmed ? -2 : 0)
      + ((b.kind === 'challenge' || (b.challengedBy && b.challengedBy.length)) ? -1 : 0)
      + (FINDING_PRIORITY[b.kind] ?? 4);
    if (aScore !== bScore) return aScore - bScore;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

function svgNode(tag, attrs, ...kids) {
  const el = typeof document !== 'undefined' && document.createElementNS
    ? document.createElementNS(SVG_NS, tag)
    : { tag, attrs: attrs || {}, kids: [] };
  if (attrs && el.setAttribute) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'onclick' && typeof v === 'function') el.addEventListener('click', v);
      else if (k === 'onkeydown' && typeof v === 'function') el.addEventListener('keydown', v);
      else el.setAttribute(k, String(v));
    }
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    if (el.appendChild) {
      el.appendChild(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k);
    }
  }
  return el;
}

function renderConstellationSvg(swarm, { selectedWorkerId, onSelectWorker, motionPaused }) {
  const W = 920;
  const H = 500;
  const CX = 460;
  const CY = 250;
  const workers = (swarm.workers || []).filter((w) => w.status !== 'reassigned' && w.status !== 'removed');
  const count = Math.max(1, workers.length);
  const RX = count <= 3 ? 250 : count <= 6 ? 298 : 332;
  const RY = count <= 3 ? 132 : count <= 6 ? 150 : 158;
  const isLive = swarm.status === 'running' || swarm.status === 'synthesizing';
  const hasSelection = Boolean(selectedWorkerId && workers.some((w) => w.id === selectedWorkerId));

  const posById = new Map();
  const nodes = workers.map((w, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / count;
    const x = Math.round((CX + Math.cos(angle) * RX) * 10) / 10;
    const y = Math.round((CY + Math.sin(angle) * RY) * 10) / 10;
    const item = { w, x, y, angle };
    posById.set(w.id, item);
    return item;
  });

  const crossArcs = [];
  for (const n of nodes) {
    if (n.w.pairedWithWorkerId && posById.has(n.w.pairedWithWorkerId)) {
      const target = posById.get(n.w.pairedWithWorkerId);
      const mx = (n.x + target.x) / 2;
      const my = (n.y + target.y) / 2;
      const pullX = mx + (mx - CX) * 0.2;
      const pullY = my + (my - CY) * 0.2;
      const isVerify = n.w.squadRole === 'verifier';
      const touchesSel = !hasSelection || n.w.id === selectedWorkerId || target.w.id === selectedWorkerId;
      crossArcs.push(svgNode('path', {
        class: cx('swm-svg-cross', isVerify ? 'is-verify' : 'is-challenge', !touchesSel && 'is-dimmed'),
        d: `M ${n.x} ${n.y} Q ${pullX.toFixed(1)} ${pullY.toFixed(1)} ${target.x} ${target.y}`,
      }));
    }
  }

  const findings = Array.isArray(swarm.findings) ? swarm.findings : [];
  const confirmedPairs = new Set();
  for (const f of findings) {
    if (!f.crossModelConfirmed || !f.workerId || !posById.has(f.workerId)) continue;
    const src = posById.get(f.workerId);
    for (const cor of f.corroboratedBy || []) {
      const peer = nodes.find((n) => n.w.seatName === cor.seatName && n.w.id !== src.w.id);
      if (!peer) continue;
      const pairKey = [src.w.id, peer.w.id].sort().join(':');
      if (confirmedPairs.has(pairKey)) continue;
      confirmedPairs.add(pairKey);
      const mx = (src.x + peer.x) / 2;
      const my = (src.y + peer.y) / 2;
      const touchesSel = !hasSelection || src.w.id === selectedWorkerId || peer.w.id === selectedWorkerId;
      crossArcs.push(svgNode('path', {
        class: cx('swm-svg-cross is-converge', !touchesSel && 'is-dimmed'),
        d: `M ${src.x} ${src.y} Q ${((mx + CX) / 2).toFixed(1)} ${((my + CY) / 2).toFixed(1)} ${peer.x} ${peer.y}`,
      }));
    }
  }

  const flowArcs = nodes.map((n) => {
    const pm = provMeta(n.w.platform);
    const mx = (CX + n.x) / 2;
    const my = (CY + n.y) / 2;
    const dx = n.x - CX;
    const dy = n.y - CY;
    const qx = mx - dy * 0.13;
    const qy = my + dx * 0.13;
    const isActive = n.w.status === 'working' || n.w.status === 'assigned';
    const isDone = n.w.status === 'done';
    const isSel = selectedWorkerId === n.w.id;
    const dimmed = hasSelection && !isSel;
    return svgNode('g', { class: cx('swm-svg-flow-group', pm.cls, isSel && 'is-selected', dimmed && 'is-dimmed') },
      svgNode('path', {
        class: cx('swm-svg-flow-glow', pm.cls, isDone && 'is-done', isActive && 'is-active'),
        d: `M ${CX} ${CY} Q ${qx.toFixed(1)} ${qy.toFixed(1)} ${n.x} ${n.y}`,
        filter: 'url(#swm-glow-soft)',
      }),
      svgNode('path', {
        class: cx('swm-svg-flow-base', pm.cls, isDone && 'is-done'),
        d: `M ${CX} ${CY} Q ${qx.toFixed(1)} ${qy.toFixed(1)} ${n.x} ${n.y}`,
      }),
      isActive || isDone
        ? svgNode('path', {
            class: cx('swm-svg-flow-pulse', pm.cls, isDone && 'is-done'),
            d: `M ${n.x} ${n.y} Q ${qx.toFixed(1)} ${qy.toFixed(1)} ${CX} ${CY}`,
          })
        : null,
    );
  });

  const squadGroups = nodes.map((n) => {
    const { w, x, y } = n;
    const pm = provMeta(w.platform);
    const selected = selectedWorkerId === w.id;
    const dimmed = hasSelection && !selected;
    const budget = Math.max(1, Math.min(24, Number(w.subagentBudget || 1)));
    const tracked = Array.isArray(w.subagents) ? w.subagents : [];
    const doneCnt = w.status === 'done' ? budget : Math.min(budget, Number(w.subagentsDone || 0));
    const activeCnt = w.status === 'done'
      ? 0
      : Math.min(budget - doneCnt, Number(w.subagentsActive || (w.status === 'working' ? Math.max(1, Math.ceil(budget * 0.45)) : 1)));
    const hasOuterRing = budget > 12;

    const haloDots = [];
    for (let j = 0; j < budget; j++) {
      const outerRing = hasOuterRing && j >= 12;
      const ringCount = outerRing ? budget - 12 : Math.min(budget, 12);
      const ringIdx = outerRing ? j - 12 : j;
      const rHalo = outerRing ? 42 : 33;
      const theta = n.angle + ((ringIdx / Math.max(1, ringCount)) * Math.PI * 2);
      const hx = x + Math.cos(theta) * rHalo;
      const hy = y + Math.sin(theta) * rHalo;

      let dotState = 'is-queued';
      if (tracked[j]) {
        dotState = tracked[j].status === 'done' ? 'is-done' : tracked[j].status === 'failed' ? 'is-failed' : tracked[j].status === 'running' ? 'is-running' : 'is-queued';
      } else if (j < doneCnt) {
        dotState = 'is-done';
      } else if (j < doneCnt + activeCnt) {
        dotState = 'is-running';
      }
      haloDots.push(svgNode('circle', {
        class: cx('swm-svg-subdot', pm.cls, dotState),
        cx: hx.toFixed(1),
        cy: hy.toFixed(1),
        r: outerRing ? '2.5' : '3.0',
      }, tracked[j] ? svgNode('title', null, `${tracked[j].label} · ${tracked[j].status}${tracked[j].findingSummary ? ' — ' + tracked[j].findingSummary.slice(0, 80) : ''}`) : null));
    }

    const rRing = 23;
    const circ = 2 * Math.PI * rRing;
    const remPct = w.remainingPct == null ? 82 : Math.max(0, Math.min(100, Number(w.remainingPct)));
    const dashLen = ((remPct / 100) * circ).toFixed(1);

    const roleTxt = ROLE_BADGES[w.squadRole] || 'Squad';
    const showProv = w.seatName && w.seatName.trim().toLowerCase() !== pm.label.toLowerCase();
    const subParts = [showProv ? pm.label : '', roleTxt, budget > 1 ? `×${budget}` : ''].filter(Boolean);

    const haloExtent = hasOuterRing ? 46 : budget > 1 ? 37 : 27;
    const isTop = y < CY - 55;
    const nameY = isTop ? y - haloExtent - 20 : y + haloExtent + 16;
    const subY = nameY + 14;
    const isActive = w.status === 'working' || w.status === 'assigned';
    const isDone = w.status === 'done';
    const isWaiting = w.status === 'waiting';
    const quietAlert = Boolean(w.quietWarnedAt || w.quietEscalatedAt);

    return svgNode('g', {
      class: cx('swm-svg-squad', pm.cls, 'is-' + w.status, selected && 'is-selected', dimmed && 'is-dimmed', quietAlert && 'is-quiet'),
      role: 'button',
      tabindex: '0',
      'aria-pressed': String(selected),
      'aria-label': `${w.seatName}, ${pm.label}, ${roleTxt}, ${budget} agents, ${workerStatusText(w.status)}`,
      onclick: () => onSelectWorker?.(w.id),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectWorker?.(w.id); } },
    },
      isActive || selected
        ? svgNode('circle', {
            class: cx('swm-svg-node-aura', pm.cls, selected && 'is-selected'),
            cx: x,
            cy: y,
            r: selected ? '32' : '29',
          })
        : null,
      ...haloDots,
      svgNode('circle', { class: 'swm-svg-node-bg', cx: x, cy: y, r: '23' }),
      svgNode('circle', { class: 'swm-svg-node-track', cx: x, cy: y, r: String(rRing) }),
      svgNode('circle', {
        class: cx('swm-svg-node-ring', pm.cls),
        cx: x,
        cy: y,
        r: String(rRing),
        'stroke-dasharray': `${dashLen} ${circ.toFixed(1)}`,
        transform: `rotate(-90 ${x} ${y})`,
      }),
      svgNode('text', { class: 'swm-svg-node-init', x, y: y + 4.5, 'text-anchor': 'middle' }, initials(w.seatName)),
      isDone
        ? svgNode('g', { class: 'swm-svg-badge is-done', 'aria-hidden': 'true' },
            svgNode('circle', { cx: x + 16.5, cy: y + 16.5, r: '7.5' }),
            svgNode('path', { d: `M ${x + 13.3} ${y + 16.6} L ${x + 15.6} ${y + 19} L ${x + 19.9} ${y + 14.2}` }),
          )
        : isWaiting
          ? svgNode('g', { class: 'swm-svg-badge is-waiting', 'aria-hidden': 'true' },
              svgNode('circle', { cx: x + 16.5, cy: y + 16.5, r: '7' }),
              svgNode('line', { x1: x + 14.5, y1: y + 13.8, x2: x + 14.5, y2: y + 19.2 }),
              svgNode('line', { x1: x + 18.5, y1: y + 13.8, x2: x + 18.5, y2: y + 19.2 }),
            )
          : isActive
            ? svgNode('circle', { class: cx('swm-svg-live-pip', pm.cls), cx: x + 16.5, cy: y + 16.5, r: '4.2', 'aria-hidden': 'true' })
            : null,
      svgNode('text', { class: 'swm-svg-node-name', x, y: nameY, 'text-anchor': 'middle' }, w.seatName),
      svgNode('text', { class: 'swm-svg-node-sub', x, y: subY, 'text-anchor': 'middle' }, subParts.join(' · ')),
    );
  });

  const targetA = Math.max(1, Number(swarm.metrics?.targetAgents || swarm.targetAgents || count));
  const doneA = swarm.status === 'done'
    ? targetA
    : Math.min(targetA, Number(swarm.metrics?.effectiveDone || 0));
  const doneSquads = workers.filter((w) => w.status === 'done').length;
  const coreCirc = 2 * Math.PI * 45;
  const progressRatio = swarm.status === 'done'
    ? 1
    : Math.max(workers.length ? doneSquads / workers.length : 0, doneA / targetA);
  const coreDash = (Math.min(1, progressRatio) * coreCirc).toFixed(1);
  const verPass = swarm.verificationStatus === 'pass' || swarm.status === 'done';

  return svgNode('svg', {
    class: cx('swm-constellation-svg', motionPaused && 'is-motion-paused', isLive && 'is-live'),
    viewBox: '48 16 824 468',
    role: 'img',
    'aria-label': `Swarm constellation for ${swarm.title}: ${workers.length} squads, ${targetA} agents`,
  },
    svgNode('defs', null,
      svgNode('filter', { id: 'swm-glow-soft', x: '-30%', y: '-30%', width: '160%', height: '160%' },
        svgNode('feGaussianBlur', { stdDeviation: '3.2', result: 'blur' }),
      ),
      svgNode('radialGradient', { id: 'swm-core-nebula', cx: '50%', cy: '50%', r: '50%' },
        svgNode('stop', { offset: '0%', class: cx('swm-neb-stop-in', verPass && 'is-verified') }),
        svgNode('stop', { offset: '100%', class: 'swm-neb-stop-out' }),
      ),
    ),
    svgNode('g', { class: 'swm-svg-backdrop', 'aria-hidden': 'true' },
      svgNode('ellipse', { cx: CX, cy: CY, rx: '275', ry: '175', fill: 'url(#swm-core-nebula)' }),
      ...STAGE_STARS.map((st) => svgNode('circle', {
        class: cx('swm-svg-star', st.tier),
        cx: st.x,
        cy: st.y,
        r: st.r,
      })),
    ),
    svgNode('g', { class: 'swm-svg-grid', 'aria-hidden': 'true' },
      svgNode('ellipse', { cx: CX, cy: CY, rx: String(RX), ry: String(RY), class: 'swm-svg-orbit' }),
      svgNode('ellipse', { cx: CX, cy: CY, rx: String(Math.round(RX * 0.6)), ry: String(Math.round(RY * 0.6)), class: 'swm-svg-orbit is-inner' }),
      svgNode('line', { x1: String(CX - RX - 32), y1: String(CY), x2: String(CX + RX + 32), y2: String(CY), class: 'swm-svg-axis' }),
      svgNode('line', { x1: String(CX), y1: String(CY - RY - 24), x2: String(CX), y2: String(CY + RY + 24), class: 'swm-svg-axis' }),
    ),
    ...crossArcs,
    ...flowArcs,
    svgNode('g', { class: cx('swm-svg-core', verPass && 'is-verified', isLive && 'is-live') },
      svgNode('circle', { class: 'swm-svg-core-outer', cx: CX, cy: CY, r: '60' }),
      svgNode('circle', { class: 'swm-svg-core-halo', cx: CX, cy: CY, r: '52' }),
      svgNode('circle', { class: 'swm-svg-core-bg', cx: CX, cy: CY, r: '45' }),
      svgNode('circle', { class: 'swm-svg-core-track', cx: CX, cy: CY, r: '45' }),
      svgNode('circle', {
        class: cx('swm-svg-core-progress', verPass && 'is-verified'),
        cx: CX,
        cy: CY,
        r: '45',
        'stroke-dasharray': `${coreDash} ${coreCirc.toFixed(1)}`,
        transform: `rotate(-90 ${CX} ${CY})`,
      }),
      svgNode('text', { class: cx('swm-svg-core-kicker', verPass && 'is-verified'), x: CX, y: CY - 14, 'text-anchor': 'middle' },
        swarm.verificationStatus === 'pass' ? 'VERIFIED ✓' : isLive ? 'LIVE MASTER' : 'SWARM MASTER',
      ),
      svgNode('text', { class: 'swm-svg-core-name', x: CX, y: CY + 5, 'text-anchor': 'middle' }, swarm.coordinatorName || 'Coordinator'),
      svgNode('text', { class: 'swm-svg-core-num', x: CX, y: CY + 22, 'text-anchor': 'middle' },
        targetA > workers.length ? `${targetA} agents · W${swarm.waveNumber || 1}` : `${doneSquads}/${workers.length} squads`,
      ),
    ),
    ...squadGroups,
  );
}

function renderStageSpotlight(h, {
  swarm,
  workers,
  selectedWorker,
  topFinding,
  isLive,
  busy,
  onSelectWorker,
  onFailoverWorker,
  onSpawnBranch,
  onSwitchTab,
}) {
  if (selectedWorker) {
    const w = selectedWorker;
    const pm = provMeta(w.platform);
    const showProv = w.seatName && w.seatName.trim().toLowerCase() !== pm.label.toLowerCase();
    const subs = Array.isArray(w.subagents) ? w.subagents : [];
    const pairedPeer = w.pairedWithWorkerId ? workers.find((x) => x.id === w.pairedWithWorkerId) : null;
    const hbAge = fmtHeartbeatAge(w.lastHeartbeatAt || w.lastUpdateAt);
    const headline = w.status === 'waiting'
      ? `Waiting on ${w.waitingReason || 'upstream input'}${w.resumeEvent ? ` · resumes on ${w.resumeEvent}` : ''}`
      : w.currentFocus
        ? w.currentFocus
        : w.resultSummary
          ? compactLine(w.resultSummary, 175)
          : w.sliceTitle || 'Assigned slice';

    const hasChips = Boolean(subs.length || pairedPeer || w.manifestOk || w.checksPassed > 0 || w.negControlCaught);
    const hasLiveActs = Boolean(isLive && (onFailoverWorker || onSpawnBranch));

    return h('div', { class: cx('swm-spotlight is-squad', pm.cls) },
      h('div', { class: 'swm-spot-head' },
        h('div', { class: 'swm-spot-ident' },
          h('span', { class: cx('swm-model-dot-lg', pm.cls), 'aria-hidden': 'true' }),
          h('strong', { class: 'swm-spot-name' }, w.seatName),
          h('span', { class: 'swm-spot-meta' }, [
            showProv ? pm.label : '',
            ROLE_BADGES[w.squadRole] || w.squadRole,
            w.subagentBudget > 1 ? `×${w.subagentBudget} agents` : '',
            w.remainingPct != null ? `${Math.round(w.remainingPct)}% quota` : '',
          ].filter(Boolean).join(' · ')),
          h('span', { class: cx('swm-status-pill', 'is-' + w.status) }, workerStatusText(w.status)),
          hbAge ? h('span', { class: 'swm-spot-age num' }, hbAge) : null,
        ),
        h('button', {
          type: 'button',
          class: 'swm-stage-btn is-icon',
          'aria-label': 'Close squad spotlight',
          onclick: () => onSelectWorker?.(w.id),
        }, '×'),
      ),
      w.sliceTitle && w.sliceTitle !== headline
        ? h('div', { class: 'swm-spot-slice' }, w.sliceTitle)
        : null,
      h('p', { class: 'swm-spot-copy' }, headline),
      hasChips || hasLiveActs
        ? h('div', { class: 'swm-spot-foot' },
            hasChips
              ? h('div', { class: 'swm-spot-chips' },
                  pairedPeer ? h('span', { class: 'swm-spot-chip is-warn' }, `Checking ${pairedPeer.seatName}`) : null,
                  w.manifestOk ? h('span', { class: 'swm-spot-chip is-ok' }, w.manifestOk) : null,
                  w.negControlCaught ? h('span', { class: 'swm-spot-chip is-ok' }, 'Neg-control ✓') : null,
                  w.checksPassed > 0 ? h('span', { class: 'swm-spot-chip is-ok num' }, `${w.checksPassed.toLocaleString()} checks ✓`) : null,
                  ...subs.slice(0, 4).map((sa) => h('span', { class: cx('swm-spot-chip', 'is-' + sa.status) },
                    `${sa.status === 'done' ? '✓' : sa.status === 'running' ? '●' : '○'} ${compactLine(sa.label, 34)}`,
                  )),
                  subs.length > 4
                    ? h('button', { type: 'button', class: 'swm-spot-link', onclick: () => onSwitchTab?.('squads') }, `+${subs.length - 4} more`)
                    : null,
                )
              : h('span', null),
            hasLiveActs
              ? h('div', { class: 'swm-spot-acts' },
                  onFailoverWorker
                    ? h('button', { type: 'button', class: 'swm-stage-btn', disabled: busy || null, onclick: () => onFailoverWorker(swarm.id, w.id) }, 'Failover')
                    : null,
                  onSpawnBranch
                    ? h('button', {
                        type: 'button',
                        class: 'swm-stage-btn',
                        disabled: busy || null,
                        onclick: () => onSpawnBranch(swarm, { sourceWorkerId: w.id, role: 'verifier', goal: `Independent cross-model audit of ${w.seatName}'s slice: ${w.sliceTitle || swarm.title}` }),
                      }, 'Cross-audit')
                    : null,
                )
              : null,
          )
        : null,
    );
  }

  const liveWorking = workers.find((w) => (w.status === 'working' || w.status === 'assigned') && w.currentFocus);
  let kicker = 'Mission Pulse';
  let kickerCls = '';
  let story = 'Click any squad node on the constellation to inspect its live focus, sub-agents, and output.';

  if (isLive && liveWorking) {
    kicker = `Live · ${liveWorking.seatName}`;
    kickerCls = 'is-live';
    story = compactLine(liveWorking.currentFocus, 150);
  } else if (topFinding) {
    kicker = topFinding.crossModelConfirmed
      ? `Consensus · ${topFinding.confirmingModels?.length || 2} models`
      : topFinding.kind === 'breakthrough'
        ? 'Top Breakthrough'
        : topFinding.kind === 'challenge' || (topFinding.challengedBy && topFinding.challengedBy.length)
          ? 'Active Challenge'
          : 'Latest Signal';
    kickerCls = topFinding.crossModelConfirmed || topFinding.kind === 'breakthrough' ? 'is-ok' : 'is-warn';
    story = compactLine(topFinding.title + (topFinding.detail ? ' — ' + topFinding.detail : ''), 165);
  } else if (swarm.synthesisText) {
    kicker = 'Final Verdict';
    kickerCls = 'is-ok';
    story = compactLine(swarm.synthesisText, 165);
  }

  return h('div', { class: 'swm-spotlight is-ambient' },
    h('div', { class: 'swm-spot-ambient-row' },
      h('span', { class: cx('swm-spot-kicker', kickerCls) }, kicker),
      h('p', { class: 'swm-spot-story' }, story),
      h('span', { class: 'swm-spot-hint' }, 'Tap a node'),
    ),
  );
}

export function renderSwarmObservatory(h, {
  swarm,
  tree = null,
  selectedWorkerId = null,
  motionPaused = false,
  obsTab = 'highlights',
  signalFilter = 'top',
  showAllSignals = false,
  showFullSynthesis = false,
  busy = false,
  onSelectWorker,
  onToggleMotion,
  onObsTabChange,
  onSignalFilterChange,
  onToggleAllSignals,
  onToggleFullSynthesis,
  onOpenThread,
  onAddWorker,
  onFailoverWorker,
  onSpawnBranch,
  onSpawnVerifier,
  onVerifyPass,
  onSynthesize,
  onStop,
  onOpenSwarm,
}) {
  if (!swarm) return null;
  const m = swarm.metrics || {};
  const isLive = swarm.status === 'running' || swarm.status === 'synthesizing';
  const workers = (swarm.workers || []).filter((w) => w.status !== 'reassigned' && w.status !== 'removed');
  const findings = Array.isArray(swarm.findings) ? swarm.findings : [];
  const rankedFindings = sortFindingsBySignal(findings);
  const childBranches = Array.isArray(swarm.childBranches) ? swarm.childBranches : [];
  const modelEntries = Object.values(m.modelBreakdown || {});
  const totalAgents = swarm.parentSwarmId
    ? (m.targetAgents || swarm.targetAgents || workers.length)
    : (tree?.totals?.targetAgents || m.targetAgents || swarm.targetAgents || workers.length);
  const doneSquads = workers.filter((w) => w.status === 'done').length;
  const selectedWorker = selectedWorkerId ? workers.find((w) => w.id === selectedWorkerId) || null : null;

  const breakthroughsCount = findings.filter((f) => f.kind === 'breakthrough' || f.crossModelConfirmed).length;
  const contestedCount = findings.filter((f) => f.kind === 'challenge' || (f.challengedBy && f.challengedBy.length > 0) || f.kind === 'frontier').length;

  let visibleFindings = rankedFindings;
  if (signalFilter === 'breakthrough') {
    visibleFindings = rankedFindings.filter((f) => f.kind === 'breakthrough' || f.crossModelConfirmed);
  } else if (signalFilter === 'contested') {
    visibleFindings = rankedFindings.filter((f) => f.kind === 'challenge' || (f.challengedBy && f.challengedBy.length > 0) || f.kind === 'frontier');
  }
  const initialCap = 6;
  const displayedFindings = showAllSignals ? visibleFindings : visibleFindings.slice(0, initialCap);
  const hiddenFindingsCount = Math.max(0, visibleFindings.length - displayedFindings.length);

  const telemetryBits = [
    `${doneSquads}/${workers.length} squads`,
    totalAgents > workers.length ? `${totalAgents} agents` : '',
    modelEntries.length > 1 ? `${modelEntries.length} models` : '',
    findings.length ? `${findings.length} signal${findings.length === 1 ? '' : 's'}` : '',
    swarm.verificationStatus === 'pass' ? 'Verified ✓' : swarm.requireVerification && isLive ? 'Verification gate' : '',
    (tree?.maxWave || swarm.waveNumber || 1) > 1 ? `Wave ${tree?.maxWave || swarm.waveNumber}` : '',
  ].filter(Boolean);

  const synthFull = String(swarm.synthesisText || '').trim();
  const synthIsLong = synthFull.length > 360;
  const synthDisplay = synthIsLong && !showFullSynthesis ? compactLine(synthFull, 360) : synthFull;

  const activeTab = obsTab === 'squads' || obsTab === 'brief' ? obsTab : 'highlights';

  return h('section', { class: 'swm-obs', 'aria-labelledby': 'swm-obs-title' },
    h('div', { class: 'swm-hero' },
      h('div', { class: 'swm-hero-main' },
        swarm.parentSwarmId && onOpenSwarm
          ? h('button', { type: 'button', class: 'swm-mini-btn swm-parent-btn', onclick: () => onOpenSwarm(swarm.parentSwarmId) }, `↑ Wave ${Math.max(1, (swarm.waveNumber || 2) - 1)}`)
          : null,
        h('div', { class: 'swm-hero-copy' },
          h('div', { class: 'swm-hero-title-row' },
            h('h3', { id: 'swm-obs-title', class: 'swm-obs-title' }, swarm.title),
            h('span', { class: cx('swm-status-pill', 'is-' + swarm.status) },
              swarm.status === 'running' ? 'Live' : swarm.status === 'synthesizing' ? 'Synthesizing' : swarm.status === 'done' ? 'Complete' : 'Stopped',
            ),
          ),
          h('p', { class: 'swm-telemetry-line num' }, telemetryBits.join(' · ')),
        ),
      ),
      h('div', { class: 'swm-hero-acts' },
        onOpenThread && swarm.channelId
          ? h('button', { type: 'button', class: 'swm-mini-btn', onclick: () => onOpenThread(swarm) }, 'Thread ↗')
          : null,
        isLive && onSynthesize
          ? h('button', { type: 'button', class: 'of-btn is-primary swm-compact-cta', disabled: busy || null, onclick: () => onSynthesize(swarm.id) }, 'Synthesize')
          : null,
        isLive
          ? h('details', { class: 'swm-more-menu' },
              h('summary', { class: 'swm-mini-btn swm-more-trigger', 'aria-label': 'More swarm actions' }, '⋯'),
              h('div', { class: 'swm-more-pop' },
                onAddWorker && workers.length < 24
                  ? h('button', { type: 'button', class: 'swm-more-item', disabled: busy || null, onclick: (e) => { e.currentTarget.closest('details')?.removeAttribute('open'); onAddWorker(swarm.id); } }, '+ Add quota squad')
                  : null,
                onSpawnVerifier
                  ? h('button', { type: 'button', class: 'swm-more-item', disabled: busy || null, onclick: (e) => { e.currentTarget.closest('details')?.removeAttribute('open'); onSpawnVerifier(swarm); } }, 'Launch Wave-2 Verifier')
                  : null,
                swarm.requireVerification && swarm.verificationStatus !== 'pass' && onVerifyPass
                  ? h('button', { type: 'button', class: 'swm-more-item', disabled: busy || null, onclick: (e) => { e.currentTarget.closest('details')?.removeAttribute('open'); onVerifyPass(swarm.id); } }, 'Mark Verified ✓')
                  : null,
                onStop
                  ? h('button', { type: 'button', class: 'swm-more-item is-danger', disabled: busy || null, onclick: (e) => { e.currentTarget.closest('details')?.removeAttribute('open'); onStop(swarm.id); } }, 'Stop swarm')
                  : null,
              ),
            )
          : null,
      ),
    ),

    h('div', { class: cx('swm-stage', isLive && 'is-live', swarm.verificationStatus === 'pass' && 'is-verified') },
      h('div', { class: 'swm-stage-hud' },
        h('div', { class: 'swm-stage-models' },
          modelEntries.length
            ? modelEntries.map((me) => {
                const pm = provMeta(me.provider);
                return h('span', { class: 'swm-stage-model' },
                  h('i', { class: cx('swm-leg-swatch', pm.cls), 'aria-hidden': 'true' }),
                  `${pm.label}${me.agents > 1 ? ' ' + me.agents : ''}`,
                );
              })
            : workers.reduce((acc, w) => {
                const pm = provMeta(w.platform);
                if (!acc.seen.has(pm.cls)) {
                  acc.seen.add(pm.cls);
                  acc.els.push(h('span', { class: 'swm-stage-model' }, h('i', { class: cx('swm-leg-swatch', pm.cls), 'aria-hidden': 'true' }), pm.label));
                }
                return acc;
              }, { seen: new Set(), els: [] }).els,
          h('span', { class: 'swm-stage-leg-extra' },
            h('i', { class: 'swm-leg-line is-converge', 'aria-hidden': 'true' }),
            'Consensus',
          ),
        ),
        onToggleMotion
          ? h('button', {
              type: 'button',
              class: 'swm-stage-btn',
              id: 'swm-motion-toggle',
              onclick: onToggleMotion,
            }, motionPaused ? 'Play' : 'Pause')
          : null,
      ),

      renderConstellationSvg(swarm, { selectedWorkerId, onSelectWorker, motionPaused }),

      workers.length > 1
        ? h('div', { class: 'swm-stage-chips', role: 'group', 'aria-label': 'Inspect squad' },
            workers.map((w) => {
              const pm = provMeta(w.platform);
              const sel = selectedWorkerId === w.id;
              return h('button', {
                type: 'button',
                class: cx('swm-node-chip', pm.cls, sel && 'is-selected', 'is-' + w.status),
                'aria-pressed': String(sel),
                onclick: () => onSelectWorker?.(w.id),
              },
                h('i', { class: cx('swm-model-dot', pm.cls), 'aria-hidden': 'true' }),
                h('span', null, w.seatName),
              );
            }),
          )
        : null,

      renderStageSpotlight(h, {
        swarm,
        workers,
        selectedWorker,
        topFinding: rankedFindings[0] || null,
        isLive,
        busy,
        onSelectWorker,
        onFailoverWorker,
        onSpawnBranch,
        onSwitchTab: onObsTabChange,
      }),
    ),

    childBranches.length
      ? h('div', { class: 'swm-branches-strip' },
          h('span', { class: 'swm-sec-kicker' }, `Wave branches`),
          h('div', { class: 'swm-branch-chips' },
            childBranches.map((b) => h('button', {
              type: 'button',
              class: cx('swm-branch-chip', 'is-' + b.status),
              onclick: () => onOpenSwarm?.(b.id),
            }, `W${b.waveNumber} · ${compactLine(b.title, 44)} (${b.targetAgents})`)),
          ),
        )
      : null,

    h('div', { class: 'swm-deck' },
      h('div', {
        class: 'swm-tablist',
        role: 'tablist',
        focusgroup: 'tablist nomemory',
        'aria-label': 'Swarm views',
        onkeydown: (e) => {
          const order = ['highlights', 'squads', 'brief'];
          const idx = order.indexOf(activeTab);
          if (idx < 0) return;
          let nextIdx = -1;
          if (e.key === 'ArrowRight') nextIdx = (idx + 1) % order.length;
          else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + order.length) % order.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = order.length - 1;
          if (nextIdx >= 0) {
            e.preventDefault();
            const nextId = order[nextIdx];
            onObsTabChange?.(nextId);
            requestAnimationFrame(() => {
              const el = document.getElementById(`swm-tab-${nextId}`);
              el?.focus?.();
              el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
            });
          }
        },
      },
        [
          { id: 'highlights', label: findings.length ? `Highlights (${findings.length})` : 'Highlights' },
          { id: 'squads', label: `Squads (${workers.length})` },
          { id: 'brief', label: 'Brief' },
        ].map((t) => h('button', {
          type: 'button',
          role: 'tab',
          id: `swm-tab-${t.id}`,
          class: 'swm-tab',
          tabindex: activeTab === t.id ? '0' : '-1',
          'aria-selected': String(activeTab === t.id),
          focusgroupstart: activeTab === t.id ? '' : null,
          onclick: (e) => {
            e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
            onObsTabChange?.(t.id);
          },
        }, t.label)),
      ),

      h('div', {
        role: 'tabpanel',
        'aria-labelledby': 'swm-tab-highlights',
        class: 'swm-panel',
        hidden: activeTab === 'highlights' ? null : 'until-found',
        onbeforematch: () => onObsTabChange?.('highlights'),
      },
        h('div', { class: 'swm-panel-inner' },
          synthFull
            ? h('article', { class: 'swm-verdict' },
                h('div', { class: 'swm-verdict-head' },
                  h('strong', null, 'Final Verdict'),
                  swarm.manifestSha256 ? h('span', { class: 'swm-pill is-surplus num' }, `SHA ${swarm.manifestSha256.slice(0, 10)}`) : null,
                ),
                h('p', { class: 'swm-verdict-body' }, synthDisplay),
                synthIsLong
                  ? h('button', { type: 'button', class: 'swm-link-btn', onclick: onToggleFullSynthesis }, showFullSynthesis ? 'Show less' : 'Read full verdict')
                  : null,
              )
            : null,

          findings.length
            ? h('div', { class: 'swm-signals-wrap' },
                h('div', { class: 'swm-signals-bar' },
                  [
                    { id: 'top', label: 'Top signals', count: findings.length },
                    ...(breakthroughsCount ? [{ id: 'breakthrough', label: 'Breakthroughs', count: breakthroughsCount }] : []),
                    ...(contestedCount ? [{ id: 'contested', label: 'Contested & frontiers', count: contestedCount }] : []),
                    { id: 'all', label: 'All', count: findings.length },
                  ].filter((f, idx, arr) => !(f.id === 'all' && arr.length === 2)).map((flt) => h('button', {
                    type: 'button',
                    class: cx('swm-filter-pill', signalFilter === flt.id && 'is-active'),
                    'aria-pressed': String(signalFilter === flt.id),
                    onclick: () => onSignalFilterChange?.(flt.id),
                  }, flt.id === 'top' ? flt.label : `${flt.label} (${flt.count})`)),
                ),
                h('div', { class: 'swm-signals-list' },
                  displayedFindings.map((f) => {
                    const pm = provMeta(f.provider);
                    const isContested = f.kind === 'challenge' || (f.challengedBy && f.challengedBy.length > 0);
                    const isFrontier = f.kind === 'frontier';
                    const isBreakthrough = f.kind === 'breakthrough';
                    return h('article', { class: cx('swm-signal-card', f.crossModelConfirmed && 'is-confirmed', isContested && 'is-contested', isBreakthrough && 'is-breakthrough') },
                      h('div', { class: 'swm-signal-main' },
                        h('div', { class: 'swm-signal-top' },
                          h('span', { class: cx('swm-pill', f.crossModelConfirmed ? 'is-surplus' : isContested ? 'is-hot' : isFrontier ? 'is-warn' : isBreakthrough ? 'is-surplus' : 'is-ok') },
                            f.crossModelConfirmed ? `Consensus · ${f.confirmingModels.length} models` : isContested ? 'Contested' : isFrontier ? 'Frontier' : isBreakthrough ? 'Breakthrough' : 'Evidence',
                          ),
                          h('strong', { class: 'swm-signal-title' }, f.title),
                        ),
                        f.detail ? h('p', { class: 'swm-signal-detail' }, f.detail) : null,
                        h('div', { class: 'swm-signal-stance' },
                          h('span', { class: cx('swm-model-pill', pm.cls) }, h('i', { class: 'swm-model-dot' }), `${f.seatName} · ${pm.label}`),
                          ...(f.corroboratedBy || []).map((c) => {
                            const cpm = provMeta(c.provider);
                            return h('span', { class: cx('swm-model-pill is-yes', cpm.cls) }, `✓ ${c.seatName}`);
                          }),
                          ...(f.challengedBy || []).map((c) => {
                            const cpm = provMeta(c.provider);
                            return h('span', { class: cx('swm-model-pill is-no', cpm.cls) }, `✕ ${c.seatName}`);
                          }),
                        ),
                      ),
                      isLive && onSpawnBranch && (isContested || isFrontier)
                        ? h('div', { class: 'swm-signal-act' },
                            h('button', {
                              type: 'button',
                              class: 'swm-mini-btn',
                              disabled: busy || null,
                              onclick: () => onSpawnBranch(swarm, {
                                findingId: f.id,
                                role: isContested ? 'tie-breaker' : 'explorer',
                                goal: `${isContested ? 'Tie-breaker cross-model audit on' : 'Deep branch on frontier'}: ${f.title}${f.detail ? ' — ' + f.detail.slice(0, 180) : ''}`,
                              }),
                            }, isContested ? 'Tie-Breaker' : `Branch W${(swarm.waveNumber || 1) + 1}`),
                          )
                        : null,
                    );
                  }),
                ),
                hiddenFindingsCount > 0 || (showAllSignals && visibleFindings.length > initialCap)
                  ? h('button', { type: 'button', class: 'swm-more-btn', onclick: onToggleAllSignals },
                      showAllSignals ? 'Show top highlights only' : `Show ${hiddenFindingsCount} more signal${hiddenFindingsCount === 1 ? '' : 's'}`,
                    )
                  : null,
              )
            : !synthFull
              ? h('p', { class: 'swm-empty-inline' }, 'Breakthroughs, cross-model consensus, and challenges will stream in here as squads report back.')
              : null,
        ),
      ),

      h('div', {
        role: 'tabpanel',
        'aria-labelledby': 'swm-tab-squads',
        class: 'swm-panel',
        hidden: activeTab === 'squads' ? null : 'until-found',
        onbeforematch: () => onObsTabChange?.('squads'),
      },
        h('div', { class: 'swm-panel-inner' },
          h('div', { class: 'swm-dossiers' },
            workers.map((w) => {
              const pm = provMeta(w.platform);
              const isSel = selectedWorkerId === w.id;
              const subs = Array.isArray(w.subagents) ? w.subagents : [];
              const pairedPeer = w.pairedWithWorkerId ? workers.find((x) => x.id === w.pairedWithWorkerId) : null;
              return h('details', { class: cx('swm-dossier', pm.cls, isSel && 'is-selected'), open: isSel ? '' : null },
                h('summary', { class: 'swm-dossier-sum' },
                  h('span', { class: cx('swm-model-dot-lg', pm.cls), 'aria-hidden': 'true' }),
                  h('span', { class: 'swm-dossier-name' }, w.seatName),
                  h('span', { class: 'swm-dossier-role' }, [
                    w.seatName && w.seatName.trim().toLowerCase() !== pm.label.toLowerCase() ? pm.label : '',
                    ROLE_BADGES[w.squadRole] || w.squadRole,
                    w.subagentBudget > 1 ? `×${w.subagentBudget}` : '',
                  ].filter(Boolean).join(' · ')),
                  h('span', { class: cx('swm-status-pill swm-dossier-st', 'is-' + w.status) }, workerStatusText(w.status)),
                ),
                h('div', { class: 'swm-dossier-body' },
                  h('div', { class: 'swm-dossier-meta' },
                    h('span', { class: 'swm-dossier-slice' }, w.sliceTitle || 'Assigned slice'),
                    w.remainingPct != null ? h('span', { class: 'swm-pill is-surplus num' }, `${Math.round(w.remainingPct)}% quota`) : null,
                    pairedPeer ? h('span', { class: 'swm-pill is-warn' }, `Checking ${pairedPeer.seatName}`) : null,
                    w.manifestOk ? h('span', { class: 'swm-pill is-surplus' }, w.manifestOk) : null,
                    w.negControlCaught ? h('span', { class: 'swm-pill is-surplus' }, 'Neg-control ✓') : null,
                    w.checksPassed > 0 ? h('span', { class: 'swm-pill is-ok num' }, `${w.checksPassed.toLocaleString()} checks ✓`) : null,
                  ),
                  w.status === 'waiting'
                    ? h('p', { class: 'swm-worker-summary swm-worker-waiting' }, `Waiting: ${w.waitingReason || 'upstream input'}${w.resumeEvent ? ` · Resume: ${w.resumeEvent}` : ''}`)
                    : null,
                  w.currentFocus
                    ? h('p', { class: 'swm-dossier-focus' }, `Pulse: ${w.currentFocus}${fmtHeartbeatAge(w.lastHeartbeatAt) ? ` (${fmtHeartbeatAge(w.lastHeartbeatAt)})` : ''}`)
                    : null,
                  w.resultSummary ? h('p', { class: 'swm-worker-summary' }, w.resultSummary) : null,
                  subs.length
                    ? h('div', { class: 'swm-sub-ledger' },
                        subs.map((sa) => h('div', { class: cx('swm-sub-item', 'is-' + sa.status) },
                          h('span', { class: cx('swm-sub-badge', 'is-' + sa.status) }, sa.status),
                          h('div', { class: 'swm-sub-copy' },
                            h('strong', null, sa.label),
                            sa.angle ? h('span', { class: 'swm-muted' }, ` — ${sa.angle}`) : null,
                            sa.findingSummary ? h('p', null, sa.findingSummary) : null,
                          ),
                        )),
                      )
                    : null,
                  isLive
                    ? h('div', { class: 'swm-dossier-acts' },
                        onFailoverWorker
                          ? h('button', { type: 'button', class: 'swm-mini-btn', disabled: busy || null, onclick: () => onFailoverWorker(swarm.id, w.id) }, 'Cross-provider Failover')
                          : null,
                        onSpawnBranch
                          ? h('button', {
                              type: 'button',
                              class: 'swm-mini-btn',
                              disabled: busy || null,
                              onclick: () => onSpawnBranch(swarm, { sourceWorkerId: w.id, role: 'verifier', goal: `Independent cross-model audit of ${w.seatName}'s slice: ${w.sliceTitle || swarm.title}` }),
                            }, 'Audit on other model')
                          : null,
                      )
                    : null,
                ),
              );
            }),
          ),
        ),
      ),

      h('div', {
        role: 'tabpanel',
        'aria-labelledby': 'swm-tab-brief',
        class: 'swm-panel',
        hidden: activeTab === 'brief' ? null : 'until-found',
        onbeforematch: () => onObsTabChange?.('brief'),
      },
        h('div', { class: 'swm-panel-inner' },
          h('div', { class: 'swm-brief-card' },
            h('div', { class: 'swm-brief-meta' },
              swarm.coordinatorName ? h('span', { class: 'swm-pill' }, `Master: ${swarm.coordinatorName}`) : null,
              swarm.channelName ? h('span', { class: 'swm-pill' }, `#${swarm.channelName}`) : null,
              h('span', { class: 'swm-pill' }, `Wave ${swarm.waveNumber || 1}`),
              h('span', { class: 'swm-pill' }, swarm.workloadClass === 'local-compute' ? `Local compute ≤${swarm.maxLocalComputeProcs}` : swarm.workloadClass === 'mixed' ? `Mixed ≤${swarm.maxLocalComputeProcs}` : 'API-Parallel'),
              swarm.scale ? h('span', { class: 'swm-pill' }, swarm.scale) : null,
            ),
            h('p', { class: 'swm-brief-goal' }, swarm.goal || 'No mission brief recorded.'),
            swarm.artifactDir
              ? h('p', { class: 'swm-brief-path' }, `Artifacts: ${swarm.artifactDir}`)
              : null,
          ),
        ),
      ),
    ),
  );
}
