
const tokenMatch = /^\/h\/(sh_[a-f0-9]{48})\/?$/.exec(window.location.pathname);
const SHARE_TOKEN = tokenMatch ? tokenMatch[1] : '';
const DEFAULT_STORES = ['Whole Foods', 'Wild Fork', "Trader Joe's", 'Costco', 'Target', 'Local Grocery', 'Other'];
const WHOLE_FOODS_URL = 'https://www.amazon.com/alm/storefront?almBrandId=VUZHIFdob2xlIEZvb2Rz';

const root = document.getElementById('household-root');
const sheetDialog = document.getElementById('ph-add-dialog') || (() => {
  const dlg = document.createElement('dialog');
  dlg.id = 'ph-add-dialog';
  dlg.className = 'ph-dialog-sheet';
  dlg.setAttribute('closedby', 'any');
  dlg.setAttribute('aria-labelledby', 'ph-sheet-title');
  document.body.appendChild(dlg);
  return dlg;
})();
const toastHost = document.getElementById('ph-toast-live') || (() => {
  const el = document.createElement('div');
  el.id = 'ph-toast-live';
  el.className = 'ph-toast-host';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-atomic', 'true');
  document.body.appendChild(el);
  return el;
})();

const state = {
  data: null,
  loading: true,
  error: '',
  tab: 'groceries',
  storeFilter: 'All',
  sheetOpen: false,
  sheetKind: 'staple',
  sheetBusy: false,
  photoOpen: false,
  openMenuId: null,
  busyIds: new Set(),
  toastMsg: '',
  toastTimer: null,
  quickStaple: '',
  quickStapleBusy: false,
  quickMeal: '',
  quickMealBusy: false,
  stapleForm: { name: '', store: 'Whole Foods', qty: '' },
  placeForm: { title: '', section: 'places', detail: '', phone: '' },
  fridgeNote: '',
  fridgeBusy: false,
};

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' && (tag === 'input' || tag === 'select' || tag === 'textarea')) el.value = String(v);
      else if (k === 'disabled' || k === 'required' || k === 'autofocus') {
        el[k] = Boolean(v);
        if (v) el.setAttribute(k, '');
      } else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  const add = (item) => {
    if (item == null || item === false) return;
    if (Array.isArray(item)) item.forEach(add);
    else if (item instanceof Node) el.appendChild(item);
    else el.appendChild(document.createTextNode(String(item)));
  };
  children.forEach(add);
  return el;
}

function icon(name, cls = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls ? 'ph-ico ' + cls : 'ph-ico');
  svg.setAttribute('aria-hidden', 'true');
  const paths = {
    cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.2 11.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21 7H6"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    pin: '<path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1Z"/>',
    check: '<path d="M5 13l4 4L19 7"/>',
    external: '<path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
    camera: '<path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13.5" r="3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    more: '<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  };
  svg.innerHTML = paths[name] || paths.check;
  return svg;
}

function selectField(attrs, options) {
  return h('div', { class: 'ph-select-wrap' },
    h('select', { ...attrs, class: 'ph-select' }, options),
    icon('chev', 'ph-select-chev'),
  );
}

function cleanNote(s) {
  return String(s || '').trim().replace(/\.$/, '');
}

function renderToast() {
  toastHost.replaceChildren();
  if (state.toastMsg) {
    toastHost.appendChild(h('div', { class: 'ph-toast' }, state.toastMsg));
  }
}

function showToast(msg) {
  state.toastMsg = msg;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    state.toastMsg = '';
    renderToast();
  }, 2600);
  renderToast();
}

sheetDialog.addEventListener('close', () => {
  sheetDialog.returnValue = '';
  state.sheetOpen = false;
  state.sheetBusy = false;
});

if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e, dlg) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  sheetDialog.addEventListener('pointerdown', (e) => {
    pressedOutside = sheetDialog.open && outside(e, sheetDialog);
  });
  sheetDialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && sheetDialog.open && outside(e, sheetDialog)) {
      sheetDialog.close();
    }
    pressedOutside = false;
  });
}

function openSheet(kind = 'staple', opts = {}) {
  state.sheetKind = kind;
  state.sheetBusy = false;
  if (kind === 'staple' && state.storeFilter && state.storeFilter !== 'All') {
    state.stapleForm.store = state.storeFilter;
  }
  if (opts.section) {
    state.placeForm.section = opts.section;
  }
  state.sheetOpen = true;
  renderSheetContent();
  if (!sheetDialog.open) {
    sheetDialog.showModal();
  }
  const firstInput = sheetDialog.querySelector('input[type="text"]');
  if (firstInput && typeof firstInput.focus === 'function') firstInput.focus();
}

