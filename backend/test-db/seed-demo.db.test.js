import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed as seedCategories } from '../seeds/001_categories.js';
import { seed as seedPhase1eDemo } from '../seeds/002_phase1e_demo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_DB_URL =
  process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:5432/able_test';

describe('Live PostgreSQL 18 Phase 1e idempotent demo seed', () => {
  let db;
  let tempRoot;
  let origMediaDir;
  let origUdidDir;

  beforeAll(async () => {
    db = knex({
      client: 'pg',
      connection: TEST_DB_URL,
      migrations: {
        directory: path.resolve(__dirname, '../migrations'),
      },
    });
    await db.migrate.latest();
  });

  beforeEach(async () => {
    await db.raw(
      'TRUNCATE TABLE inquiries, listing_images, listings, media_assets, notifications, verification_flags, udid_verifications, sessions, otp_challenges, consent_records, seller_profiles, users RESTART IDENTITY CASCADE;',
    );
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'able-1e-seed-'));
    origMediaDir = process.env.MEDIA_STORAGE_DIR;
    origUdidDir = process.env.UDID_STORAGE_DIR;
    process.env.MEDIA_STORAGE_DIR = path.join(tempRoot, 'media-public');
    process.env.UDID_STORAGE_DIR = path.join(tempRoot, 'udid-private');
  });

  afterAll(async () => {
    if (origMediaDir === undefined) delete process.env.MEDIA_STORAGE_DIR;
    else process.env.MEDIA_STORAGE_DIR = origMediaDir;
    if (origUdidDir === undefined) delete process.env.UDID_STORAGE_DIR;
    else process.env.UDID_STORAGE_DIR = origUdidDir;
    if (db) await db.destroy();
    if (tempRoot) await fs.rm(tempRoot, { recursive: true, force: true });
  });

  it('seeds categories and demo showcase records idempotently on repeat runs', async () => {
    await seedCategories(db);
    await seedPhase1eDemo(db);
    await seedCategories(db);
    await seedPhase1eDemo(db);

    const [{ cnt: userCount }] = await db('users').count('* as cnt');
    const [{ cnt: listingCount }] = await db('listings').count('* as cnt');
    const [{ cnt: inquiryCount }] = await db('inquiries').count('* as cnt');

    expect(Number(userCount)).toBe(6);
    expect(Number(listingCount)).toBe(3);
    expect(Number(inquiryCount)).toBe(1);
  });
});
