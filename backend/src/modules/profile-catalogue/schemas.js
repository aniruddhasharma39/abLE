import {
  ALLOWED_PUBLIC_IMAGE_MIME_TYPES,
  AVAILABILITY_STATUS,
  EVENT_TYPES,
  LIMITS,
  LISTING_STATUS,
  LISTING_TYPES,
  MEDIA_KINDS,
  PRICE_MODES,
  PRICE_UNITS,
  SHIPPING_SCOPES,
  VERIFICATION_STATES,
} from '@divyang/shared';
import { errorResponseSchema } from '../identity-consent/schemas.js';

export const categorySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['categoryId', 'type', 'slug', 'nameEn', 'nameHi'],
  properties: {
    categoryId: { type: 'string', format: 'uuid' },
    type: { type: 'string', enum: Object.values(LISTING_TYPES) },
    slug: { type: 'string' },
    nameEn: { type: 'string' },
    nameHi: { type: 'string' },
  },
};

export const categoriesResponseSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      type: { type: 'string', enum: Object.values(LISTING_TYPES) },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['categories'],
      properties: {
        categories: { type: 'array', items: categorySchema },
      },
    },
  },
};

export const mediaAssetSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'mediaId',
    'kind',
    'mimeType',
    'sizeBytes',
    'altText',
    'sortOrder',
    'url',
    'createdAt',
  ],
  properties: {
    mediaId: { type: 'string', format: 'uuid' },
    kind: { type: 'string', enum: Object.values(MEDIA_KINDS) },
    mimeType: { type: 'string', enum: ALLOWED_PUBLIC_IMAGE_MIME_TYPES },
    sizeBytes: { type: 'integer' },
    altText: { type: 'string', minLength: 1, maxLength: LIMITS.ALT_TEXT_MAX },
    sortOrder: { type: 'integer' },
    url: { type: 'string' },
    createdAt: { type: 'string' },
  },
};

export const uploadMediaSchema = {
  response: {
    201: {
      type: 'object',
      additionalProperties: false,
      required: ['media'],
      properties: {
        media: mediaAssetSchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};

export const deleteMediaSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['mediaId'],
    properties: {
      mediaId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['deleted', 'mediaId'],
      properties: {
        deleted: { type: 'boolean' },
        mediaId: { type: 'string', format: 'uuid' },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
  },
};

export const getMediaParamsSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['mediaId'],
    properties: {
      mediaId: { type: 'string', format: 'uuid' },
    },
  },
};

const sampleLinkSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['url'],
  properties: {
    url: { type: 'string', minLength: 1, maxLength: 500 },
    title: { type: ['string', 'null'], maxLength: 120 },
  },
};

export const publicListingSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'listingId',
    'sellerId',
    'sellerName',
    'sellerVerificationState',
    'verifiedBadgeText',
    'type',
    'categoryId',
    'categorySlug',
    'categoryNameEn',
    'categoryNameHi',
    'title',
    'description',
    'tags',
    'status',
    'priceMode',
    'priceDisplay',
    'moq',
    'leadTimeDays',
    'shippingScope',
    'corporateBulkAvailable',
    'customizationAvailable',
    'bulkCapacityPerMonth',
    'fssaiNumber',
    'fssaiDisplayLabel',
    'travelRadiusKm',
    'onlineOnly',
    'eventTypes',
    'availabilityWindow',
    'groupSizeRange',
    'performanceDurationRange',
    'sampleLinks',
    'city',
    'state',
    'images',
    'disclaimer',
    'createdAt',
    'updatedAt',
  ],
  properties: {
    listingId: { type: 'string', format: 'uuid' },
    sellerId: { type: 'string', format: 'uuid' },
    sellerName: { type: 'string' },
    sellerVerificationState: { type: 'string', enum: Object.values(VERIFICATION_STATES) },
    verifiedBadgeText: { type: ['string', 'null'] },
    type: { type: 'string', enum: Object.values(LISTING_TYPES) },
    categoryId: { type: 'string', format: 'uuid' },
    categorySlug: { type: 'string' },
    categoryNameEn: { type: 'string' },
    categoryNameHi: { type: 'string' },
    title: { type: 'string' },
    description: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    status: { type: 'string', enum: Object.values(LISTING_STATUS) },
    priceMode: { type: 'string', enum: Object.values(PRICE_MODES) },
    // Intentionally omitted from serialized JSON whenever priceMode === 'MASKED' (FR-PRIV-03, ADR-003).
    priceMin: { type: 'number' },
    priceMax: { type: 'number' },
    priceUnit: { type: 'string', enum: Object.values(PRICE_UNITS) },
    priceDisplay: { type: 'string' },
    moq: { type: ['integer', 'null'] },
    leadTimeDays: { type: ['integer', 'null'] },
    shippingScope: { type: ['string', 'null'] },
    corporateBulkAvailable: { type: 'boolean' },
    customizationAvailable: { type: 'boolean' },
    bulkCapacityPerMonth: { type: ['integer', 'null'] },
    fssaiNumber: { type: ['string', 'null'] },
    fssaiDisplayLabel: { type: ['string', 'null'] },
    travelRadiusKm: { type: ['integer', 'null'] },
    onlineOnly: { type: 'boolean' },
    eventTypes: { type: 'array', items: { type: 'string', enum: Object.values(EVENT_TYPES) } },
    availabilityWindow: { type: ['string', 'null'] },
    groupSizeRange: { type: ['string', 'null'] },
    performanceDurationRange: { type: ['string', 'null'] },
    sampleLinks: { type: 'array', items: sampleLinkSchema },
    city: { type: ['string', 'null'] },
    state: { type: ['string', 'null'] },
    images: { type: 'array', items: mediaAssetSchema },
    disclaimer: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
};

