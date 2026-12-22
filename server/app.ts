import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import type { DatabaseClient } from './db/client.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/auth.js';
import { createCommunitiesRouter } from './routes/communities.js';
import { createEndorsementsRouter } from './routes/endorsements.js';
import { createModerationRouter } from './routes/moderation.js';
import { createProfileRouter } from './routes/profile.js';
import { createProjectsRouter } from './routes/projects.js';
import { createPublicRouter } from './routes/public.js';

export function createApp(db: DatabaseClient) {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors((req, callback) => {
      const origin = req.header('Origin');
      if (!origin) {
        return callback(null, { origin: true, credentials: true });
      }

      const host = req.get('host');
      const isSameOrigin =
        Boolean(host) && (origin === `http://${host}` || origin === `https://${host}`);
      const isDevLoopback =
        !config.isProduction &&
        (/^https?:\/\/localhost(:\d+)?$/i.test(origin) ||
          /^https?:\/\/127\.0\.0\.1(:\d+)?$/i.test(origin));

      if (
        isSameOrigin ||
        isDevLoopback ||
        config.corsOrigins.includes('*') ||
        config.corsOrigins.includes(origin)
      ) {
        return callback(null, { origin: true, credentials: true });
      }

      return callback(null, { origin: false });
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Serve locally stored uploads when S3 is not configured
  fs.mkdirSync(config.uploadDir, { recursive: true });
  app.use('/uploads', express.static(config.uploadDir));

  // Public endpoints (/health, /api/stats, /api/waitlist, /api/docs)
  app.use(createPublicRouter(db));

  // Core API routers
  app.use('/api/auth', createAuthRouter(db));
  app.use('/api', createProfileRouter(db));
  app.use('/api/communities', createCommunitiesRouter(db));
  app.use('/api/endorsements', createEndorsementsRouter(db));
  app.use('/api', createProjectsRouter(db));
  app.use('/api', createModerationRouter(db));

  // Serve built Vite frontend in production or when dist/ exists
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir) && !config.isTest) {
    app.use(express.static(distDir));
    app.get(/^\/(?!api|health|uploads|ws).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API endpoint not found.' } });
  });

  app.use(errorHandler);

  return app;
}
