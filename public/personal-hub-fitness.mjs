import {
  SHORT_DAYS,
  phIcon,
  cleanNote,
  formatDueLabel,
  localYmd,
  isDismissed,
  orderedAgentsFor,
  findSpecialist,
  renderAgentDot,
  renderAgentChip,
  renderMacroSplitViz,
  renderQuietBar,
} from './personal-hub-ui.mjs';
import { renderQrSvg } from './qr-svg.mjs';

export function computeLast7DaysActivity(workouts = [], metrics = [], nowDate = new Date()) {
  const workoutByDay = new Map();
  for (const w of workouts || []) {
    const day = String(w.startedAt || '').slice(0, 10);
    if (!day) continue;
    const mins = Number(w.durationMin) || 0;
    if (mins > 0) workoutByDay.set(day, (workoutByDay.get(day) || 0) + mins);
  }
  const metricByDay = new Map();
  for (const m of metrics || []) {
    if (m?.day && Number(m.exerciseMin) > 0) {
      metricByDay.set(m.day, Math.max(metricByDay.get(m.day) || 0, Number(m.exerciseMin)));
    }
  }

  const days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - offset);
    const ymd = localYmd(d);
    const mins = Math.max(workoutByDay.get(ymd) || 0, metricByDay.get(ymd) || 0);
    days.push({
      ymd,
      label: SHORT_DAYS[d.getDay()],
      mins,
      isToday: offset === 0,
      isRest: mins <= 0,
    });
  }
  const maxDay = days.reduce((mx, d) => Math.max(mx, d.mins), 0);
  const totalMins = days.reduce((sum, d) => sum + d.mins, 0);
  return { days, maxScale: Math.max(45, maxDay), totalMins };
}

export function renderMiniSparkBars(days, maxScale) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 33 14');
  svg.setAttribute('width', '33');
  svg.setAttribute('height', '14');
  svg.setAttribute('class', 'ph-mini-bars-svg');
  svg.setAttribute('aria-hidden', 'true');

  days.forEach((d, idx) => {
    const rect = document.createElementNS(ns, 'rect');
    const h = d.isRest ? 3 : Math.max(4, Math.min(14, Math.round((d.mins / maxScale) * 14)));
    rect.setAttribute('x', String(idx * 5));
    rect.setAttribute('y', String(14 - h));
    rect.setAttribute('width', '3');
    rect.setAttribute('height', String(h));
    rect.setAttribute('rx', '1.5');
    rect.setAttribute('class', d.isRest ? 'ph-mini-bar is-dim' : d.isToday ? 'ph-mini-bar is-accent' : 'ph-mini-bar');
    svg.appendChild(rect);
  });
  return svg;
}

const FITNESS_SOURCE_LABELS = {
  apple_health: 'Apple Health',
  fitnessapp: 'fitnessapp',
  strava: 'Strava',
  garmin: 'Garmin',
  whoop: 'Whoop',
  oura: 'Oura',
  hevy: 'Hevy',
  strong: 'Strong',
  peloton: 'Peloton',
  manual: 'Manual',
  other: 'Other app',
};

