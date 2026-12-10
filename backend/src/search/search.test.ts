import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import {
  buildSearchableText,
  expandSearchTerms,
  matchesWithTypoTolerance,
  transliterateDevanagariToLatin,
} from './transliteration.js';
import { createPostgresSearchService } from './service.js';
import { createSearchRouter } from '../routes/search.js';
import { NON_TRANSACTIONAL_DISCLAIMER } from '../privacy/engine.js';

describe('Phase 5 Search Transliteration, Typo Tolerance & Index Safety (FR-SRCH-01..08)', () => {
  it('transliterates Devanagari and expands bilingual terms (gulab <-> गुलाब, chocolate <-> चॉकलेट)', () => {
    expect(transliterateDevanagariToLatin('गुलाब')).toBe('gulab');
    const expandedGulab = expandSearchTerms('gulab');
    expect(expandedGulab).toContain('गुलाब');
    const expandedChoc = expandSearchTerms('चॉकलेट');
    expect(expandedChoc).toContain('chocolate');

    const indexedText = buildSearchableText(['Handmade गुलाब Candle', 'Jaipur']);
    expect(indexedText).toContain('gulab');
  });

  it('matches edit-distance-1 typos for terms >= 5 chars (choclate -> chocolate)', () => {
    expect(matchesWithTypoTolerance('choclate', 'Artisanal Roasted Almond Dark Chocolate')).toBe(true);
    expect(matchesWithTypoTolerance('pottry', 'Jaipur Blue Pottery Tea Set')).toBe(true);
    expect(matchesWithTypoTolerance('zzzzzz', 'Jaipur Blue Pottery Tea Set')).toBe(false);
  });

  it('enforces Active+Approved filter, excludes MASKED prices from price range by default, and strips masked values', async () => {
    const capturedSql: string[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        capturedSql.push(sql);
        if (sql.includes('SELECT COUNT(*)::text AS total')) {
          return { rows: [{ total: '1' }] };
        }
        if (sql.includes('FROM search_index si')) {
          return {
            rows: [
              {
                listing_id: 'l-1',
                seller_id: 's-1',
                type: 'PRODUCT',
                category_id: 'c-1',
                category_name_en: 'Gift Hampers',
                category_name_hi: 'उपहार हैम्पर',
                title: 'Braille Welcome Kit',
                tags: ['braille'],
                seller_name: 'Kavita',
                seller_slug: 'kavita-accessible-design',
                headline: 'Inclusive Stationery',
                city: 'Kochi',
                state: 'Kerala',
                availability_status: 'AVAILABLE',
                corporate_bulk_available: true,
                price_mode: 'MASKED',
                public_price_min: null,
                public_price_max: null,
                price_unit: null,
                first_image_id: null,
                first_image_alt: null,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const service = createPostgresSearchService(mockPool);
    const resDefaultRange = await service.search({
      minPrice: 100,
      maxPrice: 500,
      includeMasked: false,
      isGuest: true,
    });

    const whereQuery = capturedSql.find((q) => q.includes('SELECT COUNT(*)')) ?? '';
    expect(whereQuery).toContain("l.status = 'ACTIVE'");
    expect(whereQuery).toContain("sp.verification_state = 'APPROVED'");
    expect(whereQuery).toContain("si.price_mode <> 'MASKED'");
    expect(whereQuery).not.toContain("si.price_mode = 'MASKED' OR");

    expect(resDefaultRange.items[0]!.isLimitedCard).toBe(true);
    expect(resDefaultRange.items[0]!.priceLabel).toBe('Price on Request');
    expect('priceMin' in resDefaultRange.items[0]!).toBe(false);
    expect(JSON.stringify(resDefaultRange).toLowerCase()).not.toContain('udid');

    capturedSql.length = 0;
    await service.search({
      minPrice: 100,
      maxPrice: 500,
      includeMasked: true,
      isGuest: false,
    });
    const includeMaskedQuery = capturedSql.find((q) => q.includes('SELECT COUNT(*)')) ?? '';
    expect(includeMaskedQuery).toContain("si.price_mode = 'MASKED' OR");
  });

  it('enforces 60/min IP rate limit (HTTP 429 on 61st request) and serves SSR /search HTML', async () => {
    const mockService = {
      search: vi.fn(async (input) => ({
        items: [],
        totalCount: 0,
        page: 1,
        pageSize: 20,
        totalPages: 1,
        nearestEnabled: false,
        suggestions: {
          message: 'No exact matches found.',
          categories: [{ categoryId: 'c1', nameEn: 'Chocolates', nameHi: 'चॉकलेट', type: 'PRODUCT' }],
        },
        disclaimer: NON_TRANSACTIONAL_DISCLAIMER,
        ...(input.isGuest ? {} : {}),
      })),
      syncListing: vi.fn(),
      syncSeller: vi.fn(),
      rebuildAll: vi.fn(),
    };

    const app = express();
    app.use(createSearchRouter({ pool: {} as Pool, searchService: mockService }));

    const ssrRes = await request(app).get('/search?q=pottery');
    expect(ssrRes.status).toBe(200);
    expect(ssrRes.headers['content-type']).toContain('text/html');
    expect(ssrRes.text).toContain('Search Marketplace');
    expect(ssrRes.text).toContain(NON_TRANSACTIONAL_DISCLAIMER);

    // 1 already used for /search; 59 more succeed, 61st returns 429
    for (let i = 2; i <= 60; i++) {
      const okRes = await request(app).get('/api/search?q=pottery');
      expect(okRes.status).toBe(200);
    }
    const limited = await request(app).get('/api/search?q=pottery');
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeTruthy();
  });
});
