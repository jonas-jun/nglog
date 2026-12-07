export async function readPasscode(request: Request): Promise<string | null> {
  if (request.headers.get('Content-Type')?.split(';', 1)[0] !== 'application/x-www-form-urlencoded') {
    return null;
  }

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
      if (bytes > 1024) {
        await reader.cancel();
        return null;
      }
      form += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return new URLSearchParams(form + decoder.decode()).get('passcode');
}