function formatFitnessSource(raw) {
  const key = String(raw || '').trim().toLowerCase();
  if (!key) return '';
  if (FITNESS_SOURCE_LABELS[key]) return FITNESS_SOURCE_LABELS[key];
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderRhythmStrip(h, rhythm, totalWorkouts) {
  const { days, maxScale, totalMins } = rhythm;
  const ns = 'http://www.w3.org/2000/svg';
  const svgW = 280;
  const svgH = 56;
  const colW = svgW / 7;
  const slotW = 26;
  const slotH = 52;
  const slotTop = 2;
  const barInnerH = slotH - 4;
  const goalY = Math.round(slotTop + slotH - 2 - (30 / maxScale) * barInnerH);

  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${svgW} ${svgH}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'ph-rhythm-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute(
    'aria-label',
    `7-day active minutes: ${totalMins} minutes across ${totalWorkouts} workout${totalWorkouts === 1 ? '' : 's'}`,
  );

  days.forEach((d, idx) => {
    const cx = idx * colW + (colW - slotW) / 2;
    const track = document.createElementNS(ns, 'rect');
    track.setAttribute('x', String(cx));
    track.setAttribute('y', String(slotTop));
    track.setAttribute('width', String(slotW));
    track.setAttribute('height', String(slotH));
    track.setAttribute('rx', '7');
    track.setAttribute('class', 'ph-rhythm-track');
    svg.appendChild(track);
  });

  const goalLine = document.createElementNS(ns, 'line');
  goalLine.setAttribute('x1', '0');
  goalLine.setAttribute('x2', String(svgW));
  goalLine.setAttribute('y1', String(goalY));
  goalLine.setAttribute('y2', String(goalY));
  goalLine.setAttribute('class', 'ph-rhythm-goal-line');
  svg.appendChild(goalLine);

  days.forEach((d, idx) => {
    const cx = idx * colW + (colW - slotW) / 2;
    if (d.isRest) {
      const tick = document.createElementNS(ns, 'rect');
      tick.setAttribute('x', String(cx + 3));
      tick.setAttribute('y', String(slotTop + slotH - 5));
      tick.setAttribute('width', String(slotW - 6));
      tick.setAttribute('height', '2');
      tick.setAttribute('rx', '1');
      tick.setAttribute('class', 'ph-rhythm-rest-tick');
      svg.appendChild(tick);
    } else {
      const fillH = Math.max(5, Math.min(barInnerH, Math.round((d.mins / maxScale) * barInnerH)));
      const fill = document.createElementNS(ns, 'rect');
      fill.setAttribute('x', String(cx + 2));
      fill.setAttribute('y', String(slotTop + slotH - 2 - fillH));
      fill.setAttribute('width', String(slotW - 4));
      fill.setAttribute('height', String(fillH));
      fill.setAttribute('rx', '5');
      fill.setAttribute('class', d.isToday ? 'ph-rhythm-fill is-today' : 'ph-rhythm-fill');
      svg.appendChild(fill);
    }
  });

  return h('div', { class: 'ph-rhythm' },
    h('div', { class: 'ph-rhythm-head' },
      h('span', null, '7-day rhythm'),
      h('span', { class: 'ph-rhythm-goal-key' },
        h('span', { class: 'ph-rhythm-goal-swatch', 'aria-hidden': 'true' }),
        '30m daily goal',
      ),
    ),
    h('div', { class: 'ph-rhythm-mins', 'aria-hidden': 'true' },
      days.map((d) => h('span', { class: 'ph-rhythm-min' + (d.isRest ? ' is-rest' : '') }, d.isRest ? '–' : `${d.mins}m`)),
    ),
    svg,
    h('div', { class: 'ph-rhythm-days', 'aria-hidden': 'true' },
      days.map((d) => h('span', { class: 'ph-rhythm-day' + (d.isToday ? ' is-today' : '') }, d.label)),
    ),
  );
}

function renderWorkoutRow(ctx, w, data) {
  const { h, st } = ctx;
  const busy = st.busyIds.has(w.id);
  const asking = st.askingIds.has(`workout:${w.id}`);
  const menuOpen = st.openWorkoutMenuId === w.id;
  const allAgents = ctx.personalAgents();
  const agents = orderedAgentsFor(allAgents, 'fitness');
  const primaryAgent = agents[0] || null;
  const kindLabel = w.kind ? w.kind.charAt(0).toUpperCase() + w.kind.slice(1) : 'Workout';
  const dayLabel = formatDueLabel(String(w.startedAt || '').slice(0, 10), '');
  const stats = [
    w.durationMin ? `${w.durationMin} min` : '',
    w.activeKcal ? `${w.activeKcal} kcal` : '',
    w.distanceMi ? `${w.distanceMi} mi` : '',
    w.avgHrBpm ? `${w.avgHrBpm} bpm` : '',
    w.score != null ? `Score ${w.score}` : '',
    w.effort ? w.effort : '',
  ].filter(Boolean);

  return h('li', { class: 'ph-row no-check has-trail-chip' },
    h('div', { class: 'ph-row-main' },
      h('div', { class: 'ph-row-meta' },
        h('span', null, kindLabel),
        h('span', { class: 'ph-meta-sep', 'aria-hidden': 'true' }, '·'),
        h('span', null, w.sourceLabel || w.source || 'Manual'),
        dayLabel ? h('span', { class: 'ph-meta-sep', 'aria-hidden': 'true' }, '·') : null,
        dayLabel ? h('span', null, dayLabel) : null,
      ),
      h('p', { class: 'ph-row-title' }, w.title),
      stats.length ? h('p', { class: 'ph-row-note ph-tabular' }, stats.join(' · ')) : null,
      w.notes ? h('p', { class: 'ph-row-note' }, cleanNote(w.notes)) : null,
    ),
    h('div', { class: 'ph-row-inline-acts' },
      renderAgentChip(h, {
        agent: primaryAgent || { name: 'Coach' },
        allAgents,
        label: asking ? 'Sending…' : 'Ask',
        quiet: true,
        disabled: asking || busy,
        ariaLabel: `Ask ${primaryAgent?.name || 'coach'} about ${w.title}`,
        onClick: () => void ctx.askFitnessHelper('workout', data, w),
      }),
      h('button', {
        type: 'button',
        class: 'ph-more-btn',
        'aria-label': `Options for ${w.title}`,
        'aria-expanded': String(menuOpen),
        onclick: () => {
          st.openWorkoutMenuId = menuOpen ? null : w.id;
          st.openMenuId = null;
          st.openStapleMenuId = null;
          ctx.render();
        },
      }, phIcon('more')),
    ),
    menuOpen
      ? h('div', { class: 'ph-row-menu' },
          agents.slice(1).map((ag) =>
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              disabled: asking || busy,
              onclick: () => void ctx.askFitnessHelper('workout', data, w, ag),
            }, `Ask ${ag.name}`),
          ),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-danger',
            disabled: busy,
            onclick: () => void ctx.removeWorkout(w.id),
          }, 'Remove'),
        )
      : null,
  );
}

