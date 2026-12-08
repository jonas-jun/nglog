import type { EntryFields } from '../shared/entry-form';
import { mediaKey } from '../shared/media-keys';
import { mediaKind, mediaType } from '../shared/media-types';
import { type UploadManifest } from '../shared/upload-protocol';
import { readManifest } from './r2';
import type { Entry, EntryRow, Media } from '../shared/types';

const entryFields = 'id, recorded_date, title, content, milestone_label, author';
const mediaFields = 'id, entry_id, position, kind, width, height';
type EntryData = Pick<EntryRow, 'id' | 'recorded_date' | 'title' | 'content' | 'milestone_label' | 'author'>;
type MediaData = Media & { entry_id: string };
export type EntryAttachment = { media: Media; manifest?: UploadManifest };

function toEntry(row: EntryData, media: Media[]): Entry {
  return {
    id: row.id, recordedDate: row.recorded_date, title: row.title, content: row.content,
    milestoneLabel: row.milestone_label, author: row.author, media,
  };
}

export async function listEntries(db: D1Database) {
  const [entries, photos] = await db.batch([
    db.prepare(`SELECT ${entryFields} FROM entries WHERE deleted_at IS NULL
      ORDER BY recorded_date DESC, created_at DESC, id DESC`),
    db.prepare(`SELECT ${mediaFields} FROM media WHERE deleted_at IS NULL
      AND entry_id IN (SELECT id FROM entries WHERE deleted_at IS NULL)
      ORDER BY entry_id, position, id`),
  ]);
  const grouped = new Map<string, Media[]>();
  for (const { entry_id, ...media } of photos.results as MediaData[]) {
    const group = grouped.get(entry_id);
    if (group) group.push(media);
    else grouped.set(entry_id, [media]);
  }
  return (entries.results as EntryData[]).map((row) => toEntry(row, grouped.get(row.id) ?? []));
}

export async function getEntry(db: D1Database, id: string) {
  const [entries, photos] = await db.batch([
    db.prepare(`SELECT ${entryFields}, updated_at FROM entries WHERE id = ? AND deleted_at IS NULL`).bind(id),
    db.prepare(`SELECT ${mediaFields} FROM media WHERE entry_id = ? AND deleted_at IS NULL
      ORDER BY position, id`).bind(id),
  ]);
  const row = entries.results[0] as (EntryData & Pick<EntryRow, 'updated_at'>) | undefined;
  return row ? { entry: toEntry(row, photos.results as Media[]), version: row.updated_at } : null;
}

export async function resolveAttachments(db: D1Database, bucket: R2Bucket, ids: string[], current: Media[]) {
  const existing = new Map(current.map((media) => [media.id, media]));
  const pending = ids.filter((id) => !existing.has(id));
  const claimed = new Set<string>();
  if (pending.length) {
    const rows = await db.prepare(`SELECT id FROM media WHERE id IN (${pending.map(() => '?').join(', ')})`)
      .bind(...pending).all<{ id: string }>();
    for (const row of rows.results) claimed.add(row.id);
  }
  return Promise.all(ids.map(async (id, position): Promise<EntryAttachment | null> => {
    const media = existing.get(id);
    if (media) return { media: { ...media, position } };
    if (claimed.has(id)) return null;
    const manifest = await readManifest(bucket, id);
    if (!manifest?.complete) return null;
    return { media: { id, position, kind: mediaKind(manifest.extension), width: manifest.width, height: manifest.height }, manifest };
  }));
}

const activeVersion = 'SELECT 1 FROM entries WHERE id = ? AND updated_at = ? AND deleted_at IS NULL';

function nextTimestamp(version: string) {
  return new Date(Math.max(Date.now(), Date.parse(version) + 1)).toISOString();
}

