import { isCalendarDate } from './age';
import type { Media } from './types';

const MiB = 1024 * 1024;
export const MAX_MEDIA_BYTES = 1024 * MiB;
export const MAX_WEBP_BYTES = 4 * MiB;
export const PART_BYTES = 16 * MiB;

const contentTypes = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm',
} as const;
export type MediaExtension = keyof typeof contentTypes;
export type UploadTarget = 'original' | '1600' | '800' | 'poster';

export interface UploadMetadata {
  id: string;
  extension: MediaExtension;
  recordedDate: string;
  takenAt: string | null;
  width: number;
  height: number;
  bytes: number;
  durationSec: number | null;
  previewBytes: number[];
}

export interface UploadManifest extends UploadMetadata {
  uploadId: string | null;
  complete: boolean;
}

export function isMediaId(id: unknown): id is string {
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
}

function isExtension(extension: unknown): extension is MediaExtension {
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

export function previewTargets(extension: MediaExtension): Array<Exclude<UploadTarget, 'original'>> {
  return mediaKind(extension) === 'photo' ? ['1600', '800'] : ['poster'];
}

export function previewDimensions(width: number, height: number, longEdge: number) {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function parseTakenAt(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}):(\d{2}):(\d{2}) ([01]\d|2[0-3]):([0-5]\d):([0-5]\d)\0?$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const date = `${year}-${month}-${day}`;
  return isCalendarDate(date) ? `${date}T${hour}:${minute}:${second}+09:00` : null;
}

function isPositiveInt(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= max;
}

export function parseUploadMetadata(data: Record<string, unknown>): UploadMetadata | null {
  const { id, extension, recordedDate, takenAt, width, height, bytes, durationSec, previewBytes } = data;
  if (!isMediaId(id) || !isExtension(extension) || !isCalendarDate(recordedDate) ||
      !isPositiveInt(width, 65_535) || !isPositiveInt(height, 65_535) ||
      !isPositiveInt(bytes, MAX_MEDIA_BYTES)) return null;

  if (takenAt !== null && (typeof takenAt !== 'string' || !takenAt.endsWith('+09:00') ||
      parseTakenAt(takenAt.slice(0, 19).replaceAll('-', ':').replace('T', ' ')) !== takenAt)) return null;

  if (mediaKind(extension) === 'video') {
    if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 604_800) return null;
  } else if (durationSec !== null) return null;

  if (!Array.isArray(previewBytes) || previewBytes.length !== previewTargets(extension).length ||
      !previewBytes.every((size): size is number => isPositiveInt(size, MAX_WEBP_BYTES))) return null;

  return { id, extension, recordedDate, takenAt, width, height, bytes, durationSec, previewBytes };
}

export function mediaKey(id: string, target: Exclude<UploadTarget, 'original'>): string;
export function mediaKey(upload: UploadMetadata, target: UploadTarget): string;
export function mediaKey(upload: string | UploadMetadata, target: UploadTarget) {
  const id = typeof upload === 'string' ? upload : upload.id;
  if (target === 'original' && typeof upload !== 'string') {
    return `originals/${upload.recordedDate.slice(0, 4)}/${upload.recordedDate.slice(5, 7)}/${id}.${upload.extension}`;
  }
  return target === 'poster' ? `posters/${id}.webp` : `display/${id}-${target}.webp`;
}

export function partCount(bytes: number): number {
  return bytes > PART_BYTES ? Math.ceil(bytes / PART_BYTES) : 0;
}

export function uploadBytes(upload: UploadMetadata, target: UploadTarget, part: unknown): number | null {
  const parts = partCount(upload.bytes);
  if (target === 'original' && parts > 0) {
    return isPositiveInt(part, parts) ? Math.min(PART_BYTES, upload.bytes - (part - 1) * PART_BYTES) : null;
  }
  if (part !== null) return null;
  if (target === 'original') return upload.bytes;
  return upload.previewBytes[previewTargets(upload.extension).indexOf(target)] ?? null;
}

export function isCleanWebp(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length < 20 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP' || view.getUint32(4, true) + 8 !== bytes.length) return false;
  let offset = 12;
  let hasImage = false;
  for (; offset + 8 <= bytes.length;) {
    const type = tag(offset);
    if (type === 'EXIF' || type === 'XMP ') return false;
    if (type === 'VP8 ' || type === 'VP8L') hasImage = true;
    const length = view.getUint32(offset + 4, true);
    offset += 8 + length + (length % 2);
  }
  return hasImage && offset === bytes.length;
}
