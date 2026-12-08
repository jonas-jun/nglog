import { env } from 'cloudflare:workers';
import { defineMiddleware } from 'astro:middleware';
import { checkAccess } from './server/access-policy';
import { readSession } from './server/auth';
import { getRequestAuthSecrets } from './server/request-auth';
import { sessionCookie } from './server/session-cookie';

export const onRequest = defineMiddleware((context, next) => {
  const { cookies, locals, request, url } = context;
  const { name } = sessionCookie(url);
  const token = cookies.get(name)?.value;
  const secrets = token ? getRequestAuthSecrets(env) : null;
  locals.role = (token && secrets ? readSession(token, secrets) : null) ?? 'family';

  const access = checkAccess({
    method: request.method,
    pathname: url.pathname,
    origin: request.headers.get('Origin'),
    siteOrigin: url.origin,
    role: locals.role,
  });
  if (access.kind === 'next') return next();
  if (access.kind === 'login') return context.redirect('/login', 303);
  if (!access.message) return new Response(null, { status: access.status });
  // API는 업로드 화면 등이 읽을 수 있게 JSON으로, 페이지는 글자로 알려준다.
  return url.pathname.startsWith('/api/')
    ? Response.json({ error: access.message }, { status: access.status })
    : new Response(access.message, { status: access.status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
});
