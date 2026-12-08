import { describe, expect, it } from 'vitest';
import { manifestKey, mediaKey } from '../shared/media-keys';
import { PART_BYTES, type UploadMetadata } from '../shared/upload-protocol';
import { createTestR2 } from '../test/fake-r2';
import { r2Uploader, readManifest } from './r2';
import { finishUpload, signUpload, startUpload, uploadedParts } from './uploads';

const id = 'aa000000-0000-4000-8000-000000000001';
const metadata: UploadMetadata = {
  id, extension: 'jpg', recordedDate: '2026-12-08', takenAt: null, width: 1600, height: 1200, bytes: 3,
  durationSec: null, previewBytes: [26, 26],
};

/** 구조만 맞는 가장 작은 WebP (메타데이터 없음) */
function cleanWebp() {
  const bytes = new Uint8Array(26);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('RIFF'), 0);
  view.setUint32(4, 18, true);
  bytes.set(new TextEncoder().encode('WEBPVP8L'), 8);
  view.setUint32(16, 5, true);
  return bytes;
}

describe('업로드 단계', () => {
  it('start는 업로드 정보를 한 번만 기록하고, 같은 파일이면 이어 올리기를 허용한다', async () => {
    const r2 = createTestR2();
    expect(await startUpload(r2.bucket, { ...metadata })).toEqual({ status: 200, body: { id } });
    expect(await readManifest(r2.bucket, id)).toMatchObject({ complete: false, uploadId: null });
    expect(await startUpload(r2.bucket, { ...metadata })).toEqual({ status: 200, body: { id } });
    expect(await startUpload(r2.bucket, { ...metadata, width: 10 })).toMatchObject({ status: 409 });
    expect(await startUpload(r2.bucket, { ...metadata, extension: 'exe' })).toMatchObject({ status: 400 });
  });

  it('큰 원본은 멀티파트 업로드를 연다', async () => {
    const r2 = createTestR2();
    await startUpload(r2.bucket, { ...metadata, bytes: PART_BYTES + 1 });
    expect((await readManifest(r2.bucket, id))?.uploadId).toBe(`multipart-${mediaKey(metadata, 'original')}`);
  });

  it('sign은 약속한 크기의 조각만 서명하고, 완료된 업로드는 거부한다', async () => {
    const r2 = createTestR2();
    await startUpload(r2.bucket, { ...metadata });
    const manifest = (await readManifest(r2.bucket, id))!;
    const uploader = r2Uploader({} as Cloudflare.Env, 'http://localhost:4321')!;
    const signed = await signUpload(uploader, manifest, { target: '800', part: null });
    expect(signed.status).toBe(200);
    expect(String(signed.body.url)).toContain(mediaKey(id, '800'));
    expect(await signUpload(uploader, manifest, { target: 'poster', part: null })).toMatchObject({ status: 400 });
    expect(await signUpload(uploader, manifest, { target: 'original', part: 1 })).toMatchObject({ status: 400 });
    expect(await signUpload(uploader, { ...manifest, complete: true }, { target: '800', part: null })).toMatchObject({ status: 409 });
  });

  it('finish는 사본과 원본을 확인한 뒤에만 완료로 표시한다', async () => {
    const r2 = createTestR2();
    await startUpload(r2.bucket, { ...metadata });
    const manifest = (await readManifest(r2.bucket, id))!;
    expect(await finishUpload(r2.bucket, manifest, { etags: [] })).toMatchObject({ status: 409 });

    for (const target of ['1600', '800'] as const) r2.put(mediaKey(id, target), cleanWebp(), { contentType: 'image/webp' });
    expect(await finishUpload(r2.bucket, manifest, { etags: [] })).toMatchObject({ status: 409, body: { error: expect.stringContaining('원본') } });

    r2.put(mediaKey(metadata, 'original'), 'abc', { contentType: 'image/jpeg' });
    const done = { status: 200, body: { id, kind: 'photo', width: 1600, height: 1200 } };
    expect(await finishUpload(r2.bucket, manifest, { etags: [] })).toEqual(done);
    expect(await readManifest(r2.bucket, id)).toMatchObject({ complete: true });
    expect(await finishUpload(r2.bucket, (await readManifest(r2.bucket, id))!, {})).toEqual(done);
    expect(r2.objects.has(manifestKey(id))).toBe(true);
  });

  it('EXIF가 남은 사본은 받지 않는다', async () => {
    const r2 = createTestR2();
    await startUpload(r2.bucket, { ...metadata });
    const withExif = cleanWebp();
    withExif.set(new TextEncoder().encode('EXIF'), 12);
    for (const target of ['1600', '800'] as const) r2.put(mediaKey(id, target), withExif, { contentType: 'image/webp' });
    r2.put(mediaKey(metadata, 'original'), 'abc', { contentType: 'image/jpeg' });
    expect(await finishUpload(r2.bucket, (await readManifest(r2.bucket, id))!, { etags: [] })).toMatchObject({ status: 409 });
  });

  it('멀티파트 ETag는 개수와 형식을 검사한다', () => {
    expect(uploadedParts(['"a"', 'b'], 2)).toEqual([{ partNumber: 1, etag: 'a' }, { partNumber: 2, etag: 'b' }]);
    expect(uploadedParts(['a'], 2)).toBeNull();
    expect(uploadedParts(['a b'], 1)).toBeNull();
    expect(uploadedParts([1], 1)).toBeNull();
  });
});
