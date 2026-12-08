/** 테스트에 필요한 만큼만 흉내 낸 R2 버킷 (list/get/head/put/delete/멀티파트 중단). */
export function createTestR2() {
  const objects = new Map<string, { body: Uint8Array; uploaded: Date; contentType?: string }>();
  const aborted: string[] = [];
  const toObject = (key: string) => {
    const object = objects.get(key)!;
    return {
      key, size: object.body.byteLength, uploaded: object.uploaded, httpEtag: `"${key}"`,
      httpMetadata: { contentType: object.contentType },
      body: new Response(new Uint8Array(object.body)).body!,
      json: async () => JSON.parse(new TextDecoder().decode(object.body)),
      bytes: async () => object.body,
    };
  };
  const bucket = {
    async list({ prefix = '', cursor }: { prefix?: string; cursor?: string } = {}) {
      const listed = [...objects.keys()].filter((key) => key.startsWith(prefix)).sort();
      void cursor;
      return { objects: listed.map((key) => ({ key, uploaded: objects.get(key)!.uploaded })), truncated: false };
    },
    async get(key: string) {
      return objects.has(key) ? toObject(key) : null;
    },
    async head(key: string) {
      return objects.has(key) ? toObject(key) : null;
    },
    async put(key: string, value: string | Uint8Array) {
      put(key, value);
      return toObject(key);
    },
    async delete(keys: string | string[]) {
      for (const key of [keys].flat()) objects.delete(key);
    },
    resumeMultipartUpload(_key: string, uploadId: string) {
      return { abort: async () => { aborted.push(uploadId); } };
    },
  } as unknown as R2Bucket;

  function put(key: string, value: string | Uint8Array, options: { uploaded?: Date; contentType?: string } = {}) {
    const body = typeof value === 'string' ? new TextEncoder().encode(value) : value;
    objects.set(key, { body, uploaded: options.uploaded ?? new Date(), contentType: options.contentType });
  }
  return { bucket, objects, aborted, put };
}
