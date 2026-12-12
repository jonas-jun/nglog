import { describe, expect, it } from 'vitest';
import { anniversariesOn, anniversaryLinkBase, chapterTitle, filterTimeline, formatKoreanDate, groupTimeline, readTimelineQuery, withTimelineQuery } from './timeline';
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

describe('groupTimeline', () => {
  const birth = '2026-04-27';

  it('월령 챕터로 묶고, 챕터와 기록 모두 최신순', () => {
    const chapters = groupTimeline(
      [
        entry('a', '2026-04-27'), // 0개월
        entry('c', '2026-05-27'), // 1개월 0일
        entry('b', '2026-05-26'), // 0개월
        entry('d', '2026-06-10'), // 1개월
      ],
      birth,
    );
    expect(chapters.map((c) => [c.key, c.entries.map((e) => e.id)])).toEqual([
      ['m1', ['d', 'c']],
      ['m0', ['b', 'a']],
    ]);
  });

  it('생일 이전 기록은 만나기 전 챕터에 모은다', () => {
    const chapters = groupTimeline([entry('x', '2026-03-01'), entry('y', '2026-04-27')], birth);
    expect(chapters.map((c) => c.key)).toEqual(['m0', 'before']);
    expect(chapterTitle('before')).toBe('만나기 전');
    expect(chapterTitle('m7')).toBe('7개월');
  });

  it('두 돌 전날까지는 월령, 두 돌부터는 생일 기준으로 묶는다', () => {
    const chapters = groupTimeline([
      entry('last-month', '2028-04-26'),
      entry('second-birthday', '2028-04-27'),
      entry('last-day-at-two', '2029-04-26'),
      entry('third-birthday', '2029-04-27'),
    ], birth, 'asc');
    expect(chapters.map((c) => [c.key, chapterTitle(c.key), c.entries.map((e) => e.id)])).toEqual([
      ['m23', '23개월', ['last-month']],
      ['y2', '2살', ['second-birthday', 'last-day-at-two']],
      ['y3', '3살', ['third-birthday']],
    ]);
  });

  it('2월 29일생의 평년 생일 경계는 2월 말일이다', () => {
    const chapters = groupTimeline([entry('before', '2030-02-27'), entry('boundary', '2030-02-28')], '2028-02-29');
    expect(chapters.map((c) => [c.key, c.entries.map((e) => e.id)])).toEqual([
      ['y2', ['boundary']],
      ['m23', ['before']],
    ]);
  });

  it('정렬을 바꾸면 같은 날짜 기록의 순서도 뒤집는다', () => {
    const chapters = groupTimeline([entry('newer', birth), entry('older', birth)], birth, 'asc');
    expect(chapters[0].entries.map((e) => e.id)).toEqual(['older', 'newer']);
  });

  it('빈 목록은 빈 챕터', () => {
    expect(groupTimeline([], birth)).toEqual([]);
  });
});

describe('timeline query', () => {
  it.each(['', 'filter=all&sort=desc', 'filter=unknown&sort=unknown'])('기본값으로 읽는다 (%s)', (query) => {
    expect(readTimelineQuery(new URLSearchParams(query))).toEqual({ filter: 'all', sort: 'desc' });
  });

  it('공유 주소에서 첫 순간과 과거순을 읽는다', () => {
    expect(readTimelineQuery(new URLSearchParams('filter=milestone&sort=asc'))).toEqual({ filter: 'milestone', sort: 'asc' });
  });

  it('기본값을 생략하고 다른 쿼리와 기록 앵커를 보존한다', () => {
    const url = new URL('https://nglog.test/?from=share&sort=desc#entry-a');
    const updated = withTimelineQuery(url, { filter: 'milestone', sort: 'asc' });
    expect(updated.href).toBe('https://nglog.test/?from=share&sort=asc&filter=milestone#entry-a');
    expect(withTimelineQuery(updated, { filter: 'all', sort: 'desc' }).href).toBe('https://nglog.test/?from=share#entry-a');
    expect(url.href).toBe('https://nglog.test/?from=share&sort=desc#entry-a');
  });

  it('지난날의 기록 링크는 첫 순간 필터를 풀고 정렬을 유지한다', () => {
    const url = new URL('https://nglog.test/?filter=milestone&sort=asc');
    expect(anniversaryLinkBase(url, { filter: 'milestone', sort: 'asc' })).toBe('/?sort=asc');
    expect(anniversaryLinkBase(url, { filter: 'all', sort: 'asc' })).toBe('');
  });
});

describe('filterTimeline', () => {
  const chapters = [[true, false], [false], []];

  it('전체 보기는 모든 기록과 기록이 있는 챕터를 보인다', () => {
    expect(filterTimeline(chapters, false)).toEqual({
      entries: [[true, true], [true], []], chapters: [true, true, false], showEmptyMilestones: false,
    });
  });

  it('첫 순간만 보면 첫 순간이 없는 챕터는 숨긴다', () => {
    expect(filterTimeline(chapters, true)).toEqual({
      entries: [[true, false], [false], []], chapters: [true, false, false], showEmptyMilestones: false,
    });
  });

  it('첫 순간이 하나도 없으면 안내 문구를 보인다', () => {
    expect(filterTimeline([[false]], true).showEmptyMilestones).toBe(true);
  });
});

describe('formatKoreanDate', () => {
  it('앞자리 0을 빼고 한국어로', () => {
    expect(formatKoreanDate('2026-09-01')).toBe('2026년 9월 1일');
  });
});

describe('anniversariesOn', () => {
  it('월·일이 같은 과거 기록만 연도별로 최근 것부터 모은다', () => {
    const earlier = entry('a', '2026-12-08');
    const recent = entry('b', '2027-12-08');
    const sameDay = entry('e', '2027-12-08');
    expect(anniversariesOn([
      earlier, entry('unrelated', '2027-12-09'), recent, sameDay,
      entry('today', '2028-12-08'), entry('future', '2029-12-08'),
    ], '2028-12-08')).toEqual([
      { yearsAgo: 1, entries: [recent, sameDay] },
      { yearsAgo: 2, entries: [earlier] },
    ]);
  });

  it('윤일 기록은 실제 2월 29일에 보여준다', () => {
    const leapDay = entry('leap', '2028-02-29');
    expect(anniversariesOn([leapDay], '2029-02-28')).toEqual([]);
    expect(anniversariesOn([leapDay], '2032-02-29')).toEqual([{ yearsAgo: 4, entries: [leapDay] }]);
  });
});
