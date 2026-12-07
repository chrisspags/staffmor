import { lifelineHref, compareLifelineKey, encodeLifelineCursor, lifelineRowWins } from './dm-lifeline.mjs';

export function mergeLifelineIntoFeed({ dmGroups = [], lifelineNodes = [], excludeIds = new Set() } = {}) {
  const seen = excludeIds instanceof Set ? excludeIds : new Set(excludeIds || []);
  const items = [];
  let order = 0;

  for (const g of dmGroups || []) {
    if (!g || !Array.isArray(g.nodes) || !g.nodes.length) continue;
    const atMs = Number.isFinite(g.atMs) ? g.atMs : 0;
    items.push({ atMs, tie: 0, order: order++, nodes: g.nodes });
  }

  for (const item of lifelineNodes || []) {
    if (!item || !item.row || !item.node) continue;
    if (seen.has(item.row.id)) continue;
    const ms = Date.parse(item.row.at || '');
    const atMs = Number.isFinite(ms) ? ms : 0;
    items.push({ atMs, tie: 1, order: order++, nodes: [item.node] });
  }

  items.sort((a, b) => (a.atMs !== b.atMs ? a.atMs - b.atMs : a.tie !== b.tie ? a.tie - b.tie : a.order - b.order));
  return items.flatMap((x) => x.nodes);
}

export function renderLifelineRow(h, row, { when, messageDateText, desktopTextNodes, plainTextNodes = null, onApproveOpen = null } = {}) {
  if (!row) return null;
  const atDate = row.at ? new Date(row.at) : null;
  const validDate = Boolean(atDate && Number.isFinite(atDate.getTime()));
  const titleText = validDate && typeof messageDateText === 'function' ? messageDateText(atDate, 'title') : '';
  const timeText = validDate && typeof when === 'function' ? when(row.at) : '';
  const whereNode = row.href
    ? h(
        'a',
        {
          class: 'dm-life-where',
          href: row.href,
          ...(row.kind === 'approve' && typeof onApproveOpen === 'function'
            ? {
                onclick: (e) => {
                  e.preventDefault();
                  onApproveOpen(row);
                },
              }
            : {}),
        },
        row.where || 'Open',
      )
    : row.where
      ? h('span', { class: 'dm-life-where' }, row.where)
      : null;

  const isPlainRow = Boolean(row.own || row.kind === 'incoming' || row.author === 'owner');
  const bodyNodes = isPlainRow && typeof plainTextNodes === 'function'
    ? plainTextNodes(row.text)
    : typeof desktopTextNodes === 'function' ? desktopTextNodes(row.text) : [row.text];

  return h(
    'article',
    {
      class: 'dm-life is-' + (row.kind || 'post'),
      id: 'life-' + row.id,
      'data-life-kind': row.kind || 'post',
      'data-life-at': row.at || '',
    },
    h(
      'div',
      { class: 'dm-life-head' },
      h('span', { class: 'dm-life-who' }, row.from || ''),
      whereNode,
      timeText ? h('time', { class: 'dm-life-time', datetime: row.at, title: titleText }, timeText) : null,
    ),
    h('p', { class: 'dm-life-body' }, ...(Array.isArray(bodyNodes) ? bodyNodes : [bodyNodes])),
  );
}

export function renderLifelineMore(h, { loading = false, error = null, onLoadOlder } = {}) {
  return h(
    'div',
    { class: 'history-page-status history-gap dm-life-more' },
    h(
      'button',
      {
        type: 'button',
        class: 'btn quiet',
        disabled: loading ? true : null,
        'aria-busy': loading ? 'true' : 'false',
        onclick: () => !loading && typeof onLoadOlder === 'function' && onLoadOlder(),
      },
      loading ? 'Loading older activity…' : error ? 'Retry older activity' : 'Older activity',
    ),
    error ? h('p', { role: 'alert' }, error) : null,
  );
}

