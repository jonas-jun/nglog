// 요청 본문을 크기 제한을 지키며 읽는다. 출처(Origin) 검사는 미들웨어(access-policy)가 한다.

export const FORM_MAX_BYTES = 256 * 1024;

/** Content-Type이 맞고 maxBytes 이하일 때만 본문 텍스트를 돌려준다. 그 밖에는 null. */
export async function readBodyText(request: Request, contentType: string, maxBytes: number): Promise<string | null> {
  if (request.headers.get('Content-Type')?.split(';', 1)[0].trim() !== contentType) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder();
  let text = '';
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
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  return text + decoder.decode();
}

export async function readForm(request: Request, maxBytes = FORM_MAX_BYTES) {
  const text = await readBodyText(request, 'application/x-www-form-urlencoded', maxBytes);
  return text === null ? null : new URLSearchParams(text);
}

/** JSON 객체만 받는다 (배열·원시값은 null). */
export async function readJsonObject(request: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const text = await readBodyText(request, 'application/json', maxBytes);
  if (text === null) return null;
  try {
    const json: unknown = JSON.parse(text);
    return json && typeof json === 'object' && !Array.isArray(json) ? json as Record<string, unknown> : null;
  } catch {
    return null;
  }
}
