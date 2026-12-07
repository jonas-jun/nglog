import server from '@astrojs/cloudflare/entrypoints/server';

export default {
  async fetch(request: Request, env: Env, context: ExecutionContext) {
    const url = new URL(request.url);
    let response: Response;
    if (import.meta.env.PROD && url.protocol !== 'https:') {
      url.protocol = 'https:';
      response = request.method === 'GET' || request.method === 'HEAD'
        ? Response.redirect(url.href, 308)
        : new Response('HTTPS로 접속해 주세요.', { status: 403 });
    } else {
      response = await server.fetch(request, env, context);
    }
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'private, no-store');
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
