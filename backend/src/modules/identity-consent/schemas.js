import {
  ACCOUNT_STATUS,
  ADMIN_SCOPES,
  BUYER_TYPES,
  CONSENT_PURPOSES,
  LANGUAGES,
  LIMITS,
  OTP_PURPOSES,
  USER_ROLES,
  VERIFICATION_STATES,
} from '@divyang/shared';

export const errorResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['error', 'message'],
  properties: {
    error: { type: 'string' },
    message: { type: 'string' },
  },
};

export const userDtoSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'userId',
    'role',
    'adminScopes',
    'displayName',
    'emailVerified',
    'mobileVerified',
    'accountStatus',
    'preferredLanguage',
  ],
  properties: {
    userId: { type: 'string', format: 'uuid' },
    role: { type: 'string', enum: Object.values(USER_ROLES) },
    adminScopes: {
      type: 'array',
      items: { type: 'string', enum: Object.values(ADMIN_SCOPES) },
    },
    displayName: { type: 'string' },
    email: { type: ['string', 'null'] },
    emailVerified: { type: 'boolean' },
    mobile: { type: ['string', 'null'] },
    mobileVerified: { type: 'boolean' },
    buyerType: { type: ['string', 'null'], enum: [...Object.values(BUYER_TYPES), null] },
    orgName: { type: ['string', 'null'] },
    gstin: { type: ['string', 'null'] },
    designation: { type: ['string', 'null'] },
    city: { type: ['string', 'null'] },
    state: { type: ['string', 'null'] },
    accountStatus: { type: 'string', enum: Object.values(ACCOUNT_STATUS) },
    preferredLanguage: { type: 'string', enum: Object.values(LANGUAGES) },
    sellerVerificationState: {
      type: ['string', 'null'],
      enum: [...Object.values(VERIFICATION_STATES), null],
    },
  },
};

const consentMapSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    CONSENT_PURPOSES.PLATFORM_TERMS,
    CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK,
    CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING,
  ],
  properties: {
    [CONSENT_PURPOSES.PLATFORM_TERMS]: { type: 'boolean' },
    [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: { type: 'boolean' },
    [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: { type: 'boolean' },
    [CONSENT_PURPOSES.DISABILITY_VERIFICATION]: { type: 'boolean' },
  },
};

export const registerBuyerSchema = {
  tags: ['identity-consent'],
  summary: 'Register a new Buyer account (FR-ONB-01, FR-ONB-02, FR-ONB-04)',
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['displayName', 'buyerType', 'city', 'state', 'consents'],
    properties: {
      displayName: { type: 'string', minLength: 2, maxLength: LIMITS.DISPLAY_NAME_MAX },
      email: { type: 'string', format: 'email', maxLength: 254 },
      mobile: { type: 'string', minLength: 8, maxLength: 16 },
      password: { type: 'string', minLength: LIMITS.PASSWORD_MIN, maxLength: LIMITS.PASSWORD_MAX },
      buyerType: { type: 'string', enum: Object.values(BUYER_TYPES) },
      orgName: { type: 'string', minLength: 2, maxLength: LIMITS.ORG_NAME_MAX },
      gstin: { type: 'string', minLength: 15, maxLength: 15 },
      designation: { type: 'string', maxLength: LIMITS.DESIGNATION_MAX },
      city: { type: 'string', minLength: 2, maxLength: LIMITS.CITY_MAX },
      state: { type: 'string', minLength: 2, maxLength: LIMITS.STATE_MAX },
      preferredLanguage: {
        type: 'string',
        enum: Object.values(LANGUAGES),
        default: LANGUAGES.EN,
      },
      consents: consentMapSchema,
    },
  },
  response: {
    201: {
      type: 'object',
      additionalProperties: false,
      required: ['user', 'verificationChallenge'],
      properties: {
        user: userDtoSchema,
        verificationChallenge: {
          type: 'object',
          additionalProperties: false,
          required: ['challengeId', 'channel', 'expiresAt'],
          properties: {
            challengeId: { type: 'string', format: 'uuid' },
            channel: { type: 'string', enum: ['MOBILE', 'EMAIL'] },
            expiresAt: { type: 'string' },
          },
        },
      },
    },
    400: errorResponseSchema,
  },
};

export const registerSellerSchema = {
  tags: ['identity-consent'],
  summary: 'Register a new Seller account and save Draft profile (FR-ONB-01, FR-ONB-03, FR-ONB-04)',
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['displayName', 'dateOfBirth', 'city', 'state', 'consents'],
    properties: {
      displayName: { type: 'string', minLength: 2, maxLength: LIMITS.DISPLAY_NAME_MAX },
      dateOfBirth: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      gender: { type: 'string', maxLength: 40 },
      email: { type: 'string', format: 'email', maxLength: 254 },
      mobile: { type: 'string', minLength: 8, maxLength: 16 },
      password: { type: 'string', minLength: LIMITS.PASSWORD_MIN, maxLength: LIMITS.PASSWORD_MAX },
      city: { type: 'string', minLength: 2, maxLength: LIMITS.CITY_MAX },
      state: { type: 'string', minLength: 2, maxLength: LIMITS.STATE_MAX },
      preferredLanguage: {
        type: 'string',
        enum: Object.values(LANGUAGES),
        default: LANGUAGES.EN,
      },
      consents: {
        ...consentMapSchema,
        required: [...consentMapSchema.required, CONSENT_PURPOSES.DISABILITY_VERIFICATION],
      },
    },
  },
  response: {
    201: {
      type: 'object',
      additionalProperties: false,
      required: ['user', 'verificationChallenge'],
      properties: {
        user: userDtoSchema,
        verificationChallenge: {
          type: 'object',
          additionalProperties: false,
          required: ['challengeId', 'channel', 'expiresAt'],
          properties: {
            challengeId: { type: 'string', format: 'uuid' },
            channel: { type: 'string', enum: ['MOBILE', 'EMAIL'] },
            expiresAt: { type: 'string' },
          },
        },
      },
    },
    400: errorResponseSchema,
  },
};

