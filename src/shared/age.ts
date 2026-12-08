/**
 * 월령 계산 (plan.md F-01)
 * - 태어난 날 = D+0. 달수도 0부터 센다 (매달 생일 날짜 = "N개월 0일").
 * - 모든 날짜는 Asia/Seoul 기준 "YYYY-MM-DD" 문자열로 다룬다.
 * - 그 달에 생일 날짜가 없으면(예: 31일생의 2월) 그 달의 마지막 날을 월 경계로 본다.
 */

export const TIME_ZONE = 'Asia/Seoul';

export interface Age {
  /** 생일로부터 지난 일수. 생일 당일 0, 생일 이전이면 음수. */
  days: number;
  /** 완전히 지난 달수 (생일 이전이면 0). */
  months: number;
  /** 마지막 월 경계 이후 지난 일수 (생일 이전이면 0). */
  daysInMonth: number;
}

interface YMD {
  y: number;
  m: number; // 1-12
  d: number;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parse(date: string): YMD {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error(`날짜 형식은 YYYY-MM-DD 여야 합니다: "${date}"`);
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (m < 1 || m > 12 || d < 1 || d > lastDayOfMonth(y, m)) {
    throw new Error(`존재하지 않는 날짜입니다: "${date}"`);
  }
  return { y, m, d };
}

function lastDayOfMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    parse(value);
    return true;
  } catch {
    return false;
  }
}

/** 날짜를 시간대와 무관한 일련번호(일)로 바꾼다. */
function dayNumber({ y, m, d }: YMD): number {
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

export function calendarDaysBetween(from: string, to: string): number {
  return dayNumber(parse(to)) - dayNumber(parse(from));
}

/** 생일로부터 k번째 월 경계 날짜. */
function monthBoundary(birth: YMD, k: number): YMD {
  const total = birth.m - 1 + k;
  const y = birth.y + Math.floor(total / 12);
  const m = (total % 12) + 1;
  return { y, m, d: Math.min(birth.d, lastDayOfMonth(y, m)) };
}

export function ageOn(birthDate: string, date: string): Age {
  const birth = parse(birthDate);
  const target = parse(date);
  const days = dayNumber(target) - dayNumber(birth);
  if (days < 0) return { days, months: 0, daysInMonth: 0 };

  let months = (target.y - birth.y) * 12 + (target.m - birth.m);
  if (dayNumber(monthBoundary(birth, months)) > dayNumber(target)) months -= 1;
  const daysInMonth = dayNumber(target) - dayNumber(monthBoundary(birth, months));
  return { days, months, daysInMonth };
}

/** "D+216 · 7개월 2일", 1개월 미만은 "D+N", 생일 이전은 "D-N". */
export function formatAge(age: Age): string {
  if (age.days < 0) return `D${age.days}`;
  const dDay = `D+${age.days}`;
  if (age.months === 0) return dDay;
  return `${dDay} · ${age.months}개월 ${age.daysInMonth}일`;
}

/** 서울 기준 오늘 날짜 ("YYYY-MM-DD"). 서버(UTC)에서도 올바른 날짜를 준다. */
export function todayInSeoul(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
