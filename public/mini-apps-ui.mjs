import { phIcon, fmtShortTime } from './personal-hub-ui.mjs';
import { renderQrSvg } from './qr-svg.mjs';

function formatBytes(n) {
  const b = Number(n || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

export function renderMiniAppsView(ctx) {
  const { h, st } = ctx;
  const apps = Array.isArray(st.miniApps) ? st.miniApps : [];
  const loading = Boolean(st.miniAppsLoading);

  const cards = apps.map((app) => {
    const shareUrl = ctx.miniAppUrlFor(app.sharePath);
    const openUrl = app.status === 'active'
      ? shareUrl
      : ctx.miniAppPreviewUrlFor(app.id);
    const exportUrl = ctx.miniAppExportUrlFor(app.id);
    const transferUrl = ctx.miniAppTransferUrlFor(app.id);
    const busy = st.busyIds.has('ma:' + app.id);
    const menuOpen = st.openMiniAppMenuId === app.id;
    const handedOff = Boolean(app.handedOff);
    const claimed = Boolean(app.handoffClaimedAt);
    const handoffPending = Boolean(app.handoffPending && app.handoffPath);
    const active = app.status === 'active' && !handedOff;
    const feedbackMode = app.feedbackMode || (app.allowRecipientRequests === false ? 'off' : 'agent');
    const directOn = feedbackMode === 'agent';
    const handoffOn = app.allowHandoff !== false;

    const metaParts = claimed
      ? [
          app.handedOffTo ? `Taken over by ${app.handedOffTo}` : 'Taken over by new owner',
          app.handoffClaimedAt ? fmtShortTime(app.handoffClaimedAt) : '',
          'Detached from your Staffmor',
        ].filter(Boolean)
      : [
          `v${app.currentVersion}`,
          app.maintainerName ? `maintained by ${app.maintainerName}` : (app.createdByName ? `by ${app.createdByName}` : ''),
          app.updatedAt ? `updated ${fmtShortTime(app.updatedAt)}` : '',
          app.stateBytes > 2 ? `${formatBytes(app.stateBytes)} saved` : '',
        ].filter(Boolean);

    const statusPill = claimed
      ? h('span', { class: 'ma-pill is-handed-off' }, 'Handed off')
      : handoffPending
        ? h('span', { class: 'ma-pill is-handoff-pending' }, handedOff ? 'Detached · awaiting claim' : 'Takeover link active')
        : h('span', { class: 'ma-pill ' + (active ? 'is-live' : 'is-paused') }, active ? 'Live' : 'Paused');

    const feedbackPill = !claimed && !handedOff
      ? (feedbackMode === 'owner'
          ? h('span', { class: 'ma-pill is-tf' }, 'Feedback → you')
          : feedbackMode === 'agent' && app.maintainerName
            ? h('span', { class: 'ma-pill is-tf' }, `Auto tweaks · ${app.maintainerName}`)
            : null)
      : null;

    return h('article', { class: 'ma-card' + (active ? '' : ' is-paused') + (claimed ? ' is-handed-off' : ''), 'data-mini-app-id': app.id },
      h('div', { class: 'ma-card-head' },
        h('div', { class: 'ma-card-icon', 'aria-hidden': 'true' }, app.icon || '✨'),
        h('div', { class: 'ma-card-ident' },
          h('div', { class: 'ma-card-title-row' },
            h('h3', { class: 'ma-card-title' }, app.title),
            app.recipientName ? h('span', { class: 'ma-pill is-for' }, 'For ' + app.recipientName) : null,
            statusPill,
            !claimed && app.hasPasscode ? h('span', { class: 'ma-pill is-pin' }, phIcon('lock', 'is-xs'), 'PIN') : null,
            feedbackPill,
            !claimed && app.openRequestsCount > 0 ? h('span', { class: 'ma-pill is-pin' }, `${app.openRequestsCount} feedback`) : null,
          ),
          app.summary ? h('p', { class: 'ma-card-summary' }, app.summary) : null,
          h('p', { class: 'ma-card-meta' }, metaParts.join(' · ')),
        ),
      ),
      claimed
        ? h('footer', { class: 'ma-card-acts' },
            h('button', {
              type: 'button',
              class: 'ph-btn-secondary',
              disabled: busy,
              onclick: () => void ctx.removeMiniApp(app),
            }, 'Delete retired copy'),
          )
        : h('footer', { class: 'ma-card-acts' },
            !handedOff
              ? h('a', {
                  class: 'ph-btn-primary ma-act-primary',
                  href: openUrl,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                }, phIcon('external', 'is-sm'), active ? 'Open' : 'Preview')
              : null,
            h('button', {
              type: 'button',
              class: handedOff ? 'ph-btn-primary' : 'ph-btn-secondary',
              disabled: busy,
              onclick: () => ctx.openMiniAppShare(app, handoffPending || handedOff ? 'takeover' : 'hosted'),
            }, phIcon('qr', 'is-sm'), handoffPending ? 'Share / Hand off' : 'Share'),
            !handedOff && app.openRequestsCount > 0
              ? h('button', {
                  type: 'button',
                  class: 'ph-btn-secondary',
                  disabled: busy,
                  onclick: () => void ctx.openMiniAppRequests(app),
                }, `Feedback (${app.openRequestsCount})`)
              : null,
            !handedOff
              ? h('button', {
                  type: 'button',
                  class: 'ph-btn-secondary',
                  disabled: busy,
                  onclick: () => ctx.askAgentUpdateMiniApp(app),
                }, 'Update with agent')
              : null,
            h('button', {
              type: 'button',
              class: 'ph-icon-btn ma-more-btn',
              'aria-label': `More actions for ${app.title}`,
              'aria-expanded': String(menuOpen),
              disabled: busy,
              onclick: () => {
                st.openMiniAppMenuId = menuOpen ? null : app.id;
                ctx.render();
              },
            }, phIcon('more')),
          ),
      !claimed && menuOpen
        ? h('div', { class: 'ma-card-more' },
            active
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act',
                  disabled: busy,
                  onclick: () => ctx.copyText(shareUrl, `Copied link for ${app.title}`),
                }, 'Copy app link')
              : null,
            !handedOff
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act',
                  disabled: busy,
                  onclick: () => void ctx.openMiniAppRequests(app),
                }, app.openRequestsCount > 0 ? `Feedback (${app.openRequestsCount} open)` : 'Feedback & requests')
              : null,
            !handedOff
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act',
                  disabled: busy,
                  onclick: () => void ctx.toggleMiniAppStatus(app),
                }, active ? 'Pause link' : 'Turn link on')
              : null,
            !handedOff
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act',
                  disabled: busy,
                  onclick: () => void ctx.toggleMiniAppFlag(app, 'allowHandoff', !handoffOn),
                }, handoffOn ? 'Turn off self-handoff' : 'Allow self-handoff')
              : null,
            !handedOff
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act',
                  disabled: busy,
                  onclick: () => ctx.openMiniAppPasscode(app),
                }, app.hasPasscode ? 'Change or remove PIN' : 'Add PIN lock')
              : null,
            h('button', {
              type: 'button',
              class: 'ph-text-act',
              disabled: busy,
              onclick: () => void ctx.openMiniAppVersions(app),
            }, `Versions (v${app.currentVersion})`),
            !handedOff
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act',
                  disabled: busy,
                  onclick: () => void ctx.rotateMiniAppLink(app),
                }, 'Rotate link')
              : null,
            h('a', {
              class: 'ph-text-act',
              href: exportUrl,
              download: `${app.title}.html`,
              rel: 'noopener',
            }, 'Download standalone HTML'),
            h('a', {
              class: 'ph-text-act',
              href: transferUrl,
              download: `${app.title}.staffmor-app.json`,
              rel: 'noopener',
            }, 'Download transfer file'),
            app.stateBytes > 2
              ? h('button', {
                  type: 'button',
                  class: 'ph-text-act is-danger',
                  disabled: busy,
                  onclick: () => void ctx.resetMiniAppData(app),
                }, 'Clear saved data')
              : null,
            h('button', {
              type: 'button',
              class: 'ph-text-act is-danger',
              disabled: busy,
              onclick: () => void ctx.removeMiniApp(app),
            }, 'Delete app'),
          )
        : null,
    );
  });

  const importFileId = 'ph-ma-import-input';

  return h('div', { class: 'ma-wrap' },
    h('div', { class: 'ph-hero-obj ma-hero' },
      h('div', { class: 'ma-hero-copy' },
        h('div', { class: 'ph-status-line' },
          h('span', { class: 'ph-live-dot is-field', 'aria-hidden': 'true' }),
          apps.length ? `${apps.length} mini-app${apps.length === 1 ? '' : 's'} ready to share` : 'Apps for People',
        ),
        h('p', { class: 'ph-hero-sub' },
          'Ask any Staffmor agent to spin up a custom interactive web app for someone in your life. Share it to collect feedback and push live updates yourself, or hand it off cleanly so the new user can onboard Staffmor with their coding app and take full ownership.',
        ),
      ),
      h('div', { class: 'ph-hero-acts' },
        h('button', {
          type: 'button',
          class: 'ph-btn-primary',
          onclick: () => ctx.askAgentBuildMiniApp(),
        }, phIcon('plus', 'is-sm'), 'Ask an agent to build an app'),
        h('button', {
          type: 'button',
          class: 'ph-btn-secondary',
          onclick: () => ctx.openMiniAppClaim(''),
        }, phIcon('external', 'is-sm'), 'Claim handoff link'),
        h('input', {
          id: importFileId,
          class: 'ph-file-hidden',
          type: 'file',
          accept: '.json,.staffmor-app.json,application/json',
          onchange: (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void ctx.importMiniAppFile(f);
          },
        }),
        h('label', { class: 'ph-btn-secondary', for: importFileId }, phIcon('upload', 'is-sm'), 'Import file'),
        h('button', {
          type: 'button',
          class: 'ph-text-act is-muted',
          disabled: loading,
          onclick: () => void ctx.loadMiniApps(true),
        }, phIcon('refresh', 'is-sm'), loading ? 'Refreshing…' : 'Refresh'),
      ),
    ),
    apps.length
      ? h('div', { class: 'ma-grid' }, cards)
      : h('section', { class: 'ph-section ma-empty-card' },
          h('h2', { class: 'ph-sec-label' }, 'No mini-apps yet'),
          h('p', { class: 'ma-empty-copy' },
            'Examples: a therapy superbill generator for your spouse, a kid chore & allowance tracker, a medication log for a parent, or a shared weekend trip planner. Tell any agent in chat what to build and who it is for — it will appear here automatically.',
          ),
        ),
  );
}

