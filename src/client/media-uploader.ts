import { earliestTakenDate } from '../shared/upload-protocol';
import { fitAttachments, uploadAttachment, type AttachmentState, type AttachmentUpload } from './attachment-queue';
import { MAX_ATTACHMENTS } from '../shared/entry-form';
import { mediaExtension, mediaKind, previewDimensions } from '../shared/media-types';
import { prepareMedia, readMediaTakenAt } from './prepare-media';
import { sendMedia, type UploadResult } from './send-media';

interface Options {
  date: HTMLInputElement;
  title: HTMLInputElement;
  save: HTMLButtonElement;
  canSuggestDate: () => boolean;
  suggestDate: (date: string) => void;
  focusTitle: boolean;
}

export function initMediaUploader(root: HTMLElement, options: Options) {
  const { date, title, save, canSuggestDate, suggestDate, focusTitle } = options;
  const picker = root.querySelector<HTMLInputElement>('input[type=file]')!;
  const pick = root.querySelector<HTMLButtonElement>('[data-pick-attachment]')!;
  const list = root.querySelector<HTMLOListElement>('[data-attachments]')!;
  const template = root.querySelector<HTMLTemplateElement>('[data-attachment-template]')!;
  const status = root.querySelector<HTMLElement>('[data-attachment-status]')!;
  const limit = root.querySelector<HTMLElement>('[data-attachment-limit]')!;
  const blocked = root.querySelector<HTMLElement>('[data-attachment-blocked]')!;
  const uploads = new Map<HTMLLIElement, AttachmentUpload>();
  const steps = { getDate: () => date.value, prepare: prepareMedia, send: sendMedia };
  let running = false;
  let focusAfterQueue = false;
  let dateCandidates: HTMLLIElement[] | undefined;

  function updateControls() {
    const full = list.children.length >= MAX_ATTACHMENTS;
    pick.disabled = pick.hidden = full;
    pick.textContent = list.children.length ? '+ 사진 · 영상 추가' : '+ 사진 · 영상 선택';
    limit.hidden = !full;
    save.disabled = uploads.size > 0;
    blocked.hidden = ![...uploads.values()].some(({ state }) => state.status === 'failed');
  }

  function updateRows() {
    const rows = [...list.querySelectorAll<HTMLLIElement>('[data-attachment]')];
    rows.forEach((row, index) => {
      const job = uploads.get(row);
      const label = job?.file.name ?? (row.dataset.kind === 'video' ? '영상' : row.dataset.kind === 'photo' ? '사진' : '확인 대기 중인 파일');
      row.querySelector<HTMLElement>('[data-attachment-name]')!.textContent = `${index + 1}. ${label}`;
      row.querySelector<HTMLElement>('[data-attachment-actions]')!.hidden = false;
      row.querySelector<HTMLElement>('[data-order]')!.hidden = Boolean(job);
      const up = row.querySelector<HTMLButtonElement>('[data-move=up]')!;
      const down = row.querySelector<HTMLButtonElement>('[data-move=down]')!;
      up.disabled = index === 0 || uploads.has(rows[index - 1]);
      down.disabled = index === rows.length - 1 || uploads.has(rows[index + 1]);
      up.setAttribute('aria-label', `${index + 1}번째 첨부 위로 이동`);
      down.setAttribute('aria-label', `${index + 1}번째 첨부 아래로 이동`);
      row.querySelector('[data-remove]')!.setAttribute('aria-label', `${index + 1}번째 첨부 빼기`);
      row.querySelector('[data-retry]')!.setAttribute('aria-label', `${index + 1}번째 첨부 다시 시도`);
    });
    updateControls();
  }

  function renderState(row: HTMLLIElement, item: AttachmentUpload, state: AttachmentState) {
    const text = row.querySelector<HTMLElement>('[data-row-status]')!;
    const spinner = row.querySelector<HTMLElement>('[data-row-spinner]')!;
    const percent = row.querySelector<HTMLElement>('[data-row-percent]')!;
    const progress = row.querySelector<HTMLProgressElement>('[data-row-progress]')!;
    const retry = row.querySelector<HTMLButtonElement>('[data-retry]')!;
    const remove = row.querySelector<HTMLButtonElement>('[data-remove]')!;
    row.querySelector<HTMLElement>('[data-row-state]')!.hidden = state.status === 'complete';
    spinner.hidden = state.status !== 'preparing';
    retry.hidden = state.status !== 'failed';
    remove.disabled = state.status === 'preparing' || state.status === 'uploading';
    progress.hidden = percent.hidden = state.status !== 'uploading';

    if (state.status === 'uploading') {
      if (text.textContent !== '올리는 중') text.textContent = '올리는 중';
      progress.value = state.percent;
      percent.textContent = `${state.percent}%`;
    } else if (state.status === 'preparing') {
      const extension = mediaExtension(item.file.name);
      text.textContent = extension && mediaKind(extension) === 'video'
        ? '준비 중 · 대표 사진을 만들고 있어요.'
        : '준비 중 · 화면용 사본을 만들고 있어요.';
    } else if (state.status === 'failed') {
      text.textContent = state.message;
    } else {
      text.textContent = state.status === 'waiting' ? '대기 중' : '';
    }
  }

  function showCompleted(row: HTMLLIElement, media: UploadResult) {
    row.dataset.kind = media.kind;
    const input = row.querySelector<HTMLInputElement>('input[name=mediaId]')!;
    input.disabled = false;
    input.value = media.id;
    const image = row.querySelector('img')!;
    const dimensions = previewDimensions(media.width, media.height, media.kind === 'photo' ? 800 : 1600);
    image.width = dimensions.width;
    image.height = dimensions.height;
    image.src = `/media/${media.id}/${media.kind === 'video' ? 'poster' : '800'}`;
    image.hidden = false;
    uploads.delete(row);
    updateRows();
  }

  async function drain() {
    if (running) return;
    running = true;
    try {
      for (;;) {
        if (dateCandidates) {
          const rows = dateCandidates;
          dateCandidates = undefined;
          for (const row of rows) {
            const item = uploads.get(row);
            if (item) item.takenAt = await readMediaTakenAt(item.file);
          }
          const proposed = earliestTakenDate(rows.map((row) => uploads.get(row)?.takenAt));
          if (proposed && canSuggestDate()) suggestDate(proposed);
          continue;
        }
        const next = [...uploads].find(([, item]) => item.state.status === 'waiting');
        if (!next) break;
        const [row, item] = next;
        await uploadAttachment(item, steps, (state) => renderState(row, item, state));
        if (item.state.status === 'complete') showCompleted(row, item.state.media);
        else updateControls();
      }
    } finally {
      running = false;
      if (focusAfterQueue && uploads.size === 0) {
        focusAfterQueue = false;
        const focus = document.activeElement;
        if (!title.value && list.children.length > 0 && (focus === document.body || root.contains(focus))) title.focus();
      }
    }
  }

  pick.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    const files = Array.from(picker.files ?? []);
    picker.value = '';
    const first = list.children.length === 0;
    const accepted = fitAttachments(files, list.children.length);
    if (files.length > accepted.length) {
      status.textContent = `선택한 ${files.length}개 중 ${accepted.length}개만 추가했어요.`;
    } else if (accepted.length) {
      status.textContent = '';
    }
    if (!accepted.length) return;
    const rows = accepted.map((file) => {
      const row = template.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
      const item: AttachmentUpload = { file, id: crypto.randomUUID(), completed: new Map(), state: { status: 'waiting' } };
      uploads.set(row, item);
      list.appendChild(row);
      renderState(row, item, item.state);
      return row;
    });
    if (first) {
      focusAfterQueue = focusTitle;
      if (canSuggestDate()) dateCandidates = rows;
    }
    updateRows();
    void drain();
  });

  list.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    const row = button?.closest<HTMLLIElement>('[data-attachment]');
    if (!button || !row || button.disabled) return;
    const job = uploads.get(row);
    if (button.hasAttribute('data-retry') && job?.state.status === 'failed') {
      job.state = { status: 'waiting' };
      renderState(row, job, job.state);
      updateControls();
      pick.focus();
      void drain();
    } else if (button.hasAttribute('data-remove')) {
      const neighbor = row.nextElementSibling ?? row.previousElementSibling;
      uploads.delete(row);
      row.remove();
      updateRows();
      const nextRemove = neighbor?.querySelector<HTMLButtonElement>('[data-remove]:not([disabled])');
      (nextRemove ?? pick).focus();
      status.textContent = `첨부 파일을 뺐어요. 남은 파일 ${list.children.length}개.`;
    } else {
      if (button.dataset.move === 'up' && row.previousElementSibling) list.insertBefore(row, row.previousElementSibling);
      if (button.dataset.move === 'down' && row.nextElementSibling) list.insertBefore(row.nextElementSibling, row);
      updateRows();
      const otherMove = button.dataset.move === 'up' ? 'down' : 'up';
      (button.disabled ? row.querySelector<HTMLButtonElement>(`[data-move=${otherMove}]`) : button)?.focus();
      status.textContent = `첨부 파일을 ${[...list.children].indexOf(row) + 1}번째로 옮겼어요.`;
    }
  });

  save.form?.addEventListener('submit', (event) => {
    if (uploads.size > 0) event.preventDefault();
  });
  updateRows();
}
