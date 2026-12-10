import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import { signAccessToken } from '../auth/tokens.js';
import { encryptUdid } from '../udid/crypto.js';
import { createMemoryStorageAdapter } from '../storage/adapter.js';
import {
  detectPortfolioImageMime,
  stripImageMetadata,
  stripJpegMetadata,
  stripPngMetadata,
} from './image.js';
import { checkEmbedAccessibility, parseAndValidateEmbedUrl } from './embeds.js';
import { devContentScreener } from '../moderation/screen.js';

const JWT_SECRET = 'test-jwt-secret-key-123456';

describe('Phase 3 Media, Embeds & Moderation (FR-PROF-01..09, IF-MED-01..07)', () => {
  it('strips EXIF/GPS APP1 segments from JPEG buffers (IF-MED-07)', () => {
    const soi = Buffer.from([0xff, 0xd8]);
    const gpsPayload = Buffer.from('Exif\0\0GPSLatitude=26.9124N');
    const app1Header = Buffer.alloc(4);
    app1Header.writeUInt16BE(0xffe1, 0);
    app1Header.writeUInt16BE(gpsPayload.length + 2, 2);
    const sof0 = Buffer.from([0xff, 0xc0, 0x00, 0x05, 0x08, 0x00, 0x10]);
    const eoi = Buffer.from([0xff, 0xd9]);

    const jpegWithGps = Buffer.concat([soi, app1Header, gpsPayload, sof0, eoi]);
    expect(detectPortfolioImageMime(jpegWithGps)).toBe('image/jpeg');

    const stripped = stripJpegMetadata(jpegWithGps);
    expect(stripped.toString('latin1')).not.toContain('GPSLatitude');
    expect(stripped.toString('latin1')).not.toContain('Exif');
    expect(detectPortfolioImageMime(stripped)).toBe('image/jpeg');
    expect(stripped.includes(sof0)).toBe(true);
  });

  it('strips eXIf and tEXt chunks from PNG buffers', () => {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const makeChunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const crc = Buffer.alloc(4);
      return Buffer.concat([len, Buffer.from(type, 'ascii'), data, crc]);
    };
    const ihdr = makeChunk('IHDR', Buffer.alloc(13));
    const exif = makeChunk('eXIf', Buffer.from('GPS_SECRET'));
    const iend = makeChunk('IEND', Buffer.alloc(0));
    const png = Buffer.concat([sig, ihdr, exif, iend]);

    expect(detectPortfolioImageMime(png)).toBe('image/png');
    const stripped = stripPngMetadata(png);
    expect(stripped.toString('latin1')).not.toContain('GPS_SECRET');
    expect(stripped.toString('latin1')).toContain('IHDR');
    expect(stripped.toString('latin1')).toContain('IEND');
    expect(stripImageMetadata(png, 'image/png').equals(stripped)).toBe(true);
  });

  it('enforces embed host allow-list, privacy URLs, and transcript warning (FR-PROF-04/05, IF-MED-02..04)', () => {
    const yt = parseAndValidateEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(yt.ok).toBe(true);
    if (yt.ok) {
      expect(yt.value.host).toBe('YOUTUBE');
      expect(yt.value.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
    }

    const vimeo = parseAndValidateEmbedUrl('https://vimeo.com/123456789');
    expect(vimeo.ok).toBe(true);
    if (vimeo.ok) {
      expect(vimeo.value.embedUrl).toBe('https://player.vimeo.com/video/123456789?dnt=1');
    }

    const bad = parseAndValidateEmbedUrl('https://evil.example.com/video.mp4');
    expect(bad.ok).toBe(false);

    expect(checkEmbedAccessibility('', '').warning).toBeTruthy();
    expect(checkEmbedAccessibility('https://example.com/tr', '').warning).toBeUndefined();
  });

  it('flags prohibited content edits for moderation hold (FR-PROF-07)', async () => {
    const clean = await devContentScreener.screenTextFields({ bio: 'Handcrafted blue pottery studio in Jaipur.' });
    expect(clean.flagged).toBe(false);

    const flagged = await devContentScreener.screenTextFields({ bio: 'Pay via upi://merchant@bank now!' });
    expect(flagged.flagged).toBe(true);
  });
});

