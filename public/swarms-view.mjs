import { renderSwarmObservatory, provMeta } from './swarms-observatory.mjs';

const cx = (...a) => a.filter(Boolean).join(' ');

function fmtAgo(iso) {
  if (!iso) return '';
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return 'just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + 'm ago';
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + 'h ago';
  return Math.floor(hrs / 24) + 'd ago';
}

function pacingTone(status, resetCliff = false) {
  if (resetCliff) return 'is-warn';
  if (status === 'use-it' || status === 'use-it-5h') return 'is-surplus';
  if (status === 'spare' || status === 'on-pace') return 'is-ok';
  if (status === 'watch') return 'is-warn';
  if (status === 'at-limit' || status === 'throttle' || status === 'cooldown-5h') return 'is-hot';
  return 'is-muted';
}

function shortSwarmPill(title) {
  const raw = String(title || 'Swarm').replace(/\s+/g, ' ').trim();
  const waveMatch = /^(Wave\s+\w+)\s*[:\-–—]\s*(.+)$/i.exec(raw);
  if (waveMatch) {
    const rest = waveMatch[2].length > 18 ? waveMatch[2].slice(0, 17).trimEnd() + '…' : waveMatch[2];
    return `${waveMatch[1]} · ${rest}`;
  }
  return raw.length > 26 ? raw.slice(0, 25).trimEnd() + '…' : raw;
}

function compactTeaser(text, max = 128) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

const ROLE_SHORT = Object.freeze({
  explorer: 'Explorer',
  critic: 'Critic',
  verifier: 'Verifier',
  scout: 'Scout',
  synthesizer: 'Synthesis',
  specialist: 'Specialist',
});

function meterBar(h, pct, tone) {
  const fill = h('span', { class: cx('swm-meter-fill', tone) });
  const clamped = pct == null || !Number.isFinite(Number(pct)) ? 0 : Math.max(0, Math.min(100, Math.round(Number(pct))));
  fill.style?.setProperty?.('width', clamped + '%');
  return h('span', { class: 'swm-meter', 'aria-hidden': 'true' }, fill);
}

export function renderSwarmSlashHint(h, { text, roster, recommended, onOpenLauncher, onQuickLaunch }) {
  const raw = String(text || '').trim();
  if (!/^\/swarm(?:\s|$)/i.test(raw)) return null;
  const top = Array.isArray(recommended) && recommended.length
    ? recommended.slice(0, 3)
    : (Array.isArray(roster) ? roster : []).filter((r) => r.eligible).slice(0, 3);
  const topLine = top.length
    ? top.map((r) => `${r.seatName} (${r.remainingPct != null ? r.remainingPct + '% left' : r.providerLabel})`).join(' · ')
    : 'Loading live seat headroom…';
  return h('div', { class: 'swm-slash-hint', role: 'status' },
    h('div', { class: 'swm-slash-copy' },
      h('strong', null, '/swarm · Staffmor Swarm'),
      h('span', null, 'Enter to configure, or add --go (--moonshot for 100 agents, --deep for 24). Top headroom: ' + topLine),
    ),
    h('div', { class: 'swm-slash-acts' },
      onQuickLaunch && raw.replace(/^\/swarm\s*/i, '').trim()
        ? h('button', { type: 'button', class: 'btn primary', onclick: onQuickLaunch }, 'Launch now')
        : null,
      onOpenLauncher
        ? h('button', { type: 'button', class: 'btn quiet', onclick: onOpenLauncher }, 'Configure')
        : null,
    ),
  );
}

function swarmModelDots(h, swarm) {
  const breakdown = Object.values(swarm.metrics?.modelBreakdown || {});
  const seen = new Set();
  const dots = [];
  if (breakdown.length) {
    for (const me of breakdown) {
      const pm = provMeta(me.provider);
      if (seen.has(pm.cls)) continue;
      seen.add(pm.cls);
      dots.push(h('i', { class: cx('swm-model-dot', pm.cls), title: pm.label, 'aria-hidden': 'true' }));
    }
  } else {
    for (const w of swarm.workers || []) {
      const pm = provMeta(w.platform);
      if (seen.has(pm.cls)) continue;
      seen.add(pm.cls);
      dots.push(h('i', { class: cx('swm-model-dot', pm.cls), title: pm.label, 'aria-hidden': 'true' }));
    }
  }
  return dots.length ? h('span', { class: 'swm-dot-cluster', 'aria-hidden': 'true' }, ...dots) : null;
}

