const WORD = { name: 'Name', job: 'Title', model: 'Model', effort: 'Effort', backupModel: 'Backup model', backupEffort: 'Backup effort' };
const MODEL_FIELDS = ['model', 'effort', 'backupModel', 'backupEffort'];

export function createSeatProfilePanel({ h, api, path, changed, newKey, savedSeat, timeOf, archive = null }) {
  const views = new Map();
  const view = (id) => {
    let v = views.get(id);
    if (!v) views.set(id, (v = { data: null, loading: false, loadError: '', error: '', saving: null, sending: {}, drafts: {}, readAt: 0, stamp: null }));
    return v;
  };

  async function load(id) {
    const v = view(id);
    if (v.loading) return;
    v.loading = true;
    try {
      const r = await api('GET', path(id));
      v.data = r.profile; v.loadError = ''; v.readAt = Date.now();
    } catch (e) {
      v.loadError = e.message;
    } finally {
      v.loading = false;
      changed();
    }
  }

  async function save(id, field, value, was) {
    const v = view(id);
    if (v.saving || v.sending[field] === value) return;
    v.saving = field; v.sending[field] = value; v.error = '';
    changed();
    try {
      const r = await api('POST', path(id), { clientId: newKey(), field, value, was });
      v.data = r.profile; v.readAt = Date.now();
      delete v.drafts[field];
      if (!MODEL_FIELDS.includes(field) && !r.unchanged) await savedSeat();
    } catch (e) {
      v.error = e.message;
      if (e.code === 'PROFILE_CHANGED') void load(id);
    } finally {
      v.saving = null; delete v.sending[field];
      changed();
    }
  }

  function textField(seat, v, d, key, max) {
    const id = 'seat-profile-' + key + '-' + seat.id;
    const saved = d ? d.seat[key] : seat[key];
    const commit = (input) => {
      const text = input.value;
      if (!d || text === saved) { delete v.drafts[key]; return; }
      void save(seat.id, key, text, saved);
    };
    return h('div', { class: 'seat-profile-row' },
      h('label', { for: id }, WORD[key]),
      h('input', {
        id, type: 'text', class: 'seat-profile-input', maxlength: max, autocomplete: 'off', spellcheck: key === 'job' ? 'true' : 'false',
        value: Object.hasOwn(v.drafts, key) ? v.drafts[key] : saved,
        disabled: !d, 'aria-busy': v.saving === key ? 'true' : null,
        oninput: (e) => { v.drafts[key] = e.target.value; },
        onchange: (e) => { const input = e.target; queueMicrotask(() => { if (input.isConnected) commit(input); }); },
        onkeydown: (e) => {
          if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); commit(e.target); }
          if (e.key === 'Escape' && Object.hasOwn(v.drafts, key) && !e.isComposing) { e.preventDefault(); delete v.drafts[key]; e.target.value = saved; v.error = ''; changed(); }
        },
      }));
  }

  function modelRow(seat, v, d) {
    if (!d) return h('div', { class: 'seat-profile-row' }, h('span', { class: 'seat-profile-label' }, 'Model'), h('p', { class: 'seat-profile-note' }, v.loadError ? null : 'Checking…'));
    const m = d.model, name = d.seat.name;
    if (m.kind === 'none') return null;
    const id = 'seat-profile-model-' + seat.id;
    if (m.kind === 'claude-app') {
      const running = m.running ? 'Running ' + ((m.options.find((o) => o.id === m.running.model) || {}).label || m.running.model || '') + (m.running.effort ? ' · ' + (((m.efforts || []).find((e) => e.id === m.running.effort) || {}).label || m.running.effort) : '') : 'Chosen in the Claude app';
      return [
        h('div', { class: 'seat-profile-row' }, h('span', { class: 'seat-profile-label' }, 'Model'), h('p', { class: 'seat-profile-fixed' }, running)),
        h('div', { class: 'seat-profile-row' },
          h('label', { for: id }, 'Set model'),
          h('select', {
            id, class: 'seat-profile-select', value: (m.running && m.running.model) || '', disabled: !m.options.length || v.saving === 'model', 'aria-busy': v.saving === 'model' ? 'true' : null,
            onchange: (e) => void save(seat.id, 'model', e.target.value || null, m.running ? m.running.model : null),
          }, [...(!m.running || !m.running.model ? [h('option', { value: '', disabled: true }, 'Chosen in the Claude app')] : []), ...m.options.map((o) => h('option', { value: o.id }, o.label))])),
        pick(seat, v, 'effort', m.running ? m.running.effort : null, [h('option', { value: '', disabled: true }, 'Set in the Claude app'), ...(m.efforts || []).map((e) => h('option', { value: e.id }, e.label))]),
      ];
    }
    const options = [
      !m.chosen && !m.canUnset ? h('option', { value: '', disabled: true }, m.unchanged) : null,
      m.canUnset ? h('option', { value: '' }, m.unchanged) : null,
      ...m.options.map((o) => h('option', { value: o.id }, o.label)),
    ];
    const used = m.kind === 'gpt' && m.chosen ? (m.usedAt ? 'In use since ' + timeOf(m.usedAt) + '.' : 'Not used yet.') : null;
    const waiting = m.chosen && !m.usedAt && m.kind !== 'gpt' ? h('span', { class: 'seat-profile-used', 'data-used': 'no' }, ' Waiting') : m.chosen && m.usedAt && m.kind !== 'gpt' ? h('span', { class: 'seat-profile-used', 'data-used': 'yes' }, ' In use since ' + timeOf(m.usedAt) + '.') : null;
    return h('div', { class: 'seat-profile-row' },
      h('label', { for: id }, 'Model'),
      h('select', {
        id, class: 'seat-profile-select', value: m.chosen || '', disabled: !m.options.length || v.saving === 'model', 'aria-busy': v.saving === 'model' ? 'true' : null,
        'aria-describedby': id + '-when',
        onchange: (e) => void save(seat.id, 'model', e.target.value || null, m.chosen),
      }, options),
      h('p', { class: 'seat-profile-note', id: id + '-when' },
        m.listError ? m.listError + '.' : m.kind === 'gpt' ? 'From ' + name + '’s next turn. A turn already running keeps its model.' : m.kind === 'claude-cli' ? 'From ' + name + '’s next job on the seat runner.' : 'From ' + name + '’s next job.',
        used ? h('span', { class: 'seat-profile-used', 'data-used': m.usedAt ? 'yes' : 'no' }, ' ' + used) : null, waiting));
  }

  function effortRow(seat, v, d) {
    const m = d.model;
    if (m.kind !== 'claude-cli' && m.kind !== 'customcli') return null;
    const list = m.efforts || [];
    return pick(seat, v, 'effort', m.effort, [h('option', { value: '' }, m.kind === 'claude-cli' ? 'Not set here' : 'Model default'), ...list.map((e) => h('option', { value: e.id }, e.label)), m.effort && !list.some((e) => e.id === m.effort) ? h('option', { value: m.effort, disabled: true }, m.effort) : null]);
  }

  function pick(seat, v, field, value, options, { disabled = false, note = null } = {}) {
    const id = 'seat-profile-' + field + '-' + seat.id;
    return h('div', { class: 'seat-profile-row', 'data-field': field },
      h('label', { for: id }, WORD[field]),
      h('select', {
        id, class: 'seat-profile-select', value: value || '', disabled: disabled || !!v.saving, 'aria-busy': v.saving === field ? 'true' : null,
        'aria-describedby': note ? id + '-note' : null,
        onchange: (e) => void save(seat.id, field, e.target.value || null, value || null),
      }, options),
      note ? h('p', { class: 'seat-profile-note', id: id + '-note' }, note) : null);
  }
  const labelOf = (m, id) => ((m.options.find((o) => o.id === id) || {}).label || id);
  const effortsOf = (m, id) => (m.options.find((o) => o.id === id) || {});
  const effortWord = (m, model, e) => ((effortsOf(m, model).efforts || []).find((x) => x.id === e) || {}).label || e;
  function effortOptions(m, model, value) {
    const o = effortsOf(m, model), list = o.efforts || [];
    const def = o.defaultEffort ? (list.find((x) => x.id === o.defaultEffort) || {}).label || o.defaultEffort : null;
    return [h('option', { value: '' }, 'Model default' + (def ? ' (' + def + ')' : '')),
      ...list.map((x) => h('option', { value: x.id }, x.label)),
      value && !list.some((x) => x.id === value) ? h('option', { value, disabled: true }, value) : null];
  }
  function gptRows(seat, v, d) {
    const m = d.model, name = d.seat.name;
    if (m.kind !== 'gpt' || !m.options.length) return null;
    const b = m.backupUse;
    const last = b && m.lastOnBackup
      ? (b.outcome === 'answered' ? 'The last turn was answered by the backup, ' : 'The last turn started on the backup, ') + labelOf(m, b.model) + (b.effort ? ' (' + effortWord(m, b.model, b.effort) + ')' : '') + ', ' + timeOf(b.at) + '.'
      : b ? 'The backup last ' + (b.outcome === 'answered' ? 'answered' : 'ran') + ' ' + timeOf(b.at) + ' (' + labelOf(m, b.model) + '); turns since are on ' + name + '’s model.' : null;
    return [
      pick(seat, v, 'effort', m.effort, effortOptions(m, m.chosen, m.effort), { disabled: !m.chosen }),
      pick(seat, v, 'backupModel', m.backupModel, [h('option', { value: '' }, 'None'), ...m.options.map((o) => h('option', { value: o.id }, o.label))]),
      m.backupModel ? pick(seat, v, 'backupEffort', m.backupEffort, effortOptions(m, m.backupModel, m.backupEffort)) : null,
      last ? h('p', { class: 'seat-profile-note seat-profile-backup-used', role: 'status', 'data-on-backup': m.lastOnBackup ? 'yes' : 'no' }, last) : null,
    ];
  }

  function lastChange(d) {
    const c = d && d.changes[0];
    if (!c) return null;
    const by = c.by === 'owner' ? ' by you' : '';
    const m = d.model;
    const flatEffort = (e) => ((m.efforts || []).find((x) => x.id === e) || {}).label || e;
    const what = c.field === 'name' ? 'Renamed from ' + c.before + by
      : c.field === 'job' ? 'Title changed' + by
      : c.field === 'effort' ? (c.after ? 'Effort set to ' + (m.kind === 'gpt' ? effortWord(m, m.chosen, c.after) : flatEffort(c.after)) : 'Effort back to the model default') + by
      : c.field === 'backupModel' ? (c.after ? 'Backup model set to ' + labelOf(m, c.after) : 'Backup model removed') + by
      : c.field === 'backupEffort' ? (c.after ? 'Backup effort set to ' + effortWord(m, m.backupModel, c.after) : 'Backup effort back to the model default') + by
      : c.after ? 'Model set to ' + ((d.model.options.find((o) => o.id === c.after) || {}).label || c.after) + by
      : 'Model back to the runner default' + by;
    return what + ', ' + timeOf(c.at) + '.';
  }

  function archiveRow(seat, v) {
    if (!archive || seat.enabled === false) return null;
    return h('div', { class: 'seat-profile-row seat-profile-archive' },
      h('button', {
        type: 'button', id: 'seat-profile-archive-' + seat.id, class: 'btn danger seat-profile-archive-btn',
        disabled: v.archiving ? true : null, 'aria-busy': v.archiving ? 'true' : null,
        onclick: async () => {
          if (!v.confirmArchive) { v.confirmArchive = true; changed(); return; }
          v.archiving = true; v.error = ''; changed();
          try { await archive(seat); } catch (e) { v.error = e.message; } finally { v.archiving = false; v.confirmArchive = false; changed(); }
        },
      }, v.confirmArchive ? 'Archive ' + seat.name + '? Tap again' : 'Archive ' + seat.name));
  }

  function render(seat, { mine = null, connection = null } = {}) {
    const v = view(seat.id);
    if (!v.loading && !v.loadError && (!v.data || v.stamp !== seat.updatedAt)) { v.stamp = seat.updatedAt; void load(seat.id); }
    const d = v.data && v.data.seat.id === seat.id ? v.data : null;
    const node = h('div', { class: 'seat-profile', 'data-seat-profile': seat.id },
      mine ? h('p', { class: 'seat-profile-note' }, mine) : null,
      textField(seat, v, d, 'name', 40),
      textField(seat, v, d, 'job', 80),
      modelRow(seat, v, d),
      d ? effortRow(seat, v, d) : null,
      d ? gptRows(seat, v, d) : null,
      connection || null,
      v.loadError ? h('p', { class: 'seat-profile-error', role: 'alert' }, v.loadError, ' ', h('button', { type: 'button', class: 'btn quiet seat-profile-retry', onclick: () => { v.loadError = ''; void load(seat.id); } }, 'Try again')) : null,
      v.error ? h('p', { class: 'seat-profile-error', role: 'alert' }, v.error) : null,
      h('p', { class: 'seat-profile-note seat-profile-last', role: 'status' }, lastChange(d)));
    queueMicrotask(() => {
      const box = node.closest('details');
      if (box && !box.__seatProfile) {
        box.__seatProfile = true;
        box.addEventListener('toggle', () => { if (!box.open && v.confirmArchive) { v.confirmArchive = false; changed(); } if (box.open && Date.now() - v.readAt > 10000) void load(seat.id); });
      }
    });
    return node;
  }

  return { render, archiveButton: (seat) => archiveRow(seat, view(seat.id)), forget() { views.clear(); } };
}