function closeSheet() {
  state.sheetOpen = false;
  state.sheetBusy = false;
  if (sheetDialog.open) {
    sheetDialog.close();
  }
}

async function api(method, suffix = '', body = null) {
  const res = await fetch('/api/household/' + SHARE_TOKEN + suffix, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'omit',
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) throw new Error(json?.error?.message || json?.error || `Request failed (${res.status})`);
  return json;
}

async function load() {
  if (!SHARE_TOKEN) {
    state.loading = false;
    state.error = 'This link is incomplete. Ask for a fresh household link';
    render();
    return;
  }
  state.loading = true;
  state.error = '';
  try {
    state.data = await api('GET', '');
    document.title = state.data?.householdName || 'Home';
  } catch (err) {
    state.error = err?.message || 'This household link is no longer active';
  } finally {
    state.loading = false;
    render();
  }
}

async function toggleStaple(id, action = 'toggle', opts = {}) {
  if (state.busyIds.has(id)) return;
  state.busyIds.add(id);
  state.openMenuId = null;
  render();
  try {
    const payload = { action };
    if (opts.daysAgo != null) payload.daysAgo = opts.daysAgo;
    const res = await api('POST', '/staples/' + encodeURIComponent(id) + '/toggle', payload);
    state.data = res.household;
    if (opts.label) showToast(opts.label);
  } catch (err) {
    showToast(err?.message || 'Could not update item');
  } finally {
    state.busyIds.delete(id);
    render();
  }
}

async function submitQuickStaple(e) {
  e?.preventDefault();
  if (state.quickStapleBusy) return;
  const name = state.quickStaple.trim();
  if (!name) return;
  state.quickStapleBusy = true;
  render();
  try {
    const store = state.storeFilter && state.storeFilter !== 'All' ? state.storeFilter : 'Whole Foods';
    const res = await api('POST', '/staples', { name, store, status: 'need' });
    state.data = res.household;
    state.quickStaple = '';
    showToast(`Added ${name}`);
  } catch (err) {
    showToast(err?.message || 'Could not add item');
  } finally {
    state.quickStapleBusy = false;
    render();
  }
}

async function submitQuickMeal(e) {
  e?.preventDefault();
  if (state.quickMealBusy) return;
  const title = state.quickMeal.trim();
  if (!title) return;
  state.quickMealBusy = true;
  render();
  try {
    const res = await api('POST', '/items', { section: 'meals', title });
    state.data = res.household;
    state.quickMeal = '';
    showToast(`Saved ${title}`);
  } catch (err) {
    showToast(err?.message || 'Could not save dinner idea');
  } finally {
    state.quickMealBusy = false;
    render();
  }
}

async function submitSheet(e) {
  e?.preventDefault();
  if (state.sheetBusy) return;
  if (state.sheetKind === 'staple') {
    const name = state.stapleForm.name.trim();
    if (!name) return;
    state.sheetBusy = true;
    renderSheetContent();
    try {
      const res = await api('POST', '/staples', {
        name,
        store: state.stapleForm.store || 'Whole Foods',
        qty: state.stapleForm.qty.trim(),
        status: 'need',
      });
      state.data = res.household;
      state.stapleForm = { ...state.stapleForm, name: '', qty: '' };
      state.tab = 'groceries';
      closeSheet();
      render();
      showToast('Added to groceries');
    } catch (err) {
      state.sheetBusy = false;
      renderSheetContent();
      showToast(err?.message || 'Could not add item');
    }
    return;
  }
  const title = state.placeForm.title.trim();
  if (!title) return;
  state.sheetBusy = true;
  renderSheetContent();
  try {
    const section = state.placeForm.section || 'places';
    const res = await api('POST', '/items', {
      title,
      section,
      detail: state.placeForm.detail.trim(),
      phone: state.placeForm.phone.trim(),
    });
    state.data = res.household;
    state.placeForm = { ...state.placeForm, title: '', detail: '', phone: '' };
    state.tab = section === 'meals' ? 'groceries' : section === 'home' ? 'schedule' : 'places';
    closeSheet();
    render();
    showToast('Saved for both of you');
  } catch (err) {
    state.sheetBusy = false;
    renderSheetContent();
    showToast(err?.message || 'Could not save');
  }
}

async function markOrdered(store) {
  try {
    const res = await api('POST', '/staples/mark-ordered', { store: store || null });
    state.data = res.household;
    render();
    showToast(res.orderedCount ? `Marked ${res.orderedCount} ordered` : 'No items waiting');
  } catch (err) {
    showToast(err?.message || 'Could not mark ordered');
  }
}

