import { describe, expect, it } from 'vitest';
import { isCleanWebp } from '../server/webp';
import { MAX_MEDIA_BYTES, previewDimensions } from './media-types';
import { mediaKey } from './media-keys';
import { parseTakenAt, parseUploadMetadata, PART_BYTES, partCount, uploadBytes } from './upload-protocol';

const photo = {
  id: '3ebdf34a-5cbc-48a3-8f6a-9855fc9fd019',
  extension: 'heic',
  recordedDate: '2026-12-01',
  takenAt: '2026-11-30T23:59:00+09:00',
  width: 3000,
  height: 4000,
  bytes: 10_000,
  durationSec: null,
  previewBytes: [500, 200],
} as const;

describe('미디어 업로드 정보', () => {
  it('EXIF 촬영 시각의 날짜를 서울 현지 시각으로 유지한다', () => {
    expect(parseTakenAt('2026:11:30 23:59:00')).toBe(photo.takenAt);
    expect(parseTakenAt('2026:02:29 12:00:00')).toBeNull();
    expect(parseTakenAt('2026:11:30 24:00:00')).toBeNull();
  });

  it('정상 원본 키를 짓고 잘못된 날짜와 파일 형식을 거부한다', () => {
    const upload = parseUploadMetadata(photo);
    expect(upload).not.toBeNull();
    expect(mediaKey(upload!, 'original')).toBe(`originals/2026/12/${photo.id}.heic`);
    expect(parseUploadMetadata({ ...photo, extension: '../jpg' })).toBeNull();
    expect(parseUploadMetadata({ ...photo, recordedDate: '2026-02-30' })).toBeNull();
    expect(parseUploadMetadata({ ...photo, bytes: MAX_MEDIA_BYTES + 1 })).toBeNull();
    expect(parseUploadMetadata({ ...photo, previewBytes: [200] })).toBeNull();
  });

  it('큰 파일의 마지막 조각만 작게 나누고 범위 밖 조각을 거부한다', () => {
    const upload = parseUploadMetadata({
      ...photo, extension: 'mov', durationSec: 2, bytes: PART_BYTES * 2 + 5, previewBytes: [200],
    })!;
    expect(partCount(PART_BYTES)).toBe(0);
    expect(partCount(upload.bytes)).toBe(3);
    expect(uploadBytes(upload, 'original', 2)).toBe(PART_BYTES);
    expect(uploadBytes(upload, 'original', 3)).toBe(5);
    expect(uploadBytes(upload, 'original', 4)).toBeNull();
    expect(uploadBytes(upload, 'poster', null)).toBe(200);
    expect(uploadBytes(upload, '800', null)).toBeNull();
  });

  it('사본 비율을 유지하고 작은 사진을 확대하지 않는다', () => {
    expect(previewDimensions(3000, 4000, 800)).toEqual({ width: 600, height: 800 });
    expect(previewDimensions(300, 400, 800)).toEqual({ width: 300, height: 400 });
  });
});

describe('WebP 메타데이터 검사', () => {
  function webp(...tags: string[]) {
    const bytes = new Uint8Array(12 + tags.length * 10);
    const encoder = new TextEncoder();
    bytes.set(encoder.encode('RIFF'), 0);
    bytes.set(encoder.encode('WEBP'), 8);
    const view = new DataView(bytes.buffer);
    view.setUint32(4, bytes.length - 8, true);
    for (const [index, tag] of tags.entries()) {
      const offset = 12 + index * 10;
      bytes.set(encoder.encode(tag), offset);
      view.setUint32(offset + 4, 1, true);
    }
    return bytes;
  }

  it('EXIF나 XMP 청크가 있는 사본과 잘린 파일을 거부한다', () => {
    const clean = webp('VP8X', 'VP8 ');
    expect(isCleanWebp(clean)).toBe(true);
    expect(isCleanWebp(webp('VP8 ', 'EXIF'))).toBe(false);
    expect(isCleanWebp(webp('VP8 ', 'XMP '))).toBe(false);
    expect(isCleanWebp(clean.subarray(0, clean.length - 1))).toBe(false);
  });
});
