import { createHash, randomBytes } from 'node:crypto';
import { getAuthSecrets, type AuthSecrets } from './auth';

const developmentSecrets = import.meta.env.DEV ? {
  FAMILY_PASSCODE_HASH: hash('user'),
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
