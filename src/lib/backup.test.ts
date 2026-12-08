import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKUP_BYTES_HEADER, backupDocuments, type BackupData } from './backup';
import { readBackupData } from './backup-data';
import { backupZip } from './download-backup';
import type { EntryRow, MediaRow, TimeCapsuleRow } from './types';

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
const data: BackupData = {
  format_version: 1,
  entries: [entry],
  media: [media],
  time_capsules: [capsule],
  settings: [{ key: 'example', value: '설정' }],
};

function withBackupDb() {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of ['0001_initial_schema.sql', '0002_media_soft_delete.sql']) {
    sqlite.exec(readFileSync(new URL(`../../migrations/${migration}`, import.meta.url), 'utf8'));
  }
  for (const table of ['entries', 'media', 'time_capsules', 'settings'] as const) {
    for (const row of data[table]) {
      const columns = Object.keys(row);
      sqlite.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`)
        .run(...Object.values(row));
    }
  }
  function prepare(sql: string, params: string[] = []) {
    return {
      bind: (...values: string[]) => prepare(sql, values),
      run: () => ({ results: sqlite.prepare(sql).all(...params) }),
    };
  }
  const db = {
    prepare,
    batch: async (statements: ReturnType<typeof prepare>[]) => statements.map((statement) => statement.run()),
  } as unknown as D1Database;
  return { sqlite, db };
}

describe('백업', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('개봉 당일에는 SQL 열 전체와 삭제된 기록 및 첨부를 보존한다', async () => {
    const { sqlite, db } = withBackupDb();
    try {
      const snapshot = await readBackupData(db, capsule.unlock_date);
      if (!snapshot) throw new Error('개봉일에 백업을 반환해야 합니다.');
      expect(snapshot).toEqual(data);
      const [json, markdown] = Array.from(backupDocuments(snapshot));
      expect(json.name).toBe('entries.json');
      expect(JSON.parse(json.input)).toEqual(data);
      expect(markdown.name).toBe(`entries/${entry.recorded_date}-${entry.id}.md`);
      expect(markdown.input).toContain(`(../media/${media.original_key}) (삭제한 첨부)`);
      expect(markdown.input).toContain('휴지통에 있는 기록');
    } finally {
      sqlite.close();
    }
  });

  it('서울 기준 개봉 전날에는 잠긴 편지가 포함된 ZIP 생성을 거부한다', async () => {
    const { sqlite, db } = withBackupDb();
    try {
      expect(await readBackupData(db, '2036-04-26')).toBeNull();
    } finally {
      sqlite.close();
    }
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
