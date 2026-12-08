import { isCalendarDate } from './age';
import { MAX_ATTACHMENTS } from './entry-form';
import type { PreparedMedia } from './prepare-media';
import type { UploadResult } from './send-media';

export type AttachmentState =
  | { status: 'waiting' | 'preparing' }
  | { status: 'uploading'; percent: number }
  | { status: 'failed'; message: string }
  | { status: 'complete'; media: UploadResult };

export interface AttachmentUpload {
  file: File;
  id: string;
  state: AttachmentState;
  completed: Map<string, string>;
  takenAt?: string | null;
  uploadDate?: string;
  prepared?: PreparedMedia;
}

interface UploadSteps {
  getDate: () => string;
  prepare: (file: File, takenAt?: string | null) => Promise<PreparedMedia>;
  send: (media: PreparedMedia, date: string, id: string, completed: Map<string, string>,
    progress: (sent: number, total: number) => void) => Promise<UploadResult>;
}

export function fitAttachments<T>(files: T[], existing: number) {
  return files.slice(0, Math.max(0, MAX_ATTACHMENTS - existing));
}

export function earliestTakenDate(values: (string | null | undefined)[]) {
  let earliest: string | undefined;
  for (const takenAt of values) {
    const date = takenAt?.slice(0, 10);
    if (isCalendarDate(date) && (!earliest || date < earliest)) earliest = date;
  }
  return earliest;
}

export async function uploadAttachment(
  item: AttachmentUpload,
  { getDate, prepare, send }: UploadSteps,
  onState: (state: AttachmentState) => void,
) {
  const setState = (state: AttachmentState) => {
    item.state = state;
    onState(state);
  };
  let sending = false;
  let media: UploadResult;
  try {
    if (!item.prepared) {
      setState({ status: 'preparing' });
      item.prepared = await prepare(item.file, item.takenAt);
    }
    const date = item.uploadDate ?? getDate();
    if (!isCalendarDate(date)) throw new Error('기록 날짜를 입력한 뒤 다시 시도해 주세요.');
    item.uploadDate = date;
    sending = true;
    setState({ status: 'uploading', percent: 0 });
    media = await send(item.prepared, date, item.id, item.completed, (sent, total) => {
      setState({ status: 'uploading', percent: Math.round(100 * sent / total) });
    });
  } catch (error) {
    const fallback = sending ? '연결을 확인한 뒤 다시 시도해 주세요.' : '파일을 준비하지 못했어요. 다시 시도해 주세요.';
    const message = error instanceof Error && !(error instanceof TypeError) ? error.message : fallback;
    setState({ status: 'failed', message });
    return;
  }
  item.prepared = undefined;
  setState({ status: 'complete', media });
}