async function toggleItemDone(item) {
  if (state.busyIds.has(item.id)) return;
  state.busyIds.add(item.id);
  render();
  try {
    const res = await api('POST', '/items/' + encodeURIComponent(item.id) + '/toggle', {
      status: item.status === 'done' ? 'open' : 'done',
    });
    state.data = res.household;
  } catch (err) {
    showToast(err?.message || 'Could not update');
  } finally {
    state.busyIds.delete(item.id);
    render();
  }
}

async function markCalendarAdded(item, added = true) {
  if (state.busyIds.has(item.id)) return;
  state.busyIds.add(item.id);
  state.openMenuId = null;
  render();
  try {
    const res = await api('POST', '/items/' + encodeURIComponent(item.id) + '/toggle', {
      calendarAdded: added,
    });
    state.data = res.household;
    showToast(added ? 'Marked on calendar' : 'Calendar button restored');
  } catch (err) {
    showToast(err?.message || 'Could not update calendar status');
  } finally {
    state.busyIds.delete(item.id);
    render();
  }
}

async function copyList(text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast('Grocery list copied');
  } catch {
    showToast('Copy failed');
  }
}

async function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image'));
      img.onload = () => {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.74));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

async function uploadFridge(file) {
  if (!file) return;
  state.fridgeBusy = true;
  render();
  try {
    const photoDataUrl = await compressImage(file);
    const res = await api('POST', '/fridge-audit', {
      photoDataUrl,
      note: state.fridgeNote.trim(),
    });
    state.data = res.household;
    state.fridgeNote = '';
    showToast('Fridge photo saved');
  } catch (err) {
    showToast(err?.message || 'Could not save photo');
  } finally {
    state.fridgeBusy = false;
    render();
  }
}

function fmtShortTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' at ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function renderGauge(s) {
  const need = s.bucket === 'need';
  const low = s.bucket === 'low' || s.predictedLow;
  const totalPips = 6;
  let filled = 5;
  let tone = 'is-ok';
  let label = 'Stocked';
  if (need) {
    filled = 1;
    tone = 'is-need';
    label = 'Out';
  } else if (low) {
    filled = 2;
    tone = 'is-low';
    label = s.daysUntilLow != null && s.daysUntilLow <= 0 ? 'Due' : 'Low';
  } else if (s.cadenceDays && s.daysUntilLow != null) {
    const ratio = Math.max(0.3, Math.min(1, s.daysUntilLow / Math.max(1, s.cadenceDays)));
    filled = Math.max(3, Math.min(totalPips, Math.round(ratio * totalPips)));
    tone = 'is-ok';
    label = `${s.daysUntilLow}d left`;
  }
  return h('div', { class: 'ph-gauge-block', title: label },
    h('div', { class: 'ph-gauge', 'aria-hidden': 'true' },
      Array.from({ length: totalPips }, (_, i) => h('span', { class: 'ph-pip' + (i < filled ? ' ' + tone : '') })),
    ),
    h('span', { class: 'ph-gauge-lbl ' + tone }, label),
  );
}

function renderStapleRow(s) {
  const isNeed = s.bucket === 'need';
  const isLow = s.bucket === 'low' || s.predictedLow;
  const busy = state.busyIds.has(s.id);
  const menuOpen = state.openMenuId === s.id;
  const storeLine = [s.qty, s.store].filter(Boolean).join(' · ');

  return h('li', { class: 'ph-row', 'data-staple-id': s.id },
    isNeed
      ? h('button', {
          type: 'button',
          class: 'ph-check-hit',
          disabled: busy,
          'aria-label': `Mark ${s.name} bought today`,
          title: 'Mark bought today',
          onclick: () => toggleStaple(s.id, 'stocked', { daysAgo: 0, label: 'Marked bought today' }),
        }, h('span', { class: 'ph-check-circle' }))
      : h('button', {
          type: 'button',
          class: 'ph-check-hit is-add-btn' + (isLow ? ' is-low-hint' : ''),
          disabled: busy,
          'aria-label': `Add ${s.name} to order`,
          title: 'Add to order',
          onclick: () => toggleStaple(s.id, 'need', { label: 'Added to order' }),
        }, h('span', { class: 'ph-check-circle' }, icon('plus', 'is-sm'))),
    h('div', { class: 'ph-row-main' },
      h('p', { class: 'ph-row-title' }, s.name),
      h('div', { class: 'ph-meta-stack' },
        h('span', null, storeLine),
        s.cadenceHint ? h('span', { class: isLow && !isNeed ? 'ph-meta-low' : null }, s.cadenceHint) : null,
      ),
    ),
    h('div', { class: 'ph-row-trail' },
      h('div', { class: 'ph-gauge-wrap' },
        renderGauge(s),
        s.store === 'Whole Foods' && s.wholeFoodsUrl
          ? h('a', {
              class: 'ph-row-link is-quiet is-icon-box',
              href: s.wholeFoodsUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
              'aria-label': `Find ${s.name} on Whole Foods`,
              title: 'Find on Whole Foods',
            }, icon('external', 'is-sm'))
          : h('span', { class: 'ph-ext-spacer', 'aria-hidden': 'true' }),
        h('button', {
          type: 'button',
          class: 'ph-more-btn',
          'aria-label': `Options for ${s.name}`,
          'aria-expanded': String(menuOpen),
          onclick: () => { state.openMenuId = menuOpen ? null : s.id; render(); },
        }, icon('more')),
      ),
    ),
    menuOpen ? h('div', { class: 'ph-row-menu' },
      h('button', {
        type: 'button',
        class: 'ph-text-act is-muted',
        onclick: () => toggleStaple(s.id, 'stocked', { daysAgo: 0, label: `${s.name} marked bought today` }),
      }, 'Bought today'),
      h('button', {
        type: 'button',
        class: 'ph-text-act is-muted',
        onclick: () => toggleStaple(s.id, 'stocked', { daysAgo: 3, label: `${s.name} marked bought 3d ago` }),
      }, 'Bought 3d ago'),
      h('button', {
        type: 'button',
        class: 'ph-text-act is-muted',
        onclick: () => toggleStaple(s.id, 'stocked', { daysAgo: 7, label: `${s.name} marked bought last week` }),
      }, 'Bought last week'),
      !isNeed ? h('button', {
        type: 'button',
        class: 'ph-text-act is-muted',
        onclick: () => toggleStaple(s.id, 'need', { label: `${s.name} added to order` }),
      }, 'Need now') : null,
    ) : null,
  );
}

