#!/bin/sh
set -e

echo "[entrypoint] Running SkillHive database migrations..."
node -e "import('./dist-server/server/db/client.js').then(async ({ getDb, closeSharedDb }) => { const { runMigrations } = await import('./dist-server/server/db/migrate.js'); const db = await getDb(); const applied = await runMigrations(db); console.log('[entrypoint] Migrations:', applied.length ? applied.join(', ') : 'up-to-date'); if (process.env.AUTO_SEED === 'true') { const { seedDatabase } = await import('./dist-server/server/db/seed.js'); const seeded = await seedDatabase(db); console.log('[entrypoint] Seed:', seeded.message); } await closeSharedDb(); })"

echo "[entrypoint] Starting SkillHive server..."
exec node dist-server/server/index.js
