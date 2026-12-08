import { calendarDaysBetween, isCalendarDate } from '../shared/age';
import type { CapsuleFields } from '../shared/capsule-form';
import type { TimeCapsuleRow } from '../shared/types';

/** 서울 기준 오늘(바인딩 값)에 열린 편지인지 판단하는 SQL 조건. 잠금은 서버에서만 판단한다. */
export const capsuleDue = 'date(unlock_date) = unlock_date AND unlock_date <= ?';

type SummaryRow = Pick<TimeCapsuleRow, 'id' | 'title' | 'sender_name' | 'unlock_date'>;

export interface CapsuleSummary {
  id: string;
  title: string;
  senderName: string;
  unlockDate: string;
  opened: boolean;
  /** 개봉일까지 남은 날 수. 날짜가 잘못 저장됐으면 null. */
  daysUntilOpen: number | null;
}

export interface OpenedCapsule {
  id: string;
  title: string;
  senderName: string;
  unlockDate: string;
  content: string;
}

export async function listCapsules(db: D1Database, today: string): Promise<CapsuleSummary[]> {
  const { results } = await db.prepare(`SELECT id, title, sender_name, unlock_date, (${capsuleDue}) AS opened
    FROM time_capsules WHERE deleted_at IS NULL
    ORDER BY unlock_date ASC, created_at DESC, id DESC`).bind(today).all<SummaryRow & { opened: number | null }>();
  return results.map((row) => ({
    id: row.id,
    title: row.title,
    senderName: row.sender_name,
    unlockDate: row.unlock_date,
    opened: row.opened === 1,
    daysUntilOpen: isCalendarDate(row.unlock_date) ? calendarDaysBetween(today, row.unlock_date) : null,
  }));
}

export async function getOpenedCapsule(db: D1Database, id: string, today: string): Promise<OpenedCapsule | null> {
  const row = await db.prepare(`SELECT id, title, sender_name, unlock_date, content FROM time_capsules
    WHERE id = ? AND deleted_at IS NULL AND ${capsuleDue}`)
    .bind(id, today).first<SummaryRow & Pick<TimeCapsuleRow, 'content'>>();
  return row && {
    id: row.id, title: row.title, senderName: row.sender_name, unlockDate: row.unlock_date, content: row.content,
  };
}

export async function createCapsule(db: D1Database, id: string, fields: CapsuleFields) {
  const { senderName, title, content, unlockDate } = fields;
  const timestamp = new Date().toISOString();
  const result = await db.prepare(`INSERT INTO time_capsules (id, sender_name, title, content, unlock_date, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
    .bind(id, senderName, title, content, unlockDate, timestamp, timestamp).run();
  return result.meta.changes === 1;
}
