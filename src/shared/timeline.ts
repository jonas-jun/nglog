import { ageOn } from './age';
import type { Entry } from './types';

export interface Chapter {
  /** 월령 (0부터). 생일 이전 기록은 -1. */
  month: number;
  entries: Entry[];
}

/** 기록을 월령 챕터로 묶는다. 챕터와 챕터 안 기록 모두 최신순. */
export function groupByMonth(entries: Entry[], birthDate: string): Chapter[] {
  const sorted = [...entries].sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
  const chapters: Chapter[] = [];
  for (const entry of sorted) {
    const age = ageOn(birthDate, entry.recordedDate);
    const month = age.days < 0 ? -1 : age.months;
    const last = chapters.at(-1);
    if (last?.month === month) last.entries.push(entry);
    else chapters.push({ month, entries: [entry] });
  }
  return chapters;
}

export const chapterTitle = (month: number) => (month < 0 ? '만나기 전' : `${month}개월`);

export function anniversariesOn(entries: Entry[], today: string) {
  const year = Number(today.slice(0, 4));
  const monthDay = today.slice(5);
  const groups = new Map<number, Entry[]>();
  for (const entry of entries) {
    if (entry.recordedDate >= today || entry.recordedDate.slice(5) !== monthDay) continue;
    const yearsAgo = year - Number(entry.recordedDate.slice(0, 4));
    const group = groups.get(yearsAgo);
    if (group) group.push(entry);
    else groups.set(yearsAgo, [entry]);
  }
  return [...groups].sort(([a], [b]) => a - b).map(([yearsAgo, matches]) => ({ yearsAgo, entries: matches }));
}

/** "2026-09-21" → "2026년 9월 21일" */
export function formatKoreanDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}
