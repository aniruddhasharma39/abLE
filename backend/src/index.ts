import 'dotenv/config';
import { loadEnv } from './config/env.js';
import { createPool } from './db/pool.js';
import { createCloudinaryStorageAdapter, createSupabaseStorageAdapter } from './storage/adapter.js';
import { createApp } from './app.js';

const env = loadEnv();
const pool = createPool(env.DATABASE_URL);
const storage = env.CLOUDINARY_URL
  ? createCloudinaryStorageAdapter(env.CLOUDINARY_URL)
  : createSupabaseStorageAdapter(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const app = createApp({
  pool,
  storage,
  corsOrigin: env.CORS_ORIGIN,
  jwtSecret: env.JWT_SECRET,
  nodeEnv: env.NODE_ENV,
  brevo:
    env.BREVO_SENDER_EMAIL && (env.BREVO_API_KEY || (env.BREVO_SMTP_LOGIN && env.BREVO_SMTP_KEY))
      ? {
          apiKey: env.BREVO_API_KEY,
          senderEmail: env.BREVO_SENDER_EMAIL,
          senderName: env.BREVO_SENDER_NAME,
          smtpKey: env.BREVO_SMTP_KEY,
          smtpLogin: env.BREVO_SMTP_LOGIN,
        }
      : undefined,
});

app.listen(env.PORT, () => {
  console.log(`Backend listening on port ${env.PORT}`);
});
