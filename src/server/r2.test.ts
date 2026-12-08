import { expect, it, vi } from 'vitest';
import { PART_BYTES, type UploadManifest } from '../shared/upload-protocol';
import { verifyOriginal } from './r2';

it('멀티파트 완료 응답에 메타데이터가 없으면 저장된 원본으로 확인한다', async () => {
  const upload: UploadManifest = {
    id: '3ebdf34a-5cbc-48a3-8f6a-9855fc9fd019',
    extension: 'mp4',
    recordedDate: '2026-12-08',
    takenAt: null,
    width: 320,
    height: 240,
    bytes: PART_BYTES + 10,
    durationSec: 1,
    previewBytes: [100],
    uploadId: 'multipart-id',
    complete: false,
  };
  const parts = [{ partNumber: 1, etag: 'part-one' }, { partNumber: 2, etag: 'part-two' }];
  const head = vi.fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ size: upload.bytes, httpMetadata: { contentType: 'video/mp4' } });
  const complete = vi.fn().mockResolvedValue({ size: upload.bytes });
  const bucket = { head, resumeMultipartUpload: () => ({ complete }) };

  await expect(verifyOriginal(bucket as unknown as R2Bucket, upload, parts)).resolves.toBe(true);
  expect(complete).toHaveBeenCalledWith(parts);
});
