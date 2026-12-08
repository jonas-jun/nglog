import { isCalendarDate } from './age';
import { isUuid } from './ids';
import {
  isExtension, MAX_MEDIA_BYTES, MAX_WEBP_BYTES, mediaKind, previewTargets, type MediaExtension, type UploadTarget,
} from './media-types';

// 브라우저와 /api/uploads가 주고받는 업로드 정보와 멀티파트 규칙.

export const PART_BYTES = 16 * 1024 * 1024;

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

/** EXIF `YYYY:MM:DD hh:mm:ss`를 서울 시각 ISO 문자열로 바꾼다. */
export function parseTakenAt(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}):(\d{2}):(\d{2}) ([01]\d|2[0-3]):([0-5]\d):([0-5]\d)\0?$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const date = `${year}-${month}-${day}`;
  return isCalendarDate(date) ? `${date}T${hour}:${minute}:${second}+09:00` : null;
}

/** 촬영 시각들 중 가장 이른 날짜 (YYYY-MM-DD). */
export function earliestTakenDate(values: (string | null | undefined)[]) {
  let earliest: string | undefined;
  for (const takenAt of values) {
    const date = takenAt?.slice(0, 10);
    if (isCalendarDate(date) && (!earliest || date < earliest)) earliest = date;
  }
  return earliest;
}

function isPositiveInt(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= max;
}

export function parseUploadMetadata(data: Record<string, unknown>): UploadMetadata | null {
  const { id, extension, recordedDate, takenAt, width, height, bytes, durationSec, previewBytes } = data;
  if (!isUuid(id) || !isExtension(extension) || !isCalendarDate(recordedDate) ||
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
