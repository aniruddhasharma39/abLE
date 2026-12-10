import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { writeAuditLogWithClient } from '../audit/logger.js';
import { verifyAuditHashChain } from '../audit/verify.js';
import { requireAdminScope, requireCapability } from '../middleware/auth.js';
import type { NotificationProvider } from '../notifications/provider.js';
import { dispatchNotification } from '../notifications/service.js';
import { syncListingInSearchIndex, syncSellerInSearchIndex } from '../search/service.js';
import {
  transitionSellerState,
  type SellerVerificationState,
} from '../seller/stateMachine.js';

export interface ModerationRouterDeps {
  pool: Pool;
  notifications: NotificationProvider;
  nodeEnv?: string;
}

const P1_REASON_CODES = new Set([
  'FRAUD',
  'FAKE_DISABILITY_CLAIM',
  'ABUSIVE',
  'CHILD_SAFETY',
]);

const REPORT_REASONS = [
  'FRAUD',
  'FAKE_DISABILITY_CLAIM',
  'ABUSIVE',
  'INAPPROPRIATE_CONTENT',
  'SPAM',
  'IP_VIOLATION',
  'CHILD_SAFETY',
  'OTHER',
] as const;

const createReportSchema = z.object({
  targetType: z.enum(['USER', 'LISTING', 'INQUIRY', 'PROFILE']),
  targetId: z.string().trim().min(1).max(200),
  reasonCode: z.enum(REPORT_REASONS),
  note: z.string().trim().max(1000).optional(),
});

const moderationActionSchema = z.object({
  action: z.enum([
    'DISMISS',
    'WARN',
    'HIDE_LISTING',
    'REMOVE_LISTING',
    'SUSPEND_USER',
    'REMOVE_USER',
    'REINSTATE_USER',
  ]),
  reason: z.string().trim(),
  targetUserId: z.string().trim().optional(),
  targetListingId: z.string().trim().optional(),
  suspendDays: z.number().int().min(1).max(365).optional(),
});

const appealSchema = z.object({
  appealNote: z.string().trim().min(5).max(1500),
});

const appealDecideSchema = z.object({
  decision: z.enum(['UPHOLD', 'OVERTURN']),
  reason: z.string().trim(),
});

const pendingEditDecideSchema = z.object({
  kind: z.enum(['PROFILE', 'LISTING']),
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim(),
});

const bulkUserActionSchema = z.object({
  userIds: z.array(z.string().uuid()),
  action: z.enum(['SUSPEND', 'REINSTATE', 'REMOVE']),
  reason: z.string().trim(),
  confirmed: z.boolean(),
});

const singleUserStatusSchema = z.object({
  action: z.enum(['WARN', 'SUSPEND', 'REINSTATE', 'REMOVE']),
  reason: z.string().trim(),
  suspendDays: z.number().int().min(1).max(365).optional(),
});

/**
 * SRS FR-ADM-03 inquiry acceptance rate metric:
 * accepted / (accepted + declined + expired) expressed as percentage rounded to 1 decimal place.
 */
export function computeInquiryAcceptanceRate(
  accepted: number,
  declined: number,
  expired: number,
): number {
  const denom = accepted + declined + expired;
  if (denom <= 0) return 0;
  return Math.round((accepted / denom) * 1000) / 10;
}

function computePercentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1),
  );
  return Math.round((sortedValues[idx] ?? 0) * 10) / 10;
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  // Neutralize spreadsheet formula prefixes and wrap values containing delimiters or quotes.
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function parseAnalyticsRange(query: Request['query']): {
  rangeLabel: string;
  fromDate: Date;
  toDate: Date;
} {
  const rawRange = String(query.range ?? '30d');
  const now = new Date();
  let fromDate = new Date(now.getTime() - 30 * 86400_000);
  let toDate = now;
  let rangeLabel = '30d';

  if (rawRange === '7d') {
    fromDate = new Date(now.getTime() - 7 * 86400_000);
    rangeLabel = '7d';
  } else if (rawRange === '90d') {
    fromDate = new Date(now.getTime() - 90 * 86400_000);
    rangeLabel = '90d';
  } else if (rawRange === 'custom' && query.from) {
    const parsedFrom = new Date(String(query.from));
    const parsedTo = query.to ? new Date(String(query.to)) : now;
    if (!Number.isNaN(parsedFrom.getTime()) && !Number.isNaN(parsedTo.getTime())) {
      fromDate = parsedFrom;
      toDate = parsedTo;
      rangeLabel = 'custom';
    }
  }
  return { rangeLabel, fromDate, toDate };
}

type DomainAction =
  | 'WARN'
  | 'HIDE_LISTING'
  | 'REMOVE_LISTING'
  | 'SUSPEND_USER'
  | 'REMOVE_USER'
  | 'REINSTATE_USER';

async function resolveModerationTargets(
  client: PoolClient,
  targetType: string,
  targetId: string,
  explicitUserId?: string,
  explicitListingId?: string,
): Promise<{ userId: string | null; listingId: string | null }> {
  let listingId = explicitListingId ?? (targetType === 'LISTING' ? targetId : null);
  let userId =
    explicitUserId ?? (targetType === 'USER' || targetType === 'PROFILE' ? targetId : null);

  if (listingId && !userId) {
    const lst = await client.query<{ seller_id: string }>(
      'SELECT seller_id FROM listings WHERE listing_id = $1',
      [listingId],
    );
    userId = lst.rows[0]?.seller_id ?? null;
  }
  if (targetType === 'INQUIRY' && !userId) {
    const inq = await client.query<{ seller_id: string; listing_id: string | null }>(
      'SELECT seller_id, listing_id FROM inquiries WHERE inquiry_id = $1',
      [targetId],
    );
    userId = inq.rows[0]?.seller_id ?? null;
    if (!listingId) listingId = inq.rows[0]?.listing_id ?? null;
  }
  return { userId, listingId };
}

