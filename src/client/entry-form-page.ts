import { ageOn, formatAge, isCalendarDate } from '../shared/age';
import { initMediaUploader } from './media-uploader';

// 기록 작성·수정 화면: 월령 미리보기, 첨부 업로드, 날짜 제안.

export function initEntryForm() {
  const form = document.querySelector<HTMLFormElement>('#entry-form')!;
  const date = form.querySelector<HTMLInputElement>('input[type=date]')!;
  const preview = form.querySelector<HTMLElement>('[data-age-preview]')!;
  const uploader = form.querySelector<HTMLElement>('[data-uploader]')!;
  const save = form.querySelector<HTMLButtonElement>('button[value=save]')!;
  let autoDate = form.dataset.suggestDate === 'yes';

  function updateAge() {
    preview.textContent = isCalendarDate(date.value) ? formatAge(ageOn(form.dataset.birthDate!, date.value)) : '';
  }
  function editDate() {
    autoDate = false;
    updateAge();
  }
  date.addEventListener('input', editDate);
  date.addEventListener('change', editDate);
  updateAge();

  if (!save.disabled) {
    initMediaUploader(uploader, {
      date,
      title: form.querySelector<HTMLInputElement>('input[name=title]')!,
      save,
      canSuggestDate: () => autoDate,
      suggestDate(value) {
        date.value = value;
        updateAge();
      },
      focusTitle: form.dataset.focusTitle === 'yes',
    });
  } else {
    form.addEventListener('submit', (event) => event.preventDefault());
  }
}
