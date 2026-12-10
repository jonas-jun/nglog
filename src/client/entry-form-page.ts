import { ageOn, formatAge, isCalendarDate } from '../shared/age';
import { OTHER_AUTHOR } from '../shared/entry-form';
import { initMediaUploader } from './media-uploader';

// 기록 작성·수정 화면: 월령 미리보기, 작성자 직접 입력칸, 첨부 업로드, 날짜 제안.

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

  // 작성자 `기타`를 고르면 직접 입력칸을 보인다. 숨은 칸은 필수 검사에서 뺀다.
  const authorChoice = form.querySelector<HTMLElement>('[data-author-choice]')!;
  const authorCustom = form.querySelector<HTMLInputElement>('[data-author-custom]')!;
  authorChoice.addEventListener('change', () => {
    const other = new FormData(form).get('authorChoice') === OTHER_AUTHOR;
    authorCustom.hidden = !other;
    authorCustom.required = other;
    if (other) authorCustom.focus();
  });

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
