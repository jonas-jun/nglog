import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { BACKUP_BYTES_HEADER, backupMediaKey, backupMediaTargets } from '../../../../lib/backup';
import { isMediaId, isUploadTarget } from '../../../../lib/media-upload';
import type { MediaRow } from '../../../../lib/types';

export const prerender = false;

export const GET: APIRoute = async ({ locals, params }) => {
  if (locals.role !== 'admin') return new Response(null, { status: 403 });
  const { id, variant } = params;
  if (!isMediaId(id) || !isUploadTarget(variant)) return new Response(null, { status: 404 });

  try {
    const media = await env.DB.prepare('SELECT id, kind, original_key, bytes FROM media WHERE id = ?')
      .bind(id).first<Pick<MediaRow, 'id' | 'kind' | 'original_key' | 'bytes'>>();
    if (!media || !backupMediaTargets(media.kind).includes(variant)) return new Response(null, { status: 404 });
    const object = await env.MEDIA.get(backupMediaKey(media, variant));
    if (!object) return new Response(null, { status: 404 });
    if (variant === 'original' && object.size !== media.bytes) {
      await object.body.cancel();
      return new Response(null, { status: 409 });
    }

    return new Response(object.body, {
      headers: {
        'Content-Type': 'application/octet-stream',
        // Workers가 스트림의 Content-Length를 생략해도 크기를 검증할 수 있다.
        [BACKUP_BYTES_HEADER]: String(object.size),
        'Content-Disposition': 'attachment',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (cause) {
    console.error('백업 파일 조회 실패', { id, variant, error: cause instanceof Error ? cause.name : 'R2' });
    return new Response(null, { status: 503 });
  }
};
