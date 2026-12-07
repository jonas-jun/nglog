import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { isMediaId, isUploadTarget, mediaKey, mediaKind, mediaType } from '../../../lib/media-upload';
import { readManifest } from '../../../lib/r2-upload';
import type { MediaRow } from '../../../lib/types';

type MediaAccess = Pick<MediaRow, 'original_key' | 'kind' | 'mime_type' | 'deleted_at'> & { entry_deleted_at: string | null };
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
  if (!locals.role) return new Response(null, { status: 401 });
  if (!isMediaId(id) || !isUploadTarget(variant)) return new Response(null, { status: 404 });

  const record = await env.DB.prepare(
    `SELECT m.original_key, m.kind, m.mime_type, m.deleted_at, e.deleted_at AS entry_deleted_at
     FROM media m JOIN entries e ON e.id = m.entry_id
     WHERE m.id = ?`,
  ).bind(id).first<MediaAccess>();
  if (record?.deleted_at || record?.entry_deleted_at) return new Response(null, { status: 404 });
  const manifest = !record && locals.role === 'admin' ? await readManifest(env.MEDIA, id) : null;
  if (!record && !manifest?.complete) return new Response(null, { status: 404 });

  const kind = record?.kind ?? (manifest && mediaKind(manifest.extension));
  const isOriginal = variant === 'original';
  if ((kind === 'photo' && (isOriginal || variant === 'poster')) ||
      (kind === 'video' && !isOriginal && variant !== 'poster')) return new Response(null, { status: 404 });

  const bucket = env.MEDIA;
  const key = isOriginal
    ? record?.original_key ?? (manifest && mediaKey(manifest, 'original'))
    : mediaKey(id, variant);
  if (!key) return new Response(null, { status: 404 });
  const object = await bucket.head(key);
  if (!object) return new Response(null, { status: 404 });

  const type = isOriginal ? record?.mime_type ?? (manifest && mediaType(manifest.extension)) : 'image/webp';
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
