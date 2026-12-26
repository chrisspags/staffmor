const CHUNK = 128;
const unique = (values) => [...new Set(values.filter(Boolean))];
function select(db, values, sql, visit) {
  const ids = unique(values);
  for (let start = 0; start < ids.length; start += CHUNK) {
    const part = ids.slice(start, start + CHUNK);
    const marks = part.map(() => '?').join(',');
    for (const row of db.prepare(sql(marks)).all(...part)) visit(row);
  }
}
export function readWorkItemMetadata(db, rows, memberId) {
  const ids = rows.map((r) => r.id);
  const out = Object.fromEntries(['deliveries', 'reports', 'answers', 'tasks', 'seats', 'claims', 'replies', 'edits', 'visibility', 'executionStops'].map((key) => [key, new Map()]));
  out.standing = new Set();
  try {
    select(db, rows.map(r => r.task_id || r.id), marks => `SELECT task_id, standing FROM task_standing WHERE task_id IN (${marks})`,
      r => { if (r.standing) out.standing.add(r.task_id); });
  } catch { out.standing = null; } // Older files retain the per-task fallback.
  select(db, rows.map(r=>r.task_id||r.id), marks=>`SELECT * FROM task_execution_stops WHERE task_id IN (${marks})`,r=>out.executionStops.set(r.task_id,r));
  select(db, ids, marks=>`SELECT * FROM task_edits WHERE message_id IN (${marks})`,r=>out.edits.set(r.message_id,r));
  select(db, ids, marks=>`SELECT * FROM task_visibility WHERE member_id='${(memberId||'').replaceAll("'","''")}' AND message_id IN (${marks})`,r=>out.visibility.set(r.message_id,r));
  select(db, ids, (marks) => `SELECT * FROM deliveries WHERE message_id IN (${marks})`, (r) => out.deliveries.set(r.message_id, r));
  select(db, ids, (marks) => `SELECT m.* FROM messages m JOIN
    (SELECT reply_to, max(seq) AS seq FROM messages INDEXED BY messages_replies_by_kind WHERE reply_to IN (${marks}) AND kind = 'report' GROUP BY reply_to) last
    ON m.seq = last.seq`, (r) => out.reports.set(r.reply_to, r));
  select(db, ids, (marks) => `SELECT m.* FROM messages m JOIN
    (SELECT reply_to, max(seq) AS seq FROM messages INDEXED BY messages_replies_by_kind WHERE reply_to IN (${marks}) AND kind = 'message' AND author = 'owner' GROUP BY reply_to) last
    ON m.seq = last.seq`, (r) => out.answers.set(r.reply_to, r));
  select(db, rows.map((r) => r.task_id), (marks) => `SELECT id, text, author FROM messages WHERE id IN (${marks})`, (r) => out.tasks.set(r.id, r));
  select(db, rows.map((r) => r.assignee_id), (marks) => `SELECT * FROM seats WHERE id IN (${marks})`, (r) => out.seats.set(r.id, r));
  select(db, ids, (marks) => `SELECT * FROM claims WHERE message_id IN (${marks}) AND ended_at IS NULL`, (r) => out.claims.set(r.message_id, r));
  select(db, ids, (marks) => `SELECT n.step_id, n.id, n.acked_at, m.id AS message_id, m.text, m.created_at
    FROM notices n JOIN messages m ON m.id = n.message_id
    WHERE n.step_id IN (${marks}) AND n.message_id != n.step_id ORDER BY n.seq`, (r) => {
      if (!out.replies.has(r.step_id)) out.replies.set(r.step_id, []);
      out.replies.get(r.step_id).push({ noticeId: r.id, messageId: r.message_id, text: r.text, at: r.created_at, acked: Boolean(r.acked_at) });
    });
  return out;
}
