import { CAPABILITIES, USER_ROLES } from '@divyang/shared';
import { AppError, createIdentityService } from './service.js';
import {
  listConsentsSchema,
  loginOtpSchema,
  loginPasswordSchema,
  logoutSchema,
  meSchema,
  refreshSchema,
  registerBuyerSchema,
  registerSellerSchema,
  requestLoginOtpSchema,
  sellerDraftUpdateSchema,
  verifyChannelSchema,
} from './schemas.js';

function requestMeta(request) {
  return {
    ip: request.ip,
    requestId: request.id,
    userAgent: request.headers['user-agent'] || null,
  };
}

export async function identityConsentPlugin(fastify, opts) {
  const { repo, auditLogger, rateLimiter, smsProvider, emailProvider, rbacGuards, env } = opts;

  if (!repo || !rbacGuards) {
    return;
  }

  const service = createIdentityService({
    repo,
    auditLogger,
    rateLimiter,
    smsProvider,
    emailProvider,
    jwtSign: (payload) => fastify.jwt.sign(payload),
    env,
  });

  fastify.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    return payload;
  });

  fastify.setErrorHandler((err, _request, reply) => {
    if (err instanceof AppError) {
      if (err.extra?.retryAfterSeconds) {
        reply.header('Retry-After', String(err.extra.retryAfterSeconds));
      }
      return reply.code(err.statusCode).send({
        error: err.error,
        message: err.message,
      });
    }
    if (err.validation) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: err.message,
      });
    }
    fastify.log.error(err);
    return reply.code(500).send({
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
    });
  });

  fastify.post('/register/buyer', { schema: registerBuyerSchema }, async (request, reply) => {
    const result = await service.registerBuyer(request.body, requestMeta(request));
    return reply.code(201).send(result);
  });

  fastify.post('/register/seller', { schema: registerSellerSchema }, async (request, reply) => {
    const result = await service.registerSeller(request.body, requestMeta(request));
    return reply.code(201).send(result);
  });

  fastify.post('/verify-channel', { schema: verifyChannelSchema }, async (request) => {
    return service.verifyChannel(request.body, requestMeta(request));
  });

  fastify.post('/otp/request', { schema: requestLoginOtpSchema }, async (request) => {
    return service.requestLoginOtp(request.body, requestMeta(request));
  });

  fastify.post('/login/otp', { schema: loginOtpSchema }, async (request) => {
    return service.loginWithOtp(request.body, requestMeta(request));
  });

  fastify.post('/login/password', { schema: loginPasswordSchema }, async (request) => {
    return service.loginWithPassword(request.body, requestMeta(request));
  });

  fastify.post('/refresh', { schema: refreshSchema }, async (request) => {
    return service.refreshSession(request.body, requestMeta(request));
  });

  fastify.post(
    '/logout',
    {
      schema: logoutSchema,
      preHandler: [rbacGuards.authenticateRequest],
    },
    async (request) => {
      return service.logout(request.authUser, requestMeta(request));
    },
  );

  fastify.get(
    '/me',
    {
      schema: meSchema,
      preHandler: [rbacGuards.authenticateRequest],
    },
    async (request) => {
      return service.getCurrentUser(request.authUser.userId);
    },
  );

  fastify.get(
    '/consents',
    {
      schema: listConsentsSchema,
      preHandler: [rbacGuards.authenticateRequest],
    },
    async (request) => {
      return service.listConsents(request.authUser.userId);
    },
  );

  fastify.patch(
    '/seller/draft',
    {
      schema: sellerDraftUpdateSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: (req) => req.authUser?.role === USER_ROLES.SELLER,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request) => {
      return service.saveSellerDraft(request.authUser, request.body, requestMeta(request));
    },
  );
}
