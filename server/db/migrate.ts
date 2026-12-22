import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type DatabaseClient, getDb, closeSharedDb } from './client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations(db: DatabaseClient): Promise<string[]> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const localMigrationsDir = path.join(__dirname, 'migrations');
  const migrationsDir = fs.existsSync(localMigrationsDir)
    ? localMigrationsDir
    : path.resolve(process.cwd(), 'server', 'db', 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const appliedRes = await db.query<{ version: string }>('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  const newlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
    });
    newlyApplied.push(file);
  }

  return newlyApplied;
}

const isCliEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isCliEntry) {
  (async () => {
    const db = await getDb();
    try {
      const applied = await runMigrations(db);
      console.log(
        applied.length > 0
          ? `[migrate] Applied migrations (${db.driver}): ${applied.join(', ')}`
          : `[migrate] Database (${db.driver}) is already up to date.`,
      );
    } finally {
      await closeSharedDb();
    }
  })().catch((err) => {
    console.error('[migrate] Failed:', err);
    process.exit(1);
  });
}
