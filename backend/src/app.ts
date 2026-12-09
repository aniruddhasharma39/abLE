import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { checkDbHealth } from './db/pool.js';
import type { StorageAdapter } from './storage/adapter.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { errorHandler } from './middleware/errorHandler.js';

export interface AppDeps {
  pool: Pool;
  storage: StorageAdapter;
  corsOrigin?: string;
}

export function createApp(deps: AppDeps) {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: deps.corsOrigin ?? 'http://localhost:5173',
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(requestIdMiddleware);

  app.get('/api/health', async (_req, res) => {
    const [db, storage] = await Promise.all([
      checkDbHealth(deps.pool),
      deps.storage.checkHealth(),
    ]);
    const status = db === 'ok' && storage === 'ok' ? 'ok' : 'degraded';
    const httpStatus = status === 'ok' ? 200 : 503;
    res.status(httpStatus).json({ status, db, storage });
  });

  app.use(errorHandler);

  return app;
}
