import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import '@divyang/shared';
import { loadEnv } from './config/env.js';
import { identityConsentPlugin } from './modules/identity-consent/index.js';
import { sellerVerificationPlugin } from './modules/seller-verification/index.js';
import { profileCataloguePlugin } from './modules/profile-catalogue/index.js';
import { searchDiscoveryPlugin } from './modules/search-discovery/index.js';
import { inquiryVisibilityPlugin } from './modules/inquiry-visibility/index.js';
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

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Divyang Talent & Enterprise Marketplace Platform API',
        version: '0.0.1',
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

  // Liveness endpoint only (no DB dependency in Phase 0).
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

  // Register the six empty SRS Section 3.1 module plugins.
  await app.register(identityConsentPlugin, { prefix: '/api/v1/auth' });
  await app.register(sellerVerificationPlugin, { prefix: '/api/v1/verification' });
  await app.register(profileCataloguePlugin, { prefix: '/api/v1/catalogue' });
  await app.register(searchDiscoveryPlugin, { prefix: '/api/v1/search' });
  await app.register(inquiryVisibilityPlugin, { prefix: '/api/v1/inquiries' });
  await app.register(moderationAnalyticsPlugin, { prefix: '/api/v1/moderation' });

  return app;
}
