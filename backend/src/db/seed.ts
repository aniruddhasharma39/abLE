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
    console.log('Seeded Admin (TOTP: JBSWY3DPEHPK3PXP), Buyer, and Seller (DRAFT) accounts.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