export function renderMiniAppQrModal(h, { app, url, onCopy, onClose }) {
  const qr = url ? renderQrSvg(url, { size: 196, quiet: 4, label: `QR code for ${app.title}` }) : null;
  return h('div', { class: 'ph-modal-body ma-qr-modal' },
    h('div', { class: 'ph-modal-head' },
      h('h2', { id: 'ph-ma-qr-title', class: 'ph-modal-title' }, `${app.icon || '✨'} ${app.title}`),
      h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
    ),
    app.recipientName ? h('p', { class: 'ma-modal-sub' }, `Share with ${app.recipientName}`) : null,
    qr ? h('div', { class: 'ma-qr-frame' }, qr) : null,
    h('p', { class: 'ma-qr-hint' }, 'Scan with iPhone or iPad Camera, then tap Share → Add to Home Screen for an app icon.'),
    url ? h('div', { class: 'ph-url-box' }, url) : null,
    h('div', { class: 'ph-drawer-foot' },
      h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: onClose }, 'Done'),
      h('button', { type: 'button', class: 'ph-btn-primary', onclick: () => onCopy(url) }, phIcon('copy', 'is-sm'), 'Copy link'),
    ),
  );
}

export function renderMiniAppPasscodeModal(h, { app, form, busy, onSubmit, onClear, onClose }) {
  return h('form', { class: 'ph-modal-body', onsubmit: onSubmit },
    h('div', { class: 'ph-modal-head' },
      h('h2', { id: 'ph-ma-pin-title', class: 'ph-modal-title' }, app.hasPasscode ? `PIN lock · ${app.title}` : `Add PIN lock · ${app.title}`),
      h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
    ),
    h('p', { class: 'ma-modal-sub' }, 'Optional 4–16 letter/digit passcode required before this app loads or reads saved data.'),
    h('input', {
      type: 'text',
      inputmode: 'numeric',
      class: 'ph-input is-wide',
      placeholder: '4–16 digits or letters (e.g. 2468)',
      maxlength: 16,
      value: form.passcode,
      oninput: (e) => { form.passcode = e.target.value; },
    }),
    h('div', { class: 'ph-drawer-foot' },
      app.hasPasscode
        ? h('button', { type: 'button', class: 'ph-text-act is-danger', disabled: busy, onclick: onClear }, 'Remove PIN')
        : h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: onClose }, 'Cancel'),
      h('button', { type: 'submit', class: 'ph-btn-primary', disabled: busy }, busy ? 'Saving…' : 'Save PIN'),
    ),
  );
}

