import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { Pool } from 'pg';
import { checkDbHealth } from './db/pool.js';
import type { StorageAdapter } from './storage/adapter.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAccessibleCaptchaProvider } from './auth/captcha.js';
import {
  createBrevoNotificationProvider,
  createDevNotificationProvider,
  type BrevoProviderConfig,
  type NotificationProvider,
} from './notifications/provider.js';
import { createAuthRouter } from './routes/auth.js';
import { createUdidRouter } from './routes/udid.js';
import { createProfileRouter } from './routes/profile.js';
import { createCatalogueRouter } from './routes/catalogue.js';
import { createSearchRouter } from './routes/search.js';
import { createInquiriesRouter } from './routes/inquiries.js';
import { createModerationRouter } from './routes/moderation.js';

export interface AppDeps {
  pool: Pool;
  storage: StorageAdapter;
  corsOrigin?: string;
  jwtSecret?: string;
  nodeEnv?: string;
  brevo?: BrevoProviderConfig;
  notificationProvider?: NotificationProvider;
}

export function createApp(deps: AppDeps) {
  const app = express();
  const jwtSecret = deps.jwtSecret ?? 'dev-jwt-secret-change-in-prod';
  const nodeEnv = deps.nodeEnv ?? 'development';

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          frameSrc: [
            "'self'",
            'https://www.youtube-nocookie.com',
            'https://player.vimeo.com',
            'https://w.soundcloud.com',
            'https://www.instagram.com',
          ],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        },
      },
    }),
  );
  const configuredOrigins = (deps.corsOrigin ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const allowedOrigins = new Set<string>([
    ...configuredOrigins,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'https://able-marketplace.vercel.app',
  ]);
  const vercelPreviewOriginRegex = /^https:\/\/(able-marketplace|prism)(-[a-z0-9-]+)?\.vercel\.app$/i;

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin) || vercelPreviewOriginRegex.test(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '16mb' }));
  app.use(requestIdMiddleware);
  app.use(createAuthMiddleware(deps.pool, jwtSecret));

  app.get('/api/health', async (_req, res) => {
    const [db, storage] = await Promise.all([
      checkDbHealth(deps.pool),
      deps.storage.checkHealth(),
    ]);
    const status = db === 'ok' && storage === 'ok' ? 'ok' : 'degraded';
    const httpStatus = status === 'ok' ? 200 : 503;
    res.status(httpStatus).json({ status, db, storage });
  });

  const notifications =
    deps.notificationProvider ??
    (nodeEnv !== 'test' &&
    deps.brevo?.senderEmail &&
    Boolean(deps.brevo.apiKey || (deps.brevo.smtpLogin && deps.brevo.smtpKey))
      ? createBrevoNotificationProvider(deps.brevo)
      : createDevNotificationProvider());
  app.use(
    '/api',
    createAuthRouter({
      pool: deps.pool,
      jwtSecret,
      captcha: createAccessibleCaptchaProvider(),
      notifications,
      nodeEnv,
    }),
  );
  app.use(
    '/api',
    createUdidRouter({
      pool: deps.pool,
      storage: deps.storage,
      jwtSecret,
      notifications,
    }),
  );
  app.use(
    '/api',
    createProfileRouter({
      pool: deps.pool,
      storage: deps.storage,
    }),
  );
  app.use(
    '/api',
    createCatalogueRouter({
      pool: deps.pool,
    }),
  );
  app.use(
    '/api',
    createInquiriesRouter({
      pool: deps.pool,
      notifications,
      nodeEnv,
    }),
  );
  app.use(
    '/api',
    createModerationRouter({
      pool: deps.pool,
      notifications,
      nodeEnv,
    }),
  );
  app.use(
    createSearchRouter({
      pool: deps.pool,
    }),
  );

  app.use(errorHandler);

  return app;
}
