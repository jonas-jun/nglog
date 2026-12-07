import { describe, expect, it } from 'vitest';
import { chapterTitle, formatKoreanDate, groupByMonth } from './timeline';
import type { Entry } from './types';

const entry = (id: string, recordedDate: string): Entry => ({
  id,
  recordedDate,
  title: id,
  content: '',
  milestoneLabel: null,
  author: '아빠',
  media: [],
});

describe('groupByMonth', () => {
  const birth = '2026-04-27';

  it('월령 챕터로 묶고, 챕터와 기록 모두 최신순', () => {
    const chapters = groupByMonth(
      [
        entry('a', '2026-04-27'), // 0개월
        entry('c', '2026-05-27'), // 1개월 0일
        entry('b', '2026-05-26'), // 0개월
        entry('d', '2026-06-10'), // 1개월
      ],
      birth,
    );
    expect(chapters.map((c) => [c.month, c.entries.map((e) => e.id)])).toEqual([
      [1, ['d', 'c']],
      [0, ['b', 'a']],
    ]);
  });

  it('생일 이전 기록은 -1 챕터 ("만나기 전")', () => {
    const chapters = groupByMonth([entry('x', '2026-03-01'), entry('y', '2026-04-27')], birth);
    expect(chapters.map((c) => c.month)).toEqual([0, -1]);
    expect(chapterTitle(-1)).toBe('만나기 전');
    expect(chapterTitle(7)).toBe('7개월');
  });

  it('빈 목록은 빈 챕터', () => {
    expect(groupByMonth([], birth)).toEqual([]);
  });
});

describe('formatKoreanDate', () => {
  it('앞자리 0을 빼고 한국어로', () => {
    expect(formatKoreanDate('2026-09-01')).toBe('2026년 9월 1일');
  });
});