export const sellerOwnListingSchema = {
  ...publicListingSchema,
  required: [...publicListingSchema.required, 'priceMin', 'priceMax', 'priceUnit'],
  properties: {
    ...publicListingSchema.properties,
    priceMin: { type: ['number', 'null'] },
    priceMax: { type: ['number', 'null'] },
    priceUnit: { type: ['string', 'null'] },
  },
};

export const sellerOwnProfileSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'sellerId',
    'slug',
    'displayName',
    'headline',
    'bio',
    'specializationTags',
    'city',
    'state',
    'yearsExperience',
    'availabilityStatus',
    'verificationState',
    'verifiedBadgeText',
    'coverImage',
    'photo',
    'gallery',
    'activeListingCount',
    'published',
    'publishedAt',
  ],
  properties: {
    sellerId: { type: 'string', format: 'uuid' },
    slug: { type: ['string', 'null'] },
    displayName: { type: 'string' },
    headline: { type: ['string', 'null'] },
    bio: { type: ['string', 'null'] },
    specializationTags: { type: 'array', items: { type: 'string' } },
    city: { type: ['string', 'null'] },
    state: { type: ['string', 'null'] },
    yearsExperience: { type: ['integer', 'null'] },
    availabilityStatus: { type: 'string', enum: Object.values(AVAILABILITY_STATUS) },
    verificationState: { type: 'string', enum: Object.values(VERIFICATION_STATES) },
    verifiedBadgeText: { type: ['string', 'null'] },
    coverImage: { anyOf: [mediaAssetSchema, { type: 'null' }] },
    photo: { anyOf: [mediaAssetSchema, { type: 'null' }] },
    gallery: { type: 'array', items: mediaAssetSchema },
    activeListingCount: { type: 'integer' },
    published: { type: 'boolean' },
    publishedAt: { type: ['string', 'null'] },
  },
};

export const publicSellerProfileSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'sellerId',
    'slug',
    'displayName',
    'headline',
    'bio',
    'specializationTags',
    'city',
    'state',
    'yearsExperience',
    'availabilityStatus',
    'verificationState',
    'verifiedBadgeText',
    'coverImage',
    'photo',
    'gallery',
    'listings',
    'disclaimer',
  ],
  properties: {
    sellerId: { type: 'string', format: 'uuid' },
    slug: { type: ['string', 'null'] },
    displayName: { type: 'string' },
    headline: { type: ['string', 'null'] },
    bio: { type: ['string', 'null'] },
    specializationTags: { type: 'array', items: { type: 'string' } },
    city: { type: ['string', 'null'] },
    state: { type: ['string', 'null'] },
    yearsExperience: { type: ['integer', 'null'] },
    availabilityStatus: { type: 'string', enum: Object.values(AVAILABILITY_STATUS) },
    verificationState: { type: 'string', enum: Object.values(VERIFICATION_STATES) },
    verifiedBadgeText: { type: ['string', 'null'] },
    coverImage: { anyOf: [mediaAssetSchema, { type: 'null' }] },
    photo: { anyOf: [mediaAssetSchema, { type: 'null' }] },
    gallery: { type: 'array', items: mediaAssetSchema },
    listings: { type: 'array', items: publicListingSchema },
    disclaimer: { type: 'string' },
  },
};

export const getMyProfileSchema = {
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['profile'],
      properties: {
        profile: sellerOwnProfileSchema,
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
  },
};

