import { describe, expect, it } from 'vitest';
import {
  canSee,
  NON_TRANSACTIONAL_DISCLAIMER,
  toPublicListingDto,
  type ContactVisibility,
  type PriceMode,
  type RawListingRow,
  type ViewerRole,
} from './engine.js';

describe('Phase 4 Privacy Engine (FR-PRIV-01..06, FR-PRIV-11)', () => {
  const viewers: ViewerRole[] = ['GUEST', 'BUYER', 'SELLER_OWNER', 'SELLER_OTHER', 'ADMIN'];
  const priceModes: PriceMode[] = ['PUBLIC_FIXED', 'STARTING_FROM_RANGE', 'MASKED'];
  const contactModes: ContactVisibility[] = ['PUBLIC_TO_LOGGED_IN', 'GATED'];

  it('enforces canSee across every viewer × price mode combination', () => {
    for (const viewer of viewers) {
      for (const priceMode of priceModes) {
        expect(canSee(viewer, 'price_display', { priceMode })).toBe(true);
        const numeric = canSee(viewer, 'price_numeric', { priceMode });
        if (priceMode === 'MASKED') {
          expect(numeric).toBe(viewer === 'SELLER_OWNER' || viewer === 'ADMIN');
        } else {
          expect(numeric).toBe(true);
        }
      }
    }
  });

  it('enforces canSee across every viewer × contact mode × inquiryAccepted combination', () => {
    for (const viewer of viewers) {
      for (const contactVisibility of contactModes) {
        for (const inquiryAccepted of [false, true]) {
          const allowed = canSee(viewer, 'contact_fields', { contactVisibility, inquiryAccepted });
          if (viewer === 'SELLER_OWNER' || viewer === 'ADMIN') {
            expect(allowed).toBe(true);
          } else if (viewer === 'GUEST' || viewer === 'SELLER_OTHER') {
            expect(allowed).toBe(false);
          } else {
            expect(allowed).toBe(contactVisibility === 'PUBLIC_TO_LOGGED_IN' || inquiryAccepted);
          }
        }
      }
    }
  });

  it('physically omits numeric price fields from DTO when MASKED and includes FR-BND-03 disclaimer', () => {
    const raw: RawListingRow = {
      listing_id: 'l-1',
      seller_id: 's-1',
      seller_name: 'Kavita',
      seller_slug: 'kavita-accessible-design',
      type: 'PRODUCT',
      category_id: 'c-1',
      category_name_en: 'Food Products',
      category_name_hi: 'खाद्य उत्पाद',
      title: 'Organic Banana Chips',
      description: 'Freshly prepared banana chips.',
      tags: ['snacks'],
      status: 'ACTIVE',
      price_mode: 'MASKED',
      price_min: '98765.43',
      price_max: '123456.78',
      price_unit: 'PER_KG',
      moq: 2,
      lead_time_days: 3,
      shipping_scope: 'PAN_INDIA',
      corporate_bulk_available: false,
      customization_available: false,
      bulk_capacity_per_month: null,
      fssai_number: null,
      travel_radius_km: null,
      online_only: false,
      event_types: [],
      availability_window: null,
      group_size_range: null,
      duration_range: null,
      sample_links: [],
      city: 'Kochi',
      state: 'Kerala',
      images: [{ mediaId: 'm-1', url: '/api/media/m-1', altText: 'Banana chips pack' }],
    };

    for (const viewer of ['GUEST', 'BUYER', 'SELLER_OTHER'] as ViewerRole[]) {
      const dto = toPublicListingDto(raw, viewer);
      expect(dto.priceLabel).toBe('Price on Request');
      expect('priceMin' in dto).toBe(false);
      expect('priceMax' in dto).toBe(false);
      expect('priceUnit' in dto).toBe(false);
      expect(dto.disclaimer).toBe(NON_TRANSACTIONAL_DISCLAIMER);
      const serialized = JSON.stringify(dto);
      expect(serialized).not.toContain('98765');
      expect(serialized).not.toContain('123456');
    }

    const buyerDto = toPublicListingDto(raw, 'BUYER');
    expect(buyerDto.fssaiDisplay).toBe('FSSAI number not provided');
    expect(buyerDto.fssaiDisplay?.toLowerCase()).not.toContain('verified');
  });
});