export function renderMiniAppVersionsModal(h, { app, versions, busy, onRollback, onClose }) {
  const list = Array.isArray(versions) ? versions : [];
  return h('div', { class: 'ph-modal-body' },
    h('div', { class: 'ph-modal-head' },
      h('h2', { id: 'ph-ma-ver-title', class: 'ph-modal-title' }, `Versions · ${app.title}`),
      h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
    ),
    h('p', { class: 'ma-modal-sub' }, 'Rolling back creates a new live version at the same link without deleting saved data.'),
    h('ul', { class: 'ma-ver-list' },
      list.map((v) => h('li', { class: 'ma-ver-row' },
        h('div', { class: 'ma-ver-info' },
          h('strong', null, `v${v.version}` + (v.version === app.currentVersion ? ' (current)' : '')),
          h('span', { class: 'ma-ver-note' }, v.changelog || 'Update'),
          h('span', { class: 'ma-ver-meta' }, `${v.authorName || 'Owner'} · ${formatBytes(v.htmlBytes)} · ${fmtShortTime(v.createdAt)}`),
        ),
        v.version !== app.currentVersion
          ? h('button', {
              type: 'button',
              class: 'ph-btn-secondary',
              disabled: busy,
              onclick: () => onRollback(v.version),
            }, 'Roll back')
          : null,
      )),
    ),
    h('div', { class: 'ph-drawer-foot' },
      h('button', { type: 'button', class: 'ph-btn-primary', onclick: onClose }, 'Close'),
    ),
  );
}

