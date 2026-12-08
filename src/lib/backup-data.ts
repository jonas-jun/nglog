import type { BackupData } from './backup';
import { capsuleDue } from './capsules';
import type { EntryRow, MediaRow, SettingRow, TimeCapsuleRow } from './types';

type BackupCapsule = Omit<TimeCapsuleRow, 'content'> & { content: string | null };

export async function readBackupData(db: D1Database, today: string): Promise<BackupData | null> {
  const [entries, media, capsules, settings] = await db.batch([
    db.prepare('SELECT * FROM entries ORDER BY recorded_date, created_at, id'),
    db.prepare('SELECT * FROM media ORDER BY entry_id, position, id'),
    db.prepare(`SELECT id, sender_name, title, unlock_date, created_at, updated_at, deleted_at,
      CASE WHEN ${capsuleDue} THEN content END AS content
      FROM time_capsules ORDER BY unlock_date, id`).bind(today),
    db.prepare('SELECT * FROM settings ORDER BY key'),
  ]);
  const timeCapsules = (capsules.results as BackupCapsule[])
    .filter((capsule): capsule is TimeCapsuleRow => capsule.content !== null);
  // 잠긴 본문을 제외한 파일은 완전한 복원에 사용할 수 없다.
  if (timeCapsules.length !== capsules.results.length) return null;
  return {
    format_version: 1,
    entries: entries.results as EntryRow[],
    media: media.results as MediaRow[],
    time_capsules: timeCapsules,
    settings: settings.results as SettingRow[],
  };
}
