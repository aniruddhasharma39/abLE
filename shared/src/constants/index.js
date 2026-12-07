export const LIMITS = Object.freeze({
  DISPLAY_NAME_MAX: 100,
  CITY_MAX: 100,
  STATE_MAX: 100,
  ORG_NAME_MAX: 150,
  DESIGNATION_MAX: 100,
  PASSWORD_MIN: 10,
  PASSWORD_MAX: 128,
  OTP_LENGTH: 6,
  OTP_TTL_MINUTES: 5,
  OTP_MAX_ATTEMPTS: 5,
  OTP_LOCKOUT_MINUTES: 15,
  ACCESS_TOKEN_TTL_MINUTES: 15,
  REFRESH_TOKEN_TTL_DAYS: 30,
  LOGIN_FAIL_ACCOUNT_PER_HOUR: 10,
  LOGIN_FAIL_IP_PER_HOUR: 30,
  UDID_FILE_MAX_BYTES: 5 * 1024 * 1024,
  UDID_CARD_NUMBER_LENGTH: 18,
  UDID_CERTIFICATE_NUMBER_MIN: 4,
  UDID_CERTIFICATE_NUMBER_MAX: 64,
  UDID_REJECT_NOTE_MIN: 20,
  UDID_REJECT_NOTE_MAX: 1000,
  UDID_SIGNED_URL_MAX_SECONDS: 300,
  UDID_SLA_WORKING_DAYS: 3,
  HEADLINE_MAX: 120,
  SPECIALIZATION_TAGS_MAX: 5,
  BIO_MAX: 2000,
  YEARS_EXPERIENCE_MAX: 70,
  ALT_TEXT_MAX: 250,
  PUBLIC_IMAGE_MAX_BYTES: 10 * 1024 * 1024,
  GALLERY_IMAGES_MAX: 30,
  PROFILE_PORTFOLIO_PUBLISH_MIN: 3,
  SAMPLE_LINKS_MAX: 10,
  LISTING_TITLE_MAX: 100,
  LISTING_DESCRIPTION_MAX: 3000,
  LISTING_IMAGES_MIN: 1,
  LISTING_IMAGES_MAX: 10,
  LISTING_TAGS_MAX: 10,
  LEAD_TIME_DAYS_MAX: 365,
  TRAVEL_RADIUS_KM_MAX: 5000,
  PRICE_MIN_INR: 0.01,
  PRICE_MAX_INR: 999_999_999,
  SEARCH_PAGE_SIZE: 20,
  INQUIRY_MESSAGE_MIN: 30,
  INQUIRY_MESSAGE_MAX: 1000,
  INQUIRY_EXPIRY_DAYS: 7,
  INQUIRY_DECLINE_UNDO_SECONDS: 10,
  REVEAL_RETENTION_DAYS: 90,
  INQUIRY_RESUBMIT_MAX: 1,
});

export const ALLOWED_UDID_MIME_TYPES = Object.freeze([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

export const ALLOWED_PUBLIC_IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_EMBED_HOSTS = Object.freeze([
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'vimeo.com',
  'player.vimeo.com',
  'soundcloud.com',
  'w.soundcloud.com',
  'instagram.com',
  'www.instagram.com',
]);

export const VERIFIED_BADGE_TEXT = 'Verified by platform staff';

export const CONSENT_NOTICE_VERSION = 'v1.0';

export const DISCLAIMERS = Object.freeze({
  NON_TRANSACTIONAL:
    'Payments and delivery are agreed directly between buyer and seller. The platform is not a party to the transaction.',
});

export const PATTERNS = Object.freeze({
  E164: /^\+[1-9]\d{7,14}$/,
  OTP_6_DIGITS: /^\d{6}$/,
  GSTIN: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
  PASSWORD_LETTER: /[A-Za-z]/,
  PASSWORD_DIGIT: /\d/,
  ISO_DATE: /^\d{4}-\d{2}-\d{2}$/,
  UDID_CARD_18: /^[A-Za-z0-9]{18}$/,
  FSSAI_14: /^\d{14}$/,
  SLUG: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
});
