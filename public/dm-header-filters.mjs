
const SVG_NS = 'http://www.w3.org/2000/svg';
const FILTER_KEYS = Object.freeze(['thoughts', 'office', 'steps']);
const ZERO_FIELD_SEQ = Object.freeze({ thoughts: 0, office: 0, steps: 0 });

export const DEFAULT_DM_FILTERS = Object.freeze({ thoughts: true, office: true, steps: true });

export function normalizeDmFilters(raw) {
  return {
    thoughts: raw?.thoughts !== false,
    office: raw?.office !== false,
    steps: raw?.steps !== false,
  };
}

export function dmFiltersEqual(a, b) {
  const x = normalizeDmFilters(a);
  const y = normalizeDmFilters(b);
  return x.thoughts === y.thoughts && x.office === y.office && x.steps === y.steps;
}

function cleanId(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

export function sanitizeDirtyDmFilters(rawDirty) {
  const out = {};
  if (!rawDirty || typeof rawDirty !== 'object' || Array.isArray(rawDirty)) return out;
  for (const k of FILTER_KEYS) {
    if (typeof rawDirty[k] === 'boolean') out[k] = rawDirty[k];
  }
  return out;
}

function normalizeFieldSeq(rawSeq) {
  return {
    thoughts: Number.isSafeInteger(rawSeq?.thoughts) ? rawSeq.thoughts : 0,
    office: Number.isSafeInteger(rawSeq?.office) ? rawSeq.office : 0,
    steps: Number.isSafeInteger(rawSeq?.steps) ? rawSeq.steps : 0,
  };
}

function cleanIso(v) {
  if (typeof v !== 'string' || !v.trim()) return null;
  return Number.isFinite(Date.parse(v.trim())) ? v.trim() : null;
}

function isOlderServerRevision(currentUpdatedAt, incomingUpdatedAt) {
  const cur = cleanIso(currentUpdatedAt);
  if (!cur) return false;
  if (incomingUpdatedAt === null) return true;
  const inc = cleanIso(incomingUpdatedAt);
  if (!inc) return false;
  return Date.parse(inc) < Date.parse(cur);
}

function newerServerRevision(currentUpdatedAt, incomingUpdatedAt) {
  const cur = cleanIso(currentUpdatedAt);
  const inc = cleanIso(incomingUpdatedAt);
  if (!cur) return inc;
  if (!inc) return cur;
  return Date.parse(inc) >= Date.parse(cur) ? inc : cur;
}

function withRecordMeta(base, { dirty = {}, fieldSeq = ZERO_FIELD_SEQ, lastReadSeq = 0, serverUpdatedAt = null } = {}) {
  const rec = {
    filters: normalizeDmFilters(base.filters),
    pending: Boolean(base.pending),
    opSeq: Number.isSafeInteger(base.opSeq) ? base.opSeq : 0,
  };
  Object.defineProperties(rec, {
    dirty: { value: sanitizeDirtyDmFilters(dirty), enumerable: false, configurable: true },
    fieldSeq: { value: normalizeFieldSeq(fieldSeq), enumerable: false, configurable: true },
    lastReadSeq: { value: Number.isSafeInteger(lastReadSeq) ? lastReadSeq : 0, enumerable: false, configurable: true },
    serverUpdatedAt: { value: cleanIso(serverUpdatedAt), enumerable: false, configurable: true },
  });
  return rec;
}

export function dmFiltersScopeKeyFor({ tag, org, owner, viewerMemberId } = {}) {
  const cleanTag = cleanId(tag);
  const orgId = cleanId(org?.org?.id);
  if (!cleanTag || !orgId) return null;
  const signedInViewer =
    cleanId(viewerMemberId) ||
    cleanId(org?.viewerMemberId) ||
    cleanId(org?.viewer?.member?.id) ||
    cleanId(org?.memberId);
  if (signedInViewer) return cleanTag + ':' + orgId + ':' + signedInViewer;
  if (owner === true) {
    const ownerId = cleanId(((org?.members) || []).find((m) => m && m.role === 'owner' && cleanId(m.id))?.id);
    if (ownerId) return cleanTag + ':' + orgId + ':' + ownerId;
  }
  return null;
}

export function parseStoredDmFilterRecord(stored) {
  const hasObj = Boolean(stored && typeof stored === 'object' && !Array.isArray(stored));
  const baseFilters = normalizeDmFilters(hasObj ? stored : DEFAULT_DM_FILTERS);
  let dirty = {};
  let pending = false;
  if (hasObj && stored.dirty && typeof stored.dirty === 'object' && !Array.isArray(stored.dirty)) {
    dirty = sanitizeDirtyDmFilters(stored.dirty);
    pending = Object.keys(dirty).length > 0;
  } else if (hasObj && stored.pending === true) {
    dirty = { ...baseFilters };
    pending = true;
  }
  const filters = { ...baseFilters, ...dirty };
  return withRecordMeta(
    { filters, pending, opSeq: 0 },
    { dirty, fieldSeq: ZERO_FIELD_SEQ, lastReadSeq: 0, serverUpdatedAt: hasObj ? stored.updatedAt : null },
  );
}

export function serializeDmFilterRecord(record, { includeDirty = false } = {}) {
  const filters = normalizeDmFilters(record?.filters);
  if (record?.pending !== true) return { ...filters };
  if (!includeDirty) return { ...filters, pending: true };
  const dirty = record?.dirty !== undefined ? sanitizeDirtyDmFilters(record.dirty) : { ...filters };
  return Object.keys(dirty).length > 0 ? { ...filters, pending: true, dirty } : { ...filters };
}

export function dmFilterSavePayload(record) {
  if (!record || record.pending !== true) return null;
  const dirty = record.dirty !== undefined ? sanitizeDirtyDmFilters(record.dirty) : { ...normalizeDmFilters(record.filters) };
  return Object.keys(dirty).length > 0 ? { ...dirty } : null;
}

export function applyDmFilterToggle(record, key) {
  if (!FILTER_KEYS.includes(key)) return null;
  const cur = record
    ? withRecordMeta(record, {
        dirty: record.dirty !== undefined ? record.dirty : (record.pending ? record.filters : {}),
        fieldSeq: record.fieldSeq,
        lastReadSeq: record.lastReadSeq,
        serverUpdatedAt: record.serverUpdatedAt,
      })
    : parseStoredDmFilterRecord(null);
  const nextVal = !cur.filters[key];
  const nextFilters = { ...cur.filters, [key]: nextVal };
  const nextDirty = { ...cur.dirty, [key]: nextVal };
  const nextFieldSeq = { ...cur.fieldSeq, [key]: cur.fieldSeq[key] + 1 };
  return withRecordMeta(
    { filters: nextFilters, pending: true, opSeq: cur.opSeq + 1 },
    { dirty: nextDirty, fieldSeq: nextFieldSeq, lastReadSeq: cur.lastReadSeq, serverUpdatedAt: cur.serverUpdatedAt },
  );
}

export function resolveDmFilterRead(record, serverRaw, readContext) {
  const cur = record
    ? withRecordMeta(record, {
        dirty: record.dirty !== undefined ? record.dirty : (record.pending ? record.filters : {}),
        fieldSeq: record.fieldSeq,
        lastReadSeq: record.lastReadSeq,
        serverUpdatedAt: record.serverUpdatedAt,
      })
    : parseStoredDmFilterRecord(null);

  if (typeof readContext === 'number' || readContext === undefined) {
    if (cur.pending || (typeof readContext === 'number' && readContext !== cur.opSeq) || isOlderServerRevision(cur.serverUpdatedAt, serverRaw?.updatedAt)) {
      return {
        accepted: false,
        changed: false,
        shouldRetrySave: Boolean(cur.pending),
        record: cur,
      };
    }
    const incoming = normalizeDmFilters(serverRaw);
    const changed = !dmFiltersEqual(cur.filters, incoming);
    return {
      accepted: true,
      changed,
      shouldRetrySave: false,
      record: withRecordMeta(
        { filters: incoming, pending: false, opSeq: cur.opSeq },
        { dirty: {}, fieldSeq: cur.fieldSeq, lastReadSeq: cur.lastReadSeq, serverUpdatedAt: newerServerRevision(cur.serverUpdatedAt, serverRaw?.updatedAt) },
      ),
    };
  }

  const readSeq = Number.isSafeInteger(readContext?.readSeq) ? readContext.readSeq : null;
  if ((readSeq !== null && readSeq <= cur.lastReadSeq) || isOlderServerRevision(cur.serverUpdatedAt, serverRaw?.updatedAt)) {
    return {
      accepted: false,
      changed: false,
      shouldRetrySave: Boolean(cur.pending),
      record: cur,
    };
  }

  const incoming = normalizeDmFilters(serverRaw);
  const startFieldSeq = normalizeFieldSeq(readContext?.readFieldSeq);
  const nextFilters = { ...cur.filters };
  let adoptedAny = false;
  for (const k of FILTER_KEYS) {
    if (Object.prototype.hasOwnProperty.call(cur.dirty, k)) continue;
    if (readContext?.readFieldSeq && cur.fieldSeq[k] !== startFieldSeq[k]) continue;
    nextFilters[k] = incoming[k];
    adoptedAny = true;
  }

  if (!adoptedAny) {
    return {
      accepted: false,
      changed: false,
      shouldRetrySave: Boolean(cur.pending),
      record: cur,
    };
  }

  const changed = !dmFiltersEqual(cur.filters, nextFilters);
  const stillPending = Object.keys(cur.dirty).length > 0;
  const nextLastReadSeq = readSeq !== null ? Math.max(cur.lastReadSeq, readSeq) : cur.lastReadSeq;
  return {
    accepted: true,
    changed,
    shouldRetrySave: stillPending,
    record: withRecordMeta(
      { filters: nextFilters, pending: stillPending, opSeq: cur.opSeq },
      { dirty: cur.dirty, fieldSeq: cur.fieldSeq, lastReadSeq: nextLastReadSeq, serverUpdatedAt: newerServerRevision(cur.serverUpdatedAt, serverRaw?.updatedAt) },
    ),
  };
}

export function resolveDmFilterSave(record, saveContext, ok, serverRaw) {
  const cur = record
    ? withRecordMeta(record, {
        dirty: record.dirty !== undefined ? record.dirty : (record.pending ? record.filters : {}),
        fieldSeq: record.fieldSeq,
        lastReadSeq: record.lastReadSeq,
        serverUpdatedAt: record.serverUpdatedAt,
      })
    : parseStoredDmFilterRecord(null);

  if (!ok) {
    const keptDirty = Object.keys(cur.dirty).length > 0 ? cur.dirty : { ...cur.filters };
    return {
      saved: false,
      changed: false,
      shouldRetry: true,
      shouldFlushNext: false,
      record: withRecordMeta(
        { filters: cur.filters, pending: true, opSeq: cur.opSeq },
        { dirty: keptDirty, fieldSeq: cur.fieldSeq, lastReadSeq: cur.lastReadSeq, serverUpdatedAt: cur.serverUpdatedAt },
      ),
    };
  }

  if (typeof saveContext === 'number') {
    if (cur.opSeq !== saveContext) {
      return {
        saved: false,
        changed: false,
        shouldRetry: false,
        shouldFlushNext: Boolean(cur.pending),
        record: cur,
      };
    }
    return {
      saved: true,
      changed: false,
      shouldRetry: false,
      shouldFlushNext: false,
      record: withRecordMeta(
        { filters: cur.filters, pending: false, opSeq: cur.opSeq },
        { dirty: {}, fieldSeq: cur.fieldSeq, lastReadSeq: cur.lastReadSeq, serverUpdatedAt: newerServerRevision(cur.serverUpdatedAt, serverRaw?.updatedAt) },
      ),
    };
  }

  const startFieldSeq = normalizeFieldSeq(saveContext?.fieldSeq);
  const sentKeys = Array.isArray(saveContext?.sentKeys) ? saveContext.sentKeys.filter((k) => FILTER_KEYS.includes(k)) : Object.keys(cur.dirty);
  const nextDirty = { ...cur.dirty };
  for (const k of sentKeys) {
    if (cur.fieldSeq[k] === startFieldSeq[k]) delete nextDirty[k];
  }

  const hasFullBooleans =
    Boolean(serverRaw && typeof serverRaw === 'object') &&
    typeof serverRaw.thoughts === 'boolean' &&
    typeof serverRaw.office === 'boolean' &&
    typeof serverRaw.steps === 'boolean' &&
    !isOlderServerRevision(cur.serverUpdatedAt, serverRaw.updatedAt);

  const nextFilters = { ...cur.filters };
  if (hasFullBooleans) {
    for (const k of FILTER_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(nextDirty, k) && cur.fieldSeq[k] === startFieldSeq[k]) {
        nextFilters[k] = serverRaw[k];
      }
    }
  }

  const changed = !dmFiltersEqual(cur.filters, nextFilters);
  const stillPending = Object.keys(nextDirty).length > 0;
  const nextUpdatedAt = hasFullBooleans ? newerServerRevision(cur.serverUpdatedAt, serverRaw?.updatedAt) : cur.serverUpdatedAt;
  return {
    saved: !stillPending,
    changed,
    shouldRetry: false,
    shouldFlushNext: stillPending,
    record: withRecordMeta(
      { filters: nextFilters, pending: stillPending, opSeq: cur.opSeq },
      { dirty: nextDirty, fieldSeq: cur.fieldSeq, lastReadSeq: cur.lastReadSeq, serverUpdatedAt: nextUpdatedAt },
    ),
  };
}

