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
  HEADLINE_MAX: 120,
  BIO_MAX: 2000,
  ALT_TEXT_MAX: 250,
  LISTING_TITLE_MAX: 100,
  LISTING_DESCRIPTION_MAX: 3000,
});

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
});
