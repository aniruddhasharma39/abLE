import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import { computeEntryHash, sha256Json } from '../audit/logger.js';
import { verifyAuditHashChain } from '../audit/verify.js';
import { signAccessToken } from '../auth/tokens.js';
import { createMemoryStorageAdapter } from '../storage/adapter.js';
import { computeInquiryAcceptanceRate } from './moderation.js';

const JWT_SECRET = 'test-jwt-secret-key-123456';
const ADMIN_SUPER_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_REVIEWER_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_MODERATOR_ID = '33333333-3333-4333-8333-333333333333';
const SELLER_ID = '44444444-4444-4444-8444-444444444444';
const BUYER_ID = '55555555-5555-4555-8555-555555555555';
const LISTING_ID = '66666666-6666-4666-8666-666666666666';
const REPORT_ID = '77777777-7777-4777-8777-777777777777';

type AdminScope = 'SUPER_ADMIN' | 'MODERATOR' | 'REVIEWER';

function makeAuthMockPool(opts: {
  role?: 'ADMIN' | 'SELLER' | 'BUYER';
  adminScope?: AdminScope | null;
  verificationState?: string | null;
  userRole?: 'ADMIN' | 'SELLER' | 'BUYER';
  sellerExpiredUdid?: boolean;
  reportRow?: Record<string, unknown>;
} = {}) {
  const executedSql: string[] = [];
  const auditInserts: string[] = [];

  const handleQuery = async (sql: string, params?: unknown[]) => {
    executedSql.push(sql);

    if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
      if (sql.includes('WHERE u.user_id = $1') && params?.[0] === SELLER_ID && !sql.includes('u.admin_scope')) {
        return {
          rows: [
            {
              role: opts.userRole ?? 'SELLER',
              account_status: opts.reportRow?.action_taken === 'REINSTATE_USER' ? 'SUSPENDED' : 'ACTIVE',
              verification_state: opts.verificationState ?? 'APPROVED',
            },
          ],
        };
      }
      if (sql.includes('u.admin_scope')) {
        return {
          rows: [
            {
              account_status: 'ACTIVE',
              role: opts.role ?? 'ADMIN',
              admin_scope: opts.adminScope ?? 'SUPER_ADMIN',
              verification_state: opts.verificationState ?? null,
            },
          ],
        };
      }
      return {
        rows: [
          {
            user_id: SELLER_ID,
            display_name: 'Meera Kumari',
            role: 'SELLER',
            admin_scope: null,
            account_status: 'ACTIVE',
            verification_state: 'APPROVED',
            city: 'Jaipur',
            state: 'Rajasthan',
            created_at: new Date().toISOString(),
            last_login_at: null,
            history_count: '0',
          },
        ],
      };
    }

    if (sql.includes('FROM audit_logs ORDER BY audit_id DESC LIMIT 1')) {
      return { rows: [{ entry_hash: 'GENESIS' }] };
    }
    if (sql.includes('INSERT INTO audit_logs')) {
      auditInserts.push(String(params?.[4] ?? ''));
      return { rows: [] };
    }
    if (sql.includes('SELECT report_id, target_type, target_id, status')) {
      return {
        rows: [
          opts.reportRow ?? {
            report_id: REPORT_ID,
            target_type: 'LISTING',
            target_id: LISTING_ID,
            status: 'OPEN',
            action_taken: null,
            decided_by_admin_id: ADMIN_MODERATOR_ID,
            appealed_at: null,
            resolved_at: new Date().toISOString(),
          },
        ],
      };
    }
    if (sql.includes('SELECT seller_id FROM listings WHERE listing_id')) {
      return { rows: [{ seller_id: SELLER_ID }] };
    }
    if (sql.includes('FROM udid_verifications') && sql.includes('ORDER BY decided_at')) {
      return {
        rows: [
          {
            validity_type: opts.sellerExpiredUdid ? 'TEMPORARY' : 'PERMANENT',
            valid_until: opts.sellerExpiredUdid ? '2025-01-01' : null,
          },
        ],
      };
    }
    if (sql.includes('SELECT verification_state AS state')) {
      return { rows: [{ state: 'APPROVED', count: '12' }] };
    }
    if (sql.includes('FROM udid_verifications') && sql.includes('EXTRACT(EPOCH')) {
      return { rows: [{ hours: '12.5' }, { hours: '36.0' }] };
    }
    if (sql.includes('FROM categories c')) {
      return {
        rows: [
          {
            category_id: 'cat-1',
            name_en: 'Food Products',
            name_hi: 'खाद्य उत्पाद',
            type: 'PRODUCT',
            count: '5',
          },
        ],
      };
    }
    if (sql.includes('GROUP BY sp.state, sp.city')) {
      return { rows: [{ state: 'Rajasthan', city: 'Jaipur', count: '5' }] };
    }
    if (sql.includes('FROM inquiries') && sql.includes('GROUP BY state')) {
      return {
        rows: [
          { state: 'ACCEPTED', count: '6' },
          { state: 'DECLINED', count: '2' },
          { state: 'EXPIRED', count: '2' },
        ],
      };
    }
    if (sql.includes('FROM reports') && sql.includes('first_response_hours')) {
      return { rows: [] };
    }
    if (sql.includes('SELECT COUNT(*)::text AS total FROM audit_logs')) {
      return { rows: [{ total: '1' }] };
    }
    if (sql.includes('FROM audit_logs a')) {
      return {
        rows: [
          {
            audit_id: '1',
            occurred_at: new Date().toISOString(),
            actor_id: ADMIN_SUPER_ID,
            actor_role: 'ADMIN:SUPER_ADMIN',
            action: 'MODERATION_HIDE_LISTING',
            target_type: 'REPORT',
            target_id: REPORT_ID,
            before_hash: 'aaa',
            after_hash: 'bbb',
            prev_entry_hash: 'GENESIS',
            entry_hash: 'ccc',
            request_id: 'req-1',
          },
        ],
      };
    }
    return { rows: [] };
  };

  const client = {
    query: vi.fn(handleQuery),
    release: vi.fn(),
  };

  const pool = {
    query: vi.fn(handleQuery),
    connect: vi.fn(async () => client),
  } as unknown as Pool;

  return { pool, executedSql, auditInserts };
}

