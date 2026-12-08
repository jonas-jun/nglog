import { describe, expect, it } from 'vitest';
import { env } from './cloudflare-workers';

describe('config', () => {
  it('BIRTH_DATE가 잘못되면 원인을 알려주며 멈춘다', async () => {
    env.BIRTH_DATE = '2026-04-27';
    const { BIRTH_DATE, readBirthDate } = await import('../config');
    expect(BIRTH_DATE).toBe('2026-04-27');
    expect(() => readBirthDate(undefined)).toThrow('vars.BIRTH_DATE');
    expect(() => readBirthDate('2026-02-30')).toThrow('YYYY-MM-DD');
  });
});
