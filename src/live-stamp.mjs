// messages_by_channel(channel_id, seq) can seek to each room's last row.
// Cache only these positions. Permissions and channel metadata may change
// even when the message stamp does not.
export function readRoomHeads(store) {
  return store.db.prepare(`
    SELECT c.id, (SELECT max(m.seq) FROM messages m WHERE m.channel_id = c.id) AS n
    FROM channels c ORDER BY n DESC
  `).all();
}

export function agentLiveStamp(store, viewer, heads) {
  const access = store.access();
  const channel = store.db.prepare('SELECT * FROM channels WHERE id = ?');
  for (const { id, n } of heads) {
    // The first visible head is the maximum. Empty rooms sort last.
    if (n == null || n <= 0) break;
    const room = channel.get(id);
    if (room && store.visible(viewer, room, access)) return 'a:' + n;
  }
  return 'a:0';
}
