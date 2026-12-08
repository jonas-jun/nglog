import { isCalendarDate } from './age';

export const capsuleLimits = { senderName: 30, title: 80, content: 20_000 };

export function readCapsuleForm(form: URLSearchParams) {
  return {
    title: (form.get('title') ?? '').trim(),
    senderName: (form.get('senderName') ?? '').trim(),
    content: (form.get('content') ?? '').replaceAll('\r\n', '\n'),
    unlockDate: form.get('unlockDate') ?? '',
  };
}

export type CapsuleFields = ReturnType<typeof readCapsuleForm>;

export function validateCapsule(fields: CapsuleFields, today: string): string | null {
  if (!fields.senderName || fields.senderName.length > capsuleLimits.senderName || /[\r\n]/.test(fields.senderName)) {
    return '작성자 이름을 한 줄로 30자까지 적어 주세요.';
  }
  if (!fields.title || fields.title.length > capsuleLimits.title || /[\r\n]/.test(fields.title)) {
    return '제목을 한 줄로 80자까지 적어 주세요.';
  }
  if (!fields.content.trim() || fields.content.length > capsuleLimits.content) {
    return '편지를 1~20,000자로 적어 주세요.';
  }
  if (!isCalendarDate(fields.unlockDate) || fields.unlockDate < today) {
    return '개봉일을 오늘이나 그 이후로 골라 주세요.';
  }
  return null;
}