function renderItemRow(item) {
  const done = item.status === 'done';
  const busy = state.busyIds.has(item.id);
  const isPlace = item.section === 'places';
  const isCalendarAdded = Boolean(item.calendarAddedAt);
  const menuOpen = state.openMenuId === item.id;

  const metaParts = [];
  if (item.dueLabel) metaParts.push(h('span', null, item.dueLabel));
  if (isCalendarAdded && item.calendarUrl) {
    if (metaParts.length) metaParts.push(h('span', { class: 'ph-meta-sep', 'aria-hidden': 'true' }, '·'));
    metaParts.push(h('span', { class: 'ph-meta-cal' }, 'On calendar'));
  }

  let trail = null;
  if (item.telHref) {
    trail = h('a', { class: 'ph-row-chip is-call', href: item.telHref }, icon('phone', 'is-sm'), item.phone);
  } else if (item.calendarUrl && !isCalendarAdded) {
    trail = h('a', {
      class: 'ph-row-chip',
      href: item.calendarUrl,
      target: '_blank',
      rel: 'noopener noreferrer',
      onclick: () => { void markCalendarAdded(item, true); },
    }, icon('calendar', 'is-sm'), 'Add to calendar');
  } else if (item.url) {
    trail = h('a', {
      class: 'ph-row-link is-quiet',
      href: item.url,
      target: '_blank',
      rel: 'noopener noreferrer',
    }, icon('external', 'is-sm'), 'Open');
  }

  const leftControl = isPlace
    ? h('span', { class: 'ph-place-mark', 'aria-hidden': 'true' }, icon('pin', 'is-sm'))
    : h('button', {
        type: 'button',
        class: 'ph-check-hit' + (done ? ' is-checked' : ''),
        disabled: busy,
        'aria-label': done ? `Mark ${item.title} open` : `Mark ${item.title} done`,
        onclick: () => toggleItemDone(item),
      }, h('span', { class: 'ph-check-circle' }, done ? icon('check', 'is-sm') : null));

  return h('li', { class: 'ph-row' + (done ? ' is-done' : ''), 'data-item-id': item.id },
    leftControl,
    h('div', { class: 'ph-row-main' },
      metaParts.length ? h('div', { class: 'ph-row-meta' }, metaParts) : null,
      h('p', { class: 'ph-row-title' }, item.title),
      item.detail ? h('p', { class: 'ph-row-note' }, cleanNote(item.detail)) : null,
    ),
    (trail || (item.calendarUrl && isCalendarAdded))
      ? h('div', { class: 'ph-row-inline-acts' },
          trail,
          item.calendarUrl && isCalendarAdded
            ? h('button', {
                type: 'button',
                class: 'ph-more-btn',
                'aria-label': `Calendar options for ${item.title}`,
                'aria-expanded': String(menuOpen),
                onclick: () => { state.openMenuId = menuOpen ? null : item.id; render(); },
              }, icon('more'))
            : null,
        )
      : h('div'),
    menuOpen && item.calendarUrl && isCalendarAdded ? h('div', { class: 'ph-row-menu' },
      h('a', { class: 'ph-text-act is-muted', href: item.calendarUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Re-open calendar'),
      h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => markCalendarAdded(item, false) }, 'Not on calendar'),
    ) : null,
  );
}

