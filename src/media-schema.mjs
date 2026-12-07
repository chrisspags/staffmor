export const NEW_MEDIA_STORAGE_LIMITS={originalBytes:8*1024*1024*1024,previewBytes:32*1024*1024};
export const ORIGINAL_MEDIA_SQL = `
CREATE TABLE original_media (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id),
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL CHECK(mime IN ('image/heic','video/mp4','video/quicktime')),
  size INTEGER NOT NULL CHECK(size > 0 AND size <= 1073741824),
  sha256 TEXT NOT NULL,
  metadata TEXT NOT NULL,
  preview_sha256 TEXT NOT NULL,
  preview_size INTEGER NOT NULL CHECK(preview_size > 0 AND preview_size <= 2097152),
  created_at TEXT NOT NULL,
  UNIQUE(message_id,position)
);
CREATE INDEX original_media_by_message ON original_media(message_id,position);
`;
export function widenOriginalMedia(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='original_media'").get();
  if (!row || !row.sql.includes('size <= 33554432')) return false;
  const table = ORIGINAL_MEDIA_SQL.slice(0, ORIGINAL_MEDIA_SQL.indexOf('CREATE INDEX')).replace('CREATE TABLE original_media (', 'CREATE TABLE original_media_1115vid2 (');
  const cols = 'id,message_id,position,name,mime,size,sha256,metadata,preview_sha256,preview_size,created_at';
  const digest = () => db.prepare('SELECT count(*) AS n, coalesce(group_concat(' + cols.split(',').map(c => 'quote(' + c + ')').join("||'|'||") + ", char(10)),'') AS rows FROM (SELECT * FROM original_media ORDER BY id)").get();
  db.exec('BEGIN IMMEDIATE');
  try {
    const before = digest();
    db.exec(table);
    db.exec('INSERT INTO original_media_1115vid2(' + cols + ') SELECT ' + cols + ' FROM original_media');
    db.exec('DROP TABLE original_media; ALTER TABLE original_media_1115vid2 RENAME TO original_media;');
    db.exec('CREATE INDEX original_media_by_message ON original_media(message_id,position);');
    const after = digest();
    if (after.n !== before.n || after.rows !== before.rows) throw new Error('original_media rows changed during the 1 GiB rebuild (' + before.n + ' before, ' + after.n + ' after)');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return true;
}
