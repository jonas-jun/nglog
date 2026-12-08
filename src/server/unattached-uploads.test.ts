import { describe, expect, it } from 'vitest';
import type { UploadManifest } from '../shared/upload-protocol';
import { manifestKey } from '../shared/media-keys';
import { createTestR2 } from '../test/fake-r2';
import { createTestD1 } from '../test/fake-d1';
import {
  deleteUnattachedUpload, listUnattachedUploads, oldEnoughUploads, UNATTACHED_MIN_AGE_MS,
} from './unattached-uploads';

const now = new Date('2026-12-08T03:00:00Z');
const old = new Date(now.getTime() - UNATTACHED_MIN_AGE_MS);
const recent = new Date(now.getTime() - UNATTACHED_MIN_AGE_MS + 1);
const ids = {
  orphan: '40000000-0000-4000-8000-000000000001',
  attached: '40000000-0000-4000-8000-000000000002',
  removed: '40000000-0000-4000-8000-000000000003',
  recent: '40000000-0000-4000-8000-000000000004',
  unfinished: '40000000-0000-4000-8000-000000000005',
};

function manifest(id: string, overrides: Partial<UploadManifest> = {}): UploadManifest {
  return {
    id, extension: 'jpg', recordedDate: '2026-11-30', takenAt: '2026-11-30T10:00:00+09:00',
    width: 1600, height: 1200, bytes: 1000, durationSec: null, previewBytes: [10, 5],
    uploadId: null, complete: true, ...overrides,
  };
}

function fakeBucket() {
  const r2 = createTestR2();
  function put(upload: UploadManifest, uploaded: Date) {
    r2.put(manifestKey(upload.id), JSON.stringify(upload), { uploaded });
    for (const key of [`originals/2026/11/${upload.id}.jpg`, `display/${upload.id}-1600.webp`, `display/${upload.id}-800.webp`]) {
      r2.put(key, '', { uploaded });
    }
  }
  return { ...r2, put };
}

function setup() {
  const { db, sqlite } = createTestD1();
  const r2 = fakeBucket();
  r2.put(manifest(ids.orphan), old);
  r2.put(manifest(ids.attached), old);
  r2.put(manifest(ids.removed), old);
  r2.put(manifest(ids.recent), recent);
  r2.put(manifest(ids.unfinished, { complete: false, uploadId: 'multipart-1' }), new Date(old.getTime() - 1000));

  const timestamp = '2026-12-01T00:00:00Z';
  sqlite.prepare(`INSERT INTO entries (id, recorded_date, title, content, author, created_at, updated_at)
    VALUES ('50000000-0000-4000-8000-000000000001', '2026-12-01', '기록', '', '아빠', ?, ?)`).run(timestamp, timestamp);
  const insertMedia = sqlite.prepare(`INSERT INTO media (id, entry_id, position, kind, original_key, mime_type, bytes,
    width, height, created_at, deleted_at) VALUES (?, '50000000-0000-4000-8000-000000000001', ?, 'photo', ?, 'image/jpeg', 1000, 1600, 1200, ?, ?)`);
  insertMedia.run(ids.attached, 0, `originals/2026/11/${ids.attached}.jpg`, timestamp, null);
  // 기록에서 뺀 첨부도 원본 보존 대상이라 "연결됨"으로 본다.
  insertMedia.run(ids.removed, 1, `originals/2026/11/${ids.removed}.jpg`, timestamp, timestamp);
  return { db, sqlite, ...r2 };
}

describe('oldEnoughUploads', () => {
  it('24시간이 지난 매니페스트만 고르고 형식이 다른 키는 무시한다', () => {
    expect(oldEnoughUploads([
      { key: manifestKey(ids.orphan), uploaded: old },
      { key: manifestKey(ids.recent), uploaded: recent },
      { key: '_uploads/not-a-uuid.json', uploaded: old },
      { key: `_uploads/${ids.orphan}.txt`, uploaded: old },
    ], now)).toEqual([{ id: ids.orphan, uploaded: old }]);
  });
});

describe('listUnattachedUploads', () => {
  it('media 행이 없고 하루가 지난 업로드만 최근 것부터 보여준다', async () => {
    const { db, sqlite, bucket } = setup();
    try {
      const { uploads, more } = await listUnattachedUploads(db, bucket, now);
      expect(uploads.map(({ id, complete }) => [id, complete])).toEqual([
        [ids.orphan, true],
        [ids.unfinished, false],
      ]);
      expect(uploads[0]).toMatchObject({ kind: 'photo', uploadedDate: '2026-12-07', takenAt: '2026-11-30T10:00:00+09:00' });
      expect(more).toBe(0);
    } finally {
      sqlite.close();
    }
  });
});

describe('deleteUnattachedUpload', () => {
  it('원본·사본·매니페스트를 지우고, 끝나지 않은 멀티파트는 중단한다', async () => {
    const { db, sqlite, bucket, objects, aborted } = setup();
    try {
      expect(await deleteUnattachedUpload(db, bucket, ids.orphan, now)).toBe('deleted');
      expect([...objects.keys()].filter((key) => key.includes(ids.orphan))).toEqual([]);

      expect(await deleteUnattachedUpload(db, bucket, ids.unfinished, now)).toBe('deleted');
      expect(aborted).toEqual(['multipart-1']);
    } finally {
      sqlite.close();
    }
  });

  it('연결된 파일, 하루가 안 된 파일, 없는 파일은 건드리지 않는다', async () => {
    const { db, sqlite, bucket, objects } = setup();
    try {
      const before = objects.size;
      expect(await deleteUnattachedUpload(db, bucket, ids.attached, now)).toBe('attached');
      expect(await deleteUnattachedUpload(db, bucket, ids.removed, now)).toBe('attached');
      expect(await deleteUnattachedUpload(db, bucket, ids.recent, now)).toBe('recent');
      expect(await deleteUnattachedUpload(db, bucket, '40000000-0000-4000-8000-00000000ffff', now)).toBe('missing');
      expect(objects.size).toBe(before);
    } finally {
      sqlite.close();
    }
  });
});