describe('Phase 7 Moderation, Admin Scopes, Analytics & Audit Log (FR-MOD-01..05, FR-ADM-01..04, FR-AUD-01..03)', () => {
  it('T7-01 enforces admin sub-role separation (Reviewer vs Moderator vs Super Admin)', async () => {
    const reviewerPool = makeAuthMockPool({ role: 'ADMIN', adminScope: 'REVIEWER' });
    const reviewerApp = createApp({
      pool: reviewerPool.pool,
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const reviewerToken = signAccessToken(
      { sub: ADMIN_REVIEWER_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );

    const revAudit = await request(reviewerApp)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(revAudit.status).toBe(403);
    expect(revAudit.body.error.code).toBe('FORBIDDEN_ADMIN_SCOPE');
    expect(reviewerPool.auditInserts).toContain('RBAC_DENIED:admin_scope');

    const revMod = await request(reviewerApp)
      .get('/api/admin/reports')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(revMod.status).toBe(403);

    const modPool = makeAuthMockPool({ role: 'ADMIN', adminScope: 'MODERATOR' });
    const modApp = createApp({
      pool: modPool.pool,
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const modToken = signAccessToken(
      { sub: ADMIN_MODERATOR_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );

    const modVerif = await request(modApp)
      .get('/api/admin/verifications')
      .set('Authorization', `Bearer ${modToken}`);
    expect(modVerif.status).toBe(403);

    const modReports = await request(modApp)
      .get('/api/admin/reports')
      .set('Authorization', `Bearer ${modToken}`);
    expect(modReports.status).toBe(200);
  });

  it('T7-02 assigns P1 (24h) for FRAUD and P2 (72h) for SPAM reports', async () => {
    const { pool } = makeAuthMockPool({ role: 'BUYER', adminScope: null });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const buyerToken = signAccessToken({ sub: BUYER_ID, role: 'BUYER', mfaVerified: false }, JWT_SECRET);

    const p1Res = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ targetType: 'LISTING', targetId: LISTING_ID, reasonCode: 'FRAUD', note: 'Fake item' });
    expect(p1Res.status).toBe(201);
    expect(p1Res.body.priority).toBe('P1');
    expect(p1Res.body.slaHours).toBe(24);

    const p2Res = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ targetType: 'LISTING', targetId: LISTING_ID, reasonCode: 'SPAM' });
    expect(p2Res.status).toBe(201);
    expect(p2Res.body.priority).toBe('P2');
    expect(p2Res.body.slaHours).toBe(72);
  });

  it('T7-03 blocks moderation action with empty reason', async () => {
    const { pool, executedSql } = makeAuthMockPool({ role: 'ADMIN', adminScope: 'MODERATOR' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const modToken = signAccessToken(
      { sub: ADMIN_MODERATOR_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );

    const res = await request(app)
      .post(`/api/admin/reports/${REPORT_ID}/action`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ action: 'HIDE_LISTING', reason: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MODERATION_REASON_REQUIRED');
    expect(executedSql.some((s) => s.includes('UPDATE reports'))).toBe(false);
  });

  it('T7-04 & T7-05 HIDE_LISTING removes search_index and SUSPEND_USER cascades state changes', async () => {
    const { pool, executedSql } = makeAuthMockPool({ role: 'ADMIN', adminScope: 'MODERATOR' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const modToken = signAccessToken(
      { sub: ADMIN_MODERATOR_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );

    const hideRes = await request(app)
      .post(`/api/admin/reports/${REPORT_ID}/action`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ action: 'HIDE_LISTING', reason: 'Unverified health claim' });
    expect(hideRes.status).toBe(200);
    expect(executedSql.some((s) => s.includes('DELETE FROM search_index WHERE listing_id'))).toBe(true);

    const suspRes = await request(app)
      .post(`/api/admin/reports/${REPORT_ID}/action`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ action: 'SUSPEND_USER', reason: 'Repeated policy violations', targetUserId: SELLER_ID });
    expect(suspRes.status).toBe(200);
    expect(executedSql.some((s) => s.includes("SET account_status = 'SUSPENDED'"))).toBe(true);
    expect(executedSql.some((s) => s.includes('UPDATE seller_profiles SET verification_state'))).toBe(true);
    expect(executedSql.some((s) => s.includes("SET state = 'EXPIRED'"))).toBe(true);
  });

  it('T7-06 REINSTATE_USER puts seller with lapsed temporary UDID into UDID_EXPIRED', async () => {
    const { pool } = makeAuthMockPool({
      role: 'ADMIN',
      adminScope: 'SUPER_ADMIN',
      verificationState: 'SUSPENDED',
      sellerExpiredUdid: true,
    });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const superToken = signAccessToken(
      { sub: ADMIN_SUPER_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );

    const res = await request(app)
      .post(`/api/admin/reports/${REPORT_ID}/action`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        action: 'REINSTATE_USER',
        reason: 'Identity clarified on review',
        targetUserId: SELLER_ID,
      });
    expect(res.status).toBe(200);
    expect(res.body.nextSellerState).toBe('UDID_EXPIRED');
  });

  it('T7-07 & T7-08 enforces one-time appeal and blocks original deciding admin from deciding appeal', async () => {
    const appealSecondPool = makeAuthMockPool({
      role: 'SELLER',
      verificationState: 'APPROVED',
      reportRow: {
        report_id: REPORT_ID,
        target_type: 'LISTING',
        target_id: LISTING_ID,
        status: 'ACTIONED',
        appealed_at: new Date().toISOString(),
        resolved_at: new Date().toISOString(),
      },
    });
    const sellerToken = signAccessToken({ sub: SELLER_ID, role: 'SELLER_APPROVED', mfaVerified: false }, JWT_SECRET);
    const secondAppealRes = await request(
      createApp({ pool: appealSecondPool.pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET }),
    )
      .post(`/api/reports/${REPORT_ID}/appeal`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ appealNote: 'Second attempt at appeal' });
    expect(secondAppealRes.status).toBe(409);
    expect(secondAppealRes.body.error.code).toBe('ALREADY_APPEALED');

    const conflictPool = makeAuthMockPool({
      role: 'ADMIN',
      adminScope: 'MODERATOR',
      reportRow: {
        report_id: REPORT_ID,
        target_type: 'LISTING',
        target_id: LISTING_ID,
        status: 'APPEALED',
        action_taken: 'HIDE_LISTING',
        decided_by_admin_id: ADMIN_MODERATOR_ID,
      },
    });
    const modToken = signAccessToken(
      { sub: ADMIN_MODERATOR_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );
    const decideRes = await request(
      createApp({ pool: conflictPool.pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET }),
    )
      .post(`/api/admin/reports/${REPORT_ID}/appeal-decide`)
      .set('Authorization', `Bearer ${modToken}`)
      .send({ decision: 'UPHOLD', reason: 'Trying to review my own decision' });
    expect(decideRes.status).toBe(403);
    expect(decideRes.body.error.code).toBe('SAME_ADMIN_CANNOT_DECIDE_APPEAL');
    expect(conflictPool.auditInserts).toContain('APPEAL_CONFLICT_DENIED');
  });

  it('T7-09 rejects bulk user action over 100 accounts or without confirmation', async () => {
    const { pool } = makeAuthMockPool({ role: 'ADMIN', adminScope: 'SUPER_ADMIN' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const superToken = signAccessToken(
      { sub: ADMIN_SUPER_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );

    const tooMany = Array.from({ length: 101 }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
    const overRes = await request(app)
      .post('/api/admin/users/bulk-action')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ userIds: tooMany, action: 'SUSPEND', reason: 'Batch suspension', confirmed: true });
    expect(overRes.status).toBe(400);
    expect(overRes.body.error.code).toBe('BULK_LIMIT_EXCEEDED');

    const unconfRes = await request(app)
      .post('/api/admin/users/bulk-action')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ userIds: [BUYER_ID], action: 'SUSPEND', reason: 'Spam accounts', confirmed: false });
    expect(unconfRes.status).toBe(400);
    expect(unconfRes.body.error.code).toBe('CONFIRMATION_REQUIRED');
  });

  it('T7-10 computes acceptance rate 6/(6+2+2)=60% and exports PII-free CSV', async () => {
    expect(computeInquiryAcceptanceRate(6, 2, 2)).toBe(60);

    const { pool } = makeAuthMockPool({ role: 'ADMIN', adminScope: 'SUPER_ADMIN' });
    const app = createApp({ pool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const superToken = signAccessToken(
      { sub: ADMIN_SUPER_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );

    const analyticsRes = await request(app)
      .get('/api/admin/analytics?range=30d')
      .set('Authorization', `Bearer ${superToken}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.inquiries.acceptanceRatePct).toBe(60);

    const csvRes = await request(app)
      .get('/api/admin/analytics/export.csv?range=30d')
      .set('Authorization', `Bearer ${superToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('inquiries,acceptance_rate_pct,percent,60');
    expect(csvRes.text).not.toContain('Meera');
    expect(csvRes.text).not.toContain('@');
  });

  it('T7-11 verifies intact hash chain and flags tampered audit row', async () => {
    const t1 = '2026-12-10T01:00:00.000Z';
    const b1 = sha256Json(null);
    const a1 = sha256Json({ x: 1 });
    const h1 = computeEntryHash('GENESIS', t1, {
      actorId: ADMIN_SUPER_ID,
      onBehalfOfId: null,
      actorRole: 'ADMIN',
      action: 'A1',
      targetType: 'USER',
      targetId: SELLER_ID,
    }, b1, a1);

    const t2 = '2026-12-10T02:00:00.000Z';
    const b2 = sha256Json(null);
    const a2 = sha256Json({ x: 2 });
    const h2 = computeEntryHash(h1, t2, {
      actorId: ADMIN_SUPER_ID,
      onBehalfOfId: null,
      actorRole: 'ADMIN',
      action: 'A2',
      targetType: 'USER',
      targetId: SELLER_ID,
    }, b2, a2);

    const validPool = {
      query: vi.fn(async () => ({
        rows: [
          {
            audit_id: 1,
            occurred_at: t1,
            actor_id: ADMIN_SUPER_ID,
            on_behalf_of_id: null,
            actor_role: 'ADMIN',
            action: 'A1',
            target_type: 'USER',
            target_id: SELLER_ID,
            before_hash: b1,
            after_hash: a1,
            prev_entry_hash: 'GENESIS',
            entry_hash: h1,
          },
          {
            audit_id: 2,
            occurred_at: t2,
            actor_id: ADMIN_SUPER_ID,
            on_behalf_of_id: null,
            actor_role: 'ADMIN',
            action: 'A2',
            target_type: 'USER',
            target_id: SELLER_ID,
            before_hash: b2,
            after_hash: a2,
            prev_entry_hash: h1,
            entry_hash: h2,
          },
        ],
      })),
    } as unknown as Pool;

    expect(await verifyAuditHashChain(validPool)).toEqual({ valid: true, checkedCount: 2 });

    const tamperedPool = {
      query: vi.fn(async () => ({
        rows: [
          {
            audit_id: 1,
            occurred_at: t1,
            actor_id: ADMIN_SUPER_ID,
            on_behalf_of_id: null,
            actor_role: 'ADMIN',
            action: 'A1',
            target_type: 'USER',
            target_id: SELLER_ID,
            before_hash: b1,
            after_hash: a1,
            prev_entry_hash: 'GENESIS',
            entry_hash: h1,
          },
          {
            audit_id: 2,
            occurred_at: t2,
            actor_id: ADMIN_SUPER_ID,
            on_behalf_of_id: null,
            actor_role: 'ADMIN',
            action: 'TAMPERED',
            target_type: 'USER',
            target_id: SELLER_ID,
            before_hash: b2,
            after_hash: a2,
            prev_entry_hash: h1,
            entry_hash: h2,
          },
        ],
      })),
    } as unknown as Pool;

    const broken = await verifyAuditHashChain(tamperedPool);
    expect(broken.valid).toBe(false);
    expect(broken.brokenAtAuditId).toBe(2);
  });

  it('T7-13 rolls back moderation action cleanly when audit write fails', async () => {
    const { pool, executedSql } = makeAuthMockPool({ role: 'ADMIN', adminScope: 'MODERATOR' });
    const app = createApp({
      pool,
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
      nodeEnv: 'development',
    });
    const modToken = signAccessToken(
      { sub: ADMIN_MODERATOR_ID, role: 'ADMIN', mfaVerified: true },
      JWT_SECRET,
    );

    const res = await request(app)
      .post(`/api/admin/reports/${REPORT_ID}/action`)
      .set('Authorization', `Bearer ${modToken}`)
      .set('x-dev-fault', 'audit')
      .send({ action: 'HIDE_LISTING', reason: 'Testing rollback atomicity' });

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('AUDIT_WRITE_FAILED');
    expect(executedSql).toContain('BEGIN');
    expect(executedSql).toContain('ROLLBACK');
    expect(executedSql).not.toContain('COMMIT');
  });
});
