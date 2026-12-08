import type { MediaRow } from '../shared/types';

export interface MediaAccess {
  originalKey: string;
  kind: MediaRow['kind'];
  mimeType: string;
  /** 기록에서 뺐거나 기록이 휴지통에 있으면 화면에 내보내지 않는다. */
  hidden: boolean;
}

/** 미디어 경로가 파일을 내보낼 때 쓰는 정보. 연결된 기록이 없으면 null. */
export async function getMediaAccess(db: D1Database, id: string): Promise<MediaAccess | null> {
  const row = await db.prepare(
    `SELECT m.original_key, m.kind, m.mime_type, m.deleted_at, e.deleted_at AS entry_deleted_at
     FROM media m JOIN entries e ON e.id = m.entry_id
     WHERE m.id = ?`,
  ).bind(id).first<Pick<MediaRow, 'original_key' | 'kind' | 'mime_type' | 'deleted_at'> & { entry_deleted_at: string | null }>();
  return row && {
    originalKey: row.original_key,
    kind: row.kind,
    mimeType: row.mime_type,
    hidden: Boolean(row.deleted_at || row.entry_deleted_at),
  };
}

/** 백업은 휴지통·뺀 첨부까지 모두 포함하므로 삭제 여부와 관계없이 찾는다. */
export function getBackupMedia(db: D1Database, id: string) {
  return db.prepare('SELECT id, kind, original_key, bytes FROM media WHERE id = ?')
    .bind(id).first<Pick<MediaRow, 'id' | 'kind' | 'original_key' | 'bytes'>>();
}
