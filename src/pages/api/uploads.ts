import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { r2Uploader, readManifest } from '../../server/r2';
import { readJsonObject } from '../../server/request-body';
import { finishUpload, signUpload, startUpload } from '../../server/uploads';
import { isUuid } from '../../shared/ids';

export const prerender = false;
const error = (status: number, message: string) => Response.json({ error: message }, { status });

// 관리자 확인과 출처 검사는 미들웨어가 한다.
export const POST: APIRoute = async ({ request, url }) => {
  const input = await readJsonObject(request, 20 * 1024);
  if (!input || !isUuid(input.id)) return error(400, '올릴 파일 정보를 다시 확인해 주세요.');
  const { id, action } = input;
  const uploader = r2Uploader(env, url.origin);
  if (!uploader) return error(503, '아직 업로드 저장소가 설정되지 않았어요.');

  try {
    let reply;
    if (action === 'start') {
      reply = await startUpload(env.MEDIA, input);
    } else {
      const manifest = await readManifest(env.MEDIA, id);
      if (!manifest) return error(404, '업로드를 찾을 수 없어요. 파일을 다시 선택해 주세요.');
      if (action === 'sign') reply = await signUpload(uploader, manifest, input);
      else if (action === 'finish') reply = await finishUpload(env.MEDIA, manifest, input);
      else return error(400, '지원하지 않는 업로드 요청이에요.');
    }
    return Response.json(reply.body, { status: reply.status });
  } catch (cause) {
    console.error('미디어 업로드 실패', { action, id, error: cause instanceof Error ? cause.message.split('\n')[0] : 'R2' });
    return error(503, '업로드를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
};
