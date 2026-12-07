import {
  CONTACT_CHANNELS,
  CONTACT_VISIBILITY,
  DECLINE_REASONS,
  INQUIRY_STATES,
  LIMITS,
  LISTING_TYPES,
  NEED_TYPES,
  PATTERNS,
} from '@divyang/shared';
import { errorResponseSchema } from '../identity-consent/schemas.js';

export const revealedContactsSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    phone: { type: ['string', 'null'] },
    email: { type: ['string', 'null'] },
    whatsapp: { type: ['string', 'null'] },
  },
};

export const buyerSnapshotContactsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['displayName', 'preferredChannel'],
  properties: {
    displayName: { type: 'string' },
    email: { type: ['string', 'null'] },
    mobile: { type: ['string', 'null'] },
    preferredChannel: { type: 'string', enum: Object.values(CONTACT_CHANNELS) },
  },
};

export const sellerPrivacySettingsSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'contactVisibility',
    'contactPhone',
    'contactEmail',
    'contactWhatsapp',
    'selectedContactChannels',
    'retentionPolicyNotice',
  ],
  properties: {
    contactVisibility: { type: 'string', enum: Object.values(CONTACT_VISIBILITY) },
    contactPhone: { type: ['string', 'null'] },
    contactEmail: { type: ['string', 'null'] },
    contactWhatsapp: { type: ['string', 'null'] },
    selectedContactChannels: {
      type: 'array',
      items: { type: 'string', enum: Object.values(CONTACT_CHANNELS) },
    },
    retentionPolicyNotice: { type: ['string', 'null'] },
  },
};

