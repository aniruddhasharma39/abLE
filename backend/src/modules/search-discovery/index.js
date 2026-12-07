import { CAPABILITIES } from '@divyang/shared';
import { AppError } from '../identity-consent/service.js';
import { reindexSearchSchema, searchListingsSchema } from './schemas.js';
import { createSearchService } from './service.js';

export async function searchDiscoveryPlugin(fastify, opts) {
  const { repo, rbacGuards } = opts;
  if (!repo) {
    return;
  }

  const service = createSearchService({ repo });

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
    '/',
    {
      schema: searchListingsSchema,
      preHandler: [
        async (request, reply) => {
          if (rbacGuards && request.headers.authorization?.startsWith('Bearer ')) {
            return rbacGuards.authenticateRequest(request, reply);
          }
          request.authUser = null;
          return undefined;
        },
      ],
    },
    async (request, reply) => {
      const result = await service.searchListings(request.authUser || null, request.query);
      reply.header('Cache-Control', 'no-store');
      return reply.code(200).send(result);
    },
  );

  if (rbacGuards) {
    fastify.post(
      '/reindex',
      {
        schema: reindexSearchSchema,
        preHandler: [
          rbacGuards.authenticateRequest,
          rbacGuards.requireCapability(CAPABILITIES.MODERATE_CONTENT),
        ],
      },
      async (_request, reply) => {
        const result = await service.reindexAll();
        return reply.code(200).send(result);
      },
    );
  }
}
