
const clip = (s, n = 72) => {
  const t = String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

const extractCompactRef = (text) => {
  const s = String(text || '');
  const reviewPath = s.match(/\/reviews\/([A-Za-z0-9][A-Za-z0-9._-]{3,48})(?:\/|\b)/);
  if (reviewPath) return reviewPath[1];
  const orderFile = s.match(/\bORDER[-_]([A-Za-z0-9][A-Za-z0-9._-]{2,32})(?:\.md|\b)/i);
  if (orderFile) return orderFile[1];
  const codeTag = s.match(/\b(\d{4}[A-Za-z][A-Za-z0-9_-]{1,20})\b/);
  if (codeTag && !/^\d{4}px$/i.test(codeTag[1])) return codeTag[1];
  return null;
};

const cleanFirstLine = (text) => {
  const lines = String(text || '')
    .replace(/^\[Mirrored from desktop[^\]]*\]\s*/i, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:>+\s*|[-*•]+\s*|#+\s*)/, '').replace(/@[A-Za-z0-9_.-]+/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return clip(lines[0] || '', 72);
};

export function summarizeNoticeSubject(store, { messageRow = null, messageId = null, seatId = null, fallbackText = '' } = {}) {
  let msg = messageRow || null;
  if (!msg && messageId && store && typeof store.messageRow === 'function') {
    try { msg = store.messageRow(messageId); } catch {}
  }
  const resolvedMessageId = msg?.id || messageId || null;
  let ctx = {};
  if (msg?.context) {
    try { ctx = typeof msg.context === 'string' ? JSON.parse(msg.context) : msg.context; } catch {}
  }

  let title = '';
  let taskId = msg?.task_id || null;
  let ownerName = '';
  let channelName = '';

  if (msg?.channel_id && store && typeof store.channel === 'function') {
    try {
      const ch = store.channel(msg.channel_id);
      if (ch) {
        const v = typeof store.channelView === 'function' ? store.channelView(ch) : ch;
        channelName = ch.kind === 'direct' ? `DM with ${v.name || 'agent'}` : `#${v.name || ch.name || 'room'}`;
      }
    } catch {}
  }

  if (taskId && store?.db) {
    try {
      const tr = store.db.prepare('SELECT title FROM tasks WHERE id = ?').get(taskId);
      if (tr?.title) title = clip(tr.title, 72);
    } catch {}
  }

  if (store?.db) {
    try {
      let ww = null;
      if (ctx?.workWatch?.id) {
        ww = store.db.prepare('SELECT id, title, owner_seat_id, source_message_id, trigger_json FROM work_watches WHERE id = ?').get(ctx.workWatch.id);
      } else if (resolvedMessageId) {
        ww = store.db.prepare(
          'SELECT id, title, owner_seat_id, source_message_id, trigger_json FROM work_watches WHERE source_message_id = ? OR wake_message_id = ? OR reply_to = ? ORDER BY updated_at DESC LIMIT 1'
        ).get(resolvedMessageId, resolvedMessageId, msg?.reply_to || resolvedMessageId);
      }
      if (ww) {
        if (!title && ww.title) title = clip(ww.title, 72);
        if (!taskId) {
          let wtrig = {};
          try { wtrig = JSON.parse(ww.trigger_json || '{}'); } catch {}
          taskId = wtrig.taskRef || ww.id;
        }
        if (!ownerName && ww.owner_seat_id && typeof store.seat === 'function') {
          ownerName = store.seat(ww.owner_seat_id)?.name || '';
        }
      }
    } catch {}
  }

  if (!ownerName && msg) {
    if (msg.author === 'owner') {
      try {
        const owner = typeof store.ownerMember === 'function' ? store.ownerMember() : null;
        ownerName = (owner?.name && owner.name !== 'Owner') ? owner.name : 'Owner';
      } catch {
        ownerName = 'Owner';
      }
    } else if (msg.speaker_seat_id && typeof store.seat === 'function') {
      ownerName = store.seat(msg.speaker_seat_id)?.name || '';
    }
  }
  if (!ownerName && seatId && store && typeof store.seat === 'function') {
    ownerName = store.seat(seatId)?.name || '';
  }

  const rawText = String(msg?.text || fallbackText || '');
  const taskRef = extractCompactRef(rawText);
  if (!taskId && taskRef) taskId = taskRef;
  if (!title) title = cleanFirstLine(rawText);

  const metaParts = [];
  if (ownerName) metaParts.push(`owner: ${ownerName}`);
  if (taskId) metaParts.push(`task: ${taskId}`);
  if (resolvedMessageId) metaParts.push(`msg: ${resolvedMessageId}`);
  if (channelName) metaParts.push(channelName);

  const detail = [
    title ? `"${title}"` : '',
    metaParts.length ? `(${metaParts.join(', ')})` : '',
  ].filter(Boolean).join(' ');

  return {
    title: title || null,
    ownerName: ownerName || null,
    taskId: taskId || null,
    taskRef: taskRef || null,
    messageId: resolvedMessageId,
    channelName: channelName || null,
    detail,
  };
}
