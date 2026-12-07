import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_STATUS,
  CONTACT_CHANNELS,
  CONTACT_VISIBILITY,
  DISCLAIMERS,
  LISTING_STATUS,
  LISTING_TYPES,
  PRICE_MODES,
  PRICE_UNITS,
  USER_ROLES,
  VERIFICATION_STATES,
  VERIFIED_BADGE_TEXT,
} from '@divyang/shared';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

describe('Phase 1d Search & Inquiry Privacy Contract Tests (SA-03, FR-PRIV-03/05/06/07, FR-SRCH-06)', () => {
  const sellerId = '44444444-4444-4444-8444-444444444410';
  const buyerId = '55555555-5555-4555-8555-555555555510';
  const unverifiedBuyerId = '55555555-5555-4555-8555-555555555511';
  const otherSellerId = '44444444-4444-4444-8444-444444444412';

  function createFakeEnv() {
    return loadEnv({
      NODE_ENV: 'test',
      JWT_SECRET: 'test-jwt-secret-must-be-at-least-32-characters-long',
      COOKIE_SECRET: 'test-cookie-secret-must-be-at-least-32-characters',
      UDID_FIELD_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    });
  }

  function createFakeIdentityRepo() {
    return {
      async transaction(fn) {
        return fn({});
      },
      async findActiveSessionById(sessionId) {
        if (sessionId === 'verified-buyer-sess') {
          return {
            session_id: sessionId,
            user_id: buyerId,
            role: USER_ROLES.BUYER,
            admin_scopes: [],
            email_verified: true,
            mobile_verified: false,
            account_status: ACCOUNT_STATUS.ACTIVE,
            revoked_at: null,
            expires_at: new Date(Date.now() + 60_000).toISOString(),
          };
        }
        if (sessionId === 'unverified-buyer-sess') {
          return {
            session_id: sessionId,
            user_id: unverifiedBuyerId,
            role: USER_ROLES.BUYER,
            admin_scopes: [],
            email_verified: false,
            mobile_verified: false,
            account_status: ACCOUNT_STATUS.ACTIVE,
            revoked_at: null,
            expires_at: new Date(Date.now() + 60_000).toISOString(),
          };
        }
        if (sessionId === 'other-seller-sess') {
          return {
            session_id: sessionId,
            user_id: otherSellerId,
            role: USER_ROLES.SELLER,
            admin_scopes: [],
            email_verified: true,
            mobile_verified: false,
            account_status: ACCOUNT_STATUS.ACTIVE,
            revoked_at: null,
            expires_at: new Date(Date.now() + 60_000).toISOString(),
            seller_verification_state: VERIFICATION_STATES.APPROVED,
          };
        }
        return null;
      },
    };
  }

  it('omits MASKED price and contact data from search responses and returns guestPrompt to Guests', async () => {
    const fakeSearchRepo = {
      async searchActiveListings() {
        return {
          totalCount: 1,
          firstImageByListing: new Map(),
          rows: [
            {
              listing_id: '33333333-3333-4333-8333-333333333310',
              seller_id: sellerId,
              seller_name: 'Riya Florals',
              seller_headline: 'Fresh गुलाब hampers',
              seller_availability_status: 'AVAILABLE',
              type: LISTING_TYPES.PRODUCT,
              category_id: '11111111-1111-4111-8111-111111111102',
              category_slug: 'gift-hampers',
              category_name_en: 'Gift Hampers',
              category_name_hi: 'गिफ्ट हैम्पर्स',
              title: 'Rose & Gulab Festive Gift Box',
              tags: ['gulab', 'festive'],
              city: 'Jaipur',
              state: 'Rajasthan',
              corporate_bulk_available: true,
              fssai_number: null,
              status: LISTING_STATUS.ACTIVE,
              price_mode: PRICE_MODES.MASKED,
              price_min: '4999.00',
              price_max: '8999.00',
              price_unit: PRICE_UNITS.PER_PIECE,
              contact_phone: '+919876500000',
              contact_email: 'hidden-seller@example.com',
              updated_at: new Date().toISOString(),
            },
          ],
        };
      },
    };

    const app = await buildApp({
      env: createFakeEnv(),
      identityRepo: createFakeIdentityRepo(),
      searchRepo: fakeSearchRepo,
    });

    const guestRes = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=gulab',
    });
    expect(guestRes.statusCode).toBe(200);
    const body = guestRes.json();
    expect(body.isGuest).toBe(true);
    expect(body.guestPrompt).toBe('Log in to view profile');
    expect(body.items[0].priceDisplay).toBe('Price on Request');
    expect(body.items[0].verifiedBadgeText).toBe(VERIFIED_BADGE_TEXT);
    expect(body.items[0].disclaimer).toBe(DISCLAIMERS.NON_TRANSACTIONAL);
    expect('priceMin' in body.items[0]).toBe(false);
    expect('priceMax' in body.items[0]).toBe(false);
    expect(guestRes.body).not.toContain('4999');
    expect(guestRes.body).not.toContain('8999');
    expect(guestRes.body).not.toContain('hidden-seller@example.com');
    expect(guestRes.body).not.toContain('+919876500000');

    await app.close();
  });

  it('enforces GATED contact withholding, verified-Buyer checks, and channel selection (FR-PRIV-05..07)', async () => {
    let currentVisibility = CONTACT_VISIBILITY.GATED;
    let selectedChannels = [CONTACT_CHANNELS.WHATSAPP];

    const fakeInquiryRepo = {
      rawDb: {},
      async transaction(fn) {
        return fn({});
      },
      async findSellerWithUser() {
        return {
          seller_id: sellerId,
          account_status: ACCOUNT_STATUS.ACTIVE,
          verification_state: VERIFICATION_STATES.APPROVED,
          contact_visibility: currentVisibility,
          contact_phone: '+919811112222',
          contact_email: 'seller-private@example.com',
          contact_whatsapp: '+919811113333',
          selected_contact_channels: selectedChannels,
        };
      },
      async findLatestAcceptedRevealForBuyer() {
        return null;
      },
    };

    const app = await buildApp({
      env: createFakeEnv(),
      identityRepo: createFakeIdentityRepo(),
      inquiryRepo: fakeInquiryRepo,
      auditLogger: { async log() {} },
    });

    const buyerToken = await app.jwt.sign({
      sub: buyerId,
      sid: 'verified-buyer-sess',
      role: USER_ROLES.BUYER,
    });
    const unverifiedToken = await app.jwt.sign({
      sub: unverifiedBuyerId,
      sid: 'unverified-buyer-sess',
      role: USER_ROLES.BUYER,
    });
    const otherSellerToken = await app.jwt.sign({
      sub: otherSellerId,
      sid: 'other-seller-sess',
      role: USER_ROLES.SELLER,
    });

    // Guest denied (401)
    const guestContact = await app.inject({
      method: 'GET',
      url: `/api/v1/inquiries/sellers/${sellerId}/contact`,
    });
    expect(guestContact.statusCode).toBe(401);

    // Other Seller denied (403)
    const sellerContact = await app.inject({
      method: 'GET',
      url: `/api/v1/inquiries/sellers/${sellerId}/contact`,
      headers: { authorization: `Bearer ${otherSellerToken}` },
    });
    expect(sellerContact.statusCode).toBe(403);

    // Unverified Buyer denied (403 BUYER_NOT_VERIFIED)
    const unverifiedContact = await app.inject({
      method: 'GET',
      url: `/api/v1/inquiries/sellers/${sellerId}/contact`,
      headers: { authorization: `Bearer ${unverifiedToken}` },
    });
    expect(unverifiedContact.statusCode).toBe(403);
    expect(unverifiedContact.json().error).toBe('BUYER_NOT_VERIFIED');

    // GATED mode: verified Buyer without accepted inquiry gets ZERO contact fields
    const gatedContact = await app.inject({
      method: 'GET',
      url: `/api/v1/inquiries/sellers/${sellerId}/contact`,
      headers: { authorization: `Bearer ${buyerToken}` },
    });
    expect(gatedContact.statusCode).toBe(200);
    expect(gatedContact.json().contactRevealed).toBe(false);
    expect('contacts' in gatedContact.json()).toBe(false);
    expect(gatedContact.body).not.toContain('9811112222');
    expect(gatedContact.body).not.toContain('seller-private@example.com');
    expect(gatedContact.body).not.toContain('9811113333');

    // PUBLIC_TO_LOGGED_IN: ONLY selected channel (WHATSAPP) returned; unselected phone/email never sent (FR-PRIV-07)
    currentVisibility = CONTACT_VISIBILITY.PUBLIC_TO_LOGGED_IN;
    selectedChannels = [CONTACT_CHANNELS.WHATSAPP];
    const publicContact = await app.inject({
      method: 'GET',
      url: `/api/v1/inquiries/sellers/${sellerId}/contact`,
      headers: { authorization: `Bearer ${buyerToken}` },
    });
    expect(publicContact.statusCode).toBe(200);
    expect(publicContact.json().contactRevealed).toBe(true);
    expect(publicContact.json().contacts).toEqual({ whatsapp: '+919811113333' });
    expect(publicContact.body).not.toContain('9811112222');
    expect(publicContact.body).not.toContain('seller-private@example.com');

    await app.close();
  });
});
