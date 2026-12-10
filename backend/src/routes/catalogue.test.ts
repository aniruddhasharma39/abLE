import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import { signAccessToken } from '../auth/tokens.js';
import { createMemoryStorageAdapter } from '../storage/adapter.js';
import { MAX_ACTIVE_LISTINGS_PER_SELLER } from './catalogue.js';

const JWT_SECRET = 'test-jwt-secret-key-123456';
const CAT_FOOD = '11111111-1111-4111-8111-111111111111';
const CAT_SINGING = '22222222-2222-4222-8222-222222222222';
const IMG_1 = '33333333-3333-4333-8333-333333333333';

describe('Phase 4 Catalogue Routes (FR-CAT-01..11, FR-PRIV-01..04)', () => {
  function makeMockPool(opts: {
    verificationState?: string;
    activeCount?: number;
    listingStatus?: string;
    priceMode?: 'PUBLIC_FIXED' | 'STARTING_FROM_RANGE' | 'MASKED';
    fssai?: string | null;
    catName?: string;
  }) {
    return {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
          return {
            rows: [
              {
                account_status: 'ACTIVE',
                role: 'SELLER',
                verification_state: opts.verificationState ?? 'APPROVED',
              },
            ],
          };
        }
        if (sql.includes('SELECT type, name_en, active FROM categories')) {
          const isService = opts.catName === 'Singing';
          return {
            rows: [{ type: isService ? 'SERVICE' : 'PRODUCT', name_en: opts.catName ?? 'Food Products', active: true }],
          };
        }
        if (sql.includes('FROM media_assets') && sql.includes('ANY($2::uuid[])')) {
          return { rows: [{ media_id: IMG_1, alt_text: 'Sample product photo' }] };
        }
        if (sql.includes('SELECT verification_state FROM seller_profiles')) {
          return { rows: [{ verification_state: opts.verificationState ?? 'APPROVED' }] };
        }
        if (sql.includes("COUNT(*)::text AS count FROM listings WHERE seller_id = $1 AND status = 'ACTIVE'")) {
          return { rows: [{ count: String(opts.activeCount ?? 0) }] };
        }
        if (sql.includes('SELECT status FROM listings WHERE listing_id = $1')) {
          return { rows: [{ status: opts.listingStatus ?? 'ACTIVE' }] };
        }
        if (sql.includes('FROM listings l') && sql.includes('WHERE l.listing_id = $1')) {
          return {
            rows: [
              {
                listing_id: 'listing-1',
                seller_id: 'seller-1',
                seller_name: 'Meera',
                seller_slug: 'meera-blue-pottery',
                verification_state: opts.verificationState ?? 'APPROVED',
                type: 'PRODUCT',
                category_id: CAT_FOOD,
                category_name_en: opts.catName ?? 'Food Products',
                category_name_hi: 'खाद्य उत्पाद',
                title: 'Almond Chocolates',
                description: 'Artisanal dark chocolate.',
                tags: ['chocolates'],
                status: opts.listingStatus ?? 'ACTIVE',
                price_mode: opts.priceMode ?? 'MASKED',
                price_min: '4999.00',
                price_max: '8999.00',
                price_unit: 'PER_KG',
                moq: 2,
                lead_time_days: 3,
                shipping_scope: 'PAN_INDIA',
                corporate_bulk_available: true,
                customization_available: false,
                bulk_capacity_per_month: 50,
                fssai_number: opts.fssai ?? '21524001001234',
                travel_radius_km: null,
                online_only: false,
                event_types: [],
                availability_window: null,
                group_size_range: null,
                duration_range: null,
                sample_links: [],
                city: 'Jaipur',
                state: 'Rajasthan',
              },
            ],
          };
        }
        if (sql.includes('FROM listing_images li')) {
          return { rows: [{ media_id: IMG_1, alt_text: 'Chocolates box' }] };
        }
        if (sql.includes('UPDATE listings') && sql.includes('RETURNING listing_id')) {
          return { rows: [{ listing_id: 'listing-1' }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
  }

  it('defaults priceMode to MASKED, enforces range min < max, and validates 14-digit FSSAI', async () => {
    const token = signAccessToken({ sub: 'seller-1', role: 'SELLER_APPROVED' }, JWT_SECRET);
    const app = createApp({ pool: makeMockPool({}), storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    // Default MASKED when omitted
    const maskedRes = await request(app)
      .post('/api/seller/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'PRODUCT',
        categoryId: CAT_FOOD,
        title: 'Jaggery Truffles',
        description: 'Handmade jaggery dark truffles.',
        imageIds: [IMG_1],
        city: 'Jaipur',
        state: 'Rajasthan',
      });
    expect(maskedRes.status).toBe(201);
    expect(maskedRes.body.priceMode).toBe('MASKED');

    // Range max <= min rejected
    const badRange = await request(app)
      .post('/api/seller/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'PRODUCT',
        categoryId: CAT_FOOD,
        title: 'Jaggery Truffles',
        description: 'Handmade jaggery dark truffles.',
        priceMode: 'STARTING_FROM_RANGE',
        priceMin: 500,
        priceMax: 300,
        priceUnit: 'PER_KG',
        imageIds: [IMG_1],
        city: 'Jaipur',
        state: 'Rajasthan',
      });
    expect(badRange.status).toBe(400);
    expect(badRange.body.error.code).toBe('INVALID_PRICE');

    // 13-digit FSSAI rejected
    const badFssai = await request(app)
      .post('/api/seller/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'PRODUCT',
        categoryId: CAT_FOOD,
        title: 'Jaggery Truffles',
        description: 'Handmade jaggery dark truffles.',
        fssaiNumber: '1234567890123',
        imageIds: [IMG_1],
        city: 'Jaipur',
        state: 'Rajasthan',
      });
    expect(badFssai.status).toBe(400);
    expect(badFssai.body.error.code).toBe('INVALID_FSSAI');
  });

  it('blocks Service creation without sample link and enforces 100-active limit & Approved state', async () => {
    const token = signAccessToken({ sub: 'seller-1', role: 'SELLER_APPROVED' }, JWT_SECRET);

    const svcApp = createApp({
      pool: makeMockPool({ catName: 'Singing' }),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const noSample = await request(svcApp)
      .post('/api/seller/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'SERVICE',
        categoryId: CAT_SINGING,
        title: 'Classical Vocal Recital',
        description: 'Live classical vocal concert.',
        imageIds: [IMG_1],
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        sampleLinks: [],
      });
    expect(noSample.status).toBe(400);
    expect(noSample.body.error.code).toBe('SAMPLE_LINK_REQUIRED');

    const pendingApp = createApp({
      pool: makeMockPool({ verificationState: 'PENDING_VERIFICATION' }),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const pendingAct = await request(pendingApp)
      .post('/api/seller/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'PRODUCT',
        categoryId: CAT_FOOD,
        title: 'Jaggery Truffles',
        description: 'Handmade jaggery dark truffles.',
        imageIds: [IMG_1],
        city: 'Jaipur',
        state: 'Rajasthan',
        activate: true,
      });
    expect(pendingAct.status).toBe(403);

    const fullApp = createApp({
      pool: makeMockPool({ activeCount: MAX_ACTIVE_LISTINGS_PER_SELLER }),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const overLimit = await request(fullApp)
      .post('/api/seller/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'PRODUCT',
        categoryId: CAT_FOOD,
        title: 'Jaggery Truffles',
        description: 'Handmade jaggery dark truffles.',
        imageIds: [IMG_1],
        city: 'Jaipur',
        state: 'Rajasthan',
        activate: true,
      });
    expect(overLimit.status).toBe(400);
    expect(overLimit.body.error.code).toBe('MAX_ACTIVE_LISTINGS');
  });

  it('hides PAUSED listings from public view and never leaks MASKED price or FSSAI verified claims', async () => {
    const pausedApp = createApp({
      pool: makeMockPool({ listingStatus: 'PAUSED' }),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const pausedRes = await request(pausedApp).get('/api/listings/listing-1');
    expect(pausedRes.status).toBe(404);

    const activeMaskedApp = createApp({
      pool: makeMockPool({ listingStatus: 'ACTIVE', priceMode: 'MASKED', fssai: '21524001001234' }),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const buyerToken = signAccessToken({ sub: 'buyer-1', role: 'BUYER' }, JWT_SECRET);
    const buyerRes = await request(activeMaskedApp)
      .get('/api/listings/listing-1')
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(buyerRes.status).toBe(200);
    expect(buyerRes.body.priceLabel).toBe('Price on Request');
    expect(JSON.stringify(buyerRes.body)).not.toContain('4999');
    expect(JSON.stringify(buyerRes.body)).not.toContain('8999');
    expect(buyerRes.body.fssaiDisplay).toBe('Seller-declared FSSAI no.: 21524001001234');
    expect(buyerRes.body.fssaiDisplay.toLowerCase()).not.toContain('verified');
  });

  it('allows Admin to add categories and restore soft-deleted listings within 30 days', async () => {
    const adminToken = signAccessToken({ sub: 'admin-1', role: 'ADMIN', mfaVerified: true }, JWT_SECRET);
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
          return { rows: [{ account_status: 'ACTIVE', role: 'ADMIN', verification_state: null }] };
        }
        if (sql.includes('UPDATE listings') && sql.includes('RETURNING listing_id')) {
          return { rows: [{ listing_id: 'listing-1' }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    const catRes = await request(app)
      .post('/api/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ type: 'PRODUCT', nameEn: 'Candles', nameHi: 'मोमबत्ती' });
    expect(catRes.status).toBe(201);
    expect(catRes.body.nameEn).toBe('Candles');

    const restoreRes = await request(app)
      .post('/api/admin/listings/listing-1/restore')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.status).toBe('PAUSED');
  });
});
