import { isCalendarDate } from './age';
import { readUrlEncoded } from './form-body';
import { isMediaId } from './media-upload';

export const MAX_ATTACHMENTS = 20;
export const entryLimits = { title: 80, content: 20_000, milestoneLabel: 30, author: 30 };
export const entryAuthors = ['아빠', '엄마'];

export function readEntryForm(form: URLSearchParams) {
  const field = (key: string) => (form.get(key) ?? '').trim();
  return {
    recordedDate: field('recordedDate'),
    title: field('title'),
    content: (form.get('content') ?? '').replaceAll('\r\n', '\n'),
    milestoneLabel: field('milestoneLabel'),
    author: field('author'),
  };
}

export type EntryFields = ReturnType<typeof readEntryForm>;

export function validateEntry(fields: EntryFields) {
  if (!isCalendarDate(fields.recordedDate)) return '날짜를 다시 확인해 주세요.';
  if (!fields.title || fields.title.length > entryLimits.title || /[\r\n]/.test(fields.title)) return '제목은 한 줄로 1~80자까지 적어 주세요.';
  if (fields.content.length > entryLimits.content) return '일기는 20,000자까지 적을 수 있어요.';
  if (fields.milestoneLabel.length > entryLimits.milestoneLabel) return '첫 순간 이름은 30자까지 적을 수 있어요.';
  if (!fields.author || fields.author.length > entryLimits.author) return '작성자 이름을 다시 확인해 주세요.';
  return null;
}

export function readAttachmentIds(form: URLSearchParams) {
  const ids = form.getAll('mediaId');
  if (ids.length > MAX_ATTACHMENTS || !ids.every(isMediaId) || new Set(ids).size !== ids.length) return null;
  return ids;
}

export async function readEntryPost(request: Request, url: URL) {
  if (request.headers.get('Origin') !== url.origin) return null;
  try {
    return await readUrlEncoded(request, 256 * 1024);
  } catch {
    return null;
  }
}
