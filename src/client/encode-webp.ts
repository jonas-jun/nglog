import encode, { init } from '@jsquash/webp/encode.js';
import wasmUrl from '@jsquash/webp/codec/enc/webp_enc.wasm?url';
import simdUrl from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?url';

let encoder: ReturnType<typeof init> | undefined;

export async function encodeWebp(image: ImageData): Promise<Blob> {
  try {
    encoder ??= init({ locateFile: (path: string) => path.endsWith('_simd.wasm') ? simdUrl : wasmUrl });
    await encoder;
    return new Blob([await encode(image, { quality: 88 })], { type: 'image/webp' });
  } catch {
    encoder = undefined;
    throw new Error('화면용 사본을 만들 수 없어요. 잠시 후 다시 시도해 주세요.');
  }
}
