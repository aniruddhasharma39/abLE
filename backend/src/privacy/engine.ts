export type ViewerRole = 'GUEST' | 'BUYER' | 'SELLER_OWNER' | 'SELLER_OTHER' | 'ADMIN';
export type PriceMode = 'PUBLIC_FIXED' | 'STARTING_FROM_RANGE' | 'MASKED';
export type PriceUnit = 'PER_PIECE' | 'PER_KG' | 'PER_HOUR' | 'PER_EVENT';
export type ContactVisibility = 'PUBLIC_TO_LOGGED_IN' | 'GATED';
export type PrivacyField = 'price_numeric' | 'price_display' | 'contact_fields';

export interface PrivacyContext {
  priceMode?: PriceMode;
  contactVisibility?: ContactVisibility;
  inquiryAccepted?: boolean;
}

export const NON_TRANSACTIONAL_DISCLAIMER =
  'Payments and delivery are agreed directly between buyer and seller. The platform is not a party to the transaction.';

export function resolveViewerRole(
  authUser: { userId: string; role: string } | undefined,
  ownerSellerId: string,
): ViewerRole {
  if (!authUser) return 'GUEST';
  if (authUser.role === 'ADMIN') return 'ADMIN';
  if (authUser.userId === ownerSellerId) return 'SELLER_OWNER';
  if (authUser.role === 'BUYER') return 'BUYER';
  return 'SELLER_OTHER';
}

/**
 * Single privacy decision function for price and contact visibility (FR-PRIV-01..06, FR-PRIV-11).
 */
export function canSee(viewer: ViewerRole, field: PrivacyField, context: PrivacyContext): boolean {
  if (field === 'price_display') {
    return true;
  }

  if (field === 'price_numeric') {
    if (context.priceMode === 'MASKED') {
      return viewer === 'SELLER_OWNER' || viewer === 'ADMIN';
    }
    return context.priceMode === 'PUBLIC_FIXED' || context.priceMode === 'STARTING_FROM_RANGE';
  }

  if (field === 'contact_fields') {
    if (viewer === 'SELLER_OWNER' || viewer === 'ADMIN') {
      return true;
    }
    if (viewer === 'GUEST' || viewer === 'SELLER_OTHER') {
      return false;
    }
    // BUYER
    if (context.contactVisibility === 'PUBLIC_TO_LOGGED_IN') {
      return true;
    }
    return Boolean(context.inquiryAccepted);
  }

  return false;
}

export interface RawListingRow {
  listing_id: string;
  seller_id: string;
  seller_name: string;
  seller_slug: string | null;
  type: 'PRODUCT' | 'SERVICE';
  category_id: string;
  category_name_en: string;
  category_name_hi: string;
  title: string;
  description: string;
  tags: string[];
  status: string;
  price_mode: PriceMode;
  price_min: string | number | null;
  price_max: string | number | null;
  price_unit: PriceUnit | null;
  moq: number | null;
  lead_time_days: number | null;
  shipping_scope: string | null;
  corporate_bulk_available: boolean;
  customization_available: boolean;
  bulk_capacity_per_month: number | null;
  fssai_number: string | null;
  travel_radius_km: number | null;
  online_only: boolean;
  event_types: string[];
  availability_window: string | null;
  group_size_range: string | null;
  duration_range: string | null;
  sample_links: Array<{ host: string; originalUrl: string; embedUrl: string; title: string }>;
  city: string;
  state: string;
  images: Array<{ mediaId: string; url: string; altText: string }>;
}

const UNIT_LABEL: Record<PriceUnit, string> = {
  PER_PIECE: 'per piece',
  PER_KG: 'per kg',
  PER_HOUR: 'per hour',
  PER_EVENT: 'per event',
};

