import {
  phIcon,
  cleanNote,
  isDismissed,
  orderedAgentsFor,
  renderAgentChip,
  renderProposalBar,
  renderQuietBar,
} from './personal-hub-ui.mjs';
import { renderWholeFoodsHero } from './personal-hub-food.mjs';
import { computeLast7DaysActivity, renderMiniSparkBars } from './personal-hub-fitness.mjs';

function shortestStockWindow(staples) {
  let minDays = null;
  for (const s of staples || []) {
    if (s.bucket === 'stocked' && s.daysUntilLow != null && s.daysUntilLow > 0) {
      if (minDays == null || s.daysUntilLow < minDays) minDays = s.daysUntilLow;
    }
  }
  return minDays;
}

function splitDateAndTime(dueLabel) {
  const s = String(dueLabel || '').trim();
  if (!s) return { main: 'Soon', small: '' };
  const parts = s.split(/\s*·\s*/);
  if (parts.length >= 2) return { main: parts[0], small: parts[1] };
  return { main: s, small: '' };
}

function renderPulseStrip(ctx, data, { schedule, openMoney, rhythm }) {
  const { h } = ctx;
  const cart = data.cartSummary || {};
  const staples = data.staples || [];
  const needCount = cart.needCount || 0;
  const lowCount = cart.lowCount || 0;
  const stockedCount = staples.filter((s) => s.bucket === 'stocked').length;
  const topStore = cart.stores?.[0]?.store || 'Whole Foods';

  const nextEvent = schedule[0] || null;
  const nextDt = nextEvent ? splitDateAndTime(nextEvent.dueLabel) : null;
  const extraEvents = Math.max(0, schedule.length - 1);

  const fitSum = data.fitness?.summary || {};
  const weekMins = fitSum.weekMinutes || 0;
  const weekWorkouts = fitSum.weekWorkouts || 0;
  const sleep = fitSum.latestSleepHours;
  const fitSub = [
    weekWorkouts ? `${weekWorkouts} workout${weekWorkouts === 1 ? '' : 's'}` : '',
    sleep != null ? `${sleep}h sleep` : '',
  ].filter(Boolean).join(' · ') || 'Connect iPhone';

  const moneySub = openMoney.length
    ? `${openMoney[0].title}${openMoney.length > 1 ? ` · +${openMoney.length - 1} more` : ''}`
    : 'Private · All clear';

  return h('div', { class: 'ph-pulse-grid', role: 'group', 'aria-label': 'Household daily pulse' },
    h('button', {
      type: 'button',
      class: 'ph-pulse-card',
      onclick: () => ctx.setTab('food'),
    },
      h('div', { class: 'ph-pulse-head' },
        h('span', null, 'Kitchen'),
        h('span', { class: 'ph-pulse-tag ' + (needCount ? 'is-accent' : lowCount ? 'is-low' : 'is-live') },
          needCount ? `${needCount} out` : lowCount ? `${lowCount} low` : 'Stocked',
        ),
      ),
      h('div', { class: 'ph-pulse-fig' },
        needCount ? topStore : '0',
        !needCount ? h('small', null, 'needed') : null,
      ),
      h('div', { class: 'ph-pulse-sub' },
        needCount || lowCount
          ? `${lowCount} running low · ${stockedCount} stocked`
          : stockedCount ? `All ${stockedCount} staples stocked` : 'Add household staples',
      ),
    ),
    h('button', {
      type: 'button',
      class: 'ph-pulse-card',
      onclick: () => {
        document.getElementById('ph-upcoming-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
      h('div', { class: 'ph-pulse-head' },
        h('span', null, 'Calendar'),
        h('span', { class: 'ph-pulse-tag' + (nextEvent ? ' is-accent' : '') }, nextEvent ? 'Next up' : 'Clear'),
      ),
      h('div', { class: 'ph-pulse-fig' },
        nextDt ? nextDt.main : 'Clear',
        nextDt?.small ? h('small', null, nextDt.small) : null,
      ),
      h('div', { class: 'ph-pulse-sub' },
        nextEvent
          ? `${nextEvent.title}${extraEvents ? ` · +${extraEvents} more` : ''}`
          : 'No upcoming events',
      ),
    ),
    h('button', {
      type: 'button',
      class: 'ph-pulse-card',
      onclick: () => ctx.setTab('fitness'),
    },
      h('div', { class: 'ph-pulse-head' },
        h('span', null, 'Fitness'),
        renderMiniSparkBars(rhythm.days, rhythm.maxScale),
      ),
      h('div', { class: 'ph-pulse-fig' },
        String(weekMins),
        h('small', null, 'min 7d'),
      ),
      h('div', { class: 'ph-pulse-sub' }, fitSub),
    ),
    h('button', {
      type: 'button',
      class: 'ph-pulse-card',
      onclick: () => ctx.setTab('money'),
    },
      h('div', { class: 'ph-pulse-head' },
        h('span', null, 'Money'),
        phIcon('lock', 'is-sm'),
      ),
      h('div', { class: 'ph-pulse-fig' },
        String(openMoney.length),
        h('small', null, openMoney.length === 1 ? 'claim' : 'claims'),
      ),
      h('div', { class: 'ph-pulse-sub' }, moneySub),
    ),
  );
}

function renderEventHero(ctx, item, allAgents) {
  const { h, st } = ctx;
  const primaryAgent = orderedAgentsFor(allAgents, item.section)[0] || null;
  const isPrivate = item.visibility === 'private';
  const isCalAdded = Boolean(item.calendarAddedAt || item.meta?.calendarAddedAt);
  const asking = st.askingIds.has(item.id);
  const loc = String(item.calendar?.location || '').trim();
  const rawDetail = item.detail ? cleanNote(item.detail) : '';
  const detailAlreadyHasLoc = Boolean(loc && rawDetail && rawDetail.toLowerCase().includes(loc.toLowerCase()));
  const detailParts = [
    item.dueLabel,
    loc && !detailAlreadyHasLoc ? loc : '',
    rawDetail,
  ].filter(Boolean);

  return h('div', { class: 'ph-hero-obj' },
    h('div', { class: 'ph-hero-kicker-row' },
      h('span', { class: 'ph-hero-kicker is-accent' }, 'Next up · Pantry stocked'),
      isPrivate
        ? h('span', { class: 'ph-priv-tag' }, phIcon('lock', 'is-sm'), 'Private')
        : h('span', { class: 'ph-sec-meta' }, 'Shared with partner'),
    ),
    h('div', null,
      h('h2', { class: 'ph-hero-title' }, item.title),
      detailParts.length ? h('p', { class: 'ph-hero-sub' }, detailParts.join(' · ')) : null,
    ),
    h('div', { class: 'ph-hero-acts' },
      item.calendarUrl && !isCalAdded
        ? h('a', {
            class: 'ph-btn-primary',
            href: item.calendarUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            onclick: () => { void ctx.markCalendarAdded(item, true); },
          }, phIcon('calendar'), 'Add to calendar')
        : h('button', {
            type: 'button',
            class: 'ph-btn-primary',
            onclick: () => ctx.openEditItem(item),
          }, 'Open details'),
      h('div', { class: 'ph-hero-sec-acts' },
        renderAgentChip(h, {
          agent: primaryAgent || { name: 'Assistant' },
          allAgents,
          label: asking ? 'Sending…' : primaryAgent ? `Ask ${primaryAgent.name}` : 'Ask assistant',
          disabled: asking,
          onClick: () => void ctx.requestItemHelp(item, primaryAgent),
        }),
      ),
    ),
  );
}

function renderCalmHero(ctx, data) {
  const { h } = ctx;
  const stockedCount = (data.staples || []).filter((s) => s.bucket === 'stocked').length;
  const weekMins = data.fitness?.summary?.weekMinutes || 0;
  const shareActive = Boolean(data.share?.active);
  const parts = [
    stockedCount ? `${stockedCount} staples stocked` : 'Pantry clear',
    weekMins ? `${weekMins} active min this week` : '',
    shareActive ? 'Partner link active' : 'Partner link off',
  ].filter(Boolean);

  return h('div', { class: 'ph-hero-obj' },
    h('div', { class: 'ph-hero-kicker-row' },
      h('span', { class: 'ph-hero-kicker is-live' }, 'All clear'),
      shareActive ? h('span', { class: 'ph-sec-meta' }, 'Synced with partner') : null,
    ),
    h('div', null,
      h('h2', { class: 'ph-hero-title' }, 'Household ready'),
      h('p', { class: 'ph-hero-sub' }, parts.join(' · ')),
    ),
    h('div', { class: 'ph-hero-acts' },
      h('button', {
        type: 'button',
        class: 'ph-btn-primary',
        onclick: () => ctx.openReceiptDialog('Whole Foods'),
      }, phIcon('receipt'), 'Paste receipt'),
      h('div', { class: 'ph-hero-sec-acts' },
        h('button', {
          type: 'button',
          class: 'ph-text-act',
          onclick: () => ctx.openNewItem('focus'),
        }, '+ Add item'),
        h('button', {
          type: 'button',
          class: 'ph-text-act is-muted',
          onclick: () => ctx.openNewStaple(),
        }, '+ Add grocery'),
      ),
    ),
  );
}

export function renderOverviewView(ctx, data) {
  const { h, st } = ctx;
  const schedule = ctx.itemsIn(data, ['schedule']);
  const notesAndHome = ctx.itemsIn(data, ['focus', 'home']);
  const privateNotes = notesAndHome.filter((i) => i.visibility === 'private');
  const sharedHome = notesAndHome.filter((i) => i.visibility !== 'private');
  const openMoney = ctx.itemsIn(data, ['money'], false);
  const completedOverview = (data.items || []).filter(
    (i) => (i.section === 'schedule' || i.section === 'focus' || i.section === 'home') && i.status === 'done',
  );
  const dismissedOverview = (data.items || []).filter(
    (i) => (i.section === 'schedule' || i.section === 'focus' || i.section === 'home') && isDismissed(i),
  );
  const staples = data.staples || [];
  const needCount = data.cartSummary?.needCount || 0;
  const urgentStaples = staples.filter((s) => s.bucket === 'need' || s.bucket === 'low').slice(0, 6);
  const proposals = data.proposals || [];
  const allAgents = ctx.personalAgents();
  const primaryAgent = orderedAgentsFor(allAgents, 'general')[0] || null;
  const rhythm = computeLast7DaysActivity(data.fitness?.workouts || [], data.fitness?.metrics || []);

  const nextEvent = schedule[0] || null;
  const heroState = needCount > 0
    ? 'groceries'
    : nextEvent
      ? 'event'
      : proposals.length > 0
        ? 'proposal'
        : 'calm';

  const topProposals = heroState === 'proposal' ? proposals.slice(1) : proposals;
  const remainingSchedule = heroState === 'event' && nextEvent
    ? schedule.filter((i) => i.id !== nextEvent.id)
    : schedule;
  const stockedDays = shortestStockWindow(staples);
  const lowCount = data.cartSummary?.lowCount || 0;
  const askGeneralBusy = st.askingIds.has('overview:general');
  const kitchenQuietDetail = lowCount
    ? `Pantry stocked · ${lowCount} running low`
    : stockedDays
      ? `Pantry is stocked for the next ${stockedDays} day${stockedDays === 1 ? '' : 's'}`
      : 'Pantry is stocked right now';
  const kitchenQuietBar = renderQuietBar(h, {
    title: 'Kitchen',
    detail: kitchenQuietDetail,
    action: h('button', {
      type: 'button',
      class: 'ph-text-act',
      onclick: () => ctx.openReceiptDialog('Whole Foods'),
    }, phIcon('receipt', 'is-sm'), 'Paste receipt'),
  });

  const heroNode =
    heroState === 'groceries'
      ? renderWholeFoodsHero(ctx, data, { storeFilter: 'All', showMealPlanBtn: false })
      : heroState === 'event'
        ? renderEventHero(ctx, nextEvent, allAgents)
        : heroState === 'proposal'
          ? renderProposalBar(h, {
              proposals,
              allAgents,
              busyIds: st.busyIds,
              onApply: (p) => void ctx.applyProposal(p),
              onDismiss: (p) => void ctx.dismissProposal(p),
              heroMode: true,
            })
          : renderCalmHero(ctx, data);

  return h('div', { class: 'ph-overview-stack' },
    topProposals.length
      ? renderProposalBar(h, {
          proposals: topProposals,
          allAgents,
          busyIds: st.busyIds,
          showAll: st.showAllProposals,
          onToggleAll: () => { st.showAllProposals = !st.showAllProposals; ctx.render(); },
          onApply: (p) => void ctx.applyProposal(p),
          onDismiss: (p) => void ctx.dismissProposal(p),
        })
      : null,
    renderPulseStrip(ctx, data, { schedule, openMoney, rhythm }),
    h('div', { class: 'ph-grid' },
      h('div', { class: 'ph-col' },
        heroNode,
        heroState !== 'groceries' ? kitchenQuietBar : null,
        h('section', { class: 'ph-section', id: 'ph-upcoming-sec' },
          h('div', { class: 'ph-sec-head' },
            h('h2', { class: 'ph-sec-label' }, heroState === 'event' ? 'More upcoming' : 'Upcoming & calendar'),
            h('div', { class: 'ph-sec-acts' },
              h('button', {
                type: 'button',
                class: 'ph-text-act is-muted',
                onclick: () => ctx.openIcsDialog(),
              }, 'Import .ics'),
              h('button', {
                type: 'button',
                class: 'ph-text-act is-muted',
                onclick: () => ctx.openNewItem('schedule'),
              }, '+ Event'),
            ),
          ),
          remainingSchedule.length
            ? h('ul', { class: 'ph-list' }, remainingSchedule.map((item) => ctx.renderItemRow(item)))
            : renderQuietBar(h, {
                title: 'Calendar',
                detail: heroState === 'event' ? 'No other events lined up' : 'Nothing on the schedule yet',
                action: h('button', { type: 'button', class: 'ph-text-act', onclick: () => ctx.openNewItem('schedule') }, '+ Event'),
              }),
        ),
      ),
      h('div', { class: 'ph-col' },
        h('section', { class: 'ph-section' },
          h('div', { class: 'ph-sec-head' },
            h('h2', { class: 'ph-sec-label' }, phIcon('lock', 'is-sm'), 'Rolling to-do & private'),
            h('div', { class: 'ph-sec-acts' },
              primaryAgent
                ? renderAgentChip(h, {
                    agent: primaryAgent,
                    allAgents,
                    label: askGeneralBusy ? 'Sending…' : `Ask ${primaryAgent.name}`,
                    quiet: true,
                    disabled: askGeneralBusy,
                    onClick: () => void ctx.askOverviewHelper(data),
                  })
                : null,
              h('button', {
                type: 'button',
                class: 'ph-text-act is-muted',
                onclick: () => ctx.openNewItem('focus'),
              }, '+ Details'),
            ),
          ),
          h('form', { class: 'ph-quick-add', onsubmit: ctx.addQuickTodo },
            h('input', {
              class: 'ph-quick-input',
              type: 'text',
              name: 'quickTodo',
              enterkeyhint: 'done',
              'aria-label': 'Add an activity or private to-do',
              placeholder: 'Add an activity or private to-do…',
              value: st.quickTodo,
              disabled: st.quickTodoBusy,
              oninput: (e) => { st.quickTodo = e.target.value; },
            }),
            h('button', {
              type: 'submit',
              class: 'ph-quick-btn',
              disabled: st.quickTodoBusy,
            }, st.quickTodoBusy ? 'Adding…' : 'Add'),
          ),
          privateNotes.length
            ? h('ul', { class: 'ph-list' }, privateNotes.map((item) => ctx.renderItemRow(item)))
            : renderQuietBar(h, { title: 'Rolling list', detail: 'Nothing pending right now' }),
        ),
        sharedHome.length
          ? h('section', { class: 'ph-section' },
              h('div', { class: 'ph-sec-head' },
                h('h2', { class: 'ph-sec-label' }, 'House & shared'),
                h('button', {
                  type: 'button',
                  class: 'ph-text-act is-muted',
                  onclick: () => ctx.openNewItem('home'),
                }, '+ House'),
              ),
              h('ul', { class: 'ph-list' }, sharedHome.map((item) => ctx.renderItemRow(item))),
            )
          : null,
        urgentStaples.length
          ? h('section', { class: 'ph-section' },
              h('div', { class: 'ph-sec-head' },
                h('h2', { class: 'ph-sec-label' }, 'Need now & running low'),
                h('button', {
                  type: 'button',
                  class: 'ph-text-act is-muted',
                  onclick: () => ctx.setTab('food'),
                }, 'Food hub →'),
              ),
              h('ul', { class: 'ph-list' }, urgentStaples.map((s) => ctx.renderStapleRow(s, { compact: true }))),
            )
          : (heroState === 'groceries' ? kitchenQuietBar : null),
        (completedOverview.length || dismissedOverview.length)
          ? h('section', { class: 'ph-section' },
              h('div', { class: 'ph-collapse-row' },
                completedOverview.length
                  ? h('button', {
                      type: 'button',
                      class: 'ph-text-act is-muted',
                      'aria-expanded': String(st.showCompleted),
                      onclick: () => { st.showCompleted = !st.showCompleted; ctx.render(); },
                    }, `Completed (${completedOverview.length})`, phIcon('chev', 'is-sm' + (st.showCompleted ? ' is-open' : '')))
                  : null,
                dismissedOverview.length
                  ? h('button', {
                      type: 'button',
                      class: 'ph-text-act is-muted',
                      'aria-expanded': String(st.showDismissed),
                      onclick: () => { st.showDismissed = !st.showDismissed; ctx.render(); },
                    }, `No action (${dismissedOverview.length})`, phIcon('chev', 'is-sm' + (st.showDismissed ? ' is-open' : '')))
                  : null,
              ),
              st.showCompleted && completedOverview.length ? h('ul', { class: 'ph-list' }, completedOverview.map((item) => ctx.renderItemRow(item))) : null,
              st.showDismissed && dismissedOverview.length ? h('ul', { class: 'ph-list' }, dismissedOverview.map((item) => ctx.renderItemRow(item))) : null,
            )
          : null,
      ),
    ),
  );
}
