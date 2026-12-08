import { env } from 'cloudflare:workers';
import { defineMiddleware } from 'astro:middleware';
import { readSession } from './lib/auth';
import { getRequestAuthSecrets } from './lib/request-auth';
import { sessionCookie } from './lib/session-cookie';

export const onRequest = defineMiddleware((context, next) => {
  const { cookies, locals, url } = context;
  const { name } = sessionCookie(url);
  const token = cookies.get(name)?.value;
  const secrets = token ? getRequestAuthSecrets(env) : null;

  locals.role = token && secrets ? readSession(token, secrets) : null;

  if (url.pathname === '/login' || url.pathname === '/login/') return next();
  if (!locals.role) {
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
      return new Response(null, { status: 401 });
    }
    return context.redirect('/login', 303);
  }
  return next();
});
