import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import {
  isCleanWebp, isMediaId, isUploadTarget, MAX_WEBP_BYTES, mediaKey, mediaKind, mediaType, partCount,
  parseUploadMetadata, previewTargets, uploadBytes, type UploadManifest,
} from '../../lib/media-upload';
import { manifestKey, presignUpload, r2Uploader, readManifest } from '../../lib/r2-upload';

const error = (status: number, message: string) => Response.json({ error: message }, { status });
const retry = () => error(503, '업로드를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
export const prerender = false;

async function readInput(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.body || request.headers.get('Content-Type')?.split(';', 1)[0] !== 'application/json') return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 20 * 1024) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const json: unknown = JSON.parse(text + decoder.decode());
    return json && typeof json === 'object' && !Array.isArray(json) ? json as Record<string, unknown> : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function uploadedParts(value: unknown, count: number): R2UploadedPart[] | null {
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

export const POST: APIRoute = async ({ locals, request, url }) => {
  if (locals.role !== 'admin') return error(403, '관리자만 사진과 영상을 올릴 수 있어요.');
  if (request.headers.get('Origin') !== url.origin) return error(403, '업로드 화면을 다시 열어 주세요.');
  const input = await readInput(request);
  if (!input || !isMediaId(input.id)) return error(400, '올릴 파일 정보를 다시 확인해 주세요.');
  const { id, action } = input;
  const uploader = r2Uploader(env, url.origin);
  if (!uploader) return error(503, '아직 업로드 저장소가 설정되지 않았어요.');

  const bucket = env.MEDIA;
  try {
    let manifest = await readManifest(bucket, id);
    if (action === 'start') {
      const metadata = parseUploadMetadata(input);
      if (!metadata) return error(400, '올릴 파일 정보를 다시 확인해 주세요.');
      if (!manifest) {
        const multipart = partCount(metadata.bytes) > 0
          ? await bucket.createMultipartUpload(mediaKey(metadata, 'original'), {
              httpMetadata: { contentType: mediaType(metadata.extension) },
            })
          : null;
        const created = await bucket.put(
          manifestKey(id),
          JSON.stringify({ ...metadata, uploadId: multipart?.uploadId ?? null, complete: false } satisfies UploadManifest),
          { onlyIf: new Headers({ 'If-None-Match': '*' }) },
        );
        if (created) return Response.json({ id });
        if (multipart) await multipart.abort();
        manifest = await readManifest(bucket, id);
      }
      if (!manifest || JSON.stringify(parseUploadMetadata({ ...manifest })) !== JSON.stringify(metadata)) {
        return error(409, '다른 파일의 업로드 정보가 있어요. 파일을 다시 선택해 주세요.');
      }
      return Response.json({ id });
    }

    if (!manifest) return error(404, '업로드를 찾을 수 없어요. 파일을 다시 선택해 주세요.');
    if (action === 'sign') {
      if (manifest.complete) return error(409, '이미 업로드한 파일이에요.');
      const { target, part } = input;
      if (!isUploadTarget(target) || (part !== null && typeof part !== 'number')) {
        return error(400, '올릴 파일 조각을 다시 확인해 주세요.');
      }
      const bytes = uploadBytes(manifest, target, part);
      if (!bytes) return error(400, '올릴 파일 조각을 다시 확인해 주세요.');
      return Response.json(await presignUpload(uploader, manifest, target, bytes, part));
    }

    if (action === 'finish') {
      const kind = mediaKind(manifest.extension);
      const result = { id, kind, width: manifest.width, height: manifest.height };
      if (manifest.complete) return Response.json(result);
      const parts = uploadedParts(input.etags, partCount(manifest.bytes));
      if (!parts) return error(400, '전송한 파일 조각을 다시 확인해 주세요.');
      if (!await validatePreviews(bucket, manifest)) return error(409, '화면용 사본을 확인하지 못했어요. 파일을 다시 선택해 주세요.');

      const key = mediaKey(manifest, 'original');
      let original = await bucket.head(key);
      if (!original && manifest.uploadId) {
        try {
          original = await bucket.resumeMultipartUpload(key, manifest.uploadId).complete(parts);
        } catch (cause) {
          original = await bucket.head(key);
          if (!original) throw cause;
        }
      }
      if (original?.size !== manifest.bytes || original.httpMetadata?.contentType !== mediaType(manifest.extension)) {
        return error(409, '원본 전체가 도착하지 않았어요. 다시 시도해 주세요.');
      }
      await bucket.put(manifestKey(id), JSON.stringify({ ...manifest, complete: true, uploadId: null }));
      return Response.json(result);
    }
    return error(400, '지원하지 않는 업로드 요청이에요.');
  } catch (cause) {
    console.error('미디어 업로드 실패', { action, id, error: cause instanceof Error ? cause.message.split('\n')[0] : 'R2' });
    return retry();
  }
};
