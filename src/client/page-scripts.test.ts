import { describe, expect, it } from 'vitest';
import { filterTimeline } from './timeline-controls';
import { canCreateEntry } from './unattached-page';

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

describe('canCreateEntry', () => {
  it('하나 이상, 모두 완료된 파일일 때만', () => {
    expect(canCreateEntry([])).toBe(false);
    expect(canCreateEntry([true, true])).toBe(true);
    expect(canCreateEntry([true, false])).toBe(false);
  });
});
