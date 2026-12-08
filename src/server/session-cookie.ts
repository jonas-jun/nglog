import type { AstroCookieSetOptions } from 'astro';

export function sessionCookie(url: URL) {
  const secure = import.meta.env.PROD || url.protocol === 'https:';
  const name = secure ? '__Host-nglog' : 'nglog-dev';
  const options = {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
  } satisfies AstroCookieSetOptions;

  return { name, options };
}
