import multipart from '@fastify/multipart';
import { ADMIN_SCOPES, CAPABILITIES, LIMITS, USER_ROLES } from '@divyang/shared';
import { AppError } from '../identity-consent/service.js';
import { createVerificationService } from './service.js';
import {
  adminDecisionSchema,
  adminQueueSchema,
  issueDocumentUrlSchema,
  myVerificationSchema,
  publicBadgeSchema,
  submitVerificationSchema,
  viewDocumentQuerySchema,
} from './schemas.js';

function requestMeta(request) {
  return {
    ip: request.ip,
    requestId: request.id,
    userAgent: request.headers['user-agent'] || null,
  };
}

export async function sellerVerificationPlugin(fastify, opts) {
  const {
    repo,
    auditLogger,
    storageProvider,
    malwareScanner,
    udidVerifier,
    notificationService,
    rbacGuards,
    db,
    env,
  } = opts;

  if (!repo || !rbacGuards) {
    return;
  }

  await fastify.register(multipart, {
    limits: {
      fileSize: LIMITS.UDID_FILE_MAX_BYTES,
      files: 1,
    },
  });

  const service = createVerificationService({
    repo,
    auditLogger,
    storageProvider,
    malwareScanner,
    udidVerifier,
    notificationService,
    db,
    env,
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
    if (err.code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.code(400).send({
        error: 'FILE_TOO_LARGE',
        message: 'UDID document must be 5 MB or smaller.',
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

  fastify.post(
    '/submit',
    {
      schema: submitVerificationSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.VIEW_UDID_DOCUMENTS, {
          resolveIsOwner: (req) => req.authUser?.role === USER_ROLES.SELLER,
        }),
      ],
    },
    async (request, reply) => {
      const fields = {};
      let fileBuffer = null;
      let mimeType = null;

      for await (const part of request.parts()) {
        if (part.type === 'file') {
          fileBuffer = await part.toBuffer();
          mimeType = part.mimetype;
        } else {
          fields[part.fieldname] = part.value;
        }
      }

      const result = await service.submitVerification(
        request.authUser,
        {
          documentType: fields.documentType,
          udidNumber: fields.udidNumber,
          validityType: fields.validityType,
          validUntil: fields.validUntil || null,
          fileBuffer,
          mimeType,
        },
        requestMeta(request),
      );
      return reply.code(201).send(result);
    },
  );

  fastify.get(
    '/me',
    {
      schema: myVerificationSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.VIEW_UDID_DOCUMENTS, {
          resolveIsOwner: (req) => req.authUser?.role === USER_ROLES.SELLER,
        }),
      ],
    },
    async (request) => {
      return service.getMyVerification(request.authUser);
    },
  );

  fastify.get('/badge/:sellerId', { schema: publicBadgeSchema }, async (request) => {
    return service.getPublicBadge(request.params.sellerId);
  });

  fastify.get(
    '/admin/queue',
    {
      schema: adminQueueSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.APPROVE_REJECT_SELLER, {
          adminScope: ADMIN_SCOPES.REVIEWER,
        }),
      ],
    },
    async (request) => {
      return service.listAdminQueue(request.query);
    },
  );

  fastify.post(
    '/admin/verifications/:verificationId/document-url',
    {
      schema: issueDocumentUrlSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.VIEW_UDID_DOCUMENTS, {
          adminScope: ADMIN_SCOPES.REVIEWER,
        }),
      ],
    },
    async (request) => {
      return service.issueDocumentSignedUrl(
        request.authUser,
        request.params.verificationId,
        requestMeta(request),
      );
    },
  );

  fastify.get(
    '/documents',
    {
      schema: viewDocumentQuerySchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.VIEW_UDID_DOCUMENTS, {
          adminScope: ADMIN_SCOPES.REVIEWER,
        }),
      ],
    },
    async (request, reply) => {
      const doc = await service.viewSignedDocument(
        request.authUser,
        request.query.token,
        requestMeta(request),
      );

      reply
        .header('Content-Type', doc.mimeType)
        .header('Content-Disposition', 'inline')
        .header('X-Content-Type-Options', 'nosniff')
        .header('Cache-Control', 'no-store')
        .header('X-Watermark-Reviewer', doc.watermarkReviewer)
        .header('X-Watermark-Timestamp', doc.watermarkTimestamp);

      return reply.send(doc.buffer);
    },
  );

  fastify.post(
    '/admin/verifications/:verificationId/decision',
    {
      schema: adminDecisionSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.APPROVE_REJECT_SELLER, {
          adminScope: ADMIN_SCOPES.REVIEWER,
        }),
      ],
    },
    async (request) => {
      return service.decideVerification(
        request.authUser,
        request.params.verificationId,
        request.body,
        requestMeta(request),
      );
    },
  );
}
