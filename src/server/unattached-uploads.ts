import { todayInSeoul } from '../shared/age';
import { isUuid } from '../shared/ids';
import { mediaKey } from '../shared/media-keys';
import { mediaKind, previewTargets } from '../shared/media-types';
import { type UploadManifest } from '../shared/upload-protocol';
import { manifestKey } from '../shared/media-keys';
import { readManifest } from './r2';
import type { Media } from '../shared/types';

// 기록에 연결되지 않은 업로드 (#13).
// 작성 화면에서 올린 뒤 저장하지 않은 파일은 백업에 들어가지 않으므로, 관리자가 보고 직접 결정한다.
// 자동으로 지우지 않는다 (원본 보존 원칙).

/** 업로드 직후 작성 중인 파일과 구분하기 위해 이 시간이 지난 것만 다룬다. */
export const UNATTACHED_MIN_AGE_MS = 24 * 60 * 60 * 1000;
/** 한 화면에서 읽는 매니페스트 수 (Workers 하위 요청 수를 제한한다). */
export const UNATTACHED_PAGE_SIZE = 60;
const MANIFEST_PREFIX = '_uploads/';
const D1_BIND_CHUNK = 90;

export interface UnattachedUpload {
  id: string;
  /** 매니페스트를 마지막으로 쓴 시각 (업로드 시작 또는 완료). */
  uploaded: Date;
  uploadedDate: string; // 서울 기준 YYYY-MM-DD
  complete: boolean;
  kind: Media['kind'];
  width: number;
  height: number;
  bytes: number;
  takenAt: string | null;
}

interface ListedManifest {
  id: string;
  uploaded: Date;
}

/** 매니페스트 키 목록에서 충분히 오래된 업로드 ID만 고른다. */
export function oldEnoughUploads(objects: { key: string; uploaded: Date }[], now: Date): ListedManifest[] {
  const cutoff = now.getTime() - UNATTACHED_MIN_AGE_MS;
  const uploads: ListedManifest[] = [];
  for (const { key, uploaded } of objects) {
    const id = key.startsWith(MANIFEST_PREFIX) && key.endsWith('.json') ? key.slice(MANIFEST_PREFIX.length, -5) : null;
    if (isUuid(id) && uploaded.getTime() <= cutoff) uploads.push({ id, uploaded });
  }
  return uploads;
}

/** media 행이 있는 ID. 기록에서 뺀 첨부(deleted_at)도 보존 대상이므로 "연결됨"으로 본다. */
export async function attachedMediaIds(db: D1Database, ids: string[]) {
  const attached = new Set<string>();
  for (let start = 0; start < ids.length; start += D1_BIND_CHUNK) {
    const chunk = ids.slice(start, start + D1_BIND_CHUNK);
    const { results } = await db.prepare(`SELECT id FROM media WHERE id IN (${chunk.map(() => '?').join(', ')})`)
      .bind(...chunk).all<{ id: string }>();
    for (const { id } of results) attached.add(id);
  }
  return attached;
}

async function listManifests(bucket: R2Bucket) {
  const objects: { key: string; uploaded: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: MANIFEST_PREFIX, cursor });
    objects.push(...page.objects.map(({ key, uploaded }) => ({ key, uploaded })));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects;
}

function toUpload(manifest: UploadManifest, uploaded: Date): UnattachedUpload {
  return {
    id: manifest.id, uploaded, uploadedDate: todayInSeoul(uploaded), complete: manifest.complete,
    kind: mediaKind(manifest.extension), width: manifest.width, height: manifest.height,
    bytes: manifest.bytes, takenAt: manifest.takenAt,
  };
}

/** 오래된 순이 아니라 최근에 올린 것부터 돌려준다. `more`는 화면에 다 싣지 못한 개수. */
export async function listUnattachedUploads(db: D1Database, bucket: R2Bucket, now = new Date()) {
  const candidates = oldEnoughUploads(await listManifests(bucket), now);
  const attached = await attachedMediaIds(db, candidates.map(({ id }) => id));
  const unattached = candidates
    .filter(({ id }) => !attached.has(id))
    .sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime());

  const uploads: UnattachedUpload[] = [];
  for (const { id, uploaded } of unattached.slice(0, UNATTACHED_PAGE_SIZE)) {
    const manifest = await readManifest(bucket, id);
    if (manifest) uploads.push(toUpload(manifest, uploaded));
  }
  return { uploads, more: Math.max(0, unattached.length - UNATTACHED_PAGE_SIZE) };
}

export type DeleteResult = 'deleted' | 'attached' | 'recent' | 'missing';

/**
 * 연결되지 않은 업로드의 원본·사본·매니페스트를 지운다.
 * 지우기 직전에 다시 확인해서, 그사이 기록에 연결됐거나 아직 24시간이 안 된 파일은 건드리지 않는다.
 */
export async function deleteUnattachedUpload(db: D1Database, bucket: R2Bucket, id: string, now = new Date()): Promise<DeleteResult> {
  const head = await bucket.head(manifestKey(id));
  const manifest = head && await readManifest(bucket, id);
  if (!head || !manifest) return 'missing';
  if (now.getTime() - head.uploaded.getTime() < UNATTACHED_MIN_AGE_MS) return 'recent';
  if ((await attachedMediaIds(db, [id])).size) return 'attached';

  const original = mediaKey(manifest, 'original');
  if (!manifest.complete && manifest.uploadId) {
    try {
      await bucket.resumeMultipartUpload(original, manifest.uploadId).abort();
    } catch (cause) {
      // 이미 끝났거나 만료된 멀티파트다. 남은 조각은 버킷 수명 주기 규칙(7일)이 정리한다.
      console.warn('멀티파트 업로드 중단 실패', { id, error: cause instanceof Error ? cause.name : 'R2' });
    }
  }
  await bucket.delete([original, ...previewTargets(manifest.extension).map((target) => mediaKey(id, target))]);
  // 파일을 먼저 지우고 매니페스트를 마지막에 지운다. 중간에 실패하면 목록에 남아 다시 시도할 수 있다.
  await bucket.delete(manifestKey(id));
  return 'deleted';
}
