import {
  AVAILABILITY_STATUS,
  DISCLAIMERS,
  LIMITS,
  LISTING_TYPES,
  PRICE_MODES,
  PRICE_UNITS,
  VERIFIED_BADGE_TEXT,
} from '@divyang/shared';
import { toMediaAssetDto } from '../profile-catalogue/service.js';

const TRANSLITERATION_PAIRS = Object.freeze([
  ['gulab', 'गुलाब'],
  ['mithai', 'मिठाई'],
  ['laddoo', 'लड्डू'],
  ['laddu', 'लड्डू'],
  ['chocolate', 'चॉकलेट'],
  ['chocolates', 'चॉकलेट'],
  ['gift', 'गिफ्ट'],
  ['hamper', 'हैम्पर्स'],
  ['painting', 'पेंटिंग्स'],
  ['paintings', 'पेंटिंग्स'],
  ['art', 'कला'],
  ['craft', 'शिल्प'],
  ['decoration', 'सजावट'],
  ['food', 'खाद्य'],
  ['anchoring', 'एंकरिंग'],
  ['singing', 'गायन'],
  ['dancing', 'नृत्य'],
  ['dance', 'नृत्य'],
  ['instrumental', 'वाद्य'],
  ['mimicry', 'मिमिक्री'],
  ['comedy', 'कॉमेडी'],
  ['photography', 'फ़ोटोग्राफ़ी'],
  ['handloom', 'हैंडलूम'],
  ['millet', 'बाजरा'],
  ['diwali', 'दिवाली'],
]);

const PRICE_UNIT_LABELS = Object.freeze({
  [PRICE_UNITS.PER_PIECE]: 'per piece',
  [PRICE_UNITS.PER_KG]: 'per kg',
  [PRICE_UNITS.PER_HOUR]: 'per hour',
  [PRICE_UNITS.PER_EVENT]: 'per event',
});

function formatInr(value) {
  return Number(value).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  });
}

function formatPriceDisplay(row) {
  if (row.price_mode === PRICE_MODES.PUBLIC_FIXED && row.price_min !== null) {
    const unit = PRICE_UNIT_LABELS[row.price_unit] || '';
    return `₹${formatInr(row.price_min)}${unit ? ` ${unit}` : ''}`;
  }
  if (
    row.price_mode === PRICE_MODES.STARTING_FROM_RANGE &&
    row.price_min !== null &&
    row.price_max !== null
  ) {
    const unit = PRICE_UNIT_LABELS[row.price_unit] || '';
    return `Starting from ₹${formatInr(row.price_min)} – ₹${formatInr(row.price_max)}${unit ? ` ${unit}` : ''}`;
  }
  return 'Price on Request';
}

function formatFssaiDisplayLabel(row) {
  if (row.type !== LISTING_TYPES.PRODUCT || row.category_slug !== 'food-products') {
    return null;
  }
  return row.fssai_number ? 'Seller-declared FSSAI no.' : 'FSSAI number not provided';
}

export function expandQueryTerms(rawQuery) {
  const clean = String(rawQuery || '').trim();
  if (!clean) return [];

  const tokens = clean
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const expanded = new Set([clean]);
  for (const tok of tokens) {
    expanded.add(tok);
    for (const [latin, devanagari] of TRANSLITERATION_PAIRS) {
      if (tok.includes(latin)) {
        expanded.add(devanagari);
      }
      if (tok.includes(devanagari)) {
        expanded.add(latin);
      }
    }
  }
  return [...expanded];
}

/**
 * Projects a search hit into a card DTO (FR-SRCH-06, FR-PRIV-03, SA-03, ADR-003).
 * Never includes contact fields, UDID data, full portfolio, or MASKED numeric prices.
 */
export function toSearchCardDto(row, firstImageRow = null) {
  const dto = {
    listingId: row.listing_id,
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    sellerHeadline: row.seller_headline || null,
    type: row.type,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryNameEn: row.category_name_en,
    categoryNameHi: row.category_name_hi,
    title: row.title,
    tags: Array.isArray(row.tags) ? row.tags : [],
    city: row.city || null,
    state: row.state || null,
    availabilityStatus: row.seller_availability_status || AVAILABILITY_STATUS.AVAILABLE,
    corporateBulkAvailable: Boolean(row.corporate_bulk_available),
    verifiedBadgeText: VERIFIED_BADGE_TEXT,
    firstImage: firstImageRow ? toMediaAssetDto(firstImageRow) : null,
    priceMode: row.price_mode,
    priceDisplay: formatPriceDisplay(row),
    fssaiDisplayLabel: formatFssaiDisplayLabel(row),
    disclaimer: DISCLAIMERS.NON_TRANSACTIONAL,
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };

  if (row.price_mode !== PRICE_MODES.MASKED) {
    if (row.price_min !== null && row.price_min !== undefined) {
      dto.priceMin = Number(row.price_min);
    }
    if (row.price_max !== null && row.price_max !== undefined) {
      dto.priceMax = Number(row.price_max);
    }
    if (row.price_unit) {
      dto.priceUnit = row.price_unit;
    }
  }

  return dto;
}

export function createSearchService({ repo }) {
  return {
    async searchListings(authUser, query) {
      const page = Math.max(1, Number(query.page || 1));
      const pageSize = Math.min(
        LIMITS.SEARCH_PAGE_SIZE,
        Math.max(1, Number(query.pageSize || LIMITS.SEARCH_PAGE_SIZE)),
      );
      const offset = (page - 1) * pageSize;

      const expandedTerms = expandQueryTerms(query.q);
      const { rows, totalCount, firstImageByListing } = await repo.searchActiveListings({
        ...query,
        rawQuery: query.q || '',
        expandedTerms,
        limit: pageSize,
        offset,
      });

      const isGuest = !authUser;
      return {
        items: rows.map((row) =>
          toSearchCardDto(row, firstImageByListing.get(row.listing_id) || null),
        ),
        totalCount,
        page,
        pageSize,
        totalPages: totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize),
        isGuest,
        guestPrompt: isGuest ? 'Log in to view profile' : null,
      };
    },

    async reindexAll() {
      const indexedCount = await repo.rebuildAllSearchVectors();
      return { indexedCount };
    },
  };
}
