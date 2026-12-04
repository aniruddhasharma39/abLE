import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AVAILABILITY_STATUS,
  CONSENT_PURPOSES,
  DISCLAIMERS,
  LIMITS,
  LISTING_STATUS,
  LISTING_TYPES,
  MEDIA_KINDS,
  PRICE_MODES,
  PRICE_UNITS,
  VERIFICATION_STATES,
} from '@divyang/shared';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { seed as seedCategories } from '../seeds/001_categories.js';
import { createConsoleEmailProvider } from '../src/providers/email/index.js';
import { createConsoleSmsProvider } from '../src/providers/sms/index.js';
import { createLocalStorageProvider } from '../src/providers/storage/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_DB_URL =
  process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:5432/able_test';

async function ensureTestDatabase() {
  const target = new URL(TEST_DB_URL);
  const dbName = target.pathname.replace(/^\//, '');
  const adminUrl = new URL(target.toString());
  adminUrl.pathname = '/postgres';

  const client = new pg.Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (res.rowCount === 0) {
      await client.query(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await client.end();
  }
}

function buildImageMultipart({ fields, file }) {
  const boundary = `----ableImg${Math.random().toString(16).slice(2)}`;
  const chunks = [];
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.filename}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`,
      ),
    );
    chunks.push(file.buffer);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('Live PostgreSQL 18 Phase 1c profile-catalogue integration', () => {
  let db;
  let app;
  let tempRoot;
  let smsSink;
  let emailSink;

  beforeAll(async () => {
    await ensureTestDatabase();
    db = knex({
      client: 'pg',
      connection: TEST_DB_URL,
      migrations: {
        directory: path.resolve(__dirname, '../migrations'),
      },
    });
    await db.migrate.latest();
  });

  beforeEach(async () => {
    await db.raw(
      'TRUNCATE TABLE listing_images, listings, media_assets, notifications, verification_flags, udid_verifications, sessions, otp_challenges, consent_records, seller_profiles, users RESTART IDENTITY CASCADE;',
    );
    await seedCategories(db);

    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'able-1c-'));
    smsSink = [];
    emailSink = [];
    const env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DB_URL,
      UDID_STORAGE_DIR: path.join(tempRoot, 'udid-private'),
      MEDIA_STORAGE_DIR: path.join(tempRoot, 'media-public'),
    });

    const storageProvider = createLocalStorageProvider({
      udidDir: env.UDID_STORAGE_DIR,
      mediaDir: env.MEDIA_STORAGE_DIR,
      signedUrlSecret: env.UDID_SIGNED_URL_SECRET,
      ttlSeconds: env.UDID_SIGNED_URL_TTL_SECONDS,
    });

    app = await buildApp({
      db,
      env,
      storageProvider,
      smsProvider: createConsoleSmsProvider({ sink: smsSink }),
      emailProvider: createConsoleEmailProvider({ sink: emailSink }),
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (db) await db.destroy();
    if (tempRoot) await fs.rm(tempRoot, { recursive: true, force: true });
  });

  async function registerSellerAndBuyer() {
    const sellerReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/seller',
      payload: {
        displayName: 'Meera Handlooms',
        dateOfBirth: '1993-04-12',
        mobile: '+919876543210',
        password: 'StrongPassword1',
        city: 'Kochi',
        state: 'Kerala',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
          [CONSENT_PURPOSES.DISABILITY_VERIFICATION]: true,
        },
      },
    });
    expect(sellerReg.statusCode).toBe(201);
    const sellerRegBody = sellerReg.json();
    const sellerVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: sellerRegBody.verificationChallenge.challengeId,
        otp: smsSink.find((s) => s.to === '+919876543210').otp,
      },
    });
    expect(sellerVerify.statusCode).toBe(200);
    const sellerData = sellerVerify.json();

    const buyerReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'Individual Buyer',
        email: 'buyer1c@example.com',
        password: 'StrongPassword1',
        buyerType: 'INDIVIDUAL',
        city: 'Bengaluru',
        state: 'Karnataka',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });
    expect(buyerReg.statusCode).toBe(201);
    const buyerRegBody = buyerReg.json();
    const buyerVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: buyerRegBody.verificationChallenge.challengeId,
        otp: emailSink.find((e) => e.to === 'buyer1c@example.com').otp,
      },
    });
    expect(buyerVerify.statusCode).toBe(200);
    const buyerData = buyerVerify.json();

    return {
      sellerId: sellerData.user.userId,
      sellerToken: sellerData.accessToken,
      buyerId: buyerData.user.userId,
      buyerToken: buyerData.accessToken,
    };
  }

  async function uploadTestImage(token, kind, altText) {
    const mp = buildImageMultipart({
      fields: { kind, altText },
      file: {
        filename: 'sample.png',
        mimeType: 'image/png',
        buffer: Buffer.from('fake-png-content'),
      },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/media',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': mp.contentType,
      },
      payload: mp.body,
    });
    return res;
  }

  it('loads 6 Product + 7 Service seeded categories from PostgreSQL', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/catalogue/categories',
    });
    expect(res.statusCode).toBe(200);
    const { categories } = res.json();
    const products = categories.filter((c) => c.type === LISTING_TYPES.PRODUCT);
    const services = categories.filter((c) => c.type === LISTING_TYPES.SERVICE);
    expect(products).toHaveLength(6);
    expect(services).toHaveLength(7);
    expect(products.some((c) => c.slug === 'food-products')).toBe(true);
    expect(services.some((c) => c.slug === 'anchoring')).toBe(true);
  });

  it('enforces IF-MED-01 image-only uploads, required alt text, and gallery cap of 30', async () => {
    const { sellerToken } = await registerSellerAndBuyer();

    // Reject video upload per IF-MED-01.
    const videoMp = buildImageMultipart({
      fields: { kind: MEDIA_KINDS.PROFILE_GALLERY, altText: 'Performance video' },
      file: {
        filename: 'clip.mp4',
        mimeType: 'video/mp4',
        buffer: Buffer.from('not-allowed-video'),
      },
    });
    const videoRes = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/media',
      headers: {
        authorization: `Bearer ${sellerToken}`,
        'content-type': videoMp.contentType,
      },
      payload: videoMp.body,
    });
    expect(videoRes.statusCode).toBe(400);
    expect(videoRes.json().error).toBe('MEDIA_TYPE_NOT_ALLOWED');

    // Reject missing altText per FR-PROF-03 / FR-CAT-02.
    const noAltRes = await uploadTestImage(sellerToken, MEDIA_KINDS.LISTING_IMAGE, '   ');
    expect(noAltRes.statusCode).toBe(400);
    expect(noAltRes.json().error).toBe('ALT_TEXT_REQUIRED');

    // Upload valid listing image and fetch it publicly.
    const okRes = await uploadTestImage(
      sellerToken,
      MEDIA_KINDS.LISTING_IMAGE,
      'Handwoven Kerala cotton gift box',
    );
    expect(okRes.statusCode).toBe(201);
    const { media } = okRes.json();

    const fetchRes = await app.inject({
      method: 'GET',
      url: media.url,
    });
    expect(fetchRes.statusCode).toBe(200);
    expect(fetchRes.headers['content-type']).toContain('image/png');

    // Verify 30-image gallery cap (FR-PROF-03).
    for (let i = 0; i < LIMITS.GALLERY_IMAGES_MAX; i += 1) {
      const r = await uploadTestImage(
        sellerToken,
        MEDIA_KINDS.PROFILE_GALLERY,
        `Gallery item ${i + 1}`,
      );
      expect(r.statusCode).toBe(201);
    }
    const overCap = await uploadTestImage(sellerToken, MEDIA_KINDS.PROFILE_GALLERY, 'Image 31');
    expect(overCap.statusCode).toBe(400);
    expect(overCap.json().error).toBe('GALLERY_LIMIT_REACHED');
  });

  it('enforces FR-CAT-01 activation gate, FR-PROF-06 404 visibility, FSSAI disclosure, and price privacy modes', async () => {
    const { sellerId, sellerToken, buyerToken } = await registerSellerAndBuyer();

    const catRes = await app.inject({ method: 'GET', url: '/api/v1/catalogue/categories' });
    const categories = catRes.json().categories;
    const foodCat = categories.find((c) => c.slug === 'food-products');
    const craftCat = categories.find((c) => c.slug === 'art-and-craft');
    const singingCat = categories.find((c) => c.slug === 'singing');

    const imgRes = await uploadTestImage(
      sellerToken,
      MEDIA_KINDS.LISTING_IMAGE,
      'Homemade Millet Laddoo pack',
    );
    const imageId = imgRes.json().media.mediaId;

    // Unapproved Seller can edit profile and save DRAFT listing, with default priceMode === MASKED (FR-PRIV-04).
    const profileUpdate = await app.inject({
      method: 'PUT',
      url: '/api/v1/catalogue/profile/me',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        slug: 'meera-handlooms',
        headline: 'Artisan confections and handloom hampers',
        bio: 'Handcrafted in small batches in Kochi.',
        specializationTags: ['Millet Snacks', 'Handloom', 'millet snacks'],
        yearsExperience: 6,
        availabilityStatus: AVAILABILITY_STATUS.LIMITED,
      },
    });
    expect(profileUpdate.statusCode).toBe(200);
    expect(profileUpdate.json().profile.specializationTags).toEqual(['Millet Snacks', 'Handloom']);
    expect(profileUpdate.json().profile.published).toBe(false);

    // Unapproved Seller blocked from activating listing (FR-CAT-01).
    const deniedPublish = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/listings',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        type: LISTING_TYPES.PRODUCT,
        categoryId: foodCat.categoryId,
        title: 'Millet Energy Laddoo',
        description: 'Sugar-free roasted millet gift box.',
        fssaiNumber: '12345678901234',
        imageIds: [imageId],
        activate: true,
      },
    });
    expect(deniedPublish.statusCode).toBe(403);
    expect(deniedPublish.json().error).toBe('SELLER_NOT_APPROVED');

    // Verify audit log persisted LISTING_ACTIVATION_DENIED.
    const deniedAudit = await db('audit_logs')
      .where({ actor_id: sellerId, action: 'LISTING_ACTIVATION_DENIED' })
      .first();
    expect(deniedAudit).toBeTruthy();

    // Create as DRAFT with default MASKED price mode and FSSAI number.
    const draftCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/listings',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        type: LISTING_TYPES.PRODUCT,
        categoryId: foodCat.categoryId,
        title: 'Millet Energy Laddoo',
        description: 'Sugar-free roasted millet gift box.',
        fssaiNumber: '12345678901234',
        imageIds: [imageId],
      },
    });
    expect(draftCreate.statusCode).toBe(201);
    const createdListing = draftCreate.json().listing;
    expect(createdListing.status).toBe(LISTING_STATUS.DRAFT);
    expect(createdListing.priceMode).toBe(PRICE_MODES.MASKED);
    expect(createdListing.priceDisplay).toBe('Price on Request');
    expect(createdListing.fssaiDisplayLabel).toBe('Seller-declared FSSAI no.');

    // Buyer receives 404 for unapproved Seller profile (FR-PROF-06) and DRAFT listing.
    const buyerProfile404 = await app.inject({
      method: 'GET',
      url: `/api/v1/catalogue/profiles/${sellerId}`,
      headers: { authorization: `Bearer ${buyerToken}` },
    });
    expect(buyerProfile404.statusCode).toBe(404);

    // Approve Seller directly in DB to simulate Phase 1b Admin approval.
    await db('seller_profiles')
      .where({ seller_id: sellerId })
      .update({ verification_state: VERIFICATION_STATES.APPROVED, verified_at: db.fn.now() });

    // Still 404 to Buyer before 1 active listing OR 3 gallery images! (FR-PROF-06)
    const stillUnpublished = await app.inject({
      method: 'GET',
      url: `/api/v1/catalogue/profiles/${sellerId}`,
      headers: { authorization: `Bearer ${buyerToken}` },
    });
    expect(stillUnpublished.statusCode).toBe(404);

    // Activate listing -> now Seller profile meets FR-PROF-06 threshold.
    const publishRes = await app.inject({
      method: 'POST',
      url: `/api/v1/catalogue/listings/${createdListing.listingId}/status`,
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: { status: LISTING_STATUS.ACTIVE },
    });
    expect(publishRes.statusCode).toBe(200);
    expect(publishRes.json().listing.status).toBe(LISTING_STATUS.ACTIVE);

    // Buyer now views public profile & sees Seller-declared FSSAI and MASKED price + disclaimer.
    const liveProfile = await app.inject({
      method: 'GET',
      url: `/api/v1/catalogue/profiles/${sellerId}`,
      headers: { authorization: `Bearer ${buyerToken}` },
    });
    expect(liveProfile.statusCode).toBe(200);
    const profileJson = liveProfile.json().profile;
    expect(profileJson.disclaimer).toBe(DISCLAIMERS.NON_TRANSACTIONAL);
    expect(profileJson.listings).toHaveLength(1);
    expect('priceMin' in profileJson.listings[0]).toBe(false);

    // FSSAI rejected on non-Food-Products listing (FR-CAT-05).
    const badFssaiRes = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/listings',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        type: LISTING_TYPES.PRODUCT,
        categoryId: craftCat.categoryId,
        title: 'Painted Bamboo Lamp',
        description: 'Natural bamboo desk lamp.',
        fssaiNumber: '12345678901234',
      },
    });
    expect(badFssaiRes.statusCode).toBe(400);
    expect(badFssaiRes.json().error).toBe('FSSAI_NOT_APPLICABLE');

    // Range pricing rejects Y <= X (FR-PRIV-02).
    const badRange = await app.inject({
      method: 'PATCH',
      url: `/api/v1/catalogue/listings/${createdListing.listingId}`,
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        priceMode: PRICE_MODES.STARTING_FROM_RANGE,
        priceMin: 1200,
        priceMax: 1200,
        priceUnit: PRICE_UNITS.PER_KG,
      },
    });
    expect(badRange.statusCode).toBe(400);
    expect(badRange.json().error).toBe('INVALID_PRICE_RANGE');

    // Valid range succeeds and formats cleanly.
    const goodRange = await app.inject({
      method: 'PATCH',
      url: `/api/v1/catalogue/listings/${createdListing.listingId}`,
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        priceMode: PRICE_MODES.STARTING_FROM_RANGE,
        priceMin: 800,
        priceMax: 1500,
        priceUnit: PRICE_UNITS.PER_KG,
      },
    });
    expect(goodRange.statusCode).toBe(200);
    expect(goodRange.json().listing.priceDisplay).toContain('Starting from ₹800');

    // Service listing rejects unapproved host (FR-CAT-07).
    const badServiceLink = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/listings',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        type: LISTING_TYPES.SERVICE,
        categoryId: singingCat.categoryId,
        title: 'Classical Vocalist',
        description: 'Concert and corporate gala vocal performance.',
        onlineOnly: true,
        sampleLinks: [{ url: 'https://evil-host.example/audio.mp3', title: 'Bad' }],
      },
    });
    expect(badServiceLink.statusCode).toBe(400);
    expect(badServiceLink.json().error).toBe('EMBED_HOST_NOT_ALLOWED');

    // Pause then soft-delete listing (FR-CAT-08).
    const pauseRes = await app.inject({
      method: 'POST',
      url: `/api/v1/catalogue/listings/${createdListing.listingId}/status`,
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: { status: LISTING_STATUS.PAUSED },
    });
    expect(pauseRes.statusCode).toBe(200);
    expect(pauseRes.json().listing.status).toBe(LISTING_STATUS.PAUSED);

    const hiddenAfterPause = await app.inject({
      method: 'GET',
      url: `/api/v1/catalogue/listings/${createdListing.listingId}`,
    });
    expect(hiddenAfterPause.statusCode).toBe(404);

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/catalogue/listings/${createdListing.listingId}`,
      headers: { authorization: `Bearer ${sellerToken}` },
    });
    expect(delRes.statusCode).toBe(200);
    expect(delRes.json().status).toBe(LISTING_STATUS.REMOVED);

    const dbRow = await db('listings').where({ listing_id: createdListing.listingId }).first();
    expect(dbRow.status).toBe(LISTING_STATUS.REMOVED);
    expect(dbRow.deleted_at).not.toBeNull();
  });
});