export function renderMiniAppRequestsModal(h, { app, requests, busy, onForward, onResolve, onAskAgentUpdate, onClose }) {
  const list = Array.isArray(requests) ? requests : [];
  const fm = app.feedbackMode || (app.allowRecipientRequests === false ? 'off' : 'agent');
  const subText = fm === 'owner'
    ? 'Review mode: recipient feedback lands here for you first. Forward any note to your coding agent in 1 click or push an update yourself.'
    : fm === 'agent' && app.maintainerName
      ? `Auto mode: recipient feedback goes straight to ${app.maintainerName} with an untrusted-input fence.`
      : 'Feedback is currently turned off. Turn on recipient feedback in Share anytime.';

  return h('div', { class: 'ph-modal-body' },
    h('div', { class: 'ph-modal-head' },
      h('h1', { id: 'ph-ma-req-title', class: 'ph-modal-title' }, `Feedback & updates · ${app.title}`),
      h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
    ),
    h('p', { class: 'ma-modal-sub' }, subText),
    busy
      ? h('p', { class: 'ma-modal-sub' }, 'Loading…')
      : list.length === 0
        ? h('p', { class: 'ma-modal-sub' }, 'No recipient feedback yet.')
        : h('ul', { class: 'ma-ver-list' },
            list.map((r) => {
              const isOpen = r.status === 'open';
              const dispatched = Boolean(r.noticeMessageId);
              const badgeLabel = r.status === 'done'
                ? `Shipped${r.resolvedVersion ? ` in v${r.resolvedVersion}` : ''}`
                : r.status === 'declined'
                  ? 'Declined'
                  : dispatched
                    ? `With ${app.maintainerName || 'agent'}`
                    : 'Needs review';
              return h('li', { class: 'ma-ver-row ma-req-row' },
                h('div', { class: 'ma-ver-info' },
                  h('strong', null, r.text),
                  r.agentReply ? h('span', { class: 'ma-ver-note' }, r.agentReply) : null,
                  h('span', { class: 'ma-ver-meta' }, [badgeLabel, fmtShortTime(r.createdAt)].filter(Boolean).join(' · ')),
                  isOpen
                    ? h('div', { class: 'ma-req-acts' },
                        !dispatched && typeof onForward === 'function'
                          ? h('button', {
                              type: 'button',
                              class: 'ph-btn-secondary ma-req-act-btn',
                              disabled: busy,
                              onclick: () => onForward(app, r),
                            }, app.maintainerName ? `Send to ${app.maintainerName}` : 'Send to agent')
                          : null,
                        typeof onResolve === 'function'
                          ? h('button', {
                              type: 'button',
                              class: 'ph-text-act',
                              disabled: busy,
                              onclick: () => onResolve(app, r, 'done'),
                            }, 'Mark shipped')
                          : null,
                        typeof onResolve === 'function'
                          ? h('button', {
                              type: 'button',
                              class: 'ph-text-act is-muted',
                              disabled: busy,
                              onclick: () => onResolve(app, r, 'declined'),
                            }, 'Decline')
                          : null,
                      )
                    : null,
                ),
              );
            }),
          ),
    h('div', { class: 'ph-drawer-foot' },
      typeof onAskAgentUpdate === 'function'
        ? h('button', { type: 'button', class: 'ph-btn-secondary', onclick: () => { onClose(); onAskAgentUpdate(app); } }, 'Push update with agent')
        : null,
      h('button', { type: 'button', class: 'ph-btn-primary', onclick: onClose }, 'Close'),
    ),
  );
}