export interface PublicListingDto {
  listingId: string;
  sellerId: string;
  sellerName: string;
  sellerSlug: string | null;
  type: 'PRODUCT' | 'SERVICE';
  categoryId: string;
  categoryNameEn: string;
  categoryNameHi: string;
  title: string;
  status: string;
  priceMode: PriceMode;
  priceLabel: string;
  priceMin?: number;
  priceMax?: number;
  priceUnit?: PriceUnit;
  city: string;
  state: string;
  images: Array<{ mediaId: string; url: string; altText: string }>;
  isLimitedCard: boolean;
  viewerRole?: ViewerRole;
  loginPromptRequired?: boolean;
  description?: string;
  tags?: string[];
  moq?: number | null;
  leadTimeDays?: number | null;
  shippingScope?: string | null;
  corporateBulkAvailable?: boolean;
  customizationAvailable?: boolean;
  bulkCapacityPerMonth?: number | null;
  fssaiDisplay?: string;
  travelRadiusKm?: number | null;
  onlineOnly?: boolean;
  eventTypes?: string[];
  availabilityWindow?: string | null;
  groupSizeRange?: string | null;
  durationRange?: string | null;
  sampleLinks?: Array<{ host: string; originalUrl: string; embedUrl: string; title: string }>;
  disclaimer: string;
}

export function formatPriceLabel(
  mode: PriceMode,
  minVal: number | null,
  maxVal: number | null,
  unit: PriceUnit | null,
): string {
  if (mode === 'MASKED' || minVal === null) {
    return 'Price on Request';
  }
  const unitText = unit ? ` ${UNIT_LABEL[unit]}` : '';
  if (mode === 'PUBLIC_FIXED') {
    return `₹${minVal}${unitText}`;
  }
  if (maxVal !== null && maxVal > minVal) {
    return `₹${minVal} – ₹${maxVal}${unitText}`;
  }
  return `From ₹${minVal}${unitText}`;
}

export function toPublicListingDto(row: RawListingRow, viewer: ViewerRole): PublicListingDto {
  const showNumeric =
    row.price_mode !== 'MASKED' &&
    canSee(viewer, 'price_numeric', { priceMode: row.price_mode });

  const minNum = row.price_min !== null && row.price_min !== undefined ? Number(row.price_min) : null;
  const maxNum = row.price_max !== null && row.price_max !== undefined ? Number(row.price_max) : null;

  const isGuest = viewer === 'GUEST';
  const base: PublicListingDto = {
    listingId: row.listing_id,
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    sellerSlug: row.seller_slug,
    type: row.type,
    categoryId: row.category_id,
    categoryNameEn: row.category_name_en,
    categoryNameHi: row.category_name_hi,
    title: row.title,
    status: row.status,
    priceMode: row.price_mode,
    priceLabel: formatPriceLabel(
      showNumeric ? row.price_mode : 'MASKED',
      showNumeric ? minNum : null,
      showNumeric ? maxNum : null,
      showNumeric ? row.price_unit : null,
    ),
    city: row.city,
    state: row.state,
    images: isGuest ? row.images.slice(0, 1) : row.images,
    isLimitedCard: isGuest,
    viewerRole: viewer,
    disclaimer: NON_TRANSACTIONAL_DISCLAIMER,
  };

  // Physically omit numeric price fields unless showNumeric is true (FR-PRIV-03)
  if (showNumeric && minNum !== null) {
    base.priceMin = minNum;
    if (row.price_mode === 'STARTING_FROM_RANGE' && maxNum !== null) {
      base.priceMax = maxNum;
    }
    if (row.price_unit) {
      base.priceUnit = row.price_unit;
    }
  }

  if (isGuest) {
    base.loginPromptRequired = true;
    return base;
  }

  base.description = row.description;
  base.tags = row.tags ?? [];

  if (row.type === 'PRODUCT') {
    base.moq = row.moq;
    base.leadTimeDays = row.lead_time_days;
    base.shippingScope = row.shipping_scope;
    base.corporateBulkAvailable = row.corporate_bulk_available;
    base.customizationAvailable = row.customization_available;
    base.bulkCapacityPerMonth = row.bulk_capacity_per_month;
    if (row.category_name_en.toLowerCase() === 'food products') {
      base.fssaiDisplay = row.fssai_number
        ? `Seller-declared FSSAI no.: ${row.fssai_number}`
        : 'FSSAI number not provided';
    }
  } else {
    base.travelRadiusKm = row.travel_radius_km;
    base.onlineOnly = row.online_only;
    base.eventTypes = row.event_types ?? [];
    base.availabilityWindow = row.availability_window;
    base.groupSizeRange = row.group_size_range;
    base.durationRange = row.duration_range;
    base.sampleLinks = row.sample_links ?? [];
  }

  return base;
}
