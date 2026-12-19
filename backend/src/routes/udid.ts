import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requireAdminScope, requireCapability } from '../middleware/auth.js';
import {
  IllegalStateTransitionError,
  transitionSellerState,
  type SellerVerificationState,
} from '../seller/stateMachine.js';
import {
  createSignedDocToken,
  decryptUdid,
  encryptUdid,
  hashUdid,
  maskUdid,
  verifySignedDocToken,
} from '../udid/crypto.js';
import { runUdidPrechecks } from '../udid/precheck.js';
import { writeAuditLog } from '../audit/logger.js';
import type { NotificationProvider } from '../notifications/provider.js';
import { dispatchNotification } from '../notifications/service.js';
import { syncSellerInSearchIndex } from '../search/service.js';
import { putStorageObject, type StorageAdapter } from '../storage/adapter.js';

const submitSchema = z.object({
  udidNumber: z.string().min(4).max(40),
  certificateOnly: z.boolean().default(false),
  documentType: z.enum(['UDID_CARD', 'DISABILITY_CERTIFICATE']),
  validityType: z.enum(['PERMANENT', 'TEMPORARY']),
  validUntil: z.string().optional(),
  fileBase64: z.string().min(1),
  imageQualityScore: z.number().min(0).optional(),
});

const decisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reasonCode: z.string().optional(),
  note: z.string().optional(),
});

export interface UdidRouterDeps {
  pool: Pool;
  storage: StorageAdapter;
  jwtSecret: string;
  notifications: NotificationProvider;
}

