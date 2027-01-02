import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { initSchema } from './db.js';
import { ensureHrSeedBackfill, seedDatabaseIfEmpty } from './seed.js';
import { startUnclaimedScheduler } from './unclaimedJob.js';
import { authRouter } from './routes/auth.js';
import { parcelsRouter } from './routes/parcels.js';
import { societyRouter } from './routes/society.js';
import { platformRouter } from './routes/platform.js';

export function createApp() {
  initSchema();
  seedDatabaseIfEmpty();
  ensureHrSeedBackfill();

  const app = express();
  app.use(cors({ origin: true, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'ParcelMate API', timestamp: new Date().toISOString() });
  });

  app.use('/api', authRouter);
  app.use('/api/parcels', parcelsRouter);
  app.use('/api/society', societyRouter);
  app.use('/api', platformRouter);

  // Serve public static illustrations cleanly (parcel photos are NOT in public/; they require authenticated routes!)
  const publicDir = path.resolve(process.cwd(), 'public');
  if (fs.existsSync(publicDir)) {
    app.use('/assets', express.static(path.join(publicDir, 'assets')));
  }

  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

if (process.env.NODE_ENV !== 'test') {
  const app = createApp();
  const port = Number(process.env.PORT || 4000);
  app.listen(port, () => {
    startUnclaimedScheduler();
    console.log(`ParcelMate API server running on http://localhost:${port}`);
  });
}