export function ofSwarmsView(h, {
  data = null,
  rosterData = null,
  draft = {},
  error = '',
  busy = false,
  busySwarmId = null,
  viewMode = 'stage',
  observatorySwarm = null,
  observatoryTree = null,
  selectedWorkerId = null,
  motionPaused = false,
  obsTab = 'highlights',
  signalFilter = 'top',
  showAllSignals = false,
  showFullSynthesis = false,
  launcherTuningOpen = false,
  rooms = [],
  currentRoomId = null,
  onDraftChange,
  onTogglePinSeat,
  onResetPins,
  onLaunch,
  onRefresh,
  onClose,
  onSetViewMode,
  onOpenObservatory,
  onCloseObservatory,
  onSelectWorker,
  onToggleMotion,
  onObsTabChange,
  onSignalFilterChange,
  onToggleAllSignals,
  onToggleFullSynthesis,
  onToggleLauncherTuning,
  onOpenThread,
  onAddWorker,
  onFailoverWorker,
  onSpawnBranch,
  onSpawnVerifier,
  onVerifyPass,
  onSynthesize,
  onStop,
  onBodyScroll,
  onUserScrollIntent,
}) {
  const swarms = Array.isArray(data?.swarms) ? data.swarms : [];
  const activeSwarms = swarms.filter((s) => s.status === 'running' || s.status === 'synthesizing');
  const pastSwarms = swarms.filter((s) => s.status !== 'running' && s.status !== 'synthesizing');
  const hasSwarms = swarms.length > 0;

  const rootLive = activeSwarms.filter((s) => !s.parentSwarmId);
  const branchLive = activeSwarms.filter((s) => Boolean(s.parentSwarmId));
  const rootPast = pastSwarms.filter((s) => !s.parentSwarmId);
  const branchPast = pastSwarms.filter((s) => Boolean(s.parentSwarmId));
  const orderedSwarms = [...rootLive, ...branchLive, ...rootPast, ...branchPast];
  const resolvedSwarm = observatorySwarm || orderedSwarms[0] || null;
  const activeMode = viewMode === 'launch' || (!hasSwarms && !resolvedSwarm)
    ? 'launch'
    : viewMode === 'history'
      ? 'history'
      : 'stage';

  const roster = Array.isArray(rosterData?.roster)
    ? rosterData.roster
    : (Array.isArray(data?.roster) ? data.roster : []);
  const recList = Array.isArray(rosterData?.recommended) ? rosterData.recommended : [];
  const recBySeatId = new Map(recList.map((r) => [r.seatId, r]));
  const recommendedIds = new Set(
    Array.isArray(rosterData?.recommendedIds)
      ? rosterData.recommendedIds
      : (Array.isArray(data?.recommendedIds) ? data.recommendedIds : []),
  );
  const coordinators = Array.isArray(rosterData?.coordinators) ? rosterData.coordinators : [];
  const defaultCoord = rosterData?.defaultCoordinator || null;

  const pinnedIds = Array.isArray(draft.pinnedSeatIds) ? draft.pinnedSeatIds : [];
  const pinnedSet = new Set(pinnedIds);
  const mode = draft.mode || 'excess';
  const scale = draft.scale || 'focused';
  const workloadClass = draft.workloadClass || 'api-research';
  const workerCount = Number(draft.workerCount || 3);
  const crossModelMatrix = draft.crossModelMatrix !== false;
  const requireVerification = draft.requireVerification != null ? Boolean(draft.requireVerification) : (scale === 'deep' || scale === 'moonshot');
  const includePersonal = Boolean(draft.includePersonal);
  const createRoom = Boolean(draft.createRoom);
  const showCustomSlices = Boolean(draft.showCustomSlices);
  const pacingSummary = rosterData?.pacingSummary || data?.pacingSummary || '';

  const draftedSeats = pinnedSet.size > 0
    ? roster.filter((r) => pinnedSet.has(r.seatId))
    : (recList.length ? recList : roster.filter((r) => recommendedIds.has(r.seatId)));
  const effectiveDraftedCount = pinnedSet.size > 0
    ? pinnedSet.size
    : (recList.length || Math.min(workerCount, roster.filter((r) => r.eligible).length));
  const projectedAgents = rosterData?.targetAgents || (scale === 'moonshot' ? 100 : scale === 'deep' ? 24 : effectiveDraftedCount);
  const modelMixEntries = Object.values(rosterData?.modelMix || {});

  const switchToStage = () => {
    if (onSetViewMode) onSetViewMode('stage');
    else if (resolvedSwarm && onOpenObservatory) onOpenObservatory(resolvedSwarm.id);
  };

  const renderHistoryRow = (swarm) => {
    const isLive = swarm.status === 'running' || swarm.status === 'synthesizing';
    const isBusy = busySwarmId === swarm.id;
    const total = swarm.counts?.total || (swarm.workers || []).length || 0;
    const done = swarm.counts?.done || 0;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const m = swarm.metrics || {};
    const agents = m.targetAgents || swarm.targetAgents || total;
    const teaser = compactTeaser(swarm.synthesisText || swarm.goal, 132);
    const metaLine = [
      `${done}/${total} squads`,
      agents > total ? `${agents} agents` : '',
      m.findingsCount ? `${m.findingsCount} signals` : '',
      swarm.channelName ? '#' + swarm.channelName : '',
      fmtAgo(swarm.updatedAt || swarm.createdAt),
    ].filter(Boolean).join(' · ');

    return h('article', {
      class: cx('swm-hrow', 'is-' + swarm.status, resolvedSwarm?.id === swarm.id && 'is-current'),
      'data-swarm-id': swarm.id,
    },
      h('button', {
        type: 'button',
        class: 'swm-hrow-main',
        onclick: () => onOpenObservatory?.(swarm.id),
      },
        h('div', { class: 'swm-hrow-top' },
          h('span', { class: cx('swm-status-dot', 'is-' + swarm.status), 'aria-hidden': 'true' }),
          h('strong', { class: 'swm-hrow-title' }, swarm.title),
          swarmModelDots(h, swarm),
        ),
        teaser ? h('p', { class: 'swm-hrow-teaser' }, teaser) : null,
        h('div', { class: 'swm-hrow-foot' },
          h('span', { class: 'swm-hrow-meta num' }, metaLine),
          isLive ? h('span', { class: 'swm-hrow-prog' }, meterBar(h, pct, 'is-surplus')) : null,
        ),
      ),
      h('div', { class: 'swm-hrow-acts' },
        onOpenThread && swarm.channelId
          ? h('button', { type: 'button', class: 'swm-mini-btn', onclick: () => onOpenThread(swarm) }, 'Thread')
          : null,
        isLive && onStop
          ? h('button', { type: 'button', class: 'swm-mini-btn', disabled: isBusy || null, onclick: () => onStop(swarm.id) }, 'Stop')
          : null,
      ),
    );
  };

  const renderSwarmSwitcher = () => {
    if (swarms.length <= 1) return null;
    const quick = orderedSwarms.slice(0, 6);
    if (resolvedSwarm && !quick.some((s) => s.id === resolvedSwarm.id)) {
      quick.pop();
      quick.push(resolvedSwarm);
    }
    return h('div', { class: 'swm-switcher', role: 'navigation', 'aria-label': 'Switch swarm' },
      ...quick.map((s) => {
        const isCurrent = resolvedSwarm?.id === s.id;
        const isLive = s.status === 'running' || s.status === 'synthesizing';
        return h('button', {
          type: 'button',
          class: cx('swm-sw-pill', isCurrent && 'is-active', isLive && 'is-live'),
          'aria-current': isCurrent ? 'true' : null,
          onclick: () => onOpenObservatory?.(s.id),
        },
          h('span', { class: cx('swm-status-dot', 'is-' + s.status), 'aria-hidden': 'true' }),
          h('span', { class: 'swm-sw-label' }, shortSwarmPill(s.title)),
        );
      }),
      swarms.length > quick.length
        ? h('button', {
            type: 'button',
            class: 'swm-sw-pill is-all',
            onclick: () => onSetViewMode?.('history'),
          }, `All ${swarms.length} →`)
        : null,
    );
  };

  const renderLaunchStudio = () => h('section', { class: 'swm-launcher', 'aria-labelledby': 'swm-launch-title' },
    h('div', { class: 'swm-launcher-head' },
      h('div', null,
        h('h3', { id: 'swm-launch-title' }, 'Launch a Swarm'),
        h('p', { class: 'swm-muted' }, 'Staffmor drafts your highest-headroom seats across models and opens the live constellation.'),
      ),
    ),

    h('label', { class: 'swm-field' },
      h('span', { class: 'swm-field-lbl' }, 'Mission'),
      h('textarea', {
        id: 'swm-goal-input',
        class: 'swm-textarea',
        rows: 3,
        placeholder: 'What should the swarm investigate, verify, or build?',
        value: draft.goal || '',
        oninput: (e) => onDraftChange?.({ goal: e.target.value }),
      }),
    ),

    h('div', { class: 'swm-scale-row', role: 'group', 'aria-label': 'Swarm scale' },
      [
        { id: 'focused', title: 'Focused', badge: `${workerCount} seats`, sub: 'Fast parallel check' },
        { id: 'deep', title: 'Deep', badge: '24 agents', sub: 'Cross-model squads × sub-agents' },
        { id: 'moonshot', title: 'Moonshot', badge: '100 agents', sub: 'Full-fleet spillover + blind verification' },
      ].map((sc) => h('button', {
        type: 'button',
        class: cx('swm-scale-card', scale === sc.id && 'is-active'),
        'aria-pressed': String(scale === sc.id),
        onclick: () => onDraftChange?.({
          scale: sc.id,
          requireVerification: sc.id === 'deep' || sc.id === 'moonshot',
        }),
      },
        h('div', { class: 'swm-scale-top' },
          h('strong', null, sc.title),
          h('span', { class: 'swm-scale-badge num' }, sc.badge),
        ),
        h('span', { class: 'swm-scale-sub' }, sc.sub),
      )),
    ),

    h('div', { class: 'swm-crew-preview' },
      h('div', { class: 'swm-crew-head' },
        h('span', { class: 'swm-crew-lbl' },
          pinnedSet.size > 0
            ? `Custom crew · ${pinnedSet.size} pinned`
            : `Auto-crew · ${effectiveDraftedCount} lead${effectiveDraftedCount === 1 ? '' : 's'} · ${projectedAgents} agent${projectedAgents === 1 ? '' : 's'}`,
        ),
        h('div', { class: 'swm-crew-acts' },
          modelMixEntries.length
            ? h('span', { class: 'swm-muted num' }, modelMixEntries.map((m) => `${m.label} ${m.agents}`).join(' · '))
            : null,
          onRefresh
            ? h('button', { type: 'button', class: 'swm-link-btn', id: 'of-swarms-refresh', disabled: busy || null, onclick: onRefresh }, 'Refresh quota')
            : null,
        ),
      ),
      draftedSeats.length
        ? h('div', { class: 'swm-crew-chips' },
            draftedSeats.map((seat) => {
              const pm = provMeta(seat.provider || seat.platform);
              return h('span', { class: cx('swm-model-pill', pm.cls) },
                h('i', { class: 'swm-model-dot', 'aria-hidden': 'true' }),
                seat.seatName,
                seat.remainingPct != null ? h('span', { class: 'swm-crew-pct num' }, `${seat.remainingPct}%`) : null,
              );
            }),
          )
        : h('p', { class: 'swm-muted' }, 'Reading live seat headroom…'),
    ),

    h('details', {
      class: 'swm-tune',
      open: launcherTuningOpen ? '' : null,
      ontoggle: (e) => onToggleLauncherTuning?.(e.currentTarget.open),
    },
      h('summary', { class: 'swm-tune-sum' },
        h('span', null, 'Customize squads, quota & options'),
        h('span', { class: 'swm-tune-hint' },
          [
            mode === 'excess' ? 'Excess quota first' : 'General headroom',
            defaultCoord && !draft.coordinatorSeatId ? `Master: ${defaultCoord.seatName}` : '',
            pinnedSet.size > 0 ? `${pinnedSet.size} pinned` : '',
          ].filter(Boolean).join(' · '),
        ),
      ),
      h('div', { class: 'swm-tune-body' },
        pacingSummary
          ? h('div', { class: 'swm-pacing-bar' },
              h('span', { class: 'swm-pacing-dot', 'aria-hidden': 'true' }),
              h('div', { class: 'swm-pacing-text' },
                h('strong', null, 'Live headroom signal'),
                h('span', null, pacingSummary),
              ),
            )
          : null,

        h('div', { class: 'swm-seg', role: 'group', 'aria-label': 'Prioritization mode' },
          h('button', {
            type: 'button',
            class: cx('swm-seg-btn', mode === 'excess' && 'is-active'),
            'aria-pressed': String(mode === 'excess'),
            onclick: () => onDraftChange?.({ mode: 'excess' }),
          }, 'Excess quota first'),
          h('button', {
            type: 'button',
            class: cx('swm-seg-btn', mode === 'general' && 'is-active'),
            'aria-pressed': String(mode === 'general'),
            onclick: () => onDraftChange?.({ mode: 'general' }),
          }, 'Best general headroom'),
        ),

        h('div', { class: 'swm-opts-row' },
          scale === 'focused'
            ? h('label', { class: 'swm-opt-inline' },
                h('span', null, 'Squads'),
                h('select', {
                  class: 'swm-select',
                  id: 'swm-count-select',
                  value: String(workerCount),
                  onchange: (e) => onDraftChange?.({ workerCount: Number(e.target.value) }),
                }, [2, 3, 4, 5, 6].map((n) => h('option', { value: String(n), selected: workerCount === n || null }, `${n} seats`))),
              )
            : null,
          h('label', { class: 'swm-opt-inline' },
            h('span', null, 'Swarm Master'),
            h('select', {
              class: 'swm-select',
              id: 'swm-coord-select',
              value: draft.coordinatorSeatId || '',
              onchange: (e) => onDraftChange?.({ coordinatorSeatId: e.target.value }),
            }, [
              defaultCoord ? h('option', { value: '', selected: !draft.coordinatorSeatId || null }, `${defaultCoord.seatName} (Swarm Master)`) : null,
              ...coordinators.filter((c) => !defaultCoord || c.seatId !== defaultCoord.seatId).map((c) => h('option', {
                value: c.seatId,
                selected: draft.coordinatorSeatId === c.seatId || null,
              }, c.seatName)),
            ]),
          ),
          h('label', { class: 'swm-opt-inline' },
            h('span', null, 'Workload'),
            h('select', {
              class: 'swm-select',
              id: 'swm-workload-select',
              value: workloadClass,
              onchange: (e) => onDraftChange?.({ workloadClass: e.target.value }),
            }, [
              h('option', { value: 'api-research', selected: workloadClass === 'api-research' || null }, 'API Research (full fan-out)'),
              h('option', { value: 'mixed', selected: workloadClass === 'mixed' || null }, 'Mixed (≤3 compute procs)'),
              h('option', { value: 'local-compute', selected: workloadClass === 'local-compute' || null }, 'Local Compute (≤4 procs)'),
            ]),
          ),
          h('label', { class: 'swm-opt-inline' },
            h('span', null, 'Board room'),
            h('select', {
              class: 'swm-select',
              id: 'swm-room-select',
              value: createRoom ? '__new__' : (draft.channelId || currentRoomId || ''),
              onchange: (e) => {
                if (e.target.value === '__new__') onDraftChange?.({ createRoom: true });
                else onDraftChange?.({ createRoom: false, channelId: e.target.value });
              },
            }, [
              h('option', { value: '__new__', selected: createRoom || null }, '+ New #swarm-… room'),
              ...(rooms || []).map((rm) => h('option', {
                value: rm.id,
                selected: (!createRoom && (draft.channelId || currentRoomId) === rm.id) || null,
              }, '#' + rm.name)),
            ]),
          ),
        ),

        h('div', { class: 'swm-opts-row' },
          h('label', { class: 'swm-check' },
            h('input', {
              type: 'checkbox',
              checked: crossModelMatrix || null,
              onchange: (e) => onDraftChange?.({ crossModelMatrix: e.target.checked }),
            }),
            h('span', null, 'Cross-model Critic & Verifier pairing'),
          ),
          h('label', { class: 'swm-check' },
            h('input', {
              type: 'checkbox',
              checked: requireVerification || null,
              onchange: (e) => onDraftChange?.({ requireVerification: e.target.checked }),
            }),
            h('span', null, 'Require blind verification gate'),
          ),
          h('label', { class: 'swm-check' },
            h('input', {
              type: 'checkbox',
              checked: includePersonal || null,
              onchange: (e) => onDraftChange?.({ includePersonal: e.target.checked }),
            }),
            h('span', null, 'Include Personal seats'),
          ),
          h('button', {
            type: 'button',
            class: 'swm-link-btn',
            onclick: () => onDraftChange?.({ showCustomSlices: !showCustomSlices }),
          }, showCustomSlices ? 'Hide custom slices' : '+ Custom slices'),
        ),

        showCustomSlices
          ? h('label', { class: 'swm-field' },
              h('span', { class: 'swm-field-lbl' }, 'Custom squad slices (one per line)'),
              h('textarea', {
                class: 'swm-textarea',
                rows: 3,
                placeholder: 'Explore primary architecture & benchmarks\nRed-team assumptions & find edge failures\nVerify numbers independently from raw source',
                value: draft.slicesText || '',
                oninput: (e) => onDraftChange?.({ slicesText: e.target.value }),
              }),
            )
          : null,

        h('div', { class: 'swm-roster-box' },
          h('div', { class: 'swm-roster-head' },
            h('span', { class: 'swm-muted' }, 'Click any seat to pin or override auto-pick.'),
            pinnedSet.size > 0 && onResetPins
              ? h('button', { type: 'button', class: 'swm-link-btn', onclick: onResetPins }, 'Reset to auto-pick')
              : null,
          ),
          roster.length
            ? h('div', { class: 'swm-roster-grid' },
                roster.map((seat) => {
                  const isSelected = pinnedSet.size > 0 ? pinnedSet.has(seat.seatId) : recommendedIds.has(seat.seatId);
                  const recInfo = recBySeatId.get(seat.seatId);
                  const tone = pacingTone(seat.pacingStatus, seat.resetCliff);
                  return h('button', {
                    type: 'button',
                    class: cx('swm-seat-tile', isSelected && 'is-selected', !seat.eligible && 'is-ineligible'),
                    'aria-pressed': String(isSelected),
                    onclick: () => onTogglePinSeat?.(seat.seatId),
                  },
                    h('div', { class: 'swm-seat-top' },
                      h('strong', { class: 'swm-seat-name' }, seat.seatName),
                      h('span', { class: cx('swm-pill', tone) }, seat.remainingPct != null ? `${seat.remainingPct}%` : seat.pacingBadge || 'Open'),
                    ),
                    meterBar(h, seat.remainingPct ?? (seat.eligible ? 55 : 0), tone),
                    h('div', { class: 'swm-seat-meta' },
                      h('span', null, `${seat.providerLabel} · ${seat.accountLabel}`),
                      seat.resetText ? h('span', { class: 'num' }, seat.resetText) : null,
                    ),
                    isSelected && recInfo && (recInfo.subagentBudget > 1 || recInfo.squadRole)
                      ? h('div', { class: 'swm-seat-badges' },
                          recInfo.squadRole ? h('span', { class: 'swm-pill' }, ROLE_SHORT[recInfo.squadRole] || recInfo.squadRole) : null,
                          recInfo.subagentBudget > 1 ? h('span', { class: 'swm-pill is-ok num' }, `×${recInfo.subagentBudget} agents`) : null,
                        )
                      : null,
                    h('span', { class: 'swm-seat-reason' }, seat.reasonLine),
                  );
                }),
              )
            : h('p', { class: 'swm-muted' }, 'Reading seat quota headroom…'),
        ),
      ),
    ),

    h('div', { class: 'swm-launch-foot' },
      h('button', {
        type: 'button',
        class: 'of-btn is-primary swm-launch-btn',
        id: 'swm-launch-btn',
        disabled: busy || !String(draft.goal || '').trim() || effectiveDraftedCount === 0 || null,
        onclick: onLaunch,
      }, busy ? 'Launching swarm…' : `Launch ${scale === 'moonshot' ? 'Moonshot ' : scale === 'deep' ? 'Deep ' : ''}Swarm (${projectedAgents} ${projectedAgents === 1 ? 'agent' : 'agents'})`),
      hasSwarms
        ? h('button', { type: 'button', class: 'of-btn', onclick: switchToStage }, 'Back to stage')
        : null,
    ),
  );

  const headerTitle = activeMode === 'launch'
    ? 'New Swarm'
    : activeMode === 'history'
      ? `All Swarms (${swarms.length})`
      : 'Swarms';

  const backAction = activeMode !== 'stage' && hasSwarms
    ? switchToStage
    : onClose;

  return h('div', { class: 'swm-root' },
    h('header', { class: 'swm-head' },
      h('div', { class: 'swm-head-left' },
        h('button', {
          type: 'button',
          class: 'swm-back',
          id: 'of-swarms-back',
          'aria-label': activeMode !== 'stage' && hasSwarms ? 'Back to Swarm stage' : 'Close Swarms',
          title: activeMode !== 'stage' && hasSwarms ? 'Back to Swarm stage' : 'Close Swarms',
          onclick: backAction,
        }, h('span', { 'aria-hidden': 'true' }, '\u2039')),
        h('div', { class: 'swm-head-title' },
          h('h2', { id: 'of-swarms-title' }, headerTitle),
          activeSwarms.length > 0 && activeMode === 'stage'
            ? h('span', { class: 'swm-live-badge' }, h('i', { class: 'swm-status-dot is-running', 'aria-hidden': 'true' }), `${activeSwarms.length} live`)
            : null,
        ),
      ),
      h('div', { class: 'swm-head-acts' },
        hasSwarms && activeMode !== 'history'
          ? h('button', {
              type: 'button',
              class: 'swm-mini-btn',
              id: 'of-swarms-history-btn',
              onclick: () => onSetViewMode?.('history'),
            }, `All (${swarms.length})`)
          : null,
        activeMode !== 'launch'
          ? h('button', {
              type: 'button',
              class: 'of-btn is-primary swm-new-btn',
              id: 'of-swarms-new-btn',
              onclick: () => onSetViewMode?.('launch'),
            }, '+ New')
          : null,
      ),
    ),

    h('div', {
      class: 'swm-body',
      id: 'of-swarms-body',
      onscroll: onBodyScroll || null,
      onwheel: onUserScrollIntent || null,
      ontouchmove: onUserScrollIntent || null,
    },
      error ? h('p', { class: 'of-usage-banner is-error', role: 'alert' }, error) : null,

      activeMode === 'stage' && resolvedSwarm
        ? [
            renderSwarmSwitcher(),
            renderSwarmObservatory(h, {
              swarm: resolvedSwarm,
              tree: observatoryTree,
              selectedWorkerId,
              motionPaused,
              obsTab,
              signalFilter,
              showAllSignals,
              showFullSynthesis,
              busy: Boolean(busySwarmId === resolvedSwarm.id || busy),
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
              onOpenSwarm: onOpenObservatory,
            }),
          ]
        : activeMode === 'history'
          ? [
              (rootLive.length || branchLive.length)
                ? h('section', { class: 'swm-section', 'aria-labelledby': 'swm-active-title' },
                    h('h3', { class: 'swm-sec-kicker', id: 'swm-active-title' }, `Live now (${activeSwarms.length})`),
                    h('div', { class: 'swm-hlist' }, [...rootLive, ...branchLive].map(renderHistoryRow)),
                  )
                : null,
              pastSwarms.length
                ? h('section', { class: 'swm-section', 'aria-labelledby': 'swm-past-title' },
                    h('h3', { class: 'swm-sec-kicker', id: 'swm-past-title' }, `Completed (${pastSwarms.length})`),
                    h('div', { class: 'swm-hlist' }, [...rootPast, ...branchPast].map(renderHistoryRow)),
                  )
                : null,
            ]
          : renderLaunchStudio(),
    ),
  );
}
