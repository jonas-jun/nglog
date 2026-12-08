/** 화면용 사본이 메타데이터(EXIF/XMP) 없는 온전한 WebP인지 확인한다 (GPS 노출 방지). */
export function isCleanWebp(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length < 20 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP' || view.getUint32(4, true) + 8 !== bytes.length) return false;
  let offset = 12;
  let hasImage = false;
  for (; offset + 8 <= bytes.length;) {
    const type = tag(offset);
    if (type === 'EXIF' || type === 'XMP ') return false;
    if (type === 'VP8 ' || type === 'VP8L') hasImage = true;
    const length = view.getUint32(offset + 4, true);
    offset += 8 + length + (length % 2);
  }
  return hasImage && offset === bytes.length;
}
