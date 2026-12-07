import type { APIRoute } from 'astro';
import { sessionCookie } from '../lib/session-cookie';

export const prerender = false;

export const POST: APIRoute = ({ cookies, redirect, request, url }) => {
  if (request.headers.get('Origin') !== url.origin) {
    return new Response('잘못된 요청입니다.', { status: 403 });
  }

  const { name, options } = sessionCookie(url);
  cookies.delete(name, options);
  return redirect('/login', 303);
};