function itemsIn(data, sections) {
  const set = new Set(sections);
  return (data.items || []).filter((i) => set.has(i.section));
}

function renderGroceriesTab(data) {
  const staples = data.staples || [];
  const meals = itemsIn(data, ['meals']);
  const cart = data.cartSummary || {};
  const needCount = cart.needCount || 0;
  const lowCount = cart.lowCount || 0;
  const stockedTotal = staples.filter((s) => s.bucket === 'stocked').length;

  const storesUsed = ['All', ...Array.from(new Set(staples.map((s) => s.store).filter(Boolean)))];
  const filtered = state.storeFilter === 'All' ? staples : staples.filter((s) => s.store === state.storeFilter);
  const needNow = filtered.filter((s) => s.bucket === 'need');
  const predictedLow = filtered.filter((s) => s.bucket === 'low');
  const stocked = filtered.filter((s) => s.bucket === 'stocked');

  const previewNames = staples.filter((s) => s.bucket === 'need').slice(0, 3).map((s) => s.name).join(', ');
  const needSubLine = `${previewNames}${needCount > 3 ? ` + ${needCount - 3} more` : ''}${lowCount ? ` · ${lowCount} running low` : ''}`;
  const calmSubLine = [
    stockedTotal ? `${stockedTotal} stocked` : '',
    lowCount ? `${lowCount} running low` : '',
  ].filter(Boolean).join(' · ') || 'Add groceries below as you run low';

  const fc = data.fridgeAudit;
  const fileId = 'ph-partner-fridge-file';
  const fridgeBtn = h('button', {
    type: 'button',
    class: 'ph-text-act is-muted',
    'aria-expanded': String(state.photoOpen),
    onclick: () => { state.photoOpen = !state.photoOpen; render(); },
  }, icon('camera', 'is-sm'), fc?.photoDataUrl ? 'Fridge photo' : 'Scan fridge');

  const photoPanel = state.photoOpen ? h('div', { class: 'ph-photo-panel' },
    fc?.photoDataUrl ? h('img', { class: 'ph-photo-img', src: fc.photoDataUrl, alt: 'Fridge check photo' }) : null,
    fc?.note ? h('p', { class: 'ph-row-note' }, cleanNote(fc.note)) : null,
    fc?.at ? h('span', { class: 'ph-sec-meta' }, 'Saved ' + fmtShortTime(fc.at)) : null,
    h('input', {
      class: 'ph-input',
      type: 'text',
      name: 'fridgeNote',
      'aria-label': 'Fridge check note',
      placeholder: 'Note (e.g. out of berries)',
      enterkeyhint: 'done',
      value: state.fridgeNote,
      oninput: (e) => { state.fridgeNote = e.target.value; },
    }),
    h('div', { class: 'ph-hero-acts' },
      h('input', {
        id: fileId,
        class: 'ph-file-hidden',
        type: 'file',
        accept: 'image/*',
        onchange: (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void uploadFridge(f);
        },
      }),
      h('label', { class: 'ph-btn-quiet', for: fileId }, icon('camera'), state.fridgeBusy ? 'Saving…' : fc?.photoDataUrl ? 'Replace photo' : 'Upload fridge photo'),
    ),
  ) : null;

  const foodHero = needCount > 0
    ? h('div', { class: 'ph-hero-obj' },
        h('div', { class: 'ph-hero-top' },
          h('div', null,
            h('div', { class: 'ph-hero-num-row' },
              h('span', { class: 'ph-hero-num is-accent' }, String(needCount)),
              h('span', { class: 'ph-hero-label' }, needCount === 1 ? 'item for Whole Foods' : 'ready for Whole Foods'),
            ),
            h('p', { class: 'ph-hero-sub' }, needSubLine),
          ),
        ),
        h('div', { class: 'ph-hero-acts' },
          h('a', {
            class: 'ph-btn-primary',
            href: cart.wholeFoodsOrderUrl || WHOLE_FOODS_URL,
            target: '_blank',
            rel: 'noopener noreferrer',
          }, icon('cart'), 'Open Whole Foods'),
          h('div', { class: 'ph-hero-sec-acts' },
            h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => copyList(cart.checklistText) }, 'Copy list'),
            h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: () => markOrdered(null) }, 'Mark ordered'),
          ),
        ),
      )
    : h('div', { class: 'ph-hero-obj is-compact' },
        h('div', { class: 'ph-hero-top' },
          h('div', null,
            h('div', { class: 'ph-hero-num-row' },
              h('span', { class: 'ph-hero-label' }, 'Pantry stocked'),
            ),
            h('p', { class: 'ph-hero-sub' }, calmSubLine),
          ),
          h('a', {
            class: 'ph-btn-quiet',
            href: cart.wholeFoodsOrderUrl || WHOLE_FOODS_URL,
            target: '_blank',
            rel: 'noopener noreferrer',
          }, icon('cart', 'is-sm'), 'Open Whole Foods'),
        ),
      );

  return h('div', { class: 'ph-grid' },
    h('div', { class: 'ph-col' },
      foodHero,
      storesUsed.length > 2 ? h('div', { class: 'ph-filter-bar', role: 'tablist', 'aria-label': 'Store filter' },
        storesUsed.map((store) => h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': String(state.storeFilter === store),
          class: 'ph-filter-btn' + (state.storeFilter === store ? ' is-active' : ''),
          onclick: () => { state.storeFilter = store; render(); },
        }, store)),
      ) : null,
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Need now'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            'aria-label': 'Details for new grocery item',
            onclick: () => openSheet('staple'),
          }, '+ Details'),
        ),
        h('form', { class: 'ph-quick-add', onsubmit: submitQuickStaple },
          h('input', {
            class: 'ph-quick-input',
            type: 'text',
            name: 'quickStaple',
            'aria-label': 'Add a grocery item',
            placeholder: 'Add grocery (limes, oat milk…)',
            enterkeyhint: 'done',
            autocomplete: 'off',
            value: state.quickStaple,
            oninput: (e) => { state.quickStaple = e.target.value; },
          }),
          h('button', {
            type: 'submit',
            class: 'ph-quick-btn',
            disabled: state.quickStapleBusy,
          }, state.quickStapleBusy ? 'Adding…' : 'Add'),
        ),
        needNow.length ? h('ul', { class: 'ph-list' }, needNow.map(renderStapleRow)) : null,
      ),
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Meal plan & recipes'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            'aria-label': 'Details for new meal or recipe',
            onclick: () => openSheet('place', { section: 'meals' }),
          }, '+ Details'),
        ),
        h('form', { class: 'ph-quick-add', onsubmit: submitQuickMeal },
          h('input', {
            class: 'ph-quick-input',
            type: 'text',
            name: 'quickMeal',
            'aria-label': 'Add a dinner idea or recipe',
            placeholder: 'Drop a dinner idea…',
            enterkeyhint: 'done',
            autocomplete: 'off',
            value: state.quickMeal,
            oninput: (e) => { state.quickMeal = e.target.value; },
          }),
          h('button', {
            type: 'submit',
            class: 'ph-quick-btn',
            disabled: state.quickMealBusy,
          }, state.quickMealBusy ? 'Adding…' : 'Add'),
        ),
        meals.length ? h('ul', { class: 'ph-list' }, meals.map(renderItemRow)) : null,
      ),
    ),
    h('div', { class: 'ph-col' },
      predictedLow.length
        ? h('section', { class: 'ph-section' },
            h('div', { class: 'ph-sec-head' },
              h('h2', { class: 'ph-sec-label' }, 'Running low soon'),
              fridgeBtn,
            ),
            photoPanel,
            h('ul', { class: 'ph-list' }, predictedLow.map(renderStapleRow)),
          )
        : h('section', { class: 'ph-section' },
            h('div', { class: 'ph-quiet-bar' },
              h('span', { class: 'ph-quiet-bar-text' },
                h('b', null, 'Running low'),
                ' · All other staples stocked 4+ days',
              ),
              fridgeBtn,
            ),
            photoPanel,
          ),
      stocked.length ? h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Stocked at home'),
          h('span', { class: 'ph-sec-meta' }, String(stocked.length)),
        ),
        h('ul', { class: 'ph-list' }, stocked.map(renderStapleRow)),
      ) : null,
    ),
  );
}

