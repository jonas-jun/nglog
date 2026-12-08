import { describe, expect, it } from 'vitest';
import { createTestR2 } from '../test/fake-r2';
import {
  createEntry, getEntry, listEntries, listTrash, resolveAttachments, restoreEntry, trashEntry, updateEntry,
} from './entries';
import type { EntryFields } from '../shared/entry-form';
import type { UploadManifest } from '../shared/upload-protocol';
import { manifestKey } from '../shared/media-keys';
import { createTestD1 } from '../test/fake-d1';

// 리팩터링 안전망(#11): 기록 저장·버전 충돌·첨부 연결·휴지통의 현재 동작을 고정한다.

const entryId = '60000000-0000-4000-8000-000000000001';
const otherEntryId = '60000000-0000-4000-8000-000000000002';
const media = (n: number) => `70000000-0000-4000-8000-00000000000${n}`;
const fields: EntryFields = {
  recordedDate: '2026-12-01', title: '첫 기록', content: '본문', milestoneLabel: '', author: '아빠',
};

function manifest(id: string, overrides: Partial<UploadManifest> = {}): UploadManifest {
  return {
    id, extension: 'jpg', recordedDate: '2026-12-01', takenAt: null, width: 1600, height: 1200,
    bytes: 1000, durationSec: null, previewBytes: [10, 5], uploadId: null, complete: true, ...overrides,
  };
}

function setup(uploads: UploadManifest[] = [1, 2, 3, 4].map((n) => manifest(media(n)))) {
  const { db, sqlite } = createTestD1();
  const r2 = createTestR2();
  for (const upload of uploads) r2.put(manifestKey(upload.id), JSON.stringify(upload));
  return { db, sqlite, bucket: r2.bucket };
}

async function attach(db: D1Database, bucket: R2Bucket, ids: string[], current: Awaited<ReturnType<typeof getEntry>>) {
  const resolved = await resolveAttachments(db, bucket, ids, current?.entry.media ?? []);
  if (resolved.includes(null)) throw new Error('연결할 수 없는 첨부가 있습니다.');
  return resolved.filter((attachment) => attachment !== null);
}

describe('entries', () => {
  it('새 기록과 첨부를 함께 저장하고 순서대로 읽는다', async () => {
    const { db, sqlite, bucket } = setup();
    try {
      await createEntry(db, entryId, fields, await attach(db, bucket, [media(2), media(1)], null));
      const saved = await getEntry(db, entryId);
      expect(saved?.entry).toMatchObject({ id: entryId, title: '첫 기록', milestoneLabel: null });
      expect(saved?.entry.media.map(({ id, position }) => [id, position])).toEqual([[media(2), 0], [media(1), 1]]);
      expect(saved?.version).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect((await listEntries(db)).map(({ id }) => id)).toEqual([entryId]);
    } finally {
      sqlite.close();
    }
  });

  it('수정에서 순서 변경·첨부 빼기·새 첨부를 한 번에 반영하고, 뺀 첨부는 소프트 삭제한다', async () => {
    const { db, sqlite, bucket } = setup();
    try {
      await createEntry(db, entryId, fields, await attach(db, bucket, [media(1), media(2)], null));
      const before = await getEntry(db, entryId);
      const next = await attach(db, bucket, [media(3), media(2)], before);
      expect(await updateEntry(db, entryId, before!.version, { ...fields, title: '고친 기록' }, next)).toBe(true);

      const after = await getEntry(db, entryId);
      expect(after?.entry.title).toBe('고친 기록');
      expect(after?.entry.media.map(({ id, position }) => [id, position])).toEqual([[media(3), 0], [media(2), 1]]);
      expect(after!.version > before!.version).toBe(true);
      const removed = sqlite.prepare('SELECT deleted_at FROM media WHERE id = ?').get(media(1)) as { deleted_at: string | null };
      expect(removed.deleted_at).not.toBeNull();
    } finally {
      sqlite.close();
    }
  });

  it('오래된 버전으로는 기록과 첨부를 바꾸지 않는다', async () => {
    const { db, sqlite, bucket } = setup();
    try {
      await createEntry(db, entryId, fields, await attach(db, bucket, [media(1)], null));
      const saved = await getEntry(db, entryId);
      const next = await attach(db, bucket, [media(2)], saved);
      expect(await updateEntry(db, entryId, '2000-01-01T00:00:00.000Z', { ...fields, title: '덮어쓰기' }, next)).toBe(false);
      expect(await getEntry(db, entryId)).toEqual(saved);
    } finally {
      sqlite.close();
    }
  });

  it('다른 기록이 쓰는 파일과 업로드가 끝나지 않은 파일은 연결하지 않는다', async () => {
    const { db, sqlite, bucket } = setup([manifest(media(1)), manifest(media(2), { complete: false })]);
    try {
      await createEntry(db, otherEntryId, fields, await attach(db, bucket, [media(1)], null));
      expect(await resolveAttachments(db, bucket, [media(1), media(2), media(9)], [])).toEqual([null, null, null]);
    } finally {
      sqlite.close();
    }
  });

  it('휴지통으로 보내면 목록에서 빠지고, 삭제 시각을 버전으로 복구한다', async () => {
    const { db, sqlite, bucket } = setup();
    try {
      await createEntry(db, entryId, fields, await attach(db, bucket, [media(1)], null));
      const saved = await getEntry(db, entryId);
      expect(await trashEntry(db, entryId, '2000-01-01T00:00:00.000Z')).toBe(false);
      expect(await trashEntry(db, entryId, saved!.version)).toBe(true);
      expect(await listEntries(db)).toEqual([]);
      expect(await getEntry(db, entryId)).toBeNull();

      const [trashed] = await listTrash(db);
      expect(trashed).toMatchObject({ id: entryId, title: '첫 기록', recordedDate: '2026-12-01' });
      expect(await restoreEntry(db, entryId, '2000-01-01T00:00:00.000Z')).toBe(false);
      expect(await restoreEntry(db, entryId, trashed.deletedAt)).toBe(true);
      expect((await getEntry(db, entryId))?.entry.media.map(({ id }) => id)).toEqual([media(1)]);
    } finally {
      sqlite.close();
    }
  });

  it('목록은 날짜 최신순이고 뺀 첨부는 보여주지 않는다', async () => {
    const { db, sqlite, bucket } = setup();
    try {
      await createEntry(db, entryId, fields, await attach(db, bucket, [media(1), media(2)], null));
      await createEntry(db, otherEntryId, { ...fields, recordedDate: '2026-12-05' }, []);
      const saved = await getEntry(db, entryId);
      await updateEntry(db, entryId, saved!.version, fields, await attach(db, bucket, [media(2)], saved));
      const entries = await listEntries(db);
      expect(entries.map(({ id }) => id)).toEqual([otherEntryId, entryId]);
      expect(entries[1].media.map(({ id }) => id)).toEqual([media(2)]);
    } finally {
      sqlite.close();
    }
  });
});
