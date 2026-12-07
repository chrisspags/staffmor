import {
  phIcon,
  cleanNote,
  fmtShortTime,
  isDismissed,
  renderAgentDot,
  renderQuietBar,
} from './personal-hub-ui.mjs';

export function renderPlacesView(ctx, data) {
  const { h, st } = ctx;
  const sports = ctx.itemsIn(data, ['sports'], true);
  const places = ctx.itemsIn(data, ['places'], true);
  const dismissedPlaces = (data.items || []).filter(
    (i) => (i.section === 'sports' || i.section === 'places') && isDismissed(i),
  );

  return h('div', { class: 'ph-grid' },
    h('div', { class: 'ph-col' },
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Calls to make'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            onclick: () => ctx.openNewItem('sports'),
          }, '+ Add call'),
        ),
        sports.length
          ? h('ul', { class: 'ph-list' }, sports.map((item) => ctx.renderItemRow(item)))
          : renderQuietBar(h, {
              title: 'Calls to make',
              detail: 'No phone calls queued',
              action: h('button', { type: 'button', class: 'ph-text-act', onclick: () => ctx.openNewItem('sports') }, '+ Add call'),
            }),
      ),
    ),
    h('div', { class: 'ph-col' },
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Saved places'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            onclick: () => ctx.openNewItem('places'),
          }, '+ Details'),
        ),
        h('form', { class: 'ph-quick-add', onsubmit: ctx.addQuickPlace },
          h('input', {
            class: 'ph-quick-input',
            type: 'text',
            name: 'quickPlace',
            enterkeyhint: 'done',
            'aria-label': 'Add a restaurant, spot, or trip idea',
            placeholder: 'Drop a restaurant, weekend spot, or trip idea…',
            value: st.quickPlace,
            disabled: st.quickPlaceBusy,
            oninput: (e) => { st.quickPlace = e.target.value; },
          }),
          h('button', {
            type: 'submit',
            class: 'ph-quick-btn',
            disabled: st.quickPlaceBusy,
          }, st.quickPlaceBusy ? 'Adding…' : 'Add'),
        ),
        places.length
          ? h('ul', { class: 'ph-list' }, places.map((item) => ctx.renderItemRow(item)))
          : renderQuietBar(h, {
              title: 'Saved places',
              detail: 'Save restaurants, weekend spots, or trip ideas here',
            }),
      ),
      dismissedPlaces.length
        ? h('section', { class: 'ph-section' },
            h('div', { class: 'ph-collapse-row' },
              h('button', {
                type: 'button',
                class: 'ph-text-act is-muted',
                'aria-expanded': String(st.showDismissedPlaces),
                onclick: () => { st.showDismissedPlaces = !st.showDismissedPlaces; ctx.render(); },
              }, `No action (${dismissedPlaces.length})`, phIcon('chev', 'is-sm' + (st.showDismissedPlaces ? ' is-open' : ''))),
            ),
            st.showDismissedPlaces ? h('ul', { class: 'ph-list' }, dismissedPlaces.map((item) => ctx.renderItemRow(item))) : null,
          )
        : null,
    ),
  );
}

