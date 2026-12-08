import type { PreviewTarget, UploadTarget } from './media-types';
import type { UploadMetadata } from './upload-protocol';

// R2 키 구조. 운영 데이터와 백업 ZIP 경로가 그대로 의존하므로 바꾸지 않는다 (src/test/storage-format.test.ts).

export function mediaKey(id: string, target: PreviewTarget): string;
export function mediaKey(upload: UploadMetadata, target: UploadTarget): string;
export function mediaKey(upload: string | UploadMetadata, target: UploadTarget) {
  const id = typeof upload === 'string' ? upload : upload.id;
  if (target === 'original' && typeof upload !== 'string') {
    return `originals/${upload.recordedDate.slice(0, 4)}/${upload.recordedDate.slice(5, 7)}/${id}.${upload.extension}`;
  }
  return target === 'poster' ? `posters/${id}.webp` : `display/${id}-${target}.webp`;
}

/** 업로드 진행 정보(매니페스트) 키. */
export function manifestKey(id: string) {
  return `_uploads/${id}.json`;
}
