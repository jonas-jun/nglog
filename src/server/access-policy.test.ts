import { describe, expect, it } from 'vitest';
import { checkAccess, normalizePath } from './access-policy';
import type { Role } from './auth';

const site = 'https://nglog.test';
const access = (role: Role | null, pathname: string, method = 'GET', origin: string | null = site) =>
  checkAccess({ method, pathname, origin, siteOrigin: site, role });
const kind = (...args: Parameters<typeof access>) => {
  const result = access(...args);
  return result.kind === 'deny' ? result.status : result.kind;
};

describe('checkAccess', () => {
  it.each([
    // [역할, 경로, 기대]
    [null, '/', 'login'],
    [null, '/capsules', 'login'],
    [null, '/login', 'next'],
    [null, '/media/x/800', 401],
    [null, '/api/backup', 401],
    ['family', '/', 'next'],
    ['family', '/capsules', 'next'],
    ['family', '/capsules/new', 'next'],
    ['family', '/media/x/800', 'next'],
    ['family', '/entries/new', 403],
    ['family', '/entries/trash', 403],
    ['family', '/entries/unattached', 403],
    ['family', '/entries/90000000-0000-4000-8000-000000000001', 403],
    ['family', '/backup', 403],
    ['family', '/upload', 403],
    ['family', '/api/uploads', 403],
    ['family', '/api/backup', 403],
    ['family', '/api/backup/x/original', 403],
    ['admin', '/entries/new', 'next'],
    ['admin', '/backup', 'next'],
    ['admin', '/api/uploads', 'next'],
  ] as const)('%s %s → %s', (role, path, expected) => {
    expect(kind(role, path)).toBe(expected);
  });

  it('라우터가 같은 경로로 볼 수 있는 변형도 관리자 경로로 막는다', () => {
    for (const path of ['/%65ntries/new', '//entries/new', '/Entries/new', '/backup/', '/BACKUP', '/api//uploads']) {
      expect(kind('family', path)).toBe(403);
    }
    expect(kind('family', '/%E0%A4%A')).toBe(400);
  });

  it('비슷한 이름의 다른 경로는 관리자 경로가 아니다', () => {
    expect(kind('family', '/entries-archive')).toBe('next');
    expect(kind('family', '/backups')).toBe('next');
  });

  it('GET/HEAD가 아닌 요청은 같은 출처만 받는다', () => {
    expect(kind('admin', '/entries/new', 'POST')).toBe('next');
    expect(kind('admin', '/entries/new', 'POST', 'https://evil.test')).toBe(403);
    expect(kind('admin', '/api/uploads', 'POST', null)).toBe(403);
    expect(kind(null, '/login', 'POST', 'https://evil.test')).toBe(403);
    expect(kind(null, '/login', 'POST')).toBe('next');
    expect(kind('family', '/logout', 'POST', 'https://evil.test')).toBe(403);
    expect(kind('family', '/', 'GET', 'https://evil.test')).toBe('next');
  });
});

describe('normalizePath', () => {
  it('퍼센트 인코딩·겹친 슬래시·대소문자·끝 슬래시를 정리한다', () => {
    expect(normalizePath('/%65ntries//New/')).toBe('/entries/new');
    expect(normalizePath('/')).toBe('/');
  });
});