function renderConnectQrCard(ctx, intake, sources) {
  const { h, st } = ctx;
  const connectUrl = ctx.fitnessConnectUrlFor ? ctx.fitnessConnectUrlFor(intake.token) : '';
  const intakeUrl = ctx.fitnessIntakeUrlFor(intake.token);
  const qrTarget = connectUrl || intakeUrl;
  const sampleJson = JSON.stringify(
    {
      source: 'apple_health',
      date: localYmd(),
      steps: 8500,
      activeKcal: 520,
      exerciseMin: 35,
      sleepHours: 7.4,
      hrvMs: 62,
      restingHrBpm: 54,
      workouts: [{ title: 'Strength session', kind: 'strength', durationMin: 35, activeKcal: 280 }],
    },
    null,
    2,
  );

  return h('div', { class: 'ph-qr-card', id: 'ph-fitness-qr-card' },
    h('div', { class: 'ph-qr-plate' + (intake.active && qrTarget ? '' : ' is-off') },
      intake.active && qrTarget
        ? renderQrSvg(qrTarget, { size: 184, quiet: 4, label: 'Private iPhone fitness connect QR code' })
        : h('div', { class: 'ph-qr-placeholder', 'aria-hidden': 'true' },
            phIcon('qr', 'is-lg'),
            h('span', null, 'Webhook off'),
          ),
    ),
    h('div', { class: 'ph-qr-body' },
      h('div', { class: 'ph-status-line' },
        intake.active ? h('span', { class: 'ph-live-dot', 'aria-hidden': 'true' }) : null,
        intake.active ? '10-second iPhone connect' : 'Enable push webhook',
      ),
      h('ol', { class: 'ph-qr-steps' },
        h('li', null, h('b', null, '1. Scan QR on iPhone'), ' to open your private connect page'),
        h('li', null, h('b', null, '2. Copy webhook URL'), ' into Apple Shortcuts or Health Auto Export (or upload an export on your phone)'),
        h('li', null, h('b', null, '3. Tap Test ping'), ' to verify live sync'),
      ),
      h('div', { class: 'ph-qr-acts' },
        intake.active && intakeUrl
          ? h('button', {
              type: 'button',
              class: 'ph-btn-quiet',
              onclick: () => ctx.copyText(intakeUrl, 'Fitness webhook URL copied'),
            }, phIcon('copy', 'is-sm'), 'Copy webhook URL')
          : h('button', {
              type: 'button',
              class: 'ph-btn-quiet',
              disabled: st.fitnessIntakeBusy,
              onclick: () => void ctx.fitnessIntakeTokenAction('create'),
            }, st.fitnessIntakeBusy ? 'Enabling…' : 'Enable webhook'),
        intake.active && intake.token
          ? h('button', {
              type: 'button',
              class: 'ph-btn-quiet',
              disabled: st.fitnessPingBusy,
              onclick: () => void ctx.testFitnessPing(intake.token),
            }, st.fitnessPingBusy ? 'Pinging…' : 'Test ping')
          : null,
        h('button', {
          type: 'button',
          class: 'ph-text-act is-muted',
          onclick: () => ctx.openFitnessUploadDialog(),
        }, phIcon('upload', 'is-sm'), 'Upload XML / JSON / CSV / GPX'),
      ),
      intake.active && intakeUrl
        ? h('div', { class: 'ph-qr-sec-acts' },
            connectUrl
              ? h('a', {
                  class: 'ph-text-act is-muted',
                  href: connectUrl,
                  target: '_blank',
                  rel: 'noopener',
                }, phIcon('external', 'is-sm'), 'Open phone page')
              : null,
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              onclick: () => ctx.copyText(sampleJson, 'Shortcut JSON template copied'),
            }, 'Copy JSON template'),
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              disabled: st.fitnessIntakeBusy,
              onclick: () => void ctx.fitnessIntakeTokenAction('rotate'),
            }, 'New URL'),
            h('button', {
              type: 'button',
              class: 'ph-text-act is-danger',
              disabled: st.fitnessIntakeBusy,
              onclick: () => void ctx.fitnessIntakeTokenAction('revoke'),
            }, 'Turn off'),
          )
        : null,
      sources.length
        ? h('div', { class: 'ph-qr-sources' },
            sources.map((src) =>
              h('span', { class: 'ph-source-pill' },
                src.label,
                ' · ',
                [
                  src.workouts ? `${src.workouts} workout${src.workouts === 1 ? '' : 's'}` : '',
                  src.metricDays ? `${src.metricDays}d` : '',
                ].filter(Boolean).join(', '),
              ),
            ),
          )
        : null,
    ),
  );
}