export const DM_FILTER_DEFS = [
  {
    key: 'thoughts',
    label: 'Show thoughts',
    nodes: [
      ['path', { d: 'M17 15.5H8.2A3.4 3.4 0 0 1 7.4 8.8a4.8 4.8 0 0 1 9.4-1.4A4.05 4.05 0 0 1 17 15.5Z' }],
      ['circle', { cx: '6.3', cy: '18.3', r: '1.25' }],
      ['circle', { cx: '4.1', cy: '20.5', r: '0.75', fill: 'currentColor', stroke: 'none' }],
    ],
  },
  {
    key: 'office',
    label: 'Show Office & thread posts',
    nodes: [
      ['path', { d: 'M3.5 20h17' }],
      ['path', { d: 'M5.5 20V5.5A1.5 1.5 0 0 1 7 4h6a1.5 1.5 0 0 1 1.5 1.5V20' }],
      ['path', { d: 'M14.5 10H17.5A1.5 1.5 0 0 1 19 11.5V20' }],
      ['path', { d: 'M8.5 8h3M8.5 11.5h3M8.5 15h3' }],
    ],
  },
  {
    key: 'steps',
    label: 'Show activity steps',
    nodes: [
      ['path', { d: 'M5.0 15.2C4.3 12.7 4.8 8.5 7.6 8.5c2.8 0 3.2 4.2 2.5 6.7z' }],
      ['path', { d: 'M5.3 17.3h4.6v1.1a2.3 2.3 0 0 1-4.6 0z' }],
      ['path', { d: 'M14.0 10.2C13.3 7.7 13.8 3.5 16.6 3.5c2.8 0 3.2 4.2 2.5 6.7z' }],
      ['path', { d: 'M14.3 12.3h4.6v1.1a2.3 2.3 0 0 1-4.6 0z' }],
    ],
  },
];

