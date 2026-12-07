import { describe, expect, it } from 'vitest';
import { ageOn, formatAge, todayInSeoul } from './age';

const fmt = (birth: string, date: string) => formatAge(ageOn(birth, date));

describe('ageOn / formatAge', () => {
  it('태어난 날은 D+0', () => {
    expect(ageOn('2026-05-10', '2026-05-10')).toEqual({ days: 0, months: 0, daysInMonth: 0 });
    expect(fmt('2026-05-10', '2026-05-10')).toBe('D+0');
  });

  it('1개월 미만은 D+N만 표기', () => {
    expect(fmt('2026-05-10', '2026-05-11')).toBe('D+1');
    expect(fmt('2026-05-10', '2026-06-09')).toBe('D+30');
  });

  it('매달 생일 날짜는 N개월 0일', () => {
    expect(fmt('2026-05-10', '2026-06-10')).toBe('D+31 · 1개월 0일');
    expect(fmt('2026-05-10', '2026-12-10')).toBe('D+214 · 7개월 0일');
  });

  it('개월 + 일', () => {
    expect(fmt('2026-05-10', '2026-12-12')).toBe('D+216 · 7개월 2일');
  });

  it('연도를 넘어가도 계산', () => {
    expect(fmt('2026-05-10', '2027-05-10')).toBe('D+365 · 12개월 0일');
    expect(fmt('2026-12-20', '2027-01-19')).toBe('D+30');
    expect(fmt('2026-12-20', '2027-01-20')).toBe('D+31 · 1개월 0일');
  });

  it('그 달에 생일 날짜가 없으면 마지막 날이 월 경계', () => {
    // 1/31생: 2월 경계는 2/28 (평년)
    expect(fmt('2027-01-31', '2027-02-27')).toBe('D+27');
    expect(fmt('2027-01-31', '2027-02-28')).toBe('D+28 · 1개월 0일');
    expect(fmt('2027-01-31', '2027-03-30')).toBe('D+58 · 1개월 30일');
    expect(fmt('2027-01-31', '2027-03-31')).toBe('D+59 · 2개월 0일');
    // 윤년: 2/29
    expect(fmt('2028-01-31', '2028-02-29')).toBe('D+29 · 1개월 0일');
    // 2/29생: 평년엔 2/28이 경계
    expect(fmt('2028-02-29', '2029-02-28')).toBe('D+365 · 12개월 0일');
  });

  it('생일 이전은 D-N', () => {
    expect(fmt('2026-05-10', '2026-05-01')).toBe('D-9');
  });

  it('잘못된 날짜는 에러', () => {
    expect(() => ageOn('2026-02-30', '2026-03-01')).toThrow();
    expect(() => ageOn('2026/05/10', '2026-06-01')).toThrow();
  });
});

describe('todayInSeoul', () => {
  it('UTC 전날 오후 3시 이후는 서울에선 다음 날', () => {
    expect(todayInSeoul(new Date('2026-12-06T14:59:59Z'))).toBe('2026-12-06');
    expect(todayInSeoul(new Date('2026-12-06T15:00:00Z'))).toBe('2026-12-07');
  });
});
