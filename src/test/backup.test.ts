import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKUP_BYTES_HEADER, backupDocuments, type BackupData } from '../shared/backup-format';
import { readBackupData } from '../server/backup-data';
import { decryptCapsule, parseCapsuleKey } from '../server/capsule-crypto';
import { decryptBackup } from '../../scripts/decrypt-capsules.mjs';
import { backupZip } from '../client/download-backup';
import { createTestD1 } from './fake-d1';
import type { EntryRow, MediaRow, TimeCapsuleRow } from '../shared/types';

const timestamp = '2026-05-01T01:00:00Z';
const entry: EntryRow = {
  id: '10000000-0000-4000-8000-000000000001',
  recorded_date: '2026-05-01',
  title: '기록',
  content: '**잊지 않을 날**',
  milestone_label: null,
  author: '엄마',
  created_at: timestamp,
  updated_at: timestamp,
  deleted_at: timestamp,
};
const media: MediaRow = {
  id: '20000000-0000-4000-8000-000000000001',
  entry_id: entry.id,
  position: 0,
  kind: 'photo',
  original_key: 'originals/2026/04/20000000-0000-4000-8000-000000000001.png',
  mime_type: 'image/png',
  bytes: 10,
  width: 320,
  height: 240,
  duration_sec: null,
  taken_at: null,
  created_at: timestamp,
  deleted_at: timestamp,
};
const capsule: TimeCapsuleRow = {
  id: '30000000-0000-4000-8000-000000000001',
  sender_name: '아빠가',
  title: '편지',
  content: '편지 본문',
  unlock_date: '2036-04-27',
  created_at: timestamp,
  updated_at: timestamp,
  deleted_at: null,
};
const keyHex = 'a'.repeat(64);
const key = parseCapsuleKey(keyHex)!;
const rows = { entries: [entry], media: [media], time_capsules: [capsule], settings: [{ key: 'example', value: '설정' }] };
const data: BackupData = {
  format_version: 2,
  ...rows,
  time_capsules: [{ ...capsule, content_encrypted: null }],
};

function withBackupDb() {
  const { sqlite, db } = createTestD1();
  for (const table of ['entries', 'media', 'time_capsules', 'settings'] as const) {
    for (const row of rows[table]) {
      const columns = Object.keys(row);
      sqlite.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`)
        .run(...Object.values(row));
    }
  }
  return { sqlite, db };
}

describe('백업', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('개봉 당일에는 SQL 열 전체와 삭제된 기록 및 첨부를 보존한다', async () => {
    const { sqlite, db } = withBackupDb();
    try {
      const result = await readBackupData(db, capsule.unlock_date, key);
      if (!('data' in result)) throw new Error('개봉일에 백업을 반환해야 합니다.');
      expect(result.data).toEqual(data);
      const [json, markdown] = Array.from(backupDocuments(result.data));
      expect(json.name).toBe('entries.json');
      expect(JSON.parse(json.input)).toEqual(data);
      expect(markdown.name).toBe(`entries/${entry.recorded_date}-${entry.id}.md`);
      expect(markdown.input).toContain(`(../media/${media.original_key}) (삭제한 첨부)`);
      expect(markdown.input).toContain('휴지통에 있는 기록');
    } finally {
      sqlite.close();
    }
  });

  it('서울 기준 개봉 전날에는 잠긴 본문을 암호문으로만 넣는다', async () => {
    const { sqlite, db } = withBackupDb();
    try {
      const result = await readBackupData(db, '2036-04-26', key);
      if (!('data' in result)) throw new Error('키가 있으면 백업을 반환해야 합니다.');
      const [locked] = result.data.time_capsules;
      expect(locked).toMatchObject({ id: capsule.id, title: capsule.title, content: null });
      if (!locked.content_encrypted) throw new Error('잠긴 편지는 암호문이 있어야 합니다.');

      // 응답과 ZIP 문서 어디에도 평문 본문이 없다.
      const documents = Array.from(backupDocuments(result.data)).map(({ input }) => input).join('\n');
      expect(JSON.stringify(result.data)).not.toContain(capsule.content);
      expect(documents).not.toContain(capsule.content);
      expect(documents).toContain('🔒 아직 열리지 않은 편지');

      // 서버 모듈과 복원 스크립트 모두 같은 형식으로 풀 수 있다.
      expect(await decryptCapsule(key, capsule, locked.content_encrypted)).toBe(capsule.content);
      const restored = await decryptBackup(result.data, keyHex);
      expect(restored.time_capsules).toEqual([capsule]);
    } finally {
      sqlite.close();
    }
  });

  it('암호문은 다른 키나 다른 개봉일로는 풀리지 않는다', async () => {
    const { sqlite, db } = withBackupDb();
    try {
      const result = await readBackupData(db, '2036-04-26', key);
      if (!('data' in result)) throw new Error('키가 있으면 백업을 반환해야 합니다.');
      const encrypted = result.data.time_capsules[0].content_encrypted!;
      await expect(decryptCapsule(parseCapsuleKey('b'.repeat(64))!, capsule, encrypted)).rejects.toThrow();
      await expect(decryptCapsule(key, { ...capsule, unlock_date: '2026-04-27' }, encrypted)).rejects.toThrow();
      await expect(decryptBackup(result.data, 'b'.repeat(64))).rejects.toThrow('다른 키');
    } finally {
      sqlite.close();
    }
  });

  it('잠긴 편지가 있는데 키가 없으면 백업을 만들지 않는다', async () => {
    const { sqlite, db } = withBackupDb();
    try {
      expect(await readBackupData(db, '2036-04-26', null)).toEqual({ error: 'missing-key' });
      expect(await readBackupData(db, capsule.unlock_date, null)).toMatchObject({ data: { format_version: 2 } });
    } finally {
      sqlite.close();
    }
  });

  it('v1 백업은 복원 스크립트가 그대로 돌려준다', async () => {
    const v1 = { ...rows, format_version: 1 };
    expect(await decryptBackup(v1, keyHex)).toBe(v1);
  });

  it.each([404, 200])('원본을 받지 못하면 대상 파일을 닫지 않고 중단한다 (%s)', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(5), {
      status,
      headers: { [BACKUP_BYTES_HEADER]: '10' },
    })));
    const abort = vi.fn();
    const close = vi.fn();
    const writable = new WritableStream({ abort, close });
    const zip = backupZip(data, new AbortController().signal, vi.fn());
    await expect(zip.pipeTo(writable)).rejects.toThrow('첨부 1번의 파일을 확인할 수 없어요');
    expect(abort).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
  });
});
