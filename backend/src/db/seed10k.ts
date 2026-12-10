import 'dotenv/config';
import crypto from 'node:crypto';
import { loadEnv } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { rebuildSearchIndex } from '../search/service.js';

async function main() {
  const env = loadEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run 10k benchmark seed in production.');
  }
  const pool = createPool(env.DATABASE_URL);
  try {
    const sellerRes = await pool.query<{ seller_id: string }>(
      "SELECT seller_id FROM seller_profiles WHERE verification_state = 'APPROVED' LIMIT 1",
    );
    const sellerId = sellerRes.rows[0]?.seller_id;
    const catRes = await pool.query<{ category_id: string }>(
      "SELECT category_id FROM categories WHERE type = 'PRODUCT' LIMIT 1",
    );
    const catId = catRes.rows[0]?.category_id;
    if (!sellerId || !catId) {
      throw new Error('Run npm run seed first so an approved seller and category exist.');
    }

    const total = 10_000;
    const batchSize = 500;
    const cities = ['Jaipur', 'Lucknow', 'Kochi', 'Pune', 'Bengaluru'];
    const states = ['Rajasthan', 'Uttar Pradesh', 'Kerala', 'Maharashtra', 'Karnataka'];

    for (let offset = 0; offset < total; offset += batchSize) {
      const values: string[] = [];
      const params: unknown[] = [];
      for (let i = 0; i < batchSize; i++) {
        const idx = offset + i;
        const cIdx = idx % cities.length;
        const base = params.length;
        params.push(
          crypto.randomUUID(),
          sellerId,
          catId,
          `Artisan Gift Item #${idx + 1}`,
          `Benchmark listing ${idx + 1} for search throughput verification.`,
          cities[cIdx],
          states[cIdx],
          (idx % 20 + 1) * 100,
        );
        values.push(
          `($${base + 1}, $${base + 2}, 'PRODUCT', $${base + 3}, $${base + 4}, $${base + 5}, ARRAY['benchmark','craft'], 'ACTIVE', 'PUBLIC_FIXED', $${base + 8}, 'PER_PIECE', $${base + 6}, $${base + 7})`,
        );
      }
      await pool.query(
        `INSERT INTO listings (listing_id, seller_id, type, category_id, title, description, tags, status, price_mode, price_min, price_unit, city, state)
         VALUES ${values.join(',')}`,
        params,
      );
    }

    const indexed = await rebuildSearchIndex(pool);
    console.log(`Seeded 10,000 benchmark listings; indexed ${indexed} total listings.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