function insertAttachment(db: D1Database, id: string, upload: UploadManifest, position: number, timestamp: string, version: string) {
  return db.prepare(`
    INSERT INTO media (id, entry_id, position, kind, original_key, mime_type,
      bytes, width, height, duration_sec, taken_at, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (${activeVersion})
  `).bind(upload.id, id, position, mediaKind(upload.extension), mediaKey(upload, 'original'),
    mediaType(upload.extension), upload.bytes, upload.width, upload.height, upload.durationSec,
    upload.takenAt, timestamp, id, version);
}

export async function createEntry(db: D1Database, id: string, fields: EntryFields, attachments: EntryAttachment[]) {
  const timestamp = new Date().toISOString();
  const { recordedDate, title, content, milestoneLabel, author } = fields;
  await db.batch([
    db.prepare(`INSERT INTO entries (id, recorded_date, title, content, milestone_label, author, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, recordedDate, title, content, milestoneLabel || null, author, timestamp, timestamp),
    ...attachments.flatMap(({ media, manifest }) => manifest ? [insertAttachment(db, id, manifest, media.position, timestamp, timestamp)] : []),
  ]);
}

export async function updateEntry(db: D1Database, id: string, version: string, fields: EntryFields, attachments: EntryAttachment[]) {
  const timestamp = nextTimestamp(version);
  const { recordedDate, title, content, milestoneLabel, author } = fields;
  const mediaIds = attachments.map(({ media }) => media.id);
  const keep = mediaIds.length ? `AND id NOT IN (${mediaIds.map(() => '?').join(', ')})` : '';

  // D1 배치가 끝날 때까지 같은 버전으로 첨부를 갱신할 수 있도록 기록 수정은 마지막에 한다.
  const statements = [
    db.prepare(`UPDATE media SET deleted_at = ? WHERE entry_id = ? AND deleted_at IS NULL ${keep}
      AND EXISTS (${activeVersion})`).bind(timestamp, id, ...mediaIds, id, version),
    ...attachments.map(({ media, manifest }) => {
      if (!manifest) {
        return db.prepare(`UPDATE media SET position = ? WHERE id = ? AND entry_id = ? AND deleted_at IS NULL
          AND EXISTS (${activeVersion})`).bind(media.position, media.id, id, id, version);
      }
      return insertAttachment(db, id, manifest, media.position, timestamp, version);
    }),
    db.prepare(`UPDATE entries SET recorded_date = ?, title = ?, content = ?, milestone_label = ?, author = ?, updated_at = ?
      WHERE id = ? AND updated_at = ? AND deleted_at IS NULL`)
      .bind(recordedDate, title, content, milestoneLabel || null, author, timestamp, id, version),
  ];
  const results = await db.batch(statements);
  return results.at(-1)?.meta.changes === 1;
}

export interface TrashItem {
  id: string;
  recordedDate: string;
  title: string;
  /** 복구할 때 버전으로 쓴다. */
  deletedAt: string;
}

export async function listTrash(db: D1Database): Promise<TrashItem[]> {
  const { results } = await db.prepare(`SELECT id, recorded_date, title, deleted_at FROM entries
    WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC`)
    .all<Pick<EntryRow, 'id' | 'recorded_date' | 'title'> & { deleted_at: string }>();
  return results.map((row) => ({ id: row.id, recordedDate: row.recorded_date, title: row.title, deletedAt: row.deleted_at }));
}

export async function trashEntry(db: D1Database, id: string, version: string) {
  const timestamp = nextTimestamp(version);
  const result = await db.prepare(`UPDATE entries SET deleted_at = ?, updated_at = ?
    WHERE id = ? AND deleted_at IS NULL AND updated_at = ?`).bind(timestamp, timestamp, id, version).run();
  return result.meta.changes === 1;
}

export async function restoreEntry(db: D1Database, id: string, version: string) {
  const timestamp = nextTimestamp(version);
  const result = await db.prepare(`UPDATE entries SET deleted_at = NULL, updated_at = ?
    WHERE id = ? AND deleted_at = ?`).bind(timestamp, id, version).run();
  return result.meta.changes === 1;
}
