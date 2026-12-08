import type { Role } from './auth';

// 모든 요청의 접근 규칙을 한곳에서 정한다 (#11). 페이지와 API는 따로 권한·출처를 검사하지 않는다.
// 새 관리자 전용 경로를 만들면 ADMIN_PATHS에 추가한다.

const ADMIN_PATHS = ['/entries', '/backup', '/upload', '/api/uploads', '/api/backup'];
const PUBLIC_PATHS = ['/login'];

export type Access =
  | { kind: 'next' }
  | { kind: 'login' }
  | { kind: 'deny'; status: 400 | 401 | 403; message: string | null };

/** 라우터가 같은 페이지로 해석할 수 있는 변형(퍼센트 인코딩, 겹친 슬래시, 대소문자)을 하나로 맞춘다. */
export function normalizePath(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const collapsed = decoded.toLowerCase().replace(/\/{2,}/g, '/');
  return collapsed.length > 1 ? collapsed.replace(/\/$/, '') : collapsed;
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export function isAdminPath(path: string) {
  return ADMIN_PATHS.some((prefix) => under(path, prefix));
}

interface Request {
  method: string;
  pathname: string;
  /** 요청의 Origin 헤더 (없으면 null) */
  origin: string | null;
  siteOrigin: string;
  role: Role | null;
}

export function checkAccess({ method, pathname, origin, siteOrigin, role }: Request): Access {
  const path = normalizePath(pathname);
  if (path === null) return { kind: 'deny', status: 400, message: null };

  // 상태를 바꾸는 요청은 같은 사이트에서 온 것만 받는다 (CSRF).
  if (method !== 'GET' && method !== 'HEAD' && origin !== siteOrigin) {
    return { kind: 'deny', status: 403, message: '페이지를 다시 열고 시도해 주세요.' };
  }
  if (PUBLIC_PATHS.some((prefix) => under(path, prefix))) return { kind: 'next' };

  if (!role) {
    return under(path, '/api') || under(path, '/media')
      ? { kind: 'deny', status: 401, message: null }
      : { kind: 'login' };
  }
  if (isAdminPath(path) && role !== 'admin') {
    return { kind: 'deny', status: 403, message: '관리자만 사용할 수 있어요.' };
  }
  return { kind: 'next' };
}
