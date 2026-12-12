import { ageOn } from './age';
import type { Entry } from './types';

type ChapterKey = 'before' | `m${number}` | `y${number}`;
type TimelineFilter = 'all' | 'milestone';
type TimelineSort = 'desc' | 'asc';

export interface TimelineQuery {
  filter: TimelineFilter;
  sort: TimelineSort;
}

interface Chapter {
  key: ChapterKey;
  entries: Entry[];
}

function chapterKey(birthDate: string, recordedDate: string): ChapterKey {
  const age = ageOn(birthDate, recordedDate);
  if (age.days < 0) return 'before';
  return age.months < 24 ? `m${age.months}` : `y${Math.floor(age.months / 12)}`;
}

export function groupTimeline(entries: Entry[], birthDate: string, sort: TimelineSort = 'desc'): Chapter[] {
  const sorted = [...entries].sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
  if (sort === 'asc') sorted.reverse();
  const chapters: Chapter[] = [];
  for (const entry of sorted) {
    const key = chapterKey(birthDate, entry.recordedDate);
    const last = chapters.at(-1);
    if (last?.key === key) last.entries.push(entry);
    else chapters.push({ key, entries: [entry] });
  }
  return chapters;
}

export function chapterTitle(key: ChapterKey): string {
  if (key === 'before') return '만나기 전';
  return `${key.slice(1)}${key.startsWith('m') ? '개월' : '살'}`;
}

export function readTimelineQuery(params: URLSearchParams): TimelineQuery {
  return {
    filter: params.get('filter') === 'milestone' ? 'milestone' : 'all',
    sort: params.get('sort') === 'asc' ? 'asc' : 'desc',
  };
}

export function withTimelineQuery(url: URL, { filter, sort }: TimelineQuery): URL {
  const next = new URL(url);
  if (filter === 'milestone') next.searchParams.set('filter', filter);
  else next.searchParams.delete('filter');
  if (sort === 'asc') next.searchParams.set('sort', sort);
  else next.searchParams.delete('sort');
  return next;
}

export function anniversaryLinkBase(url: URL, query: TimelineQuery): string {
  if (query.filter === 'all') return '';
  const allEntries = withTimelineQuery(url, { ...query, filter: 'all' });
  return `${allEntries.pathname}${allEntries.search}`;
}

export function filterTimeline(milestonesByChapter: boolean[][], onlyMilestones: boolean) {
  const entries = milestonesByChapter.map((chapter) => chapter.map((isMilestone) => !onlyMilestones || isMilestone));
  const chapters = entries.map((chapter) => chapter.some(Boolean));
  return { entries, chapters, showEmptyMilestones: onlyMilestones && !chapters.some(Boolean) };
}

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
