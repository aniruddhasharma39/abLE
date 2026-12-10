import 'dotenv/config';
import crypto from 'node:crypto';
import { loadEnv } from '../config/env.js';
import { createPool } from './pool.js';
import { hashPassword } from '../auth/password.js';
import { encryptUdid } from '../udid/crypto.js';

const ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

const SEED_USERS = [
  {
    role: 'ADMIN',
    email: 'admin@divyang-marketplace.local',
    displayName: 'Platform Admin',
    password: 'AdminPassword123!',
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
  try {
    for (const user of SEED_USERS) {
      const passwordHash = await hashPassword(user.password);
      const res = await pool.query<{ user_id: string }>(
        `INSERT INTO users (role, email, email_verified, password_hash, display_name, buyer_type, account_status, preferred_language, mfa_secret_enc, city, state)
         VALUES ($1, $2, TRUE, $3, $4, $5, 'ACTIVE', 'en', $6, 'Jaipur', 'Rajasthan')
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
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
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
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

      await pool.query("DELETE FROM media_assets WHERE owner_id = $1 AND object_key LIKE $2", [
        sid,
        `${sid}/gallery/seed-%`,
      ]);
      for (let i = 1; i <= 3; i++) {
        const mediaId = crypto.randomUUID();
        await pool.query(
          `INSERT INTO media_assets (media_id, owner_id, kind, object_key, mime_type, byte_size, alt_text, suggested_alt_text, sort_order)
           VALUES ($1, $2, 'GALLERY', $3, 'image/png', 128, $4, $4, $5)`,
          [
            mediaId,
            sid,
            `${sid}/gallery/seed-${i}`,
            `${p.displayName} portfolio sample ${i}`,
            i - 1,
          ],
        );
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

    console.log('Seeded Admin, Buyer, Sellers (all 6 states), and 3 Phase 3 full profiles.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
