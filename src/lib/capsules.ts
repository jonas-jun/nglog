import { calendarDaysBetween, isCalendarDate } from './age';
import type { TimeCapsuleRow } from './types';

export const capsuleLimits = { senderName: 30, title: 80, content: 20_000 };
export const capsuleDue = 'date(unlock_date) = unlock_date AND unlock_date <= ?';

type CapsuleSummary = Pick<TimeCapsuleRow, 'id' | 'title' | 'sender_name' | 'unlock_date'>;

export function readCapsuleForm(form: URLSearchParams) {
  return {
    title: (form.get('title') ?? '').trim(),
    senderName: (form.get('senderName') ?? '').trim(),
    content: (form.get('content') ?? '').replaceAll('\r\n', '\n'),
    unlockDate: form.get('unlockDate') ?? '',
  };
}

type CapsuleFields = ReturnType<typeof readCapsuleForm>;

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

export async function listCapsules(db: D1Database, today: string) {
  const { results } = await db.prepare(`SELECT id, title, sender_name, unlock_date, (${capsuleDue}) AS opened
    FROM time_capsules WHERE deleted_at IS NULL
    ORDER BY unlock_date ASC, created_at DESC, id DESC`).bind(today).all<CapsuleSummary & { opened: number | null }>();
  return results.map(({ opened, ...capsule }) => ({
    ...capsule,
    opened: opened === 1,
    daysUntilOpen: isCalendarDate(capsule.unlock_date) ? calendarDaysBetween(today, capsule.unlock_date) : null,
  }));
}

export function getOpenedCapsule(db: D1Database, id: string, today: string) {
  return db.prepare(`SELECT id, title, sender_name, unlock_date, content FROM time_capsules
    WHERE id = ? AND deleted_at IS NULL AND ${capsuleDue}`)
    .bind(id, today).first<CapsuleSummary & Pick<TimeCapsuleRow, 'content'>>();
}

export async function createCapsule(db: D1Database, id: string, fields: CapsuleFields) {
  const { senderName, title, content, unlockDate } = fields;
  const timestamp = new Date().toISOString();
  const result = await db.prepare(`INSERT INTO time_capsules (id, sender_name, title, content, unlock_date, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
    .bind(id, senderName, title, content, unlockDate, timestamp, timestamp).run();
  return result.meta.changes === 1;
}
