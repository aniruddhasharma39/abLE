import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import {
  ACCOUNT_STATUS,
  ADMIN_SCOPES,
  AVAILABILITY_STATUS,
  BUYER_TYPES,
  CONSENT_NOTICE_VERSION,
  CONSENT_PURPOSES,
  CONTACT_CHANNELS,
  CONTACT_VISIBILITY,
  INQUIRY_STATES,
  LANGUAGES,
  LISTING_STATUS,
  LISTING_TYPES,
  MEDIA_KINDS,
  NEED_TYPES,
  PRICE_MODES,
  PRICE_UNITS,
  SHIPPING_SCOPES,
  UDID_DOCUMENT_TYPES,
  UDID_VALIDITY_TYPES,
  USER_ROLES,
  VERIFICATION_FLAGS,
  VERIFICATION_RECORD_STATUS,
  VERIFICATION_STATES,
} from '@divyang/shared';
import { loadEnv } from '../src/config/env.js';
import {
  encryptUdidNumber,
  hashUdidNumber,
  maskUdidNumber,
} from '../src/modules/seller-verification/crypto.js';
import { buildSearchDocumentText } from '../src/modules/search-discovery/repository.js';
import { INITIAL_CATEGORIES } from './001_categories.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');

// Minimal valid 1x1 PNG image used purely for non-production local showcase assets.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

const DEMO_IDS = Object.freeze({
  REVIEWER: 'aaaa1111-1111-4111-8111-111111111101',
  SUPERADMIN: 'aaaa1111-1111-4111-8111-111111111102',
  SELLER_PRODUCT: 'bbbb1111-1111-4111-8111-111111111101',
  SELLER_SERVICE: 'bbbb1111-1111-4111-8111-111111111102',
  SELLER_PENDING: 'bbbb1111-1111-4111-8111-111111111103',
  BUYER_CORP: 'cccc1111-1111-4111-8111-111111111101',
  MEDIA_CHOC_1: 'dddd1111-1111-4111-8111-111111111101',
  MEDIA_HAMPER_1: 'dddd1111-1111-4111-8111-111111111102',
  MEDIA_SING_1: 'dddd1111-1111-4111-8111-111111111103',
  VERIF_PRODUCT: 'eeee1111-1111-4111-8111-111111111101',
  VERIF_SERVICE: 'eeee1111-1111-4111-8111-111111111102',
  VERIF_PENDING: 'eeee1111-1111-4111-8111-111111111103',
  LISTING_GULAB: 'ffff1111-1111-4111-8111-111111111101',
  LISTING_MASKED: 'ffff1111-1111-4111-8111-111111111102',
  LISTING_SINGING: 'ffff1111-1111-4111-8111-111111111103',
  INQUIRY_DEMO_1: '99991111-1111-4111-8111-111111111101',
});

async function upsertConsent(knex, { consentId, userId, purpose }) {
  await knex('consent_records')
    .insert({
      consent_id: consentId,
      user_id: userId,
      purpose,
      notice_version: CONSENT_NOTICE_VERSION,
      granted_at: knex.fn.now(),
    })
    .onConflict('consent_id')
    .ignore();
}

