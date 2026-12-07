import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import '@divyang/shared';
import { loadEnv } from './config/env.js';
import { newId } from './common/uuid.js';
import { createAuditLogger } from './common/audit/index.js';
import { createRbacGuards } from './common/rbac/index.js';
import { createRateLimiter } from './common/rate-limit/index.js';
import { createNotificationService } from './common/notifications/index.js';
import { createConsoleSmsProvider } from './providers/sms/index.js';
import { createConsoleEmailProvider } from './providers/email/index.js';
import { createLocalStorageProvider } from './providers/storage/index.js';
import { createStubMalwareScanner } from './providers/malware-scan/index.js';
import { createManualUdidVerifier } from './providers/udid-verifier/index.js';
import { identityConsentPlugin } from './modules/identity-consent/index.js';
import { createIdentityRepository } from './modules/identity-consent/repository.js';
import { sellerVerificationPlugin } from './modules/seller-verification/index.js';
import { createVerificationRepository } from './modules/seller-verification/repository.js';
import { profileCataloguePlugin } from './modules/profile-catalogue/index.js';
import { createProfileCatalogueRepository } from './modules/profile-catalogue/repository.js';
import { searchDiscoveryPlugin } from './modules/search-discovery/index.js';
import { createSearchRepository } from './modules/search-discovery/repository.js';
import { inquiryVisibilityPlugin } from './modules/inquiry-visibility/index.js';
import { createInquiryRepository } from './modules/inquiry-visibility/repository.js';
import { moderationAnalyticsPlugin } from './modules/moderation-analytics/index.js';

const healthResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'service'],
  properties: {
    status: { type: 'string', enum: ['ok'] },
    service: { type: 'string' },
  },
};

export async function buildApp(options = {}) {
  const env = options.env ?? loadEnv();

  const app = Fastify({
    genReqId: () => newId(),
    logger:
      options.logger ??
      (env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
          }),
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  });

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: allowedOrigins,
    credentials: true,
  });

  await app.register(jwt, {
    secret: env.JWT_ACCESS_SECRET,
    sign: {
      expiresIn: '15m',
    },
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Divyang Talent & Enterprise Marketplace Platform API',
        version: '0.1.0',
        description:
          'Non-transactional REST/JSON API (OpenAPI 3.x generated from Fastify route schemas, NFR-MNT-01).',
      },
    },
  });

  if (env.NODE_ENV !== 'production') {
    await app.register(swaggerUi, {
      routePrefix: '/documentation',
    });
  }

  // Liveness endpoint only (no DB dependency).
  app.get(
    '/health',
    {
      schema: {
        tags: ['system'],
        summary: 'Liveness check',
        response: {
          200: healthResponseSchema,
        },
      },
    },
    async () => ({
      status: 'ok',
      service: 'divyang-marketplace-api',
    }),
  );

  const db = options.db || null;
  const identityRepo = options.identityRepo || (db ? createIdentityRepository(db) : null);
  const verificationRepo =
    options.verificationRepo || (db ? createVerificationRepository(db) : null);
  const catalogueRepo = options.catalogueRepo || (db ? createProfileCatalogueRepository(db) : null);
  const searchRepo = options.searchRepo || (db ? createSearchRepository(db) : null);
  const inquiryRepo = options.inquiryRepo || (db ? createInquiryRepository(db) : null);
  const auditLogger = options.auditLogger || createAuditLogger();
  const rateLimiter = options.rateLimiter || createRateLimiter();
  const smsProvider = options.smsProvider || createConsoleSmsProvider();
  const emailProvider = options.emailProvider || createConsoleEmailProvider();
  const storageProvider =
    options.storageProvider ||
    createLocalStorageProvider({
      udidDir: env.UDID_STORAGE_DIR,
      mediaDir: env.MEDIA_STORAGE_DIR,
      signedUrlSecret: env.UDID_SIGNED_URL_SECRET,
      ttlSeconds: env.UDID_SIGNED_URL_TTL_SECONDS,
    });
  const malwareScanner = options.malwareScanner || createStubMalwareScanner();
  const udidVerifier = options.udidVerifier || createManualUdidVerifier();
  const notificationService =
    options.notificationService || createNotificationService({ emailProvider, smsProvider });

  const rbacGuards = identityRepo
    ? createRbacGuards({
        sessionStore: identityRepo,
        auditLogger,
        db: identityRepo,
      })
    : null;

  await app.register(identityConsentPlugin, {
    prefix: '/api/v1/auth',
    repo: identityRepo,
    auditLogger,
    rateLimiter,
    smsProvider,
    emailProvider,
    rbacGuards,
    env,
  });

  await app.register(sellerVerificationPlugin, {
    prefix: '/api/v1/verification',
    repo: verificationRepo,
    auditLogger,
    storageProvider,
    malwareScanner,
    udidVerifier,
    notificationService,
    rbacGuards,
    db,
    env,
  });

  await app.register(profileCataloguePlugin, {
    prefix: '/api/v1/catalogue',
    repo: catalogueRepo,
    auditLogger,
    storageProvider,
    malwareScanner,
    rbacGuards,
    db,
    env,
  });
  await app.register(searchDiscoveryPlugin, {
    prefix: '/api/v1/search',
    repo: searchRepo,
    rbacGuards,
  });
  await app.register(inquiryVisibilityPlugin, {
    prefix: '/api/v1/inquiries',
    repo: inquiryRepo,
    auditLogger,
    notificationService,
    rbacGuards,
    env,
    nowFn: options.nowFn,
  });
  await app.register(moderationAnalyticsPlugin, { prefix: '/api/v1/moderation' });

  if (db && options.ownsDb) {
    app.addHook('onClose', async () => {
      await db.destroy();
    });
  }

  return app;
}
