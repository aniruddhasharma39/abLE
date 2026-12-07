import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CONSENT_PURPOSES,
  CONTACT_CHANNELS,
  CONTACT_VISIBILITY,
  DECLINE_REASONS,
  INQUIRY_STATES,
  LISTING_STATUS,
  LISTING_TYPES,
  MEDIA_KINDS,
  NEED_TYPES,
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
import { createNotificationService } from '../src/common/notifications/index.js';
import { createAuditLogger } from '../src/common/audit/index.js';
import { processInquiryMaintenance } from '../src/common/scheduler/index.js';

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
  const boundary = `----able1dImg${Math.random().toString(16).slice(2)}`;
  const chunks = [];
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.filename}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`,
    ),
  );
  chunks.push(file.buffer);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('Live PostgreSQL 18 Phase 1d search-discovery & inquiry-visibility integration', () => {
  let db;
  let app;
  let tempRoot;
  let smsSink;
  let emailSink;
  let env;
  let storageProvider;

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
      'TRUNCATE TABLE inquiries, listing_images, listings, media_assets, notifications, verification_flags, udid_verifications, sessions, otp_challenges, consent_records, seller_profiles, users RESTART IDENTITY CASCADE;',
    );
    await seedCategories(db);

    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'able-1d-'));
    smsSink = [];
    emailSink = [];
    env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DB_URL,
      UDID_STORAGE_DIR: path.join(tempRoot, 'udid-private'),
      MEDIA_STORAGE_DIR: path.join(tempRoot, 'media-public'),
    });

    storageProvider = createLocalStorageProvider({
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

  async function seedApprovedSellerWithListings() {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/seller',
      payload: {
        displayName: 'Kavya Artisans',
        dateOfBirth: '1991-06-15',
        mobile: '+919822221111',
        email: 'kavya-seller@example.com',
        password: 'StrongPassword1',
        city: 'Pune',
        state: 'Maharashtra',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
          [CONSENT_PURPOSES.DISABILITY_VERIFICATION]: true,
        },
      },
    });
    expect(reg.statusCode).toBe(201);
    const otpEntry = smsSink.find((s) => s.to === '+919822221111');
    const verified = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: reg.json().verificationChallenge.challengeId,
        otp: otpEntry.otp,
      },
    });
    expect(verified.statusCode).toBe(200);
    const { user: seller, accessToken: sellerToken } = verified.json();

    // Approve seller for catalogue & discovery tests.
    await db('seller_profiles')
      .where({ seller_id: seller.userId })
      .update({ verification_state: VERIFICATION_STATES.APPROVED, verified_at: db.fn.now() });

    const imgMp = buildImageMultipart({
      fields: { kind: MEDIA_KINDS.LISTING_IMAGE, altText: 'Rosewood and गुलाब hamper' },
      file: {
        filename: 'hamper.png',
        mimeType: 'image/png',
        buffer: Buffer.from('fake-png-image'),
      },
    });
    const mediaRes = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/media',
      headers: {
        authorization: `Bearer ${sellerToken}`,
        'content-type': imgMp.contentType,
      },
      payload: imgMp.body,
    });
    const mediaId = mediaRes.json().media.mediaId;

    const cats = (await app.inject({ method: 'GET', url: '/api/v1/catalogue/categories' })).json()
      .categories;
    const chocolateCat = cats.find((c) => c.slug === 'chocolates');
    const craftCat = cats.find((c) => c.slug === 'art-and-craft');

    // Listing 1: Hindi गुलाब + public price 750 INR
    const l1 = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/listings',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        type: LISTING_TYPES.PRODUCT,
        categoryId: craftCat.categoryId,
        title: 'गुलाब Festive Craft Gift Box',
        description: 'Handmade गुलाब petals art hamper for corporate gifting.',
        tags: ['gulab', 'festive'],
        priceMode: PRICE_MODES.PUBLIC_FIXED,
        priceMin: 750,
        priceUnit: PRICE_UNITS.PER_PIECE,
        moq: 25,
        corporateBulkAvailable: true,
        imageIds: [mediaId],
        activate: true,
      },
    });
    expect(l1.statusCode).toBe(201);

    // Listing 2: Chocolates + MASKED default price + Draft / Active check
    const l2 = await app.inject({
      method: 'POST',
      url: '/api/v1/catalogue/listings',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        type: LISTING_TYPES.PRODUCT,
        categoryId: chocolateCat.categoryId,
        title: 'Artisan Chocolate Assortment',
        description: 'Dark artisan chocolate collection.',
        moq: 10,
        imageIds: [mediaId],
        activate: true,
      },
    });
    expect(l2.statusCode).toBe(201);

    return {
      seller,
      sellerToken,
      gulabListing: l1.json().listing,
      chocolateListing: l2.json().listing,
    };
  }

  async function seedVerifiedBuyer(email = 'buyer1d@example.com') {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'Vikram Procurement',
        email,
        password: 'BuyerPassword1',
        buyerType: 'INDIVIDUAL',
        city: 'Pune',
        state: 'Maharashtra',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });
    expect(reg.statusCode).toBe(201);
    const otpEntry = emailSink.find((e) => e.to === email);
    const verified = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: reg.json().verificationChallenge.challengeId,
        otp: otpEntry.otp,
      },
    });
    expect(verified.statusCode).toBe(200);
    return verified.json();
  }

  it('supports bilingual EN/HI transliteration search, pg_trgm typo match, price filter exclusion of MASKED, and strict Active+Approved gate', async () => {
    const { seller, sellerToken, chocolateListing } = await seedApprovedSellerWithListings();

    // 1. "gulab" matches "गुलाब Festive Craft Gift Box" (FR-SRCH-01)
    const gulabRes = await app.inject({ method: 'GET', url: '/api/v1/search?q=gulab' });
    expect(gulabRes.statusCode).toBe(200);
    expect(gulabRes.json().isGuest).toBe(true);
    expect(gulabRes.json().guestPrompt).toBe('Log in to view profile');
    expect(gulabRes.json().items.some((i) => i.title.includes('गुलाब'))).toBe(true);

    // 2. Typo tolerance: "chocolte" matches "Artisan Chocolate Assortment" (FR-SRCH-01)
    const typoRes = await app.inject({ method: 'GET', url: '/api/v1/search?q=chocolte' });
    expect(typoRes.statusCode).toBe(200);
    expect(typoRes.json().items.some((i) => i.listingId === chocolateListing.listingId)).toBe(true);

    // 3. Price-range filter excludes MASKED unless includeMasked=true (FR-PRIV-03)
    const rangeExcluded = await app.inject({
      method: 'GET',
      url: '/api/v1/search?priceMin=500&priceMax=1000',
    });
    expect(rangeExcluded.statusCode).toBe(200);
    expect(rangeExcluded.json().items).toHaveLength(1);
    expect(rangeExcluded.json().items[0].priceMode).toBe(PRICE_MODES.PUBLIC_FIXED);

    const rangeWithMasked = await app.inject({
      method: 'GET',
      url: '/api/v1/search?priceMin=500&priceMax=1000&includeMasked=true',
    });
    expect(rangeWithMasked.json().items).toHaveLength(2);

    // 4. Pausing listing removes it immediately from search (FR-SRCH-04)
    const pauseRes = await app.inject({
      method: 'POST',
      url: `/api/v1/catalogue/listings/${chocolateListing.listingId}/status`,
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: { status: LISTING_STATUS.PAUSED },
    });
    expect(pauseRes.statusCode).toBe(200);
    const afterPause = await app.inject({ method: 'GET', url: '/api/v1/search?q=Chocolate' });
    expect(afterPause.json().items).toEqual([]);

    // 5. Unapproved Seller listings never appear in search (FR-SRCH-04)
    await db('seller_profiles')
      .where({ seller_id: seller.userId })
      .update({ verification_state: VERIFICATION_STATES.SUSPENDED });
    const afterSuspend = await app.inject({ method: 'GET', url: '/api/v1/search?q=gulab' });
    expect(afterSuspend.json().items).toHaveLength(0);
  });

  it('executes full inquiry lifecycle: GATED privacy, Corporate inquiry submit without leaking Buyer contact, atomic Accept two-way reveal, Decline 10s undo & Expire single re-submit', async () => {
    const { seller, sellerToken, gulabListing } = await seedApprovedSellerWithListings();
    const { user: buyer, accessToken: buyerToken } = await seedVerifiedBuyer();

    // Buyer submits CORPORATE inquiry with quantity < MOQ (warning only, not blocked per FR-INQ-02)
    const submitRes = await app.inject({
      method: 'POST',
      url: '/api/v1/inquiries',
      headers: { authorization: `Bearer ${buyerToken}` },
      payload: {
        sellerId: seller.userId,
        listingId: gulabListing.listingId,
        needType: NEED_TYPES.CORPORATE,
        quantity: 10,
        locationCity: 'Pune',
        locationState: 'Maharashtra',
        budgetInr: 15000,
        message: 'Looking for festive artisan corporate gift hampers for our annual townhall.',
        preferredContactChannel: CONTACT_CHANNELS.EMAIL,
        consentShareContact: true,
        orgName: 'TechForAll Pvt Ltd',
        designation: 'CSR Head',
        gstin: '27AAPFU0939F1ZV',
      },
    });
    expect(submitRes.statusCode).toBe(201);
    const createdInq = submitRes.json().inquiry;
    expect(createdInq.state).toBe(INQUIRY_STATES.SUBMITTED);
    expect(createdInq.moqWarning).toBe(true);
    expect(createdInq.needTypeLabel).toBe('Corporate inquiry');

    // Seller's INQUIRY_SUBMITTED notification has Corporate label & ZERO Buyer contact (FR-INQ-04)
    const sellerNotifsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/inquiries/notifications',
      headers: { authorization: `Bearer ${sellerToken}` },
    });
    expect(sellerNotifsRes.statusCode).toBe(200);
    const submitNotif = sellerNotifsRes
      .json()
      .notifications.find((n) => n.event === 'INQUIRY_SUBMITTED');
    expect(submitNotif.title).toContain('Corporate inquiry');
    expect(JSON.stringify(submitNotif)).not.toContain('buyer1d@example.com');
    expect(JSON.stringify(submitNotif)).not.toContain('Vikram Procurement');

    // Seller inbox shows inquiry WITHOUT Buyer contact before Accept (FR-INQ-04 / FR-PRIV-06)
    const inboxBefore = await app.inject({
      method: 'GET',
      url: '/api/v1/inquiries/seller',
      headers: { authorization: `Bearer ${sellerToken}` },
    });
    expect(inboxBefore.json().inquiries[0].buyerDisplayName).toBe('Verified Buyer');
    expect('buyerContacts' in inboxBefore.json().inquiries[0]).toBe(false);

    // GATED contact unavailable to Buyer before Accept (FR-PRIV-06)
    const contactBeforeAccept = await app.inject({
      method: 'GET',
      url: `/api/v1/inquiries/sellers/${seller.userId}/contact`,
      headers: { authorization: `Bearer ${buyerToken}` },
    });
    expect(contactBeforeAccept.json().contactRevealed).toBe(false);

    // Seller configures selected channels: PHONE + WHATSAPP (leaving EMAIL unselected per FR-PRIV-07)
    const privRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/inquiries/privacy/me',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: {
        contactVisibility: CONTACT_VISIBILITY.GATED,
        contactPhone: '+919822221111',
        contactWhatsapp: '+919822229999',
        contactEmail: 'kavya-seller@example.com',
        selectedContactChannels: [CONTACT_CHANNELS.PHONE, CONTACT_CHANNELS.WHATSAPP],
      },
    });
    expect(privRes.statusCode).toBe(200);

    // Atomic Accept reveals ONLY selected Seller channels to Buyer + Buyer contact to Seller (FR-INQ-06, FR-PRIV-07)
    const acceptRes = await app.inject({
      method: 'POST',
      url: `/api/v1/inquiries/${createdInq.inquiryId}/accept`,
      headers: { authorization: `Bearer ${sellerToken}` },
    });
    expect(acceptRes.statusCode).toBe(200);
    const accepted = acceptRes.json().inquiry;
    expect(accepted.state).toBe(INQUIRY_STATES.ACCEPTED);
    expect(accepted.buyerContacts).toMatchObject({
      displayName: 'Vikram Procurement',
      email: 'buyer1d@example.com',
    });

    const contactAfterAccept = await app.inject({
      method: 'GET',
      url: `/api/v1/inquiries/sellers/${seller.userId}/contact`,
      headers: { authorization: `Bearer ${buyerToken}` },
    });
    expect(contactAfterAccept.json().contactRevealed).toBe(true);
    expect(contactAfterAccept.json().contacts).toEqual({
      phone: '+919822221111',
      whatsapp: '+919822229999',
    });
    // Unselected email never revealed (FR-PRIV-07)
    expect(contactAfterAccept.body).not.toContain('kavya-seller@example.com');

    // Submit 2nd inquiry to test Decline 10s Undo & Maintenance Expiry + Single Re-submit
    const inq2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/inquiries',
      headers: { authorization: `Bearer ${buyerToken}` },
      payload: {
        sellerId: seller.userId,
        listingId: gulabListing.listingId,
        needType: NEED_TYPES.INDIVIDUAL,
        quantity: 30,
        locationCity: 'Pune',
        message: 'Second inquiry to test the 10-second decline undo window and 7-day expiry.',
        preferredContactChannel: CONTACT_CHANNELS.EMAIL,
        consentShareContact: true,
      },
    });
    const inq2Id = inq2Res.json().inquiry.inquiryId;

    // Start Decline -> enters 10s undo window (still SUBMITTED per DEC-11)
    const declineStart = await app.inject({
      method: 'POST',
      url: `/api/v1/inquiries/${inq2Id}/decline`,
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: { reason: DECLINE_REASONS.CAPACITY_EXCEEDED },
    });
    expect(declineStart.statusCode).toBe(200);
    expect(declineStart.json().inquiry.state).toBe(INQUIRY_STATES.SUBMITTED);
    expect(declineStart.json().inquiry.pendingDeclineUntil).toBeTruthy();

    // Finalizing before 10s fails with 409 UNDO_WINDOW_ACTIVE
    const prematureFinalize = await app.inject({
      method: 'POST',
      url: `/api/v1/inquiries/${inq2Id}/decline/finalize`,
      headers: { authorization: `Bearer ${sellerToken}` },
    });
    expect(prematureFinalize.statusCode).toBe(409);

    // Undo within 10s succeeds
    const undoRes = await app.inject({
      method: 'POST',
      url: `/api/v1/inquiries/${inq2Id}/decline/undo`,
      headers: { authorization: `Bearer ${sellerToken}` },
    });
    expect(undoRes.statusCode).toBe(200);
    expect(undoRes.json().inquiry.pendingDeclineUntil).toBeNull();

    // Scheduler simulation: Day 2 reminder, Day 5 reminder, Day 7 expiry (FR-INQ-07)
    const notificationService = createNotificationService({
      emailProvider: createConsoleEmailProvider({ sink: emailSink }),
      smsProvider: createConsoleSmsProvider({ sink: smsSink }),
    });
    const auditLogger = createAuditLogger();
    const submittedAt = new Date(inq2Res.json().inquiry.submittedAt);

    const day2Stats = await processInquiryMaintenance({
      db,
      notificationService,
      auditLogger,
      now: new Date(submittedAt.getTime() + 2.5 * 24 * 60 * 60 * 1000),
    });
    expect(day2Stats.day2Reminders).toBe(1);

    const day5Stats = await processInquiryMaintenance({
      db,
      notificationService,
      auditLogger,
      now: new Date(submittedAt.getTime() + 5.5 * 24 * 60 * 60 * 1000),
    });
    expect(day5Stats.day5Reminders).toBe(1);

    const day8Stats = await processInquiryMaintenance({
      db,
      notificationService,
      auditLogger,
      now: new Date(submittedAt.getTime() + 8 * 24 * 60 * 60 * 1000),
    });
    expect(day8Stats.expiredInquiries).toBe(1);

    // Buyer re-submits expired inquiry once -> succeeds; second attempt -> 409 RESUBMIT_LIMIT_REACHED
    const resubmit1 = await app.inject({
      method: 'POST',
      url: '/api/v1/inquiries',
      headers: { authorization: `Bearer ${buyerToken}` },
      payload: {
        sellerId: seller.userId,
        listingId: gulabListing.listingId,
        needType: NEED_TYPES.INDIVIDUAL,
        quantity: 30,
        locationCity: 'Pune',
        message: 'Re-submitting my earlier gift hamper request once after expiry.',
        preferredContactChannel: CONTACT_CHANNELS.EMAIL,
        consentShareContact: true,
        resubmitFromInquiryId: inq2Id,
      },
    });
    expect(resubmit1.statusCode).toBe(201);

    const resubmit2 = await app.inject({
      method: 'POST',
      url: '/api/v1/inquiries',
      headers: { authorization: `Bearer ${buyerToken}` },
      payload: {
        sellerId: seller.userId,
        listingId: gulabListing.listingId,
        needType: NEED_TYPES.INDIVIDUAL,
        quantity: 30,
        locationCity: 'Pune',
        message: 'Attempting a second duplicate re-submission which must be rejected.',
        preferredContactChannel: CONTACT_CHANNELS.EMAIL,
        consentShareContact: true,
        resubmitFromInquiryId: inq2Id,
      },
    });
    expect(resubmit2.statusCode).toBe(409);
    expect(resubmit2.json().error).toBe('RESUBMIT_LIMIT_REACHED');

    // Audit check for buyer identity
    const acceptAudit = await db('audit_logs')
      .where({ target_id: createdInq.inquiryId, action: 'INQUIRY_ACCEPTED_CONTACT_REVEALED' })
      .first();
    expect(acceptAudit).toBeTruthy();
    expect(buyer.userId).toBeTruthy();
  });
});
