import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../lib/auth';
import { mediaKey, type UploadManifest } from '../lib/media-upload';
import { manifestKey } from '../lib/r2-upload';
import { createTestD1 } from '../lib/test-d1';
import { env } from './cloudflare-workers';
import { createTestR2 } from './r2';
import { GET } from '../pages/media/[id]/[variant]';

// 리팩터링 안전망(#11): 미디어 접근 규칙을 고정한다.

const entryId = '80000000-0000-4000-8000-000000000001';
const ids = {
  photo: '90000000-0000-4000-8000-000000000001',
  video: '90000000-0000-4000-8000-000000000002',
  removed: '90000000-0000-4000-8000-000000000003',
  pending: '90000000-0000-4000-8000-000000000004',
  unfinished: '90000000-0000-4000-8000-000000000005',
};
const timestamp = '2026-12-01T00:00:00Z';

function upload(id: string, extension: UploadManifest['extension'], complete = true): UploadManifest {
  return {
    id, extension, recordedDate: '2026-12-01', takenAt: null, width: 1600, height: 1200, bytes: 4,
    durationSec: extension === 'mp4' ? 3 : null, previewBytes: extension === 'mp4' ? [4] : [4, 4],
    uploadId: null, complete,
  };
}

let sqlite: ReturnType<typeof createTestD1>['sqlite'];

beforeEach(() => {
  const d1 = createTestD1();
  sqlite = d1.sqlite;
  const r2 = createTestR2();
  sqlite.prepare(`INSERT INTO entries (id, recorded_date, title, content, author, created_at, updated_at)
    VALUES (?, '2026-12-01', '기록', '', '아빠', ?, ?)`).run(entryId, timestamp, timestamp);
  const insert = sqlite.prepare(`INSERT INTO media (id, entry_id, position, kind, original_key, mime_type, bytes,
    width, height, created_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, 4, 1600, 1200, ?, ?)`);
  insert.run(ids.photo, entryId, 0, 'photo', mediaKey(upload(ids.photo, 'jpg'), 'original'), 'image/jpeg', timestamp, null);
  insert.run(ids.video, entryId, 1, 'video', mediaKey(upload(ids.video, 'mp4'), 'original'), 'video/mp4', timestamp, null);
  insert.run(ids.removed, entryId, 2, 'photo', mediaKey(upload(ids.removed, 'jpg'), 'original'), 'image/jpeg', timestamp, timestamp);

  for (const file of [upload(ids.photo, 'jpg'), upload(ids.video, 'mp4'), upload(ids.removed, 'jpg'),
    upload(ids.pending, 'jpg'), upload(ids.unfinished, 'jpg', false)]) {
    r2.put(manifestKey(file.id), JSON.stringify(file));
    r2.put(mediaKey(file, 'original'), 'orig');
    for (const target of file.extension === 'mp4' ? ['poster'] as const : ['1600', '800'] as const) {
      r2.put(mediaKey(file.id, target), 'webp');
    }
  }
  env.DB = d1.db;
  env.MEDIA = r2.bucket;
});
afterEach(() => sqlite.close());

async function status(role: Role | null, id: string, variant: string, headers: Record<string, string> = {}) {
  const request = new Request(`https://nglog.test/media/${id}/${variant}`, { headers });
  const response = await GET({ locals: { role }, params: { id, variant }, request } as never);
  return response.status;
}

describe('미디어 경로', () => {
  it('로그인하지 않으면 401', async () => {
    expect(await status(null, ids.photo, '800')).toBe(401);
  });

  it('사진은 화면용 사본만, 영상은 원본과 대표 사진만 준다', async () => {
    expect(await status('family', ids.photo, '800')).toBe(200);
    expect(await status('family', ids.photo, '1600')).toBe(200);
    expect(await status('family', ids.photo, 'original')).toBe(404);
    expect(await status('family', ids.photo, 'poster')).toBe(404);
    expect(await status('family', ids.video, 'original')).toBe(200);
    expect(await status('family', ids.video, 'poster')).toBe(200);
    expect(await status('family', ids.video, '800')).toBe(404);
    expect(await status('family', ids.video, 'original', { Range: 'bytes=0-1' })).toBe(206);
  });

  it('기록에서 뺀 첨부와 휴지통 기록의 첨부는 404', async () => {
    expect(await status('admin', ids.removed, '800')).toBe(404);
    sqlite.prepare('UPDATE entries SET deleted_at = ?').run(timestamp);
    expect(await status('admin', ids.photo, '800')).toBe(404);
  });

  it('기록에 연결되기 전 업로드는 관리자만, 업로드가 끝난 것만 볼 수 있다', async () => {
    expect(await status('admin', ids.pending, '800')).toBe(200);
    expect(await status('family', ids.pending, '800')).toBe(404);
    expect(await status('admin', ids.unfinished, '800')).toBe(404);
  });

  it('형식이 다른 ID와 변형 이름은 404', async () => {
    expect(await status('admin', 'not-a-uuid', '800')).toBe(404);
    expect(await status('admin', ids.photo, 'thumb')).toBe(404);
  });
});
