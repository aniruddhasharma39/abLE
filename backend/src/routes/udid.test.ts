import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import { signAccessToken } from '../auth/tokens.js';
import { createMemoryStorageAdapter } from '../storage/adapter.js';
import { hashUdid } from '../udid/crypto.js';
import { runUdidPrechecks, type MalwareScanner } from '../udid/precheck.js';
import { runExpiryJob } from '../jobs/expiry.js';
import { createDevNotificationProvider } from '../notifications/provider.js';

const JWT_SECRET = 'test-jwt-secret-key-123456';
const VALID_JPG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]).toString('base64');

describe('Phase 2 UDID Verification Routes (T2-01..T2-05)', () => {
  function makeMockPool(opts: {
    sellerState?: string;
    duplicateFound?: boolean;
    queueRows?: Array<Record<string, unknown>>;
    adminScope?: string;
  } = {}) {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const pool = {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        queries.push({ sql, params });

        if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
          const userId = params[0];
          if (userId === 'reviewer-1') {
            return {
              rows: [
                {
                  account_status: 'ACTIVE',
                  role: 'ADMIN',
                  admin_scope: opts.adminScope ?? 'REVIEWER',
                  verification_state: null,
                },
              ],
            };
          }
          return {
            rows: [
              {
                account_status: 'ACTIVE',
                role: 'SELLER',
                verification_state: opts.sellerState ?? 'DRAFT',
              },
            ],
          };
        }

        if (sql.includes('SELECT admin_scope FROM users')) {
          return { rows: [{ admin_scope: opts.adminScope ?? 'REVIEWER' }] };
        }

        if (sql.includes('SELECT 1 FROM role_capabilities')) {
          return { rows: [{ '?column?': 1 }] };
        }

        if (sql.includes('FROM udid_verifications uv') && sql.includes('uv.udid_number_hash = $1')) {
          return {
            rows: opts.duplicateFound ? [{ seller_id: 'seller-a' }] : [],
          };
        }

        if (sql.includes("COUNT(*)::text AS count FROM udid_verifications")) {
          return { rows: [{ count: '0' }] };
        }

        if (sql.includes('SELECT verification_state FROM seller_profiles')) {
          return { rows: [{ verification_state: opts.sellerState ?? 'DRAFT' }] };
        }

        if (sql.includes('SELECT verification_id, attempt_no FROM udid_verifications')) {
          return { rows: [] };
        }

        if (sql.includes('INSERT INTO udid_verifications')) {
          return { rows: [{ verification_id: 'verif-001' }] };
        }

        if (sql.includes('SELECT email, mobile FROM users WHERE user_id = $1')) {
          return { rows: [{ email: 'seller-a@example.com', mobile: '+919876543210' }] };
        }

        if (sql.includes('FROM udid_verifications uv') && sql.includes('ORDER BY uv.submitted_at ASC')) {
          return { rows: opts.queueRows ?? [] };
        }

        return { rows: [] };
      }),
    };
    return { pool: pool as unknown as Pool, queries };
  }

  function sellerToken(userId = 'seller-a') {
    return signAccessToken(
      { sub: userId, role: 'SELLER_OTHER' },
      JWT_SECRET,
    );
  }

  function reviewerToken(userId = 'reviewer-1') {
    return signAccessToken(
      { sub: userId, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );
  }

  it('T2-01: submits valid Permanent UDID with JPG, transitions to PENDING_VERIFICATION, writes notification & outbox', async () => {
    const { pool, queries } = makeMockPool({ sellerState: 'DRAFT' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    const res = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken('seller-a')}`)
      .send({
        udidNumber: 'RJ0120201234567890',
        documentType: 'UDID_CARD',
        validityType: 'PERMANENT',
        fileBase64: VALID_JPG_B64,
        imageQualityScore: 85,
      });

    expect(res.status).toBe(201);
    expect(res.body.verificationState).toBe('PENDING_VERIFICATION');
    expect(res.body.maskedUdid).toBe('RJ01************90');

    expect(queries.some((q) => q.sql.includes('INSERT INTO udid_verifications'))).toBe(true);
    expect(queries.some((q) => q.sql.includes("UPDATE seller_profiles SET verification_state = 'PENDING_VERIFICATION'"))).toBe(true);

    const notifInserts = queries.filter((q) => q.sql.includes('INSERT INTO notifications'));
    const channels = notifInserts.map((q) => q.params[2]);
    expect(channels).toContain('EMAIL');
    expect(channels).toContain('IN_APP');

    const outbox = await request(app).get('/api/dev/outbox');
    expect(outbox.status).toBe(200);
    expect(outbox.body.messages.some((m: { channel: string; to: string }) => m.channel === 'EMAIL' && m.to === 'seller-a@example.com')).toBe(true);
  });

  it('T2-02 Test A: rejects file larger than 5 MB with clear message', async () => {
    const { pool } = makeMockPool();
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const sixMbJpg = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(6 * 1024 * 1024, 0x11),
    ]).toString('base64');

    const res = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken()}`)
      .send({
        udidNumber: 'RJ0120201234567890',
        documentType: 'UDID_CARD',
        validityType: 'PERMANENT',
        fileBase64: sixMbJpg,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PRECHECK_FAILED');
    expect(res.body.error.message).toContain('5 MB');
  });

  it('T2-02 Test B: rejects renamed .exe (MZ magic bytes) based on file signature', async () => {
    const { pool } = makeMockPool();
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const exeRenamedAsPdf = Buffer.from('MZ\x90\x00\x03\x00\x00\x00').toString('base64');

    const res = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken()}`)
      .send({
        udidNumber: 'RJ0120201234567890',
        documentType: 'UDID_CARD',
        validityType: 'PERMANENT',
        fileBase64: exeRenamedAsPdf,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PRECHECK_FAILED');
    expect(res.body.error.message).toContain('Unsupported file format');
  });

  it('T2-02 Test C & malware scanner: rejects blurry image and invokes MalwareScanner', async () => {
    const { pool } = makeMockPool();
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    const res = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken()}`)
      .send({
        udidNumber: 'RJ0120201234567890',
        documentType: 'UDID_CARD',
        validityType: 'PERMANENT',
        fileBase64: VALID_JPG_B64,
        imageQualityScore: 8,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PRECHECK_FAILED');
    expect(res.body.error.message).toContain('blurry');

    const scanner: MalwareScanner = { scan: vi.fn(async () => false) };
    const scanRes = await runUdidPrechecks(Buffer.from('%PDF-1.4\ntest'), { scanner });
    expect(scanner.scan).toHaveBeenCalledTimes(1);
    expect(scanRes.ok).toBe(false);
    expect(scanRes.malwareClean).toBe(false);
  });

  it('T2-03: blocks Temporary UDID with expired date and keeps seller in Draft', async () => {
    const { pool, queries } = makeMockPool({ sellerState: 'DRAFT' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);

    const res = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken()}`)
      .send({
        udidNumber: 'RJ0120201234567890',
        documentType: 'UDID_CARD',
        validityType: 'TEMPORARY',
        validUntil: yesterday,
        fileBase64: VALID_JPG_B64,
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_EXPIRY');
    expect(queries.some((q) => q.sql.includes('INSERT INTO udid_verifications'))).toBe(false);
    expect(queries.some((q) => q.sql.includes('UPDATE seller_profiles'))).toBe(false);
  });

  it('T2-04: blocks duplicate UDID using deterministic hash, flags admin queue, and hides other seller identity', async () => {
    const { pool, queries } = makeMockPool({ duplicateFound: true });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const udid = 'RJ0120201234567890';

    const res = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken('seller-b')}`)
      .send({
        udidNumber: udid,
        documentType: 'UDID_CARD',
        validityType: 'PERMANENT',
        fileBase64: VALID_JPG_B64,
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('UDID_UNAVAILABLE');
    expect(res.body.error.message).toBe('This UDID number cannot be used.');
    expect(res.body.error.message).not.toContain('seller-a');

    const dupQuery = queries.find((q) => q.sql.includes('uv.udid_number_hash = $1'));
    expect(dupQuery?.params[0]).toBe(hashUdid(udid));
    expect(queries.some((q) => q.sql.includes("INSERT INTO admin_flags (flag_type, target_type, target_id, details) VALUES ('DUPLICATE_UDID'"))).toBe(true);
  });

  it('T2-05: Admin Reviewer queue returns oldest-first items, overdue badge, and supports filters', async () => {
    const oldDate = new Date(Date.now() - 4 * 86400_000).toISOString();
    const recentDate = new Date(Date.now() - 1 * 86400_000).toISOString();
    const { pool, queries } = makeMockPool({
      queueRows: [
        {
          verification_id: 'v-old',
          seller_id: 's-1',
          display_name: 'Old Seller',
          udid_number_enc: 'invalid-seed',
          document_type: 'UDID_CARD',
          validity_type: 'PERMANENT',
          status: 'SUBMITTED',
          seller_state: 'PENDING_VERIFICATION',
          reviewer_id: null,
          reviewer_name: null,
          duplicate_flagged: true,
          submitted_at: oldDate,
        },
        {
          verification_id: 'v-new',
          seller_id: 's-2',
          display_name: 'New Seller',
          udid_number_enc: 'invalid-seed',
          document_type: 'UDID_CARD',
          validity_type: 'PERMANENT',
          status: 'SUBMITTED',
          seller_state: 'PENDING_VERIFICATION',
          reviewer_id: 'reviewer-1',
          reviewer_name: 'Reviewer One',
          duplicate_flagged: false,
          submitted_at: recentDate,
        },
      ],
    });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    const res = await request(app)
      .get('/api/admin/verifications?state=SUBMITTED&sellerState=PENDING_VERIFICATION&duplicateFlag=true&reviewer=unassigned')
      .set('Authorization', `Bearer ${reviewerToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0].verification_id).toBe('v-old');
    expect(res.body.items[0].overdue).toBe(true);
    expect(res.body.items[0].duplicate_flagged).toBe(true);
    expect(res.body.items[1].overdue).toBe(false);
    expect(res.body.items[1].reviewer_name).toBe('Reviewer One');

    const queueSql = queries.find((q) => q.sql.includes('ORDER BY uv.submitted_at ASC'));
    expect(queueSql?.sql).toContain('uv.status = $1');
    expect(queueSql?.sql).toContain('sp.verification_state = $2');
    expect(queueSql?.sql).toContain("af.flag_type = 'DUPLICATE_UDID'");
    expect(queueSql?.sql).toContain('uv.reviewer_id IS NULL');
  });

  it('T2-11: rejects invalid seller state transition with 409 and blocks seller from approving self with 403 + audit log', async () => {
    const { pool, queries } = makeMockPool({ sellerState: 'APPROVED' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    // Seller in APPROVED state cannot jump back to PENDING_VERIFICATION via submit
    const submitRes = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken('seller-a')}`)
      .send({
        udidNumber: 'RJ0120201234567890',
        documentType: 'UDID_CARD',
        validityType: 'PERMANENT',
        fileBase64: VALID_JPG_B64,
      });

    expect(submitRes.status).toBe(409);
    expect(submitRes.body.error.code).toBe('ILLEGAL_TRANSITION');
    expect(
      queries.some(
        (q) =>
          q.sql.includes('INSERT INTO audit_logs') &&
          q.params.includes('ILLEGAL_STATE_TRANSITION'),
      ),
    ).toBe(true);

    // Seller cannot call admin decision endpoint directly to approve themselves
    const approveRes = await request(app)
      .post('/api/admin/verifications/verif-001/decision')
      .set('Authorization', `Bearer ${sellerToken('seller-a')}`)
      .send({ decision: 'APPROVE' });

    expect(approveRes.status).toBe(403);
    expect(approveRes.body.error.code).toBe('FORBIDDEN');
    expect(
      queries.some(
        (q) =>
          q.sql.includes('INSERT INTO audit_logs') &&
          q.params.includes('RBAC_DENIED:approve_reject_seller'),
      ),
    ).toBe(true);
  });

  it('T2-12: expiry job sends T-30/T-7/T-1 reminders idempotently and expires Temporary UDID after validity date', async () => {
    const sentNotifications: Array<{ event: string; channel: string }> = [];
    const notifications = createDevNotificationProvider();
    const expiryDate = '2026-12-31';

    const makeExpiryPool = (opts: {
      expiredSellers?: string[];
      reminderDaysMatch?: number[];
      alreadyReminded?: boolean;
    }) =>
      ({
        query: vi.fn(async (sql: string, params: unknown[] = []) => {
          if (sql.includes('AND uv.valid_until < $1::date')) {
            return {
              rows: (opts.expiredSellers ?? []).map((id) => ({
                seller_id: id,
                verification_id: 'v-temp',
              })),
            };
          }
          if (sql.includes('SELECT email, mobile FROM users WHERE user_id = $1')) {
            return { rows: [{ email: 'temp@example.com', mobile: '+919876543210' }] };
          }
          if (sql.includes('AND uv.valid_until = $1::date')) {
            const targetDate = String(params[0]);
            for (const d of opts.reminderDaysMatch ?? []) {
              const expectedTarget = new Date(
                new Date(expiryDate).getTime(),
              ).toISOString().slice(0, 10);
              if (targetDate === expectedTarget) {
                return { rows: [{ seller_id: 'seller-temp' }] };
              }
              void d;
            }
            return { rows: [] };
          }
          if (sql.includes('SELECT notification_id FROM notifications')) {
            return { rows: opts.alreadyReminded ? [{ notification_id: 'n-1' }] : [] };
          }
          if (sql.includes('INSERT INTO notifications')) {
            sentNotifications.push({
              event: String(params[1]),
              channel: String(params[2]),
            });
          }
          return { rows: [] };
        }),
      }) as unknown as Pool;

    // T-30, T-7, T-1 reminders
    for (const days of [30, 7, 1]) {
      const asOf = new Date(new Date(expiryDate).getTime() - days * 86400_000);
      const r1 = await runExpiryJob(
        makeExpiryPool({ reminderDaysMatch: [days], alreadyReminded: false }),
        asOf,
        notifications,
      );
      expect(r1.remindedCount).toBe(1);
      // Idempotent repeat run on same day
      const r2 = await runExpiryJob(
        makeExpiryPool({ reminderDaysMatch: [days], alreadyReminded: true }),
        asOf,
        notifications,
      );
      expect(r2.remindedCount).toBe(0);
    }

    expect(sentNotifications.some((n) => n.event === 'UDID_EXPIRY_T_30')).toBe(true);
    expect(sentNotifications.some((n) => n.event === 'UDID_EXPIRY_T_7')).toBe(true);
    expect(sentNotifications.some((n) => n.event === 'UDID_EXPIRY_T_1')).toBe(true);

    // Post-expiry run
    const expRes = await runExpiryJob(
      makeExpiryPool({ expiredSellers: ['seller-temp'] }),
      new Date('2027-01-01'),
      notifications,
    );
    expect(expRes.expiredCount).toBe(1);
    expect(sentNotifications.some((n) => n.event === 'UDID_EXPIRY' && n.channel === 'EMAIL')).toBe(true);
    expect(sentNotifications.some((n) => n.event === 'UDID_EXPIRY' && n.channel === 'SMS')).toBe(true);
    expect(sentNotifications.some((n) => n.event === 'UDID_EXPIRY' && n.channel === 'IN_APP')).toBe(true);
  });

  it('T2-13: allows UDID_EXPIRED seller to renew UDID and return to APPROVED on reviewer approval', async () => {
    const { pool, queries } = makeMockPool({ sellerState: 'UDID_EXPIRED' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const nextYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);

    const renewRes = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken('seller-expired')}`)
      .send({
        udidNumber: 'RJ0120201234567890',
        documentType: 'UDID_CARD',
        validityType: 'TEMPORARY',
        validUntil: nextYear,
        fileBase64: VALID_JPG_B64,
      });

    expect(renewRes.status).toBe(201);
    expect(renewRes.body.verificationState).toBe('PENDING_VERIFICATION');
    expect(queries.some((q) => q.sql.includes('INSERT INTO udid_verifications'))).toBe(true);
  });

  it('T2-14: encrypts UDID in DB and stores document in udid-private bucket with random UUID key (no PII)', async () => {
    const { pool, queries } = makeMockPool({ sellerState: 'DRAFT' });
    const storage = createMemoryStorageAdapter();
    const putSpy = vi.fn(storage.putObject!.bind(storage));
    storage.putObject = putSpy;
    const app = createApp({ pool, storage, jwtSecret: JWT_SECRET });
    const plainUdid = 'RJ0120201234567890';

    const res = await request(app)
      .post('/api/seller/udid/submit')
      .set('Authorization', `Bearer ${sellerToken('seller-pii-check')}`)
      .send({
        udidNumber: plainUdid,
        documentType: 'UDID_CARD',
        validityType: 'PERMANENT',
        fileBase64: VALID_JPG_B64,
      });

    expect(res.status).toBe(201);
    expect(putSpy).toHaveBeenCalledTimes(1);
    const [bucket, key] = putSpy.mock.calls[0]!;
    expect(bucket).toBe('udid-private');
    expect(key).not.toContain('seller-pii-check');
    expect(key).not.toContain(plainUdid);
    expect(key).toMatch(/^[0-9a-f-]{36}$/i);

    const insertQuery = queries.find((q) => q.sql.includes('INSERT INTO udid_verifications'));
    expect(insertQuery?.params[3]).not.toContain(plainUdid);
    expect(insertQuery?.params[4]).toBe(hashUdid(plainUdid));
  });
});
