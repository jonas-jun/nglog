import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

// 로그인은 관리자만 한다. 로그인하지 않은 방문자는 주소만 있으면 일기장을 읽는 'family'(열람자)다.
// 열람자에게는 세션이 없고, 관리자 세션만 서명된 쿠키로 발급한다.
export type Role = 'family' | 'admin';

export interface AuthSecrets {
  ADMIN_PASSCODE_HASH: string;
  SESSION_SIGNING_KEY: string;
}

export const SESSION_MAX_AGE = 30 * 24 * 60 * 60;
const hex256 = /^[0-9a-f]{64}$/;
// 입력 형식만 확인한다. 실제 판정은 해시 비교가 한다.
const passcodePattern = /^[A-Za-z0-9_-]{6,64}$/;

export function getAuthSecrets(env: Partial<AuthSecrets>): AuthSecrets | null {
  const { ADMIN_PASSCODE_HASH, SESSION_SIGNING_KEY } = env;
  if (
    !ADMIN_PASSCODE_HASH || !hex256.test(ADMIN_PASSCODE_HASH) ||
    !SESSION_SIGNING_KEY || !hex256.test(SESSION_SIGNING_KEY)
  ) {
    return null;
  }

  return { ADMIN_PASSCODE_HASH, SESSION_SIGNING_KEY };
}

export function authenticate(passcode: string, secrets: AuthSecrets, dev = false): 'admin' | null {
  const code = passcode.trim();
  if (!passcodePattern.test(code) && !(dev && code === 'admin')) return null;

  const hash = createHash('sha256').update(code).digest();
  return timingSafeEqual(hash, Buffer.from(secrets.ADMIN_PASSCODE_HASH, 'hex')) ? 'admin' : null;
}

function sign(payload: string, secrets: AuthSecrets) {
  // 현재 패스코드 해시를 서명에 포함해 패스코드를 바꾸면 기존 세션을 모두 폐기한다.
  return createHmac('sha256', Buffer.from(secrets.SESSION_SIGNING_KEY, 'hex'))
    .update(`nglog:${secrets.ADMIN_PASSCODE_HASH}:${payload}`)
    .digest();
}

export function createSession(secrets: AuthSecrets, now = Date.now()) {
  const expiration = Math.floor(now / 1000) + SESSION_MAX_AGE;
  const payload = `v2.admin.${expiration}`;
  return `${payload}.${sign(payload, secrets).toString('hex')}`;
}

export function readSession(token: string, secrets: AuthSecrets, now = Date.now()): 'admin' | null {
  const [version, role, expiration, signature, extra] = token.split('.');
  if (
    version !== 'v2' || role !== 'admin' ||
    !/^\d{1,16}$/.test(expiration ?? '') || Number(expiration) <= now / 1000 ||
    !hex256.test(signature ?? '') || extra !== undefined
  ) {
    return null;
  }

  const expected = sign(`${version}.${role}.${expiration}`, secrets);
  return timingSafeEqual(expected, Buffer.from(signature, 'hex')) ? role : null;
}