export function renderFitnessView(ctx, data) {
  const { h, st } = ctx;
  const fit = data.fitness || { summary: {}, workouts: [], metrics: [], sources: [], intake: { active: false } };
  const s = fit.summary || {};
  const workouts = fit.workouts || [];
  const metrics = fit.metrics || [];
  const sources = fit.sources || [];
  const intake = fit.intake || { active: false };
  const activeGoals = ctx.itemsIn(data, ['fitness'], false);
  const doneGoals = (data.items || []).filter((i) => i.section === 'fitness' && i.status === 'done');
  const dismissedGoals = (data.items || []).filter((i) => i.section === 'fitness' && isDismissed(i));

  const allAgents = ctx.personalAgents();
  const fitnessAgent = orderedAgentsFor(allAgents, 'fitness')[0] || null;
  const cookingAgent = findSpecialist(allAgents, 'cooking');
  const reviewBusy = st.askingIds.has('fitness:review');
  const bridgeBusy = st.askingIds.has('fitness:fuel_bridge');
  const nut = data.nutrition || null;

  const rhythm = computeLast7DaysActivity(workouts, metrics);
  const hasAnyData = workouts.length > 0 || metrics.length > 0;

  const heroSubParts = [];
  if (s.weekWorkouts) heroSubParts.push(`${s.weekWorkouts} workout${s.weekWorkouts === 1 ? '' : 's'}`);
  if (s.weekStrength) heroSubParts.push(`${s.weekStrength} strength`);
  if (s.weekCardioMin) heroSubParts.push(`${s.weekCardioMin}m cardio`);
  const heroSub = heroSubParts.length
    ? heroSubParts.join(' · ')
    : 'Connect Apple Health, fitnessapp, or upload an export to track weekly rhythm';

  const vitals = [
    s.avgSteps7d != null ? { val: s.avgSteps7d.toLocaleString(), unit: 'avg steps' } : null,
    s.latestSleepHours != null ? { val: `${s.latestSleepHours}h`, unit: 'sleep' } : null,
    s.latestHrvMs != null ? { val: `${s.latestHrvMs} ms`, unit: 'HRV' } : null,
    s.latestRestingHrBpm != null ? { val: String(s.latestRestingHrBpm), unit: 'resting HR' } : null,
    s.latestScore != null ? { val: String(s.latestScore), unit: 'score' } : null,
    s.latestWeightLb != null ? { val: `${s.latestWeightLb}`, unit: 'lb' } : null,
  ].filter(Boolean);

  return h('div', { class: 'ph-grid' },
    h('div', { class: 'ph-col' },
      h('div', { class: 'ph-hero-obj' },
        h('div', { class: 'ph-hero-top' },
          h('div', null,
            h('div', { class: 'ph-hero-num-row' },
              h('span', { class: 'ph-hero-num' + (s.weekMinutes ? ' is-live' : '') }, String(s.weekMinutes || 0)),
              h('span', { class: 'ph-hero-label' }, 'active min this week'),
            ),
            h('p', { class: 'ph-hero-sub' }, heroSub),
          ),
          h('span', { class: 'ph-priv-tag' }, phIcon('lock', 'is-sm'), 'Private only'),
        ),
        renderRhythmStrip(h, rhythm, s.weekWorkouts || 0),
        vitals.length
          ? h('div', { class: 'ph-vitals-grid' },
              vitals.map((v) =>
                h('div', { class: 'ph-vital-cell' },
                  h('div', { class: 'ph-vital-val' }, v.val),
                  h('div', { class: 'ph-vital-lbl' }, v.unit),
                ),
              ),
            )
          : null,
        h('div', { class: 'ph-hero-acts' },
          h('button', {
            type: 'button',
            class: 'ph-btn-primary',
            disabled: reviewBusy,
            onclick: () => void ctx.askFitnessHelper('review', data),
          },
            fitnessAgent ? renderAgentDot(h, fitnessAgent, allAgents, 'is-on-cta') : phIcon('activity'),
            reviewBusy ? 'Sending…' : fitnessAgent ? `Check in with ${fitnessAgent.name}` : 'Weekly fitness review',
          ),
          h('div', { class: 'ph-hero-sec-acts' },
            !hasAnyData
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act is-accent',
                  onclick: () => {
                    if (!intake.active) void ctx.fitnessIntakeTokenAction('create');
                    document.getElementById('ph-fitness-qr-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  },
                }, 'Connect iPhone (10s)')
              : null,
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              onclick: () => ctx.openWorkoutDialog(),
            }, '+ Log workout'),
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              onclick: () => ctx.openMetricDialog(),
            }, '+ Log day'),
          ),
        ),
      ),
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, phIcon('lock', 'is-sm'), 'Training plan & goals'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            onclick: () => ctx.openNewItem('fitness'),
          }, '+ Details'),
        ),
        h('form', { class: 'ph-quick-add', onsubmit: ctx.addQuickFitnessGoal },
          h('input', {
            class: 'ph-quick-input',
            type: 'text',
            name: 'quickFitness',
            enterkeyhint: 'done',
            'aria-label': 'Add a workout goal or focus',
            placeholder: 'Add a workout goal or focus…',
            value: st.quickFitness,
            disabled: st.quickFitnessBusy,
            oninput: (e) => { st.quickFitness = e.target.value; },
          }),
          h('button', {
            type: 'submit',
            class: 'ph-quick-btn',
            disabled: st.quickFitnessBusy,
          }, st.quickFitnessBusy ? 'Adding…' : 'Add'),
        ),
        activeGoals.length
          ? h('ul', { class: 'ph-list' }, activeGoals.map((item) => ctx.renderItemRow(item)))
          : renderQuietBar(h, {
              title: 'Training goals',
              detail: fitnessAgent ? `Add a target above or check in with ${fitnessAgent.name}` : 'No training goals added yet',
            }),
      ),
      (doneGoals.length || dismissedGoals.length)
        ? h('section', { class: 'ph-section' },
            h('div', { class: 'ph-collapse-row' },
              doneGoals.length
                ? h('button', {
                    type: 'button',
                    class: 'ph-text-act is-muted',
                    'aria-expanded': String(st.showDoneFitness),
                    onclick: () => { st.showDoneFitness = !st.showDoneFitness; ctx.render(); },
                  }, `Done (${doneGoals.length})`, phIcon('chev', 'is-sm' + (st.showDoneFitness ? ' is-open' : '')))
                : null,
              dismissedGoals.length
                ? h('button', {
                    type: 'button',
                    class: 'ph-text-act is-muted',
                    'aria-expanded': String(st.showDismissedFitness),
                    onclick: () => { st.showDismissedFitness = !st.showDismissedFitness; ctx.render(); },
                  }, `No action (${dismissedGoals.length})`, phIcon('chev', 'is-sm' + (st.showDismissedFitness ? ' is-open' : '')))
                : null,
            ),
            st.showDoneFitness && doneGoals.length ? h('ul', { class: 'ph-list' }, doneGoals.map((item) => ctx.renderItemRow(item))) : null,
            st.showDismissedFitness && dismissedGoals.length ? h('ul', { class: 'ph-list' }, dismissedGoals.map((item) => ctx.renderItemRow(item))) : null,
          )
        : null,
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Recent workouts'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            onclick: () => ctx.openWorkoutDialog(),
          }, '+ Log'),
        ),
        workouts.length
          ? h('ul', { class: 'ph-list' }, workouts.slice(0, 12).map((w) => renderWorkoutRow(ctx, w, data)))
          : renderQuietBar(h, {
              title: 'Recent workouts',
              detail: 'Connect iPhone or log a session to start your log',
              action: h('button', { type: 'button', class: 'ph-text-act', onclick: () => ctx.openWorkoutDialog() }, '+ Log'),
            }),
      ),
    ),
    h('div', { class: 'ph-col' },
      renderConnectQrCard(ctx, intake, sources),
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, phIcon('lock', 'is-sm'), 'Daily health & readiness'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            onclick: () => ctx.openMetricDialog(),
          }, '+ Log day'),
        ),
        metrics.length
          ? h('ul', { class: 'ph-list' },
              metrics.slice(0, 7).map((m) => {
                const primaryParts = [];
                if (m.steps != null) primaryParts.push(`${m.steps.toLocaleString()} steps`);
                if (m.exerciseMin != null) primaryParts.push(`${m.exerciseMin}m exercise`);
                if (m.activeKcal != null && primaryParts.length < 2) primaryParts.push(`${m.activeKcal} kcal`);
                const secondaryParts = [];
                if (m.sleepHours != null) secondaryParts.push(`${m.sleepHours}h sleep`);
                if (m.hrvMs != null) secondaryParts.push(`${m.hrvMs} ms HRV`);
                if (m.restingHrBpm != null) secondaryParts.push(`${m.restingHrBpm} RHR`);
                if (m.vo2Max != null) secondaryParts.push(`VO2 ${m.vo2Max}`);
                if (m.weightLb != null) secondaryParts.push(`${m.weightLb} lb`);
                const leadLine = primaryParts.length ? primaryParts.join(' · ') : (secondaryParts.length ? secondaryParts.splice(0, 2).join(' · ') : 'Synced');
                const srcLabel = formatFitnessSource(m.source);
                return h('li', { class: 'ph-row no-check' },
                  h('div', { class: 'ph-row-main' },
                    h('div', { class: 'ph-row-meta' },
                      h('span', null, formatDueLabel(m.day, '') || m.day),
                      srcLabel ? h('span', { class: 'ph-meta-sep', 'aria-hidden': 'true' }, '·') : null,
                      srcLabel ? h('span', null, srcLabel) : null,
                    ),
                    h('p', { class: 'ph-row-title ph-tabular' }, leadLine),
                    secondaryParts.length ? h('p', { class: 'ph-row-note ph-tabular' }, secondaryParts.join(' · ')) : null,
                    m.notes ? h('p', { class: 'ph-row-note' }, cleanNote(m.notes)) : null,
                  ),
                  m.readinessScore != null
                    ? h('div', { class: 'ph-row-trail' },
                        h('span', { class: 'ph-score-pill ph-tabular' }, `Score ${m.readinessScore}`),
                      )
                    : null,
                );
              }),
            )
          : renderQuietBar(h, {
              title: 'Daily vitals',
              detail: 'Apple Health and fitnessapp populate steps, sleep, HRV, and resting HR here',
            }),
      ),
      h('div', { class: 'ph-card-box' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Fuel & recovery bridge'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            onclick: () => ctx.setTab('food'),
          }, 'Food hub →'),
        ),
        renderMacroSplitViz(h, {
          nutrition: nut,
          fitnessAgent,
          cookingAgent,
          onSetTargets: () => {
            ctx.setTab('food');
            ctx.openNutritionEditor(data);
          },
        }),
        h('div', { class: 'ph-card-foot' },
          h('span', { class: 'ph-nutrition-focus' },
            nut?.focus
              ? cleanNote(nut.focus)
              : fitnessAgent && cookingAgent
                ? `${fitnessAgent.name} adjusts fuel from workouts and aligns with ${cookingAgent.name}`
                : 'Daily nutrition targets stay aligned with training load',
          ),
          renderAgentChip(h, {
            agent: fitnessAgent || { name: 'Coach' },
            allAgents,
            label: bridgeBusy
              ? 'Sending…'
              : fitnessAgent && cookingAgent
                ? `Sync ${fitnessAgent.name} → ${cookingAgent.name}`
                : fitnessAgent
                  ? `Calibrate fuel`
                  : 'Sync training & fuel',
            disabled: bridgeBusy,
            onClick: () => void ctx.askFitnessHelper('fuel_bridge', data),
          }),
        ),
      ),
    ),
  );
}