export function createDmLifelineLoader({ api, orgId, isOwner, render, pageSize = 40, refreshMs = 15000 } = {}) {
  const states = new Map();
  let liveTimer = null;

  const currentOrgId = () => (typeof orgId === 'function' ? orgId() : orgId);
  const ownerNow = () => (typeof isOwner === 'function' ? isOwner() : Boolean(isOwner));

  const STATES_MAX = 6;
  function pruneIdleStates(keepKey) {
    if (states.size <= STATES_MAX) return;
    for (const [k, s] of states) {
      if (states.size <= STATES_MAX) break;
      if (k === keepKey || s.phase === 'loading' || s.phase === 'refreshing' || s.loadingOlder) continue;
      states.delete(k);
    }
  }

  function stateForKey(org, channel) {
    const seat = channel.staffmor ? 'staffmor' : channel.seatId;
    const key = org + '|' + channel.id + '|' + seat;
    let st = states.get(key);
    if (!st) {
      st = {
        key,
        orgId: org,
        channelId: channel.id,
        seatId: seat,
        phase: 'idle',
        byId: new Map(),
        readSeqById: new Map(),
        rows: [],
        hasMore: false,
        oldestAt: null,
        oldestId: null,
        oldestCursor: null,
        throughSeq: 0,
        fetchedAt: 0,
        loadingOlder: false,
        error: null,
        olderError: null,
      };
      states.set(key, st);
      pruneIdleStates(key);
    } else {
      states.delete(key);
      states.set(key, st);
    }
    return st;
  }

  function rebuildRows(st) {
    st.rows = [...st.byId.values()].sort(compareLifelineKey);
  }

  function mergeBatch(st, data, { isFirst, isOlder, readSeq = null }) {
    const atSeq = Number.isSafeInteger(data.throughSeq) ? data.throughSeq : readSeq;
    for (const r of data.rows || []) {
      if (!r || !r.id) continue;
      if (!lifelineRowWins(st.byId.get(r.id), st.readSeqById.get(r.id), r, atSeq)) continue;
      st.byId.set(r.id, r);
      if (Number.isSafeInteger(atSeq)) st.readSeqById.set(r.id, atSeq);
    }
    rebuildRows(st);
    if (isFirst || isOlder) {
      st.hasMore = Boolean(data.hasMore);
      const candAt = data.oldestAt || null;
      const candId = data.oldestId || null;
      const candCursor = data.oldestCursor || (candAt ? encodeLifelineCursor({ at: candAt, id: candId }) || candAt : null);
      if (candAt && (!st.oldestAt || compareLifelineKey({ at: candAt, id: candId || '' }, { at: st.oldestAt, id: st.oldestId || '' }) < 0)) {
        st.oldestAt = candAt;
        st.oldestId = candId;
        st.oldestCursor = candCursor;
      }
    }
    if (!isOlder && Number.isSafeInteger(data.throughSeq)) {
      st.throughSeq = Math.max(st.throughSeq, data.throughSeq);
    }
  }

  async function fetchFirstOrDelta(st) {
    const isFirst = st.phase === 'idle' || st.phase === 'failed';
    st.phase = isFirst ? 'loading' : 'refreshing';
    st.fetchedAt = Date.now();
    st.error = null;
    const fetchPage = (sinceSeq) => {
      const qs = new URLSearchParams({
        seat: st.seatId,
        limit: String(pageSize),
        ...(isFirst ? {} : { sinceSeq: String(sinceSeq) }),
      });
      return api('GET', '/api/orgs/' + encodeURIComponent(st.orgId) + '/dm-lifeline?' + qs.toString());
    };
    try {
      let reqCursor = st.throughSeq;
      let data = await fetchPage(reqCursor);
      if (currentOrgId() !== st.orgId) { st.phase = st.rows.length ? 'ready' : 'idle'; return; }
      mergeBatch(st, data, { isFirst, isOlder: false });
      if (!isFirst) {
        let guard = 0;
        while (data && data.hasMore && guard < 100) {
          if (!Number.isSafeInteger(data.throughSeq) || data.throughSeq <= reqCursor) break;
          guard++;
          reqCursor = st.throughSeq;
          data = await fetchPage(reqCursor);
          if (currentOrgId() !== st.orgId) { st.phase = st.rows.length ? 'ready' : 'idle'; return; }
          mergeBatch(st, data, { isFirst: false, isOlder: false });
        }
      }
      st.phase = 'ready';
      render();
    } catch (e) {
      if (currentOrgId() !== st.orgId) { st.phase = st.rows.length ? 'ready' : 'idle'; return; }
      st.error = e && e.message ? e.message : 'Unable to load activity.';
      st.phase = st.rows.length ? 'ready' : 'failed';
    }
  }

  function ensure(channel) {
    const org = currentOrgId();
    if (!org || !ownerNow() || !channel || channel.kind !== 'direct' || (!channel.seatId && !channel.staffmor)) return;
    const st = stateForKey(org, channel);
    if (st.phase === 'loading' || st.phase === 'refreshing') return;
    if (st.phase === 'ready' && Date.now() - st.fetchedAt < refreshMs) return;
    queueMicrotask(() => {
      if (currentOrgId() !== st.orgId) return;
      if (st.phase === 'loading' || st.phase === 'refreshing') return;
      if (st.phase === 'ready' && Date.now() - st.fetchedAt < refreshMs) return;
      void fetchFirstOrDelta(st);
    });
  }

  function onLive(channelId) {
    const org = currentOrgId();
    if (!org || !ownerNow() || !channelId) return;
    const match = [...states.values()].find((s) => s.orgId === org && s.channelId === channelId && s.phase === 'ready');
    if (!match) return;
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      if (currentOrgId() === match.orgId && match.phase === 'ready') void fetchFirstOrDelta(match);
    }, 350);
  }

  async function loadOlder(channel) {
    const org = currentOrgId();
    if (!org || !ownerNow() || !channel) return false;
    const st = stateForKey(org, channel);
    if (st.loadingOlder || !st.hasMore || !st.oldestAt) return false;
    st.loadingOlder = true;
    st.olderError = null;
    render();
    const qs = new URLSearchParams({
      seat: st.seatId,
      limit: String(pageSize),
      before: st.oldestCursor || st.oldestAt,
    });
    const url = '/api/orgs/' + encodeURIComponent(st.orgId) + '/dm-lifeline?' + qs.toString();
    const readSeq = st.throughSeq;
    try {
      const data = await api('GET', url);
      if (currentOrgId() !== st.orgId) return false;
      mergeBatch(st, data, { isFirst: false, isOlder: true, readSeq });
      return true;
    } catch (e) {
      if (currentOrgId() === st.orgId) st.olderError = e && e.message ? e.message : 'Could not load older activity.';
      return false;
    } finally {
      st.loadingOlder = false;
      if (currentOrgId() === st.orgId) render();
    }
  }

  function get(channelId) {
    const org = currentOrgId();
    if (!org || !channelId) return null;
    for (const st of states.values()) {
      if (st.orgId === org && st.channelId === channelId) return st;
    }
    return null;
  }

  return {
    ensure,
    onLive,
    loadOlder,
    rowsFor: (channelId) => get(channelId)?.rows || [],
    hasRows: (channelId) => Boolean(get(channelId)?.rows.length),
    hasMore: (channelId) => Boolean(get(channelId)?.hasMore),
    oldestAt: (channelId) => get(channelId)?.oldestAt || null,
    stateFor: (channelId) => get(channelId) || { phase: 'idle', rows: [], hasMore: false, loadingOlder: false, olderError: null, oldestAt: null, oldestId: null, oldestCursor: null, throughSeq: 0 },
    hrefFor: lifelineHref,
  };
}
