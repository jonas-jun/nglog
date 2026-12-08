export async function readUrlEncoded(request: Request, maxBytes: number) {
  if (request.headers.get('Content-Type')?.split(';', 1)[0] !== 'application/x-www-form-urlencoded') return null;
  const reader = request.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder();
  let form = '';
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      form += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return new URLSearchParams(form + decoder.decode());
}

export async function readSameOriginForm(request: Request, url: URL) {
  if (request.headers.get('Origin') !== url.origin) return null;
  try {
    return await readUrlEncoded(request, 256 * 1024);
  } catch {
    return null;
  }
}