function renderScheduleTab(data) {
  const schedule = itemsIn(data, ['schedule']);
  const home = itemsIn(data, ['focus', 'home']);

  return h('div', { class: 'ph-grid' },
    h('div', { class: 'ph-col' },
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Upcoming schedule'),
          h('span', { class: 'ph-sec-meta' }, 'Adds to Google Calendar'),
        ),
        schedule.length
          ? h('ul', { class: 'ph-list' }, schedule.map(renderItemRow))
          : h('div', { class: 'ph-quiet-bar' },
              h('span', { class: 'ph-quiet-bar-text' }, 'Schedule · No shared events lined up yet'),
            ),
      ),
    ),
    h('div', { class: 'ph-col' },
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'House list'),
          h('span', { class: 'ph-sec-meta' }, String(home.length)),
        ),
        home.length
          ? h('ul', { class: 'ph-list' }, home.map(renderItemRow))
          : h('div', { class: 'ph-quiet-bar' },
              h('span', { class: 'ph-quiet-bar-text' }, 'House list · All caught up at home'),
            ),
      ),
    ),
  );
}

function renderPlacesTab(data) {
  const sports = itemsIn(data, ['sports']);
  const places = itemsIn(data, ['places']);

  return h('div', { class: 'ph-grid' },
    h('div', { class: 'ph-col' },
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Calls to make'),
          h('span', { class: 'ph-sec-meta' }, String(sports.length)),
        ),
        sports.length
          ? h('ul', { class: 'ph-list' }, sports.map(renderItemRow))
          : h('div', { class: 'ph-quiet-bar' },
              h('span', { class: 'ph-quiet-bar-text' }, 'Calls · No calls added yet'),
            ),
      ),
    ),
    h('div', { class: 'ph-col' },
      h('section', { class: 'ph-section' },
        h('div', { class: 'ph-sec-head' },
          h('h2', { class: 'ph-sec-label' }, 'Saved places'),
          h('button', {
            type: 'button',
            class: 'ph-text-act is-muted',
            onclick: () => openSheet('place', { section: 'places' }),
          }, '+ Add place'),
        ),
        places.length
          ? h('ul', { class: 'ph-list' }, places.map(renderItemRow))
          : h('div', { class: 'ph-quiet-bar' },
              h('span', { class: 'ph-quiet-bar-text' }, 'Saved places · Drop restaurants or trip ideas anytime'),
            ),
      ),
    ),
  );
}

