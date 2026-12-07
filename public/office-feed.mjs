import { prepareTopLayerDialog, closeTopLayer } from './dialog-polish.mjs';
import { splitCodeFences, splitInlineCodeSpans, renderCodeBlock } from './plain-code.mjs';

import { renderAvatarRing } from './usage-view.mjs';

export const OF_FEEDS = [['foryou', 'For you'], ['shipped', 'Shipped'], ['all', 'Chat']];
const cx = (...a) => a.filter(Boolean).join(' ');
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
export const ofTaskOver = (words) => /^(archived|completed|shipped|could not finish|declined|stop requested|stopped|cancell?ed)\b/i.test(String(words || '').trim());
const state = (h, t) => (t.state ? h('p', { class: cx('of-state', (t.over === undefined || t.over === null ? ofTaskOver(t.state) : t.over) && 'is-over') }, h('i', { 'aria-hidden': 'true' }), t.state) : null);

const SEAT_HUES = ['hue-1', 'hue-2', 'hue-3', 'hue-4', 'hue-5', 'hue-6', 'hue-7'];
export function seatHueOf(name) {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return null;
  if (SEAT_HUES.includes(clean)) return clean;
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
  return SEAT_HUES[Math.abs(hash) % SEAT_HUES.length];
}

export function ofAvatar(h, p, small) {
  const core = p.avatar
    ? h('img', { class: cx('of-av', small && 'is-small', 'is-staffmor'), src: p.avatar, alt: '' })
    : h('span', { class: cx('of-av', small && 'is-small', p.own && 'is-you'), 'data-seat-hue': p.own ? null : seatHueOf(p.who || p.name), 'aria-hidden': 'true' }, p.own ? 'You' : p.initials);
  if (!p.avatar && !p.own && p.usage && Number.isFinite(Number(p.usage.remainingPct))) {
    return renderAvatarRing(h, core, p.usage, { size: small ? 36 : 44, strokeWidth: small ? 2.6 : 3, small: Boolean(small) });
  }
  return core;
}

