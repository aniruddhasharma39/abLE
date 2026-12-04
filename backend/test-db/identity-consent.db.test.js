import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CONSENT_PURPOSES, USER_ROLES } from '@divyang/shared';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createConsoleEmailProvider } from '../src/providers/email/index.js';
import { createConsoleSmsProvider } from '../src/providers/sms/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_DB_URL =
  process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:5432/able_test';

async function ensureTestDatabase() {
  const target = new URL(TEST_DB_URL);
  const dbName = target.pathname.replace(/^\//, '');
  const adminUrl = new URL(target.toString());
  adminUrl.pathname = '/postgres';

  const client = new pg.Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (res.rowCount === 0) {
      await client.query(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await client.end();
  }
}

describe('Live PostgreSQL 18 Phase 1a integration', () => {
  let db;
  let app;
  let emailSink;
  let smsSink;

  beforeAll(async () => {
    await ensureTestDatabase();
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
      'TRUNCATE TABLE sessions, otp_challenges, consent_records, seller_profiles, users RESTART IDENTITY CASCADE;',
    );
    emailSink = [];
    smsSink = [];
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', DATABASE_URL: TEST_DB_URL }),
      db,
      emailProvider: createConsoleEmailProvider({ sink: emailSink }),
      smsProvider: createConsoleSmsProvider({ sink: smsSink }),
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (db) await db.destroy();
  });

  it('persists Buyer registration, OTP verification, session, and 403 audit log in PostgreSQL', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'Live Postgres Buyer',
        email: 'pgbuyer@example.com',
        password: 'PgPassword123',
        buyerType: 'INDIVIDUAL',
        city: 'Bengaluru',
        state: 'Karnataka',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });

    expect(reg.statusCode).toBe(201);
    const { user, verificationChallenge } = reg.json();
    expect(emailSink).toHaveLength(1);

    const verified = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: verificationChallenge.challengeId,
        otp: emailSink[0].otp,
      },
    });
    expect(verified.statusCode).toBe(200);
    const { accessToken } = verified.json();

    const forbidden = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/seller/draft',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { city: 'Mysuru' },
    });
    expect(forbidden.statusCode).toBe(403);

    const auditRows = await db('audit_logs')
      .where('actor_id', user.userId)
      .orderBy('audit_id', 'asc');
    expect(auditRows.map((r) => r.action)).toEqual([
      'USER_REGISTERED_BUYER',
      'AUTH_CHANNEL_VERIFIED',
      'AUTHZ_FORBIDDEN',
    ]);
  });

  it('enforces audit_logs append-only trigger and users.role immutability trigger in PostgreSQL', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/seller',
      payload: {
        displayName: 'Trigger Check Seller',
        dateOfBirth: '1993-02-14',
        mobile: '+919112233445',
        city: 'Pune',
        state: 'Maharashtra',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
          [CONSENT_PURPOSES.DISABILITY_VERIFICATION]: true,
        },
      },
    });
    expect(reg.statusCode).toBe(201);
    const sellerId = reg.json().user.userId;

    // audit_logs UPDATE and DELETE must fail at PostgreSQL trigger level (DM-AUD, ADR-007)
    const auditRow = await db('audit_logs').where('actor_id', sellerId).first();
    expect(auditRow).toBeDefined();

    await expect(
      db('audit_logs').where('audit_id', auditRow.audit_id).update({ action: 'TAMPERED' }),
    ).rejects.toThrow(/append-only/);

    await expect(db('audit_logs').where('audit_id', auditRow.audit_id).delete()).rejects.toThrow(
      /append-only/,
    );

    // users.role must be immutable at PostgreSQL trigger level (FR-ONB-01)
    await expect(
      db('users').where('user_id', sellerId).update({ role: USER_ROLES.ADMIN }),
    ).rejects.toThrow(/immutable/);
  });

  it('rolls back user creation in PostgreSQL when audit log write fails (SA-05)', async () => {
    const failingApp = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', DATABASE_URL: TEST_DB_URL }),
      db,
      auditLogger: {
        async log() {
          throw new Error('forced audit error');
        },
      },
    });

    const res = await failingApp.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'Rollback DB User',
        email: 'rollback-db@example.com',
        password: 'PgPassword123',
        buyerType: 'INDIVIDUAL',
        city: 'Chennai',
        state: 'Tamil Nadu',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });

    expect(res.statusCode).toBe(500);
    const persisted = await db('users').where('email', 'rollback-db@example.com').first();
    expect(persisted).toBeUndefined();
    await failingApp.close();
  });
});
