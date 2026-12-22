import http from 'node:http';
import { config } from './config.js';
import { closeSharedDb, getDb } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { createApp } from './app.js';
import { realtimeHub } from './ws.js';

async function main() {
  const db = await getDb();
  const applied = await runMigrations(db);
  if (applied.length > 0) {
    console.log(`[db] Applied migrations (${db.driver}): ${applied.join(', ')}`);
  }

  if (config.autoSeed) {
    const seedRes = await seedDatabase(db);
    console.log(`[db] ${seedRes.message}`);
  }

  const app = createApp(db);
  const server = http.createServer(app);
  realtimeHub.attachWebSocketServer(server);

  server.listen(config.port, () => {
    console.log(
      `[server] SkillHive API listening on http://localhost:${config.port} (db=${db.driver}, ai=${config.aiApiKey ? config.aiProvider : 'baseline'})`,
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await closeSharedDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
