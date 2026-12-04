import multipart from '@fastify/multipart';
import { CAPABILITIES, LIMITS } from '@divyang/shared';
import { AppError } from '../identity-consent/service.js';
import {
  categoriesResponseSchema,
  changeListingStatusSchema,
  createListingSchema,
  deleteListingSchema,
  deleteMediaSchema,
  getMediaParamsSchema,
  getMyProfileSchema,
  getPublicListingSchema,
  getPublicProfileSchema,
  listMyListingsSchema,
  updateListingSchema,
  updateMyProfileSchema,
  uploadMediaSchema,
} from './schemas.js';
import { createProfileCatalogueService } from './service.js';

function requestMeta(request) {
  return {
    ip: request.ip,
    requestId: request.id,
    userAgent: request.headers['user-agent'] || null,
  };
}

export async function profileCataloguePlugin(fastify, opts) {
  const { repo, auditLogger, storageProvider, malwareScanner, rbacGuards, db } = opts;

  if (!repo || !rbacGuards) {
    return;
  }

  await fastify.register(multipart, {
    limits: {
      fileSize: LIMITS.PUBLIC_IMAGE_MAX_BYTES,
      files: 1,
    },
  });

  const service = createProfileCatalogueService({
    repo: { ...repo, rawDb: db },
    auditLogger,
    storageProvider,
    malwareScanner,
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
        message: 'Uploaded image must be 10 MB or smaller.',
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
    '/categories',
    {
      schema: categoriesResponseSchema,
    },
    async (request, reply) => {
      const result = await service.listCategories(request.query.type || null);
      reply.header('Cache-Control', 'public, max-age=300');
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/media',
    {
      schema: uploadMediaSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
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

      const result = await service.uploadMedia(
        request.authUser,
        {
          kind: fields.kind,
          altText: fields.altText,
          fileBuffer,
          mimeType,
        },
        requestMeta(request),
      );
      return reply.code(201).send(result);
    },
  );

  fastify.delete(
    '/media/:mediaId',
    {
      schema: deleteMediaSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.deleteMedia(
        request.authUser,
        request.params.mediaId,
        requestMeta(request),
      );
      return reply.code(200).send(result);
    },
  );

  fastify.get(
    '/media/:mediaId',
    {
      schema: getMediaParamsSchema,
    },
    async (request, reply) => {
      const { buffer, mimeType } = await service.readPublicMedia(request.params.mediaId);
      reply.header('Content-Type', mimeType);
      reply.header('Cache-Control', 'public, max-age=86400');
      return reply.code(200).send(buffer);
    },
  );

  fastify.get(
    '/profile/me',
    {
      schema: getMyProfileSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.getMyProfile(request.authUser);
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );

  fastify.put(
    '/profile/me',
    {
      schema: updateMyProfileSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.updateMyProfile(
        request.authUser,
        request.body,
        requestMeta(request),
      );
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );

  fastify.get(
    '/profiles/:sellerId',
    {
      schema: getPublicProfileSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.VIEW_FULL_PROFILE, {
          resolveIsOwner: (req) => req.authUser?.userId === req.params.sellerId,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.getPublicProfile(request.authUser, request.params.sellerId);
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );

  fastify.get(
    '/listings/me',
    {
      schema: listMyListingsSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.listMyListings(request.authUser);
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/listings',
    {
      schema: createListingSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.createListing(
        request.authUser,
        request.body,
        requestMeta(request),
      );
      reply.header('Cache-Control', 'no-store');
      return reply.code(201).send(result);
    },
  );

  fastify.patch(
    '/listings/:listingId',
    {
      schema: updateListingSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.updateListing(
        request.authUser,
        request.params.listingId,
        request.body,
        requestMeta(request),
      );
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );

  fastify.post(
    '/listings/:listingId/status',
    {
      schema: changeListingStatusSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.changeListingStatus(
        request.authUser,
        request.params.listingId,
        request.body.status,
        requestMeta(request),
      );
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );

  fastify.delete(
    '/listings/:listingId',
    {
      schema: deleteListingSchema,
      preHandler: [
        rbacGuards.authenticateRequest,
        rbacGuards.requireCapability(CAPABILITIES.MANAGE_LISTING, {
          resolveIsOwner: () => true,
          resolveIsDraft: () => true,
        }),
      ],
    },
    async (request, reply) => {
      const result = await service.deleteListing(
        request.authUser,
        request.params.listingId,
        requestMeta(request),
      );
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );

  fastify.get(
    '/listings/:listingId',
    {
      schema: getPublicListingSchema,
      preHandler: [
        async (request, reply) => {
          if (request.headers.authorization?.startsWith('Bearer ')) {
            return rbacGuards.authenticateRequest(request, reply);
          }
          request.authUser = null;
          return undefined;
        },
      ],
    },
    async (request, reply) => {
      const result = await service.getPublicListing(
        request.authUser || null,
        request.params.listingId,
      );
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );
}
