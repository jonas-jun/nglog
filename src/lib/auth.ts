import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type Role = 'family' | 'admin';

export interface AuthSecrets {
  FAMILY_PASSCODE_HASH: string;
  ADMIN_PASSCODE_HASH: string;
  SESSION_SIGNING_KEY: string;
}

export const SESSION_MAX_AGE = 30 * 24 * 60 * 60;
const hex256 = /^[0-9a-f]{64}$/;
const passcodePattern = /^[A-Za-z0-9_-]{16}$/;

export function getAuthSecrets(env: Partial<AuthSecrets>): AuthSecrets | null {
  const { FAMILY_PASSCODE_HASH, ADMIN_PASSCODE_HASH, SESSION_SIGNING_KEY } = env;
  if (
    !FAMILY_PASSCODE_HASH || !hex256.test(FAMILY_PASSCODE_HASH) ||
    !ADMIN_PASSCODE_HASH || !hex256.test(ADMIN_PASSCODE_HASH) ||
    FAMILY_PASSCODE_HASH === ADMIN_PASSCODE_HASH ||
    !SESSION_SIGNING_KEY || !hex256.test(SESSION_SIGNING_KEY)
  ) {
    return null;
  }

  return { FAMILY_PASSCODE_HASH, ADMIN_PASSCODE_HASH, SESSION_SIGNING_KEY };
}

export function authenticate(passcode: string, secrets: AuthSecrets, dev = false): Role | null {
  const code = passcode.trim();
  if (!passcodePattern.test(code) && !(dev && (code === 'admin' || code === 'user'))) return null;

  const hash = createHash('sha256').update(code).digest();
  const family = timingSafeEqual(hash, Buffer.from(secrets.FAMILY_PASSCODE_HASH, 'hex'));
  const admin = timingSafeEqual(hash, Buffer.from(secrets.ADMIN_PASSCODE_HASH, 'hex'));

  if (admin) return 'admin';
  return family ? 'family' : null;
}

function sign(payload: string, secrets: AuthSecrets) {
  // 현재 패스코드 해시를 서명에 포함해 어느 역할의 패스코드를 바꿔도 기존 세션을 폐기한다.
  return createHmac('sha256', Buffer.from(secrets.SESSION_SIGNING_KEY, 'hex'))
    .update(`nglog:${secrets.FAMILY_PASSCODE_HASH}:${secrets.ADMIN_PASSCODE_HASH}:${payload}`)
    .digest();
}

export function createSession(role: Role, secrets: AuthSecrets, now = Date.now()) {
  const expiration = Math.floor(now / 1000) + SESSION_MAX_AGE;
  const payload = `v1.${role}.${expiration}`;
  return `${payload}.${sign(payload, secrets).toString('hex')}`;
}

export function readSession(token: string, secrets: AuthSecrets, now = Date.now()): Role | null {
  const [version, role, expiration, signature, extra] = token.split('.');
  if (
    version !== 'v1' || (role !== 'family' && role !== 'admin') ||
    !/^\d{1,16}$/.test(expiration ?? '') || Number(expiration) <= now / 1000 ||
    !hex256.test(signature ?? '') || extra !== undefined
  ) {
    return null;
  }

  const expected = sign(`${version}.${role}.${expiration}`, secrets);
  return timingSafeEqual(expected, Buffer.from(signature, 'hex')) ? role : null;
}
