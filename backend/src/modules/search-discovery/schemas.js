import {
  AVAILABILITY_STATUS,
  LIMITS,
  LISTING_TYPES,
  PRICE_MODES,
  PRICE_UNITS,
  SEARCH_SORT_OPTIONS,
} from '@divyang/shared';
import { mediaAssetSchema } from '../profile-catalogue/schemas.js';
import { errorResponseSchema } from '../identity-consent/schemas.js';

export const searchCardSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'listingId',
    'sellerId',
    'sellerName',
    'sellerHeadline',
    'type',
    'categoryId',
    'categorySlug',
    'categoryNameEn',
    'categoryNameHi',
    'title',
    'tags',
    'city',
    'state',
    'availabilityStatus',
    'corporateBulkAvailable',
    'verifiedBadgeText',
    'firstImage',
    'priceMode',
    'priceDisplay',
    'fssaiDisplayLabel',
    'disclaimer',
    'updatedAt',
  ],
  properties: {
    listingId: { type: 'string', format: 'uuid' },
    sellerId: { type: 'string', format: 'uuid' },
    sellerName: { type: 'string' },
    sellerHeadline: { type: ['string', 'null'] },
    type: { type: 'string', enum: Object.values(LISTING_TYPES) },
    categoryId: { type: 'string', format: 'uuid' },
    categorySlug: { type: 'string' },
    categoryNameEn: { type: 'string' },
    categoryNameHi: { type: 'string' },
    title: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    city: { type: ['string', 'null'] },
    state: { type: ['string', 'null'] },
    availabilityStatus: { type: 'string', enum: Object.values(AVAILABILITY_STATUS) },
    corporateBulkAvailable: { type: 'boolean' },
    verifiedBadgeText: { type: 'string' },
    firstImage: { anyOf: [mediaAssetSchema, { type: 'null' }] },
    priceMode: { type: 'string', enum: Object.values(PRICE_MODES) },
    // Omitted strictly whenever priceMode === 'MASKED' (FR-PRIV-03, SA-03, ADR-003).
    priceMin: { type: 'number' },
    priceMax: { type: 'number' },
    priceUnit: { type: 'string', enum: Object.values(PRICE_UNITS) },
    priceDisplay: { type: 'string' },
    fssaiDisplayLabel: { type: ['string', 'null'] },
    disclaimer: { type: 'string' },
    updatedAt: { type: 'string' },
  },
};

export const searchListingsSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      q: { type: 'string', maxLength: 120 },
      type: { type: 'string', enum: Object.values(LISTING_TYPES) },
      categoryId: { type: 'string', format: 'uuid' },
      categorySlug: { type: 'string', maxLength: 80 },
      city: { type: 'string', maxLength: 100 },
      state: { type: 'string', maxLength: 100 },
      viewerCity: { type: 'string', maxLength: 100 },
      corporateBulkAvailable: { type: 'boolean' },
      priceMode: { type: 'string', enum: Object.values(PRICE_MODES) },
      priceMin: { type: 'number', minimum: 0 },
      priceMax: { type: 'number', minimum: 0 },
      includeMasked: { type: 'boolean' },
      availabilityStatus: { type: 'string', enum: Object.values(AVAILABILITY_STATUS) },
      sort: { type: 'string', enum: Object.values(SEARCH_SORT_OPTIONS) },
      page: { type: 'integer', minimum: 1, default: 1 },
      pageSize: {
        type: 'integer',
        minimum: 1,
        maximum: LIMITS.SEARCH_PAGE_SIZE,
        default: LIMITS.SEARCH_PAGE_SIZE,
      },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['items', 'totalCount', 'page', 'pageSize', 'totalPages', 'isGuest', 'guestPrompt'],
      properties: {
        items: { type: 'array', items: searchCardSchema },
        totalCount: { type: 'integer' },
        page: { type: 'integer' },
        pageSize: { type: 'integer' },
        totalPages: { type: 'integer' },
        isGuest: { type: 'boolean' },
        guestPrompt: { type: ['string', 'null'] },
      },
    },
    400: errorResponseSchema,
  },
};

export const reindexSearchSchema = {
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['indexedCount'],
      properties: {
        indexedCount: { type: 'integer' },
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
  },
};