export function renderMiniAppShareModal(h, {
  app,
  tab,
  onSelectTab,
  shareUrl,
  handoffUrl,
  handoffForm,
  busy,
  onSetFeedbackMode,
  onToggleAllowHandoff,
  onCreateHandoff,
  onCancelHandoff,
  onCopy,
  onOpenFeedback,
  onClose,
}) {
  const activeTab = tab === 'takeover' ? 'takeover' : 'hosted';
  const feedbackMode = app.feedbackMode || (app.allowRecipientRequests === false ? 'off' : 'agent');
  const hasHandoffLink = Boolean(app.handoffPending && handoffUrl);
  const hostedQr = shareUrl ? renderQrSvg(shareUrl, { size: 176, quiet: 4, label: `Share QR for ${app.title}` }) : null;
  const handoffQr = hasHandoffLink ? renderQrSvg(handoffUrl, { size: 176, quiet: 4, label: `Takeover QR for ${app.title}` }) : null;

  return h('div', { class: 'ph-modal-body ma-share-modal' },
    h('div', { class: 'ph-modal-head' },
      h('h1', { id: 'ph-ma-share-title', class: 'ph-modal-title' }, `Share · ${app.title}`),
      h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
    ),
    h('div', { class: 'ma-share-tabs', role: 'tablist', 'aria-label': 'Choose how to share this app' },
      h('button', {
        type: 'button',
        role: 'tab',
        id: 'ma-share-tab-hosted',
        class: 'ma-share-tab',
        'aria-selected': String(activeTab === 'hosted'),
        onclick: () => onSelectTab('hosted'),
      }, 'Share & keep updating'),
      h('button', {
        type: 'button',
        role: 'tab',
        id: 'ma-share-tab-ho',
        class: 'ma-share-tab',
        'aria-selected': String(activeTab === 'takeover'),
        onclick: () => onSelectTab('takeover'),
      }, 'Hand off ownership'),
    ),
    activeTab === 'hosted'
      ? h('div', { role: 'tabpanel', 'aria-labelledby': 'ma-share-tab-hosted', class: 'ma-share-panel' },
          h('p', { class: 'ma-modal-sub' },
            'Keep hosting the app on your Staffmor: they add it to their Home Screen, send feedback from inside the app, and get your updates right away with zero reinstall.',
          ),
          hostedQr ? h('div', { class: 'ma-qr-frame' }, hostedQr) : null,
          shareUrl ? h('div', { class: 'ph-url-box' }, shareUrl) : null,
          h('fieldset', { class: 'ma-radio-group' },
            h('legend', { class: 'ma-radio-legend' }, 'How recipient feedback works'),
            h('label', { class: 'ma-radio-card' + (feedbackMode === 'owner' ? ' is-selected' : '') },
              h('input', {
                type: 'radio',
                name: 'ma-feedback-mode',
                value: 'owner',
                checked: feedbackMode === 'owner',
                disabled: busy,
                onchange: () => onSetFeedbackMode(app, 'owner'),
              }),
              h('span', { class: 'ma-radio-copy' },
                h('strong', null, 'Review with me first'),
                h('small', null, 'Feedback lands in your Apps inbox so you decide what to forward or ship.'),
              ),
            ),
            h('label', { class: 'ma-radio-card' + (feedbackMode === 'agent' ? ' is-selected' : '') },
              h('input', {
                type: 'radio',
                name: 'ma-feedback-mode',
                value: 'agent',
                checked: feedbackMode === 'agent',
                disabled: busy,
                onchange: () => onSetFeedbackMode(app, 'agent'),
              }),
              h('span', { class: 'ma-radio-copy' },
                h('strong', null, app.maintainerName ? `Auto-handle with ${app.maintainerName}` : 'Auto-handle with agent'),
                h('small', null, 'Feedback goes directly to the maintainer agent with a safety fence.'),
              ),
            ),
            h('label', { class: 'ma-radio-card' + (feedbackMode === 'off' ? ' is-selected' : '') },
              h('input', {
                type: 'radio',
                name: 'ma-feedback-mode',
                value: 'off',
                checked: feedbackMode === 'off',
                disabled: busy,
                onchange: () => onSetFeedbackMode(app, 'off'),
              }),
              h('span', { class: 'ma-radio-copy' },
                h('strong', null, 'Feedback off'),
                h('small', null, 'Hosted app only — you can still push updates anytime.'),
              ),
            ),
          ),
          h('label', { class: 'ma-check-row' },
            h('input', {
              type: 'checkbox',
              checked: app.allowHandoff !== false,
              disabled: busy,
              onchange: (e) => onToggleAllowHandoff(app, e.target.checked),
            }),
            h('span', null, 'Also let them export an offline copy or take over later'),
          ),
          h('div', { class: 'ph-drawer-foot' },
            app.openRequestsCount > 0 && typeof onOpenFeedback === 'function'
              ? h('button', { type: 'button', class: 'ph-btn-secondary', onclick: () => onOpenFeedback(app) }, `View feedback (${app.openRequestsCount})`)
              : h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: onClose }, 'Done'),
            h('button', { type: 'button', class: 'ph-btn-primary', autofocus: true, onclick: () => onCopy(shareUrl, `Copied app link for ${app.title}`) }, phIcon('copy', 'is-sm'), 'Copy app link'),
          ),
        )
      : h('div', { role: 'tabpanel', 'aria-labelledby': 'ma-share-tab-ho', class: 'ma-share-panel' },
          hasHandoffLink
            ? h('div', { class: 'ma-share-panel' },
                h('p', { class: 'ma-modal-sub' },
                  app.handedOff
                    ? 'Your live link is detached. Send this one-time takeover link so the new owner can set up Staffmor with Claude Code, Codex, or Gemini (or save an offline copy) and own it themselves.'
                    : 'Send this one-time takeover link. As soon as they claim it in their Staffmor + coding app (or offline copy), your copy detaches automatically.',
                ),
                handoffQr ? h('div', { class: 'ma-qr-frame' }, handoffQr) : null,
                h('div', { class: 'ph-url-box' }, handoffUrl),
                h('div', { class: 'ph-drawer-foot' },
                  h('button', { type: 'button', class: 'ph-text-act is-danger', disabled: busy, onclick: () => onCancelHandoff(app) }, 'Cancel link'),
                  h('button', { type: 'button', class: 'ph-btn-primary', autofocus: true, onclick: () => onCopy(handoffUrl, `Copied takeover link for ${app.title}`) }, phIcon('copy', 'is-sm'), 'Copy takeover link'),
                ),
              )
            : h('form', { class: 'ma-share-panel', onsubmit: onCreateHandoff },
                h('p', { class: 'ma-modal-sub' },
                  'Move this app completely off your hands. Generates a one-time /handoff/… link so the new user can onboard Staffmor with Claude Code, Codex, or Gemini, claim the app + data, and tweak it themselves.',
                ),
                h('label', { class: 'ma-check-row' },
                  h('input', {
                    type: 'checkbox',
                    checked: handoffForm.includeData !== false,
                    onchange: (e) => { handoffForm.includeData = e.target.checked; },
                  }),
                  h('span', null, 'Include saved app data in the takeover'),
                ),
                h('label', { class: 'ma-check-row' },
                  h('input', {
                    type: 'checkbox',
                    checked: handoffForm.detachNow === true,
                    onchange: (e) => { handoffForm.detachNow = e.target.checked; },
                  }),
                  h('span', null, 'Detach from my Staffmor immediately (turn off my live link now instead of waiting until they claim)'),
                ),
                h('div', { class: 'ph-drawer-foot' },
                  h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: onClose }, 'Cancel'),
                  h('button', { type: 'submit', class: 'ph-btn-primary', autofocus: true, disabled: busy }, busy ? 'Creating link…' : 'Create takeover link'),
                ),
              ),
        ),
  );
}