function by(h, p, on = {}) {
  const whoHref = on.who && !p.own ? on.who(p) : null;
  return h('header', { class: 'of-by' },
    whoHref ? h('a', { class: 'of-name', href: whoHref }, p.who) : h('span', { class: 'of-name' }, p.who),
    p.verb || p.role ? h('span', { class: 'of-role' }, p.verb || p.role) : null,
    p.edited ? h('span', { class: 'of-edited', title: p.edited }, 'edited') : null,
    h('time', { class: 'of-time', datetime: p.at || null, title: p.timeTitle || null }, p.time),
    clearing(h, p));
}
function clearing(h, p) {
  const c = p.clear; if (!c) return null;
  return h('span', { class: 'of-clear' },
    c.hide ? h('button', { type: 'button', class: 'of-hide', id: 'hide-' + p.id, 'aria-label': 'Hide until there is something new', title: 'Hide until there is something new', onclick: (e) => c.hide(p, e.currentTarget) }, h('i', { class: 'of-eye', 'aria-hidden': 'true' })) : null,
    c.done ? h('button', { type: 'button', class: 'of-done', id: 'done-' + p.id, 'aria-label': 'Done', title: 'Done: clear this from For you', onclick: (e) => c.done(p, e.currentTarget) }, h('i', { class: 'of-tick', 'aria-hidden': 'true' })) : null);
}
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPRING = 'cubic-bezier(.2,.9,.25,1.15)';
export function ofLeave(row, kind) {
  if (!row) return Promise.resolve();
  row.classList.add(kind === 'done' ? 'is-done' : 'is-hid');
  if (still() || typeof row.animate !== 'function') return Promise.resolve();
  const btn = row.querySelector(kind === 'done' ? '.of-done' : '.of-hide');
  if (btn) btn.animate([{ transform: 'scale(.84)' }, { transform: 'scale(1.24)', offset: 0.55 }, { transform: 'scale(1)' }], { duration: 280, easing: SPRING });
  const out = row.animate(kind === 'done'
    ? [{ transform: 'none', opacity: 1 }, { transform: 'translateX(36px)', opacity: 0 }]
    : [{ transform: 'none', opacity: 1 }, { transform: 'scale(.96)', opacity: 0 }],
    { duration: 200, delay: kind === 'done' ? 190 : 110, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  return Promise.race([out.finished.then(() => {}, () => {}), new Promise((done) => setTimeout(done, 480))]);
}
export const ofPlaces = (feed) => new Map(feed ? [...feed.querySelectorAll('.of-post[id], .of-could')].map((el) => [el.id || el.className, el.getBoundingClientRect().top]) : []);
export function ofGlide(feed, before) {
  if (!feed || !before || still()) return;
  for (const el of feed.querySelectorAll('.of-post[id], .of-could')) {
    const was = before.get(el.id || el.className); if (was == null || typeof el.animate !== 'function') continue;
    const by = was - el.getBoundingClientRect().top; if (Math.abs(by) < 1) continue;
    el.animate([{ transform: 'translateY(' + by + 'px)' }, { transform: 'none' }], { duration: 340, easing: SPRING });
  }
}

export function ofShots(h, shots, { id = 'x', full = false, viewerCtx = null } = {}) {
  const list = Array.isArray(shots) ? shots.filter((s) => s && typeof s.url === 'string').slice(0, 6) : [];
  if (!list.length) return null;
  return h('div', { class: cx('of-shots', full && 'is-full'), role: 'group', 'aria-label': plural(list.length, 'picture', 'pictures') },
    list.map((s, i) => {
      const key = s.keep ? 'of-shot-' + id + '-' + i + '|' + s.url : null;
      const isAfter = Boolean(s.beforeShot);
      const noteCount = Number(s.noteCount || 0);
      const badge = isAfter
        ? h('span', { class: 'of-shot-badge is-after' }, h('span', { class: 'of-shot-badge-dot', 'aria-hidden': 'true' }), 'After')
        : noteCount > 0
          ? h('span', { class: 'of-shot-badge is-count', 'aria-label': plural(noteCount, 'pinned note', 'pinned notes') }, String(noteCount))
          : null;
      return h('button', { type: 'button', class: 'of-shot', id: 'of-shot-' + id + '-' + i, 'aria-haspopup': 'dialog', title: s.name || null, 'data-media-slot': key,
        'aria-label': 'Open picture ' + (i + 1) + ' of ' + list.length + (s.name ? ': ' + s.name : ''),
        onclick: (e) => ofViewer(h, list, i, e.currentTarget, viewerCtx) },
        h('img', { loading: 'lazy', decoding: 'async', alt: '', draggable: 'false', 'data-media-player': key, src: s.url }),
        badge);
    }));
}
let viewing = null;
const OFV_MOST = 4, OFV_STEP = 1.5;
const OFV_PIN_SVG = () => {
  const ns = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const svg = mk('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  svg.append(mk('circle', { cx: '12', cy: '10', r: '4' }), mk('path', { d: 'M12 14v7' }));
  return svg;
};
const ofvClamp = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.5));
const ofvNewClientId = () => 'pnc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
const ofvRelTime = (iso) => {
  const ms = Date.parse(iso || '');
  if (!Number.isFinite(ms)) return '';
  const sec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (sec < 60) return 'just now';
  if (sec < 3600) return Math.round(sec / 60) + 'm ago';
  if (sec < 86400) return Math.round(sec / 3600) + 'h ago';
  return Math.round(sec / 86400) + 'd ago';
};
export function ofViewer(h, shots, at = 0, from = null, ctx = null) {
  if (typeof document === 'undefined' || !Array.isArray(shots) || !shots.length) return null;
  if (viewing) viewing.close(false);
  const back = from && from.id ? from.id : null, many = shots.length > 1, row = back ? back.replace(/\d+$/, '') : null;
  const canPin = Boolean(ctx && typeof ctx.onCreatePhotoNote === 'function');
  const notesList = Array.isArray(ctx?.photoNotes) ? ctx.photoNotes.map((n) => ({ ...n })) : [];
  let i = Math.max(0, Math.min(shots.length - 1, at)), swipe = null, swipedAt = -1e9, pic = null, want = null, nat = null;
  let s = 1, fit = 1, least = 1, gesture = null, pinch = null, tap = null, drag = null, tapped = -1e9;
  let pinMode = false, draft = null, sending = false, sendErr = '', sendRetryable = true, activeNoteId = ctx?.focusNoteId || null;
  let viewMode = ctx?.initialMode === 'before' || ctx?.initialMode === 'after' || ctx?.initialMode === 'compare' ? ctx.initialMode : 'compare';
  let phonePane = ctx?.initialMode === 'before' ? 'before' : 'after';
  let pairSyncing = false;
  let beforeImg = null, afterImg = null, beforeCanvas = null, afterCanvas = null, beforeStage = null, afterStage = null;
  let beforeNat = null, afterNat = null, pairScale = 1, pairFit = 1, pairLeast = 1;
  const touches = new Map();

  const shotAt = (idx = i) => shots[idx] || {};
  const hasPair = (idx = i) => Boolean(shotAt(idx).beforeShot && shotAt(idx).beforeShot.url);
  const notesForShot = (idx = i) => {
    const sh = shotAt(idx);
    return notesList.filter((n) => {
      if (sh.id && (n.attachmentId === sh.id || n.afterAttachmentId === sh.id || n.beforeAttachmentId === sh.id || n.replyAttachmentId === sh.id)) return true;
      return !sh.id && Number(n.shotIndex || 0) === idx;
    });
  };
  const nextPinNum = () => notesList.reduce((m, n) => Math.max(m, Number(n.pinNumber || 0)), 0) + 1;
  const draftStorageKey = () => {
    const sh = shotAt();
    const scope = ctx?.ownerItemId || ctx?.parentMessageId || 'view';
    return 'staffmor.photoNoteDraft:' + scope + ':' + (sh.id || i);
  };
  const saveDraftStorage = () => {
    try {
      if (!draft) { sessionStorage.removeItem(draftStorageKey()); return; }
      sessionStorage.setItem(draftStorageKey(), JSON.stringify({
        clientId: draft.clientId, x: draft.x, y: draft.y, text: draft.text, attachmentId: shotAt().id || null,
      }));
    } catch {}
  };
  const readDraftStorage = () => {
    try {
      const raw = sessionStorage.getItem(draftStorageKey());
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (d && typeof d.clientId === 'string' && Number.isFinite(d.x) && Number.isFinite(d.y)) {
        return { clientId: d.clientId, x: ofvClamp(d.x), y: ofvClamp(d.y), text: String(d.text || '') };
      }
    } catch {}
    return null;
  };
  const clearDraftStorage = () => { try { sessionStorage.removeItem(draftStorageKey()); } catch {} };

  const count = h('p', { class: 'of-viewer-count', id: 'of-viewer-count', 'aria-live': 'polite' });
  const btn = (k, label, fn) => h('button', { type: 'button', class: 'of-viewer-btn of-viewer-' + k, id: 'of-viewer-' + k, 'aria-label': label, title: label, onclick: fn }, h('i', { 'aria-hidden': 'true' }));
  const prev = many ? btn('prev', 'Previous picture', () => go(-1)) : null, next = many ? btn('next', 'Next picture', () => go(1)) : null;
  const shut = btn('close', 'Close', () => close());
  const less = btn('out', 'Zoom out', () => zoomActive(activeScale() / OFV_STEP)), more = btn('in', 'Zoom in', () => zoomActive(activeScale() * OFV_STEP));
  const whole = h('button', { type: 'button', class: 'of-viewer-btn of-viewer-fit', id: 'of-viewer-fit', title: 'Fit the picture to the screen', onclick: () => zoomActive(activeFit()) }, 'Fit');
  const alone = h('a', { class: 'of-viewer-btn of-viewer-alone', id: 'of-viewer-alone', target: '_blank', rel: 'noopener', title: 'Open the picture by itself, in a new tab' }, 'Open by itself');

  const segDeskBtns = {};
  const setMode = (mode) => {
    viewMode = mode;
    if (mode === 'before' || mode === 'after') phonePane = mode;
    updateCompareBars();
    renderStageMode();
  };
  const segDesk = h('div', { class: 'ofv-seg', role: 'group', 'aria-label': 'Compare view', hidden: true },
    ...[['compare', 'Compare'], ['before', 'Before'], ['after', 'After']].map(([k, lbl]) => {
      const b = h('button', { type: 'button', class: 'ofv-seg-btn', 'data-ofv-mode': k, 'aria-pressed': String(viewMode === k), onclick: () => setMode(k) }, lbl);
      segDeskBtns[k] = b;
      return b;
    }));

  const segPhoneBtns = {};
  const setPhonePane = (pane) => {
    const prevPane = phonePane;
    phonePane = pane;
    if (viewMode !== 'compare') viewMode = pane;
    const src = prevPane === 'before' ? beforeStage : afterStage;
    const dst = pane === 'before' ? beforeStage : afterStage;
    const savedL = src ? src.scrollLeft : 0, savedT = src ? src.scrollTop : 0;
    updateCompareBars();
    if (pairWrap) pairWrap.dataset.phonePane = pane;
    if (dst) { dst.scrollLeft = savedL; dst.scrollTop = savedT; }
    if (viewMode !== 'compare') renderStageMode();
  };
  const subbar = h('div', { class: 'ofv-subbar' },
    h('div', { class: 'ofv-seg', role: 'group', 'aria-label': 'Before and After' },
      ...[['before', 'Before'], ['after', 'After']].map(([k, lbl]) => {
        const b = h('button', { type: 'button', class: 'ofv-seg-btn', 'data-ofv-phone': k, 'aria-pressed': String(phonePane === k), onclick: () => setPhonePane(k) }, lbl);
        segPhoneBtns[k] = b;
        return b;
      })));

  const noteBtnLabel = h('span', null, 'Note');
  const noteBtn = canPin ? h('button', {
    type: 'button', class: 'ofv-note-btn', id: 'of-viewer-pin-toggle',
    'aria-pressed': 'false', title: 'Drop a pinned note on this photo (N)',
    onclick: () => togglePinMode(),
  }, OFV_PIN_SVG(h), noteBtnLabel) : null;

  const note = h('p', { class: 'of-viewer-note', id: 'of-viewer-note', role: 'status', hidden: true });
  const pinBannerText = h('span', null, 'Tap photo to pin');
  const pinBanner = h('div', { class: 'ofv-pin-banner', hidden: true }, h('span', { class: 'ofv-pin-banner-dot', 'aria-hidden': 'true' }), pinBannerText);
  const pinLayer = h('div', { class: 'ofv-pin-layer' });
  const canvasWrap = h('div', { class: 'ofv-canvas' }, pinLayer);
  const stage = h('div', { class: 'of-viewer-stage', id: 'of-viewer-stage' });
  const pairWrap = h('div', { class: 'ofv-pair', 'data-phone-pane': phonePane, hidden: true });
  const railMeta = h('span', { class: 'ofv-rail-meta' });
  const railList = h('div', { class: 'ofv-rail-list' });
  const rail = h('aside', { class: 'ofv-rail', 'aria-label': 'Pinned notes', hidden: true },
    h('div', { class: 'ofv-rail-head' }, h('h3', { class: 'ofv-rail-title' }, 'Pinned notes'), railMeta),
    railList);
  const bodyWrap = h('div', { class: 'ofv-body' }, stage, pairWrap, rail);

  const compBadge = h('span', { class: 'ofv-composer-badge' }, '1');
  const compInput = h('input', {
    type: 'text', class: 'ofv-composer-input', id: 'ofv-composer-input',
    maxlength: 500, enterkeyhint: 'send', autocomplete: 'off',
    placeholder: 'Add a note for this spot…', 'aria-label': 'Pinned photo note',
    oninput: (e) => {
      if (!draft) return;
      draft.text = e.target.value;
      if (sendErr) { sendErr = ''; sendRetryable = true; renderComposer(); }
      else compSend.disabled = sending || !draft.text.trim();
      saveDraftStorage();
    },
  });
  const compCancel = h('button', { type: 'button', class: 'ofv-composer-cancel', onclick: () => cancelDraft(true) }, 'Cancel');
  const compSend = h('button', { type: 'submit', class: 'ofv-composer-send', id: 'ofv-composer-send' }, 'Pin note');
  const compErrText = h('span', null, "Couldn't confirm it sent.");
  const compRetry = h('button', { type: 'button', class: 'ofv-composer-retry', id: 'ofv-composer-retry', onclick: () => void submitDraft() }, 'Retry');
  const compErr = h('div', { class: 'ofv-composer-err', role: 'alert', hidden: true }, compErrText, compRetry);
  const composer = h('form', {
    class: 'ofv-composer', id: 'ofv-composer', hidden: true,
    onsubmit: (e) => { e.preventDefault(); void submitDraft(); },
  }, h('div', { class: 'ofv-composer-inner' }, compBadge, compInput, h('div', { class: 'ofv-composer-actions' }, compCancel, compSend)), compErr);

  const box = h('dialog', { class: 'of-viewer', id: 'of-viewer', 'aria-label': 'Pictures' },
    h('div', { class: 'of-viewer-bar' }, count, segDesk, h('div', { class: 'of-viewer-zoom', role: 'group', 'aria-label': 'Zoom' }, less, whole, more), noteBtn, alone, shut),
    subbar,
    bodyWrap,
    composer,
    note, prev, next);

  const isCompareRendered = () => hasPair() && viewMode === 'compare';
  const activeScale = () => (isCompareRendered() ? pairScale : s);
  const activeFit = () => (isCompareRendered() ? pairFit : fit);
  const zoomActive = (to, x = null, y = null) => {
    if (isCompareRendered()) zoomPair(to);
    else zoom(to, x, y);
  };

  const updateCompareBars = () => {
    const paired = hasPair();
    segDesk.hidden = !paired;
    subbar.classList.toggle('is-visible', paired);
    for (const [k, b] of Object.entries(segDeskBtns)) b.setAttribute('aria-pressed', String(viewMode === k));
    for (const [k, b] of Object.entries(segPhoneBtns)) b.setAttribute('aria-pressed', String(phonePane === k));
  };

  const makeRingEl = (pinNum, x, y, { isAfter = false, isDraft = false, isNew = false, active = false, label = '', onClick = null } = {}) => {
    const el = h('button', {
      type: 'button',
      class: cx('ofv-ring', isAfter && 'is-after', isDraft && 'is-draft', isNew && 'is-new', active && 'is-active'),
      'aria-label': label || ('Pinned note #' + pinNum),
      onclick: (e) => { e.stopPropagation(); if (onClick) onClick(); },
    }, h('span', { class: 'ofv-ring-num', 'aria-hidden': 'true' }, String(pinNum)));
    el.style.setProperty('--pin-x', (ofvClamp(x) * 100).toFixed(2) + '%');
    el.style.setProperty('--pin-y', (ofvClamp(y) * 100).toFixed(2) + '%');
    return el;
  };

  const renderPinsInto = (layer, { isAfter = false, includeDraft = false } = {}) => {
    const list = notesForShot();
    const nodes = list.map((n) => makeRingEl(n.pinNumber || 1, n.x, n.y, {
      isAfter,
      active: activeNoteId === n.id,
      label: `Note #${n.pinNumber || 1}: ${n.text || ''}`,
      onClick: () => { activeNoteId = n.id; renderAllOverlays(); },
    }));
    if (includeDraft && draft) {
      nodes.push(makeRingEl(nextPinNum(), draft.x, draft.y, {
        isAfter: false, isDraft: true, isNew: draft.isNew !== false, active: true,
        label: 'Draft pin #' + nextPinNum(),
      }));
      draft.isNew = false;
    }
    layer.replaceChildren(...nodes);
  };

  const renderRail = () => {
    const list = notesForShot();
    const show = hasPair() || list.length > 0;
    const wasRail = box.classList.contains('has-rail');
    rail.hidden = !show;
    box.classList.toggle('has-rail', show);
    if (wasRail !== show && box.open) {
      resize();
      requestAnimationFrame(() => resize());
    }
    if (!show) return;
    railMeta.textContent = plural(list.length, 'note', 'notes');
    railList.replaceChildren(...list.map((n) => h('article', {
      class: 'ofv-note-card',
      'data-note-id': n.id,
      onclick: () => { activeNoteId = n.id; renderAllOverlays(); },
    },
      h('div', { class: 'ofv-note-card-head' },
        h('span', { class: 'of-photo-note-pin', 'aria-hidden': 'true' }, String(n.pinNumber || 1)),
        h('strong', null, n.authorName || 'the owner'),
        n.createdAt ? h('time', { class: 'ofv-note-card-at', datetime: n.createdAt }, ofvRelTime(n.createdAt)) : null),
      h('p', { class: 'ofv-note-card-text' }, n.text),
      n.afterReplyText ? h('div', { class: 'ofv-note-reply' },
        h('div', { class: 'ofv-note-reply-head' },
          h('strong', null, n.afterBySeatName || 'Agent'),
          n.afterAt ? h('time', { datetime: n.afterAt }, ofvRelTime(n.afterAt)) : null),
        h('p', { class: 'ofv-note-reply-text' }, n.afterReplyText)) : null)));
  };

  const renderComposer = () => {
    const open = Boolean(draft);
    composer.hidden = !open;
    pinBanner.hidden = !pinMode;
    pinBannerText.textContent = draft ? 'Tap photo to move pin' : 'Tap photo to pin';
    if (!open) return;
    compBadge.textContent = String(nextPinNum());
    if (compInput.value !== draft.text) compInput.value = draft.text;
    compSend.textContent = sending ? 'Sending…' : 'Pin note';
    compSend.disabled = sending || !draft.text.trim();
    compCancel.disabled = sending;
    compErr.hidden = !sendErr;
    compRetry.hidden = !sendRetryable;
    if (sendErr) compErrText.textContent = sendErr;
  };

  const renderAllOverlays = () => {
    const sh = shotAt();
    const singleIsAfter = Boolean(sh.beforeShot && viewMode === 'after');
    renderPinsInto(pinLayer, { isAfter: singleIsAfter, includeDraft: !isCompareRendered() });
    if (beforeCanvas) {
      const bl = beforeCanvas.querySelector('.ofv-pin-layer');
      if (bl) renderPinsInto(bl, { isAfter: false, includeDraft: false });
    }
    if (afterCanvas) {
      const al = afterCanvas.querySelector('.ofv-pin-layer');
      if (al) renderPinsInto(al, { isAfter: true, includeDraft: false });
    }
    renderComposer();
    renderRail();
  };

  const setPinMode = (on) => {
    if (!canPin) return;
    const sh = shotAt();
    if (on && !sh.id) return;
    pinMode = Boolean(on);
    if (pinMode && isCompareRendered()) {
      viewMode = hasPair() ? 'after' : 'before';
      updateCompareBars();
      renderStageMode();
    }
    box.classList.toggle('is-pinning', pinMode);
    if (noteBtn) {
      noteBtn.setAttribute('aria-pressed', String(pinMode));
      noteBtnLabel.textContent = pinMode ? 'Pinning' : 'Note';
    }
    if (pinMode && !draft) {
      const restored = readDraftStorage();
      if (restored) draft = { ...restored, isNew: false };
    }
    if (!pinMode && draft && !sendErr) {
      draft = null;
      clearDraftStorage();
    }
    renderAllOverlays();
  };
  const togglePinMode = () => setPinMode(!pinMode);

  const placeDraftAt = (x, y, { focusInput = true } = {}) => {
    const nx = ofvClamp(x), ny = ofvClamp(y);
    if (!draft) {
      draft = { clientId: ofvNewClientId(), x: nx, y: ny, text: '', isNew: true };
    } else {
      draft.x = nx; draft.y = ny; draft.isNew = true;
    }
    sendErr = '';
    sendRetryable = true;
    saveDraftStorage();
    renderAllOverlays();
    if (focusInput) {
      try { compInput.focus({ preventScroll: true }); } catch {}
    }
  };

  const cancelDraft = (exitPinMode = false) => {
    if (sending) return;
    draft = null;
    sendErr = '';
    sendRetryable = true;
    clearDraftStorage();
    if (exitPinMode) setPinMode(false);
    else renderAllOverlays();
  };

  const submitDraft = async () => {
    if (!draft || sending || !canPin) return;
    const bodyText = String(draft.text || '').trim();
    if (!bodyText) { compInput.focus(); return; }
    const sh = shotAt();
    const attId = (viewMode === 'before' && sh.beforeShot?.id) ? sh.beforeShot.id : sh.id;
    if (!attId) return;
    sending = true;
    sendErr = '';
    renderComposer();
    try {
      const payload = {
        clientId: draft.clientId,
        ownerItemId: ctx.ownerItemId || null,
        parentMessageId: ctx.parentMessageId || null,
        attachmentId: attId,
        shotIndex: i,
        x: Number(draft.x.toFixed(4)),
        y: Number(draft.y.toFixed(4)),
        naturalW: nat ? nat[0] : null,
        naturalH: nat ? nat[1] : null,
        text: bodyText,
      };
      const res = await ctx.onCreatePhotoNote(payload);
      const saved = res?.note;
      if (saved) {
        const idx = notesList.findIndex((n) => n.id === saved.id);
        if (idx >= 0) notesList[idx] = saved;
        else notesList.push(saved);
        activeNoteId = saved.id;
      }
      draft = null;
      sendErr = '';
      sendRetryable = true;
      clearDraftStorage();
      sending = false;
      setPinMode(false);
      renderAllOverlays();
    } catch (err) {
      sending = false;
      const status = Number(err?.status || 0);
      const code = String(err?.code || '');
      const msg = String(err?.message || '').trim();
      const nonRetryableCodes = new Set(['NO_SEAT_DM', 'NOT_ALLOWED', 'OWNER_ONLY', 'BAD_TEXT', 'BAD_CLIENT_ID', 'INVALID_INPUT', 'INVALID_COORDS', 'NOT_FOUND', 'ATTACHMENT_NOT_FOUND', 'ATTACHMENT_MISSING', 'CLIENT_ID_CONFLICT']);
      sendRetryable = !(nonRetryableCodes.has(code) || (status >= 400 && status < 500 && status !== 408 && status !== 429));
      if (!sendRetryable) {
        sendErr = msg || 'Not sent';
      } else {
        sendErr = "Couldn't confirm it sent.";
      }
      saveDraftStorage();
      renderComposer();
    }
  };

  const thumb = (k) => { const b = row ? document.getElementById(row + k) : null, im = b && b.querySelector('img'); return { im, ok: Boolean(im && im.complete && im.naturalWidth > 0) }; };
  const copy = (im) => {
    const w = im.naturalWidth, t = im.naturalHeight, k = Math.min(1, 16384 / Math.max(w, t), Math.sqrt(16e6 / (w * t)));
    const c = h('canvas', { class: 'of-viewer-img', id: 'of-viewer-img', role: 'img', 'aria-label': im.alt || shots[i].name || 'Picture', width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(t * k)), 'data-w': w, 'data-h': t });
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c;
  };
  const drop = (el) => { if (el && el.tagName === 'CANVAS') { el.width = 0; el.height = 0; } if (el) el.remove(); };
  const say = (text, retry) => {
    note.replaceChildren(...[text, retry ? h('button', { type: 'button', class: 'of-viewer-retry', id: 'of-viewer-retry', onclick: () => show() }, 'Retry') : null].filter(Boolean));
    note.hidden = !text;
  };
  const measure = () => {
    const cs = getComputedStyle(stage), wide = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), high = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    fit = Math.min(1, Math.max(1, wide) / nat[0]); least = Math.min(fit, Math.max(1, high) / nat[1]);
    return stage.clientWidth;
  };
  const updateZoomUi = (curS, curFit, curLeast) => {
    const big = curS > curFit;
    box.classList.toggle('is-zoomed', big);
    whole.textContent = Math.abs(curS - curFit) < curFit * 0.02 ? 'Fit' : Math.round(curS * 100) + '%';
    whole.setAttribute('aria-label', Math.abs(curS - curFit) < curFit * 0.02 ? 'Fitted to the screen' : 'Zoomed to ' + Math.round(curS * 100) + '%: fit to the screen');
    less.setAttribute('aria-disabled', String(curS <= curLeast)); more.setAttribute('aria-disabled', String(curS >= Math.max(OFV_MOST, curFit)));
  };
  const zoom = (to, x = null, y = null) => {
    if (!pic || !nat) return;
    const r = stage.getBoundingClientRect(), ax = x == null ? stage.clientWidth / 2 : x - r.left, ay = y == null ? stage.clientHeight / 2 : y - r.top;
    const u = (stage.scrollLeft + ax - canvasWrap.offsetLeft) / s, v = (stage.scrollTop + ay - canvasWrap.offsetTop) / s;
    s = Math.max(least, Math.min(Math.max(OFV_MOST, fit), to));
    if (Math.abs(s - fit) < fit * 0.02) s = fit;
    size();
    stage.scrollLeft = u * s + canvasWrap.offsetLeft - ax; stage.scrollTop = v * s + canvasWrap.offsetTop - ay;
  };
  const size = () => {
    const w = Math.round(nat[0] * s) + 'px', hh = Math.round(nat[1] * s) + 'px';
    canvasWrap.style.width = w; canvasWrap.style.height = hh;
    pic.style.width = '100%'; pic.style.height = '100%';
    updateZoomUi(s, fit, least);
  };
  const measurePair = () => {
    const refStage = (afterStage && afterStage.clientWidth > 0 ? afterStage : beforeStage);
    const maxW = Math.max(beforeNat?.[0] || 0, afterNat?.[0] || 0);
    const maxH = Math.max(beforeNat?.[1] || 0, afterNat?.[1] || 0);
    if (!refStage || !maxW || !maxH) return;
    const cs = getComputedStyle(refStage);
    const wide = Math.max(1, refStage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    const high = Math.max(1, refStage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
    pairFit = Math.min(1, wide / maxW, high / maxH);
    if (!Number.isFinite(pairFit) || pairFit <= 0) pairFit = 1;
    pairLeast = pairFit;
  };
  const sizePair = () => {
    const zoomed = pairScale > pairFit * 1.01;
    if (beforeCanvas && beforeNat) {
      beforeCanvas.style.width = Math.round(beforeNat[0] * pairScale) + 'px';
      beforeCanvas.style.height = Math.round(beforeNat[1] * pairScale) + 'px';
      beforeCanvas.style.maxWidth = zoomed ? 'none' : '';
      beforeCanvas.style.maxHeight = zoomed ? 'none' : '';
    }
    if (afterCanvas && afterNat) {
      afterCanvas.style.width = Math.round(afterNat[0] * pairScale) + 'px';
      afterCanvas.style.height = Math.round(afterNat[1] * pairScale) + 'px';
      afterCanvas.style.maxWidth = zoomed ? 'none' : '';
      afterCanvas.style.maxHeight = zoomed ? 'none' : '';
    }
    updateZoomUi(pairScale, pairFit, pairLeast);
  };
  const zoomPair = (to) => {
    if (!beforeNat && !afterNat) return;
    pairScale = Math.max(pairLeast, Math.min(Math.max(OFV_MOST, pairFit), to));
    if (Math.abs(pairScale - pairFit) < pairFit * 0.02) pairScale = pairFit;
    sizePair();
  };
  const flip = (x, y) => zoom(s > fit ? fit : Math.max(fit * 2, Math.min(1, fit * 4)), x, y);
  const place = (el, state) => {
    const fresh = !nat;
    if (pic && pic !== el) { pic.replaceWith(el); drop(pic); }
    else { canvasWrap.prepend(el); if (!canvasWrap.isConnected) stage.replaceChildren(pinBanner, canvasWrap); }
    pic = el; nat = [el.naturalWidth || Number(el.dataset.w), el.naturalHeight || Number(el.dataset.h)];
    box.dataset.state = state;
    if (state === 'original') say('');
    if (!fresh) { renderAllOverlays(); return; }
    const wide = measure(); s = fit; size();
    if (stage.clientWidth !== wide) { measure(); s = fit; size(); }
    stage.scrollTop = 0; stage.scrollLeft = 0;
    renderAllOverlays();
  };

  const renderPairView = () => {
    const sh = shotAt(), before = sh.beforeShot;
    stage.hidden = true;
    pairWrap.hidden = false;
    pairWrap.dataset.phonePane = phonePane;
    beforeNat = null; afterNat = null; pairScale = 1; pairFit = 1; pairLeast = 1;

    const bLayer = h('div', { class: 'ofv-pin-layer' });
    const aLayer = h('div', { class: 'ofv-pin-layer' });
    beforeImg = h('img', { class: 'of-viewer-img', alt: 'Before: ' + (before.name || ''), draggable: 'false', src: before.url });
    afterImg = h('img', { class: 'of-viewer-img', alt: 'After: ' + (sh.name || ''), draggable: 'false', src: sh.url });
    beforeCanvas = h('div', { class: 'ofv-canvas' }, beforeImg, bLayer);
    afterCanvas = h('div', { class: 'ofv-canvas' }, afterImg, aLayer);
    beforeStage = h('div', { class: 'ofv-frame-stage' }, beforeCanvas);
    afterStage = h('div', { class: 'ofv-frame-stage' }, afterCanvas);

    const syncScroll = (src, dst) => () => {
      if (pairSyncing || !dst) return;
      pairSyncing = true;
      dst.scrollLeft = src.scrollLeft;
      dst.scrollTop = src.scrollTop;
      pairSyncing = false;
    };
    beforeStage.addEventListener('scroll', syncScroll(beforeStage, afterStage), { passive: true });
    afterStage.addEventListener('scroll', syncScroll(afterStage, beforeStage), { passive: true });

    const onLoadPair = () => {
      if (beforeImg.complete && beforeImg.naturalWidth > 0) beforeNat = [beforeImg.naturalWidth, beforeImg.naturalHeight];
      if (afterImg.complete && afterImg.naturalWidth > 0) afterNat = [afterImg.naturalWidth, afterImg.naturalHeight];
      measurePair(); pairScale = pairFit; sizePair();
      box.dataset.state = 'original';
      renderAllOverlays();
    };
    beforeImg.addEventListener('load', onLoadPair);
    afterImg.addEventListener('load', onLoadPair);

    const fBefore = h('section', { class: 'ofv-frame is-before', 'aria-label': 'Before' },
      h('header', { class: 'ofv-frame-head' },
        h('span', { class: 'ofv-frame-pill' }, h('span', { class: 'ofv-frame-pill-dot', 'aria-hidden': 'true' }), 'Before'),
        h('span', { class: 'ofv-frame-name' }, before.name || '')),
      beforeStage);
    const fAfter = h('section', { class: 'ofv-frame is-after', 'aria-label': 'After' },
      h('header', { class: 'ofv-frame-head' },
        h('span', { class: 'ofv-frame-pill' }, h('span', { class: 'ofv-frame-pill-dot', 'aria-hidden': 'true' }), 'After'),
        h('span', { class: 'ofv-frame-name' }, sh.name || '')),
      afterStage);
    pairWrap.replaceChildren(fBefore, fAfter);
    if ((beforeImg.complete && beforeImg.naturalWidth > 0) || (afterImg.complete && afterImg.naturalWidth > 0)) onLoadPair();
    renderAllOverlays();
  };

  const renderSingleView = () => {
    pairWrap.hidden = true;
    pairWrap.replaceChildren();
    beforeImg = afterImg = beforeCanvas = afterCanvas = beforeStage = afterStage = null;
    stage.hidden = false;
    const sh = shotAt(), k = i;
    const useBefore = Boolean(sh.beforeShot && viewMode === 'before');
    const url = useBefore ? sh.beforeShot.url : sh.url;
    const name = useBefore ? (sh.beforeShot.name || sh.name) : sh.name;
    alone.href = url;
    drop(pic); pic = null; nat = null; s = 1; say(''); box.classList.remove('is-zoomed'); box.dataset.state = 'loading';
    stage.replaceChildren(pinBanner, canvasWrap);
    const img = h('img', { class: 'of-viewer-img', id: 'of-viewer-img', alt: name || 'Picture ' + (i + 1), draggable: 'false' });
    want = img;
    img.addEventListener('load', () => { if (want === img && k === i) place(img, 'original'); });
    img.addEventListener('error', () => {
      if (want !== img || k !== i) return;
      want = null; box.dataset.state = pic ? 'preview-only' : 'failed';
      say(pic ? 'The original did not load.' : 'This picture did not load.', true);
    });
    img.src = url;
    if (img.complete && img.naturalWidth > 0) { place(img, 'original'); return; }
    if (!useBefore) {
      const t = thumb(k);
      if (t.ok) { try { place(copy(t.im), 'preview'); return; } catch {} }
      if (t.im) t.im.addEventListener('load', () => { const u = thumb(k); if (want === img && k === i && !pic && u.ok) { try { place(copy(u.im), 'preview'); say(''); } catch {} } }, { once: true });
    }
    say('Loading the picture…');
  };

  const renderStageMode = () => {
    if (isCompareRendered()) renderPairView();
    else renderSingleView();
  };

  const show = () => {
    const sh = shots[i];
    count.textContent = (many ? (i + 1) + ' of ' + shots.length : '') + (sh.name ? (many ? ' · ' : '') + sh.name : '');
    if (prev) prev.setAttribute('aria-disabled', String(i === 0));
    if (next) next.setAttribute('aria-disabled', String(i === shots.length - 1));
    box.dataset.at = String(i);
    if (noteBtn) noteBtn.hidden = !sh.id;
    updateCompareBars();
    renderStageMode();
  };
  const go = (d) => { const n = i + d; if (n < 0 || n >= shots.length) return; i = n; if (pinMode) cancelDraft(true); show(); };
  const resize = () => {
    if (isCompareRendered()) {
      const atFit = Math.abs(pairScale - pairFit) < pairFit * 0.02;
      measurePair();
      if (atFit) pairScale = pairFit;
      sizePair();
      return;
    }
    if (!pic || !nat) return;
    const atFit = Math.abs(s - fit) < fit * 0.02;
    measure();
    if (atFit) s = fit;
    zoom(s);
    if (atFit) { stage.scrollLeft = 0; stage.scrollTop = 0; }
  };
  const onVvResize = () => {
    if (!window.visualViewport) return;
    const kb = Math.max(0, Math.round(window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop));
    box.style.setProperty('--ofv-kb', kb + 'px');
    box.style.paddingBottom = kb > 0 ? kb + 'px' : '';
  };
  const close = (restore = true) => {
    if (viewing !== api) return;
    viewing = null; want = null;
    removeEventListener('resize', resize);
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', onVvResize);
    const finish = () => {
      try { box.close(); } catch {   }
      drop(pic); box.remove();
      if (!restore) return;
      const el = from && from.isConnected ? from : back ? document.getElementById(back) : null;
      if (el) el.focus({ preventScroll: true });
    };
    closeTopLayer(box, finish, { immediate: !restore });
  };
  const scrollKeys = { ArrowDown: 60, ArrowUp: -60, PageDown: 0.9, PageUp: -0.9, Home: -Infinity, End: Infinity };
  box.addEventListener('keydown', (e) => {
    const inInput = document.activeElement === compInput;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (draft) { cancelDraft(false); return; }
      if (pinMode) { setPinMode(false); return; }
      close();
      return;
    }
    if (inInput) return;
    if ((e.key === 'n' || e.key === 'N') && canPin && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); togglePinMode(); return;
    }
    if (pinMode && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault(); e.stopPropagation();
      const step = e.shiftKey ? 0.01 : 0.05;
      const curX = draft ? draft.x : 0.5, curY = draft ? draft.y : 0.5;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      placeDraftAt(curX + dx, curY + dy, { focusInput: false });
      return;
    }
    if (pinMode && e.key === 'Enter' && draft) {
      e.preventDefault(); compInput.focus(); return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); go(e.key === 'ArrowLeft' ? -1 : 1); }
    else if ((e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); zoomActive(e.key === '0' ? activeFit() : e.key === '-' ? activeScale() / OFV_STEP : activeScale() * OFV_STEP);
    }
    else if (e.key in scrollKeys && !e.altKey && !isCompareRendered()) {
      e.preventDefault(); const d = scrollKeys[e.key];
      stage.scrollTop = Math.abs(d) === Infinity ? (d > 0 ? stage.scrollHeight : 0) : stage.scrollTop + (Math.abs(d) < 1 ? d * stage.clientHeight : d);
    }
  });
  box.addEventListener('cancel', (e) => {
    if (draft || pinMode) { e.preventDefault(); if (draft) cancelDraft(false); else setPinMode(false); }
  });
  prepareTopLayerDialog(box, () => { if (draft) cancelDraft(false); else if (pinMode) setPinMode(false); else close(); }, { lightDismissFallback: false });
  box.addEventListener('click', (e) => {
    if (pinMode || draft) return;
    if (e.timeStamp - swipedAt < 600) return;
    if (e.target && e.target.closest && e.target.closest('button, a, input, form, .of-viewer-img, .of-viewer-note, .ofv-rail, .ofv-subbar, .ofv-frame, .ofv-composer, .ofv-ring')) return;
    close();
  });
  box.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoomActive(activeScale() * Math.exp(-(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY) / 300), e.clientX, e.clientY);
  }, { passive: false });
  box.addEventListener('gesturestart', (e) => { e.preventDefault(); gesture = activeScale(); });
  box.addEventListener('gesturechange', (e) => { e.preventDefault(); if (gesture !== null) zoomActive(gesture * e.scale, e.clientX, e.clientY); });
  box.addEventListener('gestureend', (e) => { e.preventDefault(); gesture = null; });
  stage.addEventListener('dblclick', (e) => {
    if (pinMode) return;
    if (pic && e.target === pic && e.timeStamp - tapped > 500) { e.preventDefault(); flip(e.clientX, e.clientY); }
  });
  const spread = () => { const [a, b] = [...touches.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  stage.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('.ofv-ring')) return;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2 && !('ongesturestart' in window)) { pinch = { d: spread()[0], s }; swipe = null; return; }
    }
    if (touches.size > 1) return;
    swipe = swipe ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, target: e.target };
    if (!e.isPrimary) swipe = null;
    if (e.pointerType === 'mouse' && e.button === 0 && box.classList.contains('is-zoomed')) {
      drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
      e.preventDefault();
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && touches.size === 2) { const [d, x, y] = spread(); if (pinch.d > 0) zoom(pinch.s * d / pinch.d, x, y); return; }
    if (drag) {
      stage.scrollLeft = drag.l - (e.clientX - drag.x);
      stage.scrollTop = drag.t - (e.clientY - drag.y);
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) swipedAt = e.timeStamp;
    }
  });
  const lift = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; drag = null; };
  box.addEventListener('pointerup', (e) => {
    const sw = swipe, was = touches.size, pinched = Boolean(pinch); swipe = null; lift(e);
    if (pinched || was > 1 || !sw || sw.id !== e.pointerId) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y, dt = e.timeStamp - sw.t;
    if (pinMode) {
      if (pic && (e.target === pic || sw.target === pic) && Math.abs(dx) + Math.abs(dy) < 10 && dt < 350) {
        const rect = pic.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          placeDraftAt((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height, { focusInput: true });
        }
      }
      return;
    }
    if (!box.classList.contains('is-zoomed') && Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.5) { swipedAt = e.timeStamp; go(dx < 0 ? 1 : -1); return; }
    if (!box.classList.contains('is-zoomed') && dy >= 72 && dy > Math.abs(dx) * 1.4) { swipedAt = e.timeStamp; close(); return; }
    if (e.pointerType === 'touch' && Math.abs(dx) + Math.abs(dy) < 12 && dt < 300 && pic && e.target === pic) {
      if (tap && e.timeStamp - tap.t < 350 && Math.abs(e.clientX - tap.x) + Math.abs(e.clientY - tap.y) < 30) { tap = null; tapped = e.timeStamp; flip(e.clientX, e.clientY); }
      else tap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    }
  });
  box.addEventListener('pointercancel', (e) => { swipe = null; lift(e); });
  const api = {
    close, go, zoom: (to) => zoomActive(to), setPinMode, setMode, setPhonePane,
    get index() { return i; }, get scale() { return activeScale(); }, get fit() { return activeFit(); },
    get pinMode() { return pinMode; }, get mode() { return viewMode; }, get phonePane() { return phonePane; },
  };
  viewing = api;
  const openNow = () => {
    document.body.append(box);
    box.showModal();
    addEventListener('resize', resize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onVvResize);
    show();
  };
  const thumbImg = from && from.querySelector ? from.querySelector('img') : null;
  if (thumbImg && typeof document.startViewTransition === 'function' && !still()) {
    for (const stray of document.querySelectorAll('[data-of-hero-src]')) {
      stray.style.viewTransitionName = '';
      delete stray.dataset.ofHeroSrc;
    }
    thumbImg.style.viewTransitionName = 'of-hero';
    thumbImg.dataset.ofHeroSrc = '1';
    let vt = null;
    try {
      vt = document.startViewTransition(() => {
        thumbImg.style.viewTransitionName = '';
        delete thumbImg.dataset.ofHeroSrc;
        openNow();
        if (pic) pic.style.viewTransitionName = 'of-hero';
      });
    } catch {
      thumbImg.style.viewTransitionName = '';
      delete thumbImg.dataset.ofHeroSrc;
      openNow();
      shut.focus({ preventScroll: true });
    }
    if (vt) {
      vt.finished.finally(() => {
        thumbImg.style.viewTransitionName = '';
        delete thumbImg.dataset.ofHeroSrc;
        if (pic) pic.style.viewTransitionName = '';
        shut.focus({ preventScroll: true });
      });
    }
  } else {
    openNow();
    shut.focus({ preventScroll: true });
  }
  return api;
}
const skills = (h, p) => (p.skills && p.skills.length ? h('ul', { class: 'of-skills', 'aria-label': 'Skills used' }, p.skills.map((n) => h('li', { class: 'of-skill' }, n))) : null);
const receipt = (h, p) => (p.delivery && p.delivery.text ? h('p', { class: 'of-receipt of-delivery', 'data-state': p.delivery.state || null }, p.delivery.text)
  : p.receipt && p.receipt.label ? h('p', { class: 'of-receipt', 'data-state': p.receipt.state || null, title: p.receipt.detail || null }, p.receipt.label) : null);

