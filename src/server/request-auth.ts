import { createHash, randomBytes } from 'node:crypto';
import { getAuthSecrets, type AuthSecrets } from './auth';

// 개발 서버에서는 관리자 패스코드 `admin`을 쓴다.
const developmentSecrets = import.meta.env.DEV ? {
  ADMIN_PASSCODE_HASH: hash('admin'),
  SESSION_SIGNING_KEY: randomBytes(32).toString('hex'),
} : null;

function hash(code: string) {
  return createHash('sha256').update(code).digest('hex');
}

export function getRequestAuthSecrets(env: Partial<AuthSecrets>) {
  if (!developmentSecrets) return getAuthSecrets(env);
  return getAuthSecrets({ ...developmentSecrets, SESSION_SIGNING_KEY: env.SESSION_SIGNING_KEY }) ?? developmentSecrets;
}
