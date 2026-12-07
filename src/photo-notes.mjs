import { randomBytes } from 'node:crypto';
import { newId, isId } from './ids.mjs';
import { InputError } from './validate.mjs';

const noteIdNew = () => 'pno_' + randomBytes(10).toString('hex');
const refuse = (status, code, message) => new InputError(message, { status, code });
const CLIENT_ID_RE = /^[A-Za-z0-9._:-]{4,120}$/;

export const PHOTO_NOTES_SQL = `
CREATE TABLE IF NOT EXISTS photo_notes (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL UNIQUE,
  owner_item_id TEXT REFERENCES owner_items(id),
  parent_message_id TEXT REFERENCES messages(id),
  thread_channel_id TEXT NOT NULL REFERENCES channels(id),
  reply_message_id TEXT NOT NULL REFERENCES messages(id),
  source_attachment_id TEXT NOT NULL,
  reply_attachment_id TEXT NOT NULL,
  shot_index INTEGER NOT NULL DEFAULT 0,
  pin_number INTEGER NOT NULL DEFAULT 1,
  x REAL NOT NULL CHECK (x >= 0 AND x <= 1),
  y REAL NOT NULL CHECK (y >= 0 AND y <= 1),
  natural_w INTEGER,
  natural_h INTEGER,
  text TEXT NOT NULL,
  author_member_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  after_owner_item_id TEXT REFERENCES owner_items(id),
  after_attachment_id TEXT,
  after_message_id TEXT REFERENCES messages(id),
  after_by_seat_id TEXT,
  after_at TEXT
);
CREATE INDEX IF NOT EXISTS photo_notes_by_item ON photo_notes(owner_item_id, created_at ASC);
CREATE INDEX IF NOT EXISTS photo_notes_by_after_item ON photo_notes(after_owner_item_id, created_at ASC);
CREATE INDEX IF NOT EXISTS photo_notes_by_parent_msg ON photo_notes(parent_message_id, created_at ASC);
CREATE INDEX IF NOT EXISTS photo_notes_by_after_msg ON photo_notes(after_message_id, created_at ASC);
CREATE INDEX IF NOT EXISTS photo_notes_by_source_att ON photo_notes(source_attachment_id, created_at ASC);
`;

export function ensurePhotoNotes(store) {
  if (!store?.db || store.photoNotesReady) return;
  store.db.exec(PHOTO_NOTES_SQL);
  store.photoNotesReady = true;
}

function attUrl(orgId, attId) {
  return '/api/orgs/' + orgId + '/attachments/' + attId;
}

function resolveAttachmentMeta(store, attId) {
  if (!attId) return null;
  const row = store.db.prepare('SELECT id, name, mime, size, sha256 FROM attachments WHERE id = ?').get(attId)
    || (() => { try { return store.db.prepare('SELECT id, name, mime, size, sha256 FROM owner_item_attachments WHERE id = ?').get(attId); } catch { return null; } })();
  return row || null;
}

