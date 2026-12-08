import { todayInSeoul } from '../shared/age';
import { BackupError, backupZip, readBackup } from './download-backup';

// 백업 화면: 저장 위치를 고르고 브라우저에서 ZIP을 만들어 바로 저장한다.

type SaveFilePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

export function initBackupPage() {
  const button = document.querySelector<HTMLButtonElement>('[data-backup]');
  const status = document.querySelector<HTMLElement>('[data-backup-status]');
  const showSaveFilePicker = (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;

  if (button && status) {
    if (typeof showSaveFilePicker !== 'function') {
      status.textContent = '이 브라우저에서는 백업 파일을 직접 저장할 수 없어요.';
    } else {
      button.disabled = false;
      button.addEventListener('click', async () => {
        const controller = new AbortController();
        button.disabled = true;
        status.textContent = '';
        try {
          const file = await showSaveFilePicker.call(window, {
            suggestedName: `nglog-backup-${todayInSeoul()}.zip`,
            types: [{ description: 'ZIP 파일', accept: { 'application/zip': ['.zip'] } }],
          });
          status.textContent = '백업할 기록을 불러오는 중이에요.';
          const data = await readBackup(controller.signal);
          const writable = await file.createWritable();
          status.textContent = '일기를 저장하는 중이에요.';
          await backupZip(data, controller.signal, (current, total) => {
            status.textContent = `첨부 ${current.toLocaleString('ko-KR')} / ${total.toLocaleString('ko-KR')} 저장 중`;
          }).pipeTo(writable);
          status.textContent = '백업 파일을 저장했어요.';
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') {
            status.textContent = '백업 저장을 취소했어요.';
          } else {
            status.textContent = error instanceof BackupError
              ? error.message
              : '백업 파일을 저장하지 못했어요. 저장 공간과 연결을 확인한 뒤 다시 시도해 주세요.';
          }
        } finally {
          controller.abort();
          button.disabled = false;
        }
      });
    }
  }
}
