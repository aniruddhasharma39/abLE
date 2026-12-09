import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { loadEnv } from '../config/env.js';
import { createPool } from './pool.js';

const SEED_USERS = [
  {
    role: 'ADMIN',
    email: 'admin@divyang-marketplace.local',
    displayName: 'Platform Admin',
    password: 'AdminPassword123!',
    buyerType: null,
  },
  {
    role: 'BUYER',
    email: 'buyer@divyang-marketplace.local',
    displayName: 'Asha Buyer',
    password: 'BuyerPassword123!',
    buyerType: 'INDIVIDUAL',
  },
  {
    role: 'SELLER',
    email: 'seller@divyang-marketplace.local',
    displayName: 'Rohan Artisan',
    password: 'SellerPassword123!',
    buyerType: null,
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
      const passwordHash = await bcrypt.hash(user.password, 10);
      await pool.query(
        `INSERT INTO users (role, email, email_verified, password_hash, display_name, buyer_type, account_status, preferred_language)
         VALUES ($1, $2, TRUE, $3, $4, $5, 'ACTIVE', 'en')
         ON CONFLICT (email) DO NOTHING`,
        [user.role, user.email, passwordHash, user.displayName, user.buyerType],
      );
    }
    console.log('Seeded Admin, Buyer, and Seller accounts.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
