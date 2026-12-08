import { describe, expect, it } from 'vitest';
import { backupMediaKey, backupMediaTargets } from '../shared/backup-format';
import { mediaKey } from '../shared/media-keys';
import { type UploadManifest } from '../shared/upload-protocol';
import { manifestKey } from '../shared/media-keys';

// 리팩터링 안전망(#11): R2 키 구조는 운영 데이터와 백업 ZIP 경로가 의존하므로 바꾸지 않는다.

const id = 'a0000000-0000-4000-8000-000000000001';
const upload = {
  id, extension: 'heic', recordedDate: '2026-04-27', takenAt: null, width: 1, height: 1, bytes: 1,
  durationSec: null, previewBytes: [1, 1], uploadId: null, complete: true,
} satisfies UploadManifest;

describe('R2 키 구조', () => {
  it('원본·화면용 사본·대표 사진·업로드 정보 경로', () => {
    expect(mediaKey(upload, 'original')).toBe(`originals/2026/04/${id}.heic`);
    expect(mediaKey(id, '1600')).toBe(`display/${id}-1600.webp`);
    expect(mediaKey(id, '800')).toBe(`display/${id}-800.webp`);
    expect(mediaKey(id, 'poster')).toBe(`posters/${id}.webp`);
    expect(manifestKey(id)).toBe(`_uploads/${id}.json`);
  });

  it('백업 ZIP에는 R2와 같은 경로로 넣는다', () => {
    const row = { id, original_key: `originals/2026/04/${id}.heic` };
    expect(backupMediaTargets('photo')).toEqual(['original', '1600', '800']);
    expect(backupMediaTargets('video')).toEqual(['original', 'poster']);
    expect(backupMediaKey(row, 'original')).toBe(row.original_key);
    expect(backupMediaKey(row, '800')).toBe(`display/${id}-800.webp`);
  });
});
