import server from '@astrojs/cloudflare/entrypoints/server';

export default {
  async fetch(...args: Parameters<typeof server.fetch>) {
    const response = await server.fetch(...args);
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
