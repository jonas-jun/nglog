import { AwsClient } from 'aws4fetch';
import { manifestKey, mediaKey } from '../shared/media-keys';
import { mediaType, type UploadTarget } from '../shared/media-types';
import type { UploadManifest } from '../shared/upload-protocol';

const bucket = 'nglog-media';

export function r2Uploader(env: Cloudflare.Env, origin: string) {
  if (import.meta.env.DEV) {
    return {
      endpoint: `${origin}/cdn-cgi/local/r2/s3`,
      client: new AwsClient({ accessKeyId: 'nglog-local', secretAccessKey: 'nglog-local-development-only', region: 'auto', service: 's3' }),
    };
  }

  const { R2_ACCOUNT_ID: account, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey } = env;
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !accessKeyId || !secretAccessKey) return null;
  return {
    endpoint: `https://${account}.r2.cloudflarestorage.com`,
    client: new AwsClient({ accessKeyId, secretAccessKey, region: 'auto', service: 's3' }),
  };
}

export type R2Uploader = NonNullable<ReturnType<typeof r2Uploader>>;

export async function presignUpload(
  uploader: R2Uploader,
  upload: UploadManifest,
  target: UploadTarget,
  bytes: number,
  part: number | null,
) {
  const url = new URL(`${uploader.endpoint}/${bucket}/${mediaKey(upload, target)}`);
  url.searchParams.set('X-Amz-Expires', '600');
  if (part !== null && upload.uploadId) {
    url.searchParams.set('uploadId', upload.uploadId);
    url.searchParams.set('partNumber', String(part));
  }
  const headers: Record<string, string> = { 'Content-Type': target === 'original' ? mediaType(upload.extension) : 'image/webp' };
  if (part === null) headers['If-None-Match'] = '*';

  const request = await uploader.client.sign(url, {
    method: 'PUT',
    headers: { ...headers, 'Content-Length': String(bytes) },
    aws: { signQuery: true, allHeaders: true },
  });
  return { url: request.url, headers };
}

export async function readManifest(bucket: R2Bucket, id: string) {
  const object = await bucket.get(manifestKey(id));
  return object ? object.json<UploadManifest>() : null;
}

export async function verifyOriginal(bucket: R2Bucket, upload: UploadManifest, parts: R2UploadedPart[]) {
  const key = mediaKey(upload, 'original');
  let original = await bucket.head(key);
  if (!original && upload.uploadId) {
    try {
      await bucket.resumeMultipartUpload(key, upload.uploadId).complete(parts);
    } catch (cause) {
      original = await bucket.head(key);
      if (!original) throw cause;
    }
    // 멀티파트 완료 응답에 HTTP 메타데이터가 없을 수 있어 저장된 객체를 확인한다.
    original ??= await bucket.head(key);
  }
  return original?.size === upload.bytes && original.httpMetadata?.contentType === mediaType(upload.extension);
}