export function renderMoneyView(ctx, data) {
  const { h, st } = ctx;
  const openMoney = ctx.itemsIn(data, ['money'], false);
  const resolvedMoney = (data.items || []).filter((i) => i.section === 'money' && i.status === 'done');
  const dismissedMoney = (data.items || []).filter((i) => i.section === 'money' && isDismissed(i));
  const playbooks = data.moneyPlaybooks || [];
  const allAgents = ctx.personalAgents();
  const primaryAgent = allAgents[0] || null;

  return h('div', { class: 'ph-grid' },
    h('div', { class: 'ph-col' },
      h('div', { class: 'ph-hero-obj' },
        h('div', { class: 'ph-hero-top' },
          h('div', null,
            h('div', { class: 'ph-hero-num-row' },
              h('span', { class: 'ph-hero-num' + (openMoney.length ? ' is-accent' : '') }, String(openMoney.length)),
              h('span', { class: 'ph-hero-label' }, openMoney.length === 1 ? 'money lead to check' : 'money leads to check'),
            ),
            h('p', { class: 'ph-hero-sub' }, 'Tracks unclaimed property, stalled payouts, credits, and refunds.'),
          ),
          h('span', { class: 'ph-priv-tag' }, phIcon('lock', 'is-sm'), 'Private only'),
        ),
        h('div', { class: 'ph-hero-acts' },
          h('button', {
            type: 'button',
            class: 'ph-btn-primary',
            disabled: st.sweepBusy,
            onclick: () => void ctx.runMoneySweep(null),
          },
            primaryAgent ? renderAgentDot(h, primaryAgent, allAgents, 'is-on-cta') : null,
            st.sweepBusy ? 'Starting sweep…' : primaryAgent ? `Run sweep with ${primaryAgent.name}` : 'Run money sweep',
          ),
          h('div', { class: 'ph-hero-sec-acts' },
            h('button', {
              type: 'button',
              class: 'ph-text-act is-muted',
              onclick: () => ctx.openNewItem('money'),
            }, '+ Log lead'),
          ),
        ),
      ),
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, phIcon('lock', 'is-sm'), 'Active claims & leads'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            onclick: () => ctx.openNewItem('money'),
          }, '+ Add'),
        ),
        openMoney.length
          ? h('ul', { class: 'ph-list' }, openMoney.map((item) => ctx.renderItemRow(item)))
          : renderQuietBar(h, {
              title: 'Claims & leads',
              detail: 'Run a sweep above to check messages, notes, and synced mail',
            }),
      ),
      (resolvedMoney.length || dismissedMoney.length)
        ? h('section', { class: 'ph-section' },
            h('div', { class: 'ph-collapse-row' },
              resolvedMoney.length
                ? h('button', {
                    type: 'button',
                    class: 'ph-text-act is-muted',
                    'aria-expanded': String(st.showResolvedMoney),
                    onclick: () => { st.showResolvedMoney = !st.showResolvedMoney; ctx.render(); },
                  }, `Resolved (${resolvedMoney.length})`, phIcon('chev', 'is-sm' + (st.showResolvedMoney ? ' is-open' : '')))
                : null,
              dismissedMoney.length
                ? h('button', {
                    type: 'button',
                    class: 'ph-text-act is-muted',
                    'aria-expanded': String(st.showDismissedMoney),
                    onclick: () => { st.showDismissedMoney = !st.showDismissedMoney; ctx.render(); },
                  }, `No action (${dismissedMoney.length})`, phIcon('chev', 'is-sm' + (st.showDismissedMoney ? ' is-open' : '')))
                : null,
            ),
            st.showResolvedMoney && resolvedMoney.length ? h('ul', { class: 'ph-list' }, resolvedMoney.map((item) => ctx.renderItemRow(item))) : null,
            st.showDismissedMoney && dismissedMoney.length ? h('ul', { class: 'ph-list' }, dismissedMoney.map((item) => ctx.renderItemRow(item))) : null,
          )
        : null,
    ),
    h('div', { class: 'ph-col' },
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Official recovery checks'),
          h('span', { class: 'ph-sec-meta' }, '1-click agent sweeps'),
        ),
        h('ul', { class: 'ph-list' },
          playbooks.map((pb) => {
            const busy = st.askingIds.has(`pb:${pb.id}`);
            return h('li', { class: 'ph-row no-check has-trail-chip' },
              h('div', { class: 'ph-row-main' },
                h('p', { class: 'ph-row-title' }, pb.title),
                h('p', { class: 'ph-row-note' }, cleanNote(pb.detail)),
              ),
              h('div', { class: 'ph-row-inline-acts' },
                h('div', { class: 'ph-row-chips' },
                  pb.url
                    ? h('a', {
                        class: 'ph-row-link is-quiet',
                        href: pb.url,
                        target: '_blank',
                        rel: 'noopener noreferrer',
                      }, phIcon('external', 'is-sm'), 'Site')
                    : null,
                  h('button', {
                    type: 'button',
                    class: 'ph-row-chip',
                    disabled: busy,
                    onclick: () => void ctx.runMoneySweep(pb),
                  }, busy ? 'Sending…' : 'Run'),
                ),
              ),
            );
          }),
        ),
      ),
    ),
  );
}