describe('Phase 3 Profile Visibility, Privacy, Redirects & Publish Rules', () => {
  function createProfileMockPool(opts: {
    verificationState: string;
    publishedAt?: string | null;
    contactVisibility?: 'GATED' | 'PUBLIC_TO_LOGGED_IN';
    redirectSlug?: string | null;
    galleryCount?: number;
    missingAlt?: boolean;
  }) {
    const galleryRows = Array.from({ length: opts.galleryCount ?? 3 }, (_, i) => ({
      media_id: `media-${i + 1}`,
      kind: 'GALLERY',
      alt_text: opts.missingAlt && i === 0 ? '' : `Sample ${i + 1}`,
      sort_order: i,
    }));

    return {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
          const uid = params?.[0];
          const role = uid === 'buyer-1' ? 'BUYER' : uid === 'admin-1' ? 'ADMIN' : 'SELLER';
          return { rows: [{ account_status: 'ACTIVE', role, verification_state: opts.verificationState }] };
        }
        if (sql.includes('FROM slug_redirects')) {
          return { rows: opts.redirectSlug ? [{ new_slug: opts.redirectSlug }] : [] };
        }
        if (sql.includes('FROM seller_profiles sp') && sql.includes('WHERE sp.slug = $1')) {
          if (opts.redirectSlug) return { rows: [] };
          return {
            rows: [
              {
                seller_id: 'seller-1',
                display_name: 'Meera Kumari',
                verification_state: opts.verificationState,
                slug: 'meera-pottery',
                headline: 'Blue Pottery Artisan',
                bio: 'Private full bio text.',
                specialization_tags: ['Pottery'],
                city: 'Jaipur',
                state: 'Rajasthan',
                years_experience: 10,
                availability_status: 'AVAILABLE',
                cover_image_id: null,
                photo_id: null,
                contact_visibility: opts.contactVisibility ?? 'GATED',
                contact_phone_enc: encryptUdid('+919800000001'),
                contact_email_enc: encryptUdid('meera@example.com'),
                contact_whatsapp_enc: null,
                managed_by_flag: false,
                manager_name: null,
                manager_relation: null,
                manager_disclosed_publicly: false,
                published_at: opts.publishedAt === undefined ? '2026-12-09T10:00:00Z' : opts.publishedAt,
              },
            ],
          };
        }
        if (sql.includes('FROM media_assets')) {
          return { rows: galleryRows };
        }
        if (sql.includes('FROM profile_embeds')) {
          return { rows: [] };
        }
        if (sql.includes('SELECT verification_state, slug, headline')) {
          return {
            rows: [
              {
                verification_state: opts.verificationState,
                slug: 'meera-pottery',
                headline: 'Blue Pottery',
                bio: 'Bio text',
                specialization_tags: ['Pottery'],
                cover_image_id: null,
                photo_id: null,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
  }

  it('returns 404 for non-APPROVED profiles to non-owners', async () => {
    for (const state of ['DRAFT', 'PENDING_VERIFICATION', 'REJECTED', 'UDID_EXPIRED']) {
      const app = createApp({
        pool: createProfileMockPool({ verificationState: state }),
        storage: createMemoryStorageAdapter(),
        jwtSecret: JWT_SECRET,
      });
      const res = await request(app).get('/api/s/meera-pottery');
      expect(res.status).toBe(404);
    }
  });

  it('returns HTTP 301 for old redirected slug (FR-PROF-08)', async () => {
    const app = createApp({
      pool: createProfileMockPool({ verificationState: 'APPROVED', redirectSlug: 'meera-new-slug' }),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const res = await request(app).get('/api/s/meera-old-slug');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/api/s/meera-new-slug');
  });

  it('returns limited card to Guest and full profile without UDID or gated contact to Buyer', async () => {
    const pool = createProfileMockPool({ verificationState: 'APPROVED', contactVisibility: 'GATED' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const buyerToken = signAccessToken({ sub: 'buyer-1', role: 'BUYER' }, JWT_SECRET);

    const guestRes = await request(app).get('/api/s/meera-pottery');
    expect(guestRes.status).toBe(200);
    expect(guestRes.body.isLimitedCard).toBe(true);
    expect(guestRes.body.bio).toBeUndefined();
    expect(JSON.stringify(guestRes.body).toLowerCase()).not.toContain('udid');
    expect(JSON.stringify(guestRes.body)).not.toContain('+919800000001');

    const buyerRes = await request(app)
      .get('/api/s/meera-pottery')
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(buyerRes.status).toBe(200);
    expect(buyerRes.body.isLimitedCard).toBe(false);
    expect(buyerRes.body.bio).toBe('Private full bio text.');
    expect(buyerRes.body.canViewContact).toBe(false);
    expect(JSON.stringify(buyerRes.body).toLowerCase()).not.toContain('udid');
    expect(JSON.stringify(buyerRes.body)).not.toContain('+919800000001');

    const gatedContact = await request(app)
      .get('/api/s/meera-pottery/contact')
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(gatedContact.status).toBe(403);
    expect(gatedContact.headers['x-robots-tag']).toBe('noindex, nofollow');
  });

  it('reveals contact on authenticated noindex endpoint when PUBLIC_TO_LOGGED_IN', async () => {
    const pool = createProfileMockPool({
      verificationState: 'APPROVED',
      contactVisibility: 'PUBLIC_TO_LOGGED_IN',
    });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const buyerToken = signAccessToken({ sub: 'buyer-1', role: 'BUYER' }, JWT_SECRET);

    const res = await request(app)
      .get('/api/s/meera-pottery/contact')
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(res.status).toBe(200);
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(res.body.phone).toBe('+919800000001');
  });

  it('blocks publish when image alt text is missing (FR-PROF-03)', async () => {
    const pool = createProfileMockPool({
      verificationState: 'APPROVED',
      missingAlt: true,
    });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const sellerToken = signAccessToken({ sub: 'seller-1', role: 'SELLER_APPROVED' }, JWT_SECRET);

    const res = await request(app)
      .post('/api/seller/profile/publish')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ALT_TEXT_REQUIRED');
  });
});