export function renderMiniAppHandoffModal(h, { app, form, busy, url, onCreate, onCancelHandoff, onCopy, onClose }) {
  const hasActiveLink = Boolean(app.handoffPending && url);
  const qr = hasActiveLink ? renderQrSvg(url, { size: 184, quiet: 4, label: `Handoff QR for ${app.title}` }) : null;

  if (hasActiveLink) {
    return h('div', { class: 'ph-modal-body ma-qr-modal' },
      h('div', { class: 'ph-modal-head' },
        h('h1', { id: 'ph-ma-ho-title', class: 'ph-modal-title' }, `Hand off · ${app.title}`),
        h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
      ),
      h('p', { class: 'ma-modal-sub' },
        app.handedOff
          ? 'Your live link is already detached. Send this one-time takeover link so they can set up Staffmor (or download an offline copy) and own it themselves.'
          : 'Send this one-time takeover link. As soon as they claim it with their Staffmor + coding app (or standalone HTML), your copy detaches automatically.',
      ),
      qr ? h('div', { class: 'ma-qr-frame' }, qr) : null,
      h('div', { class: 'ph-url-box' }, url),
      h('div', { class: 'ph-drawer-foot' },
        h('button', { type: 'button', class: 'ph-text-act is-danger', disabled: busy, onclick: () => onCancelHandoff(app) }, 'Cancel link'),
        h('button', { type: 'button', class: 'ph-btn-primary', autofocus: true, onclick: () => onCopy(url) }, phIcon('copy', 'is-sm'), 'Copy handoff link'),
      ),
    );
  }

  return h('form', { class: 'ph-modal-body', onsubmit: onCreate },
    h('div', { class: 'ph-modal-head' },
      h('h1', { id: 'ph-ma-ho-title', class: 'ph-modal-title' }, `Hand off · ${app.title}`),
      h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
    ),
    h('p', { class: 'ma-modal-sub' },
      'Create a one-time handoff link (/handoff/…) so the recipient can preview the app, onboard Staffmor with Claude Code, Codex, or Gemini, and take full ownership. Once claimed, it moves completely off your Staffmor.',
    ),
    h('label', { class: 'ma-check-row' },
      h('input', {
        type: 'checkbox',
        checked: form.includeData !== false,
        onchange: (e) => { form.includeData = e.target.checked; },
      }),
      h('span', null, 'Include saved app data in the handoff'),
    ),
    h('label', { class: 'ma-check-row' },
      h('input', {
        type: 'checkbox',
        checked: form.detachNow === true,
        onchange: (e) => { form.detachNow = e.target.checked; },
      }),
      h('span', null, 'Detach from my Staffmor immediately (turn off my live link now instead of waiting until they claim)'),
    ),
    h('div', { class: 'ph-drawer-foot' },
      h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: onClose }, 'Cancel'),
      h('button', { type: 'submit', class: 'ph-btn-primary', autofocus: true, disabled: busy }, busy ? 'Creating link…' : 'Create handoff link'),
    ),
  );
}