export function renderPartnerView(ctx, data) {
  const { h, st } = ctx;
  const share = data.share || { active: false, token: null };
  const url = ctx.shareUrlFor(share.token);
  const diag = data.diagnostics || null;

  return h('div', { class: 'ph-grid' },
    h('div', { class: 'ph-col' },
      h('div', { class: 'ph-hero-obj' },
        h('div', { class: 'ph-status-line' },
          share.active ? h('span', { class: 'ph-live-dot', 'aria-hidden': 'true' }) : null,
          share.active ? 'Partner share link is on' : 'Partner share link is off',
        ),
        h('p', { class: 'ph-hero-sub' }, 'Shows shared food, meals, schedule, and places on their phone with no Staffmor login. Private items and work stay invisible.'),
        share.active && url ? h('div', { class: 'ph-url-box' }, url) : null,
        h('div', { class: 'ph-hero-acts' },
          share.active && url
            ? h('button', {
                type: 'button',
                class: 'ph-btn-primary',
                onclick: () => ctx.copyText(url, 'Partner link copied'),
              }, phIcon('copy'), 'Copy link')
            : h('button', {
                type: 'button',
                class: 'ph-btn-primary',
                disabled: st.shareBusy,
                onclick: () => void ctx.shareAction('create'),
              }, st.shareBusy ? 'Creating…' : 'Create partner link'),
          share.active
            ? h('div', { class: 'ph-hero-sec-acts' },
                url ? h('a', { class: 'ph-text-act is-muted', href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Preview') : null,
                h('button', { type: 'button', class: 'ph-text-act is-muted', disabled: st.shareBusy, onclick: () => void ctx.shareAction('rotate') }, 'New link'),
                h('button', { type: 'button', class: 'ph-text-act is-danger', disabled: st.shareBusy, onclick: () => void ctx.shareAction('revoke') }, 'Turn off'),
              )
            : null,
        ),
      ),
    ),
    h('div', { class: 'ph-col' },
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, phIcon('users', 'is-sm'), 'Privacy fence'),
          share.active ? h('span', { class: 'ph-sec-meta' }, 'Active on partner link') : h('span', { class: 'ph-sec-meta' }, 'Link off'),
        ),
        h('div', { class: 'ph-fence-grid' },
          h('div', { class: 'ph-fence-col' },
            h('h3', { class: 'ph-fence-title' }, 'Partner sees'),
            h('ul', { class: 'ph-fence-list' },
              h('li', null, 'Groceries & staples'),
              h('li', null, 'Meal plan & recipes'),
              h('li', null, 'Shared schedule & house'),
              h('li', null, 'Saved places & calls'),
            ),
          ),
          h('div', { class: 'ph-fence-col is-priv' },
            h('h3', { class: 'ph-fence-title' }, phIcon('lock', 'is-sm'), 'Private to you'),
            h('ul', { class: 'ph-fence-list' },
              h('li', null, 'Fitness & daily vitals'),
              h('li', null, 'Macros & nutrition'),
              h('li', null, 'Money claims & sweeps'),
              h('li', null, 'Private to-dos & Work'),
            ),
          ),
        ),
      ),
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Hub status & sync'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            disabled: st.loading,
            onclick: () => void ctx.load(true),
          }, phIcon('refresh', 'is-sm'), st.loading ? 'Refreshing…' : 'Refresh'),
        ),
        h('dl', { class: 'ph-diag-list' },
          h('div', { class: 'ph-diag-row' },
            h('dt', null, 'Last updated'),
            h('dd', null, fmtShortTime(data.updatedAt) || 'Just now'),
          ),
          h('div', { class: 'ph-diag-row' },
            h('dt', null, 'Calendar items'),
            h('dd', null, diag ? `${diag.calendarItems} open (${diag.calendarAddedCount} on calendar)` : String(data.summary?.scheduleCount || 0)),
          ),
          h('div', { class: 'ph-diag-row' },
            h('dt', null, 'Privacy split'),
            h('dd', null, `${data.summary?.privateCount || 0} private · ${data.summary?.householdCount || 0} shared`),
          ),
          h('div', { class: 'ph-diag-row' },
            h('dt', null, 'Groceries'),
            h('dd', null, diag ? `${diag.needStaples} need · ${diag.lowStaples} low · ${diag.stockedStaples} stocked` : String((data.staples || []).length)),
          ),
          diag?.sources
            ? h('div', { class: 'ph-diag-row' },
                h('dt', null, 'Sources'),
                h('dd', null, [
                  diag.sources.owner ? `${diag.sources.owner} added by you` : '',
                  diag.sources.agent ? `${diag.sources.agent} assistant` : '',
                  diag.sources.ics ? `${diag.sources.ics} .ics` : '',
                  diag.sources.partner ? `${diag.sources.partner} partner` : '',
                ].filter(Boolean).join(' · ') || 'Empty'),
              )
            : null,
        ),
      ),
    ),
  );
}