function formatPhotoNote(store, r, { role = 'before', fromOwner = true, metaCache = null } = {}) {
  const member = metaCache?.members?.get(r.author_member_id)
    ?? (typeof store.member === 'function' ? store.member(r.author_member_id) : null);
  const authorName = member?.name && member.name !== 'Owner' ? member.name : 'the owner';
  const sourceMeta = metaCache?.attachments?.get(r.source_attachment_id) ?? resolveAttachmentMeta(store, r.source_attachment_id);
  const replyMeta = metaCache?.attachments?.get(r.reply_attachment_id) ?? resolveAttachmentMeta(store, r.reply_attachment_id);
  const afterMeta = r.after_attachment_id
    ? (metaCache?.attachments?.get(r.after_attachment_id) ?? resolveAttachmentMeta(store, r.after_attachment_id))
    : null;
  const afterSeat = r.after_by_seat_id
    ? (metaCache?.seats?.get(r.after_by_seat_id) ?? (typeof store.seat === 'function' ? store.seat(r.after_by_seat_id) : null))
    : null;
  let afterReplyText = null;
  if (role === 'after') {
    if (r.after_message_id) {
      const m = metaCache?.messages?.get(r.after_message_id)
        ?? (typeof store.messageRow === 'function' ? store.messageRow(r.after_message_id) : null);
      if (m?.text) afterReplyText = String(m.text).trim().slice(0, 600);
    } else if (r.after_owner_item_id) {
      const it = metaCache?.items?.get(r.after_owner_item_id)
        ?? store.db.prepare('SELECT text FROM owner_items WHERE id = ?').get(r.after_owner_item_id);
      if (it?.text) afterReplyText = String(it.text).trim().split('\n')[0].slice(0, 400);
    }
  }

  const beforeId = fromOwner ? r.source_attachment_id : r.reply_attachment_id;
  const beforeMeta = fromOwner ? (sourceMeta || replyMeta) : (replyMeta || sourceMeta);
  const beforeUrl = attUrl(store.id, beforeId);

  const base = {
    id: r.id,
    clientId: r.client_id,
    role,
    ownerItemId: r.owner_item_id || null,
    parentMessageId: r.parent_message_id || null,
    threadChannelId: r.thread_channel_id,
    replyMessageId: r.reply_message_id,
    pinNumber: Number(r.pin_number || 1),
    shotIndex: Number(r.shot_index || 0),
    x: Number(r.x),
    y: Number(r.y),
    ...(r.natural_w ? { naturalW: Number(r.natural_w) } : {}),
    ...(r.natural_h ? { naturalH: Number(r.natural_h) } : {}),
    text: r.text,
    authorMemberId: r.author_member_id,
    authorName,
    createdAt: r.created_at,
    replyAttachmentId: r.reply_attachment_id,
    replyAttachmentUrl: attUrl(store.id, r.reply_attachment_id),
    attachmentName: beforeMeta?.name || replyMeta?.name || '',
  };

  if (role === 'after' && r.after_attachment_id) {
    return {
      ...base,
      attachmentId: r.after_attachment_id,
      attachmentUrl: attUrl(store.id, r.after_attachment_id),
      afterOwnerItemId: r.after_owner_item_id || null,
      afterMessageId: r.after_message_id || null,
      afterAttachmentId: r.after_attachment_id,
      afterAttachmentUrl: attUrl(store.id, r.after_attachment_id),
      afterAttachmentName: afterMeta?.name || '',
      afterBySeatId: r.after_by_seat_id || null,
      afterBySeatName: afterSeat?.name || null,
      afterAt: r.after_at || null,
      ...(afterReplyText ? { afterReplyText } : {}),
      beforeAttachmentId: beforeId,
      beforeAttachmentUrl: beforeUrl,
      beforeAttachmentName: beforeMeta?.name || '',
    };
  }

  return {
    ...base,
    attachmentId: beforeId,
    attachmentUrl: beforeUrl,
  };
}

