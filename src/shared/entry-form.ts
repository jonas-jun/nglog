import { isCalendarDate } from './age';
import { isUuid } from './ids';

export const MAX_ATTACHMENTS = 20;
export const entryLimits = { title: 80, content: 20_000, milestoneLabel: 30, author: 30 };
export const entryAuthors = ['아빠', '엄마'];
/** 작성자 선택 상자에서 직접 입력칸을 여는 값 */
export const OTHER_AUTHOR = '기타';

/** 저장된 작성자를 선택 상자 값으로 바꾼다. 목록에 없는 이름(빈 값 포함)은 `기타`. */
export function authorChoiceFor(author: string) {
  return entryAuthors.includes(author) ? author : OTHER_AUTHOR;
}

/** 선택 상자(`authorChoice`)와 직접 입력칸(`authorCustom`)을 작성자 이름 하나로 합친다. */
function readAuthor(form: URLSearchParams) {
  const choice = form.get('authorChoice') ?? '';
  if (entryAuthors.includes(choice)) return choice;
  return choice === OTHER_AUTHOR ? (form.get('authorCustom') ?? '').trim() : '';
}

export function readEntryForm(form: URLSearchParams) {
  const field = (key: string) => (form.get(key) ?? '').trim();
  return {
    recordedDate: field('recordedDate'),
    title: field('title'),
    content: (form.get('content') ?? '').replaceAll('\r\n', '\n'),
    milestoneLabel: field('milestoneLabel'),
    author: readAuthor(form),
  };
}

export type EntryFields = ReturnType<typeof readEntryForm>;

export function validateEntry(fields: EntryFields) {
  if (!isCalendarDate(fields.recordedDate)) return '날짜를 다시 확인해 주세요.';
  if (!fields.title || fields.title.length > entryLimits.title || /[\r\n]/.test(fields.title)) return '제목은 한 줄로 1~80자까지 적어 주세요.';
  if (fields.content.length > entryLimits.content) return '일기는 20,000자까지 적을 수 있어요.';
  if (fields.milestoneLabel.length > entryLimits.milestoneLabel) return '첫 순간 이름은 30자까지 적을 수 있어요.';
  if (!fields.author) return '작성자 이름을 적어 주세요.';
  if (fields.author.length > entryLimits.author || /[\r\n]/.test(fields.author)) return '작성자 이름은 한 줄로 30자까지 적어 주세요.';
  return null;
}

export function readAttachmentIds(form: URLSearchParams) {
  const ids = form.getAll('mediaId');
  if (ids.length > MAX_ATTACHMENTS || !ids.every(isUuid) || new Set(ids).size !== ids.length) return null;
  return ids;
}
