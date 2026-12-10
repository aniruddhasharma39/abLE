import 'dotenv/config';
import { loadEnv } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { rebuildSearchIndex } from '../search/service.js';

async function main() {
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL);
  try {
    const count = await rebuildSearchIndex(pool);
    console.log(`Search index rebuilt cleanly (${count} active approved listings indexed).`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