function renderSheetContent() {
  const isStaple = state.sheetKind === 'staple';
  sheetDialog.replaceChildren(
    h('form', { class: 'ph-dialog-form', onsubmit: submitSheet },
      h('div', { class: 'ph-grabber', 'aria-hidden': 'true' }),
      h('div', { class: 'ph-drawer-head' },
        h('h1', { id: 'ph-sheet-title', class: 'ph-drawer-title' }, isStaple ? 'Add grocery' : 'Add meal or place'),
        h('button', {
          type: 'button',
          class: 'ph-text-act is-muted',
          onclick: closeSheet,
        }, 'Close'),
      ),
      h('div', { class: 'ph-kind-seg', role: 'tablist', 'aria-label': 'Item type' },
        h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': String(isStaple),
          class: 'ph-kind-btn' + (isStaple ? ' is-active' : ''),
          onclick: () => { state.sheetKind = 'staple'; renderSheetContent(); },
        }, 'Grocery item'),
        h('button', {
          type: 'button',
          role: 'tab',
          'aria-selected': String(!isStaple),
          class: 'ph-kind-btn' + (!isStaple ? ' is-active' : ''),
          onclick: () => { state.sheetKind = 'place'; renderSheetContent(); },
        }, 'Place or note'),
      ),
      isStaple
        ? h('div', { class: 'ph-fields' },
            h('input', {
              class: 'ph-input is-wide',
              type: 'text',
              name: 'stapleName',
              'aria-label': 'Grocery item name',
              placeholder: 'Limes, oat milk, paper towels',
              required: true,
              autofocus: true,
              enterkeyhint: 'next',
              value: state.stapleForm.name,
              oninput: (e) => { state.stapleForm.name = e.target.value; },
            }),
            selectField({
              name: 'stapleStore',
              value: state.stapleForm.store,
              'aria-label': 'Store',
              onchange: (e) => { state.stapleForm.store = e.target.value; },
            }, DEFAULT_STORES.map((s) => h('option', { value: s }, s))),
            h('input', {
              class: 'ph-input',
              type: 'text',
              name: 'stapleQty',
              'aria-label': 'Amount (optional)',
              placeholder: 'Amount (optional)',
              enterkeyhint: 'done',
              value: state.stapleForm.qty,
              oninput: (e) => { state.stapleForm.qty = e.target.value; },
            }),
          )
        : h('div', { class: 'ph-fields' },
            h('input', {
              class: 'ph-input is-wide',
              type: 'text',
              name: 'placeTitle',
              'aria-label': 'Title',
              placeholder: 'Restaurant, meal, or trip idea',
              required: true,
              autofocus: true,
              enterkeyhint: 'next',
              value: state.placeForm.title,
              oninput: (e) => { state.placeForm.title = e.target.value; },
            }),
            selectField({
              name: 'placeSection',
              value: state.placeForm.section,
              'aria-label': 'Category',
              onchange: (e) => { state.placeForm.section = e.target.value; },
            }, [
              h('option', { value: 'meals' }, 'Meal or recipe'),
              h('option', { value: 'places' }, 'Saved place'),
              h('option', { value: 'sports' }, 'Calls to make'),
              h('option', { value: 'home' }, 'House note'),
            ]),
            h('input', {
              class: 'ph-input',
              type: 'tel',
              name: 'placePhone',
              autocomplete: 'tel',
              'aria-label': 'Phone (optional)',
              placeholder: 'Phone (optional)',
              enterkeyhint: 'next',
              value: state.placeForm.phone,
              oninput: (e) => { state.placeForm.phone = e.target.value; },
            }),
            h('input', {
              class: 'ph-input is-wide',
              type: 'text',
              name: 'placeDetail',
              'aria-label': 'Short note (optional)',
              placeholder: 'Short note (optional)',
              enterkeyhint: 'done',
              value: state.placeForm.detail,
              oninput: (e) => { state.placeForm.detail = e.target.value; },
            }),
          ),
      h('div', { class: 'ph-drawer-foot' },
        h('button', { type: 'button', class: 'ph-text-act is-muted', onclick: closeSheet }, 'Cancel'),
        h('button', {
          type: 'submit',
          class: 'ph-btn-primary',
          disabled: state.sheetBusy,
        }, state.sheetBusy ? 'Saving…' : isStaple ? 'Add to list' : 'Save'),
      ),
    ),
  );
}

