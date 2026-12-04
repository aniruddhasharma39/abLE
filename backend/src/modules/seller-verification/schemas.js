import {
  LIMITS,
  UDID_DOCUMENT_TYPES,
  UDID_VALIDITY_TYPES,
  VERIFICATION_FLAGS,
  VERIFICATION_RECORD_STATUS,
  VERIFICATION_REJECT_REASONS,
  VERIFICATION_STATES,
} from '@divyang/shared';
import { errorResponseSchema } from '../identity-consent/schemas.js';

export const sellerVerificationSummarySchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'verificationId',
    'attemptNo',
    'documentType',
    'maskedNumber',
    'certificateOnly',
    'validityType',
    'validUntil',
    'status',
    'decisionReasonCode',
    'decisionNote',
    'submittedAt',
    'decidedAt',
  ],
  properties: {
    verificationId: { type: 'string', format: 'uuid' },
    attemptNo: { type: 'integer' },
    documentType: { type: 'string', enum: Object.values(UDID_DOCUMENT_TYPES) },
    maskedNumber: { type: 'string' },
    certificateOnly: { type: 'boolean' },
    validityType: { type: 'string', enum: Object.values(UDID_VALIDITY_TYPES) },
    validUntil: { type: ['string', 'null'] },
    status: { type: 'string', enum: Object.values(VERIFICATION_RECORD_STATUS) },
    decisionReasonCode: { type: ['string', 'null'] },
    decisionNote: { type: ['string', 'null'] },
    submittedAt: { type: 'string' },
    decidedAt: { type: ['string', 'null'] },
  },
};

export const adminQueueItemSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'verificationId',
    'sellerId',
    'sellerName',
    'sellerCity',
    'sellerState',
    'attemptNo',
    'documentType',
    'udidNumber',
    'certificateOnly',
    'validityType',
    'validUntil',
    'fraudFlag',
    'status',
    'reviewerId',
    'decisionReasonCode',
    'decisionNote',
    'submittedAt',
    'decidedAt',
  ],
  properties: {
    verificationId: { type: 'string', format: 'uuid' },
    sellerId: { type: 'string', format: 'uuid' },
    sellerName: { type: 'string' },
    sellerCity: { type: ['string', 'null'] },
    sellerState: { type: ['string', 'null'] },
    attemptNo: { type: 'integer' },
    documentType: { type: 'string', enum: Object.values(UDID_DOCUMENT_TYPES) },
    udidNumber: { type: 'string' },
    certificateOnly: { type: 'boolean' },
    validityType: { type: 'string', enum: Object.values(UDID_VALIDITY_TYPES) },
    validUntil: { type: ['string', 'null'] },
    fraudFlag: { type: 'string', enum: Object.values(VERIFICATION_FLAGS) },
    status: { type: 'string', enum: Object.values(VERIFICATION_RECORD_STATUS) },
    reviewerId: { type: ['string', 'null'] },
    decisionReasonCode: { type: ['string', 'null'] },
    decisionNote: { type: ['string', 'null'] },
    submittedAt: { type: 'string' },
    decidedAt: { type: ['string', 'null'] },
  },
};

