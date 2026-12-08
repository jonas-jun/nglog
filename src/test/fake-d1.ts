import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const migrations = new URL('../../migrations/', import.meta.url);

/** 실제 마이그레이션을 적용한 메모리 SQLite로 D1을 흉내 낸다. batch는 D1처럼 한 트랜잭션으로 실행한다. */
export function createTestD1() {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  function execute(sql: string, params: (number | string | null)[]) {
    const statement = sqlite.prepare(sql);
    if (statement.columns().length > 0) return { results: statement.all(...params), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(statement.run(...params).changes) } };
  }
  function prepare(sql: string, params: (number | string | null)[] = []) {
    return {
      sql, params,
      bind: (...values: (number | string | null)[]) => prepare(sql, values),
      all: async () => execute(sql, params),
      first: async () => sqlite.prepare(sql).get(...params) ?? null,
      run: async () => execute(sql, params),
    };
  }
  const db = {
    prepare,
    batch: async (statements: ReturnType<typeof prepare>[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(({ sql, params }) => execute(sql, params));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
  return { sqlite, db };
}
