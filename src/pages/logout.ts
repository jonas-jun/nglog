import type { APIRoute } from 'astro';
import { sessionCookie } from '../server/session-cookie';

export const prerender = false;

export const POST: APIRoute = ({ cookies, redirect, url }) => {
  const { name, options } = sessionCookie(url);
  cookies.delete(name, options);
  return redirect('/login', 303);
};