function buildSvg(viewBox, size, strokeWidth, children, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(strokeWidth));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (cls) svg.setAttribute('class', cls);
  for (const [tag, attrs] of children) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.append(node);
  }
  return svg;
}

export function renderDmFilterBar(h, state, onToggle) {
  const norm = normalizeDmFilters(state);
  return h(
    'div',
    { class: 'dm-filter-group', role: 'group', 'aria-label': 'Filter chat items' },
    ...DM_FILTER_DEFS.map((def) => {
      const on = norm[def.key] !== false;
      return h(
        'button',
        {
          type: 'button',
          class: 'dm-filter-btn',
          id: 'dm-filter-' + def.key,
          'data-dm-filter': def.key,
          'aria-pressed': on ? 'true' : 'false',
          'aria-label': def.label,
          title: def.label + ' (' + (on ? 'showing' : 'hidden') + ')',
          onclick: () => typeof onToggle === 'function' && onToggle(def.key),
        },
        h(
          'span',
          { class: 'dm-filter-tile' },
          buildSvg('0 0 24 24', 20, 1.85, def.nodes, 'dm-filter-glyph'),
          h(
            'span',
            { class: 'dm-filter-check', 'aria-hidden': 'true' },
            buildSvg('0 0 12 12', 9, 2.15, [['path', { d: 'M2.5 6.4l2.2 2.2 4.8-5' }]]),
          ),
        ),
      );
    }),
  );
}
