import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_STATUS,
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
import {
  toPublicListingDto,
  toSellerListingDto,
} from '../src/modules/profile-catalogue/service.js';

describe('Phase 1c ADR-003 DTO & Schema Contract Tests (FR-PRIV-03, FR-BND-03, SA-02)', () => {
  it('omits stored price values completely from both public and seller DTOs when MASKED', () => {
    const row = {
      listing_id: '33333333-3333-4333-8333-333333333301',
      seller_id: '44444444-4444-4444-8444-444444444401',
      seller_name: 'Asha Craft Studio',
      seller_verification_state: VERIFICATION_STATES.APPROVED,
      type: LISTING_TYPES.PRODUCT,
      category_id: '11111111-1111-4111-8111-111111111101',
      category_slug: 'chocolates',
      category_name_en: 'Chocolates',
      category_name_hi: 'चॉकलेट',
      title: 'Festive Belgian Dark Chocolate Box',
      description: 'Handcrafted dark chocolate box.',
      tags: ['festive'],
      status: LISTING_STATUS.ACTIVE,
      price_mode: PRICE_MODES.MASKED,
      price_min: '14500.00',
      price_max: '25000.00',
      price_unit: PRICE_UNITS.PER_PIECE,
      moq: 10,
      lead_time_days: 5,
      shipping_scope: 'PAN_INDIA',
      corporate_bulk_available: true,
      customization_available: true,
      bulk_capacity_per_month: 200,
      fssai_number: null,
      travel_radius_km: null,
      online_only: false,
      event_types: [],
      availability_window: null,
      group_size_range: null,
      performance_duration_range: null,
      sample_links: [],
      city: 'Pune',
      state: 'Maharashtra',
      email: 'secret-seller@example.com',
      mobile: '+919898989898',
      udid_number_masked: 'MH0000000000001234',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const publicDto = toPublicListingDto(row, []);
    const publicJson = JSON.stringify(publicDto);
    expect('priceMin' in publicDto).toBe(false);
    expect('priceMax' in publicDto).toBe(false);
    expect('priceUnit' in publicDto).toBe(false);
    expect(publicDto.priceDisplay).toBe('Price on Request');
    expect(publicDto.disclaimer).toBe(DISCLAIMERS.NON_TRANSACTIONAL);
    expect(publicJson).not.toContain('14500');
    expect(publicJson).not.toContain('25000');
    expect(publicJson).not.toContain('secret-seller@example.com');
    expect(publicJson).not.toContain('+919898989898');
    expect(publicJson).not.toContain('MH0000000000001234');

    const sellerDto = toSellerListingDto(row, []);
    const sellerJson = JSON.stringify(sellerDto);
    expect(sellerDto.priceMin).toBeNull();
    expect(sellerDto.priceMax).toBeNull();
    expect(sellerJson).not.toContain('14500');
    expect(sellerJson).not.toContain('25000');
  });

  it('serializes HTTP public listing and profile responses cleanly without leaking MASKED price or contact/UDID', async () => {
    const sellerId = '44444444-4444-4444-8444-444444444402';
    const buyerId = '55555555-5555-4555-8555-555555555502';
    const listingId = '33333333-3333-4333-8333-333333333302';

    const maskedListingRow = {
      listing_id: listingId,
      seller_id: sellerId,
      seller_name: 'Rohan Percussionists',
      seller_verification_state: VERIFICATION_STATES.APPROVED,
      seller_account_status: ACCOUNT_STATUS.ACTIVE,
      seller_deleted_at: null,
      type: LISTING_TYPES.SERVICE,
      category_id: '22222222-2222-4222-8222-222222222204',
      category_slug: 'instrumental',
      category_name_en: 'Instrumental',
      category_name_hi: 'वाद्य संगीत',
      title: 'Classical Tabla Ensemble',
      description: 'Live concert accompaniment.',
      tags: ['tabla'],
      status: LISTING_STATUS.ACTIVE,
      price_mode: PRICE_MODES.MASKED,
      price_min: '18500.00',
      price_max: '29500.00',
      price_unit: PRICE_UNITS.PER_EVENT,
      moq: null,
      lead_time_days: null,
      shipping_scope: null,
      corporate_bulk_available: false,
      customization_available: false,
      bulk_capacity_per_month: null,
      fssai_number: null,
      travel_radius_km: 150,
      online_only: false,
      event_types: ['CORPORATE'],
      availability_window: 'Weekends',
      group_size_range: '2-4',
      performance_duration_range: '60 mins',
      sample_links: [{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Live clip' }],
      city: 'Jaipur',
      state: 'Rajasthan',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const fakeIdentityRepo = {
      async findActiveSessionById(sessionId) {
        if (sessionId === 'buyer-session-1') {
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
            seller_verification_state: null,
          };
        }
        return null;
      },
    };

    const fakeCatalogueRepo = {
      async transaction(fn) {
        return fn({});
      },
      async findListingRowById(_trx, id) {
        return id === listingId ? maskedListingRow : null;
      },
      async listImagesForListings() {
        return [];
      },
      async findSellerWithUser(_trx, id) {
        if (id !== sellerId) return null;
        return {
          seller_id: sellerId,
          slug: 'rohan-percussion',
          display_name: 'Rohan Percussionists',
          headline: 'Classical & fusion percussion',
          bio: 'Twelve years performing on stage.',
          specialization_tags: ['Tabla', 'Percussion'],
          city: 'Jaipur',
          state: 'Rajasthan',
          years_experience: 12,
          availability_status: 'AVAILABLE',
          verification_state: VERIFICATION_STATES.APPROVED,
          cover_image_id: null,
          photo_id: null,
          published_at: new Date().toISOString(),
          account_status: ACCOUNT_STATUS.ACTIVE,
          email: 'private-rohan@example.com',
          mobile: '+919900001111',
        };
      },
      async listSellerGallery() {
        return [];
      },
      async countActiveListingsForSeller() {
        return 1;
      },
      async listSellerListings() {
        return [maskedListingRow];
      },
    };

    const app = await buildApp({
      env: loadEnv({
        NODE_ENV: 'test',
        JWT_SECRET: 'test-jwt-secret-must-be-at-least-32-characters-long',
        COOKIE_SECRET: 'test-cookie-secret-must-be-at-least-32-characters',
      }),
      identityRepo: fakeIdentityRepo,
      catalogueRepo: fakeCatalogueRepo,
    });

    const buyerToken = await app.jwt.sign({
      sub: buyerId,
      sid: 'buyer-session-1',
      role: USER_ROLES.BUYER,
    });

    const listingRes = await app.inject({
      method: 'GET',
      url: `/api/v1/catalogue/listings/${listingId}`,
    });
    expect(listingRes.statusCode).toBe(200);
    const listingBody = listingRes.json();
    expect(listingBody.listing.priceMode).toBe(PRICE_MODES.MASKED);
    expect(listingBody.listing.priceDisplay).toBe('Price on Request');
    expect(listingBody.listing.disclaimer).toBe(DISCLAIMERS.NON_TRANSACTIONAL);
    expect(listingBody.listing.verifiedBadgeText).toBe(VERIFIED_BADGE_TEXT);
    expect('priceMin' in listingBody.listing).toBe(false);
    expect('priceMax' in listingBody.listing).toBe(false);
    expect(listingRes.body).not.toContain('18500');
    expect(listingRes.body).not.toContain('29500');

    const profileRes = await app.inject({
      method: 'GET',
      url: `/api/v1/catalogue/profiles/${sellerId}`,
      headers: {
        authorization: `Bearer ${buyerToken}`,
      },
    });
    expect(profileRes.statusCode).toBe(200);
    const profileBody = profileRes.json();
    expect(profileBody.profile.verifiedBadgeText).toBe(VERIFIED_BADGE_TEXT);
    expect(profileBody.profile.disclaimer).toBe(DISCLAIMERS.NON_TRANSACTIONAL);
    expect(profileRes.body).not.toContain('private-rohan@example.com');
    expect(profileRes.body).not.toContain('+919900001111');
    expect(profileRes.body).not.toContain('18500');

    await app.close();
  });
});