export const getPrivacySettingsSchema = {
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['privacy'],
      properties: {
        privacy: sellerPrivacySettingsSchema,
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};

export const updatePrivacySettingsSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      contactVisibility: { type: 'string', enum: Object.values(CONTACT_VISIBILITY) },
      contactPhone: { type: ['string', 'null'], maxLength: 20 },
      contactEmail: { type: ['string', 'null'], maxLength: 200 },
      contactWhatsapp: { type: ['string', 'null'], maxLength: 20 },
      selectedContactChannels: {
        type: 'array',
        maxItems: 3,
        items: { type: 'string', enum: Object.values(CONTACT_CHANNELS) },
      },
      confirmPolicySwitch: { type: 'boolean' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['privacy'],
      properties: {
        privacy: sellerPrivacySettingsSchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};

export const getSellerContactSchema = {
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
      required: ['sellerId', 'contactVisibility', 'contactRevealed', 'selectedChannels'],
      properties: {
        sellerId: { type: 'string', format: 'uuid' },
        contactVisibility: { type: 'string', enum: Object.values(CONTACT_VISIBILITY) },
        contactRevealed: { type: 'boolean' },
        selectedChannels: {
          type: 'array',
          items: { type: 'string', enum: Object.values(CONTACT_CHANNELS) },
        },
        // Omitted strictly when contactRevealed === false (FR-PRIV-06, ADR-003).
        contacts: revealedContactsSchema,
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
  },
};

const sharedInquiryFields = {
  inquiryId: { type: 'string', format: 'uuid' },
  sellerId: { type: 'string', format: 'uuid' },
  sellerName: { type: 'string' },
  buyerId: { type: 'string', format: 'uuid' },
  listingId: { type: ['string', 'null'] },
  listingTitle: { type: ['string', 'null'] },
  targetType: { type: 'string', enum: Object.values(LISTING_TYPES) },
  needType: { type: 'string', enum: Object.values(NEED_TYPES) },
  needTypeLabel: { type: 'string' },
  quantity: { type: ['integer', 'null'] },
  eventDate: { type: ['string', 'null'] },
  locationCity: { type: 'string' },
  locationState: { type: ['string', 'null'] },
  budgetInr: { type: ['number', 'null'] },
  message: { type: 'string' },
  preferredContactChannel: { type: 'string', enum: Object.values(CONTACT_CHANNELS) },
  orgName: { type: ['string', 'null'] },
  designation: { type: ['string', 'null'] },
  gstin: { type: ['string', 'null'] },
  state: { type: 'string', enum: Object.values(INQUIRY_STATES) },
  declineReason: { type: ['string', 'null'] },
  declineNote: { type: ['string', 'null'] },
  pendingDeclineUntil: { type: ['string', 'null'] },
  moqWarning: { type: 'boolean' },
  canResubmit: { type: 'boolean' },
  submittedAt: { type: 'string' },
  respondedAt: { type: ['string', 'null'] },
  expiresAt: { type: 'string' },
  contactRevealedAt: { type: ['string', 'null'] },
  revealAccessUntil: { type: ['string', 'null'] },
  disclaimer: { type: 'string' },
};

const sharedInquiryRequired = [
  'inquiryId',
  'sellerId',
  'sellerName',
  'buyerId',
  'listingId',
  'listingTitle',
  'targetType',
  'needType',
  'needTypeLabel',
  'quantity',
  'eventDate',
  'locationCity',
  'locationState',
  'budgetInr',
  'message',
  'preferredContactChannel',
  'orgName',
  'designation',
  'gstin',
  'state',
  'declineReason',
  'declineNote',
  'pendingDeclineUntil',
  'moqWarning',
  'canResubmit',
  'submittedAt',
  'respondedAt',
  'expiresAt',
  'contactRevealedAt',
  'revealAccessUntil',
  'disclaimer',
];

export const buyerInquirySchema = {
  type: 'object',
  additionalProperties: false,
  required: sharedInquiryRequired,
  properties: {
    ...sharedInquiryFields,
    sellerContacts: revealedContactsSchema,
  },
};

export const sellerInquirySchema = {
  type: 'object',
  additionalProperties: false,
  required: [...sharedInquiryRequired, 'buyerDisplayName'],
  properties: {
    ...sharedInquiryFields,
    buyerDisplayName: { type: 'string' },
    buyerContacts: buyerSnapshotContactsSchema,
  },
};

export const createInquirySchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: [
      'sellerId',
      'needType',
      'locationCity',
      'message',
      'preferredContactChannel',
      'consentShareContact',
    ],
    properties: {
      sellerId: { type: 'string', format: 'uuid' },
      listingId: { type: ['string', 'null'], format: 'uuid' },
      targetType: { type: 'string', enum: Object.values(LISTING_TYPES) },
      needType: { type: 'string', enum: Object.values(NEED_TYPES) },
      quantity: { type: ['integer', 'null'], minimum: 1 },
      eventDate: { type: ['string', 'null'], pattern: PATTERNS.ISO_DATE.source },
      locationCity: { type: 'string', minLength: 1, maxLength: LIMITS.CITY_MAX },
      locationState: { type: ['string', 'null'], maxLength: LIMITS.STATE_MAX },
      budgetInr: { type: ['number', 'null'], minimum: 0.01, maximum: LIMITS.PRICE_MAX_INR },
      message: {
        type: 'string',
        minLength: LIMITS.INQUIRY_MESSAGE_MIN,
        maxLength: LIMITS.INQUIRY_MESSAGE_MAX,
      },
      preferredContactChannel: { type: 'string', enum: Object.values(CONTACT_CHANNELS) },
      consentShareContact: { type: 'boolean' },
      orgName: { type: ['string', 'null'], maxLength: LIMITS.ORG_NAME_MAX },
      designation: { type: ['string', 'null'], maxLength: LIMITS.DESIGNATION_MAX },
      gstin: { type: ['string', 'null'], maxLength: 15 },
      resubmitFromInquiryId: { type: ['string', 'null'], format: 'uuid' },
    },
  },
  response: {
    201: {
      type: 'object',
      additionalProperties: false,
      required: ['inquiry'],
      properties: {
        inquiry: buyerInquirySchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const listBuyerInquiriesSchema = {
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['inquiries'],
      properties: {
        inquiries: { type: 'array', items: buyerInquirySchema },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};

export const listSellerInquiriesSchema = {
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['inquiries'],
      properties: {
        inquiries: { type: 'array', items: sellerInquirySchema },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};

export const acceptInquirySchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['inquiryId'],
    properties: {
      inquiryId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['inquiry'],
      properties: {
        inquiry: sellerInquirySchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const declineInquirySchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['inquiryId'],
    properties: {
      inquiryId: { type: 'string', format: 'uuid' },
    },
  },
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      reason: { type: ['string', 'null'], enum: [...Object.values(DECLINE_REASONS), null] },
      note: { type: ['string', 'null'], maxLength: 500 },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['inquiry'],
      properties: {
        inquiry: sellerInquirySchema,
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const undoOrFinalizeDeclineSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['inquiryId'],
    properties: {
      inquiryId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['inquiry'],
      properties: {
        inquiry: sellerInquirySchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const reportInquirySchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['inquiryId'],
    properties: {
      inquiryId: { type: 'string', format: 'uuid' },
    },
  },
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      note: { type: ['string', 'null'], maxLength: 500 },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['inquiry'],
      properties: {
        inquiry: sellerInquirySchema,
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const listNotificationsSchema = {
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['notifications'],
      properties: {
        notifications: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['notificationId', 'event', 'title', 'body', 'status', 'readAt', 'createdAt'],
            properties: {
              notificationId: { type: 'string', format: 'uuid' },
              event: { type: 'string' },
              title: { type: 'string' },
              body: { type: 'string' },
              status: { type: 'string' },
              readAt: { type: ['string', 'null'] },
              createdAt: { type: 'string' },
            },
          },
        },
      },
    },
    401: errorResponseSchema,
  },
};

export const markNotificationReadSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['notificationId'],
    properties: {
      notificationId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['read', 'notificationId'],
      properties: {
        read: { type: 'boolean' },
        notificationId: { type: 'string', format: 'uuid' },
      },
    },
    401: errorResponseSchema,
    404: errorResponseSchema,
  },
};