export async function seed(knex) {
  try {
    await fs.access(rootEnvPath);
    process.loadEnvFile(rootEnvPath);
  } catch {
    // Env may already be populated by the caller.
  }

  if (process.env.NODE_ENV === 'production') {
    return;
  }

  const env = loadEnv();
  const encKey = env.UDID_FIELD_ENCRYPTION_KEY;

  await fs.mkdir(env.MEDIA_STORAGE_DIR, { recursive: true });
  await fs.mkdir(env.UDID_STORAGE_DIR, { recursive: true });

  const mediaFiles = [
    { key: 'img_demo_gulab_chocolate.png', buf: TINY_PNG },
    { key: 'img_demo_corporate_hamper.png', buf: TINY_PNG },
    { key: 'img_demo_classical_singing.png', buf: TINY_PNG },
  ];
  for (const item of mediaFiles) {
    await fs.writeFile(path.join(env.MEDIA_STORAGE_DIR, item.key), item.buf, { mode: 0o644 });
  }

  const udidSamples = [
    'udid_demo_seller_product.png',
    'udid_demo_seller_service.png',
    'udid_demo_seller_pending.png',
  ];
  for (const key of udidSamples) {
    await fs.writeFile(path.join(env.UDID_STORAGE_DIR, key), TINY_PNG, { mode: 0o600 });
  }

  const adminPassHash = await argon2.hash('DemoAdminPass123!', { type: argon2.argon2id });
  const sellerPassHash = await argon2.hash('DemoSellerPass123!', { type: argon2.argon2id });
  const buyerPassHash = await argon2.hash('DemoBuyerPass123!', { type: argon2.argon2id });

  const demoUsers = [
    {
      user_id: DEMO_IDS.REVIEWER,
      role: USER_ROLES.ADMIN,
      admin_scopes: [ADMIN_SCOPES.REVIEWER],
      email: 'reviewer@demo.able.local',
      email_verified: true,
      mobile: '+919000000001',
      mobile_verified: true,
      password_hash: adminPassHash,
      display_name: 'Asha Reviewer',
      city: 'Bengaluru',
      state: 'Karnataka',
      account_status: ACCOUNT_STATUS.ACTIVE,
      preferred_language: LANGUAGES.EN,
      consent_version: CONSENT_NOTICE_VERSION,
      consent_at: knex.fn.now(),
    },
    {
      user_id: DEMO_IDS.SUPERADMIN,
      role: USER_ROLES.ADMIN,
      admin_scopes: [ADMIN_SCOPES.SUPER_ADMIN, ADMIN_SCOPES.REVIEWER, ADMIN_SCOPES.MODERATOR],
      email: 'superadmin@demo.able.local',
      email_verified: true,
      mobile: '+919000000002',
      mobile_verified: true,
      password_hash: adminPassHash,
      display_name: 'Rajesh SuperAdmin',
      city: 'New Delhi',
      state: 'Delhi',
      account_status: ACCOUNT_STATUS.ACTIVE,
      preferred_language: LANGUAGES.EN,
      consent_version: CONSENT_NOTICE_VERSION,
      consent_at: knex.fn.now(),
    },
    {
      user_id: DEMO_IDS.SELLER_PRODUCT,
      role: USER_ROLES.SELLER,
      admin_scopes: [],
      email: 'artisan@demo.able.local',
      email_verified: true,
      mobile: '+919000000101',
      mobile_verified: true,
      password_hash: sellerPassHash,
      display_name: 'Kavya Artisan Confectionery',
      date_of_birth: '1992-05-14',
      city: 'Pune',
      state: 'Maharashtra',
      account_status: ACCOUNT_STATUS.ACTIVE,
      preferred_language: LANGUAGES.EN,
      consent_version: CONSENT_NOTICE_VERSION,
      consent_at: knex.fn.now(),
    },
    {
      user_id: DEMO_IDS.SELLER_SERVICE,
      role: USER_ROLES.SELLER,
      admin_scopes: [],
      email: 'performer@demo.able.local',
      email_verified: true,
      mobile: '+919000000102',
      mobile_verified: true,
      password_hash: sellerPassHash,
      display_name: 'Rohan Cultural Ensemble',
      date_of_birth: '1990-11-08',
      city: 'Jaipur',
      state: 'Rajasthan',
      account_status: ACCOUNT_STATUS.ACTIVE,
      preferred_language: LANGUAGES.HI,
      consent_version: CONSENT_NOTICE_VERSION,
      consent_at: knex.fn.now(),
    },
    {
      user_id: DEMO_IDS.SELLER_PENDING,
      role: USER_ROLES.SELLER,
      admin_scopes: [],
      email: 'pending@demo.able.local',
      email_verified: true,
      mobile: '+919000000103',
      mobile_verified: true,
      password_hash: sellerPassHash,
      display_name: 'Meera Handloom Looms',
      date_of_birth: '1995-02-22',
      city: 'Bengaluru',
      state: 'Karnataka',
      account_status: ACCOUNT_STATUS.ACTIVE,
      preferred_language: LANGUAGES.EN,
      consent_version: CONSENT_NOTICE_VERSION,
      consent_at: knex.fn.now(),
    },
    {
      user_id: DEMO_IDS.BUYER_CORP,
      role: USER_ROLES.BUYER,
      admin_scopes: [],
      email: 'buyer@demo.able.local',
      email_verified: true,
      mobile: '+919000000201',
      mobile_verified: true,
      password_hash: buyerPassHash,
      display_name: 'Vikram Corporate Procurement',
      buyer_type: BUYER_TYPES.CORPORATE,
      org_name: 'Bharat Inclusion Initiatives Pvt Ltd',
      designation: 'Procurement Head',
      gstin: '27AAPFU0939F1ZV',
      city: 'Mumbai',
      state: 'Maharashtra',
      account_status: ACCOUNT_STATUS.ACTIVE,
      preferred_language: LANGUAGES.EN,
      consent_version: CONSENT_NOTICE_VERSION,
      consent_at: knex.fn.now(),
    },
  ];

  for (const user of demoUsers) {
    await knex('users').insert(user).onConflict('user_id').merge({
      display_name: user.display_name,
      email: user.email,
      mobile: user.mobile,
      password_hash: user.password_hash,
      account_status: user.account_status,
      updated_at: knex.fn.now(),
    });
  }

  await upsertConsent(knex, {
    consentId: '10000000-1111-4111-8111-111111111101',
    userId: DEMO_IDS.SELLER_PRODUCT,
    purpose: CONSENT_PURPOSES.DISABILITY_VERIFICATION,
  });
  await upsertConsent(knex, {
    consentId: '10000000-1111-4111-8111-111111111102',
    userId: DEMO_IDS.SELLER_SERVICE,
    purpose: CONSENT_PURPOSES.DISABILITY_VERIFICATION,
  });
  await upsertConsent(knex, {
    consentId: '10000000-1111-4111-8111-111111111103',
    userId: DEMO_IDS.BUYER_CORP,
    purpose: CONSENT_PURPOSES.PLATFORM_TERMS,
  });

  const sellerProfiles = [
    {
      seller_id: DEMO_IDS.SELLER_PRODUCT,
      verification_state: VERIFICATION_STATES.APPROVED,
      city: 'Pune',
      state: 'Maharashtra',
      contact_visibility: CONTACT_VISIBILITY.GATED,
      contact_phone: '+919000000101',
      contact_email: 'artisan@demo.able.local',
      contact_whatsapp: '+919000000101',
      selected_contact_channels: [CONTACT_CHANNELS.PHONE, CONTACT_CHANNELS.WHATSAPP],
      slug: 'kavya-artisan-confectionery',
      headline: 'Small-batch गुलाब chocolates & bespoke corporate festive hampers',
      bio: 'Crafting preservative-free artisan chocolates and curated corporate gift hampers in Pune with six years of institutional catering experience.',
      specialization_tags: ['Chocolates', 'Corporate Gifting', 'Festive Hampers'],
      years_experience: 6,
      availability_status: AVAILABILITY_STATUS.AVAILABLE,
      verified_at: knex.fn.now(),
      published_at: knex.fn.now(),
    },
    {
      seller_id: DEMO_IDS.SELLER_SERVICE,
      verification_state: VERIFICATION_STATES.APPROVED,
      city: 'Jaipur',
      state: 'Rajasthan',
      contact_visibility: CONTACT_VISIBILITY.PUBLIC_TO_LOGGED_IN,
      contact_phone: '+919000000102',
      contact_email: 'performer@demo.able.local',
      selected_contact_channels: [CONTACT_CHANNELS.EMAIL],
      slug: 'rohan-cultural-ensemble',
      headline: 'Hindustani classical vocal ensemble & bilingual event anchoring',
      bio: 'Available for corporate cultural evenings, college fests, and hybrid online concerts across India.',
      specialization_tags: ['Classical Singing', 'Corporate Anchoring'],
      years_experience: 8,
      availability_status: AVAILABILITY_STATUS.LIMITED,
      verified_at: knex.fn.now(),
      published_at: knex.fn.now(),
    },
    {
      seller_id: DEMO_IDS.SELLER_PENDING,
      verification_state: VERIFICATION_STATES.PENDING_VERIFICATION,
      city: 'Bengaluru',
      state: 'Karnataka',
      contact_visibility: CONTACT_VISIBILITY.GATED,
      slug: 'meera-handloom-looms',
      headline: 'Organic cotton handloom decor and table runners',
      availability_status: AVAILABILITY_STATUS.AVAILABLE,
    },
  ];

  for (const sp of sellerProfiles) {
    await knex('seller_profiles')
      .insert(sp)
      .onConflict('seller_id')
      .merge({
        verification_state: sp.verification_state,
        headline: sp.headline,
        contact_visibility: sp.contact_visibility,
        selected_contact_channels: sp.selected_contact_channels || [],
        updated_at: knex.fn.now(),
      });
  }

  // Synthetic non-real UDID verification records so Admin Queue preview works out of the box.
  const verifRecords = [
    {
      verification_id: DEMO_IDS.VERIF_PRODUCT,
      seller_id: DEMO_IDS.SELLER_PRODUCT,
      attempt_no: 1,
      udid_number_enc: encryptUdidNumber('DEMO00000000000101', encKey),
      udid_number_hash: hashUdidNumber('DEMO00000000000101', encKey),
      udid_number_masked: maskUdidNumber('DEMO00000000000101'),
      document_type: UDID_DOCUMENT_TYPES.UDID_CARD,
      document_object_key: 'udid_demo_seller_product.png',
      document_mime_type: 'image/png',
      document_size_bytes: TINY_PNG.length,
      validity_type: UDID_VALIDITY_TYPES.PERMANENT,
      fraud_flag: VERIFICATION_FLAGS.NONE,
      status: VERIFICATION_RECORD_STATUS.APPROVED,
      reviewer_id: DEMO_IDS.REVIEWER,
      decided_at: knex.fn.now(),
    },
    {
      verification_id: DEMO_IDS.VERIF_SERVICE,
      seller_id: DEMO_IDS.SELLER_SERVICE,
      attempt_no: 1,
      udid_number_enc: encryptUdidNumber('DEMO00000000000102', encKey),
      udid_number_hash: hashUdidNumber('DEMO00000000000102', encKey),
      udid_number_masked: maskUdidNumber('DEMO00000000000102'),
      document_type: UDID_DOCUMENT_TYPES.UDID_CARD,
      document_object_key: 'udid_demo_seller_service.png',
      document_mime_type: 'image/png',
      document_size_bytes: TINY_PNG.length,
      validity_type: UDID_VALIDITY_TYPES.PERMANENT,
      fraud_flag: VERIFICATION_FLAGS.NONE,
      status: VERIFICATION_RECORD_STATUS.APPROVED,
      reviewer_id: DEMO_IDS.REVIEWER,
      decided_at: knex.fn.now(),
    },
    {
      verification_id: DEMO_IDS.VERIF_PENDING,
      seller_id: DEMO_IDS.SELLER_PENDING,
      attempt_no: 1,
      udid_number_enc: encryptUdidNumber('DEMO00000000000103', encKey),
      udid_number_hash: hashUdidNumber('DEMO00000000000103', encKey),
      udid_number_masked: maskUdidNumber('DEMO00000000000103'),
      document_type: UDID_DOCUMENT_TYPES.UDID_CARD,
      document_object_key: 'udid_demo_seller_pending.png',
      document_mime_type: 'image/png',
      document_size_bytes: TINY_PNG.length,
      validity_type: UDID_VALIDITY_TYPES.PERMANENT,
      fraud_flag: VERIFICATION_FLAGS.NONE,
      status: VERIFICATION_RECORD_STATUS.SUBMITTED,
    },
  ];

  for (const vr of verifRecords) {
    await knex('udid_verifications').insert(vr).onConflict('verification_id').ignore();
  }

  const demoMedia = [
    {
      media_id: DEMO_IDS.MEDIA_CHOC_1,
      owner_id: DEMO_IDS.SELLER_PRODUCT,
      kind: MEDIA_KINDS.LISTING_IMAGE,
      object_key: 'img_demo_gulab_chocolate.png',
      mime_type: 'image/png',
      size_bytes: TINY_PNG.length,
      alt_text: 'Handcrafted rose petal and dark chocolate gift box',
      status: 'ACTIVE',
    },
    {
      media_id: DEMO_IDS.MEDIA_HAMPER_1,
      owner_id: DEMO_IDS.SELLER_PRODUCT,
      kind: MEDIA_KINDS.LISTING_IMAGE,
      object_key: 'img_demo_corporate_hamper.png',
      mime_type: 'image/png',
      size_bytes: TINY_PNG.length,
      alt_text: 'Bespoke festive corporate gifting hamper with millet sweets',
      status: 'ACTIVE',
    },
    {
      media_id: DEMO_IDS.MEDIA_SING_1,
      owner_id: DEMO_IDS.SELLER_SERVICE,
      kind: MEDIA_KINDS.LISTING_IMAGE,
      object_key: 'img_demo_classical_singing.png',
      mime_type: 'image/png',
      size_bytes: TINY_PNG.length,
      alt_text: 'Live vocal ensemble stage performance at a cultural gathering',
      status: 'ACTIVE',
    },
  ];

  for (const media of demoMedia) {
    await knex('media_assets').insert(media).onConflict('media_id').ignore();
  }

  const catsBySlug = Object.fromEntries(INITIAL_CATEGORIES.map((c) => [c.slug, c]));

  const demoListings = [
    {
      listing_id: DEMO_IDS.LISTING_GULAB,
      seller_id: DEMO_IDS.SELLER_PRODUCT,
      type: LISTING_TYPES.PRODUCT,
      category_id: catsBySlug['food-products'].category_id,
      title: 'गुलाब Rose Petal & Dark Chocolate Truffle Box',
      description:
        'Freshly tempered 70% dark chocolate truffles infused with Pushkar गुलाब petals in customizable corporate boxes.',
      tags: ['gulab', 'chocolate', 'corporate-gift'],
      status: LISTING_STATUS.ACTIVE,
      price_mode: PRICE_MODES.PUBLIC_FIXED,
      price_min: 650,
      price_max: null,
      price_unit: PRICE_UNITS.PER_PIECE,
      moq: 20,
      lead_time_days: 5,
      shipping_scope: SHIPPING_SCOPES.PAN_INDIA,
      corporate_bulk_available: true,
      customization_available: true,
      bulk_capacity_per_month: 500,
      fssai_number: '12345678901234',
      city: 'Pune',
      state: 'Maharashtra',
    },
    {
      listing_id: DEMO_IDS.LISTING_MASKED,
      seller_id: DEMO_IDS.SELLER_PRODUCT,
      type: LISTING_TYPES.PRODUCT,
      category_id: catsBySlug['gift-hampers'].category_id,
      title: 'Bespoke Corporate Festive Hamper',
      description:
        'Custom branded hampers featuring artisanal chocolates, roasted millet laddoos, and hand-painted diyas.',
      tags: ['diwali', 'festive', 'hamper'],
      status: LISTING_STATUS.ACTIVE,
      price_mode: PRICE_MODES.MASKED,
      price_min: null,
      price_max: null,
      price_unit: null,
      moq: 50,
      lead_time_days: 10,
      shipping_scope: SHIPPING_SCOPES.PAN_INDIA,
      corporate_bulk_available: true,
      customization_available: true,
      bulk_capacity_per_month: 1000,
      city: 'Pune',
      state: 'Maharashtra',
    },
    {
      listing_id: DEMO_IDS.LISTING_SINGING,
      seller_id: DEMO_IDS.SELLER_SERVICE,
      type: LISTING_TYPES.SERVICE,
      category_id: catsBySlug.singing.category_id,
      title: 'Hindustani Vocal & Live Event Concert',
      description:
        'Two-hour acoustic classical and Sufi repertoire tailored for corporate galas, foundation day events, and cultural festivals.',
      tags: ['singing', 'live-music', 'corporate'],
      status: LISTING_STATUS.ACTIVE,
      price_mode: PRICE_MODES.STARTING_FROM_RANGE,
      price_min: 15000,
      price_max: 45000,
      price_unit: PRICE_UNITS.PER_EVENT,
      travel_radius_km: 500,
      online_only: false,
      event_types: ['CORPORATE', 'COMMUNITY'],
      availability_window: 'Weekends and evening corporate events',
      group_size_range: '2–5 artists',
      performance_duration_range: '90–120 mins',
      sample_links: JSON.stringify([
        { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Showcase live recital' },
      ]),
      city: 'Jaipur',
      state: 'Rajasthan',
    },
  ];

  for (const lst of demoListings) {
    await knex('listings').insert(lst).onConflict('listing_id').ignore();
    const cat = INITIAL_CATEGORIES.find((c) => c.category_id === lst.category_id);
    const sellerUser = demoUsers.find((u) => u.user_id === lst.seller_id);
    const sellerProf = sellerProfiles.find((s) => s.seller_id === lst.seller_id);
    const searchDoc = buildSearchDocumentText({
      ...lst,
      category_name_en: cat.name_en,
      category_name_hi: cat.name_hi,
      seller_name: sellerUser.display_name,
      seller_headline: sellerProf.headline,
    });
    await knex.raw(
      `UPDATE listings SET search_vector = to_tsvector('simple', ?) WHERE listing_id = ?`,
      [searchDoc, lst.listing_id],
    );
  }

  const junctionRows = [
    { listing_id: DEMO_IDS.LISTING_GULAB, media_id: DEMO_IDS.MEDIA_CHOC_1, sort_order: 0 },
    { listing_id: DEMO_IDS.LISTING_MASKED, media_id: DEMO_IDS.MEDIA_HAMPER_1, sort_order: 0 },
    { listing_id: DEMO_IDS.LISTING_SINGING, media_id: DEMO_IDS.MEDIA_SING_1, sort_order: 0 },
  ];
  for (const jr of junctionRows) {
    await knex('listing_images').insert(jr).onConflict(['listing_id', 'media_id']).ignore();
  }

  const buyerSnapshotEnc = encryptUdidNumber(
    JSON.stringify({
      displayName: 'Vikram Corporate Procurement',
      email: 'buyer@demo.able.local',
      mobile: '+919000000201',
      preferredChannel: CONTACT_CHANNELS.EMAIL,
    }),
    encKey,
  );
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  await knex('inquiries')
    .insert({
      inquiry_id: DEMO_IDS.INQUIRY_DEMO_1,
      buyer_id: DEMO_IDS.BUYER_CORP,
      seller_id: DEMO_IDS.SELLER_PRODUCT,
      listing_id: DEMO_IDS.LISTING_GULAB,
      target_type: LISTING_TYPES.PRODUCT,
      need_type: NEED_TYPES.CORPORATE,
      quantity: 120,
      location_city: 'Mumbai',
      location_state: 'Maharashtra',
      budget_inr: 78000,
      message:
        'Interested in 120 Rose Dark Chocolate gift boxes for our upcoming inclusion summit.',
      preferred_contact_channel: CONTACT_CHANNELS.EMAIL,
      consent_share_contact: true,
      org_name: 'Bharat Inclusion Initiatives Pvt Ltd',
      designation: 'Procurement Head',
      gstin: '27AAPFU0939F1ZV',
      buyer_contact_snapshot_enc: buyerSnapshotEnc,
      state: INQUIRY_STATES.SUBMITTED,
      submitted_at: now,
      expires_at: expiresAt,
    })
    .onConflict('inquiry_id')
    .ignore();
}
