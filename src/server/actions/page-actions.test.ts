import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createTestD1 } from '../../test/fake-d1';
import { createTestR2 } from '../../test/fake-r2';
import { readSession, type AuthSecrets } from '../auth';
import { createEntry, getEntry, listTrash, trashEntry } from '../entries';
import { capsuleNewPage } from './capsule-new-page';
import { login } from './login-page';
import { trashPage } from './trash-page';
import { unattachedPage } from './unattached-page';

const site = 'https://nglog.test';
const post = (path: string, body: Record<string, string | string[]>, headers: Record<string, string> = {}) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(body)) for (const v of [value].flat()) params.append(key, v);
  return new Request(`${site}${path}`, { method: 'POST', body: params, headers: { Origin: site, ...headers } });
};

describe('trashPage', () => {
  it('복구하면 기록으로 이동하고, 상태가 바뀌었으면 409, 잘못된 요청은 400', async () => {
    const { db, sqlite } = createTestD1();
    try {
      const id = 'd0000000-0000-4000-8000-000000000001';
      await createEntry(db, id, { recordedDate: '2026-12-01', title: '기록', content: '', milestoneLabel: '', author: '아빠' }, []);
      await trashEntry(db, id, (await getEntry(db, id))!.version);
      const [{ deletedAt }] = await listTrash(db);

      expect(await trashPage(db, post('/entries/trash', { id, version: 'x' }))).toEqual({ kind: 'empty', status: 400 });
      expect(await trashPage(db, post('/entries/trash', { id, version: '2000-01-01T00:00:00.000Z' })))
        .toMatchObject({ kind: 'render', status: 409, state: { entries: [{ id }] } });
      expect(await trashPage(db, post('/entries/trash', { id, version: deletedAt }))).toEqual({ kind: 'redirect', location: `/#entry-${id}` });
      expect(await trashPage(db, new Request(`${site}/entries/trash`))).toMatchObject({ kind: 'render', status: 200, state: { entries: [] } });
    } finally {
      sqlite.close();
    }
  });
});

describe('capsuleNewPage', () => {
  const id = 'e0000000-0000-4000-8000-000000000001';
  const fields = { capsuleId: id, senderName: '엄마가', title: '편지', content: '본문', unlockDate: '2036-04-27' };
  const now = new Date('2026-12-08T03:00:00Z');

  it('JSON 요청은 저장 결과만, 일반 제출은 목록으로 이동한다. 중복 제출은 409', async () => {
    const { db, sqlite } = createTestD1();
    try {
      const json = { Accept: 'application/json' };
      expect(await capsuleNewPage(db, post('/capsules/new', fields, json), now)).toEqual({ kind: 'json', status: 201, body: { saved: true } });
      expect(await capsuleNewPage(db, post('/capsules/new', fields, json), now))
        .toEqual({ kind: 'json', status: 409, body: { error: expect.any(String) } });
      const other = { ...fields, capsuleId: 'e0000000-0000-4000-8000-000000000002' };
      expect(await capsuleNewPage(db, post('/capsules/new', other), now)).toEqual({ kind: 'redirect', location: '/capsules?sent=1' });
    } finally {
      sqlite.close();
    }
  });

  it('잘못된 입력은 편지 본문을 돌려보내지 않고 오류만 알린다', async () => {
    const { db, sqlite } = createTestD1();
    try {
      const result = await capsuleNewPage(db, post('/capsules/new', { ...fields, unlockDate: '2020-01-01' }, { Accept: 'application/json' }), now);
      expect(result).toEqual({ kind: 'json', status: 422, body: { error: '개봉일을 오늘이나 그 이후로 골라 주세요.' } });
      expect(await capsuleNewPage(db, post('/capsules/new', { ...fields, capsuleId: 'x' }), now))
        .toMatchObject({ kind: 'render', status: 400, state: { error: expect.any(String) } });
      expect(await capsuleNewPage(db, new Request(`${site}/capsules/new`), now))
        .toMatchObject({ kind: 'render', status: 200, state: { today: '2026-12-08', error: null } });
    } finally {
      sqlite.close();
    }
  });
});

describe('login', () => {
  const hash = (code: string) => createHash('sha256').update(code).digest('hex');
  const secrets: AuthSecrets = {
    FAMILY_PASSCODE_HASH: hash('family-code-0001'), ADMIN_PASSCODE_HASH: hash('admin-code-00001'), SESSION_SIGNING_KEY: 'a'.repeat(64),
  };
  const allow = { limit: async () => ({ success: true }) };

  it('맞는 패스코드는 그 역할의 세션을, 틀리면 401을 준다', async () => {
    const result = await login({ request: post('/login', { passcode: 'admin-code-00001' }), secrets, rateLimit: allow, dev: false });
    if (result.kind !== 'signed-in') throw new Error('로그인해야 합니다.');
    expect(readSession(result.session, secrets)).toBe('admin');
    expect(await login({ request: post('/login', { passcode: 'wrong-code-00000' }), secrets, rateLimit: allow, dev: false }))
      .toMatchObject({ kind: 'render', status: 401 });
    expect(await login({ request: post('/login', { passcode: 'admin' }), secrets, rateLimit: allow, dev: false }))
      .toMatchObject({ kind: 'render', status: 401 });
  });

  it('시도가 많으면 429, 시크릿이 없으면 503', async () => {
    const deny = { limit: async () => ({ success: false }) };
    expect(await login({ request: post('/login', { passcode: 'admin-code-00001' }), secrets, rateLimit: deny, dev: false }))
      .toMatchObject({ kind: 'render', status: 429, retryAfter: 60 });
    expect(await login({ request: post('/login', { passcode: 'admin-code-00001' }), secrets: null, rateLimit: allow, dev: false }))
      .toMatchObject({ kind: 'render', status: 503 });
  });
});

describe('unattachedPage', () => {
  it('확인란 없이 지우거나 아무것도 고르지 않으면 422, 다른 요청은 400', async () => {
    const { db, sqlite } = createTestD1();
    const { bucket } = createTestR2();
    try {
      const media = 'f0000000-0000-4000-8000-000000000001';
      expect(await unattachedPage(db, bucket, post('/entries/unattached', { action: 'delete', media })))
        .toMatchObject({ kind: 'render', status: 422, state: { error: expect.stringContaining('확인란') } });
      expect(await unattachedPage(db, bucket, post('/entries/unattached', { action: 'delete', confirm: 'yes' })))
        .toMatchObject({ kind: 'render', status: 422, state: { error: '지울 파일을 골라 주세요.' } });
      expect(await unattachedPage(db, bucket, post('/entries/unattached', { action: 'other' }))).toEqual({ kind: 'empty', status: 400 });
      expect(await unattachedPage(db, bucket, post('/entries/unattached', { action: 'delete', media, confirm: 'yes' })))
        .toMatchObject({ kind: 'render', status: 200, state: { notice: '파일 0개를 지웠어요.' } });
    } finally {
      sqlite.close();
    }
  });
});
