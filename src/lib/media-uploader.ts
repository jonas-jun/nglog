import { prepareMedia, type PreparedMedia } from './prepare-media';
import { mediaExtension, mediaKind } from './media-upload';
import { sendMedia, type UploadResult } from './send-media';

interface Options {
  date: HTMLInputElement;
  suggestDate: (date: string) => void;
  setPending?: (pending: boolean) => void;
  onComplete: (media: UploadResult) => void;
}

export function initMediaUploader(root: HTMLElement, { date, suggestDate, setPending, onComplete }: Options) {
  const picker = root.querySelector<HTMLInputElement>('input[type=file]')!;
  const upload = root.querySelector<HTMLButtonElement>('[data-upload]')!;
  const cancel = root.querySelector<HTMLButtonElement>('[data-cancel-upload]')!;
  const progress = root.querySelector<HTMLProgressElement>('progress')!;
  const status = root.querySelector<HTMLElement>('[data-upload-status]')!;
  const spinner = root.querySelector<HTMLElement>('[data-upload-spinner]')!;
  const notice = root.querySelector<HTMLElement>('[data-upload-error]')!;
  let media: PreparedMedia | undefined;
  let uploadId: string | undefined;
  let uploadDate: string | undefined;
  const completed = new Map<string, string>();

  function showError(error: unknown, fallback: string) {
    status.textContent = '';
    notice.textContent = error instanceof Error && !(error instanceof TypeError) ? error.message : fallback;
    notice.hidden = false;
  }

  function resetSelection() {
    media = undefined;
    uploadId = uploadDate = undefined;
    completed.clear();
    upload.disabled = cancel.hidden = true;
    progress.hidden = notice.hidden = true;
    status.textContent = '';
    date.readOnly = false;
  }

  picker.disabled = false;
  cancel.addEventListener('click', () => {
    picker.value = '';
    resetSelection();
    setPending?.(false);
    picker.focus();
  });
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    resetSelection();
    setPending?.(Boolean(file));
    if (!file) return;

    picker.disabled = cancel.disabled = true;
    cancel.hidden = false;
    const extension = mediaExtension(file.name);
    spinner.hidden = false;
    status.textContent = extension && mediaKind(extension) === 'video'
      ? '영상의 대표 사진을 만들고 있어요.'
      : '화면용 사본을 만들고 있어요.';
    try {
      media = await prepareMedia(file);
      if (media.takenAt) suggestDate(media.takenAt.slice(0, 10));
      status.textContent = '기록 날짜를 확인해 주세요.';
    } catch (error) {
      showError(error, '파일을 준비하지 못했어요. 다시 선택해 주세요.');
      picker.value = '';
      cancel.hidden = true;
      setPending?.(false);
    } finally {
      spinner.hidden = true;
      picker.disabled = cancel.disabled = false;
      upload.disabled = !media;
    }
  });

  upload.addEventListener('click', async () => {
    if (!media || !date.reportValidity()) return;

    uploadId ??= crypto.randomUUID();
    uploadDate ??= date.value;
    picker.disabled = upload.disabled = cancel.disabled = date.readOnly = true;
    notice.hidden = true;
    progress.hidden = false;
    progress.value = 0;
    status.textContent = '원본과 화면용 사본을 올리고 있어요.';
    try {
      const result = await sendMedia(media, uploadDate, uploadId, completed, (sent, total) => {
        progress.value = Math.round(100 * sent / total);
      });
      onComplete(result);
      picker.value = '';
      resetSelection();
      status.textContent = '파일을 올렸어요.';
      setPending?.(false);
    } catch (error) {
      showError(error, '연결이 끊겼어요. 다시 누르면 남은 파일부터 올려요.');
    } finally {
      picker.disabled = cancel.disabled = false;
      upload.disabled = !media;
    }
  });
}