export function createUdidRouter(deps: UdidRouterDeps): Router {
  const router = Router();
  const { pool, storage, jwtSecret, notifications } = deps;

  router.get('/seller/udid/status', async (req: Request, res: Response) => {
    if (!req.authUser || (req.authUser.role !== 'SELLER_OTHER' && req.authUser.role !== 'SELLER_APPROVED')) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const spRes = await pool.query<{ verification_state: SellerVerificationState }>(
      'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
      [req.authUser.userId],
    );
    const uvRes = await pool.query<{
      verification_id: string;
      udid_number_enc: string;
      status: string;
      decision_reason_code: string | null;
      decision_note: string | null;
      submitted_at: string;
    }>(
      'SELECT verification_id, udid_number_enc, status, decision_reason_code, decision_note, submitted_at FROM udid_verifications WHERE seller_id = $1 ORDER BY submitted_at DESC LIMIT 1',
      [req.authUser.userId],
    );
    const latest = uvRes.rows[0];
    res.json({
      verificationState: spRes.rows[0]?.verification_state ?? 'DRAFT',
      maskedUdid: latest ? maskUdid(decryptUdid(latest.udid_number_enc)) : null,
      isManagerSession: Boolean(req.authUser.onBehalfOfId),
      latestVerification: latest
        ? {
            verificationId: latest.verification_id,
            status: latest.status,
            reasonCode: latest.decision_reason_code,
            note: latest.decision_note,
            submittedAt: latest.submitted_at,
          }
        : null,
    });
  });

  router.post('/seller/udid/submit', async (req: Request, res: Response) => {
    if (!req.authUser || (req.authUser.role !== 'SELLER_OTHER' && req.authUser.role !== 'SELLER_APPROVED')) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    if (req.authUser.onBehalfOfId) {
      await writeAuditLog(pool, {
        actorId: req.authUser.userId,
        onBehalfOfId: req.authUser.onBehalfOfId,
        actorRole: req.authUser.role,
        action: 'RBAC_DENIED:udid_manager_blocked',
        targetType: 'UDID_VERIFICATION',
        targetId: req.authUser.userId,
        ipAddress: req.ip ?? null,
        requestId: req.requestId ?? null,
      }).catch(() => {});
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Guardians/Caregivers cannot submit or modify UDID numbers.',
        },
      });
      return;
    }
    const parsed = submitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please complete all required UDID fields.' } });
      return;
    }
    const data = parsed.data;
    if (!data.certificateOnly && data.udidNumber.trim().length !== 18) {
      res.status(400).json({ error: { code: 'INVALID_UDID', message: 'UDID number must be 18 characters.' } });
      return;
    }
    if (data.validityType === 'TEMPORARY') {
      if (!data.validUntil || new Date(data.validUntil) <= new Date()) {
        res.status(400).json({ error: { code: 'INVALID_EXPIRY', message: 'Temporary UDID expiry date must be in the future.' } });
        return;
      }
    }

    const buffer = Buffer.from(data.fileBase64, 'base64');
    const precheck = await runUdidPrechecks(buffer, {
      imageQualityScore: data.imageQualityScore,
    });
    if (!precheck.ok) {
      res.status(400).json({ error: { code: 'PRECHECK_FAILED', message: precheck.reason } });
      return;
    }

    const udidHash = hashUdid(data.udidNumber);
    const dupRes = await pool.query<{ seller_id: string }>(
      `SELECT uv.seller_id FROM udid_verifications uv
       JOIN users u ON u.user_id = uv.seller_id
       WHERE uv.udid_number_hash = $1 AND uv.seller_id <> $2 AND u.account_status <> 'REMOVED'
       LIMIT 1`,
      [udidHash, req.authUser.userId],
    );
    if (dupRes.rows.length > 0) {
      await pool.query(
        "INSERT INTO admin_flags (flag_type, target_type, target_id, details) VALUES ('DUPLICATE_UDID', 'SELLER', $1, $2::jsonb)",
        [req.authUser.userId, JSON.stringify({ udidHash })],
      );
      res.status(409).json({
        error: { code: 'UDID_UNAVAILABLE', message: 'This UDID number cannot be used.' },
      });
      return;
    }

    const countRes = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM udid_verifications WHERE seller_id = $1 AND submitted_at > NOW() - INTERVAL '30 days'",
      [req.authUser.userId],
    );
    if (Number(countRes.rows[0]?.count ?? 0) >= 5) {
      res.status(429).json({
        error: { code: 'RESUBMIT_LIMIT', message: 'Maximum 5 verification submissions per 30 days reached.' },
      });
      return;
    }

    const spRes = await pool.query<{ verification_state: SellerVerificationState }>(
      'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
      [req.authUser.userId],
    );
    const currentState = spRes.rows[0]?.verification_state ?? 'DRAFT';
    try {
      transitionSellerState(currentState, 'PENDING_VERIFICATION');
    } catch (err) {
      if (err instanceof IllegalStateTransitionError) {
        await writeAuditLog(pool, {
          actorId: req.authUser.userId,
          actorRole: req.authUser.role,
          action: 'ILLEGAL_STATE_TRANSITION',
          targetType: 'SELLER_PROFILE',
          targetId: req.authUser.userId,
          beforeState: { verificationState: currentState },
          afterState: { attempted: 'PENDING_VERIFICATION' },
          requestId: req.requestId ?? null,
        });
        res.status(409).json({ error: { code: 'ILLEGAL_TRANSITION', message: err.message } });
        return;
      }
      throw err;
    }

    const priorRes = await pool.query<{ verification_id: string; attempt_no: number }>(
      'SELECT verification_id, attempt_no FROM udid_verifications WHERE seller_id = $1 ORDER BY attempt_no DESC LIMIT 1',
      [req.authUser.userId],
    );
    const prior = priorRes.rows[0];
    const attemptNo = (prior?.attempt_no ?? 0) + 1;
    const objectKey = crypto.randomUUID();
    await putStorageObject(
      storage,
      'udid-private',
      objectKey,
      buffer,
      precheck.detectedMime ?? 'application/octet-stream',
    );

    const insertRes = await pool.query<{ verification_id: string }>(
      `INSERT INTO udid_verifications (
        seller_id, attempt_no, prior_verification_id, udid_number_enc, udid_number_hash,
        certificate_only, document_type, document_object_key, validity_type, valid_until, precheck_result
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
      RETURNING verification_id`,
      [
        req.authUser.userId,
        attemptNo,
        prior?.verification_id ?? null,
        encryptUdid(data.udidNumber.trim()),
        udidHash,
        data.certificateOnly,
        data.documentType,
        objectKey,
        data.validityType,
        data.validUntil ?? null,
        JSON.stringify(precheck),
      ],
    );

    await pool.query(
      "UPDATE seller_profiles SET verification_state = 'PENDING_VERIFICATION', updated_at = NOW() WHERE seller_id = $1",
      [req.authUser.userId],
    );
    const userRes = await pool.query<{ email: string | null; mobile: string | null }>(
      'SELECT email, mobile FROM users WHERE user_id = $1',
      [req.authUser.userId],
    );
    const sellerContact = userRes.rows[0];
    await dispatchNotification(pool, notifications, {
      userId: req.authUser.userId,
      event: 'UDID_SUBMITTED',
      email: sellerContact?.email ?? null,
      mobile: sellerContact?.mobile ?? null,
      subject: 'UDID Verification Submitted — Pending Verification',
      heading: 'UDID Verification Received',
      paragraphs: [
        'Your UDID verification has been submitted and your status is now Pending Verification.',
        'Target review turnaround: 3 working days.',
      ],
      payload: { verificationId: insertRes.rows[0]!.verification_id },
    });
    await writeAuditLog(pool, {
      actorId: req.authUser.userId,
      actorRole: req.authUser.role,
      action: 'UDID_SUBMITTED',
      targetType: 'UDID_VERIFICATION',
      targetId: insertRes.rows[0]!.verification_id,
      beforeState: { verificationState: currentState },
      afterState: { verificationState: 'PENDING_VERIFICATION', attemptNo },
      requestId: req.requestId ?? null,
    });

    res.status(201).json({
      verificationId: insertRes.rows[0]!.verification_id,
      verificationState: 'PENDING_VERIFICATION',
      maskedUdid: maskUdid(data.udidNumber),
    });
  });

  router.get(
    '/admin/verifications',
    requireCapability(pool, 'approve_reject_seller'),
    requireAdminScope(pool, ['REVIEWER', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const stateFilter = req.query.state ? String(req.query.state) : 'SUBMITTED';
      const sellerStateFilter = req.query.sellerState ? String(req.query.sellerState) : '';
      const duplicateFlagFilter = req.query.duplicateFlag ? String(req.query.duplicateFlag) : '';
      const reviewerFilter = req.query.reviewer ? String(req.query.reviewer).trim() : '';

      const whereClauses: string[] = [];
      const params: unknown[] = [];

      if (stateFilter && stateFilter !== 'ALL') {
        params.push(stateFilter);
        whereClauses.push(`uv.status = $${params.length}`);
      }
      if (sellerStateFilter && sellerStateFilter !== 'ALL') {
        params.push(sellerStateFilter);
        whereClauses.push(`sp.verification_state = $${params.length}`);
      }
      if (duplicateFlagFilter === 'true') {
        whereClauses.push(
          "EXISTS (SELECT 1 FROM admin_flags af WHERE af.flag_type = 'DUPLICATE_UDID' AND af.target_type = 'SELLER' AND af.target_id = uv.seller_id::text AND af.resolved_at IS NULL)",
        );
      } else if (duplicateFlagFilter === 'false') {
        whereClauses.push(
          "NOT EXISTS (SELECT 1 FROM admin_flags af WHERE af.flag_type = 'DUPLICATE_UDID' AND af.target_type = 'SELLER' AND af.target_id = uv.seller_id::text AND af.resolved_at IS NULL)",
        );
      }
      if (reviewerFilter) {
        if (reviewerFilter === 'unassigned') {
          whereClauses.push('uv.reviewer_id IS NULL');
        } else if (reviewerFilter === 'assigned') {
          whereClauses.push('uv.reviewer_id IS NOT NULL');
        } else {
          params.push(`%${reviewerFilter}%`);
          whereClauses.push(`(uv.reviewer_id::text ILIKE $${params.length} OR COALESCE(rev.display_name, '') ILIKE $${params.length})`);
        }
      }

      const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
      const rows = await pool.query<{
        verification_id: string;
        seller_id: string;
        display_name: string;
        email: string | null;
        mobile: string | null;
        city: string | null;
        state: string | null;
        headline: string | null;
        udid_number_enc: string;
        document_type: string;
        validity_type: string;
        status: string;
        seller_state: string;
        reviewer_id: string | null;
        reviewer_name: string | null;
        duplicate_flagged: boolean;
        submitted_at: string;
        decision_reason_code: string | null;
        decision_note: string | null;
      }>(
        `SELECT uv.verification_id,
                uv.seller_id,
                u.display_name,
                u.email,
                u.mobile,
                COALESCE(sp.city, u.city) AS city,
                COALESCE(sp.state, u.state) AS state,
                sp.headline,
                uv.udid_number_enc,
                uv.document_type,
                uv.validity_type,
                uv.status,
                sp.verification_state AS seller_state,
                uv.reviewer_id,
                rev.display_name AS reviewer_name,
                EXISTS (
                  SELECT 1 FROM admin_flags af
                  WHERE af.flag_type = 'DUPLICATE_UDID'
                    AND af.target_type = 'SELLER'
                    AND af.target_id = uv.seller_id::text
                    AND af.resolved_at IS NULL
                ) AS duplicate_flagged,
                uv.submitted_at,
                uv.decision_reason_code,
                uv.decision_note
         FROM udid_verifications uv
         JOIN users u ON u.user_id = uv.seller_id
         JOIN seller_profiles sp ON sp.seller_id = uv.seller_id
         LEFT JOIN users rev ON rev.user_id = uv.reviewer_id
         ${whereSql}
         ORDER BY uv.submitted_at ASC
         LIMIT 200`,
        params,
      );
      const now = Date.now();
      const items = rows.rows.map((r) => {
        const ageDays = (now - new Date(r.submitted_at).getTime()) / 86400_000;
        let maskedUdid = '****';
        try {
          maskedUdid = maskUdid(decryptUdid(r.udid_number_enc));
        } catch {
          // Seeded placeholder strings may not be AES-GCM payloads
        }
        return {
          verification_id: r.verification_id,
          seller_id: r.seller_id,
          display_name: r.display_name,
          email: r.email ?? null,
          mobile: r.mobile ?? null,
          city: r.city ?? null,
          state: r.state ?? null,
          headline: r.headline ?? null,
          masked_udid: maskedUdid,
          document_type: r.document_type,
          validity_type: r.validity_type,
          status: r.status,
          seller_state: r.seller_state,
          reviewer_id: r.reviewer_id,
          reviewer_name: r.reviewer_name,
          duplicate_flagged: r.duplicate_flagged,
          submitted_at: r.submitted_at,
          decision_reason_code: r.decision_reason_code ?? null,
          decision_note: r.decision_note ?? null,
          overdue: ageDays > 3,
          escalated: ageDays > 5,
        };
      });
      res.json({ items });
    },
  );

  router.post(
    '/admin/verifications/:id/signed-url',
    requireCapability(pool, 'view_udid_documents'),
    requireAdminScope(pool, ['REVIEWER', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const { exp, sig } = createSignedDocToken(id, req.authUser!.userId, jwtSecret, 300);
      await writeAuditLog(pool, {
        actorId: req.authUser!.userId,
        actorRole: req.authUser!.role,
        action: 'UDID_SIGNED_URL_ISSUED',
        targetType: 'UDID_VERIFICATION',
        targetId: id,
        requestId: req.requestId ?? null,
      });
      res.json({
        url: `/api/admin/verifications/${id}/document?exp=${exp}&sig=${sig}`,
        expiresAt: new Date(exp * 1000).toISOString(),
        watermark: { reviewerId: req.authUser!.userId, issuedAt: new Date().toISOString() },
      });
    },
  );

  router.get(
    '/admin/verifications/:id/document',
    requireCapability(pool, 'view_udid_documents'),
    requireAdminScope(pool, ['REVIEWER', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const exp = Number(req.query.exp ?? 0);
      const sig = String(req.query.sig ?? '');
      if (!exp || !sig || !verifySignedDocToken(id, req.authUser!.userId, exp, sig, jwtSecret)) {
        res.status(403).json({ error: { code: 'URL_EXPIRED', message: 'Signed document URL has expired.' } });
        return;
      }
      await writeAuditLog(pool, {
        actorId: req.authUser!.userId,
        actorRole: req.authUser!.role,
        action: 'UDID_DOCUMENT_VIEWED',
        targetType: 'UDID_VERIFICATION',
        targetId: id,
        requestId: req.requestId ?? null,
      });
      res.json({
        verificationId: id,
        watermark: { reviewerId: req.authUser!.userId, viewedAt: new Date().toISOString() },
        note: 'Watermarked document preview',
      });
    },
  );

  router.post(
    '/admin/verifications/:id/decision',
    requireCapability(pool, 'approve_reject_seller'),
    requireAdminScope(pool, ['REVIEWER', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const parsed = decisionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid decision payload.' } });
        return;
      }
      const { decision, reasonCode, note } = parsed.data;
      if (decision === 'REJECT' && (!reasonCode?.trim() || !note || note.trim().length < 20)) {
        res.status(400).json({
          error: { code: 'REJECT_REASON_REQUIRED', message: 'Rejection requires a reason code and a note of at least 20 characters.' },
        });
        return;
      }

      const uvRes = await pool.query<{ seller_id: string; status: string }>(
        'SELECT seller_id, status FROM udid_verifications WHERE verification_id = $1',
        [id],
      );
      const uv = uvRes.rows[0];
      if (!uv || uv.status !== 'SUBMITTED') {
        res.status(409).json({ error: { code: 'IMMUTABLE_DECISION', message: 'Verification decision is already recorded.' } });
        return;
      }

      const targetState: SellerVerificationState = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      transitionSellerState('PENDING_VERIFICATION', targetState);

      await pool.query(
        `UPDATE udid_verifications
         SET status = $1, reviewer_id = $2, decision_reason_code = $3, decision_note = $4, decided_at = NOW()
         WHERE verification_id = $5`,
        [decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', req.authUser!.userId, reasonCode ?? null, note ?? null, id],
      );
      await pool.query(
        'UPDATE seller_profiles SET verification_state = $1, updated_at = NOW() WHERE seller_id = $2',
        [targetState, uv.seller_id],
      );
      await writeAuditLog(pool, {
        actorId: req.authUser!.userId,
        actorRole: req.authUser!.role,
        action: `UDID_${decision}`,
        targetType: 'UDID_VERIFICATION',
        targetId: id,
        beforeState: { verificationState: 'PENDING_VERIFICATION' },
        afterState: { verificationState: targetState, reasonCode: reasonCode ?? null },
        requestId: req.requestId ?? null,
      });
      await syncSellerInSearchIndex(pool, uv.seller_id).catch(() => {});

      res.json({ verificationId: id, verificationState: targetState });
    },
  );

  return router;
}
