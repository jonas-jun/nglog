import { describe, expect, it } from 'vitest';
import { manifestKey } from '../../shared/media-keys';
import type { UploadManifest } from '../../shared/upload-protocol';
import { createTestD1 } from '../../test/fake-d1';
import { createTestR2 } from '../../test/fake-r2';
import { getEntry } from '../entries';
import { entryPage } from './entry-page';

const site = 'https://nglog.test';
const entryId = 'b0000000-0000-4000-8000-000000000001';
const media = (n: number) => `c0000000-0000-4000-8000-00000000000${n}`;
const now = new Date('2026-12-08T03:00:00Z');

function manifest(id: string, overrides: Partial<UploadManifest> = {}): UploadManifest {
  return {
    id, extension: 'jpg', recordedDate: '2026-12-01', takenAt: null, width: 1600, height: 1200,
    bytes: 1000, durationSec: null, previewBytes: [10, 5], uploadId: null, complete: true, ...overrides,
  };
}

function setup() {
  const { db, sqlite } = createTestD1();
  const r2 = createTestR2();
  r2.put(manifestKey(media(1)), JSON.stringify(manifest(media(1), { takenAt: '2026-11-20T09:00:00+09:00' })));
  r2.put(manifestKey(media(2)), JSON.stringify(manifest(media(2), { takenAt: '2026-11-25T09:00:00+09:00' })));
  r2.put(manifestKey(media(3)), JSON.stringify(manifest(media(3), { complete: false })));
  const page = (routeId: string, init?: { body?: Record<string, string | string[]>; query?: string }) => {
    const url = new URL(`${site}/entries/${routeId}${init?.query ?? ''}`);
    let request = new Request(url);
    if (init?.body) {
      const body = new URLSearchParams();
      for (const [key, value] of Object.entries(init.body)) for (const v of [value].flat()) body.append(key, v);
      request = new Request(url, { method: 'POST', body, headers: { Origin: site } });
    }
    return entryPage({ db, bucket: r2.bucket, routeId, request, url, now });
  };
  return { db, sqlite, page };
}

const form = { recordedDate: '2026-12-01', title: '첫 기록', content: '본문', milestoneLabel: '', authorChoice: '엄마' };

describe('entryPage', () => {
  it('새 기록 화면은 서울 기준 오늘 날짜로 시작하고, 없는 기록은 404', async () => {
    const { sqlite, page } = setup();
    try {
      const result = await page('new');
      expect(result).toMatchObject({ kind: 'render', status: 200, state: { isNew: true, fields: { recordedDate: '2026-12-08', author: '아빠' } } });
      expect(await page(entryId)).toEqual({ kind: 'empty', status: 404 });
      expect(await page('not-a-uuid')).toEqual({ kind: 'empty', status: 404 });
    } finally {
      sqlite.close();
    }
  });

  it('저장하면 기록으로 이동하고, 같은 화면을 다시 제출해도 하나만 만든다', async () => {
    const { db, sqlite, page } = setup();
    try {
      const body = { ...form, action: 'save', entryId, mediaId: [media(2), media(1)] };
      expect(await page('new', { body })).toEqual({ kind: 'redirect', location: `/#entry-${entryId}` });
      expect(await page('new', { body: { ...body, title: '두 번째' } })).toEqual({ kind: 'redirect', location: `/#entry-${entryId}` });
      const saved = await getEntry(db, entryId);
      expect(saved?.entry.title).toBe('첫 기록');
      expect(saved?.entry.media.map(({ id }) => id)).toEqual([media(2), media(1)]);
    } finally {
      sqlite.close();
    }
  });

  it('작성자로 기타를 고르면 직접 적은 이름을 저장하고, 비워 두면 다시 묻는다', async () => {
    const { db, sqlite, page } = setup();
    try {
      const body = { ...form, authorChoice: '기타', action: 'save', entryId };
      const empty = await page('new', { body: { ...body, authorCustom: ' ' } });
      expect(empty).toMatchObject({ kind: 'render', status: 422, state: { error: '작성자 이름을 적어 주세요.', fields: { author: '' } } });
      expect(await page('new', { body: { ...body, authorCustom: '외할머니' } })).toEqual({ kind: 'redirect', location: `/#entry-${entryId}` });
      expect((await getEntry(db, entryId))?.entry.author).toBe('외할머니');
    } finally {
      sqlite.close();
    }
  });

  it('입력이 잘못되면 422로 입력과 첨부 순서를 유지한 채 다시 보여준다', async () => {
    const { sqlite, page } = setup();
    try {
      const result = await page('new', { body: { ...form, title: '', action: 'save', entryId, mediaId: [media(1), media(3)] } });
      expect(result).toMatchObject({ kind: 'render', status: 422, state: { error: expect.any(String), attachmentIds: [media(1)] } });
    } finally {
      sqlite.close();
    }
  });

  it('다른 화면에서 바뀐 기록은 409로 알리고 덮어쓰지 않는다', async () => {
    const { db, sqlite, page } = setup();
    try {
      await page('new', { body: { ...form, action: 'save', entryId } });
      const { version } = (await getEntry(db, entryId))!;
      const result = await page(entryId, { body: { ...form, title: '덮어쓰기', action: 'save', version: '2000-01-01T00:00:00.000Z' } });
      expect(result).toMatchObject({ kind: 'render', status: 409, state: { stale: true } });
      expect((await getEntry(db, entryId))?.version).toBe(version);

      expect(await page(entryId, { body: { action: 'trash', version } })).toEqual({ kind: 'redirect', location: '/entries/trash' });
      expect(await getEntry(db, entryId)).toBeNull();
    } finally {
      sqlite.close();
    }
  });

  it('잘못된 요청은 400', async () => {
    const { sqlite, page } = setup();
    try {
      expect(await page('new', { body: { ...form, action: 'trash', entryId } })).toEqual({ kind: 'empty', status: 400 });
      expect(await page('new', { body: { ...form, action: 'save', entryId: 'x' } })).toEqual({ kind: 'empty', status: 400 });
      expect(await page('new', { body: { ...form, action: 'publish', entryId } })).toEqual({ kind: 'empty', status: 400 });
    } finally {
      sqlite.close();
    }
  });

  it('올린 파일로 시작하면 첨부와 가장 이른 촬영일을 채우고, 넣을 수 없는 파일은 빼고 알린다', async () => {
    const { sqlite, page } = setup();
    try {
      const ok = await page('new', { query: `?media=${media(2)}&media=${media(1)}&media=${media(2)}&media=bad` });
      expect(ok).toMatchObject({ kind: 'render', state: { attachmentIds: [media(2), media(1)], error: null, fields: { recordedDate: '2026-11-20' } } });
      const partial = await page('new', { query: `?media=${media(1)}&media=${media(3)}` });
      expect(partial).toMatchObject({ kind: 'render', state: { attachmentIds: [media(1)], error: expect.stringContaining('빼고 열었어요') } });
    } finally {
      sqlite.close();
    }
  });
});
