import {
  MAX_MEDIA_BYTES, MAX_WEBP_BYTES, mediaExtension, mediaKind, mediaType, parseTakenAt, previewDimensions,
  type MediaExtension,
} from './media-upload';

export interface PreparedMedia {
  extension: MediaExtension;
  takenAt: string | null;
  width: number;
  height: number;
  durationSec: number | null;
  previews: Blob[];
  file: File;
}

async function webp(source: CanvasImageSource, width: number, height: number, longEdge: number) {
  const dimensions = previewDimensions(width, height, longEdge);
  const canvas = document.createElement('canvas');
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('사진을 처리할 수 있는 브라우저에서 열어 주세요.');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  try {
    let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
    if (blob?.type !== 'image/webp') {
      // 일부 브라우저는 WebP를 표시할 수 있어도 Canvas에서 PNG를 반환한다.
      const { encodeWebp } = await import('./encode-webp');
      blob = await encodeWebp(context.getImageData(0, 0, canvas.width, canvas.height));
    }
    if (blob.size > MAX_WEBP_BYTES) {
      throw new Error('화면용 사본이 너무 커요. 다른 사진을 선택해 주세요.');
    }
    return blob;
  } finally {
    canvas.width = canvas.height = 1;
  }
}

async function readTakenAt(file: File): Promise<string | null> {
  try {
    const { parse } = await import('exifr');
    const metadata = await parse(file, { pick: ['DateTimeOriginal'], reviveValues: false });
    return parseTakenAt(metadata?.DateTimeOriginal);
  } catch (error) {
    // 촬영 시각이 없거나 손상돼도 사용자가 날짜를 직접 고를 수 있다.
    console.warn('사진의 촬영 날짜를 읽을 수 없습니다.', error instanceof Error ? error.name : '');
    return null;
  }
}

async function decodeImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

async function preparePhoto(file: File, extension: MediaExtension): Promise<PreparedMedia> {
  const originalUrl = URL.createObjectURL(file);
  let decodedUrl: string | undefined;
  try {
    let image: HTMLImageElement;
    try {
      image = await decodeImage(originalUrl);
    } catch {
      if (extension !== 'heic' && extension !== 'heif') throw new Error('사진을 열 수 없어요. 파일 형식이나 손상 여부를 확인해 주세요.');
      try {
        const { heicTo } = await import('heic-to');
        const blob = await heicTo({ blob: file, type: 'image/png' });
        decodedUrl = URL.createObjectURL(blob);
        image = await decodeImage(decodedUrl);
      } catch {
        throw new Error('HEIC 사진을 열 수 없어요. Safari에서 같은 사진을 다시 선택해 주세요.');
      }
    }
    const { naturalWidth: width, naturalHeight: height } = image;
    const takenAt = await readTakenAt(file);
    const large = await webp(image, width, height, 1600);
    const small = Math.max(width, height) <= 800 ? large : await webp(image, width, height, 800);
    return { file, extension, width, height, takenAt, durationSec: null, previews: [large, small] };
  } finally {
    URL.revokeObjectURL(originalUrl);
    if (decodedUrl) URL.revokeObjectURL(decodedUrl);
  }
}

function videoEvent(video: HTMLVideoElement, event: 'loadedmetadata' | 'seeked') {
  return new Promise<void>((resolve, reject) => {
    const listeners = new AbortController();
    const fail = () => {
      listeners.abort();
      clearTimeout(timer);
      reject(new Error('이 브라우저에서 영상의 대표 사진을 만들 수 없어요. Safari 또는 호환되는 MP4 파일로 다시 시도해 주세요.'));
    };
    const timer = window.setTimeout(fail, 20_000);
    video.addEventListener('error', fail, { signal: listeners.signal });
    video.addEventListener(event, () => {
      clearTimeout(timer);
      listeners.abort();
      resolve();
    }, { signal: listeners.signal });
  });
}

async function prepareVideo(file: File, extension: MediaExtension): Promise<PreparedMedia> {
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  const url = URL.createObjectURL(file.type ? file : file.slice(0, file.size, mediaType(extension)));
  try {
    const metadata = videoEvent(video, 'loadedmetadata');
    video.src = url;
    await metadata;
    const { videoWidth: width, videoHeight: height, duration: durationSec } = video;
    if (!width || !height || !Number.isFinite(durationSec) || durationSec <= 0) {
      throw new Error('영상의 길이나 크기를 읽을 수 없어요.');
    }
    const frame = videoEvent(video, 'seeked');
    video.currentTime = Math.min(0.25, durationSec / 2);
    await frame;
    const poster = await webp(video, width, height, 1600);
    return { file, extension, width, height, takenAt: null, durationSec, previews: [poster] };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function prepareMedia(file: File) {
  const extension = mediaExtension(file.name);
  if (!extension) throw new Error('지원하지 않는 파일 형식이에요. HEIC, JPEG, PNG, MOV 또는 MP4 파일을 선택해 주세요.');
  if (!file.size) throw new Error('빈 파일은 올릴 수 없어요.');
  if (file.size > MAX_MEDIA_BYTES) throw new Error('한 파일은 1GB(1,024MiB)까지 올릴 수 있어요.');
  return mediaKind(extension) === 'photo' ? preparePhoto(file, extension) : prepareVideo(file, extension);
}