function buildMetaCache(store, rows) {
  const attIds = new Set();
  const memberIds = new Set();
  const seatIds = new Set();
  const msgIds = new Set();
  const itemIds = new Set();
  for (const r of rows) {
    if (r.source_attachment_id) attIds.add(r.source_attachment_id);
    if (r.reply_attachment_id) attIds.add(r.reply_attachment_id);
    if (r.after_attachment_id) attIds.add(r.after_attachment_id);
    if (r.author_member_id) memberIds.add(r.author_member_id);
    if (r.after_by_seat_id) seatIds.add(r.after_by_seat_id);
    if (r.after_message_id) msgIds.add(r.after_message_id);
    if (r.after_owner_item_id) itemIds.add(r.after_owner_item_id);
  }
  const attachments = new Map();
  if (attIds.size) {
    const json = JSON.stringify([...attIds]);
    for (const a of store.db.prepare('SELECT id, name, mime, size, sha256 FROM attachments WHERE id IN (SELECT value FROM json_each(?))').all(json)) {
      attachments.set(a.id, a);
    }
    try {
      for (const a of store.db.prepare('SELECT id, name, mime, size, sha256 FROM owner_item_attachments WHERE id IN (SELECT value FROM json_each(?))').all(json)) {
        if (!attachments.has(a.id)) attachments.set(a.id, a);
      }
    } catch {}
  }
  const members = new Map();
  if (memberIds.size) {
    for (const m of store.db.prepare('SELECT id, name, role FROM members WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify([...memberIds]))) {
      members.set(m.id, m);
    }
  }
  const seats = new Map();
  if (seatIds.size) {
    for (const s of store.db.prepare('SELECT id, name, job FROM seats WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify([...seatIds]))) {
      seats.set(s.id, s);
    }
  }
  const messages = new Map();
  if (msgIds.size) {
    for (const m of store.db.prepare('SELECT id, text, created_at FROM messages WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify([...msgIds]))) {
      messages.set(m.id, m);
    }
  }
  const items = new Map();
  if (itemIds.size) {
    for (const it of store.db.prepare('SELECT id, text, created_at FROM owner_items WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify([...itemIds]))) {
      items.set(it.id, it);
    }
  }
  return { attachments, members, seats, messages, items };
}

export function addPhotoNote(store, {
  clientId,
  ownerItemId = null,
  parentMessageId = null,
  attachmentId,
  shotIndex = 0,
  x,
  y,
  naturalW = null,
  naturalH = null,
  text,
  ownerMemberId = null,
} = {}) {
  ensurePhotoNotes(store);
  const cid = String(clientId ?? '').trim();
  if (!CLIENT_ID_RE.test(cid)) {
    throw refuse(400, 'BAD_CLIENT_ID', 'Give a retry key of 4 to 120 letters, digits or . _ : -');
  }
  const body = String(text ?? '').trim();
  if (body.length < 1 || body.length > 500) {
    throw refuse(400, 'BAD_TEXT', 'Write a note between 1 and 500 characters.');
  }
  const nx = Number(x);
  const ny = Number(y);
  if (!Number.isFinite(nx) || nx < 0 || nx > 1 || !Number.isFinite(ny) || ny < 0 || ny > 1) {
    throw refuse(422, 'INVALID_COORDS', 'Pin spot coordinates must be between 0 and 1.');
  }
  const attId = String(attachmentId ?? '').trim();
  if (!isId('att', attId)) {
    throw refuse(422, 'INVALID_INPUT', 'Select a valid photo attachment to pin.');
  }
  const cleanItemId = ownerItemId ? String(ownerItemId).trim() : null;
  const cleanMsgId = parentMessageId ? String(parentMessageId).trim() : null;
  if ((!cleanItemId && !cleanMsgId) || (cleanItemId && cleanMsgId)) {
    throw refuse(422, 'INVALID_INPUT', 'Specify either ownerItemId or parentMessageId for a photo note.');
  }
  const natW = naturalW != null && Number.isFinite(Number(naturalW)) && Number(naturalW) > 0 ? Math.round(Number(naturalW)) : null;
  const natH = naturalH != null && Number.isFinite(Number(naturalH)) && Number(naturalH) > 0 ? Math.round(Number(naturalH)) : null;
  const cleanShotIdx = Number.isInteger(Number(shotIndex)) && Number(shotIndex) >= 0 ? Number(shotIndex) : 0;

  return store.tx(() => {
    const existing = store.db.prepare('SELECT * FROM photo_notes WHERE client_id = ?').get(cid);
    if (existing) {
      const sameTarget = (existing.owner_item_id || null) === cleanItemId
        && (existing.parent_message_id || null) === cleanMsgId
        && existing.source_attachment_id === attId;
      if (!sameTarget) {
        throw refuse(409, 'CLIENT_ID_CONFLICT', 'This retry key was already used on a different photo.');
      }
      const sameText = existing.text === body;
      const sameSpot = Math.round(Number(existing.x) * 10000) === Math.round(nx * 10000)
        && Math.round(Number(existing.y) * 10000) === Math.round(ny * 10000);
      if (sameText && sameSpot) {
        const replyRow = typeof store.messageRow === 'function' ? store.messageRow(existing.reply_message_id) : null;
        return {
          note: formatPhotoNote(store, existing, { role: 'before', fromOwner: true }),
          message: replyRow && typeof store.messageView === 'function' ? store.messageView(replyRow) : null,
          threadChannelId: existing.thread_channel_id,
          duplicate: true,
          updated: false,
        };
      }
      const roundedX = Number(nx.toFixed(4));
      const roundedY = Number(ny.toFixed(4));
      const pctX = Math.round(nx * 100);
      const pctY = Math.round(ny * 100);
      const sourceMeta = resolveAttachmentMeta(store, existing.source_attachment_id) || resolveAttachmentMeta(store, existing.reply_attachment_id);
      const attName = sourceMeta?.name || 'photo';
      const nextReplyText = `Pinned note #${existing.pin_number} on ${attName} (x ${pctX}%, y ${pctY}%): "${body}"`;
      const nextReplyCtx = {
        photoNote: {
          version: 1,
          noteId: existing.id,
          pinNumber: Number(existing.pin_number || 1),
          ownerItemId: existing.owner_item_id || null,
          parentMessageId: existing.parent_message_id || null,
          attachmentId: existing.reply_attachment_id,
          replyAttachmentId: existing.reply_attachment_id,
          replyAttachmentUrl: attUrl(store.id, existing.reply_attachment_id),
          attachmentName: attName,
          x: roundedX,
          y: roundedY,
          ...((natW || existing.natural_w) ? { naturalW: natW || Number(existing.natural_w) } : {}),
          ...((natH || existing.natural_h) ? { naturalH: natH || Number(existing.natural_h) } : {}),
          text: body,
        },
      };
      store.db.prepare(
        'UPDATE photo_notes SET x = ?, y = ?, natural_w = COALESCE(?, natural_w), natural_h = COALESCE(?, natural_h), text = ? WHERE id = ?',
      ).run(roundedX, roundedY, natW, natH, body, existing.id);
      store.db.prepare('UPDATE messages SET text = ?, context = ? WHERE id = ?')
        .run(nextReplyText, JSON.stringify(nextReplyCtx), existing.reply_message_id);

      let editMessage = null;
      const nowIso = store.clock().toISOString();
      const origMsg = store.db.prepare('SELECT channel_id, member_id, reply_to FROM messages WHERE id = ?').get(existing.reply_message_id);
      const ackedSeatRows = store.db.prepare(
        `SELECT DISTINCT n.seat_id FROM notices n
         JOIN messages m ON m.id = n.message_id
         WHERE (n.message_id = ? OR (n.step_id = ? AND m.author = 'owner' AND json_extract(m.context, '$.photoNoteEdit.noteId') = ?))
           AND n.seat_id IS NOT NULL
           AND n.acked_at IS NOT NULL`,
      ).all(existing.reply_message_id, existing.reply_message_id, existing.id);
      const seatsNeedingNotify = [];
      for (const row of ackedSeatRows) {
        const sid = row.seat_id;
        const hasPending = store.db.prepare(
          `SELECT 1 FROM notices n
           JOIN messages m ON m.id = n.message_id
           WHERE (n.message_id = ? OR (n.step_id = ? AND m.author = 'owner' AND json_extract(m.context, '$.photoNoteEdit.noteId') = ?))
             AND n.seat_id = ? AND n.acked_at IS NULL LIMIT 1`,
        ).get(existing.reply_message_id, existing.reply_message_id, existing.id, sid);
        if (hasPending) continue;
        const seat = typeof store.enabledSeat === 'function' ? store.enabledSeat(sid) : store.seat?.(sid);
        if (seat && seat.runtime !== 'simulator') seatsNeedingNotify.push(seat.id);
      }
      const pendingEditMsg = store.db.prepare(
        `SELECT m.id FROM messages m
         JOIN notices n ON n.message_id = m.id
         WHERE n.step_id = ?
           AND m.id != ?
           AND m.author = 'owner'
           AND json_extract(m.context, '$.photoNoteEdit.noteId') = ?
           AND n.acked_at IS NULL
         ORDER BY m.seq DESC LIMIT 1`,
      ).get(existing.reply_message_id, existing.reply_message_id, existing.id);
      const editLineText = `Updated pinned note #${existing.pin_number} on ${attName} (x ${pctX}%, y ${pctY}%): "${body}"`;
      const editLineCtx = {
        photoNoteEdit: {
          version: 1,
          noteId: existing.id,
          pinNumber: Number(existing.pin_number || 1),
          replyMessageId: existing.reply_message_id,
          replyAttachmentId: existing.reply_attachment_id,
          replyAttachmentUrl: attUrl(store.id, existing.reply_attachment_id),
          attachmentName: attName,
          x: roundedX,
          y: roundedY,
          text: body,
        },
      };
      if (pendingEditMsg) {
        store.db.prepare('UPDATE messages SET text = ?, context = ? WHERE id = ?')
          .run(editLineText, JSON.stringify(editLineCtx), pendingEditMsg.id);
        const editRow = typeof store.messageRow === 'function' ? store.messageRow(pendingEditMsg.id) : null;
        editMessage = editRow && typeof store.messageView === 'function' ? store.messageView(editRow) : null;
      } else if (seatsNeedingNotify.length && origMsg) {
        const editMsgId = newId('msg');
        const threadRoot = origMsg.reply_to || existing.reply_message_id;
        store.db.prepare(
          "INSERT INTO messages (id, channel_id, author, member_id, kind, text, reply_to, client_id, created_at, context) VALUES (?, ?, 'owner', ?, 'message', ?, ?, ?, ?, ?)",
        ).run(editMsgId, origMsg.channel_id, origMsg.member_id, editLineText, threadRoot, 'pnm_' + cid + '_edit_' + editMsgId, nowIso, JSON.stringify(editLineCtx));
        for (const sid of seatsNeedingNotify) {
          store.addNotice({ messageId: editMsgId, seatId: sid, staffmor: false, stepId: existing.reply_message_id, t: nowIso });
        }
        const editRow = typeof store.messageRow === 'function' ? store.messageRow(editMsgId) : null;
        editMessage = editRow && typeof store.messageView === 'function' ? store.messageView(editRow) : null;
      }

      store.touch();
      const updatedNote = store.db.prepare('SELECT * FROM photo_notes WHERE id = ?').get(existing.id);
      const replyRow = typeof store.messageRow === 'function' ? store.messageRow(existing.reply_message_id) : null;
      return {
        note: formatPhotoNote(store, updatedNote, { role: 'before', fromOwner: true }),
        message: replyRow && typeof store.messageView === 'function' ? store.messageView(replyRow) : null,
        ...(editMessage ? { editMessage } : {}),
        threadChannelId: existing.thread_channel_id,
        duplicate: true,
        updated: true,
      };
    }

    const owner = ownerMemberId && typeof store.member === 'function'
      ? (store.member(ownerMemberId) || store.ownerMember())
      : store.ownerMember();
    if (!owner) throw refuse(403, 'NOT_ALLOWED', 'Only the owner can pin a photo note.');

    let sourceAtt = null;
    let threadChannelId = null;
    let replyTo = null;
    let targetSeatId = null;

    if (cleanItemId) {
      const item = store.db.prepare("SELECT * FROM owner_items WHERE id = ? AND is_check = 0 AND kind = 'ask'").get(cleanItemId);
      if (!item) throw refuse(404, 'NOT_FOUND', 'That ask is not here.');
      sourceAtt = store.db.prepare('SELECT * FROM owner_item_attachments WHERE id = ? AND owner_item_id = ?').get(attId, cleanItemId);
      if (!sourceAtt) throw refuse(404, 'ATTACHMENT_NOT_FOUND', 'That photo does not belong to this Approve card.');
      const bytes = store.attachmentBytes(sourceAtt);
      if (!bytes) throw refuse(404, 'ATTACHMENT_MISSING', 'That photo file is missing from this office.');

      targetSeatId = item.speaker_seat_id || null;
      const firstNote = store.db.prepare('SELECT thread_channel_id, reply_message_id FROM photo_notes WHERE owner_item_id = ? ORDER BY created_at ASC, rowid ASC LIMIT 1').get(cleanItemId);
      if (firstNote) {
        threadChannelId = firstNote.thread_channel_id;
        replyTo = firstNote.reply_message_id;
      } else {
        if (!targetSeatId) {
          throw refuse(409, 'NO_SEAT_DM', 'No agent owns this Approve, so this photo note was not shared.');
        }
        let room = store.db.prepare("SELECT id FROM channels WHERE kind = 'direct' AND seat_id = ? AND member_id = ?").get(targetSeatId, owner.id);
        const enabledTarget = typeof store.enabledSeat === 'function' ? store.enabledSeat(targetSeatId) : null;
        if (!room && enabledTarget && typeof store.openDirect === 'function') {
          try {
            const opened = store.openDirect({ seatId: targetSeatId, memberId: owner.id });
            if (opened?.channel?.id) room = { id: opened.channel.id };
          } catch {}
        }
        if (!room) {
          throw refuse(409, 'NO_SEAT_DM', 'That agent is switched off and has no direct chat with you, so this photo note was not shared.');
        }
        threadChannelId = room.id;
        replyTo = null;
      }
    } else {
      const parentMsg = typeof store.messageRow === 'function' ? store.messageRow(cleanMsgId) : store.db.prepare('SELECT * FROM messages WHERE id = ?').get(cleanMsgId);
      if (!parentMsg) throw refuse(404, 'NOT_FOUND', 'That message is not here.');
      sourceAtt = store.db.prepare('SELECT * FROM attachments WHERE id = ? AND message_id = ?').get(attId, cleanMsgId);
      if (!sourceAtt) throw refuse(404, 'ATTACHMENT_NOT_FOUND', 'That photo does not belong to this message.');
      const bytes = store.attachmentBytes(sourceAtt);
      if (!bytes) throw refuse(404, 'ATTACHMENT_MISSING', 'That photo file is missing from this office.');
      threadChannelId = parentMsg.channel_id;
      replyTo = parentMsg.reply_to || parentMsg.id;
      targetSeatId = parentMsg.speaker_seat_id || null;
      if (!targetSeatId) {
        const ch = store.channel(threadChannelId);
        if (ch?.kind === 'direct' && ch.seatId) targetSeatId = ch.seatId;
      }
    }

    const priorCount = cleanItemId
      ? store.db.prepare('SELECT count(*) AS n FROM photo_notes WHERE owner_item_id = ?').get(cleanItemId).n
      : store.db.prepare('SELECT count(*) AS n FROM photo_notes WHERE parent_message_id = ?').get(cleanMsgId).n;
    const pinNumber = Number(priorCount || 0) + 1;

    const t = store.clock().toISOString();
    const id = noteIdNew();
    const replyMessageId = newId('msg');
    const replyAttachmentId = newId('att');
    const pctX = Math.round(nx * 100);
    const pctY = Math.round(ny * 100);
    const replyText = `Pinned note #${pinNumber} on ${sourceAtt.name} (x ${pctX}%, y ${pctY}%): "${body}"`;
    const replyCtx = {
      photoNote: {
        version: 1,
        noteId: id,
        pinNumber,
        ownerItemId: cleanItemId,
        parentMessageId: cleanMsgId,
        attachmentId: replyAttachmentId,
        replyAttachmentId,
        replyAttachmentUrl: attUrl(store.id, replyAttachmentId),
        attachmentName: sourceAtt.name,
        x: Number(nx.toFixed(4)),
        y: Number(ny.toFixed(4)),
        ...(natW ? { naturalW: natW } : {}),
        ...(natH ? { naturalH: natH } : {}),
        text: body,
      },
    };

    store.db.prepare(
      "INSERT INTO messages (id, channel_id, author, member_id, kind, text, reply_to, client_id, created_at, context) VALUES (?, ?, 'owner', ?, 'message', ?, ?, ?, ?, ?)",
    ).run(replyMessageId, threadChannelId, owner.id, replyText, replyTo, 'pnm_' + cid, t, JSON.stringify(replyCtx));

    store.db.prepare(
      'INSERT INTO attachments (id, message_id, position, name, mime, size, sha256, created_at) VALUES (?, ?, 0, ?, ?, ?, ?, ?)',
    ).run(replyAttachmentId, replyMessageId, sourceAtt.name, sourceAtt.mime, sourceAtt.size, sourceAtt.sha256, t);

    store.db.prepare(
      `INSERT INTO photo_notes (
        id, client_id, owner_item_id, parent_message_id, thread_channel_id, reply_message_id,
        source_attachment_id, reply_attachment_id, shot_index, pin_number,
        x, y, natural_w, natural_h, text, author_member_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id, cid, cleanItemId, cleanMsgId, threadChannelId, replyMessageId,
      sourceAtt.id, replyAttachmentId, cleanShotIdx, pinNumber,
      Number(nx.toFixed(4)), Number(ny.toFixed(4)), natW, natH, body, owner.id, t,
    );

    if (targetSeatId) {
      const seat = typeof store.enabledSeat === 'function' ? store.enabledSeat(targetSeatId) : store.seat?.(targetSeatId);
      if (seat && seat.runtime !== 'simulator') {
        store.addNotice({ messageId: replyMessageId, seatId: seat.id, staffmor: false, stepId: replyMessageId, t });
      }
    }

    store.touch();
    const saved = store.db.prepare('SELECT * FROM photo_notes WHERE id = ?').get(id);
    const replyRow = typeof store.messageRow === 'function' ? store.messageRow(replyMessageId) : null;
    return {
      note: formatPhotoNote(store, saved, { role: 'before', fromOwner: true }),
      message: replyRow && typeof store.messageView === 'function' ? store.messageView(replyRow) : null,
      threadChannelId,
      duplicate: false,
    };
  });
}

export function linkAfterPhoto(store, {
  noteId,
  afterOwnerItemId = null,
  afterMessageId = null,
  afterAttachmentId = null,
  seatId = null,
  viewer = null,
  fromOwner = false,
} = {}) {
  ensurePhotoNotes(store);
  const cleanNoteId = String(noteId ?? '').trim();
  if (!/^pno_[a-f0-9]{20}$/.test(cleanNoteId)) {
    throw refuse(422, 'INVALID_INPUT', 'Provide a valid photo note ID (pno_...).');
  }
  const cleanAfterItem = afterOwnerItemId ? String(afterOwnerItemId).trim() : null;
  const cleanAfterMsg = afterMessageId ? String(afterMessageId).trim() : null;
  const cleanAfterAtt = afterAttachmentId ? String(afterAttachmentId).trim() : null;
  if (!cleanAfterAtt || (!cleanAfterItem && !cleanAfterMsg)) {
    throw refuse(422, 'INVALID_INPUT', 'Provide afterAttachmentId and either afterOwnerItemId or afterMessageId.');
  }

  return store.tx(() => {
    const note = store.db.prepare('SELECT * FROM photo_notes WHERE id = ?').get(cleanNoteId);
    if (!note) throw refuse(404, 'NOT_FOUND', 'That photo note was not found.');

    if (!fromOwner) {
      const seat = seatId && typeof store.enabledSeat === 'function' ? store.enabledSeat(seatId) : null;
      if (!seat) throw refuse(403, 'NOT_ALLOWED', 'Only the owner or an enabled agent seat can link an After photo.');
      const ch = store.channel(note.thread_channel_id);
      if (!ch || !store.visible(viewer || { seatId: seat.id }, ch)) {
        throw refuse(404, 'NOT_FOUND', 'That photo note was not found.');
      }
    }

    if (cleanAfterItem) {
      if (note.owner_item_id && cleanAfterItem === note.owner_item_id) {
        throw refuse(409, 'SAME_APPROVE_FORBIDDEN', 'An After photo belongs on the next Approve card, not the original open Approve.');
      }
      const afterItem = store.db.prepare("SELECT id, speaker_seat_id FROM owner_items WHERE id = ? AND is_check = 0 AND kind = 'ask'").get(cleanAfterItem);
      if (!afterItem) throw refuse(404, 'NOT_FOUND', 'That After Approve card was not found.');
      if (!fromOwner && (!afterItem.speaker_seat_id || afterItem.speaker_seat_id !== seatId)) {
        throw refuse(403, 'NOT_YOUR_ITEM', 'You can only link an After photo from your own Approve card.');
      }
      const att = store.db.prepare('SELECT id FROM owner_item_attachments WHERE id = ? AND owner_item_id = ?').get(cleanAfterAtt, cleanAfterItem);
      if (!att) throw refuse(404, 'ATTACHMENT_NOT_FOUND', 'That After photo does not belong to the specified Approve card.');
    } else {
      const afterMsg = typeof store.messageRow === 'function'
        ? store.messageRow(cleanAfterMsg)
        : store.db.prepare('SELECT * FROM messages WHERE id = ?').get(cleanAfterMsg);
      if (!afterMsg) throw refuse(404, 'NOT_FOUND', 'That After message was not found.');
      if (!fromOwner) {
        const afterCh = store.channel(afterMsg.channel_id);
        if (!afterCh || !store.visible(viewer || { seatId }, afterCh)) {
          throw refuse(404, 'NOT_FOUND', 'That After message was not found.');
        }
      }
      const att = store.db.prepare('SELECT id FROM attachments WHERE id = ? AND message_id = ?').get(cleanAfterAtt, cleanAfterMsg);
      if (!att) throw refuse(404, 'ATTACHMENT_NOT_FOUND', 'That After photo does not belong to the specified message.');
    }

    if (note.after_attachment_id) {
      const sameAfter = (note.after_owner_item_id || null) === cleanAfterItem
        && (note.after_message_id || null) === cleanAfterMsg
        && note.after_attachment_id === cleanAfterAtt;
      if (sameAfter) {
        return { note: formatPhotoNote(store, note, { role: 'after', fromOwner }), unchanged: true };
      }
      if (!fromOwner && note.after_by_seat_id && note.after_by_seat_id !== seatId) {
        throw refuse(409, 'AFTER_ALREADY_LINKED', 'Another agent already linked an After photo to this note.');
      }
    }

    const t = store.clock().toISOString();
    store.db.prepare(
      'UPDATE photo_notes SET after_owner_item_id = ?, after_attachment_id = ?, after_message_id = ?, after_by_seat_id = ?, after_at = ? WHERE id = ?',
    ).run(cleanAfterItem, cleanAfterAtt, cleanAfterMsg, seatId || null, t, cleanNoteId);
    store.touch();

    const updated = store.db.prepare('SELECT * FROM photo_notes WHERE id = ?').get(cleanNoteId);
    return { note: formatPhotoNote(store, updated, { role: 'after', fromOwner }), unchanged: false };
  });
}

function normalizeFixSpecs(fixesPhotoNoteId, fixesPhotoNoteIds) {
  const out = [];
  if (fixesPhotoNoteId != null && String(fixesPhotoNoteId).trim()) {
    out.push({ noteId: String(fixesPhotoNoteId).trim(), attachmentIndex: 0 });
  }
  if (Array.isArray(fixesPhotoNoteIds)) {
    for (const entry of fixesPhotoNoteIds.slice(0, 12)) {
      if (typeof entry === 'string' && entry.trim()) {
        out.push({ noteId: entry.trim(), attachmentIndex: 0 });
      } else if (entry && typeof entry === 'object' && typeof entry.noteId === 'string' && entry.noteId.trim()) {
        const idx = Number.isInteger(Number(entry.attachmentIndex)) && Number(entry.attachmentIndex) >= 0 ? Number(entry.attachmentIndex) : 0;
        out.push({ noteId: entry.noteId.trim(), attachmentIndex: idx });
      }
    }
  }
  return out;
}

export function linkExplicitAfterNotesForAsk(store, { askItem, fixesPhotoNoteId = null, fixesPhotoNoteIds = null, seatId, viewer } = {}) {
  const specs = normalizeFixSpecs(fixesPhotoNoteId, fixesPhotoNoteIds);
  if (!specs.length) return [];
  const atts = Array.isArray(askItem?.attachments) ? askItem.attachments : [];
  if (!atts.length) {
    throw refuse(422, 'AFTER_PHOTO_REQUIRED', 'Attach the replacement photo when linking fixesPhotoNoteId on an Approve.');
  }
  const linked = [];
  for (const spec of specs) {
    const att = atts[spec.attachmentIndex] || atts[0];
    if (!att?.id) throw refuse(422, 'ATTACHMENT_NOT_FOUND', 'No attachment at index ' + spec.attachmentIndex + ' for fixesPhotoNoteId.');
    linked.push(linkAfterPhoto(store, {
      noteId: spec.noteId,
      afterOwnerItemId: askItem.id,
      afterAttachmentId: att.id,
      seatId,
      viewer,
      fromOwner: false,
    }).note);
  }
  return linked;
}

export function linkExplicitAfterNotesForMessage(store, { message, fixesPhotoNoteId = null, fixesPhotoNoteIds = null, seatId = null, viewer = null, fromOwner = false } = {}) {
  const specs = normalizeFixSpecs(fixesPhotoNoteId, fixesPhotoNoteIds);
  if (!specs.length) return [];
  const atts = Array.isArray(message?.attachments) ? message.attachments : [];
  if (!atts.length) {
    throw refuse(422, 'AFTER_PHOTO_REQUIRED', 'Attach the replacement photo when linking fixesPhotoNoteId on a message.');
  }
  const linked = [];
  for (const spec of specs) {
    const att = atts[spec.attachmentIndex] || atts[0];
    if (!att?.id) throw refuse(422, 'ATTACHMENT_NOT_FOUND', 'No attachment at index ' + spec.attachmentIndex + ' for fixesPhotoNoteId.');
    linked.push(linkAfterPhoto(store, {
      noteId: spec.noteId,
      afterMessageId: message.id,
      afterAttachmentId: att.id,
      seatId,
      viewer,
      fromOwner,
    }).note);
  }
  return linked;
}

export function photoNotesByItems(store, itemIds) {
  const map = new Map();
  if (!itemIds?.length) return map;
  try {
    const rows = [];
    for (let i = 0; i < itemIds.length; i += 200) {
      const slice = JSON.stringify(itemIds.slice(i, i + 200));
      const found = store.db.prepare(
        `SELECT * FROM photo_notes
         WHERE owner_item_id IN (SELECT value FROM json_each(?))
            OR after_owner_item_id IN (SELECT value FROM json_each(?))
         ORDER BY created_at ASC, rowid ASC`,
      ).all(slice, slice);
      rows.push(...found);
    }
    if (!rows.length) return map;
    const wanted = new Set(itemIds);
    const cache = buildMetaCache(store, rows);
    for (const r of rows) {
      if (r.owner_item_id && wanted.has(r.owner_item_id)) {
        if (!map.has(r.owner_item_id)) map.set(r.owner_item_id, []);
        map.get(r.owner_item_id).push(formatPhotoNote(store, r, { role: 'before', fromOwner: true, metaCache: cache }));
      }
      if (r.after_owner_item_id && wanted.has(r.after_owner_item_id)) {
        if (!map.has(r.after_owner_item_id)) map.set(r.after_owner_item_id, []);
        map.get(r.after_owner_item_id).push(formatPhotoNote(store, r, { role: 'after', fromOwner: true, metaCache: cache }));
      }
    }
  } catch {   }
  return map;
}

export function itemPhotoNotes(store, itemId) {
  return photoNotesByItems(store, [itemId]).get(itemId) || [];
}

export function photoNotesByMessages(store, messageIds, { fromOwner = false } = {}) {
  const map = new Map();
  if (!messageIds?.length) return map;
  try {
    const rows = [];
    for (let i = 0; i < messageIds.length; i += 200) {
      const slice = JSON.stringify(messageIds.slice(i, i + 200));
      const found = store.db.prepare(
        `SELECT * FROM photo_notes
         WHERE parent_message_id IN (SELECT value FROM json_each(?))
            OR after_message_id IN (SELECT value FROM json_each(?))
         ORDER BY created_at ASC, rowid ASC`,
      ).all(slice, slice);
      rows.push(...found);
    }
    if (!rows.length) return map;
    const wanted = new Set(messageIds);
    const cache = buildMetaCache(store, rows);
    for (const r of rows) {
      if (r.parent_message_id && wanted.has(r.parent_message_id)) {
        if (!map.has(r.parent_message_id)) map.set(r.parent_message_id, []);
        map.get(r.parent_message_id).push(formatPhotoNote(store, r, { role: 'before', fromOwner, metaCache: cache }));
      }
      if (r.after_message_id && wanted.has(r.after_message_id)) {
        if (!map.has(r.after_message_id)) map.set(r.after_message_id, []);
        map.get(r.after_message_id).push(formatPhotoNote(store, r, { role: 'after', fromOwner, metaCache: cache }));
      }
    }
  } catch {}
  return map;
}

export function listPhotoNotes(store, { ownerItemId = null, parentMessageId = null, attachmentId = null, viewer = null, fromOwner = false } = {}) {
  ensurePhotoNotes(store);
  let rows = [];
  if (ownerItemId) {
    rows = store.db.prepare('SELECT * FROM photo_notes WHERE owner_item_id = ? OR after_owner_item_id = ? ORDER BY created_at ASC, rowid ASC').all(String(ownerItemId), String(ownerItemId));
  } else if (parentMessageId) {
    rows = store.db.prepare('SELECT * FROM photo_notes WHERE parent_message_id = ? OR after_message_id = ? ORDER BY created_at ASC, rowid ASC').all(String(parentMessageId), String(parentMessageId));
  } else if (attachmentId) {
    const aid = String(attachmentId);
    rows = store.db.prepare('SELECT * FROM photo_notes WHERE source_attachment_id = ? OR reply_attachment_id = ? OR after_attachment_id = ? ORDER BY created_at ASC, rowid ASC').all(aid, aid, aid);
  } else {
    rows = store.db.prepare('SELECT * FROM photo_notes ORDER BY created_at DESC, rowid DESC LIMIT 100').all();
  }
  if (!fromOwner) {
    rows = rows.filter((r) => {
      const ch = store.channel(r.thread_channel_id);
      return Boolean(ch && store.visible(viewer, ch));
    });
  }
  if (!rows.length) return { notes: [] };
  const cache = buildMetaCache(store, rows);
  return {
    notes: rows.map((r) => {
      const role = (ownerItemId && r.after_owner_item_id === ownerItemId) || (parentMessageId && r.after_message_id === parentMessageId)
        ? 'after'
        : 'before';
      return formatPhotoNote(store, r, { role, fromOwner, metaCache: cache });
    }),
  };
}
