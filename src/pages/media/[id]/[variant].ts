import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { isUuid } from '../../../shared/ids';
import { isUploadTarget, mediaKind, mediaType } from '../../../shared/media-types';
import { mediaKey } from '../../../shared/media-keys';
import { readManifest } from '../../../server/r2';

import { getMediaAccess } from '../../../server/media';

export const prerender = false;

function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const first = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const last = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(first) && last >= first ? { offset: first, length: last - first + 1 } : null;
}

export const GET: APIRoute = async ({ locals, params, request }) => {
  const { id, variant } = params;
  if (!isUuid(id) || !isUploadTarget(variant)) return new Response(null, { status: 404 });

  const record = await getMediaAccess(env.DB, id);
  if (record?.hidden) return new Response(null, { status: 404 });
  const manifest = !record && locals.role === 'admin' ? await readManifest(env.MEDIA, id) : null;
  if (!record && !manifest?.complete) return new Response(null, { status: 404 });

  const kind = record?.kind ?? (manifest && mediaKind(manifest.extension));
  const isOriginal = variant === 'original';
  if ((kind === 'photo' && (isOriginal || variant === 'poster')) ||
      (kind === 'video' && !isOriginal && variant !== 'poster')) return new Response(null, { status: 404 });

  const bucket = env.MEDIA;
  const key = isOriginal
    ? record?.originalKey ?? (manifest && mediaKey(manifest, 'original'))
    : mediaKey(id, variant);
  if (!key) return new Response(null, { status: 404 });
  const object = await bucket.head(key);
  if (!object) return new Response(null, { status: 404 });

  const type = isOriginal ? record?.mimeType ?? (manifest && mediaType(manifest.extension)) : 'image/webp';
  const videoType = type === 'video/mp4' || type === 'video/quicktime' || type === 'video/webm';
  if (isOriginal && !videoType) return new Response(null, { status: 404 });
  const headers = new Headers({
    'Content-Type': type || 'application/octet-stream',
    'Content-Length': String(object.size),
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'ETag': object.httpEtag,
  });

  if (request.method === 'HEAD') return new Response(null, { headers });
  const rangeHeader = request.headers.get('Range');
  const ifRange = request.headers.get('If-Range');
  const range = rangeHeader && (!ifRange || ifRange === object.httpEtag)
    ? byteRange(rangeHeader, object.size)
    : undefined;
  if (range === null) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${object.size}`, 'Accept-Ranges': 'bytes' },
    });
  }

  const body = await bucket.get(key, { range });
  if (!body) return new Response(null, { status: 404 });
  if (range) {
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
    headers.set('Content-Length', String(range.length));
  }
  return new Response(body.body, { status: range ? 206 : 200, headers });
};

export const HEAD = GET;
