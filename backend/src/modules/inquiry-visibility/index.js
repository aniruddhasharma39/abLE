import { CAPABILITIES } from '@divyang/shared';
import { AppError } from '../identity-consent/service.js';
import {
  acceptInquirySchema,
  createInquirySchema,
  declineInquirySchema,
  getPrivacySettingsSchema,
  getSellerContactSchema,
  listBuyerInquiriesSchema,
  listNotificationsSchema,
  listSellerInquiriesSchema,
  markNotificationReadSchema,
  reportInquirySchema,
  undoOrFinalizeDeclineSchema,
  updatePrivacySettingsSchema,
} from './schemas.js';
import { createInquiryService } from './service.js';

function requestMeta(request) {
  return {
    ip: request.ip,
    requestId: request.id,
    userAgent: request.headers['user-agent'] || null,
  };
}

export async function inquiryVisibilityPlugin(fastify, opts) {
  const { repo, auditLogger, notificationService, rbacGuards, env, nowFn } = opts;

  if (!repo || !rbacGuards) {
    return;
  }

  const service = createInquiryService({
    repo,
    auditLogger,
    notificationService,
    env,
    nowFn,
  });

  fastify.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    return payload;
  });

  fastify.setErrorHandler((err, _request, reply) => {
    if (err instanceof AppError) {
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

  fastify.get(
    '/privacy/me',
    {
      schema: getPrivacySettingsSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.getMyPrivacySettings(request.authUser);
      return reply.code(200).send(result);
    },
  );

  fastify.put(
    '/privacy/me',
    {
      schema: updatePrivacySettingsSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.updateMyPrivacySettings(
        request.authUser,
        request.body,
        requestMeta(request),
      );
      return reply.code(200).send(result);
    },
  );

  fastify.get(
    '/sellers/:sellerId/contact',
    {
      schema: getSellerContactSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.VIEW_PUBLIC_CONTACT, {
          resolveIsOwner: (req) => req.authUser?.userId === req.params.sellerId,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.getSellerContactForViewer(
        request.authUser,
        request.params.sellerId,
        requestMeta(request),
      );
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/',
    {
      schema: createInquirySchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.SUBMIT_INQUIRY),
      ],
    },
    async (request, reply) => {
      const result = await service.submitInquiry(
        request.authUser,
        request.body,
        requestMeta(request),
      );
      return reply.code(201).send(result);
    },
  );

  fastify.get(
    '/buyer',
    {
      schema: listBuyerInquiriesSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.SUBMIT_INQUIRY),
      ],
    },
    async (request, reply) => {
      const result = await service.listBuyerInquiries(request.authUser);
      return reply.code(200).send(result);
    },
  );

  fastify.get(
    '/seller',
    {
      schema: listSellerInquiriesSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.RESPOND_INQUIRY, {
          resolveIsOwner: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.listSellerInquiries(request.authUser);
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/:inquiryId/accept',
    {
      schema: acceptInquirySchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.RESPOND_INQUIRY, {
          resolveIsOwner: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.acceptInquiry(
        request.authUser,
        request.params.inquiryId,
        requestMeta(request),
      );
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/:inquiryId/decline',
    {
      schema: declineInquirySchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.RESPOND_INQUIRY, {
          resolveIsOwner: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.initiateDecline(
        request.authUser,
        request.params.inquiryId,
        request.body || {},
        requestMeta(request),
      );
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/:inquiryId/decline/undo',
    {
      schema: undoOrFinalizeDeclineSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.RESPOND_INQUIRY, {
          resolveIsOwner: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.undoDecline(
        request.authUser,
        request.params.inquiryId,
        requestMeta(request),
      );
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/:inquiryId/decline/finalize',
    {
      schema: undoOrFinalizeDeclineSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.RESPOND_INQUIRY, {
          resolveIsOwner: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.finalizeDecline(
        request.authUser,
        request.params.inquiryId,
        requestMeta(request),
      );
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/:inquiryId/report',
    {
      schema: reportInquirySchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.RESPOND_INQUIRY, {
          resolveIsOwner: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.reportInquiry(
        request.authUser,
        request.params.inquiryId,
        request.body || {},
        requestMeta(request),
      );
      return reply.code(200).send(result);
    },
  );

  fastify.get(
    '/notifications',
    {
      schema: listNotificationsSchema,
      preHandler: [rbacGuards.authenticateRequest],
    },
    async (request, reply) => {
      const result = await service.listNotifications(request.authUser);
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/notifications/:notificationId/read',
    {
      schema: markNotificationReadSchema,
      preHandler: [rbacGuards.authenticateRequest],
    },
    async (request, reply) => {
      const result = await service.markNotificationRead(
        request.authUser,
        request.params.notificationId,
      );
      return reply.code(200).send(result);
    },
  );
}
