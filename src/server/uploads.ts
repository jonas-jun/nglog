import { manifestKey, mediaKey } from '../shared/media-keys';
import { isUploadTarget, MAX_WEBP_BYTES, mediaKind, mediaType, previewTargets } from '../shared/media-types';
import { partCount, parseUploadMetadata, uploadBytes, type UploadManifest } from '../shared/upload-protocol';
import { presignUpload, readManifest, verifyOriginal, type R2Uploader } from './r2';
import { isCleanWebp } from './webp';

// /api/uploads의 세 단계: start(업로드 정보 기록) → sign(파일별 서명 URL) → finish(검증 후 완료 표시).
// 브라우저가 R2에 직접 올리고, Worker는 정보 기록과 검증만 한다.

export type UploadReply = { status: number; body: Record<string, unknown> };
const ok = (body: Record<string, unknown>): UploadReply => ({ status: 200, body });
const fail = (status: number, error: string): UploadReply => ({ status, body: { error } });

const SAME_FILE_AGAIN = '다른 파일의 업로드 정보가 있어요. 파일을 다시 선택해 주세요.';

export async function startUpload(bucket: R2Bucket, input: Record<string, unknown>): Promise<UploadReply> {
  const metadata = parseUploadMetadata(input);
  if (!metadata) return fail(400, '올릴 파일 정보를 다시 확인해 주세요.');
  let manifest = await readManifest(bucket, metadata.id);
  if (!manifest) {
    const multipart = partCount(metadata.bytes) > 0
      ? await bucket.createMultipartUpload(mediaKey(metadata, 'original'), {
          httpMetadata: { contentType: mediaType(metadata.extension) },
        })
      : null;
    const created = await bucket.put(
      manifestKey(metadata.id),
      JSON.stringify({ ...metadata, uploadId: multipart?.uploadId ?? null, complete: false } satisfies UploadManifest),
      { onlyIf: new Headers({ 'If-None-Match': '*' }) },
    );
    if (created) return ok({ id: metadata.id });
    // 같은 ID로 동시에 시작한 요청이 먼저 기록했다.
    if (multipart) await multipart.abort();
    manifest = await readManifest(bucket, metadata.id);
  }
  // 이어 올리기: 같은 파일 정보면 그대로 진행한다.
  if (!manifest || JSON.stringify(parseUploadMetadata({ ...manifest })) !== JSON.stringify(metadata)) {
    return fail(409, SAME_FILE_AGAIN);
  }
  return ok({ id: metadata.id });
}

export async function signUpload(uploader: R2Uploader, manifest: UploadManifest, input: Record<string, unknown>): Promise<UploadReply> {
  if (manifest.complete) return fail(409, '이미 업로드한 파일이에요.');
  const { target, part } = input;
  if (!isUploadTarget(target) || (part !== null && typeof part !== 'number')) {
    return fail(400, '올릴 파일 조각을 다시 확인해 주세요.');
  }
  const bytes = uploadBytes(manifest, target, part);
  if (!bytes) return fail(400, '올릴 파일 조각을 다시 확인해 주세요.');
  return ok(await presignUpload(uploader, manifest, target, bytes, part));
}

/** 멀티파트 ETag 목록을 검사한다. 따옴표가 있든 없든 받는다. */
export function uploadedParts(value: unknown, count: number): R2UploadedPart[] | null {
  if (!Array.isArray(value) || value.length !== count) return null;
  const parts: R2UploadedPart[] = [];
  for (const [index, etag] of value.entries()) {
    if (typeof etag !== 'string') return null;
    const match = /^(?:"([\x21\x23-\x7e]{1,256})"|([\x21\x23-\x7e]{1,256}))$/.exec(etag);
    if (!match) return null;
    parts.push({ partNumber: index + 1, etag: match[1] ?? match[2] });
  }
  return parts;
}

/** 화면용 사본이 약속한 크기의 깨끗한 WebP인지 확인한다 (EXIF/GPS 제거 확인). */
async function validatePreviews(bucket: R2Bucket, manifest: UploadManifest) {
  for (const [index, target] of previewTargets(manifest.extension).entries()) {
    const object = await bucket.get(mediaKey(manifest, target));
    if (!object) return false;
    if (object.size > MAX_WEBP_BYTES || object.size !== manifest.previewBytes[index] ||
        object.httpMetadata?.contentType !== 'image/webp') {
      await object.body.cancel();
      return false;
    }
    if (!isCleanWebp(await object.bytes())) return false;
  }
  return true;
}

export async function finishUpload(bucket: R2Bucket, manifest: UploadManifest, input: Record<string, unknown>): Promise<UploadReply> {
  const result = { id: manifest.id, kind: mediaKind(manifest.extension), width: manifest.width, height: manifest.height };
  if (manifest.complete) return ok(result);
  const parts = uploadedParts(input.etags, partCount(manifest.bytes));
  if (!parts) return fail(400, '전송한 파일 조각을 다시 확인해 주세요.');
  if (!await validatePreviews(bucket, manifest)) return fail(409, '화면용 사본을 확인하지 못했어요. 파일을 다시 선택해 주세요.');
  if (!await verifyOriginal(bucket, manifest, parts)) return fail(409, '원본 전체가 도착하지 않았어요. 다시 시도해 주세요.');
  await bucket.put(manifestKey(manifest.id), JSON.stringify({ ...manifest, complete: true, uploadId: null }));
  return ok(result);
}
