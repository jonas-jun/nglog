import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { todayInSeoul } from '../../../lib/age';
import { readBackupData } from '../../../lib/backup-data';

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  if (locals.role !== 'admin') return new Response(null, { status: 403 });

  try {
    const data = await readBackupData(env.DB, todayInSeoul());
    return data ? Response.json(data) : new Response(null, { status: 409 });
  } catch (cause) {
    console.error('백업 정보 조회 실패', cause instanceof Error ? cause.name : 'D1');
    return new Response(null, { status: 503 });
  }
};
