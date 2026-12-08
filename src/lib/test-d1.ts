import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function createTestD1() {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of ['0001_initial_schema.sql', '0002_media_soft_delete.sql']) {
    sqlite.exec(readFileSync(new URL(`../../migrations/${migration}`, import.meta.url), 'utf8'));
  }
  function prepare(sql: string, params: (number | string | null)[] = []) {
    return {
      bind: (...values: (number | string | null)[]) => prepare(sql, values),
      all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
      first: async () => sqlite.prepare(sql).get(...params) ?? null,
      run: async () => ({ meta: { changes: sqlite.prepare(sql).run(...params).changes } }),
    };
  }
  const db = {
    prepare,
    batch: async (statements: ReturnType<typeof prepare>[]) => Promise.all(statements.map((statement) => statement.all())),
  } as unknown as D1Database;
  return { sqlite, db };
}
