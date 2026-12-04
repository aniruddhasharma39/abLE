import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import pg from 'pg';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ACCOUNT_STATUS,
  ADMIN_SCOPES,
  CONSENT_PURPOSES,
  CONSENT_NOTICE_VERSION,
  LANGUAGES,
  USER_ROLES,
  VERIFICATION_REJECT_REASONS,
  VERIFICATION_STATES,
  VERIFIED_BADGE_TEXT,
} from '@divyang/shared';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { newId } from '../src/common/uuid.js';
import { createConsoleEmailProvider } from '../src/providers/email/index.js';
import { createConsoleSmsProvider } from '../src/providers/sms/index.js';
import { createLocalStorageProvider } from '../src/providers/storage/index.js';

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

function buildMultipartPayload({ fields, file }) {
  const boundary = `----ableBoundary${Math.random().toString(16).slice(2)}`;
  const chunks = [];

  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }

  if (file) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.filename}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`,
      ),
    );
    chunks.push(file.buffer);
    chunks.push(Buffer.from('\r\n'));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('Live PostgreSQL 18 Phase 1b seller-verification integration', () => {
  let db;
  let app;
  let tempRoot;
  let smsSink;
  let emailSink;
  let storageProvider;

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
      'TRUNCATE TABLE notifications, verification_flags, udid_verifications, sessions, otp_challenges, consent_records, seller_profiles, users RESTART IDENTITY CASCADE;',
    );
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'able-1b-'));
    smsSink = [];
    emailSink = [];

    const env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DB_URL,
      UDID_STORAGE_DIR: path.join(tempRoot, 'udid-private'),
      MEDIA_STORAGE_DIR: path.join(tempRoot, 'media-public'),
    });

    storageProvider = createLocalStorageProvider({
      udidDir: env.UDID_STORAGE_DIR,
      mediaDir: env.MEDIA_STORAGE_DIR,
      signedUrlSecret: env.UDID_SIGNED_URL_SECRET,
      ttlSeconds: env.UDID_SIGNED_URL_TTL_SECONDS,
    });

    app = await buildApp({
      env,
      db,
      storageProvider,
      smsProvider: createConsoleSmsProvider({ sink: smsSink }),
      emailProvider: createConsoleEmailProvider({ sink: emailSink }),
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (db) await db.destroy();
    if (tempRoot) await fs.rm(tempRoot, { recursive: true, force: true });
  });

  async function registerVerifiedSeller({ name, mobile }) {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/seller',
      payload: {
        displayName: name,
        dateOfBirth: '1994-07-20',
        mobile,
        city: 'Jaipur',
        state: 'Rajasthan',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
          [CONSENT_PURPOSES.DISABILITY_VERIFICATION]: true,
        },
      },
    });
    const otpEntry = smsSink.find((s) => s.to === mobile);
    const verified = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: reg.json().verificationChallenge.challengeId,
        otp: otpEntry.otp,
      },
    });
    return verified.json();
  }

  async function seedAdminAndLogin({ email, scopes }) {
    const password = 'AdminPassword123';
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await db('users').insert({
      user_id: newId(),
      role: USER_ROLES.ADMIN,
      admin_scopes: scopes,
      email,
      email_verified: true,
      password_hash: passwordHash,
      display_name: 'Admin Reviewer',
      account_status: ACCOUNT_STATUS.ACTIVE,
      preferred_language: LANGUAGES.EN,
      consent_version: CONSENT_NOTICE_VERSION,
      consent_at: db.fn.now(),
    });
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login/password',
      payload: { email, password },
    });
    return login.json();
  }

  it('completes UDID submit -> duplicate flag -> signed URL -> reject -> resubmit -> approve flow', async () => {
    const seller1 = await registerVerifiedSeller({
      name: 'Kiran Artisan',
      mobile: '+919876500001',
    });
    const seller2 = await registerVerifiedSeller({
      name: 'Second Seller',
      mobile: '+919876500002',
    });

    const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const validMultipart = buildMultipartPayload({
      fields: {
        documentType: 'UDID_CARD',
        udidNumber: 'MH0420201234567890',
        validityType: 'PERMANENT',
      },
      file: {
        filename: 'udid.pdf',
        mimeType: 'application/pdf',
        buffer: samplePdf,
      },
    });

    // 1. Seller 1 submits UDID card
    const submit1 = await app.inject({
      method: 'POST',
      url: '/api/v1/verification/submit',
      headers: {
        authorization: `Bearer ${seller1.accessToken}`,
        'content-type': validMultipart.contentType,
      },
      payload: validMultipart.body,
    });
    expect(submit1.statusCode).toBe(201);
    const subBody = submit1.json();
    expect(subBody.verificationState).toBe(VERIFICATION_STATES.PENDING_VERIFICATION);
    expect(subBody.targetTurnaroundDays).toBe(3);
    expect(subBody.verification.maskedNumber).toBe('MH04************90');
    expect(subBody.verification.document_object_key).toBeUndefined();

    // Verify UDID stored encrypted, not plaintext
    const dbRow = await db('udid_verifications').where('seller_id', seller1.user.userId).first();
    expect(dbRow.udid_number_enc).not.toContain('MH0420201234567890');

    // 2. Seller 2 submits same UDID -> generic error + duplicate flag queued (FR-UDID-03)
    const dupMultipart = buildMultipartPayload({
      fields: {
        documentType: 'UDID_CARD',
        udidNumber: 'MH0420201234567890',
        validityType: 'PERMANENT',
      },
      file: {
        filename: 'udid2.pdf',
        mimeType: 'application/pdf',
        buffer: samplePdf,
      },
    });
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/verification/submit',
      headers: {
        authorization: `Bearer ${seller2.accessToken}`,
        'content-type': dupMultipart.contentType,
      },
      payload: dupMultipart.body,
    });
    expect(dupRes.statusCode).toBe(400);
    expect(dupRes.json().error).toBe('UDID_UNAVAILABLE');
    expect(dupRes.json().message).toBe('This UDID or certificate number cannot be used.');

    // 3. Public badge hides UDID fields completely (FR-UDID-13)
    const badgeBefore = await app.inject({
      method: 'GET',
      url: `/api/v1/verification/badge/${seller1.user.userId}`,
    });
    expect(badgeBefore.statusCode).toBe(200);
    expect(badgeBefore.json()).toEqual({
      sellerId: seller1.user.userId,
      verified: false,
      badgeText: null,
    });

    // 4. Seller & non-Reviewer Moderator denied access to Admin queue (NFR-SEC-14)
    const sellerQueueDenied = await app.inject({
      method: 'GET',
      url: '/api/v1/verification/admin/queue',
      headers: { authorization: `Bearer ${seller1.accessToken}` },
    });
    expect(sellerQueueDenied.statusCode).toBe(403);

    const moderator = await seedAdminAndLogin({
      email: 'mod@example.com',
      scopes: [ADMIN_SCOPES.MODERATOR],
    });
    const modQueueDenied = await app.inject({
      method: 'GET',
      url: '/api/v1/verification/admin/queue',
      headers: { authorization: `Bearer ${moderator.accessToken}` },
    });
    expect(modQueueDenied.statusCode).toBe(403);

    // 5. Admin Reviewer reads queue, gets signed URL, views doc, rejects without note -> 400, rejects with valid note -> 200
    const reviewer = await seedAdminAndLogin({
      email: 'reviewer@example.com',
      scopes: [ADMIN_SCOPES.REVIEWER],
    });

    const queueRes = await app.inject({
      method: 'GET',
      url: '/api/v1/verification/admin/queue',
      headers: { authorization: `Bearer ${reviewer.accessToken}` },
    });
    expect(queueRes.statusCode).toBe(200);
    const queueData = queueRes.json();
    expect(queueData.items).toHaveLength(1);
    expect(queueData.items[0].udidNumber).toBe('MH0420201234567890');
    expect(queueData.duplicateFlags).toHaveLength(1);

    const urlRes = await app.inject({
      method: 'POST',
      url: `/api/v1/verification/admin/verifications/${subBody.verification.verificationId}/document-url`,
      headers: { authorization: `Bearer ${reviewer.accessToken}` },
    });
    expect(urlRes.statusCode).toBe(200);
    expect(urlRes.json().ttlSeconds).toBeLessThanOrEqual(300);

    const docRes = await app.inject({
      method: 'GET',
      url: urlRes.json().signedUrl,
      headers: { authorization: `Bearer ${reviewer.accessToken}` },
    });
    expect(docRes.statusCode).toBe(200);
    expect(docRes.headers['cache-control']).toBe('no-store');
    expect(docRes.headers['x-watermark-reviewer']).toBe(reviewer.user.userId);
    expect(Buffer.from(docRes.rawPayload).equals(samplePdf)).toBe(true);

    // Expired signed URL must return 403 (FR-UDID-06)
    const expiredToken = storageProvider.issueSignedUdidToken({
      verificationId: subBody.verification.verificationId,
      objectKey: dbRow.document_object_key,
      reviewerId: reviewer.user.userId,
      nowMs: Date.now() - 400_000,
    }).token;
    const expiredRes = await app.inject({
      method: 'GET',
      url: `/api/v1/verification/documents?token=${encodeURIComponent(expiredToken)}`,
      headers: { authorization: `Bearer ${reviewer.accessToken}` },
    });
    expect(expiredRes.statusCode).toBe(403);

    // Reject without >=20 char note blocked
    const badReject = await app.inject({
      method: 'POST',
      url: `/api/v1/verification/admin/verifications/${subBody.verification.verificationId}/decision`,
      headers: { authorization: `Bearer ${reviewer.accessToken}` },
      payload: {
        decision: 'REJECTED',
        reasonCode: VERIFICATION_REJECT_REASONS.ILLEGIBLE,
        note: 'too short',
      },
    });
    expect(badReject.statusCode).toBe(400);

    // Valid Reject
    const rejectRes = await app.inject({
      method: 'POST',
      url: `/api/v1/verification/admin/verifications/${subBody.verification.verificationId}/decision`,
      headers: { authorization: `Bearer ${reviewer.accessToken}` },
      payload: {
        decision: 'REJECTED',
        reasonCode: VERIFICATION_REJECT_REASONS.ILLEGIBLE,
        note: 'The uploaded UDID card scan is cropped near the barcode and cannot be verified.',
      },
    });
    expect(rejectRes.statusCode).toBe(200);
    expect(rejectRes.json().verificationState).toBe(VERIFICATION_STATES.REJECTED);

    // Immutable decision: second decision on same record returns 409
    const doubleDecision = await app.inject({
      method: 'POST',
      url: `/api/v1/verification/admin/verifications/${subBody.verification.verificationId}/decision`,
      headers: { authorization: `Bearer ${reviewer.accessToken}` },
      payload: { decision: 'APPROVED' },
    });
    expect(doubleDecision.statusCode).toBe(409);

    // 6. Seller sees rejection reason and re-submits with a Temporary future-dated certificate
    const meRejected = await app.inject({
      method: 'GET',
      url: '/api/v1/verification/me',
      headers: { authorization: `Bearer ${seller1.accessToken}` },
    });
    expect(meRejected.statusCode).toBe(200);
    expect(meRejected.json().latestVerification.decisionReasonCode).toBe(
      VERIFICATION_REJECT_REASONS.ILLEGIBLE,
    );

    const futureDate = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    const resubmitPayload = buildMultipartPayload({
      fields: {
        documentType: 'DISABILITY_CERTIFICATE',
        udidNumber: 'CERT-RJ-2026-9988',
        validityType: 'TEMPORARY',
        validUntil: futureDate,
      },
      file: {
        filename: 'cert.png',
        mimeType: 'image/png',
        buffer: Buffer.from('fake-png-bytes-123456'),
      },
    });
    const resubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/verification/submit',
      headers: {
        authorization: `Bearer ${seller1.accessToken}`,
        'content-type': resubmitPayload.contentType,
      },
      payload: resubmitPayload.body,
    });
    expect(resubmit.statusCode).toBe(201);
    expect(resubmit.json().verification.attemptNo).toBe(2);
    expect(resubmit.json().verification.certificateOnly).toBe(true);

    // Approve attempt 2
    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/verification/admin/verifications/${resubmit.json().verification.verificationId}/decision`,
      headers: { authorization: `Bearer ${reviewer.accessToken}` },
      payload: { decision: 'APPROVED' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().verificationState).toBe(VERIFICATION_STATES.APPROVED);

    const badgeAfter = await app.inject({
      method: 'GET',
      url: `/api/v1/verification/badge/${seller1.user.userId}`,
    });
    expect(badgeAfter.statusCode).toBe(200);
    expect(badgeAfter.json()).toEqual({
      sellerId: seller1.user.userId,
      verified: true,
      badgeText: VERIFIED_BADGE_TEXT,
    });

    // Audit entries include submit, doc URL issue, doc view, denied expired view, reject, approve
    const auditActions = (await db('audit_logs').orderBy('audit_id', 'asc')).map((r) => r.action);
    expect(auditActions).toContain('UDID_VERIFICATION_SUBMITTED');
    expect(auditActions).toContain('UDID_DUPLICATE_FLAGGED');
    expect(auditActions).toContain('UDID_DOC_URL_ISSUED');
    expect(auditActions).toContain('UDID_DOC_VIEWED');
    expect(auditActions).toContain('UDID_DOC_VIEW_DENIED');
    expect(auditActions).toContain('UDID_VERIFICATION_REJECTED');
    expect(auditActions).toContain('UDID_VERIFICATION_APPROVED');
  });
});
