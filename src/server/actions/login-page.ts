import { authenticate, createSession, type AuthSecrets } from '../auth';
import { readForm } from '../request-body';

type LoginResult =
  | { kind: 'signed-in'; session: string }
  | { kind: 'render'; status: number; error: string; retryAfter?: number };

interface Input {
  request: Request;
  secrets: AuthSecrets | null;
  /** 같은 IP의 로그인 시도 제한 (Workers Rate Limiting 바인딩) */
  rateLimit: { limit(options: { key: string }): Promise<{ success: boolean }> };
  /** 개발 서버에서는 admin/user 패스코드를 허용한다. */
  dev: boolean;
}

export async function login({ request, secrets, rateLimit, dev }: Input): Promise<LoginResult> {
  if (!secrets) {
    console.error('로그인 시크릿 구성이 잘못되었습니다.');
    return { kind: 'render', status: 503, error: '지금은 로그인할 수 없어요. 잠시 후 다시 시도해 주세요.' };
  }
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const { success } = await rateLimit.limit({ key: ip });
  if (!success) {
    return { kind: 'render', status: 429, retryAfter: 60, error: '로그인 시도가 너무 많아요. 1분 뒤 다시 시도해 주세요.' };
  }
  const passcode = (await readForm(request, 1024))?.get('passcode') ?? null;
  const role = passcode === null ? null : authenticate(passcode, secrets, dev);
  if (role) return { kind: 'signed-in', session: createSession(role, secrets) };
  return { kind: 'render', status: 401, error: '패스코드가 맞지 않아요. 다시 확인해 주세요.' };
}
