import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { todayInSeoul } from '../../../lib/age';
import { readBackupData } from '../../../lib/backup-data';
import { getCapsuleKey } from '../../../lib/capsule-crypto';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  if (locals.role !== 'admin') return new Response(null, { status: 403 });

  try {
    const result = await readBackupData(env.DB, todayInSeoul(), getCapsuleKey(env));
    if ('error' in result) {
      console.error('타임캡슐 백업 키가 없거나 형식이 잘못되었습니다.');
      return new Response(null, { status: 409 });
    }
    return Response.json(result.data);
  } catch (cause) {
    console.error('백업 정보 조회 실패', cause instanceof Error ? cause.name : 'D1');
    return new Response(null, { status: 503 });
  }
};
