import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { authenticate, createSession, getAuthSecrets, readSession, SESSION_MAX_AGE } from './auth';

const familyCode = 'family-test-code';
const adminCode = 'admins-test-code';
const hash = (code: string) => createHash('sha256').update(code).digest('hex');
const secrets = {
  FAMILY_PASSCODE_HASH: hash(familyCode),
  ADMIN_PASSCODE_HASH: hash(adminCode),
  SESSION_SIGNING_KEY: 'a'.repeat(64),
};
const now = 1_800_000_000_000;

describe('패스코드 인증', () => {
  it('가족과 관리자 패스코드에 각 역할을 부여한다', () => {
    expect(authenticate(` ${familyCode} `, secrets)).toBe('family');
    expect(authenticate(adminCode, secrets)).toBe('admin');
  });

  it('잘못되거나 비어 있는 패스코드는 거부한다', () => {
    expect(authenticate('wrong-test-code_', secrets)).toBeNull();
    expect(authenticate('', secrets)).toBeNull();
  });

  it('개발용 짧은 코드는 개발 인증에서만 허용한다', () => {
    const devSecrets = { ...secrets, FAMILY_PASSCODE_HASH: hash('user'), ADMIN_PASSCODE_HASH: hash('admin') };
    expect(authenticate('admin', devSecrets, true)).toBe('admin');
    expect(authenticate('user', devSecrets, true)).toBe('family');
    expect(authenticate('admin', devSecrets)).toBeNull();
    expect(authenticate('user', devSecrets)).toBeNull();
  });

  it('시크릿이 누락되거나 형식과 역할 구분이 잘못되면 인증을 설정하지 않는다', () => {
    expect(getAuthSecrets(secrets)).toEqual(secrets);
    expect(getAuthSecrets({})).toBeNull();
    expect(getAuthSecrets({ ...secrets, SESSION_SIGNING_KEY: 'abc' })).toBeNull();
    expect(getAuthSecrets({ ...secrets, ADMIN_PASSCODE_HASH: secrets.FAMILY_PASSCODE_HASH })).toBeNull();
  });
});

describe('서명 세션', () => {
  it.each(['family', 'admin'] as const)('%s 세션의 역할을 검증하고 만료 시각부터 거부한다', (role) => {
    const session = createSession(role, secrets, now);
    expect(readSession(session, secrets, now + SESSION_MAX_AGE * 1000 - 1)).toBe(role);
    expect(readSession(session, secrets, now + SESSION_MAX_AGE * 1000)).toBeNull();
  });

  it('역할이나 서명을 변조한 세션과 잘못된 형식의 세션을 거부한다', () => {
    const session = createSession('family', secrets, now);
    expect(readSession(session.replace('.family.', '.admin.'), secrets, now)).toBeNull();
    expect(readSession(session.replace(/[^.]+$/, '0'.repeat(64)), secrets, now)).toBeNull();
    expect(readSession(`${session}.`, secrets, now)).toBeNull();
  });

  it.each(['FAMILY_PASSCODE_HASH', 'ADMIN_PASSCODE_HASH', 'SESSION_SIGNING_KEY'] as const)(
    '%s 교체 후 발급한 세션만 허용한다',
    (key) => {
      const next = { ...secrets, [key]: hash('rotation-test') };
      for (const role of ['family', 'admin'] as const) {
        expect(readSession(createSession(role, secrets, now), next, now)).toBeNull();
        expect(readSession(createSession(role, next, now), next, now)).toBe(role);
      }
    },
  );
});