async function applyUserLifecycleChange(
  client: PoolClient,
  opts: {
    userId: string;
    adminId: string;
    action: 'WARN' | 'SUSPEND' | 'REMOVE' | 'REINSTATE';
    reason: string;
    suspendDays?: number;
  },
): Promise<{ nextSellerState: SellerVerificationState | null }> {
  const { userId, adminId, action, reason, suspendDays } = opts;

  if (action === 'WARN') {
    await client.query(
      `INSERT INTO user_moderation_history (user_id, admin_id, action, reason)
       VALUES ($1, $2, 'WARN', $3)`,
      [userId, adminId, reason],
    );
    return { nextSellerState: null };
  }

  const userRes = await client.query<{
    role: 'ADMIN' | 'BUYER' | 'SELLER';
    account_status: string;
    verification_state: SellerVerificationState | null;
  }>(
    `SELECT u.role, u.account_status, sp.verification_state
     FROM users u
     LEFT JOIN seller_profiles sp ON sp.seller_id = u.user_id
     WHERE u.user_id = $1`,
    [userId],
  );
  const target = userRes.rows[0];
  if (!target) {
    throw Object.assign(new Error('Target user not found'), { statusCode: 404, code: 'USER_NOT_FOUND' });
  }

  let nextSellerState: SellerVerificationState | null = null;
  const suspendUntil =
    action === 'SUSPEND' && suspendDays
      ? new Date(Date.now() + suspendDays * 86400_000).toISOString()
      : null;

  if (action === 'SUSPEND') {
    await client.query(
      `UPDATE users SET account_status = 'SUSPENDED', updated_at = NOW() WHERE user_id = $1`,
      [userId],
    );
    await client.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId],
    );
    if (target.role === 'SELLER' && target.verification_state === 'APPROVED') {
      nextSellerState = transitionSellerState('APPROVED', 'SUSPENDED');
      await client.query(
        'UPDATE seller_profiles SET verification_state = $2, updated_at = NOW() WHERE seller_id = $1',
        [userId, nextSellerState],
      );
    }
    await client.query(
      `UPDATE listings SET status = 'PAUSED', updated_at = NOW() WHERE seller_id = $1 AND status = 'ACTIVE'`,
      [userId],
    );
    await client.query('DELETE FROM search_index WHERE seller_id = $1', [userId]);
    await client.query(
      `UPDATE inquiries SET state = 'EXPIRED', updated_at = NOW()
       WHERE (seller_id = $1 OR buyer_id = $1) AND state = 'SUBMITTED'`,
      [userId],
    );
  } else if (action === 'REMOVE') {
    await client.query(
      `UPDATE users SET account_status = 'REMOVED', deleted_at = NOW(), updated_at = NOW() WHERE user_id = $1`,
      [userId],
    );
    await client.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId],
    );
    if (target.role === 'SELLER' && target.verification_state === 'APPROVED') {
      nextSellerState = transitionSellerState('APPROVED', 'SUSPENDED');
      await client.query(
        'UPDATE seller_profiles SET verification_state = $2, updated_at = NOW() WHERE seller_id = $1',
        [userId, nextSellerState],
      );
    }
    await client.query(
      `UPDATE listings SET status = 'REMOVED', deleted_at = NOW(), updated_at = NOW()
       WHERE seller_id = $1 AND status <> 'REMOVED'`,
      [userId],
    );
    await client.query('DELETE FROM search_index WHERE seller_id = $1', [userId]);
    await client.query(
      `UPDATE inquiries SET state = 'EXPIRED', updated_at = NOW()
       WHERE (seller_id = $1 OR buyer_id = $1) AND state = 'SUBMITTED'`,
      [userId],
    );
  } else if (action === 'REINSTATE') {
    await client.query(
      `UPDATE users SET account_status = 'ACTIVE', deleted_at = NULL, updated_at = NOW() WHERE user_id = $1`,
      [userId],
    );
    if (target.role === 'SELLER' && target.verification_state === 'SUSPENDED') {
      const udidRes = await client.query<{
        validity_type: 'PERMANENT' | 'TEMPORARY';
        valid_until: string | null;
      }>(
        `SELECT validity_type, valid_until
         FROM udid_verifications
         WHERE seller_id = $1 AND status = 'APPROVED'
         ORDER BY decided_at DESC NULLS LAST, submitted_at DESC
         LIMIT 1`,
        [userId],
      );
      const latestUdid = udidRes.rows[0];
      const expiredTemp =
        latestUdid?.validity_type === 'TEMPORARY' &&
        Boolean(latestUdid.valid_until) &&
        new Date(latestUdid.valid_until!).getTime() < Date.now();

      nextSellerState = transitionSellerState(
        'SUSPENDED',
        expiredTemp ? 'UDID_EXPIRED' : 'APPROVED',
      );
      await client.query(
        'UPDATE seller_profiles SET verification_state = $2, updated_at = NOW() WHERE seller_id = $1',
        [userId, nextSellerState],
      );
    }
  }

  await client.query(
    `INSERT INTO user_moderation_history (user_id, admin_id, action, reason, suspend_until)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, adminId, action, reason, suspendUntil],
  );

  return { nextSellerState };
}

async function applyDomainAction(
  client: PoolClient,
  opts: {
    action: DomainAction;
    adminId: string;
    reason: string;
    userId: string | null;
    listingId: string | null;
    suspendDays?: number;
  },
): Promise<{ nextSellerState: SellerVerificationState | null }> {
  const { action, adminId, reason, userId, listingId, suspendDays } = opts;

  if (action === 'HIDE_LISTING') {
    if (!listingId) {
      throw Object.assign(new Error('Target listing is required'), { statusCode: 400, code: 'LISTING_REQUIRED' });
    }
    await client.query(
      `UPDATE listings SET status = 'PAUSED', updated_at = NOW() WHERE listing_id = $1`,
      [listingId],
    );
    await client.query('DELETE FROM search_index WHERE listing_id = $1', [listingId]);
    if (userId) {
      await client.query(
        `INSERT INTO user_moderation_history (user_id, admin_id, action, reason) VALUES ($1, $2, 'HIDE_LISTING', $3)`,
        [userId, adminId, reason],
      );
    }
    return { nextSellerState: null };
  }

  if (action === 'REMOVE_LISTING') {
    if (!listingId) {
      throw Object.assign(new Error('Target listing is required'), { statusCode: 400, code: 'LISTING_REQUIRED' });
    }
    await client.query(
      `UPDATE listings SET status = 'REMOVED', deleted_at = NOW(), updated_at = NOW() WHERE listing_id = $1`,
      [listingId],
    );
    await client.query('DELETE FROM search_index WHERE listing_id = $1', [listingId]);
    if (userId) {
      await client.query(
        `INSERT INTO user_moderation_history (user_id, admin_id, action, reason) VALUES ($1, $2, 'REMOVE_LISTING', $3)`,
        [userId, adminId, reason],
      );
    }
    return { nextSellerState: null };
  }

  if (!userId) {
    throw Object.assign(new Error('Target user is required'), { statusCode: 400, code: 'USER_REQUIRED' });
  }

  const mapAction: Record<
    'WARN' | 'SUSPEND_USER' | 'REMOVE_USER' | 'REINSTATE_USER',
    'WARN' | 'SUSPEND' | 'REMOVE' | 'REINSTATE'
  > = {
    WARN: 'WARN',
    SUSPEND_USER: 'SUSPEND',
    REMOVE_USER: 'REMOVE',
    REINSTATE_USER: 'REINSTATE',
  };

  return applyUserLifecycleChange(client, {
    userId,
    adminId,
    action: mapAction[action],
    reason,
    suspendDays,
  });
}

async function notifyAffectedUser(
  pool: Pool,
  notifications: NotificationProvider,
  userId: string | null,
  action: string,
  reason: string,
): Promise<void> {
  if (!userId) return;
  const userRow = await pool.query<{ email: string | null; mobile: string | null }>(
    'SELECT email, mobile FROM users WHERE user_id = $1',
    [userId],
  );
  const contact = userRow.rows[0];
  if (!contact) return;

  await dispatchNotification(pool, notifications, {
    userId,
    event: 'SUSPENSION_OR_APPEAL',
    email: contact.email,
    mobile: contact.mobile,
    subject: `Moderation update (${action})`,
    heading: 'Account or Listing Moderation Notice',
    paragraphs: [
      `Action recorded: ${action}.`,
      `Reason: ${reason}.`,
      'If you believe this decision was made in error, you may submit one appeal within 15 days.',
    ],
    payload: { action, reason },
  }).catch(() => {});
}

export function createModerationRouter({
  pool,
  notifications,
  nodeEnv = process.env.NODE_ENV ?? 'development',
}: ModerationRouterDeps): Router {
  const router = Router();

  // 1. Report submission (authenticated users with submit_report)
  router.post(
    '/reports',
    requireCapability(pool, 'submit_report'),
    async (req: Request, res: Response) => {
      const parsed = createReportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid report details.' } });
        return;
      }

      const { targetType, targetId, reasonCode, note } = parsed.data;
      const priority = P1_REASON_CODES.has(reasonCode) ? 'P1' : 'P2';
      const reportId = crypto.randomUUID();
      const referenceCode = `RPT-${reportId.slice(0, 8).toUpperCase()}`;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO reports (
             report_id, reference_code, reporter_id, target_type, target_id,
             reason_code, note, priority, status
           ) VALUES ($1, $2, $3, $4::report_target_type, $5, $6, $7, $8::report_priority, 'OPEN')`,
          [
            reportId,
            referenceCode,
            req.authUser!.userId,
            targetType,
            targetId,
            reasonCode,
            note ?? null,
            priority,
          ],
        );
        await writeAuditLogWithClient(client, {
          actorId: req.authUser!.userId,
          actorRole: req.authUser!.role,
          action: 'REPORT_SUBMITTED',
          targetType: 'REPORT',
          targetId: reportId,
          afterState: { referenceCode, targetType, targetId, reasonCode, priority },
          ipAddress: req.ip ?? null,
          requestId: req.requestId ?? null,
        });
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }

      res.status(201).json({
        reportId,
        referenceCode,
        priority,
        status: 'OPEN',
        slaHours: priority === 'P1' ? 24 : 72,
      });
    },
  );

  // 2. Moderation queue (MODERATOR + SUPER_ADMIN)
  router.get(
    '/admin/reports',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const status = req.query.status ? String(req.query.status) : '';
      const priority = req.query.priority ? String(req.query.priority) : '';
      const reasonCode = req.query.reasonCode ? String(req.query.reasonCode) : '';
      const assignee = req.query.assignee ? String(req.query.assignee) : '';

      const clauses: string[] = [];
      const params: unknown[] = [];
      if (status && status !== 'ALL') {
        params.push(status);
        clauses.push(`r.status = $${params.length}::report_status`);
      }
      if (priority && (priority === 'P1' || priority === 'P2')) {
        params.push(priority);
        clauses.push(`r.priority = $${params.length}::report_priority`);
      }
      if (reasonCode) {
        params.push(reasonCode);
        clauses.push(`r.reason_code = $${params.length}`);
      }
      if (assignee === 'ME') {
        params.push(req.authUser!.userId);
        clauses.push(`r.assigned_admin_id = $${params.length}`);
      } else if (assignee === 'UNASSIGNED') {
        clauses.push('r.assigned_admin_id IS NULL');
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = await pool.query<{
        report_id: string;
        reference_code: string;
        reporter_id: string;
        reporter_name: string;
        target_type: string;
        target_id: string;
        reason_code: string;
        note: string | null;
        priority: 'P1' | 'P2';
        status: string;
        assigned_admin_id: string | null;
        action_taken: string | null;
        resolution_note: string | null;
        decided_by_admin_id: string | null;
        appeal_note: string | null;
        appealed_at: string | null;
        appeal_outcome: string | null;
        opened_at: string;
        first_response_at: string | null;
        resolved_at: string | null;
      }>(
        `SELECT r.report_id, r.reference_code, r.reporter_id, u.display_name AS reporter_name,
                r.target_type, r.target_id, r.reason_code, r.note, r.priority, r.status,
                r.assigned_admin_id, r.action_taken, r.resolution_note, r.decided_by_admin_id,
                r.appeal_note, r.appealed_at, r.appeal_outcome, r.opened_at, r.first_response_at,
                r.resolved_at
         FROM reports r
         JOIN users u ON u.user_id = r.reporter_id
         ${whereSql}
         ORDER BY
           CASE WHEN r.status IN ('OPEN', 'APPEALED', 'IN_REVIEW') THEN 0 ELSE 1 END ASC,
           CASE WHEN r.priority = 'P1' THEN 0 ELSE 1 END ASC,
           r.opened_at ASC
         LIMIT 200`,
        params,
      );

      const now = Date.now();
      const items = rows.rows.map((r) => {
        const slaHours = r.priority === 'P1' ? 24 : 72;
        const openedMs = new Date(r.opened_at).getTime();
        const ageHours = Math.max(0, Math.round(((now - openedMs) / 3600_000) * 10) / 10);
        const remainingHours = Math.round((slaHours - ageHours) * 10) / 10;
        const active = r.status === 'OPEN' || r.status === 'APPEALED' || r.status === 'IN_REVIEW';
        return {
          reportId: r.report_id,
          referenceCode: r.reference_code,
          reporterId: r.reporter_id,
          reporterName: r.reporter_name,
          targetType: r.target_type,
          targetId: r.target_id,
          reasonCode: r.reason_code,
          note: r.note,
          priority: r.priority,
          status: r.status,
          assignedAdminId: r.assigned_admin_id,
          actionTaken: r.action_taken,
          resolutionNote: r.resolution_note,
          decidedByAdminId: r.decided_by_admin_id,
          appealNote: r.appeal_note,
          appealedAt: r.appealed_at,
          appealOutcome: r.appeal_outcome,
          openedAt: r.opened_at,
          firstResponseAt: r.first_response_at,
          resolvedAt: r.resolved_at,
          slaHours,
          ageHours,
          remainingHours,
          slaBreached: active && remainingHours < 0,
        };
      });

      res.json({
        items,
        summary: {
          openP1: items.filter((i) => i.priority === 'P1' && (i.status === 'OPEN' || i.status === 'IN_REVIEW')).length,
          openP2: items.filter((i) => i.priority === 'P2' && (i.status === 'OPEN' || i.status === 'IN_REVIEW')).length,
          appealed: items.filter((i) => i.status === 'APPEALED').length,
          breached: items.filter((i) => i.slaBreached).length,
        },
      });
    },
  );

  // 3. Claim a report for review
  router.post(
    '/admin/reports/:id/claim',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const upd = await client.query<{ status: string }>(
          `UPDATE reports
           SET assigned_admin_id = $2,
               first_response_at = COALESCE(first_response_at, NOW()),
               status = CASE WHEN status = 'OPEN' THEN 'IN_REVIEW'::report_status ELSE status END,
               updated_at = NOW()
           WHERE report_id = $1
           RETURNING status`,
          [id, req.authUser!.userId],
        );
        if (upd.rows.length === 0) {
          await client.query('ROLLBACK');
          res.status(404).json({ error: { code: 'REPORT_NOT_FOUND', message: 'Report not found.' } });
          return;
        }
        await writeAuditLogWithClient(client, {
          actorId: req.authUser!.userId,
          actorRole: `ADMIN:${req.authUser!.adminScope ?? 'SUPER_ADMIN'}`,
          action: 'REPORT_CLAIMED',
          targetType: 'REPORT',
          targetId: id,
          requestId: req.requestId ?? null,
        });
        await client.query('COMMIT');
        res.json({ reportId: id, status: upd.rows[0]!.status, assignedAdminId: req.authUser!.userId });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
  );

  // 4. Take moderation action on a report (single transaction with audit log - NFR-AUD-01)
  router.post(
    '/admin/reports/:id/action',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const parsed = moderationActionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid moderation action payload.' } });
        return;
      }

      const { action, reason, targetUserId, targetListingId, suspendDays } = parsed.data;
      if (reason.trim().length < 3) {
        res.status(400).json({
          error: {
            code: 'MODERATION_REASON_REQUIRED',
            message: 'A non-empty moderation reason (minimum 3 characters) is required.',
          },
        });
        return;
      }

      const auditForceFail = req.header('x-dev-fault') === 'audit' && nodeEnv !== 'production';
      const client = await pool.connect();
      let affectedUserId: string | null = null;
      let nextSellerState: SellerVerificationState | null = null;
      let newStatus: string = action === 'DISMISS' ? 'DISMISSED' : 'ACTIONED';

      try {
        await client.query('BEGIN');
        const repRes = await client.query<{
          report_id: string;
          target_type: string;
          target_id: string;
          status: string;
        }>(
          'SELECT report_id, target_type, target_id, status FROM reports WHERE report_id = $1 FOR UPDATE',
          [id],
        );
        const report = repRes.rows[0];
        if (!report) {
          await client.query('ROLLBACK');
          res.status(404).json({ error: { code: 'REPORT_NOT_FOUND', message: 'Report not found.' } });
          return;
        }

        const targets = await resolveModerationTargets(
          client,
          report.target_type,
          report.target_id,
          targetUserId,
          targetListingId,
        );
        affectedUserId = targets.userId;

        if (affectedUserId === req.authUser!.userId && (action === 'SUSPEND_USER' || action === 'REMOVE_USER')) {
          await client.query('ROLLBACK');
          res.status(400).json({ error: { code: 'SELF_MODERATION_BLOCKED', message: 'You cannot suspend or remove your own account.' } });
          return;
        }

        newStatus = action === 'DISMISS' ? 'DISMISSED' : 'ACTIONED';
        await client.query(
          `UPDATE reports
           SET status = $2::report_status,
               action_taken = $3,
               resolution_note = $4,
               decided_by_admin_id = $5,
               assigned_admin_id = COALESCE(assigned_admin_id, $5),
               first_response_at = COALESCE(first_response_at, NOW()),
               resolved_at = NOW(),
               updated_at = NOW()
           WHERE report_id = $1`,
          [id, newStatus, action, reason, req.authUser!.userId],
        );

        if (action !== 'DISMISS') {
          const outcome = await applyDomainAction(client, {
            action,
            adminId: req.authUser!.userId,
            reason,
            userId: targets.userId,
            listingId: targets.listingId,
            suspendDays,
          });
          nextSellerState = outcome.nextSellerState;
        }

        await writeAuditLogWithClient(
          client,
          {
            actorId: req.authUser!.userId,
            actorRole: `ADMIN:${req.authUser!.adminScope ?? 'SUPER_ADMIN'}`,
            action: `MODERATION_${action}`,
            targetType: 'REPORT',
            targetId: id,
            beforeState: { status: report.status },
            afterState: {
              status: newStatus,
              action,
              reason,
              targetUserId: targets.userId,
              targetListingId: targets.listingId,
              nextSellerState,
            },
            ipAddress: req.ip ?? null,
            requestId: req.requestId ?? null,
          },
          auditForceFail,
        );

        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        const code = (err as { code?: string }).code;
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (code === 'AUDIT_WRITE_FAILED') {
          res.status(500).json({
            error: {
              code: 'AUDIT_WRITE_FAILED',
              message: 'Transaction rolled back because audit log write failed.',
            },
          });
          return;
        }
        if (statusCode && code) {
          res.status(statusCode).json({ error: { code, message: (err as Error).message } });
          return;
        }
        throw err;
      } finally {
        client.release();
      }

      if (action === 'REINSTATE_USER' && affectedUserId && nextSellerState === 'APPROVED') {
        await syncSellerInSearchIndex(pool, affectedUserId).catch(() => {});
      }
      await notifyAffectedUser(pool, notifications, affectedUserId, action, reason);

      res.json({
        reportId: id,
        status: newStatus,
        actionTaken: action,
        nextSellerState,
      });
    },
  );

  // 5. Submit appeal once within 15 days (subject user/seller)
  router.post(
    '/reports/:id/appeal',
    requireCapability(pool, 'submit_report'),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const parsed = appealSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Appeal explanation is required.' } });
        return;
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const repRes = await client.query<{
          report_id: string;
          target_type: string;
          target_id: string;
          status: string;
          appealed_at: string | null;
          resolved_at: string | null;
        }>(
          'SELECT report_id, target_type, target_id, status, appealed_at, resolved_at FROM reports WHERE report_id = $1 FOR UPDATE',
          [id],
        );
        const report = repRes.rows[0];
        if (!report) {
          await client.query('ROLLBACK');
          res.status(404).json({ error: { code: 'REPORT_NOT_FOUND', message: 'Report not found.' } });
          return;
        }

        const targets = await resolveModerationTargets(client, report.target_type, report.target_id);
        if (targets.userId !== req.authUser!.userId) {
          await client.query('ROLLBACK');
          res.status(403).json({
            error: { code: 'FORBIDDEN', message: 'Only the affected user can appeal this moderation action.' },
          });
          return;
        }
        if (report.appealed_at) {
          await client.query('ROLLBACK');
          res.status(409).json({ error: { code: 'ALREADY_APPEALED', message: 'This report has already been appealed once.' } });
          return;
        }
        if (report.status !== 'ACTIONED' || !report.resolved_at) {
          await client.query('ROLLBACK');
          res.status(409).json({ error: { code: 'NOT_APPEALABLE', message: 'Only actioned reports can be appealed.' } });
          return;
        }
        const elapsedMs = Date.now() - new Date(report.resolved_at).getTime();
        if (elapsedMs > 15 * 86400_000) {
          await client.query('ROLLBACK');
          res.status(409).json({ error: { code: 'APPEAL_WINDOW_EXPIRED', message: 'The 15-day appeal window has expired.' } });
          return;
        }

        await client.query(
          `UPDATE reports
           SET status = 'APPEALED', appeal_note = $2, appealed_at = NOW(), updated_at = NOW()
           WHERE report_id = $1`,
          [id, parsed.data.appealNote],
        );
        await writeAuditLogWithClient(client, {
          actorId: req.authUser!.userId,
          actorRole: req.authUser!.role,
          action: 'REPORT_APPEALED',
          targetType: 'REPORT',
          targetId: id,
          afterState: { appealNote: parsed.data.appealNote },
          requestId: req.requestId ?? null,
        });
        await client.query('COMMIT');
        res.json({ reportId: id, status: 'APPEALED' });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
  );

  // 6. Decide an appeal (must be a DIFFERENT admin than decided_by_admin_id)
  router.post(
    '/admin/reports/:id/appeal-decide',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const parsed = appealDecideSchema.safeParse(req.body);
      if (!parsed.success || parsed.data.reason.trim().length < 3) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid decision and reason are required.' } });
        return;
      }
      const { decision, reason } = parsed.data;

      const client = await pool.connect();
      let reinstatedUserId: string | null = null;
      let nextSellerState: SellerVerificationState | null = null;
      let restoredListingId: string | null = null;

      try {
        await client.query('BEGIN');
        const repRes = await client.query<{
          report_id: string;
          target_type: string;
          target_id: string;
          status: string;
          action_taken: string | null;
          decided_by_admin_id: string | null;
        }>(
          `SELECT report_id, target_type, target_id, status, action_taken, decided_by_admin_id
           FROM reports WHERE report_id = $1 FOR UPDATE`,
          [id],
        );
        const report = repRes.rows[0];
        if (!report) {
          await client.query('ROLLBACK');
          res.status(404).json({ error: { code: 'REPORT_NOT_FOUND', message: 'Report not found.' } });
          return;
        }
        if (report.status !== 'APPEALED') {
          await client.query('ROLLBACK');
          res.status(409).json({ error: { code: 'INVALID_REPORT_STATE', message: 'Report is not in APPEALED state.' } });
          return;
        }
        if (report.decided_by_admin_id && report.decided_by_admin_id === req.authUser!.userId) {
          await client.query('ROLLBACK');
          await writeAuditLogWithClient(pool, {
            actorId: req.authUser!.userId,
            actorRole: `ADMIN:${req.authUser!.adminScope ?? 'SUPER_ADMIN'}`,
            action: 'APPEAL_CONFLICT_DENIED',
            targetType: 'REPORT',
            targetId: id,
            requestId: req.requestId ?? null,
          }).catch(() => {});
          res.status(403).json({
            error: {
              code: 'SAME_ADMIN_CANNOT_DECIDE_APPEAL',
              message: 'The administrator who issued the original decision cannot decide its appeal.',
            },
          });
          return;
        }

        const targets = await resolveModerationTargets(client, report.target_type, report.target_id);
        const finalStatus = decision === 'OVERTURN' ? 'DISMISSED' : 'ACTIONED';
        const outcome = decision === 'OVERTURN' ? 'OVERTURNED' : 'UPHELD';

        await client.query(
          `UPDATE reports
           SET status = $2::report_status,
               appeal_decided_by_admin_id = $3,
               appeal_outcome = $4,
               updated_at = NOW()
           WHERE report_id = $1`,
          [id, finalStatus, req.authUser!.userId, outcome],
        );

        if (decision === 'OVERTURN') {
          if (report.action_taken === 'SUSPEND_USER' && targets.userId) {
            const reinstated = await applyUserLifecycleChange(client, {
              userId: targets.userId,
              adminId: req.authUser!.userId,
              action: 'REINSTATE',
              reason: `Appeal overturned: ${reason}`,
            });
            reinstatedUserId = targets.userId;
            nextSellerState = reinstated.nextSellerState;
          } else if (
            (report.action_taken === 'HIDE_LISTING' || report.action_taken === 'REMOVE_LISTING') &&
            targets.listingId
          ) {
            await client.query(
              `UPDATE listings SET status = 'PAUSED', deleted_at = NULL, updated_at = NOW() WHERE listing_id = $1`,
              [targets.listingId],
            );
            restoredListingId = targets.listingId;
          }
        }

        await writeAuditLogWithClient(client, {
          actorId: req.authUser!.userId,
          actorRole: `ADMIN:${req.authUser!.adminScope ?? 'SUPER_ADMIN'}`,
          action: `APPEAL_${outcome}`,
          targetType: 'REPORT',
          targetId: id,
          afterState: { decision, reason, finalStatus, nextSellerState },
          requestId: req.requestId ?? null,
        });
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }

      if (reinstatedUserId && nextSellerState === 'APPROVED') {
        await syncSellerInSearchIndex(pool, reinstatedUserId).catch(() => {});
      }
      if (restoredListingId) {
        await syncListingInSearchIndex(pool, restoredListingId).catch(() => {});
      }

      res.json({
        reportId: id,
        status: decision === 'OVERTURN' ? 'DISMISSED' : 'ACTIONED',
        appealOutcome: decision === 'OVERTURN' ? 'OVERTURNED' : 'UPHELD',
        nextSellerState,
      });
    },
  );

  // 7. Pending edits queue (Profile & Listing contact/safety flags from Phases 3-4)
  router.get(
    '/admin/moderation/pending-edits',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (_req: Request, res: Response) => {
      const [profileEdits, listingEdits] = await Promise.all([
        pool.query<{
          edit_id: string;
          seller_id: string;
          display_name: string;
          proposed_payload: Record<string, unknown>;
          flag_reasons: string[];
          created_at: string;
        }>(
          `SELECT p.edit_id, p.seller_id, u.display_name, p.proposed_payload, p.flag_reasons, p.created_at
           FROM profile_pending_edits p
           JOIN users u ON u.user_id = p.seller_id
           WHERE p.status = 'PENDING'
           ORDER BY p.created_at ASC LIMIT 100`,
        ),
        pool.query<{
          edit_id: string;
          listing_id: string;
          seller_id: string;
          title: string;
          display_name: string;
          proposed_payload: Record<string, unknown>;
          flag_reasons: string[];
          created_at: string;
        }>(
          `SELECT l.edit_id, l.listing_id, l.seller_id, lst.title, u.display_name,
                  l.proposed_payload, l.flag_reasons, l.created_at
           FROM listing_pending_edits l
           JOIN listings lst ON lst.listing_id = l.listing_id
           JOIN users u ON u.user_id = l.seller_id
           WHERE l.status = 'PENDING'
           ORDER BY l.created_at ASC LIMIT 100`,
        ),
      ]);

      const items = [
        ...profileEdits.rows.map((r) => ({
          editId: r.edit_id,
          kind: 'PROFILE' as const,
          targetId: r.seller_id,
          sellerId: r.seller_id,
          sellerName: r.display_name,
          title: r.display_name,
          flagReasons: r.flag_reasons,
          proposedPayload: r.proposed_payload,
          createdAt: r.created_at,
        })),
        ...listingEdits.rows.map((r) => ({
          editId: r.edit_id,
          kind: 'LISTING' as const,
          targetId: r.listing_id,
          sellerId: r.seller_id,
          sellerName: r.display_name,
          title: r.title,
          flagReasons: r.flag_reasons,
          proposedPayload: r.proposed_payload,
          createdAt: r.created_at,
        })),
      ].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      res.json({ items });
    },
  );

  router.post(
    '/admin/moderation/pending-edits/:id/decide',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const parsed = pendingEditDecideSchema.safeParse(req.body);
      if (!parsed.success || parsed.data.reason.trim().length < 3) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid decision and reason are required.' } });
        return;
      }
      const { kind, decision, reason } = parsed.data;
      const newStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      let syncTarget: { kind: 'PROFILE' | 'LISTING'; id: string } | null = null;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (kind === 'PROFILE') {
          const upd = await client.query<{
            seller_id: string;
            proposed_payload: Record<string, unknown>;
          }>(
            `UPDATE profile_pending_edits
             SET status = $2, reviewed_at = NOW()
             WHERE edit_id = $1 AND status = 'PENDING'
             RETURNING seller_id, proposed_payload`,
            [id, newStatus],
          );
          if (upd.rows.length === 0) {
            await client.query('ROLLBACK');
            res.status(404).json({ error: { code: 'EDIT_NOT_FOUND', message: 'Pending profile edit not found.' } });
            return;
          }
          const editRow = upd.rows[0]!;
          if (decision === 'APPROVE') {
            const p = editRow.proposed_payload;
            await client.query(
              `UPDATE seller_profiles
               SET headline = COALESCE($2, headline),
                   bio = COALESCE($3, bio),
                   accessibility_notes = COALESCE($4, accessibility_notes),
                   updated_at = NOW()
               WHERE seller_id = $1`,
              [
                editRow.seller_id,
                typeof p.headline === 'string' ? p.headline : null,
                typeof p.bio === 'string' ? p.bio : null,
                typeof p.accessibilityNotes === 'string' ? p.accessibilityNotes : null,
              ],
            );
            syncTarget = { kind: 'PROFILE', id: editRow.seller_id };
          }
        } else {
          const upd = await client.query<{
            listing_id: string;
            proposed_payload: Record<string, unknown>;
          }>(
            `UPDATE listing_pending_edits
             SET status = $2, reviewed_at = NOW()
             WHERE edit_id = $1 AND status = 'PENDING'
             RETURNING listing_id, proposed_payload`,
            [id, newStatus],
          );
          if (upd.rows.length === 0) {
            await client.query('ROLLBACK');
            res.status(404).json({ error: { code: 'EDIT_NOT_FOUND', message: 'Pending listing edit not found.' } });
            return;
          }
          const editRow = upd.rows[0]!;
          if (decision === 'APPROVE') {
            const p = editRow.proposed_payload;
            await client.query(
              `UPDATE listings
               SET title = COALESCE($2, title),
                   description = COALESCE($3, description),
                   updated_at = NOW()
               WHERE listing_id = $1`,
              [
                editRow.listing_id,
                typeof p.title === 'string' ? p.title : null,
                typeof p.description === 'string' ? p.description : null,
              ],
            );
            syncTarget = { kind: 'LISTING', id: editRow.listing_id };
          }
        }

        await writeAuditLogWithClient(client, {
          actorId: req.authUser!.userId,
          actorRole: `ADMIN:${req.authUser!.adminScope ?? 'SUPER_ADMIN'}`,
          action: `PENDING_EDIT_${newStatus}`,
          targetType: kind === 'PROFILE' ? 'PROFILE_PENDING_EDIT' : 'LISTING_PENDING_EDIT',
          targetId: id,
          afterState: { decision, reason },
          requestId: req.requestId ?? null,
        });
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }

      if (syncTarget?.kind === 'PROFILE') {
        await syncSellerInSearchIndex(pool, syncTarget.id).catch(() => {});
      } else if (syncTarget?.kind === 'LISTING') {
        await syncListingInSearchIndex(pool, syncTarget.id).catch(() => {});
      }

      res.json({ editId: id, kind, status: newStatus });
    },
  );

  // 8. Admin User Management (SUPER_ADMIN only)
  router.get(
    '/admin/users',
    requireCapability(pool, 'manage_user_status'),
    requireAdminScope(pool, ['SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const role = req.query.role ? String(req.query.role) : '';
      const status = req.query.status ? String(req.query.status) : '';
      const verificationState = req.query.verificationState ? String(req.query.verificationState) : '';
      const adminScope = req.query.adminScope ? String(req.query.adminScope) : '';
      const q = req.query.q ? String(req.query.q).trim() : '';
      const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
      const offset = Math.max(0, Number(req.query.offset ?? 0));

      const clauses: string[] = [];
      const params: unknown[] = [];

      if (role && ['ADMIN', 'SELLER', 'BUYER'].includes(role)) {
        params.push(role);
        clauses.push(`u.role = $${params.length}::user_role`);
      }
      if (status && ['ACTIVE', 'SUSPENDED', 'REMOVED'].includes(status)) {
        params.push(status);
        clauses.push(`u.account_status = $${params.length}::account_status`);
      }
      if (verificationState) {
        params.push(verificationState);
        clauses.push(`sp.verification_state = $${params.length}::verification_state`);
      }
      if (adminScope && ['SUPER_ADMIN', 'MODERATOR', 'REVIEWER'].includes(adminScope)) {
        params.push(adminScope);
        clauses.push(`u.admin_scope = $${params.length}::admin_scope`);
      }
      if (q) {
        params.push(`%${q}%`);
        clauses.push(
          `(u.display_name ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length} OR COALESCE(u.city, '') ILIKE $${params.length})`,
        );
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      params.push(limit, offset);

      const rows = await pool.query<{
        user_id: string;
        display_name: string;
        role: string;
        admin_scope: string | null;
        account_status: string;
        verification_state: string | null;
        city: string | null;
        state: string | null;
        created_at: string;
        last_login_at: string | null;
        history_count: string;
      }>(
        `SELECT u.user_id, u.display_name, u.role, u.admin_scope, u.account_status,
                sp.verification_state, u.city, u.state, u.created_at, u.last_login_at,
                (SELECT COUNT(*) FROM user_moderation_history h WHERE h.user_id = u.user_id) AS history_count
         FROM users u
         LEFT JOIN seller_profiles sp ON sp.seller_id = u.user_id
         ${whereSql}
         ORDER BY u.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );

      res.json({
        items: rows.rows.map((r) => ({
          userId: r.user_id,
          displayName: r.display_name,
          role: r.role,
          adminScope: r.admin_scope,
          accountStatus: r.account_status,
          verificationState: r.verification_state,
          city: r.city,
          state: r.state,
          createdAt: r.created_at,
          lastLoginAt: r.last_login_at,
          historyCount: Number(r.history_count),
        })),
      });
    },
  );

  router.get(
    '/admin/users/:id/history',
    requireCapability(pool, 'manage_user_status'),
    requireAdminScope(pool, ['SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const [userRes, histRes, repRes] = await Promise.all([
        pool.query<{
          user_id: string;
          display_name: string;
          role: string;
          account_status: string;
          verification_state: string | null;
        }>(
          `SELECT u.user_id, u.display_name, u.role, u.account_status, sp.verification_state
           FROM users u LEFT JOIN seller_profiles sp ON sp.seller_id = u.user_id
           WHERE u.user_id = $1`,
          [id],
        ),
        pool.query<{
          history_id: string;
          action: string;
          reason: string;
          suspend_until: string | null;
          created_at: string;
          admin_name: string;
        }>(
          `SELECT h.history_id, h.action, h.reason, h.suspend_until, h.created_at,
                  a.display_name AS admin_name
           FROM user_moderation_history h
           JOIN users a ON a.user_id = h.admin_id
           WHERE h.user_id = $1
           ORDER BY h.created_at DESC LIMIT 100`,
          [id],
        ),
        pool.query<{
          report_id: string;
          reference_code: string;
          reason_code: string;
          priority: string;
          status: string;
          opened_at: string;
        }>(
          `SELECT report_id, reference_code, reason_code, priority, status, opened_at
           FROM reports
           WHERE (target_type IN ('USER', 'PROFILE') AND target_id = $1)
           ORDER BY opened_at DESC LIMIT 50`,
          [id],
        ),
      ]);

      const userRow = userRes.rows[0];
      if (!userRow) {
        res.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'User not found.' } });
        return;
      }

      res.json({
        user: {
          userId: userRow.user_id,
          displayName: userRow.display_name,
          role: userRow.role,
          accountStatus: userRow.account_status,
          verificationState: userRow.verification_state,
        },
        history: histRes.rows.map((h) => ({
          historyId: h.history_id,
          action: h.action,
          reason: h.reason,
          suspendUntil: h.suspend_until,
          createdAt: h.created_at,
          adminName: h.admin_name,
        })),
        reports: repRes.rows.map((r) => ({
          reportId: r.report_id,
          referenceCode: r.reference_code,
          reasonCode: r.reason_code,
          priority: r.priority,
          status: r.status,
          openedAt: r.opened_at,
        })),
      });
    },
  );

  router.post(
    '/admin/users/:id/status',
    requireCapability(pool, 'manage_user_status'),
    requireAdminScope(pool, ['SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const parsed = singleUserStatusSchema.safeParse(req.body);
      if (!parsed.success || parsed.data.reason.trim().length < 3) {
        res.status(400).json({ error: { code: 'MODERATION_REASON_REQUIRED', message: 'Action and non-empty reason are required.' } });
        return;
      }
      const { action, reason, suspendDays } = parsed.data;
      if (id === req.authUser!.userId && (action === 'SUSPEND' || action === 'REMOVE')) {
        res.status(400).json({ error: { code: 'SELF_MODERATION_BLOCKED', message: 'You cannot suspend or remove your own account.' } });
        return;
      }

      const client = await pool.connect();
      let nextSellerState: SellerVerificationState | null = null;
      try {
        await client.query('BEGIN');
        const out = await applyUserLifecycleChange(client, {
          userId: id,
          adminId: req.authUser!.userId,
          action,
          reason,
          suspendDays,
        });
        nextSellerState = out.nextSellerState;
        await writeAuditLogWithClient(client, {
          actorId: req.authUser!.userId,
          actorRole: `ADMIN:${req.authUser!.adminScope ?? 'SUPER_ADMIN'}`,
          action: `ADMIN_USER_${action}`,
          targetType: 'USER',
          targetId: id,
          afterState: { action, reason, nextSellerState },
          requestId: req.requestId ?? null,
        });
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        const statusCode = (err as { statusCode?: number }).statusCode;
        const code = (err as { code?: string }).code;
        if (statusCode && code) {
          res.status(statusCode).json({ error: { code, message: (err as Error).message } });
          return;
        }
        throw err;
      } finally {
        client.release();
      }

      if (action === 'REINSTATE' && nextSellerState === 'APPROVED') {
        await syncSellerInSearchIndex(pool, id).catch(() => {});
      }
      await notifyAffectedUser(pool, notifications, id, action, reason);
      res.json({ userId: id, action, nextSellerState });
    },
  );

  router.post(
    '/admin/users/bulk-action',
    requireCapability(pool, 'manage_user_status'),
    requireAdminScope(pool, ['SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const parsed = bulkUserActionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid bulk action payload.' } });
        return;
      }
      const { userIds, action, reason, confirmed } = parsed.data;
      if (!confirmed) {
        res.status(400).json({ error: { code: 'CONFIRMATION_REQUIRED', message: 'Explicit confirmation is required for bulk actions.' } });
        return;
      }
      if (userIds.length === 0 || userIds.length > 100) {
        res.status(400).json({ error: { code: 'BULK_LIMIT_EXCEEDED', message: 'Bulk actions must target between 1 and 100 users.' } });
        return;
      }
      if (reason.trim().length < 3) {
        res.status(400).json({ error: { code: 'MODERATION_REASON_REQUIRED', message: 'A non-empty moderation reason is required.' } });
        return;
      }
      if (userIds.includes(req.authUser!.userId)) {
        res.status(400).json({ error: { code: 'SELF_MODERATION_BLOCKED', message: 'You cannot include your own account in a bulk action.' } });
        return;
      }

      const uniqueIds = Array.from(new Set(userIds));
      const client = await pool.connect();
      const reinstatedSellers: string[] = [];

      try {
        await client.query('BEGIN');
        for (const uid of uniqueIds) {
          const out = await applyUserLifecycleChange(client, {
            userId: uid,
            adminId: req.authUser!.userId,
            action,
            reason,
          });
          if (action === 'REINSTATE' && out.nextSellerState === 'APPROVED') {
            reinstatedSellers.push(uid);
          }
        }
        await writeAuditLogWithClient(client, {
          actorId: req.authUser!.userId,
          actorRole: `ADMIN:${req.authUser!.adminScope ?? 'SUPER_ADMIN'}`,
          action: `BULK_USER_${action}`,
          targetType: 'USER_BATCH',
          targetId: `${uniqueIds.length}-users`,
          afterState: { count: uniqueIds.length, action, reason },
          requestId: req.requestId ?? null,
        });
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        const statusCode = (err as { statusCode?: number }).statusCode;
        const code = (err as { code?: string }).code;
        if (statusCode && code) {
          res.status(statusCode).json({ error: { code, message: (err as Error).message } });
          return;
        }
        throw err;
      } finally {
        client.release();
      }

      for (const sid of reinstatedSellers) {
        await syncSellerInSearchIndex(pool, sid).catch(() => {});
      }

      res.json({ processedCount: uniqueIds.length, action });
    },
  );

  // 9. Admin Analytics (SUPER_ADMIN only, strictly aggregated and PII-free)
  async function loadAnalytics(fromDate: Date, toDate: Date) {
    const [sellerStates, udidTurnaroundRows, categoryRows, regionRows, inquiryRows, reportRows] =
      await Promise.all([
        pool.query<{ state: string; count: string }>(
          `SELECT verification_state AS state, COUNT(*)::text AS count
           FROM seller_profiles
           GROUP BY verification_state
           ORDER BY verification_state ASC`,
        ),
        pool.query<{ hours: string }>(
          `SELECT EXTRACT(EPOCH FROM (decided_at - submitted_at)) / 3600.0 AS hours
           FROM udid_verifications
           WHERE decided_at IS NOT NULL
             AND submitted_at >= $1 AND submitted_at <= $2`,
          [fromDate.toISOString(), toDate.toISOString()],
        ),
        pool.query<{
          category_id: string;
          name_en: string;
          name_hi: string;
          type: string;
          count: string;
        }>(
          `SELECT c.category_id, c.name_en, c.name_hi, c.type, COUNT(l.listing_id)::text AS count
           FROM categories c
           LEFT JOIN listings l ON l.category_id = c.category_id AND l.status = 'ACTIVE'
           GROUP BY c.category_id, c.name_en, c.name_hi, c.type
           ORDER BY COUNT(l.listing_id) DESC, c.name_en ASC`,
        ),
        pool.query<{ state: string; city: string; count: string }>(
          `SELECT COALESCE(sp.state, 'Unknown') AS state,
                  COALESCE(sp.city, 'Unknown') AS city,
                  COUNT(l.listing_id)::text AS count
           FROM listings l
           JOIN seller_profiles sp ON sp.seller_id = l.seller_id
           WHERE l.status = 'ACTIVE'
           GROUP BY sp.state, sp.city
           ORDER BY COUNT(l.listing_id) DESC
           LIMIT 25`,
        ),
        pool.query<{ state: string; count: string }>(
          `SELECT state, COUNT(*)::text AS count
           FROM inquiries
           WHERE created_at >= $1 AND created_at <= $2
           GROUP BY state`,
          [fromDate.toISOString(), toDate.toISOString()],
        ),
        pool.query<{
          priority: string;
          status: string;
          first_response_hours: string | null;
          opened_at: string;
        }>(
          `SELECT priority, status,
                  CASE WHEN first_response_at IS NOT NULL
                    THEN (EXTRACT(EPOCH FROM (first_response_at - opened_at)) / 3600.0)::text
                    ELSE NULL
                  END AS first_response_hours,
                  opened_at
           FROM reports
           WHERE opened_at >= $1 AND opened_at <= $2`,
          [fromDate.toISOString(), toDate.toISOString()],
        ),
      ]);

    const hours = udidTurnaroundRows.rows
      .map((r) => Math.max(0, Number(r.hours)))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);

    const inquiryCounts: {
      SUBMITTED: number;
      ACCEPTED: number;
      DECLINED: number;
      EXPIRED: number;
    } = {
      SUBMITTED: 0,
      ACCEPTED: 0,
      DECLINED: 0,
      EXPIRED: 0,
    };
    for (const r of inquiryRows.rows) {
      if (r.state === 'SUBMITTED' || r.state === 'ACCEPTED' || r.state === 'DECLINED' || r.state === 'EXPIRED') {
        inquiryCounts[r.state] = Number(r.count);
      }
    }
    const totalInquiries =
      inquiryCounts.SUBMITTED +
      inquiryCounts.ACCEPTED +
      inquiryCounts.DECLINED +
      inquiryCounts.EXPIRED;

    const nowMs = Date.now();
    let openReports = 0;
    let p1Open = 0;
    let p2Open = 0;
    let slaBreachCount = 0;
    const responseHours: number[] = [];

    for (const r of reportRows.rows) {
      if (r.status === 'OPEN' || r.status === 'IN_REVIEW' || r.status === 'APPEALED') {
        openReports += 1;
        if (r.priority === 'P1') p1Open += 1;
        else p2Open += 1;
        const limitHrs = r.priority === 'P1' ? 24 : 72;
        if (nowMs - new Date(r.opened_at).getTime() > limitHrs * 3600_000) {
          slaBreachCount += 1;
        }
      }
      if (r.first_response_hours !== null) {
        responseHours.push(Math.max(0, Number(r.first_response_hours)));
      }
    }

    const avgFirstResponseHours =
      responseHours.length === 0
        ? 0
        : Math.round((responseHours.reduce((a, b) => a + b, 0) / responseHours.length) * 10) / 10;

    return {
      sellersByVerificationState: sellerStates.rows.map((r) => ({
        state: r.state,
        count: Number(r.count),
      })),
      udidTurnaround: {
        medianWorkingHours: computePercentile(hours, 50),
        p90WorkingHours: computePercentile(hours, 90),
        decidedCount: hours.length,
      },
      listingsByCategory: categoryRows.rows.map((r) => ({
        categoryId: r.category_id,
        nameEn: r.name_en,
        nameHi: r.name_hi,
        type: r.type,
        count: Number(r.count),
      })),
      listingsByRegion: regionRows.rows.map((r) => ({
        state: r.state,
        city: r.city,
        count: Number(r.count),
      })),
      inquiries: {
        total: totalInquiries,
        submitted: inquiryCounts.SUBMITTED,
        accepted: inquiryCounts.ACCEPTED,
        declined: inquiryCounts.DECLINED,
        expired: inquiryCounts.EXPIRED,
        acceptanceRatePct: computeInquiryAcceptanceRate(
          inquiryCounts.ACCEPTED,
          inquiryCounts.DECLINED,
          inquiryCounts.EXPIRED,
        ),
      },
      moderation: {
        openReports,
        p1Open,
        p2Open,
        avgFirstResponseHours,
        slaBreachCount,
      },
    };
  }

  router.get(
    '/admin/analytics',
    requireCapability(pool, 'view_analytics'),
    requireAdminScope(pool, ['SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const { rangeLabel, fromDate, toDate } = parseAnalyticsRange(req.query);
      const data = await loadAnalytics(fromDate, toDate);
      res.json({
        range: rangeLabel,
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        ...data,
      });
    },
  );

  router.get(
    '/admin/analytics/export.csv',
    requireCapability(pool, 'view_analytics'),
    requireAdminScope(pool, ['SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const { fromDate, toDate } = parseAnalyticsRange(req.query);
      const data = await loadAnalytics(fromDate, toDate);

      const lines: string[] = ['section,dimension,detail,value'];
      for (const s of data.sellersByVerificationState) {
        lines.push([escapeCsvCell('sellers'), escapeCsvCell(s.state), escapeCsvCell('count'), escapeCsvCell(s.count)].join(','));
      }
      lines.push(
        `udid_turnaround,median_working_hours,hours,${escapeCsvCell(data.udidTurnaround.medianWorkingHours)}`,
        `udid_turnaround,p90_working_hours,hours,${escapeCsvCell(data.udidTurnaround.p90WorkingHours)}`,
        `udid_turnaround,decided_count,count,${escapeCsvCell(data.udidTurnaround.decidedCount)}`,
      );
      for (const c of data.listingsByCategory) {
        lines.push([escapeCsvCell('listings_category'), escapeCsvCell(c.nameEn), escapeCsvCell(c.type), escapeCsvCell(c.count)].join(','));
      }
      for (const r of data.listingsByRegion) {
        lines.push([escapeCsvCell('listings_region'), escapeCsvCell(r.state), escapeCsvCell(r.city), escapeCsvCell(r.count)].join(','));
      }
      lines.push(
        `inquiries,total,count,${escapeCsvCell(data.inquiries.total)}`,
        `inquiries,accepted,count,${escapeCsvCell(data.inquiries.accepted)}`,
        `inquiries,declined,count,${escapeCsvCell(data.inquiries.declined)}`,
        `inquiries,expired,count,${escapeCsvCell(data.inquiries.expired)}`,
        `inquiries,acceptance_rate_pct,percent,${escapeCsvCell(data.inquiries.acceptanceRatePct)}`,
        `moderation,open_reports,count,${escapeCsvCell(data.moderation.openReports)}`,
        `moderation,avg_first_response_hours,hours,${escapeCsvCell(data.moderation.avgFirstResponseHours)}`,
        `moderation,sla_breach_count,count,${escapeCsvCell(data.moderation.slaBreachCount)}`,
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="able-analytics.csv"');
      res.status(200).send(lines.join('\n') + '\n');
    },
  );

  // 10. Audit Log Viewer & Hash-Chain Verification (SUPER_ADMIN only)
  router.get(
    '/admin/audit-logs',
    requireCapability(pool, 'read_audit_log'),
    requireAdminScope(pool, ['SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const actorId = req.query.actorId ? String(req.query.actorId).trim() : '';
      const targetId = req.query.targetId ? String(req.query.targetId).trim() : '';
      const action = req.query.action ? String(req.query.action).trim() : '';
      const from = req.query.from ? String(req.query.from).trim() : '';
      const to = req.query.to ? String(req.query.to).trim() : '';
      const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
      const offset = Math.max(0, Number(req.query.offset ?? 0));

      const clauses: string[] = [];
      const params: unknown[] = [];

      if (actorId) {
        params.push(actorId);
        clauses.push(`a.actor_id::text = $${params.length}`);
      }
      if (targetId) {
        params.push(targetId);
        clauses.push(`a.target_id = $${params.length}`);
      }
      if (action) {
        params.push(`%${action}%`);
        clauses.push(`a.action ILIKE $${params.length}`);
      }
      if (from) {
        const d = new Date(from);
        if (!Number.isNaN(d.getTime())) {
          params.push(d.toISOString());
          clauses.push(`a.occurred_at >= $${params.length}::timestamptz`);
        }
      }
      if (to) {
        const d = new Date(to);
        if (!Number.isNaN(d.getTime())) {
          params.push(d.toISOString());
          clauses.push(`a.occurred_at <= $${params.length}::timestamptz`);
        }
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const countRes = await pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM audit_logs a ${whereSql}`,
        params,
      );

      const listParams = [...params, limit, offset];
      const rows = await pool.query<{
        audit_id: string;
        occurred_at: string;
        actor_id: string | null;
        actor_role: string;
        action: string;
        target_type: string;
        target_id: string;
        before_hash: string;
        after_hash: string;
        prev_entry_hash: string;
        entry_hash: string;
        request_id: string | null;
      }>(
        `SELECT a.audit_id, a.occurred_at, a.actor_id, a.actor_role, a.action,
                a.target_type, a.target_id, a.before_hash, a.after_hash,
                a.prev_entry_hash, a.entry_hash, a.request_id
         FROM audit_logs a
         ${whereSql}
         ORDER BY a.audit_id DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams,
      );

      res.json({
        total: Number(countRes.rows[0]?.total ?? 0),
        items: rows.rows.map((r) => ({
          auditId: Number(r.audit_id),
          occurredAt: r.occurred_at,
          actorId: r.actor_id,
          actorRole: r.actor_role,
          action: r.action,
          targetType: r.target_type,
          targetId: r.target_id,
          beforeHash: r.before_hash,
          afterHash: r.after_hash,
          prevEntryHash: r.prev_entry_hash,
          entryHash: r.entry_hash,
          requestId: r.request_id,
        })),
      });
    },
  );

  router.post(
    '/admin/audit-logs/verify',
    requireCapability(pool, 'read_audit_log'),
    requireAdminScope(pool, ['SUPER_ADMIN']),
    async (_req: Request, res: Response) => {
      const result = await verifyAuditHashChain(pool);
      res.status(result.valid ? 200 : 409).json(result);
    },
  );

  return router;
}
