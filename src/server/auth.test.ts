import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { authenticate, createSession, getAuthSecrets, readSession, SESSION_MAX_AGE } from './auth';

const adminCode = 'hobona';
const hash = (code: string) => createHash('sha256').update(code).digest('hex');
const secrets = { ADMIN_PASSCODE_HASH: hash(adminCode), SESSION_SIGNING_KEY: 'a'.repeat(64) };
const now = 1_800_000_000_000;

describe('관리자 패스코드 인증', () => {
  it('맞는 패스코드에 관리자 역할을 준다 (앞뒤 공백은 무시)', () => {
    expect(authenticate(adminCode, secrets)).toBe('admin');
    expect(authenticate(` ${adminCode} `, secrets)).toBe('admin');
  });

  it('틀리거나 비어 있거나 형식이 맞지 않는 패스코드는 거부한다', () => {
    expect(authenticate('wrongg', secrets)).toBeNull();
    expect(authenticate('hobon', secrets)).toBeNull(); // 6자 미만
    expect(authenticate('', secrets)).toBeNull();
    expect(authenticate('hobona!!', secrets)).toBeNull();
    expect(authenticate('a'.repeat(65), secrets)).toBeNull();
  });

  it('개발용 `admin` 코드는 개발 인증에서만 허용한다', () => {
    const devSecrets = { ...secrets, ADMIN_PASSCODE_HASH: hash('admin') };
    expect(authenticate('admin', devSecrets, true)).toBe('admin');
    expect(authenticate('admin', devSecrets)).toBeNull();
  });

  it('시크릿이 누락되거나 형식이 잘못되면 인증을 설정하지 않는다', () => {
    expect(getAuthSecrets(secrets)).toEqual(secrets);
    expect(getAuthSecrets({})).toBeNull();
    expect(getAuthSecrets({ ...secrets, SESSION_SIGNING_KEY: 'abc' })).toBeNull();
    expect(getAuthSecrets({ ...secrets, ADMIN_PASSCODE_HASH: 'abc' })).toBeNull();
  });
});

describe('관리자 세션', () => {
  it('역할을 검증하고 만료 시각부터 거부한다', () => {
    const session = createSession(secrets, now);
    expect(readSession(session, secrets, now + SESSION_MAX_AGE * 1000 - 1)).toBe('admin');
    expect(readSession(session, secrets, now + SESSION_MAX_AGE * 1000)).toBeNull();
  });

  it('서명이나 형식을 변조한 세션과 예전 형식의 세션을 거부한다', () => {
    const session = createSession(secrets, now);
    expect(readSession(session.replace(/[^.]+$/, '0'.repeat(64)), secrets, now)).toBeNull();
    expect(readSession(`${session}.`, secrets, now)).toBeNull();
    expect(readSession(session.replace('v2.', 'v1.'), secrets, now)).toBeNull();
    expect(readSession(session.replace('.admin.', '.family.'), secrets, now)).toBeNull();
  });

  it.each(['ADMIN_PASSCODE_HASH', 'SESSION_SIGNING_KEY'] as const)('%s 교체 후 발급한 세션만 허용한다', (key) => {
    const next = { ...secrets, [key]: hash('rotation-test') };
    expect(readSession(createSession(secrets, now), next, now)).toBeNull();
    expect(readSession(createSession(next, now), next, now)).toBe('admin');
  });
});