export const verifyChannelSchema = {
  tags: ['identity-consent'],
  summary: 'Verify email or mobile OTP to activate account and open session (FR-AUTH-02)',
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['challengeId', 'otp'],
    properties: {
      challengeId: { type: 'string', format: 'uuid' },
      otp: { type: 'string', pattern: '^\\d{6}$' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['accessToken', 'refreshToken', 'expiresInSeconds', 'user'],
      properties: {
        accessToken: { type: 'string' },
        refreshToken: { type: 'string' },
        expiresInSeconds: { type: 'integer' },
        user: userDtoSchema,
      },
    },
    400: errorResponseSchema,
    429: errorResponseSchema,
  },
};

export const requestLoginOtpSchema = {
  tags: ['identity-consent'],
  summary: 'Request a 6-digit login OTP for mobile (FR-AUTH-01)',
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['mobile'],
    properties: {
      mobile: { type: 'string', minLength: 8, maxLength: 16 },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['challengeId', 'expiresAt', 'message'],
      properties: {
        challengeId: { type: ['string', 'null'] },
        expiresAt: { type: ['string', 'null'] },
        message: { type: 'string' },
      },
    },
    400: errorResponseSchema,
    429: errorResponseSchema,
  },
};

export const loginOtpSchema = {
  tags: ['identity-consent'],
  summary: 'Log in via mobile + 6-digit OTP (FR-AUTH-01, FR-AUTH-04, FR-AUTH-06)',
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['challengeId', 'otp'],
    properties: {
      challengeId: { type: 'string', format: 'uuid' },
      otp: { type: 'string', pattern: '^\\d{6}$' },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['accessToken', 'refreshToken', 'expiresInSeconds', 'user'],
      properties: {
        accessToken: { type: 'string' },
        refreshToken: { type: 'string' },
        expiresInSeconds: { type: 'integer' },
        user: userDtoSchema,
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    429: errorResponseSchema,
  },
};

export const loginPasswordSchema = {
  tags: ['identity-consent'],
  summary: 'Log in via email + password (FR-AUTH-01, FR-AUTH-04, FR-AUTH-06)',
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email', maxLength: 254 },
      password: { type: 'string', minLength: 1, maxLength: LIMITS.PASSWORD_MAX },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['accessToken', 'refreshToken', 'expiresInSeconds', 'user'],
      properties: {
        accessToken: { type: 'string' },
        refreshToken: { type: 'string' },
        expiresInSeconds: { type: 'integer' },
        user: userDtoSchema,
      },
    },
    401: errorResponseSchema,
    403: errorResponseSchema,
    429: errorResponseSchema,
  },
};

export const refreshSchema = {
  tags: ['identity-consent'],
  summary: 'Rotate refresh token and issue new short-lived access token (FR-AUTH-04)',
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['refreshToken'],
    properties: {
      refreshToken: { type: 'string', minLength: 20 },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['accessToken', 'refreshToken', 'expiresInSeconds', 'user'],
      properties: {
        accessToken: { type: 'string' },
        refreshToken: { type: 'string' },
        expiresInSeconds: { type: 'integer' },
        user: userDtoSchema,
      },
    },
    401: errorResponseSchema,
  },
};

export const logoutSchema = {
  tags: ['identity-consent'],
  summary: 'Revoke current session immediately (FR-AUTH-04)',
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['revoked'],
      properties: {
        revoked: { type: 'boolean' },
      },
    },
    401: errorResponseSchema,
  },
};

export const meSchema = {
  tags: ['identity-consent'],
  summary: 'Return authenticated user profile DTO',
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['user'],
      properties: {
        user: userDtoSchema,
      },
    },
    401: errorResponseSchema,
  },
};

export const sellerDraftUpdateSchema = {
  tags: ['identity-consent'],
  summary: 'Save Seller onboarding basic identity progress as Draft (FR-ONB-03)',
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      displayName: { type: 'string', minLength: 2, maxLength: LIMITS.DISPLAY_NAME_MAX },
      dateOfBirth: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      gender: { type: ['string', 'null'], maxLength: 40 },
      city: { type: 'string', minLength: 2, maxLength: LIMITS.CITY_MAX },
      state: { type: 'string', minLength: 2, maxLength: LIMITS.STATE_MAX },
      preferredLanguage: { type: 'string', enum: Object.values(LANGUAGES) },
    },
  },
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['user', 'verificationState'],
      properties: {
        user: userDtoSchema,
        verificationState: { type: 'string', enum: Object.values(VERIFICATION_STATES) },
      },
    },
    400: errorResponseSchema,
    401: errorResponseSchema,
    403: errorResponseSchema,
    409: errorResponseSchema,
  },
};

export const listConsentsSchema = {
  tags: ['identity-consent'],
  summary: 'List DPDP consent records for the authenticated user (FR-ONB-04)',
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      required: ['consents'],
      properties: {
        consents: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['consentId', 'purpose', 'noticeVersion', 'grantedAt', 'withdrawnAt'],
            properties: {
              consentId: { type: 'string', format: 'uuid' },
              purpose: { type: 'string' },
              noticeVersion: { type: 'string' },
              grantedAt: { type: 'string' },
              withdrawnAt: { type: ['string', 'null'] },
            },
          },
        },
      },
    },
    401: errorResponseSchema,
  },
};

export { OTP_PURPOSES };
