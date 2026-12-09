import 'dotenv/config';
import { loadEnv } from '../config/env.js';
import { createPool } from './pool.js';
import { hashPassword } from '../auth/password.js';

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
      await pool.query(
        `INSERT INTO udid_verifications (seller_id, attempt_no, udid_number_enc, udid_number_hash, document_type, document_object_key, validity_type, valid_until, status, decided_at)
         VALUES ($1, 1, 'enc-temp', 'hash-temp-' || $1, 'UDID_CARD', 'udid-private/temp', 'TEMPORARY', $2::date, 'APPROVED', NOW())`,
        [sid, validUntil],
      );
    }

    console.log('Seeded Admin, Buyer, and Sellers (all 6 states + 6-day expiring Temporary UDID).');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
