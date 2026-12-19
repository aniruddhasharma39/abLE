import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../config/env.js';
import { createPool } from './pool.js';
import { hashPassword } from '../auth/password.js';
import { encryptUdid } from '../udid/crypto.js';
import { rebuildSearchIndex } from '../search/service.js';
import { createCloudinaryStorageAdapter, createSupabaseStorageAdapter, putStorageObject } from '../storage/adapter.js';

const SEED_ASSETS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'seed-assets');

const ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

const SEED_USERS = [
  {
    role: 'ADMIN',
    email: 'admin@able.in',
    displayName: 'Platform Admin',
    password: 'admin123',
    buyerType: null,
    mfaSecret: ADMIN_TOTP_SECRET,
  },
  {
    role: 'BUYER',
    email: 'buyer@divyang-marketplace.local',
    displayName: 'Asha Buyer',
    password: 'BuyerPassword123!',
    buyerType: 'INDIVIDUAL',
    mfaSecret: null,
  },
  {
    role: 'SELLER',
    email: 'seller@divyang-marketplace.local',
    displayName: 'Rohan Artisan',
    password: 'SellerPassword123!',
    buyerType: null,
    mfaSecret: null,
  },
] as const;

async function main() {
  const env = loadEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run seed script in production.');
  }

  const pool = createPool(env.DATABASE_URL);
  const storage = env.CLOUDINARY_URL
    ? createCloudinaryStorageAdapter(env.CLOUDINARY_URL)
    : createSupabaseStorageAdapter(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const uploadedSeedKeys = new Set<string>();

  async function ensureSeedMediaAsset(
    ownerId: string,
    kind: 'GALLERY' | 'LISTING',
    assetFile: string,
    altText: string,
    sortOrder: number,
  ): Promise<string> {
    const filePath = path.join(SEED_ASSETS_DIR, assetFile);
    const buffer = await fs.readFile(filePath);
    const ext = path.extname(assetFile).toLowerCase();
    const mimeType =
      ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const objectKey = `seed-assets/${assetFile}`;
    if (!uploadedSeedKeys.has(objectKey)) {
      await putStorageObject(storage, 'media-public', objectKey, buffer, mimeType);
      uploadedSeedKeys.add(objectKey);
    }
    const mediaId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO media_assets (media_id, owner_id, kind, object_key, mime_type, byte_size, alt_text, suggested_alt_text, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8)`,
      [mediaId, ownerId, kind, objectKey, mimeType, buffer.length, altText, sortOrder],
    );
    return mediaId;
  }

  try {
    for (const user of SEED_USERS) {
      const passwordHash = await hashPassword(user.password);
      const res = await pool.query<{ user_id: string }>(
        `INSERT INTO users (role, email, email_verified, password_hash, display_name, buyer_type, account_status, preferred_language, mfa_secret_enc, city, state)
         VALUES ($1, $2, TRUE, $3, $4, $5, 'ACTIVE', 'en', $6, 'Jaipur', 'Rajasthan')
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, mfa_secret_enc = EXCLUDED.mfa_secret_enc
         RETURNING user_id`,
        [user.role, user.email, passwordHash, user.displayName, user.buyerType, user.mfaSecret],
      );
      if (user.role === 'SELLER' && res.rows[0]) {
        await pool.query(
          `INSERT INTO seller_profiles (seller_id, verification_state, city, state)
           VALUES ($1, 'DRAFT', 'Jaipur', 'Rajasthan')
           ON CONFLICT (seller_id) DO NOTHING`,
          [res.rows[0].user_id],
        );
      }
    }
    const sellerStates = [
      'DRAFT',
      'PENDING_VERIFICATION',
      'APPROVED',
      'REJECTED',
      'SUSPENDED',
      'UDID_EXPIRED',
    ] as const;

    for (const state of sellerStates) {
      const email = `seller-${state.toLowerCase()}@divyang-marketplace.local`;
      const passwordHash = await hashPassword('SellerPassword123!');
      const res = await pool.query<{ user_id: string }>(
        `INSERT INTO users (role, email, email_verified, password_hash, display_name, account_status, preferred_language, city, state)
         VALUES ('SELLER', $1, TRUE, $2, $3, 'ACTIVE', 'en', 'Jaipur', 'Rajasthan')
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, mfa_secret_enc = EXCLUDED.mfa_secret_enc
         RETURNING user_id`,
        [email, passwordHash, `Seller ${state}`],
      );
      if (res.rows[0]) {
        await pool.query(
          `INSERT INTO seller_profiles (seller_id, verification_state, city, state)
           VALUES ($1, $2, 'Jaipur', 'Rajasthan')
           ON CONFLICT (seller_id) DO UPDATE SET verification_state = EXCLUDED.verification_state`,
          [res.rows[0].user_id, state],
        );
      }
    }

    // Seed one APPROVED seller with Temporary UDID expiring in 6 days
    const tempEmail = 'seller-temp-expiring@divyang-marketplace.local';
    const tempHash = await hashPassword('SellerPassword123!');
    const tempUser = await pool.query<{ user_id: string }>(
      `INSERT INTO users (role, email, email_verified, password_hash, display_name, account_status, preferred_language, city, state)
       VALUES ('SELLER', $1, TRUE, $2, 'Temp UDID Seller', 'ACTIVE', 'en', 'Pune', 'Maharashtra')
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
       RETURNING user_id`,
      [tempEmail, tempHash],
    );
    if (tempUser.rows[0]) {
      const sid = tempUser.rows[0].user_id;
      await pool.query(
        `INSERT INTO seller_profiles (seller_id, verification_state, city, state)
         VALUES ($1, 'APPROVED', 'Pune', 'Maharashtra')
         ON CONFLICT (seller_id) DO UPDATE SET verification_state = 'APPROVED'`,
        [sid],
      );
      const validUntil = new Date(Date.now() + 6 * 86400_000).toISOString().slice(0, 10);
      await pool.query('DELETE FROM udid_verifications WHERE seller_id = $1 AND udid_number_hash = $2', [
        sid,
        `hash-temp-${sid}`,
      ]);
      await pool.query(
        `INSERT INTO udid_verifications (seller_id, attempt_no, udid_number_enc, udid_number_hash, document_type, document_object_key, validity_type, valid_until, status, decided_at)
         VALUES ($1, 1, 'enc-temp', $2, 'UDID_CARD', 'udid-private/temp', 'TEMPORARY', $3::date, 'APPROVED', NOW())`,
        [sid, `hash-temp-${sid}`, validUntil],
      );
    }

    // Seed 5 PENDING_VERIFICATION sellers with SUBMITTED UDID applications for T2-05 queue testing
    const pendingQueueSeeds = [
      { email: 'queue-seller-1@divyang-marketplace.local', name: 'Queue Seller 1 (Overdue)', udid: 'RJ0120200000000001', daysAgo: 4, dupFlag: false },
      { email: 'queue-seller-2@divyang-marketplace.local', name: 'Queue Seller 2 (Duplicate Flag)', udid: 'RJ0120200000000002', daysAgo: 3.5, dupFlag: true },
      { email: 'queue-seller-3@divyang-marketplace.local', name: 'Queue Seller 3', udid: 'RJ0120200000000003', daysAgo: 2, dupFlag: false },
      { email: 'queue-seller-4@divyang-marketplace.local', name: 'Queue Seller 4', udid: 'RJ0120200000000004', daysAgo: 1, dupFlag: false },
      { email: 'queue-seller-5@divyang-marketplace.local', name: 'Queue Seller 5', udid: 'RJ0120200000000005', daysAgo: 0.1, dupFlag: false },
    ] as const;

    for (const q of pendingQueueSeeds) {
      const qHash = await hashPassword('SellerPassword123!');
      const qUser = await pool.query<{ user_id: string }>(
        `INSERT INTO users (role, email, email_verified, password_hash, display_name, account_status, preferred_language, city, state)
         VALUES ('SELLER', $1, TRUE, $2, $3, 'ACTIVE', 'en', 'Jaipur', 'Rajasthan')
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, display_name = EXCLUDED.display_name
         RETURNING user_id`,
        [q.email, qHash, q.name],
      );
      const qSid = qUser.rows[0]?.user_id;
      if (!qSid) continue;
      await pool.query(
        `INSERT INTO seller_profiles (seller_id, verification_state, city, state)
         VALUES ($1, 'PENDING_VERIFICATION', 'Jaipur', 'Rajasthan')
         ON CONFLICT (seller_id) DO UPDATE SET verification_state = 'PENDING_VERIFICATION'`,
        [qSid],
      );
      const udidHash = crypto.createHash('sha256').update(q.udid).digest('hex');
      const submittedAt = new Date(Date.now() - q.daysAgo * 86400_000).toISOString();
      await pool.query('DELETE FROM udid_verifications WHERE seller_id = $1', [qSid]);
      await pool.query(
        `INSERT INTO udid_verifications (seller_id, attempt_no, udid_number_enc, udid_number_hash, document_type, document_object_key, validity_type, status, submitted_at)
         VALUES ($1, 1, $2, $3, 'UDID_CARD', $4, 'PERMANENT', 'SUBMITTED', $5::timestamptz)`,
        [qSid, encryptUdid(q.udid), udidHash, `udid-private/${qSid}/seed`, submittedAt],
      );
      if (q.dupFlag) {
        await pool.query(
          `INSERT INTO admin_flags (flag_type, target_type, target_id, details)
           SELECT 'DUPLICATE_UDID', 'SELLER', $1, $2::jsonb
           WHERE NOT EXISTS (SELECT 1 FROM admin_flags WHERE flag_type = 'DUPLICATE_UDID' AND target_id = $1)`,
          [qSid, JSON.stringify({ udidHash })],
        );
      }
    }

    // Phase 3 seed: 3 approved sellers with full bilingual profiles (one performer with video links)
    const phase3Profiles = [
      {
        email: 'meera-pottery@divyang-marketplace.local',
        displayName: 'Meera Kumari (मीरा कुमारी)',
        slug: 'meera-blue-pottery',
        city: 'Jaipur',
        state: 'Rajasthan',
        language: 'hi',
        headline: 'Handcrafted Jaipur Blue Pottery & Corporate Gift Hampers | जयपुर ब्लू पॉटरी',
        bio: 'Award-winning blue pottery artisan creating lead-free decorative bowls, coasters, and custom corporate gifting sets for Diwali and conferences. पारंपरिक हस्तनिर्मित नीली मिट्टी के बर्तन।',
        tags: ['Blue Pottery', 'Corporate Gifts', 'Handicrafts'],
        years: 12,
        availability: 'AVAILABLE',
        contactVisibility: 'PUBLIC_TO_LOGGED_IN',
        isPerformer: false,
      },
      {
        email: 'arjun-sitar@divyang-marketplace.local',
        displayName: 'Arjun Verma (अर्जुन वर्मा)',
        slug: 'arjun-verma-sitar',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        language: 'en',
        headline: 'Classical Sitarist & Fusion Ensemble for Corporate & Cultural Events',
        bio: 'Trained Hindustani classical sitar performer available for weddings, cultural festivals, college concerts, and corporate galas across India or online. शास्त्रीय सितार वादन।',
        tags: ['Classical Music', 'Sitar', 'Live Performance'],
        years: 9,
        availability: 'LIMITED',
        contactVisibility: 'GATED',
        isPerformer: true,
      },
      {
        email: 'kavita-braille@divyang-marketplace.local',
        displayName: 'Kavita Nair (कविता नायर)',
        slug: 'kavita-accessible-design',
        city: 'Kochi',
        state: 'Kerala',
        language: 'en',
        headline: 'Tactile Greeting Cards, Braille Stationery & Inclusive Event Merch',
        bio: 'Independent tactile studio crafting custom Braille invitation cards, textured notebooks, and accessible corporate welcome kits. ब्रेल स्टेशनरी और समावेशी उपहार।',
        tags: ['Braille Stationery', 'Design', 'Accessible Gifts'],
        years: 6,
        availability: 'AVAILABLE',
        contactVisibility: 'GATED',
        isPerformer: false,
      },
    ] as const;

    for (const p of phase3Profiles) {
      const passwordHash = await hashPassword('SellerPassword123!');
      const uRes = await pool.query<{ user_id: string }>(
        `INSERT INTO users (role, email, email_verified, password_hash, display_name, account_status, preferred_language, city, state)
         VALUES ('SELLER', $1, TRUE, $2, $3, 'ACTIVE', $4, $5, $6)
         ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name, password_hash = EXCLUDED.password_hash
         RETURNING user_id`,
        [p.email, passwordHash, p.displayName, p.language, p.city, p.state],
      );
      const sid = uRes.rows[0]?.user_id;
      if (!sid) continue;

      await pool.query(
        `INSERT INTO seller_profiles (
           seller_id, verification_state, slug, headline, bio, specialization_tags,
           city, state, years_experience, availability_status, contact_visibility,
           contact_phone_enc, contact_email_enc, published_at
         )
         VALUES ($1, 'APPROVED', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
         ON CONFLICT (seller_id) DO UPDATE SET
           verification_state = 'APPROVED',
           slug = EXCLUDED.slug,
           headline = EXCLUDED.headline,
           bio = EXCLUDED.bio,
           specialization_tags = EXCLUDED.specialization_tags,
           years_experience = EXCLUDED.years_experience,
           availability_status = EXCLUDED.availability_status,
           contact_visibility = EXCLUDED.contact_visibility,
           published_at = COALESCE(seller_profiles.published_at, NOW())`,
        [
          sid,
          p.slug,
          p.headline,
          p.bio,
          p.tags,
          p.city,
          p.state,
          p.years,
          p.availability,
          p.contactVisibility,
          encryptUdid('+919800000001'),
          encryptUdid(p.email),
        ],
      );

      await pool.query(
        "DELETE FROM media_assets WHERE owner_id = $1 AND (object_key LIKE $2 OR object_key LIKE 'seed-assets/%')",
        [sid, `${sid}/gallery/seed-%`],
      );
      const galleryAssetsBySlug: Record<string, string[]> = {
        'meera-blue-pottery': ['blue-pottery-tea-set.jpg', 'ceramic-tealight-holders.jpg', 'rajasthani-folk-dance.jpg'],
        'arjun-verma-sitar': ['classical-sitar-concert.jpg', 'event-anchoring.jpg', 'rajasthani-folk-dance.jpg'],
        'kavita-accessible-design': ['braille-greeting-kit.jpg', 'madhubani-wall-painting.jpg', 'banana-chips.jpg'],
      };
      const galleryAssets = galleryAssetsBySlug[p.slug] ?? ['blue-pottery-tea-set.jpg', 'bamboo-desk-organizer.jpg', 'beeswax-diwali-candles.jpg'];
      for (let i = 0; i < galleryAssets.length; i++) {
        await ensureSeedMediaAsset(sid, 'GALLERY', galleryAssets[i]!, `${p.displayName} portfolio sample ${i + 1}`, i);
      }

      if (p.isPerformer) {
        await pool.query('DELETE FROM profile_embeds WHERE seller_id = $1', [sid]);
        await pool.query(
          `INSERT INTO profile_embeds (seller_id, host, original_url, embed_url, title, transcript_url, description, sort_order)
           VALUES ($1, 'YOUTUBE', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0', 'Evening Raga Yaman Solo Performance', 'https://example.com/transcripts/yaman', '12-minute live classical sitar recital with acoustic accompaniment.', 0)`,
          [sid],
        );
      }
    }

    // Phase 4 seed: Product & Service categories + 6 products & 3 services across all price modes
    const productCategories = [
      { en: 'Chocolates', hi: 'चॉकलेट' },
      { en: 'Gift Hampers', hi: 'उपहार हैम्पर' },
      { en: 'Paintings', hi: 'चित्रकला' },
      { en: 'Art & Craft', hi: 'कला और शिल्प' },
      { en: 'Decoration Items', hi: 'सजावट सामग्री' },
      { en: 'Food Products', hi: 'खाद्य उत्पाद' },
    ] as const;
    const serviceCategories = [
      { en: 'Anchoring', hi: 'एंकरिंग / मंच संचालन' },
      { en: 'Singing', hi: 'गायन' },
      { en: 'Dancing', hi: 'नृत्य' },
    ] as const;

    const categoryIds = new Map<string, string>();
    for (const c of productCategories) {
      const cRes = await pool.query<{ category_id: string }>(
        `INSERT INTO categories (type, name_en, name_hi, active)
         VALUES ('PRODUCT', $1, $2, TRUE)
         ON CONFLICT (type, name_en) DO UPDATE SET name_hi = EXCLUDED.name_hi, active = TRUE
         RETURNING category_id`,
        [c.en, c.hi],
      );
      if (cRes.rows[0]) categoryIds.set(`PRODUCT:${c.en}`, cRes.rows[0].category_id);
    }
    for (const c of serviceCategories) {
      const cRes = await pool.query<{ category_id: string }>(
        `INSERT INTO categories (type, name_en, name_hi, active)
         VALUES ('SERVICE', $1, $2, TRUE)
         ON CONFLICT (type, name_en) DO UPDATE SET name_hi = EXCLUDED.name_hi, active = TRUE
         RETURNING category_id`,
        [c.en, c.hi],
      );
      if (cRes.rows[0]) categoryIds.set(`SERVICE:${c.en}`, cRes.rows[0].category_id);
    }

    const sellerLookup = await pool.query<{ seller_id: string; slug: string }>(
      "SELECT seller_id, slug FROM seller_profiles WHERE slug IN ('meera-blue-pottery', 'arjun-verma-sitar', 'kavita-accessible-design')",
    );
    const sellerBySlug = new Map(sellerLookup.rows.map((r) => [r.slug, r.seller_id]));
    const meeraId = sellerBySlug.get('meera-blue-pottery');
    const arjunId = sellerBySlug.get('arjun-verma-sitar');
    const kavitaId = sellerBySlug.get('kavita-accessible-design');

    if (meeraId && arjunId && kavitaId) {
      await pool.query('DELETE FROM listings WHERE seller_id IN ($1, $2, $3)', [meeraId, arjunId, kavitaId]);

      const seedListings: Array<{
        sellerId: string;
        type: 'PRODUCT' | 'SERVICE';
        categoryKey: string;
        title: string;
        description: string;
        tags: string[];
        priceMode: 'PUBLIC_FIXED' | 'STARTING_FROM_RANGE' | 'MASKED';
        priceMin: number | null;
        priceMax: number | null;
        priceUnit: 'PER_PIECE' | 'PER_KG' | 'PER_HOUR' | 'PER_EVENT' | null;
        imageFile: string;
        moq?: number;
        leadTimeDays?: number;
        shippingScope?: 'LOCAL_CITY' | 'WITHIN_STATE' | 'PAN_INDIA' | 'PICKUP_ONLY';
        corporateBulk?: boolean;
        customization?: boolean;
        bulkCapacity?: number;
        fssai?: string | null;
        travelRadiusKm?: number;
        onlineOnly?: boolean;
        eventTypes?: string[];
        groupSize?: string;
        duration?: string;
        sampleLinks?: Array<{ host: string; originalUrl: string; embedUrl: string; title: string }>;
        city: string;
        state: string;
      }> = [
        {
          sellerId: meeraId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Art & Craft',
          title: 'Hand-Painted Jaipur Blue Pottery Tea Set',
          description: 'Traditional lead-free glazed blue pottery teapot with 4 cups, ideal for festive gifting.',
          tags: ['blue pottery', 'tea set', 'handmade'],
          priceMode: 'PUBLIC_FIXED',
          priceMin: 1850,
          priceMax: null,
          priceUnit: 'PER_PIECE',
          imageFile: 'blue-pottery-tea-set.jpg',
          moq: 1,
          leadTimeDays: 5,
          shippingScope: 'PAN_INDIA',
          corporateBulk: true,
          customization: true,
          bulkCapacity: 150,
          city: 'Jaipur',
          state: 'Rajasthan',
        },
        {
          sellerId: meeraId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Decoration Items',
          title: 'Festive Ceramic Tealight Holder Set (Pack of 6)',
          description: 'Artisan ceramic diyas and tealight holders in cobalt blue motifs.',
          tags: ['diwali', 'decor', 'ceramic'],
          priceMode: 'STARTING_FROM_RANGE',
          priceMin: 450,
          priceMax: 1200,
          priceUnit: 'PER_PIECE',
          imageFile: 'ceramic-tealight-holders.jpg',
          moq: 5,
          leadTimeDays: 4,
          shippingScope: 'PAN_INDIA',
          corporateBulk: true,
          customization: false,
          bulkCapacity: 500,
          city: 'Jaipur',
          state: 'Rajasthan',
        },
        {
          sellerId: kavitaId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Gift Hampers',
          title: 'Inclusive Braille Greeting & Corporate Welcome Kit',
          description: 'Custom embossed Braille greeting cards paired with tactile stationery notebooks.',
          tags: ['braille', 'corporate hamper', 'inclusive'],
          priceMode: 'MASKED',
          priceMin: 950,
          priceMax: null,
          priceUnit: 'PER_PIECE',
          imageFile: 'braille-greeting-kit.jpg',
          moq: 10,
          leadTimeDays: 7,
          shippingScope: 'PAN_INDIA',
          corporateBulk: true,
          customization: true,
          bulkCapacity: 300,
          city: 'Kochi',
          state: 'Kerala',
        },
        {
          sellerId: kavitaId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Paintings',
          title: 'Tactile Mixed-Media Canvas Artwork',
          description: 'Textured acrylic canvas painting designed for both visual and tactile appreciation.',
          tags: ['painting', 'tactile art', 'canvas'],
          priceMode: 'PUBLIC_FIXED',
          priceMin: 3200,
          priceMax: null,
          priceUnit: 'PER_PIECE',
          imageFile: 'tactile-canvas-art.svg',
          moq: 1,
          leadTimeDays: 10,
          shippingScope: 'WITHIN_STATE',
          corporateBulk: false,
          customization: true,
          city: 'Kochi',
          state: 'Kerala',
        },
        {
          sellerId: meeraId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Food Products',
          title: 'Artisanal Roasted Almond Dark Chocolates (250g)',
          description: 'Small-batch dark chocolates crafted with roasted almonds and natural jaggery.',
          tags: ['chocolates', 'food', 'gifting'],
          priceMode: 'PUBLIC_FIXED',
          priceMin: 680,
          priceMax: null,
          priceUnit: 'PER_KG',
          imageFile: 'almond-dark-chocolates.jpg',
          moq: 2,
          leadTimeDays: 3,
          shippingScope: 'LOCAL_CITY',
          corporateBulk: true,
          customization: true,
          bulkCapacity: 100,
          fssai: '21524001001234',
          city: 'Jaipur',
          state: 'Rajasthan',
        },
        {
          sellerId: kavitaId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Food Products',
          title: 'Homemade Spiced Banana Chips (500g Pack)',
          description: 'Traditional Kerala-style crisp banana chips prepared in cold-pressed coconut oil.',
          tags: ['snacks', 'kerala', 'homemade'],
          priceMode: 'STARTING_FROM_RANGE',
          priceMin: 240,
          priceMax: 420,
          priceUnit: 'PER_KG',
          imageFile: 'banana-chips.jpg',
          moq: 1,
          leadTimeDays: 2,
          shippingScope: 'PAN_INDIA',
          corporateBulk: false,
          customization: false,
          fssai: null,
          city: 'Kochi',
          state: 'Kerala',
        },
        {
          sellerId: meeraId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Gift Hampers',
          title: 'Hand-Poured Marigold Beeswax Candle Gift Hamper',
          description: 'Eco-friendly soy and beeswax amber jar candles infused with dried marigold petals in a festive hamper box.',
          tags: ['candles', 'gift hamper', 'diwali', 'beeswax'],
          priceMode: 'PUBLIC_FIXED',
          priceMin: 1250,
          priceMax: null,
          priceUnit: 'PER_PIECE',
          imageFile: 'beeswax-diwali-candles.jpg',
          moq: 4,
          leadTimeDays: 4,
          shippingScope: 'PAN_INDIA',
          corporateBulk: true,
          customization: true,
          bulkCapacity: 250,
          city: 'Jaipur',
          state: 'Rajasthan',
        },
        {
          sellerId: kavitaId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Paintings',
          title: 'Hand-Painted Madhubani Tree of Life Wall Panel',
          description: 'Traditional natural-pigment Madhubani folk painting on handmade deckled paper, ready for framing.',
          tags: ['madhubani', 'painting', 'folk art'],
          priceMode: 'STARTING_FROM_RANGE',
          priceMin: 2400,
          priceMax: 6500,
          priceUnit: 'PER_PIECE',
          imageFile: 'madhubani-wall-painting.jpg',
          moq: 1,
          leadTimeDays: 6,
          shippingScope: 'PAN_INDIA',
          corporateBulk: false,
          customization: true,
          city: 'Kochi',
          state: 'Kerala',
        },
        {
          sellerId: kavitaId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Art & Craft',
          title: 'Handwoven Eco Bamboo Desk & Pen Organizer Set',
          description: 'Sustainable handwoven bamboo pen stand and desk stationery tray crafted for offices and home studios.',
          tags: ['bamboo', 'desk organizer', 'sustainable', 'craft'],
          priceMode: 'PUBLIC_FIXED',
          priceMin: 790,
          priceMax: null,
          priceUnit: 'PER_PIECE',
          imageFile: 'bamboo-desk-organizer.jpg',
          moq: 2,
          leadTimeDays: 5,
          shippingScope: 'PAN_INDIA',
          corporateBulk: true,
          customization: true,
          bulkCapacity: 180,
          city: 'Kochi',
          state: 'Kerala',
        },
        {
          sellerId: meeraId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Decoration Items',
          title: 'Handcrafted Festive Marigold & Brass Bell Door Toran',
          description: 'Reusable cloth marigold and beaded festive doorway garland accented with delicate brass bells.',
          tags: ['toran', 'decor', 'festive', 'handmade'],
          priceMode: 'PUBLIC_FIXED',
          priceMin: 920,
          priceMax: null,
          priceUnit: 'PER_PIECE',
          imageFile: 'brass-toran-decor.jpg',
          moq: 2,
          leadTimeDays: 3,
          shippingScope: 'PAN_INDIA',
          corporateBulk: true,
          customization: false,
          bulkCapacity: 200,
          city: 'Jaipur',
          state: 'Rajasthan',
        },
        {
          sellerId: kavitaId,
          type: 'PRODUCT',
          categoryKey: 'PRODUCT:Chocolates',
          title: 'Jaggery & Roasted Millet Cocoa Energy Truffles',
          description: 'Healthy preservative-free millet and dark cacao truffles sweetened naturally with palm jaggery.',
          tags: ['chocolates', 'truffles', 'jaggery', 'millet'],
          priceMode: 'PUBLIC_FIXED',
          priceMin: 540,
          priceMax: null,
          priceUnit: 'PER_PIECE',
          imageFile: 'millet-energy-truffles.jpg',
          moq: 2,
          leadTimeDays: 3,
          shippingScope: 'PAN_INDIA',
          corporateBulk: true,
          customization: false,
          bulkCapacity: 150,
          city: 'Kochi',
          state: 'Kerala',
        },
        {
          sellerId: arjunId,
          type: 'SERVICE',
          categoryKey: 'SERVICE:Singing',
          title: 'Hindustani Classical Sitar & Vocal Concert',
          description: 'Live classical sitar and devotional vocal recital for cultural evenings and corporate galas.',
          tags: ['sitar', 'classical', 'live music'],
          priceMode: 'STARTING_FROM_RANGE',
          priceMin: 12000,
          priceMax: 35000,
          priceUnit: 'PER_EVENT',
          imageFile: 'classical-sitar-concert.jpg',
          travelRadiusKm: 500,
          onlineOnly: false,
          eventTypes: ['Corporate', 'Wedding', 'School/College', 'Community'],
          groupSize: '1-3 artists',
          duration: '60-120 mins',
          sampleLinks: [
            {
              host: 'YOUTUBE',
              originalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
              embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
              title: 'Raga Yaman Live Recital',
            },
          ],
          city: 'Lucknow',
          state: 'Uttar Pradesh',
        },
        {
          sellerId: arjunId,
          type: 'SERVICE',
          categoryKey: 'SERVICE:Anchoring',
          title: 'Bilingual Corporate Event Anchoring (EN/HI)',
          description: 'Experienced bilingual emcee and host for inclusive conferences, town halls, and awards nights.',
          tags: ['anchoring', 'emcee', 'bilingual'],
          priceMode: 'MASKED',
          priceMin: 15000,
          priceMax: null,
          priceUnit: 'PER_EVENT',
          imageFile: 'event-anchoring.jpg',
          travelRadiusKm: 0,
          onlineOnly: true,
          eventTypes: ['Corporate', 'School/College', 'Community'],
          groupSize: 'Solo',
          duration: '2-4 hours',
          sampleLinks: [
            {
              host: 'VIMEO',
              originalUrl: 'https://vimeo.com/123456789',
              embedUrl: 'https://player.vimeo.com/video/123456789?dnt=1',
              title: 'Inclusive Summit Hosting Reel',
            },
          ],
          city: 'Lucknow',
          state: 'Uttar Pradesh',
        },
        {
          sellerId: meeraId,
          type: 'SERVICE',
          categoryKey: 'SERVICE:Dancing',
          title: 'Rajasthani Folk & Inclusive Dance Showcase',
          description: 'Choreographed cultural folk performance troupe celebrating Rajasthani heritage.',
          tags: ['folk dance', 'cultural', 'performance'],
          priceMode: 'PUBLIC_FIXED',
          priceMin: 18000,
          priceMax: null,
          priceUnit: 'PER_EVENT',
          imageFile: 'rajasthani-folk-dance.jpg',
          travelRadiusKm: 300,
          onlineOnly: false,
          eventTypes: ['Wedding', 'Corporate', 'Community'],
          groupSize: '4-6 performers',
          duration: '45 mins',
          sampleLinks: [
            {
              host: 'YOUTUBE',
              originalUrl: 'https://youtu.be/dQw4w9WgXcQ',
              embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
              title: 'Folk Dance Stage Highlights',
            },
          ],
          city: 'Jaipur',
          state: 'Rajasthan',
        },
      ];

      for (const l of seedListings) {
        const catId = categoryIds.get(l.categoryKey);
        if (!catId) continue;

        const mediaId = await ensureSeedMediaAsset(l.sellerId, 'LISTING', l.imageFile, `${l.title} preview image`, 0);

        const ins = await pool.query<{ listing_id: string }>(
          `INSERT INTO listings (
             seller_id, type, category_id, title, description, tags, status,
             price_mode, price_min, price_max, price_unit,
             moq, lead_time_days, shipping_scope, corporate_bulk_available, customization_available, bulk_capacity_per_month, fssai_number,
             travel_radius_km, online_only, event_types, group_size_range, duration_range, sample_links,
             city, state
           ) VALUES (
             $1,$2,$3,$4,$5,$6,'ACTIVE',
             $7,$8,$9,$10,
             $11,$12,$13,$14,$15,$16,$17,
             $18,$19,$20,$21,$22,$23::jsonb,
             $24,$25
           ) RETURNING listing_id`,
          [
            l.sellerId,
            l.type,
            catId,
            l.title,
            l.description,
            l.tags,
            l.priceMode,
            l.priceMin,
            l.priceMax,
            l.priceUnit,
            l.moq ?? null,
            l.leadTimeDays ?? null,
            l.shippingScope ?? null,
            l.corporateBulk ?? false,
            l.customization ?? false,
            l.bulkCapacity ?? null,
            l.fssai ?? null,
            l.travelRadiusKm ?? null,
            l.onlineOnly ?? false,
            l.eventTypes ?? [],
            l.groupSize ?? null,
            l.duration ?? null,
            JSON.stringify(l.sampleLinks ?? []),
            l.city,
            l.state,
          ],
        );
        if (ins.rows[0]) {
          await pool.query(
            'INSERT INTO listing_images (listing_id, media_id, sort_order) VALUES ($1, $2, 0)',
            [ins.rows[0].listing_id, mediaId],
          );
        }
      }
    }

    // Phase 6 seed: Corporate buyer + inquiries in all 5 states (SUBMITTED, ACCEPTED, DECLINED, EXPIRED, REPORTED)
    const corpHash = await hashPassword('BuyerPassword123!');
    await pool.query(
      `INSERT INTO users (role, email, email_verified, mobile, mobile_verified, password_hash, display_name, buyer_type, org_name, gstin, designation, account_status, preferred_language, city, state)
       VALUES ('BUYER', 'corporate-buyer@divyang-marketplace.local', TRUE, '+919811112222', TRUE, $1, 'Vikram Procurement', 'CORPORATE', 'Naya Horizons CSR Ltd', '27AAACN1234F1Z5', 'CSR Head', 'ACTIVE', 'en', 'Mumbai', 'Maharashtra')
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [corpHash],
    );
    await pool.query(
      "UPDATE users SET mobile = COALESCE(mobile, '+919811110000'), mobile_verified = TRUE WHERE email = 'buyer@divyang-marketplace.local'",
    );

    const buyerRes = await pool.query<{ user_id: string; email: string }>(
      "SELECT user_id, email FROM users WHERE email IN ('buyer@divyang-marketplace.local', 'corporate-buyer@divyang-marketplace.local')",
    );
    const indBuyerId = buyerRes.rows.find((r) => r.email === 'buyer@divyang-marketplace.local')?.user_id;
    const corpBuyerId = buyerRes.rows.find((r) => r.email === 'corporate-buyer@divyang-marketplace.local')?.user_id;

    if (meeraId && arjunId && kavitaId && indBuyerId && corpBuyerId) {
      await pool.query('DELETE FROM inquiries WHERE buyer_id IN ($1, $2)', [indBuyerId, corpBuyerId]);
      const listingRes = await pool.query<{ listing_id: string; seller_id: string }>(
        'SELECT listing_id, seller_id FROM listings WHERE seller_id IN ($1, $2, $3) LIMIT 3',
        [meeraId, arjunId, kavitaId],
      );
      const listingForSeller = new Map(listingRes.rows.map((r) => [r.seller_id, r.listing_id]));

      const buyerSnapshot = encryptUdid(
        JSON.stringify({ name: 'Asha Buyer', mobile: '+919811110000', email: 'buyer@divyang-marketplace.local' }),
      );
      const corpSnapshot = encryptUdid(
        JSON.stringify({
          name: 'Vikram Procurement',
          mobile: '+919811112222',
          email: 'corporate-buyer@divyang-marketplace.local',
        }),
      );

      const seedInquiries: Array<{
        buyerId: string;
        sellerId: string;
        needType: 'INDIVIDUAL' | 'CORPORATE';
        state: 'SUBMITTED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'REPORTED';
        snapshot: string;
        message: string;
        orgName?: string;
        designation?: string;
        declineReason?: string;
      }> = [
        {
          buyerId: corpBuyerId,
          sellerId: arjunId,
          needType: 'CORPORATE',
          state: 'SUBMITTED',
          snapshot: corpSnapshot,
          orgName: 'Naya Horizons CSR Ltd',
          designation: 'CSR Head',
          message: 'Looking for a 60-minute classical sitar recital for our annual inclusion summit in Mumbai next month.',
        },
        {
          buyerId: indBuyerId,
          sellerId: kavitaId,
          needType: 'INDIVIDUAL',
          state: 'ACCEPTED',
          snapshot: buyerSnapshot,
          message: 'Interested in ordering 25 custom Braille greeting cards for a family milestone celebration.',
        },
        {
          buyerId: indBuyerId,
          sellerId: meeraId,
          needType: 'INDIVIDUAL',
          state: 'DECLINED',
          snapshot: buyerSnapshot,
          declineReason: 'SCHEDULE_FULL',
          message: 'Would like 40 custom ceramic tealight holders with gold borders by Friday.',
        },
        {
          buyerId: corpBuyerId,
          sellerId: kavitaId,
          needType: 'CORPORATE',
          state: 'EXPIRED',
          snapshot: corpSnapshot,
          orgName: 'Naya Horizons CSR Ltd',
          designation: 'CSR Head',
          message: 'Requesting quote for 200 inclusive corporate welcome kits for new hires.',
        },
        {
          buyerId: indBuyerId,
          sellerId: arjunId,
          needType: 'INDIVIDUAL',
          state: 'REPORTED',
          snapshot: buyerSnapshot,
          message: 'Sample reported inquiry entry retained for moderation audit verification.',
        },
      ];

      for (const inq of seedInquiries) {
        const inqId = crypto.randomUUID();
        const isAccepted = inq.state === 'ACCEPTED';
        const isExpired = inq.state === 'EXPIRED';
        await pool.query(
          `INSERT INTO inquiries (
             inquiry_id, buyer_id, seller_id, listing_id, need_type, quantity, location_city, location_state,
             budget_inr, message, preferred_channel, org_name, designation, buyer_contact_snapshot_enc,
             state, decline_reason, revealed_channels, responded_at, contact_revealed_at, expires_at
           ) VALUES (
             $1,$2,$3,$4,$5,10,'Jaipur','Rajasthan',
             15000,$6,'email',$7,$8,$9,
             $10::inquiry_state,$11,$12,
             CASE WHEN $10::text <> 'SUBMITTED' THEN NOW() ELSE NULL END,
             CASE WHEN $13 THEN NOW() ELSE NULL END,
             CASE WHEN $14 THEN NOW() - INTERVAL '1 day' ELSE NOW() + INTERVAL '7 days' END
           )`,
          [
            inqId,
            inq.buyerId,
            inq.sellerId,
            listingForSeller.get(inq.sellerId) ?? null,
            inq.needType,
            inq.message,
            inq.orgName ?? null,
            inq.designation ?? null,
            inq.snapshot,
            inq.state,
            inq.declineReason ?? null,
            isAccepted ? ['phone', 'email'] : [],
            isAccepted,
            isExpired,
          ],
        );
        if (isAccepted) {
          await pool.query(
            'INSERT INTO contact_reveal_events (inquiry_id, buyer_id, seller_id, channels) VALUES ($1, $2, $3, $4)',
            [inqId, inq.buyerId, inq.sellerId, ['phone', 'email']],
          );
        }
      }
    }

    // Phase 7 seed: Reviewer & Moderator admins + Reports in every state/priority across 7/30/90d
    await pool.query("UPDATE users SET admin_scope = 'SUPER_ADMIN' WHERE email IN ('admin@able.in', 'admin@divyang-marketplace.local')");
    const adminPwdHash = await hashPassword('AdminPassword123!');
    const scopedAdmins = [
      { email: 'reviewer@divyang-marketplace.local', name: 'UDID Reviewer', scope: 'REVIEWER' },
      { email: 'moderator@divyang-marketplace.local', name: 'Trust Moderator', scope: 'MODERATOR' },
    ] as const;
    for (const adm of scopedAdmins) {
      await pool.query(
        `INSERT INTO users (role, admin_scope, email, email_verified, password_hash, display_name, account_status, preferred_language, mfa_secret_enc, city, state)
         VALUES ('ADMIN', $1, $2, TRUE, $3, $4, 'ACTIVE', 'en', $5, 'Delhi', 'Delhi')
         ON CONFLICT (email) DO UPDATE SET admin_scope = EXCLUDED.admin_scope, password_hash = EXCLUDED.password_hash`,
        [adm.scope, adm.email, adminPwdHash, adm.name, ADMIN_TOTP_SECRET],
      );
    }

    const adminUsersRes = await pool.query<{ user_id: string; email: string }>(
      "SELECT user_id, email FROM users WHERE email IN ('admin@able.in', 'admin@divyang-marketplace.local', 'moderator@divyang-marketplace.local')",
    );
    const superAdminId =
      adminUsersRes.rows.find((r) => r.email === 'admin@able.in')?.user_id ??
      adminUsersRes.rows.find((r) => r.email === 'admin@divyang-marketplace.local')?.user_id;
    const modAdminId = adminUsersRes.rows.find((r) => r.email === 'moderator@divyang-marketplace.local')?.user_id;

    if (indBuyerId && corpBuyerId && meeraId && arjunId && superAdminId && modAdminId) {
      await pool.query("DELETE FROM reports WHERE reference_code LIKE 'RPT-SEED-%'");
      const seedReports = [
        {
          ref: 'RPT-SEED-01',
          reporterId: indBuyerId,
          targetType: 'LISTING',
          targetId: meeraId,
          reason: 'FRAUD',
          priority: 'P1',
          status: 'OPEN',
          daysAgo: 2,
          note: 'Suspicious pricing mismatch reported for review.',
          decidedBy: null,
          actionTaken: null,
        },
        {
          ref: 'RPT-SEED-02',
          reporterId: corpBuyerId,
          targetType: 'INQUIRY',
          targetId: arjunId,
          reason: 'ABUSIVE',
          priority: 'P1',
          status: 'IN_REVIEW',
          daysAgo: 1,
          note: 'Abusive language flagged during review.',
          decidedBy: null,
          actionTaken: null,
        },
        {
          ref: 'RPT-SEED-03',
          reporterId: indBuyerId,
          targetType: 'PROFILE',
          targetId: arjunId,
          reason: 'SPAM',
          priority: 'P2',
          status: 'ACTIONED',
          daysAgo: 12,
          note: 'Repeated promotional text removed after warning.',
          decidedBy: modAdminId,
          actionTaken: 'WARN',
        },
        {
          ref: 'RPT-SEED-04',
          reporterId: corpBuyerId,
          targetType: 'USER',
          targetId: meeraId,
          reason: 'OTHER',
          priority: 'P2',
          status: 'DISMISSED',
          daysAgo: 25,
          note: 'Verified no policy violation occurred.',
          decidedBy: modAdminId,
          actionTaken: 'DISMISS',
        },
        {
          ref: 'RPT-SEED-05',
          reporterId: indBuyerId,
          targetType: 'USER',
          targetId: arjunId,
          reason: 'FAKE_DISABILITY_CLAIM',
          priority: 'P1',
          status: 'APPEALED',
          daysAgo: 40,
          note: 'Seller submitted supporting UDID clarification for appeal.',
          decidedBy: modAdminId,
          actionTaken: 'WARN',
        },
      ] as const;

      for (const r of seedReports) {
        const openedAt = new Date(Date.now() - r.daysAgo * 86400_000).toISOString();
        const resolvedAt =
          r.status === 'ACTIONED' || r.status === 'DISMISSED'
            ? new Date(Date.now() - (r.daysAgo - 1) * 86400_000).toISOString()
            : null;
        await pool.query(
          `INSERT INTO reports (
             reference_code, reporter_id, target_type, target_id, reason_code, note,
             priority, status, assigned_admin_id, action_taken, resolution_note, decided_by_admin_id,
             appeal_note, appealed_at, opened_at, first_response_at, resolved_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
          [
            r.ref,
            r.reporterId,
            r.targetType,
            r.targetId,
            r.reason,
            r.note,
            r.priority,
            r.status,
            modAdminId,
            r.actionTaken,
            r.actionTaken ? `Seeded resolution: ${r.note}` : null,
            r.decidedBy,
            r.status === 'APPEALED' ? 'Requesting second-reviewer check of documentation.' : null,
            r.status === 'APPEALED' ? new Date().toISOString() : null,
            openedAt,
            r.status !== 'OPEN' ? openedAt : null,
            resolvedAt,
          ],
        );
      }
    }

    const indexedCount = await rebuildSearchIndex(pool);
    console.log(`Seeded Admin roles, Buyers, Sellers, Phase 3-7 records, and indexed ${indexedCount} listings.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
