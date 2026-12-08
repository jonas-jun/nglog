import { PART_BYTES, partCount } from '../shared/upload-protocol';
import { previewTargets, type UploadTarget } from '../shared/media-types';
import type { PreparedMedia } from './prepare-media';
import type { Media } from '../shared/types';

export type UploadResult = Pick<Media, 'id' | 'kind' | 'width' | 'height'>;

async function api<T>(input: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (response.status === 401) throw new Error('로그인 시간이 끝났어요. 다시 로그인한 뒤 파일을 선택해 주세요.');
  const isJson = response.headers.get('Content-Type')?.includes('application/json');
  if (!isJson) throw new Error('업로드 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  if (!response.ok) {
    const detail: { error?: string } = await response.json();
    throw new Error(detail.error ?? '업로드하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  return response.json();
}

export async function sendMedia(
  media: PreparedMedia,
  recordedDate: string,
  id: string,
  completed: Map<string, string>,
  onProgress: (sent: number, total: number) => void,
) {
  const { file, extension, takenAt, width, height, durationSec, previews } = media;
  const total = file.size + previews.reduce((sum, blob) => sum + blob.size, 0);
  let sent = 0;
  await api({
    action: 'start', id, extension, recordedDate, takenAt, width, height, durationSec, bytes: file.size,
    previewBytes: previews.map((blob) => blob.size),
  });

  async function put(target: UploadTarget, body: Blob, part: number | null = null) {
    const slot = part === null ? target : `part-${part}`;
    let etag = completed.get(slot);
    if (etag === undefined) {
      const upload = await api<{ url: string; headers: Record<string, string> }>({ action: 'sign', id, target, part });
      const response = await fetch(upload.url, {
        method: 'PUT', body, headers: upload.headers, credentials: 'omit', redirect: 'error',
      });
      if (!response.ok && !(part === null && response.status === 412)) {
        if (response.status === 403) throw new Error('저장소에 업로드할 수 없어요. 잠시 후 다시 시도해 주세요.');
        throw new Error('파일 전송이 중단됐어요. 다시 누르면 남은 파일부터 올려요.');
      }
      etag = response.headers.get('ETag') ?? '';
      if (part !== null && !etag) throw new Error('영상 조각을 확인하지 못했어요. 저장소 설정을 확인해 주세요.');
      completed.set(slot, etag);
    }
    sent += body.size;
    onProgress(sent, total);
    return etag;
  }

  for (const [index, target] of previewTargets(extension).entries()) await put(target, previews[index]);
  const count = partCount(file.size);
  const etags = [];
  if (count) {
    for (let index = 0; index < count; index++) {
      etags.push(await put('original', file.slice(index * PART_BYTES, (index + 1) * PART_BYTES), index + 1));
    }
  } else {
    await put('original', file);
  }
  return api<UploadResult>({ action: 'finish', id, etags });
}