export const submitVerificationSchema = {
  tags: ['seller-verification'],
  summary: 'Submit UDID card or disability certificate for manual verification (FR-UDID-01, 04)',
  consumes: ['multipart/form-data'],
  response: {
    201: {
      type: 'object',
      additionalProperties: false,
      required: ['verificationState', 'targetTurnaroundDays', 'verification'],
      properties: {
        verificationState: { type: 'string', enum: Object.values(VERIFICATION_STATES) },
        targetTurnaroundDays: { type: 'integer' },
        verification: sellerVerificationSummarySchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const myVerificationSchema = {
  tags: ['seller-verification'],
  summary: 'Get Seller own verification status (masked UDID only, FR-UDID-13)',
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: [
        'verificationState',
        'verifiedBadge',
        'badgeText',
        'latestVerification',
        'notifications',
      ],
      properties: {
        verificationState: { type: 'string', enum: Object.values(VERIFICATION_STATES) },
        verifiedBadge: { type: 'boolean' },
        badgeText: { type: ['string', 'null'] },
        latestVerification: {
          anyOf: [sellerVerificationSummarySchema, { type: 'null' }],
        },
        notifications: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['notificationId', 'event', 'title', 'body', 'sentAt'],
            properties: {
              notificationId: { type: 'string', format: 'uuid' },
              event: { type: 'string' },
              title: { type: 'string' },
              body: { type: 'string' },
              sentAt: { type: ['string', 'null'] },
            },
          },
        },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};

export const publicBadgeSchema = {
  tags: ['seller-verification'],
  summary:
    'Public verified badge status without any UDID or disability fields (FR-UDID-09, FR-UDID-13)',
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['sellerId'],
    properties: {
      sellerId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['sellerId', 'verified', 'badgeText'],
      properties: {
        sellerId: { type: 'string', format: 'uuid' },
        verified: { type: 'boolean' },
        badgeText: { type: ['string', 'null'] },
      },
    },
    404: errorResponseSchema,
  },
};

export const adminQueueSchema = {
  tags: ['seller-verification'],
  summary: 'List verification queue oldest-first with filters (FR-UDID-05)',
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      state: { type: 'string', enum: Object.values(VERIFICATION_RECORD_STATUS) },
      flag: { type: 'string', enum: Object.values(VERIFICATION_FLAGS) },
      reviewerId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['items', 'duplicateFlags'],
      properties: {
        items: { type: 'array', items: adminQueueItemSchema },
        duplicateFlags: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: [
              'flagId',
              'flagType',
              'existingSellerId',
              'attemptedSellerId',
              'status',
              'createdAt',
            ],
            properties: {
              flagId: { type: 'string', format: 'uuid' },
              flagType: { type: 'string' },
              existingSellerId: { type: 'string', format: 'uuid' },
              attemptedSellerId: { type: 'string', format: 'uuid' },
              status: { type: 'string' },
              createdAt: { type: 'string' },
            },
          },
        },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};

export const issueDocumentUrlSchema = {
  tags: ['seller-verification'],
  summary: 'Issue short-lived signed URL (<= 5 min) for Admin document review (FR-UDID-06)',
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['verificationId'],
    properties: {
      verificationId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['signedUrl', 'expiresAt', 'ttlSeconds', 'watermark'],
      properties: {
        signedUrl: { type: 'string' },
        expiresAt: { type: 'string' },
        ttlSeconds: { type: 'integer' },
        watermark: {
          type: 'object',
          additionalProperties: false,
          required: ['reviewerId', 'generatedAt'],
          properties: {
            reviewerId: { type: 'string', format: 'uuid' },
            generatedAt: { type: 'string' },
          },
        },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
  },
};

export const viewDocumentQuerySchema = {
  tags: ['seller-verification'],
  summary: 'Stream UDID document via short-lived signed token (FR-UDID-06, NFR-SEC-03)',
  querystring: {
    type: 'object',
    additionalProperties: false,
    required: ['token'],
    properties: {
      token: { type: 'string', minLength: 10, maxLength: 2048 },
    },
  },
};

export const adminDecisionSchema = {
  tags: ['seller-verification'],
  summary: 'Approve or Reject a pending verification record (FR-UDID-07, FR-UDID-09)',
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['verificationId'],
    properties: {
      verificationId: { type: 'string', format: 'uuid' },
    },
  },
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['decision'],
    properties: {
      decision: {
        type: 'string',
        enum: [VERIFICATION_RECORD_STATUS.APPROVED, VERIFICATION_RECORD_STATUS.REJECTED],
      },
      reasonCode: { type: 'string', enum: Object.values(VERIFICATION_REJECT_REASONS) },
      note: { type: 'string', maxLength: LIMITS.UDID_REJECT_NOTE_MAX },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['verificationState', 'verification'],
      properties: {
        verificationState: { type: 'string', enum: Object.values(VERIFICATION_STATES) },
        verification: adminQueueItemSchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    409: errorResponseSchema,
  },
};
