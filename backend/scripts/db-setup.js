import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadEnv } from '../src/config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');

if (fs.existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

const env = loadEnv();
const targetUrl = new URL(env.DATABASE_URL);
const dbName = targetUrl.pathname.replace(/^\//, '');

if (!dbName || !/^[a-zA-Z0-9_]+$/.test(dbName)) {
  throw new Error(`Invalid target database name derived from DATABASE_URL: "${dbName}"`);
}

const adminUrl = new URL(targetUrl.toString());
adminUrl.pathname = '/postgres';

async function main() {
  const adminClient = new pg.Client({ connectionString: adminUrl.toString() });
  await adminClient.connect();
  try {
    const existing = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      dbName,
    ]);
    if (existing.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
      console.log(`Created database "${dbName}".`);
    } else {
      console.log(`Database "${dbName}" already exists.`);
    }
  } finally {
    await adminClient.end();
  }

  const targetClient = new pg.Client({ connectionString: targetUrl.toString() });
  await targetClient.connect();
  try {
    await targetClient.query('CREATE EXTENSION IF NOT EXISTS pg_trgm;');
    console.log(`Ensured pg_trgm extension is enabled in "${dbName}".`);
  } finally {
    await targetClient.end();
  }
}

main().catch((err) => {
  console.error('db:setup failed:', err.message);
  process.exit(1);
});
