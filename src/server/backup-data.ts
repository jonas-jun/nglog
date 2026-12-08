import type { BackupCapsule, BackupData } from '../shared/backup-format';
import { encryptCapsule } from './capsule-crypto';
import { capsuleDue } from './capsules';
import type { EntryRow, MediaRow, SettingRow, TimeCapsuleRow } from '../shared/types';

export type BackupResult = { data: BackupData } | { error: 'missing-key' };

/**
 * 백업 JSON(v2)을 만든다. 잠긴 편지 본문은 평문으로 응답에 넣지 않고 capsuleKey로 암호화한다.
 * 잠긴 편지가 있는데 키가 없으면 백업을 만들지 않는다.
 */
export async function readBackupData(db: D1Database, today: string, capsuleKey: Buffer | null): Promise<BackupResult> {
  const [entries, media, capsules, settings] = await db.batch([
    db.prepare('SELECT * FROM entries ORDER BY recorded_date, created_at, id'),
    db.prepare('SELECT * FROM media ORDER BY entry_id, position, id'),
    db.prepare(`SELECT *, (${capsuleDue}) AS opened FROM time_capsules ORDER BY unlock_date, id`).bind(today),
    db.prepare('SELECT * FROM settings ORDER BY key'),
  ]);

  const rows = capsules.results as (TimeCapsuleRow & { opened: number | null })[];
  if (!capsuleKey && rows.some(({ opened }) => opened !== 1)) return { error: 'missing-key' };

  const timeCapsules = await Promise.all(rows.map(async ({ opened, ...capsule }): Promise<BackupCapsule> => {
    if (opened === 1) return { ...capsule, content_encrypted: null };
    return { ...capsule, content: null, content_encrypted: await encryptCapsule(capsuleKey!, capsule, capsule.content) };
  }));

  return {
    data: {
      format_version: 2,
      entries: entries.results as EntryRow[],
      media: media.results as MediaRow[],
      time_capsules: timeCapsules,
      settings: settings.results as SettingRow[],
    },
  };
}