function render() {
  root.replaceChildren();
  const data = state.data;
  const needCount = data?.cartSummary?.needCount || 0;
  const lowCount = data?.cartSummary?.lowCount || 0;
  const schedCount = data?.summary?.scheduleCount || 0;

  const subParts = ['Synced'];
  if (needCount) subParts.push(`${needCount} to order`);
  else subParts.push('Pantry stocked');
  if (lowCount) subParts.push(`${lowCount} low`);
  if (schedCount) subParts.push(`${schedCount} upcoming`);

  const navItems = [
    { id: 'groceries', label: 'Food', ico: 'cart', pip: needCount },
    { id: 'schedule', label: 'Schedule', ico: 'calendar', pip: 0 },
    { id: 'places', label: 'Places', ico: 'pin', pip: 0 },
  ];

  root.appendChild(
    h('div', null,
      h('header', { class: 'ph-stage' },
        h('div', { class: 'ph-stage-inner' },
          h('div', { class: 'ph-stage-copy' },
            h('h1', { class: 'ph-stage-title' }, data?.householdName || 'Home'),
            h('p', { class: 'ph-stage-sub' },
              h('span', { class: 'ph-stage-dot', 'aria-hidden': 'true' }),
              h('span', null, subParts.join(' · ')),
            ),
          ),
          h('div', { class: 'ph-stage-right' },
            h('nav', { class: 'ph-stage-nav', role: 'tablist', 'aria-label': 'Household views' },
              navItems.map((n) => h('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': String(state.tab === n.id),
                class: 'ph-stage-nav-btn' + (state.tab === n.id ? ' is-active' : ''),
                onclick: () => { state.tab = n.id; render(); },
              }, n.label)),
            ),
            h('button', {
              type: 'button',
              class: 'ph-stage-add',
              'aria-label': 'Add item',
              onclick: () => openSheet(state.tab === 'places' ? 'place' : 'staple'),
            }, icon('plus', 'is-lg')),
          ),
        ),
      ),
      h('main', { class: 'ph-sheet-arch' },
        h('div', { class: 'ph-sheet-inner' },
          state.loading
            ? h('p', { class: 'ph-empty-line' }, 'Loading…')
            : state.error
              ? h('p', { class: 'ph-empty-line' }, state.error)
              : state.tab === 'schedule'
                ? renderScheduleTab(data)
                : state.tab === 'places'
                  ? renderPlacesTab(data)
                  : renderGroceriesTab(data),
        ),
      ),
      !state.error ? h('div', { class: 'ph-dock-shell' },
        h('nav', { class: 'ph-dock', role: 'tablist', 'aria-label': 'Household sections' },
          navItems.map((n) => h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(state.tab === n.id),
            class: 'ph-dock-btn' + (state.tab === n.id ? ' is-active' : ''),
            onclick: () => { state.tab = n.id; render(); },
          },
            h('span', { class: 'ph-dock-ico-wrap' },
              icon(n.ico, 'is-lg'),
              n.pip > 0 ? h('span', { class: 'ph-dock-pip' }, String(n.pip)) : null,
            ),
            h('span', null, n.label),
          )),
        ),
      ) : null,
    ),
  );
  renderToast();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !state.sheetOpen && !state.photoOpen && !state.loading) {
    void load();
  }
});

void load();
