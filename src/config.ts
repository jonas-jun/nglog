import { env } from 'cloudflare:workers';
import { isCalendarDate } from './shared/age';

export const SITE_TITLE = '나경이의 첫 순간들';
export const SITE_SUBTITLE = "Nagyeong's First Moments";

/** 생년월일(서울 기준). 모든 월령 계산의 기준이라 잘못되면 원인이 분명한 오류로 바로 멈춘다. */
export const BIRTH_DATE = readBirthDate(env.BIRTH_DATE);

export function readBirthDate(value: unknown): string {
  if (!isCalendarDate(value)) {
    throw new Error(`wrangler.jsonc의 vars.BIRTH_DATE는 YYYY-MM-DD 형식의 날짜여야 합니다. (현재 값: ${JSON.stringify(value)})`);
  }
  return value;
}
