import { makeZip } from 'client-zip';
import { BACKUP_BYTES_HEADER, backupDocuments, backupMediaKey, backupMediaTargets, validateBackupPaths, type BackupData } from '../shared/backup-format';

export class BackupError extends Error {}

function requestBackup(path: string, signal: AbortSignal) {
  return fetch(path, { cache: 'no-store', redirect: 'error', signal });
}

function checkSession(response: Response) {
  if (response.status === 401 || response.status === 403) {
    throw new BackupError('관리자 권한을 확인해 주세요. 다시 로그인하면 백업할 수 있어요.');
  }
}

function verifyLength(body: ReadableStream<Uint8Array>, length: number, error: BackupError) {
  let received = 0;
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > length) throw error;
      controller.enqueue(chunk);
    },
    flush() {
      if (received !== length) throw error;
    },
  }));
}

export async function readBackup(signal: AbortSignal): Promise<BackupData> {
  const response = await requestBackup('/api/backup', signal);
  checkSession(response);
  if (response.status === 409) {
    throw new BackupError('타임캡슐 백업 키가 설정되지 않아 잠긴 편지를 백업할 수 없어요. 설정 방법은 docs/restore-backup.md를 확인해 주세요.');
  }
  if (!response.ok) throw new BackupError('백업할 기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  const data: BackupData = await response.json();
  if (data.format_version !== 2) throw new BackupError('백업 형식이 바뀌었어요. 페이지를 새로고침해 주세요.');
  validateBackupPaths(data);
  return data;
}

async function* zipFiles(data: BackupData, signal: AbortSignal, onProgress: (done: number, total: number) => void) {
  yield* backupDocuments(data);
  for (const [index, media] of data.media.entries()) {
    onProgress(index + 1, data.media.length);
    for (const target of backupMediaTargets(media.kind)) {
      const response = await requestBackup(`/api/backup/${media.id}/${target}`, signal);
      checkSession(response);
      const length = Number(response.headers.get(BACKUP_BYTES_HEADER));
      const fileError = new BackupError(`첨부 ${index + 1}번의 파일을 확인할 수 없어요. 백업을 저장하지 못했어요.`);
      if (!response.ok || !response.body || !Number.isSafeInteger(length) || length <= 0 ||
          (target === 'original' && length !== media.bytes)) {
        await response.body?.cancel();
        throw fileError;
      }
      yield {
        name: `media/${backupMediaKey(media, target)}`,
        input: verifyLength(response.body, length, fileError),
        size: length,
      };
    }
  }
}

export function backupZip(data: BackupData, signal: AbortSignal, onProgress: (done: number, total: number) => void) {
  return makeZip(zipFiles(data, signal, onProgress));
}
