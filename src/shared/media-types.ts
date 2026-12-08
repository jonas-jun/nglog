import type { Media } from './types';

// 받을 수 있는 파일 형식과 화면용 사본 규칙.

const MiB = 1024 * 1024;
export const MAX_MEDIA_BYTES = 1024 * MiB;
export const MAX_WEBP_BYTES = 4 * MiB;

const contentTypes = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm',
} as const;
export type MediaExtension = keyof typeof contentTypes;
export type UploadTarget = 'original' | '1600' | '800' | 'poster';
export type PreviewTarget = Exclude<UploadTarget, 'original'>;

export function isExtension(extension: unknown): extension is MediaExtension {
  return typeof extension === 'string' && Object.hasOwn(contentTypes, extension);
}

export function mediaExtension(filename: string): MediaExtension | null {
  const extension = filename.split('.').at(-1)?.toLowerCase();
  return filename.includes('.') && isExtension(extension) ? extension : null;
}

export function mediaType(extension: MediaExtension) {
  return contentTypes[extension];
}

export function mediaKind(extension: MediaExtension): Media['kind'] {
  return mediaType(extension).startsWith('video/') ? 'video' : 'photo';
}

export function isUploadTarget(value: unknown): value is UploadTarget {
  return value === 'original' || value === '1600' || value === '800' || value === 'poster';
}

export function previewTargets(extension: MediaExtension): PreviewTarget[] {
  return mediaKind(extension) === 'photo' ? ['1600', '800'] : ['poster'];
}

export function previewDimensions(width: number, height: number, longEdge: number) {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