export function renderMiniAppClaimModal(h, { form, agents, busy, claimedResult, appUrl, onSubmit, onStartTweaking, onCopyLink, onClose }) {
  if (claimedResult && claimedResult.app) {
    const app = claimedResult.app;
    const maintainer = app.maintainerName || '';
    return h('div', { class: 'ph-modal-body' },
      h('div', { class: 'ph-modal-head' },
        h('h1', { id: 'ph-ma-claim-title', class: 'ph-modal-title' }, `${app.icon || '✨'} ${app.title} is now yours`),
        h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
      ),
      h('div', { class: 'ma-claim-success' },
        h('p', null, 'Taken over cleanly — the sender\'s copy has been detached automatically and your app is now hosted privately on your Staffmor.'),
      ),
      appUrl ? h('div', { class: 'ph-url-box' }, appUrl) : null,
      h('div', { class: 'ph-drawer-foot ma-claim-foot' },
        appUrl
          ? h('a', { class: 'ph-btn-secondary', href: appUrl, target: '_blank', rel: 'noopener noreferrer' }, phIcon('external', 'is-sm'), 'Open app')
          : null,
        appUrl
          ? h('button', { type: 'button', class: 'ph-btn-secondary', onclick: () => onCopyLink(appUrl) }, phIcon('copy', 'is-sm'), 'Copy link')
          : null,
        h('button', {
          type: 'button',
          class: 'ph-btn-primary',
          autofocus: true,
          disabled: busy,
          onclick: () => onStartTweaking(claimedResult),
        }, maintainer ? `Start tweaking with ${maintainer}` : 'Start tweaking in chat'),
      ),
    );
  }

  const list = Array.isArray(agents) ? agents : [];
  return h('form', { class: 'ph-modal-body', onsubmit: onSubmit },
    h('div', { class: 'ph-modal-head' },
      h('h1', { id: 'ph-ma-claim-title', class: 'ph-modal-title' }, 'Claim handed-off app'),
      h('button', { type: 'button', class: 'ph-icon-btn', 'aria-label': 'Close', onclick: onClose }, phIcon('close')),
    ),
    h('p', { class: 'ma-modal-sub' },
      'Paste the handoff link someone sent you. Staffmor pulls the app and saved data onto your machine, detaches the sender automatically, and connects it to your coding agent so you can tweak it however you want.',
    ),
    h('input', {
      type: 'url',
      name: 'handoffUrl',
      class: 'ph-input is-wide',
      required: true,
      autofocus: true,
      autocorrect: 'off',
      autocapitalize: 'none',
      spellcheck: 'false',
      'aria-label': 'Handoff link URL',
      placeholder: 'https://…/handoff/ho_…',
      value: form.handoffUrl || '',
      oninput: (e) => { form.handoffUrl = e.target.value; },
    }),
    list.length
      ? h('label', { class: 'ma-select-label' },
          h('span', null, 'Coding agent to maintain & tweak this app'),
          h('select', {
            class: 'ph-input is-wide',
            value: form.maintainerSeatId || '',
            onchange: (e) => { form.maintainerSeatId = e.target.value; },
          },
            h('option', { value: '' }, `Auto (${list[0].name})`),
            ...list.map((ag) => h('option', { value: ag.id }, ag.platform ? `${ag.name} (${ag.platform})` : ag.name)),
          ),
        )
      : h('p', { class: 'ma-modal-sub' }, 'No coding agent connected yet — you can still claim now and connect Claude Code, Codex, or Gemini in Settings anytime to tweak it.'),
    h('div', { class: 'ph-drawer-foot' },
      h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: onClose }, 'Cancel'),
      h('button', { type: 'submit', class: 'ph-btn-primary', disabled: busy }, busy ? 'Claiming…' : 'Claim & take over'),
    ),
  );
}
