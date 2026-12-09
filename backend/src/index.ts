import 'dotenv/config';
import { loadEnv } from './config/env.js';
import { createPool } from './db/pool.js';
import { createSupabaseStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';

const env = loadEnv();
const pool = createPool(env.DATABASE_URL);
const storage = createSupabaseStorageAdapter(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const app = createApp({
  pool,
  storage,
  corsOrigin: env.CORS_ORIGIN,
  jwtSecret: env.JWT_SECRET,
  nodeEnv: env.NODE_ENV,
});

app.listen(env.PORT, () => {
  console.log(`Backend listening on port ${env.PORT}`);
});