export const updateMyProfileSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      displayName: { type: 'string', minLength: 1, maxLength: LIMITS.DISPLAY_NAME_MAX },
      slug: { type: ['string', 'null'], maxLength: 80 },
      headline: { type: ['string', 'null'], maxLength: LIMITS.HEADLINE_MAX },
      bio: { type: ['string', 'null'], maxLength: LIMITS.BIO_MAX },
      specializationTags: {
        type: 'array',
        maxItems: LIMITS.SPECIALIZATION_TAGS_MAX,
        items: { type: 'string', minLength: 1, maxLength: 40 },
      },
      city: { type: ['string', 'null'], maxLength: LIMITS.CITY_MAX },
      state: { type: ['string', 'null'], maxLength: LIMITS.STATE_MAX },
      yearsExperience: {
        type: ['integer', 'null'],
        minimum: 0,
        maximum: LIMITS.YEARS_EXPERIENCE_MAX,
      },
      availabilityStatus: { type: 'string', enum: Object.values(AVAILABILITY_STATUS) },
      coverImageId: { type: ['string', 'null'], format: 'uuid' },
      photoId: { type: ['string', 'null'], format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['profile'],
      properties: {
        profile: sellerOwnProfileSchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const getPublicProfileSchema = {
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
      required: ['profile'],
      properties: {
        profile: publicSellerProfileSchema,
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
  },
};

const listingWriteBodyProperties = {
  type: { type: 'string', enum: Object.values(LISTING_TYPES) },
  categoryId: { type: 'string', format: 'uuid' },
  title: { type: 'string', minLength: 1, maxLength: LIMITS.LISTING_TITLE_MAX },
  description: { type: 'string', minLength: 1, maxLength: LIMITS.LISTING_DESCRIPTION_MAX },
  tags: {
    type: 'array',
    maxItems: LIMITS.LISTING_TAGS_MAX,
    items: { type: 'string', minLength: 1, maxLength: 40 },
  },
  priceMode: { type: 'string', enum: Object.values(PRICE_MODES) },
  priceMin: { type: ['number', 'null'] },
  priceMax: { type: ['number', 'null'] },
  priceUnit: { type: ['string', 'null'], enum: [...Object.values(PRICE_UNITS), null] },
  moq: { type: ['integer', 'null'], minimum: 1 },
  leadTimeDays: { type: ['integer', 'null'], minimum: 0, maximum: LIMITS.LEAD_TIME_DAYS_MAX },
  shippingScope: { type: ['string', 'null'], enum: [...Object.values(SHIPPING_SCOPES), null] },
  corporateBulkAvailable: { type: 'boolean' },
  customizationAvailable: { type: 'boolean' },
  bulkCapacityPerMonth: { type: ['integer', 'null'], minimum: 1 },
  fssaiNumber: { type: ['string', 'null'], maxLength: 14 },
  travelRadiusKm: { type: ['integer', 'null'], minimum: 0, maximum: LIMITS.TRAVEL_RADIUS_KM_MAX },
  onlineOnly: { type: 'boolean' },
  eventTypes: {
    type: 'array',
    maxItems: Object.values(EVENT_TYPES).length,
    items: { type: 'string', enum: Object.values(EVENT_TYPES) },
  },
  availabilityWindow: { type: ['string', 'null'], maxLength: 200 },
  groupSizeRange: { type: ['string', 'null'], maxLength: 100 },
  performanceDurationRange: { type: ['string', 'null'], maxLength: 100 },
  sampleLinks: { type: 'array', maxItems: LIMITS.SAMPLE_LINKS_MAX, items: sampleLinkSchema },
  city: { type: ['string', 'null'], maxLength: LIMITS.CITY_MAX },
  state: { type: ['string', 'null'], maxLength: LIMITS.STATE_MAX },
  imageIds: {
    type: 'array',
    maxItems: LIMITS.LISTING_IMAGES_MAX,
    items: { type: 'string', format: 'uuid' },
  },
  activate: { type: 'boolean' },
};

export const listMyListingsSchema = {
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['listings'],
      properties: {
        listings: { type: 'array', items: sellerOwnListingSchema },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};

export const createListingSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['type', 'categoryId', 'title', 'description'],
    properties: listingWriteBodyProperties,
  },
  response: {
    201: {
      type: 'object',
      additionalProperties: false,
      required: ['listing'],
      properties: {
        listing: sellerOwnListingSchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
  },
};

export const updateListingSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['listingId'],
    properties: {
      listingId: { type: 'string', format: 'uuid' },
    },
  },
  body: {
    type: 'object',
    additionalProperties: false,
    properties: listingWriteBodyProperties,
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['listing'],
      properties: {
        listing: sellerOwnListingSchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
  },
};

export const changeListingStatusSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['listingId'],
    properties: {
      listingId: { type: 'string', format: 'uuid' },
    },
  },
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['status'],
    properties: {
      status: { type: 'string', enum: [LISTING_STATUS.ACTIVE, LISTING_STATUS.PAUSED] },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['listing'],
      properties: {
        listing: sellerOwnListingSchema,
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const deleteListingSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['listingId'],
    properties: {
      listingId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['deleted', 'listingId', 'status'],
      properties: {
        deleted: { type: 'boolean' },
        listingId: { type: 'string', format: 'uuid' },
        status: { type: 'string', enum: [LISTING_STATUS.REMOVED] },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    404: errorResponseSchema,
  },
};

export const getPublicListingSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['listingId'],
    properties: {
      listingId: { type: 'string', format: 'uuid' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['listing'],
      properties: {
        listing: publicListingSchema,
      },
    },
    404: errorResponseSchema,
  },
};
