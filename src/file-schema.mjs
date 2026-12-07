export const FILE_ATTACHMENT_MAX_BYTES = 32 * 1024 * 1024;
export const FILE_STORAGE_LIMITS = { originalBytes: 2 * 1024 * 1024 * 1024, textBytes: 32 * 1024 * 1024, maxEntries: 10000 };
export const FILE_ATTACHMENT_SQL=`CREATE TABLE file_attachments(
 id TEXT PRIMARY KEY,message_id TEXT NOT NULL REFERENCES messages(id),position INTEGER NOT NULL,
 name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL CHECK(size>0 AND size<=33554432),
 sha256 TEXT NOT NULL,metadata TEXT NOT NULL,text_sha256 TEXT,text_size INTEGER,
 created_at TEXT NOT NULL,UNIQUE(message_id,position));
CREATE INDEX file_attachments_by_message ON file_attachments(message_id,position);`;

export function widenFileAttachments(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='file_attachments'").get();
  if (!row || !/size\s*<=\s*8388608\b/.test(row.sql)) return false;
  const table = FILE_ATTACHMENT_SQL.slice(0, FILE_ATTACHMENT_SQL.indexOf('CREATE INDEX')).replace('CREATE TABLE file_attachments(', 'CREATE TABLE file_attachments_32m(');
  const cols = 'id,message_id,position,name,mime,size,sha256,metadata,text_sha256,text_size,created_at';
  const digest = () => db.prepare('SELECT count(*) AS n, coalesce(group_concat(' + cols.split(',').map(c => 'quote(' + c + ')').join("||'|'||") + ", char(10)),'') AS rows FROM (SELECT * FROM file_attachments ORDER BY id)").get();
  db.exec('BEGIN IMMEDIATE');
  try {
    const before = digest();
    db.exec(table);
    db.exec('INSERT INTO file_attachments_32m(' + cols + ') SELECT ' + cols + ' FROM file_attachments');
    db.exec('DROP TABLE file_attachments; ALTER TABLE file_attachments_32m RENAME TO file_attachments;');
    db.exec('CREATE INDEX file_attachments_by_message ON file_attachments(message_id,position);');
    const after = digest();
    if (after.n !== before.n || after.rows !== before.rows) throw new Error('file_attachments rows changed during the 32 MiB rebuild (' + before.n + ' before, ' + after.n + ' after)');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return true;
}
