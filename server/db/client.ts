import fs from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { config } from '../config.js';

export interface DbQueryResult<T extends QueryResultRow = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<DbQueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface DatabaseClient extends DbExecutor {
  driver: 'pg' | 'pglite';
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function createPgExecutor(client: Pool | PoolClient): DbExecutor {
  return {
    async query<T extends QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
      const res = await client.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.rowCount ?? res.rows.length,
      };
    },
    async exec(sql: string) {
      await client.query(sql);
    },
  };
}

export async function createDatabaseClient(databaseUrl = config.databaseUrl): Promise<DatabaseClient> {
  if (databaseUrl.startsWith('pglite://')) {
    const rawTarget = databaseUrl.slice('pglite://'.length);
    let pgLite: PGlite;
    if (rawTarget === 'memory' || rawTarget === ':memory:') {
      pgLite = new PGlite();
    } else {
      const resolvedDir = path.resolve(process.cwd(), rawTarget);
      fs.mkdirSync(path.dirname(resolvedDir), { recursive: true });
      pgLite = new PGlite(resolvedDir);
    }
    await pgLite.waitReady;

    const pgliteExecutor: DbExecutor = {
      async query<T extends QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
        const res = await pgLite.query<T>(sql, params);
        return {
          rows: res.rows,
          rowCount: res.affectedRows ?? res.rows.length,
        };
      },
      async exec(sql: string) {
        await pgLite.exec(sql);
      },
    };

    return {
      driver: 'pglite',
      ...pgliteExecutor,
      async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
        return pgLite.transaction(async (tx) => {
          const txExec: DbExecutor = {
            async query<R extends QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
              const res = await tx.query<R>(sql, params);
              return {
                rows: res.rows,
                rowCount: res.affectedRows ?? res.rows.length,
              };
            },
            async exec(sql: string) {
              await tx.exec(sql);
            },
          };
          return fn(txExec);
        });
      },
      async close() {
        await pgLite.close();
      },
    };
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  const baseExecutor = createPgExecutor(pool);

  return {
    driver: 'pg',
    ...baseExecutor,
    async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(createPgExecutor(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

let sharedDbPromise: Promise<DatabaseClient> | null = null;

export function getDb(): Promise<DatabaseClient> {
  if (!sharedDbPromise) {
    sharedDbPromise = createDatabaseClient();
  }
  return sharedDbPromise;
}

export async function closeSharedDb(): Promise<void> {
  if (sharedDbPromise) {
    const db = await sharedDbPromise;
    await db.close();
    sharedDbPromise = null;
  }
}