function linkifyPlainProse(h, s, { bareOnly = false } = {}) {
  if (!s || (!/https?:\/\//i.test(s) && (bareOnly || (!s.includes('](#') && !s.includes('#channel='))))) return [s];
  const re = bareOnly
    ? /(https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*)/gi
    : /\[([^\]\n]{1,240})\]\(((?:https?:\/\/|#\/?|#channel=)[^\s)]+)\)|(https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*)/gi;
  const nodes = [];
  let at = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > at) nodes.push(s.slice(at, m.index));
    if (!bareOnly && m[2] !== undefined) {
      const href = m[2];
      const ext = /^https?:\/\//i.test(href) && !/^https?:\/\/(?:(?:www\.)?staffmor\.com\/office\/?|relay\.staffmor\.com\/(?:office\/?)?)/i.test(href);
      nodes.push(h('a', ext ? { href, target: '_blank', rel: 'noopener noreferrer' } : { href }, m[1]));
    } else {
      let url = bareOnly ? m[1] : m[3];
      let trail = '';
      while (/[.,;:!?'"\]]$/.test(url)) { trail = url.slice(-1) + trail; url = url.slice(0, -1); }
      const ext = !/^https?:\/\/(?:(?:www\.)?staffmor\.com\/office\/?|relay\.staffmor\.com\/(?:office\/?)?)/i.test(url);
      nodes.push(h('a', ext ? { href: url, target: '_blank', rel: 'noopener noreferrer' } : { href: url }, url));
      if (trail) nodes.push(trail);
    }
    at = m.index + m[0].length;
  }
  if (at === 0) return [s];
  if (at < s.length) nodes.push(s.slice(at));
  return nodes;
}

export function linkifyText(h, src, { bareOnly = false } = {}) {
  const s = String(src ?? '');
  if (!s) return s;
  const hasCode = s.includes('`') || s.includes('~~~');
  const hasLinks = /https?:\/\//i.test(s) || (!bareOnly && (s.includes('](#') || s.includes('#channel=')));
  if (!hasCode && !hasLinks) return s;
  if (!hasCode) {
    const out = linkifyPlainProse(h, s, { bareOnly });
    return out.length === 1 && typeof out[0] === 'string' ? out[0] : out;
  }
  const nodes = [];
  const segments = splitCodeFences(s);
  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    if (seg.type === 'fence') {
      nodes.push(renderCodeBlock(h, seg.code, { lang: seg.lang, inlineParent: true }));
      continue;
    }
    let chunk = seg.text;
    if (si > 0 && segments[si - 1].type === 'fence') chunk = chunk.replace(/^\n/, '');
    if (si + 1 < segments.length && segments[si + 1].type === 'fence') chunk = chunk.replace(/\n$/, '');
    if (!chunk) continue;
    for (const part of splitInlineCodeSpans(chunk)) {
      if (part.type === 'code') {
        nodes.push(h('code', { class: 'of-inline-code' }, part.code));
      } else {
        nodes.push(...linkifyPlainProse(h, part.text, { bareOnly }));
      }
    }
  }
  return nodes.length === 1 && typeof nodes[0] === 'string' ? nodes[0] : nodes;
}

function text(h, p, on) {
  if (!p.text) return null;
  const folded = p.folds && !p.open;
  return [
    h('p', { class: cx('of-text', p.quiet && 'is-quiet', folded && 'is-folded'), id: p.folds ? 'of-text-' + p.id : null }, typeof p.text === 'string' ? linkifyText(h, p.text, { bareOnly: Boolean(p.plainLinks || p.own) }) : p.text),
    p.folds && on.toggleText ? h('button', { type: 'button', class: 'of-act of-fold', id: 'ask-text-toggle-' + p.id, 'aria-expanded': String(!folded), 'aria-controls': 'of-text-' + p.id, onclick: () => on.toggleText(p) }, folded ? 'Show more' : 'Show less') : null,
  ];
}

function body(h, p, on) {
  return [
    by(h, p, on),
    p.quote ? h('a', { class: 'of-quote', href: p.quote.href }, p.quote.text) : null,
    p.ask ? h('div', { class: cx('of-ask', p.ask.decided && 'is-answered'), 'data-of-ask': p.id }, p.ask.node, p.ask.question ? h('p', { class: 'of-q' }, p.ask.question) : null) : null,
    p.task ? [h('p', { class: 'of-kicker' }, p.task.kicker || 'Task'), p.task.title ? h('p', { class: 'of-headline' }, p.task.title) : null,
      state(h, p.task),
      p.task.node ? h('div', { class: 'of-task' }, p.task.node) : null] : null,
    text(h, p, on),
    ofShots(h, p.shots, { id: p.id, viewerCtx: p.viewerCtx || null }),
    p.extra || null,
    skills(h, p),
    p.suggest ? h('div', { class: 'of-suggest' },
      p.suggest.art ? h('img', { src: p.suggest.art, alt: '', width: '44', height: '44', loading: 'lazy' }) : null,
      h('p', null, h('b', null, p.suggest.by + ' suggests ' + (p.suggest.article || 'a') + ' ' + p.suggest.name), p.suggest.why ? ' ' + p.suggest.why : null),
      on.bringSkill ? h('button', { type: 'button', class: 'of-btn', onclick: () => on.bringSkill(p.suggest) }, 'Bring one in') : null) : null,
    receipt(h, p),
    h('footer', { class: 'of-acts' },
      p.canReply && on.reply ? h('button', { type: 'button', class: 'of-act', id: 'reply-' + p.id, 'aria-label': 'Reply to ' + p.who, onclick: () => on.reply(p) }, 'Reply') : null,
      p.canTrack && on.track ? h('button', { type: 'button', class: cx('of-act', 'of-track-act', p.tracked && 'is-tracked'), id: 'track-' + p.id, 'aria-pressed': String(Boolean(p.tracked)), disabled: p.tracking ? true : null, onclick: () => on.track(p) }, p.tracking ? 'Tracking…' : p.tracked ? 'Tracked ✓' : 'Track') : null,
      p.details || null),
  ];
}

export function ofPost(h, p, on = {}) {
  const replies = p.replies || [];
  return h('article', { id: 'msg-' + p.id, class: cx('of-post msg', p.own && 'is-own', p.isNew && 'is-new', p.unseen && 'is-unseen'), 'data-seq': p.seq || null, 'data-of-kind': (p.ask || p.isAsk) ? 'ask' : p.task ? 'task' : 'post' },
    ofAvatar(h, p),
    h('div', { class: 'of-main' }, body(h, p, on)),
    replies.length || p.moreReplies ? h('div', { class: 'of-thread' },
      p.moreReplies && on.openThread ? h('button', { type: 'button', class: 'of-more', id: 'of-more-' + p.id, onclick: () => on.openThread(p) }, 'Show ' + plural(p.moreReplies, 'earlier reply', 'earlier replies')) : null,
      replies.map((r) => h('article', { id: 'msg-' + r.id, class: cx('of-reply msg', r.isNew && 'is-new'), 'data-seq': r.seq || null }, ofAvatar(h, r, true), h('div', { class: 'of-main' }, body(h, r, on))))) : null);
}

const pick = (e) => {
  if (e.target && e.target.closest && e.target.closest('a,button,summary,details,input,textarea,select,label,code,pre,.of-code-wrap,.of-code-copy')) return;
  const line = e.currentTarget && e.currentTarget.closest ? e.currentTarget.closest('.of-line') : null;
  if (!line) return;
  for (const other of line.parentNode ? line.parentNode.querySelectorAll('.of-line.is-picked') : []) if (other !== line) other.classList.remove('is-picked');
  line.classList.toggle('is-picked');
};
export function ofLine(h, p, on = {}, { same = false } = {}) {
  const about = p.verb || (same ? null : p.role), run = same && p.own;
  return h('article', { id: 'msg-' + p.id, class: cx('of-line msg', p.own && 'is-own', run && 'is-same', p.isNew && 'is-new'), 'data-seq': p.seq || null },
    h('p', { class: cx('of-who', p.own && 'of-vh') }, (href => href ? h('a', { class: 'of-who-link', href }, h('b', null, p.who)) : h('b', null, p.who))(on.who && !p.own ? on.who(p) : null), about ? ' · ' + about : null),
    p.own ? null : ofAvatar(h, p, true),
    h('div', { class: cx('of-bubble', p.ask && 'is-ask', p.ask && p.ask.decided && 'is-answered'), onclick: pick },
      p.quote ? h('a', { class: 'of-quote', href: p.quote.href }, p.quote.text) : null,
      p.ask ? [p.ask.node, p.ask.question ? h('p', { class: 'of-q' }, p.ask.question) : null] : null,
      p.task ? [h('p', { class: 'of-text' }, h('b', null, (p.task.kicker || 'Task') + ': '), p.task.title),
        state(h, p.task)] : null,
      text(h, p, on),
      ofShots(h, p.shots, { id: p.id, viewerCtx: p.viewerCtx || null }),
      p.extra || null,
      skills(h, p)),
    h('p', { class: 'of-stamp' },
      p.delivery && p.delivery.text ? h('span', { class: 'of-delivery', 'data-state': p.delivery.state || null }, p.delivery.text)
        : p.receipt && p.receipt.label ? h('span', { 'data-state': p.receipt.state || null, title: p.receipt.detail || null }, p.receipt.label) : null,
      p.desktopMirrored ? h('span', { class: 'of-desktop-pill', title: 'Mirrored from desktop app' }, 'Desktop') : null,
      h('time', { datetime: p.at || null, title: p.timeTitle || null }, p.clock || p.time),
      p.edited ? h('span', { title: p.edited }, 'edited') : null,
      p.canReply && on.reply ? h('button', { type: 'button', class: 'of-stamp-act', id: 'reply-' + p.id, 'aria-label': 'Reply to ' + p.who, onclick: () => on.reply(p) }, 'Reply') : null,
      p.canTrack && on.track ? h('button', { type: 'button', class: cx('of-stamp-act', 'of-track-act', p.tracked && 'is-tracked'), id: 'track-' + p.id, 'aria-pressed': String(Boolean(p.tracked)), disabled: p.tracking ? true : null, title: p.tracked ? 'Tracked in Your open requests' : 'Track in Your open requests', onclick: () => on.track(p) }, p.tracking ? 'Tracking…' : p.tracked ? 'Tracked ✓' : 'Track') : null,
      p.details || null),
    p.detailBlock || null);
}

export function ofSteps(h, { done = 0, current = '', next = '', blocker = '', over = false } = {}) {
  if (!done && !current && !next && !blocker && !over) return h('div', { class: 'of-steps is-empty' }, h('div', { class: 'of-steps-bar', 'aria-hidden': 'true' }, h('i')), h('p', { class: 'of-steps-line' }, 'No steps reported yet'));
  const shown = Math.min(done, 12);
  return h('div', { class: cx('of-steps', over && 'is-over', !over && blocker && 'is-blocked') },
    h('div', { class: 'of-steps-bar', 'aria-hidden': 'true' }, Array.from({ length: shown }, () => h('i', { class: 'is-done' })), !over && current ? h('i', { class: 'is-now' }) : null, !over && next ? h('i') : null),
    h('p', { class: 'of-steps-line' }, h('b', null, plural(done, 'step', 'steps') + ' done'), !over && current ? ' · Now: ' + current : null),
    !over && blocker ? h('p', { class: 'of-steps-line is-block' }, 'Blocked: ' + blocker) : !over && next ? h('p', { class: 'of-steps-line' }, 'Next: ' + next) : null);
}

export const OF_VERSION = '160 \u00b7 Oct 14';
let railDragging = null, railDraggedAt = 0;
const railJustDragged = () => performance.now() - railDraggedAt < 400;
function railPress(e, li, r, list, onMove) {
  if (!onMove || !list || (e.button != null && e.button > 0) || (e.target.closest && e.target.closest('.of-agent-pin'))) return;
  const rail = li.closest('.of-rail'); if (!rail) return;
  const start = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch' || e.pointerType === 'pen' };
  let lifted = false, lists = null, slot = null, timer = null;
  const all = () => lists.flatMap((L) => L.rows);
  const lift = () => {
    lifted = true; railDragging = li; rail.classList.add('is-sorting'); li.classList.add('is-lifted');
    try { li.setPointerCapture(start.id); } catch {}
    lists = [...rail.querySelectorAll('.of-rail-list[data-drag]')].map((ul) => ({ ul, list: ul.dataset.drag, rows: [...ul.children].filter((x) => !x.hidden).map((el) => { const b = el.getBoundingClientRect(); return { el, top: b.top, h: b.height }; }) }));
  };
  const place = (y) => {
    for (const L of lists) { const b = L.ul.getBoundingClientRect(); if (y < b.top - 20 || y > b.bottom + 20) continue;
      const others = L.rows.filter((x) => x.el !== li); let i = others.findIndex((x) => y < x.top + x.h / 2); if (i < 0) i = others.length; return { L, index: i, others }; }
    return null;
  };
  const move = (ev) => {
    if (ev.pointerId !== start.id) return;
    const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
    if (!lifted) { if (start.touch) { if (Math.hypot(dx, dy) > 8) done(); return; } if (Math.abs(dy) < 6) return; lift(); }
    if (ev.cancelable) ev.preventDefault();
    li.style.transform = 'translateY(' + dy + 'px)';
    slot = place(ev.clientY);
    const own = all().find((x) => x.el === li), mine = own ? own.h : li.offsetHeight;
    for (const x of all()) if (x.el !== li) x.el.style.transform = '';
    if (!slot) return;
    const ownAt = slot.L.rows.findIndex((x) => x.el === li);
    slot.others.forEach((x, i) => { const at = slot.L.rows.indexOf(x); let by = 0;
      if (ownAt >= 0) { if (at > ownAt && i < slot.index) by = -mine; else if (at < ownAt && i >= slot.index) by = mine; } else if (i >= slot.index) by = mine;
      if (by) x.el.style.transform = 'translateY(' + by + 'px)'; });
  };
  const touchmove = (ev) => { if (lifted && ev.cancelable) ev.preventDefault(); };
  const key = (ev) => { if (ev.key === 'Escape') { slot = null; up({ pointerId: start.id }); } };
  const done = () => { clearTimeout(timer); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key); li.removeEventListener('touchmove', touchmove); };
  const reset = () => { rail.classList.remove('is-sorting'); li.classList.remove('is-lifted'); if (lists) for (const x of all()) x.el.style.transform = ''; railDragging = null; };
  const up = (ev) => {
    if (ev.pointerId !== start.id) return; done(); if (!lifted) return; railDraggedAt = performance.now();
    const from = li.getBoundingClientRect().top, s = slot, ownAt = s ? s.L.rows.findIndex((x) => x.el === li) : -1;
    reset();
    if (!s || (s.L.list === list && s.index === ownAt)) { if (!still()) li.animate([{ transform: 'translateY(' + (from - li.getBoundingClientRect().top) + 'px)' }, { transform: 'none' }], { duration: 180, easing: SPRING }); return; }
    onMove(r, { list: s.L.list, index: s.index });
    const now = document.querySelector('.of-rail [data-seat="' + (window.CSS && CSS.escape ? CSS.escape(r.id) : r.id) + '"]');
    if (now && !still()) now.animate([{ transform: 'translateY(' + (from - now.getBoundingClientRect().top) + 'px)' }, { transform: 'none' }], { duration: 220, easing: SPRING });
  };
  const cancel = (ev) => { slot = null; up(ev); };
  window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel); window.addEventListener('keydown', key);
  li.addEventListener('touchmove', touchmove, { passive: false });
  if (start.touch) timer = setTimeout(() => { lift(); if (navigator.vibrate) navigator.vibrate(8); }, 300);
}
export function railPressed(e) {
  const a = e.currentTarget; a.classList.add('is-pressing');
  const off = (ev) => { window.removeEventListener('pointercancel', off); window.removeEventListener('pointerup', off); setTimeout(() => a.classList.remove('is-pressing'), ev.type === 'pointercancel' ? 0 : 600); };
  window.addEventListener('pointercancel', off); window.addEventListener('pointerup', off);
}
export function ofRail(h, { title = 'Team', summary = null, groups = [], onOpen = null, onPin = null, onMove = null, onClose = null, onUsage = null, find = null, holds = [], onTask = null, idp = 'of' }) {
  const words = { working: 'Working', you: 'Needs you', free: 'Free', assigned: 'Assigned · not picked up yet', recent: 'Last active', unknown: 'Not reporting' };
  const row = (r, list = null) => h('li', { class: cx('of-agent', 'is-' + (r.state === 'room' ? 'room' : words[r.state] ? r.state : 'unknown'), r.selected && 'is-selected', list && onMove && 'is-movable'), 'data-seat': r.id, 'data-find': find ? (r.name + ' ' + (r.work?.task?.title || r.line || '') + ' ' + (r.work?.status || r.role || '')).toLowerCase() : null,
      onpointerdown: list && onMove ? (e) => railPress(e, e.currentTarget, r, list, onMove) : null, oncontextmenu: list && onMove ? (e) => { if (railDragging) e.preventDefault(); } : null },
    h('a', { class: 'of-agent-open', id: idp + '-agent-' + r.id, href: r.href || null, draggable: list && onMove ? 'false' : null, 'aria-current': r.selected ? 'page' : null, onpointerdown: railPressed, onclick: (e) => { if (railJustDragged()) { e.preventDefault(); e.stopPropagation(); return; } if (onOpen) onOpen(r, e); } },
      h('i', { class: 'of-agent-dot', 'aria-hidden': 'true' }),
      ofAvatar(h, r, true),
      h('span', { class: 'of-agent-text' }, r.work?h('span',{class:'team-work-name'},h('b',null,r.name),r.work.since?h('time',null,(r.work.task?.claimed?'since ':'')+r.work.since):null):h('b', null, r.name), r.work?h('span',{class:'of-agent-line team-work-status'},r.work.status):r.line || !['unknown', 'free'].includes(r.state) ? h('span', { class: 'of-agent-line' }, h('span', { class: 'of-vh' }, ', '), r.line || words[r.state]) : h('span', { class: 'of-vh' }, ', status not reported')),
      r.unread ? h('span', { class: 'of-agent-unread' }, h('span', { class: 'of-vh' }, ', unread messages')) : null),
    r.work?.task?h('button',{type:'button',class:'team-work-task',title:r.work.task.title,onclick:()=>onTask&&onTask(r)},r.work.task.title):null,
    onPin && r.pin !== false ? h('button', { type: 'button', class: 'of-agent-pin', id: idp + '-agent-pin-' + r.id, 'aria-pressed': String(Boolean(r.pinned)), 'aria-label': (r.pinned ? 'Unpin ' : 'Pin ') + r.name, title: r.pinned ? 'Unpin' : 'Pin to the top', onclick: () => onPin(r) }, h('span', { 'aria-hidden': 'true' }, r.pinned ? '\u2605' : '\u2606')) : onPin ? h('span', { class: 'of-agent-pin is-none', 'aria-hidden': 'true' }) : null);
  const narrow = (e) => { const q = e.target.value.trim().toLowerCase(), list = e.target.closest('.of-rail'); let any = false;
    for (const ul of list.querySelectorAll('.of-rail-list')) { let shown = 0; for (const li of ul.children) { const ok = !q || (li.dataset.find || '').includes(q); li.hidden = !ok; if (ok) shown++; } ul.hidden = !shown; if (ul.previousElementSibling && ul.previousElementSibling.classList.contains('of-rail-group')) ul.previousElementSibling.hidden = !shown; if (shown) any = true; }
    const none = list.querySelector('.of-rail-none'); if (none) none.hidden = any; if (find.onInput) find.onInput(e.target.value); };
  const q = find && find.value ? find.value.trim().toLowerCase() : '', shows = (r) => !q || (r.name + ' ' + (r.work?.task?.title || r.line || '') + ' ' + (r.work?.status || r.role || '')).toLowerCase().includes(q);
  const live = groups.filter((g) => g && g.rows && g.rows.length), anyShown = live.some((g) => g.rows.some(shows));
  return h('aside', { class: 'of-rail', id: idp + '-rail', 'aria-label': title },
    h('h2', { class: 'of-rail-title' }, onClose ? h('button', { type: 'button', class: 'of-rail-back', id: idp + '-rail-back', 'aria-label': 'Back', title: 'Back', onclick: onClose }, h('span', { 'aria-hidden': 'true' }, '\u2039')) : null, h('b', null, title), summary ? h('span', null, summary) : null,
      null),
    holds.length?h('div',{class:'team-mini-holds'},holds.map(x=>h('div',null,h('span',null,x.name),h('span',null,x.text)))):null,
    find ? h('input', { class: 'of-rail-find', id: idp + '-rail-find', type: 'search', placeholder: 'Find an agent\u2026', 'aria-label': 'Find an agent', autocomplete: 'off', spellcheck: 'false', value: find.value || '', oninput: narrow }) : null,
    live.map((g) => { const n = g.rows.filter(shows).length; return [g.label ? h('p', { class: 'of-rail-group', hidden: n ? null : '' }, g.label) : null, h('ul', { class: 'of-rail-list', 'data-drag': onMove && g.drag ? g.drag : null, hidden: n ? null : '' }, g.rows.map((r) => { const li = row(r, onMove && g.drag ? g.drag : null); if (!shows(r)) li.hidden = true; return li; }))]; }),
    find ? h('p', { class: 'of-rail-none', hidden: anyShown ? '' : null }, 'Nobody by that name.') : null,
    h('p', { class: 'of-rail-foot' }, 'Version ' + OF_VERSION));
}

export const ofDay = (h, words) => h('p', { class: 'of-day', role: 'separator' }, words);

export function ofTabs(h, { label, feed, needs = 0, feeds = OF_FEEDS, says = {}, marks = {}, onFeed }) {
  return h('nav', { class: 'of-tabs', 'aria-label': 'Feeds in ' + label },
    feeds.map(([k, words]) => h('button', { type: 'button', class: 'of-tab', id: 'room-filter-' + k, 'aria-pressed': String(feed === k), title: says[k] || null, onclick: () => onFeed(k) },
      words, k === 'foryou' && needs > 0 ? h('span', { class: 'of-count' }, h('span', { class: 'of-vh' }, ', '), String(needs), h('span', { class: 'of-vh' }, needs === 1 ? ' thing needs you' : ' things need you')) : null,
      marks[k] ? h('span', { class: 'of-dot' }, h('span', { class: 'of-vh' }, ', new since you last looked')) : null)));
}

export function ofHead(h, { label, headingId, feed, needs = 0, feeds = null, says = {}, marks = {}, onFeed, onMessages = null, aside = null, note = null, jump = null, hideHash = false }) {
  return [
    h('div', { class: 'of-head' },
      hideHash ? null : h('span', { class: 'of-hash', 'aria-hidden': 'true' }, '#'),
      h('h1', { id: headingId || null, tabindex: -1 }, label),
      onMessages ? h('button', { type: 'button', class: 'of-history of-dms', id: 'office-dms-entry', title: 'Your one-to-one conversations', 'aria-label': 'Open DMs', 'aria-haspopup': 'dialog', onclick: onMessages }, h('span', { class: 'of-ico of-ico-dms', 'aria-hidden': 'true' }), h('span', { class: 'of-tool-word' }, 'DMs')) : null,
      aside),
    feeds && onFeed ? ofTabs(h, { label, feed, needs, feeds, says, marks, onFeed }) : null,
    note,
    jump ? h('div', { class: 'of-jump' }, jump) : null,
  ];
}

export function ofNote(h, { text: words, links = [], tabs = null }) {
  return h('p', { class: cx('of-note', tabs && 'has-tabs') }, tabs ? ofSubTabs(h, tabs) : null, words ? h('span', null, words) : null,
    links.filter(Boolean).map((l) => l.href
      ? h('a', { class: 'of-link', id: l.id || null, href: l.href }, l.label)
      : h('button', { type: 'button', class: 'of-link', id: l.id || null, disabled: l.disabled ? true : null, onclick: l.onclick }, l.label)));
}

export function ofSubTabs(h, { label, items = [], current, onPick }) {
  return h('span', { class: 'of-subtabs', role: 'group', 'aria-label': label || null },
    items.map(([k, words]) => h('button', { type: 'button', class: 'of-subtab', id: 'room-subfilter-' + k, 'aria-pressed': String(current === k), onclick: () => onPick(k) }, words)));
}

export function ofCould(h, { label = 'Staffmor suggests', choices = [] } = {}) {
  const list = choices.filter(Boolean);
  if (!list.length) return null;
  return h('section', { class: 'of-could', 'aria-label': 'What you could do' },
    h('p', { class: 'of-could-label' }, label),
    h('ul', { class: 'of-could-list' }, list.map((c) => h('li', null,
      h('button', { type: 'button', class: 'of-could-item', id: c.id || null, disabled: c.disabled ? true : null, onclick: c.onclick },
        h('b', null, c.label), c.sub ? h('span', null, c.sub) : null, h('i', { 'aria-hidden': 'true' }, '\u203a'))))));
}

export function ofEmpty(h, { art, line, sub, links = [] }) {
  return h('div', { class: 'of-empty' },
    art ? h('img', { src: art, alt: '', width: '176', height: '176', loading: 'lazy', decoding: 'async' }) : null,
    h('p', { class: 'of-empty-line' }, line), sub ? h('p', { class: 'of-empty-sub' }, sub) : null,
    links.filter(Boolean).map((l) => h('button', { type: 'button', class: 'of-link', id: l.id || null, onclick: l.onclick }, l.label)));
}

export function ofThreads(rows, { replyTo = (m) => m.replyTo, id = (m) => m.id, seq = (m) => m.seq || 0, keep = 2, never = () => false, stays = () => false } = {}) {
  const shown = new Map(rows.map((m) => [id(m), m])), under = new Map();
  const root = (m) => { if (never(m) || stays(m)) return m; let at = m, hops = 0; while (replyTo(at) && shown.has(replyTo(at)) && hops++ < 50) at = shown.get(replyTo(at)); return at; };
  const tops = [];
  for (const m of rows) { const r = root(m); if (r === m) tops.push(m); else { if (!under.has(id(r))) under.set(id(r), []); under.get(id(r)).push(m); } }
  return tops.map((m) => { const all = (under.get(id(m)) || []).toSorted((a, b) => seq(a) - seq(b)); return { row: m, replies: all.slice(-keep), more: Math.max(0, all.length - keep) }; });
}

const STOPS = ['Assigned', 'Picked up', 'Working', 'Done'];
function projectHead(h, p, on) {
  return h('div', { class: 'of-project-head' },
    h('header', { class: 'of-project-by' }, ofAvatar(h, p, true), (href => href ? h('a', { class: 'of-name', href }, p.who) : h('span', { class: 'of-name' }, p.who))(on.who ? on.who(p) : null), p.role ? h('span', { class: 'of-role' }, p.role) : null,
      h('time', { class: 'of-time', datetime: p.at || null, title: p.timeTitle || null }, p.time)),
    h('h3', { class: 'of-project-title' }, on.open ? h('button', { type: 'button', class: 'of-project-open', id: 'open-project-' + p.id, onclick: () => on.open(p) }, p.title) : p.title));
}
export function ofProject(h, p, on = {}) {
  const at = { assigned: 0, picked: 1, working: 2, you: 2, done: 3, stopped: 3 }[p.stage] ?? 0;
  const word = (i) => (i === 2 && p.stage === 'you' ? 'Needs you' : i === 3 && p.stage === 'stopped' ? 'Stopped' : STOPS[i]);
  return h('article', { class: cx('of-project', 'is-' + (p.stage || 'assigned'), p.quiet && 'is-quiet', p.idle && 'is-idle'), id: 'project-' + p.id },
    projectHead(h, p, on),
    h('ol', { class: 'of-track', 'aria-label': 'Progress: ' + word(at) + ', stop ' + (at + 1) + ' of 4' },
      STOPS.map((_, i) => h('li', { class: cx('of-stop', i < at && 'is-past', i === at && 'is-now') }, h('i', { 'aria-hidden': 'true' }), h('span', null, word(i))))),
    p.question ? h('p', { class: 'of-project-ask' }, p.question) : p.line ? h('p', { class: 'of-project-line' }, p.steps ? h('b', null, plural(p.steps, 'step', 'steps') + ' done · ') : null, p.line) : (p.steps ? h('p', { class: 'of-project-line' }, h('b', null, plural(p.steps, 'step', 'steps') + ' done')) : null),
    p.next ? h('p', { class: 'of-project-next' }, (p.blocked ? 'Blocked: ' : 'Next: ') + p.next) : null,
    ofShots(h, p.shots, { id: 'task-' + p.id }),
    h('footer', { class: 'of-project-acts' },
      p.stage === 'you' && on.answer ? h('button', { type: 'button', class: 'of-btn of-project-answer', id: 'answer-' + p.id, onclick: () => on.answer(p) }, 'Answer') : null,
      on.open ? h('button', { type: 'button', class: 'of-act', id: 'open-task-' + p.id, onclick: () => on.open(p) }, 'Open task') : null,
      p.turn || null));
}

export function ofRoutine(h, p, on = {}) {
  const at = (x) => h('time', { datetime: x.at || null, title: x.title || null }, x.time);
  return h('article', { class: cx('of-project', 'of-routine', 'is-' + (p.status || 'healthy')), id: 'routine-' + p.id, 'data-routine-status': p.status || 'healthy' },
    projectHead(h, p, on),
    h('p', { class: 'of-routine-state' }, h('i', { 'aria-hidden': 'true' }), h('b', null, p.state), p.every ? h('span', null, ' \u00b7 ' + p.every) : null,
      p.status === 'late' && p.due ? h('span', null, ' \u00b7 due ', at(p.due)) : null),
    h('p', { class: 'of-routine-last' }, p.last ? [h('span', { class: 'of-routine-k' }, 'Last run '), at(p.last), p.last.line ? h('span', null, ' \u00b7 ' + p.last.line) : null] : h('span', { class: 'of-routine-k' }, 'No run reported yet')),
    p.next ? h('p', { class: 'of-routine-next' }, 'Next run ', at(p.next)) : null,
    p.question ? h('p', { class: 'of-project-ask' }, p.question) : null,
    ofShots(h, p.shots, { id: 'task-' + p.id }),
    h('footer', { class: 'of-project-acts' },
      p.asks && on.answer ? h('button', { type: 'button', class: 'of-btn of-project-answer', id: 'answer-' + p.id, onclick: () => on.answer(p) }, 'Answer') : null,
      on.open ? h('button', { type: 'button', class: 'of-act', id: 'open-task-' + p.id, onclick: () => on.open(p) }, 'Open task') : null));
}

const WINDOW = { five_hour: '5-hour', seven_day: 'Weekly', seven_day_opus: 'Weekly Opus', seven_day_sonnet: 'Weekly Sonnet', seven_day_overage_included: 'Weekly, extra usage' };
const MAIN_WINDOWS = ['five_hour', 'seven_day'];
const windowName = (k) => WINDOW[k] || (/^seven_day_[a-z0-9_]+$/.test(k) ? 'Weekly ' + k.slice(10).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : String(k).replace(/_/g, ' '));
const PLAN = { free: 'Free', go: 'Go', plus: 'Plus', pro: 'Pro', prolite: 'Pro Lite', promax: 'Pro Max', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu' };
const ofClock = (iso, nowIso) => {
  const t = Date.parse(iso), now = Date.parse(nowIso) || Date.now();
  if (!Number.isFinite(t)) return '';
  const d = new Date(t), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return Math.abs(t - now) < 20 * 3600e3 ? time : d.toLocaleDateString([], { weekday: 'short' }) + ' ' + time;
};
const ofFor = (iso, nowIso) => {
  const m = Math.max(0, Math.floor(((Date.parse(nowIso) || Date.now()) - Date.parse(iso)) / 60000));
  if (!Number.isFinite(m)) return '';
  return m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : Math.floor(m / 1440) + ' d ' + Math.floor((m % 1440) / 60) + ' h';
};
function meter(h, w, nowIso) {
  const name = windowName(w.key);
  if (w.unseen) {
    return h('div', { class: 'of-meter is-unseen', role: 'meter', 'aria-label': name, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuetext': 'not reported yet' },
      h('p', { class: 'of-meter-top' }, h('span', null, name), h('em', null, 'not reported yet')),
      h('div', { class: 'of-meter-bar', 'aria-hidden': 'true' }, h('i')));
  }
  const pct = w.used === null || w.used === undefined || w.past || !Number.isFinite(Number(w.used)) ? null : Math.round(Number(w.used) * 100);
  const reset = ofClock(w.resetsAt, nowIso), seen = ofClock(w.seenAt, nowIso);
  const bar = h('i');
  if (pct !== null) bar.style.setProperty('--of-used', Math.min(100, pct) + '%');
  const when = [reset ? (w.past ? 'Reset ' : 'Resets ') + reset : null, seen ? 'seen ' + seen : null].filter(Boolean);
  return h('div', { class: cx('of-meter', pct !== null && pct >= 80 && 'is-high', w.past && 'is-past'), role: 'meter', 'aria-label': name, 'aria-valuemin': '0', 'aria-valuemax': '100',
      'aria-valuenow': pct === null ? null : String(Math.min(100, pct)), 'aria-valuetext': (pct === null ? (w.past ? 'started again at ' + reset : 'not reported') : pct + '% used' + (reset ? ', resets ' + reset : '')) + (seen ? ', seen ' + seen : '') },
    h('p', { class: 'of-meter-top' }, h('span', null, name), h('b', null, pct === null ? '\u2013' : pct + '%')),
    h('div', { class: 'of-meter-bar', 'aria-hidden': 'true' }, bar),
    when.length ? h('p', { class: 'of-meter-reset' }, when.map((t, i) => h('span', { class: i ? 'of-meter-seen' : null }, t))) : null);
}
const cardWindows = (a) => {
  const ws = a.windows || [];
  return [...MAIN_WINDOWS.map((k) => ws.find((w) => w.key === k) || { key: k, unseen: true }), ...ws.filter((w) => !MAIN_WINDOWS.includes(w.key))];
};
function usageCard(h, a, { nowIso, busy, note }) {
  const q = a.queue || {}, checking = busy && busy.id === a.id, gpt = a.provider === 'gpt';
  const ownNums = Boolean(a.ownNumbers), simple = gpt || ownNums;
  const ownLabel = a.label || a.id;
  const kept = a.stale && a.goodAt ? ' \u00b7 showing numbers from ' + ofClock(a.goodAt, nowIso) + ', ' + ofFor(a.goodAt, nowIso) + ' old' : '';
  const why = a.error ? a.error.message || a.error.exit || 'no answer' : '';
  const foot = (checking ? 'Checking\u2026' : note && !note.ok ? 'Not checked: ' + (note.line || 'no answer') : a.own ? 'Your own plan \u00b7 not probed'
    : ownNums ? (a.error ? 'Couldn\u2019t read ' + ownLabel + ' usage: ' + why : a.reading ? 'Reading ' + ownLabel + ' usage\u2026' : a.seenAt ? ownLabel + '\u2019s own numbers, as of ' + ofClock(a.seenAt, nowIso) : ownLabel + ' has reported no usage yet')
    : gpt ? (a.unread ? 'Codex\u2019s log could not be read' + (why ? ': ' + why.replace(/^Codex\u2019s usage log could not be read: /, '') : '') : a.seenAt ? 'Codex\u2019s own numbers, from its newest turn ' + ofClock(a.seenAt, nowIso) : 'Codex has written no usage yet')
    : a.error ? 'Couldn\u2019t read: ' + why : a.seenAt ? 'Seen ' + ofClock(a.seenAt, nowIso) : 'Not seen yet') + kept;
  const who = ownNums ? [...(a.seats || []), a.tier || a.plan || null].filter(Boolean).join(' \u00b7 ')
    : gpt ? ['Codex', a.plan ? (PLAN[a.plan] || a.plan) + ' plan' : null].filter(Boolean).join(' \u00b7 ') : (a.seats || []).join(' \u00b7 ');
  return h('li', { class: cx('of-usage-card', gpt && 'is-gpt', a.provider === 'customcli' && 'is-customcli', a.provider === 'gemini' && 'is-gemini', checking && 'is-busy', a.limited && 'is-limited'), id: 'usage-' + a.id, 'aria-busy': checking ? 'true' : null },
    h('header', { class: 'of-usage-name' }, h('b', null, simple ? a.label || a.id : a.id), h('span', null, who), a.limited ? h('span', { class: 'of-usage-tag' }, 'At limit') : null),
    cardWindows(a).map((w) => meter(h, w, nowIso)),
    simple ? null : h('p', { class: cx('of-usage-now', !a.running && 'is-idle', a.running && a.running.stopped && 'is-stopped') }, h('i', { 'aria-hidden': 'true' }),
      a.running ? [h('span', { class: 'of-usage-title' }, a.running.title), h('span', { class: 'of-usage-for' }, a.running.stopped ? 'Stopped' : ofFor(a.running.startedAt, nowIso))] : h('span', { class: 'of-usage-title' }, 'Nothing running')),
    simple ? null : h('ul', { class: 'of-usage-queue', 'aria-label': 'Queue' }, [['waiting', 'waiting'], ['running', 'running'], ['done', 'done'], ['failed', 'failed']].map(([k, word]) =>
      h('li', { class: cx('is-' + k, k === 'failed' && q[k] > 0 && 'is-some') }, h('b', null, String(q[k] || 0)), h('span', null, word)))),
    a.last && a.last.length ? h('ol', { class: 'of-usage-last', 'aria-label': 'Last results' }, a.last.map((r) =>
      h('li', { class: 'is-' + (r.state === 'done' ? 'done' : 'failed'), title: r.at ? ofClock(r.at, nowIso) : null }, h('b', null, r.state === 'done' ? 'Done' : 'Failed'), h('span', null, r.title)))) : null,
    h('p', { class: cx('of-usage-seen', ((note && !note.ok) || a.error) && !checking && 'is-bad') }, foot));
}
function fmtDurMs(ms) {
  if (ms == null || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return ms + 'ms';
  const s = ms / 1000;
  return s < 60 ? (s < 10 ? s.toFixed(1) : Math.round(s)) + 's' : Math.floor(s / 60) + 'm ' + Math.round(s % 60) + 's';
}
function fmtUsd(v) {
  if (v == null || !Number.isFinite(v)) return '—';
  return '$' + (v >= 1 ? v.toFixed(2) : v.toFixed(3));
}
function skillTelemetrySection(h, skillUsage, idp) {
  if (!skillUsage || !skillUsage.summary) return null;
  const s = skillUsage.summary;
  const rows = Array.isArray(skillUsage.skills) ? skillUsage.skills : [];
  if (!rows.length && !s.totalRuns) return null;
  const lint = s.lint || { total: 0, pass: 0, warn: 0, fail: 0 };
  return h('section', { class: 'of-skill-tel', id: idp + '-skills', 'aria-label': 'Skill usage and cost telemetry' },
    h('header', { class: 'of-skill-tel-head' },
      h('h3', null, 'Skill telemetry'),
      lint.total ? h('span', { class: cx('of-skill-lint-summary', lint.fail > 0 ? 'is-fail' : lint.warn > 0 ? 'is-warn' : 'is-pass') },
        lint.pass + '/' + lint.total + ' lint pass' + (lint.warn ? ' · ' + lint.warn + ' warn' : '') + (lint.fail ? ' · ' + lint.fail + ' fail' : '')) : null),
    h('div', { class: 'of-skill-tel-kpis' },
      h('div', { class: 'of-skill-kpi' }, h('b', null, String(s.totalRuns || 0)), h('span', null, 'Runs')),
      h('div', { class: 'of-skill-kpi' }, h('b', null, s.avgSuccessRate != null ? s.avgSuccessRate + '%' : '—'), h('span', null, 'Pass rate')),
      h('div', { class: 'of-skill-kpi' }, h('b', null, fmtDurMs(s.medianDurationMs)), h('span', null, 'Median time')),
      h('div', { class: 'of-skill-kpi' }, h('b', null, s.totalCostUsd ? fmtUsd(s.totalCostUsd) : '$0.00'), h('span', null, 'Est. cost'))),
    rows.length ? h('ul', { class: 'of-skill-tel-list' }, rows.slice(0, 12).map((r) =>
      h('li', { class: 'of-skill-tel-row', 'data-skill': r.skill },
        h('div', { class: 'of-skill-tel-main' },
          h('b', null, r.skill),
          h('span', { class: cx('of-skill-tier', 'is-' + (r.tier || 'domain')) }, r.tier || 'domain'),
          r.lintStatus ? h('span', { class: cx('of-skill-lint', 'is-' + r.lintStatus) }, r.lintStatus === 'pass' ? 'Lint pass' : r.lintStatus === 'warn' ? 'Lint warn' : 'Lint fail') : null),
        h('div', { class: 'of-skill-tel-stats' },
          h('span', null, r.runs + (r.runs === 1 ? ' run' : ' runs')),
          r.successRate != null ? h('span', null, r.successRate + '% ok') : null,
          r.medianDurationMs != null ? h('span', null, fmtDurMs(r.medianDurationMs)) : null,
          r.avgCostUsd != null ? h('span', null, fmtUsd(r.avgCostUsd) + '/run') : null)))) : null);
}
export function ofUsage(h, { data = null, busy = null, notes = {}, error = '', onRefresh = null, onClose = null, onOpenPapercuts = null, idp = 'of-usage' } = {}) {
  const accounts = (data && data.accounts ? data.accounts : []).toSorted((a, b) => String(a.id || '').localeCompare(String(b.id || ''))), nowIso = data ? data.now : new Date().toISOString();
  const asOf = data && data.now ? ofClock(data.now, nowIso) : '';
  const slot = (i) => h('li', { class: 'of-usage-card is-loading', 'aria-hidden': 'true' },
    h('span', { class: 'of-usage-slot of-usage-slot-name' }), h('span', { class: 'of-usage-slot' }), h('span', { class: 'of-usage-slot' }), h('span', { class: 'of-usage-slot of-usage-slot-foot' }));
  return h('div', { class: 'of-usage', id: idp, 'aria-busy': !data && !error ? 'true' : null },
    h('header', { class: 'of-usage-head' },
      onClose ? h('button', { type: 'button', class: 'of-rail-back', id: idp + '-back', 'aria-label': 'Back', title: 'Back', onclick: onClose }, h('span', { 'aria-hidden': 'true' }, '\u2039')) : null,
      h('div', { class: 'of-usage-head-main' },
        h('h2', { id: idp + '-title' }, 'Usage'),
        asOf ? h('span', { class: 'of-usage-asof', id: idp + '-asof' }, 'As of ' + asOf) : null),
      h('div', { class: 'of-usage-head-actions' },
        onOpenPapercuts ? h('button', { type: 'button', class: 'of-btn of-usage-pc-btn', id: idp + '-papercuts', onclick: onOpenPapercuts }, 'Papercuts') : null,
        onRefresh ? h('button', { type: 'button', class: 'of-btn is-primary of-usage-refresh', id: idp + '-refresh', 'aria-disabled': busy || !data ? 'true' : null, onclick: onRefresh }, busy ? 'Checking ' + busy.at + ' of ' + busy.of : 'Refresh') : null)),
    error ? h('p', { class: 'of-usage-error', role: 'alert' }, error) : null,
    !data && !error ? h('ul', { class: 'of-usage-cards' }, [slot(0), slot(1), slot(2), slot(3)]) : null,
    data && data.filesAt && !data.runner ? h('p', { class: 'of-usage-error' }, 'The seat runner\u2019s folder isn\u2019t on this computer.') : null,
    data && data.stale && data.stale.length ? h('p', { class: 'of-usage-none', id: idp + '-stale' }, 'Not current: ' + data.stale.map((id) => { const a = accounts.find((x) => x.id === id); return a && (a.provider === 'gpt' || a.ownNumbers) ? a.label || id : id; }).join(', ')) : null,
    accounts.length ? h('ul', { class: 'of-usage-cards' }, accounts.map((a) => usageCard(h, a, { nowIso, busy, note: notes[a.id] }))) : null,
    data && data.skillUsage ? skillTelemetrySection(h, data.skillUsage, idp) : null);
}
