import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { computeEntryHash, sha256Json, writeAuditLog } from '../audit/logger.js';
import { requireCapability } from '../middleware/auth.js';
import { decryptUdid, encryptUdid } from '../udid/crypto.js';
import { screenInquiryMessage } from '../inquiries/screening.js';
import {
  IllegalInquiryTransitionError,
  transitionInquiryState,
  type InquiryState,
} from '../inquiries/stateMachine.js';
import type { NotificationProvider } from '../notifications/provider.js';
import {
  dispatchNotification,
  formatNotificationMessage,
  resolveNotificationLink,
  SRS_NOTIFICATION_MATRIX,
  type NotificationEventType,
} from '../notifications/service.js';

export interface InquiryLimitsConfig {
  maxPerDay: number;
  maxPerSellerPerWeek: number;
  newAccountMaxPerDay: number;
  newAccountAgeHours: number;
  maxRevealsPerDay: number;
}

export const DEFAULT_INQUIRY_LIMITS: InquiryLimitsConfig = {
  maxPerDay: 5,
  maxPerSellerPerWeek: 2,
  newAccountMaxPerDay: 2,
  newAccountAgeHours: 24,
  maxRevealsPerDay: 30,
};

const createInquirySchema = z.object({
  sellerId: z.string().uuid(),
  listingId: z.string().uuid().nullable().optional(),
  needType: z.enum(['INDIVIDUAL', 'CORPORATE']),
  quantity: z.number().int().min(1).nullable().optional(),
  eventDate: z.string().nullable().optional(),
  locationCity: z.string().trim().min(1).max(80),
  locationState: z.string().trim().min(1).max(80),
  budgetInr: z.number().min(1).max(999_999_999).nullable().optional(),
  message: z.string().trim().min(30, 'Message must be at least 30 characters.').max(1000),
  preferredChannel: z.enum(['phone', 'email', 'whatsapp']),
  orgName: z.string().trim().max(120).nullable().optional(),
  designation: z.string().trim().max(80).nullable().optional(),
  gstin: z.string().trim().max(20).nullable().optional(),
  consentToShare: z.literal(true),
  resubmitOfInquiryId: z.string().uuid().nullable().optional(),
});

const acceptSchema = z.object({
  channels: z.array(z.enum(['phone', 'email', 'whatsapp'])).min(1).optional(),
});

const declineSchema = z.object({
  reason: z.string().trim().max(120).optional(),
});

const reportSchema = z.object({
  reasonCode: z.string().trim().min(2).max(60).default('SPAM_OR_ABUSE'),
  note: z.string().trim().max(500).optional(),
});

const prefUpdateSchema = z.object({
  preferences: z.array(
    z.object({
      event: z.string(),
      emailEnabled: z.boolean(),
      smsEnabled: z.boolean(),
      inAppEnabled: z.boolean(),
    }),
  ),
});

export interface InquiriesRouterDeps {
  pool: Pool;
  notifications: NotificationProvider;
  nodeEnv: string;
  limits?: Partial<InquiryLimitsConfig>;
}

function decryptOptional(enc: string | null): string | null {
  if (!enc) return null;
  try {
    return decryptUdid(enc);
  } catch {
    return null;
  }
}

async function writeAuditTx(
  client: PoolClient,
  input: {
    actorId: string | null;
    onBehalfOfId?: string | null;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    beforeState?: unknown;
    afterState?: unknown;
    requestId?: string | null;
  },
): Promise<void> {
  const occurredAt = new Date().toISOString();
  const beforeHash = sha256Json(input.beforeState);
  const afterHash = sha256Json(input.afterState);
  const prevRes = await client.query<{ entry_hash: string }>(
    'SELECT entry_hash FROM audit_logs ORDER BY audit_id DESC LIMIT 1',
  );
  const prevEntryHash = prevRes.rows[0]?.entry_hash ?? 'GENESIS';
  const entryHash = computeEntryHash(prevEntryHash, occurredAt, input, beforeHash, afterHash);
  await client.query(
    `INSERT INTO audit_logs (
      occurred_at, actor_id, on_behalf_of_id, actor_role, action,
      target_type, target_id, before_hash, after_hash,
      prev_entry_hash, entry_hash, request_id
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      occurredAt,
      input.actorId,
      input.onBehalfOfId ?? null,
      input.actorRole,
      input.action,
      input.targetType,
      input.targetId,
      beforeHash,
      afterHash,
      prevEntryHash,
      entryHash,
      input.requestId ?? null,
    ],
  );
}

export function createInquiriesRouter(deps: InquiriesRouterDeps): Router {
  const router = Router();
  const { pool, notifications, nodeEnv } = deps;
  const limits: InquiryLimitsConfig = { ...DEFAULT_INQUIRY_LIMITS, ...(deps.limits ?? {}) };

  router.post(
    '/inquiries',
    requireCapability(pool, 'submit_inquiry'),
    async (req: Request, res: Response) => {
      const buyerId = req.authUser!.userId;
      const parsed = createInquirySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message ?? 'Please check your inquiry details.',
          },
        });
        return;
      }
      const data = parsed.data;

      // 1. Check verified buyer & inquiry suspension
      const buyerRes = await pool.query<{
        display_name: string;
        email: string | null;
        mobile: string | null;
        email_verified: boolean;
        mobile_verified: boolean;
        created_at: string;
        inquiry_suspended_until: string | null;
      }>(
        'SELECT display_name, email, mobile, email_verified, mobile_verified, created_at, inquiry_suspended_until FROM users WHERE user_id = $1',
        [buyerId],
      );
      const buyer = buyerRes.rows[0];
      if (!buyer || (!buyer.email_verified && !buyer.mobile_verified)) {
        res.status(403).json({
          error: { code: 'BUYER_UNVERIFIED', message: 'Please verify your email or mobile number before sending inquiries.' },
        });
        return;
      }
      if (buyer.inquiry_suspended_until && new Date(buyer.inquiry_suspended_until) > new Date()) {
        res.status(403).json({
          error: {
            code: 'INQUIRY_RIGHTS_SUSPENDED',
            message: 'Your inquiry rights are temporarily suspended pending Admin review.',
          },
        });
        return;
      }

      // 2. Check seller exists & is APPROVED + not blocking buyer (FR-INQ-10)
      const sellerRes = await pool.query<{
        verification_state: string;
        email: string | null;
        mobile: string | null;
      }>(
        `SELECT sp.verification_state, u.email, u.mobile
         FROM seller_profiles sp
         JOIN users u ON u.user_id = sp.seller_id
         WHERE sp.seller_id = $1 AND u.account_status = 'ACTIVE'`,
        [data.sellerId],
      );
      const seller = sellerRes.rows[0];
      if (!seller || seller.verification_state !== 'APPROVED') {
        res.status(404).json({ error: { code: 'SELLER_UNAVAILABLE', message: 'Seller is not available for inquiries.' } });
        return;
      }

      const blockRes = await pool.query(
        'SELECT 1 FROM seller_blocks WHERE seller_id = $1 AND buyer_id = $2',
        [data.sellerId, buyerId],
      );
      if (blockRes.rows.length > 0) {
        res.status(403).json({
          error: { code: 'INQUIRY_NOT_ALLOWED', message: 'Unable to send inquiry to this seller at this time.' },
        });
        return;
      }

      // 3. Validate corporate, listing MOQ / service eventDate
      if (data.needType === 'CORPORATE' && (!data.orgName?.trim() || !data.designation?.trim())) {
        res.status(400).json({
          error: { code: 'CORPORATE_FIELDS_REQUIRED', message: 'Organization name and designation are required for corporate inquiries.' },
        });
        return;
      }

      let listingType: 'PRODUCT' | 'SERVICE' = data.eventDate ? 'SERVICE' : 'PRODUCT';
      let listingTitle = 'Profile Inquiry';
      let moqWarning: string | undefined;

      if (data.listingId) {
        const lRes = await pool.query<{ type: 'PRODUCT' | 'SERVICE'; title: string; moq: number | null; status: string }>(
          'SELECT type, title, moq, status FROM listings WHERE listing_id = $1 AND seller_id = $2',
          [data.listingId, data.sellerId],
        );
        const l = lRes.rows[0];
        if (!l || l.status === 'REMOVED') {
          res.status(404).json({ error: { code: 'LISTING_NOT_FOUND', message: 'Listing not found.' } });
          return;
        }
        listingType = l.type;
        listingTitle = l.title;
        if (l.type === 'PRODUCT') {
          if (!data.quantity) {
            res.status(400).json({ error: { code: 'QUANTITY_REQUIRED', message: 'Quantity is required for product inquiries.' } });
            return;
          }
          if (l.moq && data.quantity < l.moq) {
            moqWarning = `Note: Requested quantity (${data.quantity}) is below this listing's MOQ of ${l.moq}.`;
          }
        } else {
          if (!data.eventDate) {
            res.status(400).json({ error: { code: 'EVENT_DATE_REQUIRED', message: 'Event date is required for service inquiries.' } });
            return;
          }
          const tomorrow = new Date();
          tomorrow.setHours(0, 0, 0, 0);
          tomorrow.setDate(tomorrow.getDate() + 1);
          if (new Date(data.eventDate) < tomorrow) {
            res.status(400).json({
              error: { code: 'INVALID_EVENT_DATE', message: 'Event date must be at least tomorrow.' },
            });
            return;
          }
        }
      }

      // 4. Content screening (FR-INQ-09)
      const screen = screenInquiryMessage(data.message);
      if (!screen.ok) {
        res.status(400).json({ error: { code: screen.rule ?? 'SCREENING_FAILED', message: screen.message } });
        return;
      }

      // 5. Handle optional single resubmit after EXPIRED (FR-INQ-07)
      if (data.resubmitOfInquiryId) {
        const prevRes = await pool.query<{ state: string; resubmit_count: number }>(
          'SELECT state, resubmit_count FROM inquiries WHERE inquiry_id = $1 AND buyer_id = $2 AND seller_id = $3',
          [data.resubmitOfInquiryId, buyerId, data.sellerId],
        );
        const prev = prevRes.rows[0];
        if (!prev || prev.state !== 'EXPIRED' || prev.resubmit_count >= 1) {
          res.status(409).json({
            error: { code: 'RESUBMIT_NOT_ALLOWED', message: 'Only expired inquiries can be re-submitted once.' },
          });
          return;
        }
        await pool.query('UPDATE inquiries SET resubmit_count = resubmit_count + 1 WHERE inquiry_id = $1', [
          data.resubmitOfInquiryId,
        ]);
      }

      // 6. Anti-spam rate limits (FR-INQ-08)
      const accountAgeHours = (Date.now() - new Date(buyer.created_at).getTime()) / 3600_000;
      const dailyLimit = accountAgeHours < limits.newAccountAgeHours ? limits.newAccountMaxPerDay : limits.maxPerDay;

      const dayCountRes = await pool.query<{ count: string; oldest: string | null }>(
        "SELECT COUNT(*)::text AS count, MIN(submitted_at)::text AS oldest FROM inquiries WHERE buyer_id = $1 AND submitted_at > NOW() - INTERVAL '24 hours'",
        [buyerId],
      );
      const dayCount = Number(dayCountRes.rows[0]?.count ?? 0);
      if (dayCount >= dailyLimit) {
        const oldest = dayCountRes.rows[0]?.oldest;
        const nextAllowedAt = oldest
          ? new Date(new Date(oldest).getTime() + 24 * 3600_000).toISOString()
          : new Date(Date.now() + 3600_000).toISOString();
        res.status(429).json({
          error: {
            code: 'INQUIRY_DAILY_LIMIT',
            message: `Daily inquiry limit (${dailyLimit}) reached. Next inquiry allowed at ${nextAllowedAt}.`,
            nextAllowedAt,
          },
        });
        return;
      }

      const sellerWeekRes = await pool.query<{ count: string; oldest: string | null }>(
        "SELECT COUNT(*)::text AS count, MIN(submitted_at)::text AS oldest FROM inquiries WHERE buyer_id = $1 AND seller_id = $2 AND submitted_at > NOW() - INTERVAL '7 days'",
        [buyerId, data.sellerId],
      );
      if (Number(sellerWeekRes.rows[0]?.count ?? 0) >= limits.maxPerSellerPerWeek) {
        const oldest = sellerWeekRes.rows[0]?.oldest;
        const nextAllowedAt = oldest
          ? new Date(new Date(oldest).getTime() + 7 * 86400_000).toISOString()
          : new Date(Date.now() + 86400_000).toISOString();
        res.status(429).json({
          error: {
            code: 'SELLER_INQUIRY_LIMIT',
            message: `You can send at most ${limits.maxPerSellerPerWeek} inquiries to the same seller in 7 days. Next attempt allowed at ${nextAllowedAt}.`,
            nextAllowedAt,
          },
        });
        return;
      }

      const snapshotEnc = encryptUdid(
        JSON.stringify({ name: buyer.display_name, mobile: buyer.mobile, email: buyer.email }),
      );
      const inquiryId = crypto.randomUUID();
      await pool.query(
        `INSERT INTO inquiries (
           inquiry_id, buyer_id, seller_id, listing_id, need_type, quantity, event_date,
           location_city, location_state, budget_inr, message, preferred_channel,
           org_name, designation, gstin, buyer_contact_snapshot_enc, resubmitted_from_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          inquiryId,
          buyerId,
          data.sellerId,
          data.listingId ?? null,
          data.needType,
          listingType === 'PRODUCT' ? (data.quantity ?? 1) : null,
          listingType === 'SERVICE' ? (data.eventDate ?? null) : null,
          data.locationCity,
          data.locationState,
          data.budgetInr ?? null,
          data.message,
          data.preferredChannel,
          data.needType === 'CORPORATE' ? (data.orgName ?? null) : null,
          data.needType === 'CORPORATE' ? (data.designation ?? null) : null,
          data.needType === 'CORPORATE' ? (data.gstin ?? null) : null,
          snapshotEnc,
          data.resubmitOfInquiryId ?? null,
        ],
      );

      await writeAuditLog(pool, {
        actorId: buyerId,
        actorRole: req.authUser!.role,
        action: 'INQUIRY_SUBMITTED',
        targetType: 'INQUIRY',
        targetId: inquiryId,
        afterState: { sellerId: data.sellerId, needType: data.needType, listingId: data.listingId ?? null },
        requestId: req.requestId ?? null,
      });

      // Notify seller WITHOUT buyer contact details (FR-INQ-04)
      await dispatchNotification(pool, notifications, {
        userId: data.sellerId,
        event: 'INQUIRY_NEW',
        email: seller.email,
        mobile: seller.mobile,
        subject: `New ${data.needType.toLowerCase()} inquiry: ${listingTitle}`,
        heading: `New ${data.needType} Inquiry Received`,
        paragraphs: [
          `You received a new inquiry for "${listingTitle}" in ${data.locationCity}, ${data.locationState}.`,
          'Log in to your Seller Inbox to accept or decline within 7 days. Buyer contact details remain protected until you accept.',
        ],
        smsVars: { needType: data.needType, listingTitle },
        payload: {
          inquiryId,
          needType: data.needType,
          listingTitle,
          link: '/seller/inquiries',
          message: `New ${data.needType.toLowerCase()} inquiry for "${listingTitle}" in ${data.locationCity}.`,
        },
      });

      res.status(201).json({
        inquiryId,
        state: 'SUBMITTED',
        moqWarning,
      });
    },
  );

  router.get(
    '/buyer/inquiries',
    requireCapability(pool, 'submit_inquiry'),
    async (req: Request, res: Response) => {
      const buyerId = req.authUser!.userId;
      const rows = await pool.query<{
        inquiry_id: string;
        seller_id: string;
        seller_name: string;
        seller_slug: string | null;
        listing_id: string | null;
        listing_title: string | null;
        listing_type: string | null;
        listing_image_id: string | null;
        listing_image_alt: string | null;
        need_type: string;
        quantity: number | null;
        event_date: string | null;
        location_city: string;
        location_state: string;
        message: string;
        state: InquiryState;
        resubmit_count: number;
        revealed_channels: string[] | null;
        submitted_at: string;
        expires_at: string;
        reveal_access_until: string | null;
        contact_phone_enc: string | null;
        contact_email_enc: string | null;
        contact_whatsapp_enc: string | null;
        revoked_at: string | null;
      }>(
        `SELECT i.inquiry_id, i.seller_id, u.display_name AS seller_name, sp.slug AS seller_slug,
                i.listing_id, l.title AS listing_title, l.type AS listing_type,
                img.media_id AS listing_image_id, img.alt_text AS listing_image_alt,
                i.need_type, i.quantity, i.event_date,
                i.location_city, i.location_state, i.message, i.state, i.resubmit_count,
                i.revealed_channels, i.submitted_at, i.expires_at, i.reveal_access_until,
                sp.contact_phone_enc, sp.contact_email_enc, sp.contact_whatsapp_enc, cre.revoked_at
         FROM inquiries i
         JOIN seller_profiles sp ON sp.seller_id = i.seller_id
         JOIN users u ON u.user_id = i.seller_id
         LEFT JOIN listings l ON l.listing_id = i.listing_id
         LEFT JOIN LATERAL (
           SELECT m.media_id, m.alt_text
           FROM listing_images li
           JOIN media_assets m ON m.media_id = li.media_id
           WHERE li.listing_id = i.listing_id AND m.status <> 'REMOVED'
           ORDER BY li.sort_order ASC
           LIMIT 1
         ) img ON TRUE
         LEFT JOIN contact_reveal_events cre ON cre.inquiry_id = i.inquiry_id
         WHERE i.buyer_id = $1 AND i.anonymized_at IS NULL
         ORDER BY i.submitted_at DESC`,
        [buyerId],
      );

      const now = new Date();
      res.json({
        inquiries: rows.rows.map((r) => {
          const revealActive =
            r.state === 'ACCEPTED' &&
            !r.revoked_at &&
            (!r.reveal_access_until || new Date(r.reveal_access_until) > now);
          const channels = r.revealed_channels ?? [];
          const revealedContact = revealActive
            ? {
                ...(channels.includes('phone') ? { phone: decryptOptional(r.contact_phone_enc) } : {}),
                ...(channels.includes('email') ? { email: decryptOptional(r.contact_email_enc) } : {}),
                ...(channels.includes('whatsapp') ? { whatsapp: decryptOptional(r.contact_whatsapp_enc) } : {}),
              }
            : null;
          return {
            inquiryId: r.inquiry_id,
            sellerId: r.seller_id,
            sellerName: r.seller_name,
            sellerSlug: r.seller_slug,
            listingId: r.listing_id,
            listingTitle: r.listing_title,
            listingType: r.listing_type,
            listingImage: r.listing_image_id
              ? { url: `/api/media/${r.listing_image_id}`, altText: r.listing_image_alt ?? r.listing_title ?? r.seller_name }
              : null,
            needType: r.need_type,
            quantity: r.quantity,
            eventDate: r.event_date,
            locationCity: r.location_city,
            locationState: r.location_state,
            message: r.message,
            state: r.state,
            canResubmit: r.state === 'EXPIRED' && r.resubmit_count < 1,
            submittedAt: r.submitted_at,
            expiresAt: r.expires_at,
            revealedContact,
          };
        }),
      });
    },
  );

  router.get('/seller/inquiries', async (req: Request, res: Response) => {
    if (!req.authUser || (req.authUser.role !== 'SELLER_APPROVED' && req.authUser.role !== 'SELLER_OTHER')) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const sellerId = req.authUser.userId;
    const stateFilter = req.query.state ? String(req.query.state).toUpperCase() : null;
    const needFilter = req.query.needType ? String(req.query.needType).toUpperCase() : null;

    const rows = await pool.query<{
      inquiry_id: string;
      buyer_id: string;
      buyer_name: string;
      listing_id: string | null;
      listing_title: string | null;
      listing_type: string | null;
      listing_image_id: string | null;
      listing_image_alt: string | null;
      need_type: string;
      quantity: number | null;
      event_date: string | null;
      location_city: string;
      location_state: string;
      budget_inr: string | null;
      message: string;
      preferred_channel: string;
      org_name: string | null;
      designation: string | null;
      gstin: string | null;
      buyer_contact_snapshot_enc: string;
      state: InquiryState;
      decline_reason: string | null;
      declined_undo_until: string | null;
      submitted_at: string;
      expires_at: string;
    }>(
      `SELECT i.inquiry_id, i.buyer_id, u.display_name AS buyer_name, i.listing_id, l.title AS listing_title,
              l.type AS listing_type, img.media_id AS listing_image_id, img.alt_text AS listing_image_alt,
              i.need_type, i.quantity, i.event_date, i.location_city, i.location_state, i.budget_inr,
              i.message, i.preferred_channel, i.org_name, i.designation, i.gstin,
              i.buyer_contact_snapshot_enc, i.state, i.decline_reason, i.declined_undo_until,
              i.submitted_at, i.expires_at
       FROM inquiries i
       JOIN users u ON u.user_id = i.buyer_id
       LEFT JOIN listings l ON l.listing_id = i.listing_id
       LEFT JOIN LATERAL (
         SELECT m.media_id, m.alt_text
         FROM listing_images li
         JOIN media_assets m ON m.media_id = li.media_id
         WHERE li.listing_id = i.listing_id AND m.status <> 'REMOVED'
         ORDER BY li.sort_order ASC
         LIMIT 1
       ) img ON TRUE
       WHERE i.seller_id = $1
         AND ($2::text IS NULL OR i.state::text = $2)
         AND ($3::text IS NULL OR i.need_type::text = $3)
       ORDER BY i.submitted_at DESC`,
      [sellerId, stateFilter, needFilter],
    );

    res.json({
      inquiries: rows.rows.map((r) => {
        let buyerContact: { name?: string; mobile?: string; email?: string } | null = null;
        if (r.state === 'ACCEPTED') {
          const dec = decryptOptional(r.buyer_contact_snapshot_enc);
          if (dec) {
            try {
              buyerContact = JSON.parse(dec) as { name?: string; mobile?: string; email?: string };
            } catch {
              buyerContact = null;
            }
          }
        }
        return {
          inquiryId: r.inquiry_id,
          buyerId: r.buyer_id,
          buyerName: r.buyer_name,
          listingId: r.listing_id,
          listingTitle: r.listing_title,
          listingType: r.listing_type,
          listingImage: r.listing_image_id
            ? { url: `/api/media/${r.listing_image_id}`, altText: r.listing_image_alt ?? r.listing_title ?? r.buyer_name }
            : null,
          needType: r.need_type,
          quantity: r.quantity,
          eventDate: r.event_date,
          locationCity: r.location_city,
          locationState: r.location_state,
          budgetInr: r.budget_inr ? Number(r.budget_inr) : null,
          message: r.message,
          preferredChannel: r.preferred_channel,
          orgName: r.org_name,
          designation: r.designation,
          gstin: r.gstin,
          state: r.state,
          declineReason: r.decline_reason,
          canUndoDecline:
            r.state === 'DECLINED' && Boolean(r.declined_undo_until && new Date(r.declined_undo_until) > new Date()),
          submittedAt: r.submitted_at,
          expiresAt: r.expires_at,
          buyerContact,
        };
      }),
    });
  });

  // Atomic Accept + Contact Reveal (FR-INQ-06, T6-03, T6-10)
  router.post('/seller/inquiries/:id/accept', async (req: Request, res: Response) => {
    if (!req.authUser || req.authUser.role !== 'SELLER_APPROVED') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Approved seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    const sellerId = req.authUser.userId;
    const parsed = acceptSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Select valid reveal channels.' } });
      return;
    }

    const client = await pool.connect();
    let rollbackRateLimitBuyerId: string | null = null;
    try {
      await client.query('BEGIN');

      const inqRes = await client.query<{
        inquiry_id: string;
        buyer_id: string;
        seller_id: string;
        state: InquiryState;
        buyer_contact_snapshot_enc: string;
        reveal_channels: string[] | null;
        buyer_email: string | null;
        buyer_mobile: string | null;
        seller_email: string | null;
        seller_mobile: string | null;
      }>(
        `SELECT i.inquiry_id, i.buyer_id, i.seller_id, i.state, i.buyer_contact_snapshot_enc,
                sp.reveal_channels, bu.email AS buyer_email, bu.mobile AS buyer_mobile,
                su.email AS seller_email, su.mobile AS seller_mobile
         FROM inquiries i
         JOIN seller_profiles sp ON sp.seller_id = i.seller_id
         JOIN users bu ON bu.user_id = i.buyer_id
         JOIN users su ON su.user_id = i.seller_id
         WHERE i.inquiry_id = $1 AND i.seller_id = $2
         FOR UPDATE`,
        [id, sellerId],
      );
      const inq = inqRes.rows[0];
      if (!inq) {
        await client.query('ROLLBACK');
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Inquiry not found.' } });
        return;
      }

      try {
        transitionInquiryState(inq.state, 'ACCEPTED');
      } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof IllegalInquiryTransitionError) {
          res.status(409).json({ error: { code: 'ILLEGAL_TRANSITION', message: err.message } });
          return;
        }
        throw err;
      }

      // Check 30 contact reveals per Buyer per 24h (FR-PRIV-09)
      const revRes = await client.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM contact_reveal_events WHERE buyer_id = $1 AND revealed_at > NOW() - INTERVAL '24 hours'",
        [inq.buyer_id],
      );
      if (Number(revRes.rows[0]?.count ?? 0) >= limits.maxRevealsPerDay) {
        rollbackRateLimitBuyerId = inq.buyer_id;
        await client.query('ROLLBACK');
        await pool.query(
          "INSERT INTO admin_flags (flag_type, target_type, target_id, details) VALUES ('BUYER_REVEAL_RATE_LIMIT', 'USER', $1, $2::jsonb)",
          [inq.buyer_id, JSON.stringify({ limit: limits.maxRevealsPerDay })],
        ).catch(() => {});
        res.status(429).json({
          error: {
            code: 'REVEAL_RATE_LIMIT',
            message: 'This buyer has reached the 24-hour contact reveal limit.',
          },
        });
        return;
      }

      const selectedChannels =
        parsed.data.channels ?? (inq.reveal_channels?.length ? inq.reveal_channels : ['phone', 'email']);

      await client.query(
        `UPDATE inquiries
         SET state = 'ACCEPTED', revealed_channels = $1, responded_at = NOW(), contact_revealed_at = NOW(), updated_at = NOW()
         WHERE inquiry_id = $2`,
        [selectedChannels, id],
      );

      await client.query(
        'INSERT INTO contact_reveal_events (inquiry_id, buyer_id, seller_id, channels) VALUES ($1, $2, $3, $4)',
        [id, inq.buyer_id, sellerId, selectedChannels],
      );

      // Developer fault injection for atomic rollback verification (T6-10)
      if (nodeEnv !== 'production' && (req.header('x-dev-fault') === 'reveal' || req.query.fault === 'reveal')) {
        throw new Error('Injected contact reveal failure');
      }

      await writeAuditTx(client, {
        actorId: sellerId,
        onBehalfOfId: req.authUser.onBehalfOfId ?? null,
        actorRole: req.authUser.role,
        action: 'INQUIRY_ACCEPTED_CONTACT_REVEALED',
        targetType: 'INQUIRY',
        targetId: id,
        beforeState: { state: inq.state },
        afterState: { state: 'ACCEPTED', channels: selectedChannels, buyerId: inq.buyer_id },
        requestId: req.requestId ?? null,
      });

      await client.query('COMMIT');

      const buyerSnapshot = JSON.parse(decryptUdid(inq.buyer_contact_snapshot_enc)) as {
        name?: string;
        mobile?: string;
        email?: string;
      };

      await dispatchNotification(pool, notifications, {
        userId: inq.buyer_id,
        event: 'INQUIRY_ACCEPTED',
        email: inq.buyer_email,
        mobile: inq.buyer_mobile,
        subject: 'Your inquiry was accepted',
        heading: 'Inquiry Accepted — View Seller Contact',
        paragraphs: [
          `Your inquiry (${id.slice(0, 8)}) has been accepted. Log in to view the seller's shared contact channels.`,
        ],
        smsVars: { inquiryRef: id.slice(0, 8) },
        payload: {
          inquiryId: id,
          channels: selectedChannels,
          link: '/buyer/inquiries',
          message: 'Your inquiry was accepted — seller contact details revealed.',
        },
      });

      await dispatchNotification(pool, notifications, {
        userId: sellerId,
        event: 'INQUIRY_ACCEPTED',
        email: inq.seller_email,
        mobile: inq.seller_mobile,
        subject: 'Inquiry accepted — Buyer contact details ready',
        heading: 'Buyer Contact Shared',
        paragraphs: [
          `You accepted inquiry (${id.slice(0, 8)}). Log in to your Seller Inbox to view ${buyerSnapshot.name ?? 'the buyer'}'s contact snapshot.`,
        ],
        smsVars: { inquiryRef: id.slice(0, 8) },
        payload: {
          inquiryId: id,
          link: '/seller/inquiries',
          message: `Accepted inquiry (${id.slice(0, 8)}) from ${buyerSnapshot.name ?? 'buyer'}.`,
        },
      });

      res.json({ inquiryId: id, state: 'ACCEPTED', channels: selectedChannels, buyerContact: buyerSnapshot });
    } catch (err) {
      if (!rollbackRateLimitBuyerId) {
        await client.query('ROLLBACK').catch(() => {});
      }
      res.status(500).json({
        error: {
          code: 'REVEAL_FAILED',
          message: 'Could not complete inquiry acceptance. No contact details were shared.',
        },
      });
    } finally {
      client.release();
    }
  });

  router.post('/seller/inquiries/:id/decline', async (req: Request, res: Response) => {
    if (!req.authUser || req.authUser.role !== 'SELLER_APPROVED') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Approved seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    const parsed = declineSchema.safeParse(req.body ?? {});
    const reason = parsed.success ? parsed.data.reason ?? null : null;

    const cur = await pool.query<{ state: InquiryState; buyer_id: string }>(
      'SELECT state, buyer_id FROM inquiries WHERE inquiry_id = $1 AND seller_id = $2',
      [id, req.authUser.userId],
    );
    const row = cur.rows[0];
    if (!row) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Inquiry not found.' } });
      return;
    }
    try {
      transitionInquiryState(row.state, 'DECLINED');
    } catch (err) {
      if (err instanceof IllegalInquiryTransitionError) {
        res.status(409).json({ error: { code: 'ILLEGAL_TRANSITION', message: err.message } });
        return;
      }
      throw err;
    }

    const undoUntil = new Date(Date.now() + 10_000).toISOString();
    await pool.query(
      `UPDATE inquiries
       SET state = 'DECLINED', decline_reason = $1, declined_undo_until = $2, responded_at = NOW(), updated_at = NOW()
       WHERE inquiry_id = $3`,
      [reason, undoUntil, id],
    );
    await writeAuditLog(pool, {
      actorId: req.authUser.userId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'INQUIRY_DECLINED',
      targetType: 'INQUIRY',
      targetId: id,
      beforeState: { state: row.state },
      afterState: { state: 'DECLINED', reason },
      requestId: req.requestId ?? null,
    });
    res.json({ inquiryId: id, state: 'DECLINED', undoUntil });
  });

  router.post('/seller/inquiries/:id/undo-decline', async (req: Request, res: Response) => {
    if (!req.authUser || req.authUser.role !== 'SELLER_APPROVED') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Approved seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    const cur = await pool.query<{ state: InquiryState; declined_undo_until: string | null }>(
      'SELECT state, declined_undo_until FROM inquiries WHERE inquiry_id = $1 AND seller_id = $2',
      [id, req.authUser.userId],
    );
    const row = cur.rows[0];
    if (!row) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Inquiry not found.' } });
      return;
    }
    if (row.state !== 'DECLINED' || !row.declined_undo_until || new Date(row.declined_undo_until) <= new Date()) {
      res.status(409).json({
        error: { code: 'UNDO_EXPIRED', message: 'The 10-second undo window has expired.' },
      });
      return;
    }
    transitionInquiryState('DECLINED', 'SUBMITTED');
    await pool.query(
      "UPDATE inquiries SET state = 'SUBMITTED', decline_reason = NULL, declined_undo_until = NULL, updated_at = NOW() WHERE inquiry_id = $1",
      [id],
    );
    await writeAuditLog(pool, {
      actorId: req.authUser.userId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'INQUIRY_DECLINE_UNDONE',
      targetType: 'INQUIRY',
      targetId: id,
      beforeState: { state: 'DECLINED' },
      afterState: { state: 'SUBMITTED' },
      requestId: req.requestId ?? null,
    });
    res.json({ inquiryId: id, state: 'SUBMITTED' });
  });

  router.post('/seller/inquiries/:id/report', async (req: Request, res: Response) => {
    if (!req.authUser || req.authUser.role !== 'SELLER_APPROVED') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Approved seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    const parsed = reportSchema.safeParse(req.body ?? {});
    const reasonCode = parsed.success ? parsed.data.reasonCode : 'SPAM_OR_ABUSE';
    const note = parsed.success ? parsed.data.note ?? null : null;

    const cur = await pool.query<{ state: InquiryState; buyer_id: string }>(
      'SELECT state, buyer_id FROM inquiries WHERE inquiry_id = $1 AND seller_id = $2',
      [id, req.authUser.userId],
    );
    const row = cur.rows[0];
    if (!row) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Inquiry not found.' } });
      return;
    }
    try {
      transitionInquiryState(row.state, 'REPORTED');
    } catch (err) {
      if (err instanceof IllegalInquiryTransitionError) {
        res.status(409).json({ error: { code: 'ILLEGAL_TRANSITION', message: err.message } });
        return;
      }
      throw err;
    }

    await pool.query("UPDATE inquiries SET state = 'REPORTED', responded_at = NOW(), updated_at = NOW() WHERE inquiry_id = $1", [
      id,
    ]);
    await pool.query(
      "INSERT INTO admin_flags (flag_type, target_type, target_id, details) VALUES ('INQUIRY_REPORTED', 'INQUIRY', $1, $2::jsonb)",
      [id, JSON.stringify({ buyerId: row.buyer_id, reasonCode, note })],
    );
    await writeAuditLog(pool, {
      actorId: req.authUser.userId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'INQUIRY_REPORTED',
      targetType: 'INQUIRY',
      targetId: id,
      beforeState: { state: row.state },
      afterState: { state: 'REPORTED', reasonCode },
      requestId: req.requestId ?? null,
    });

    // Auto-suspend buyer if >= 3 REPORTED inquiries within 30 days (FR-INQ-11, T6-09)
    const rptRes = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM inquiries WHERE buyer_id = $1 AND state = 'REPORTED' AND responded_at > NOW() - INTERVAL '30 days'",
      [row.buyer_id],
    );
    let buyerSuspended = false;
    if (Number(rptRes.rows[0]?.count ?? 0) >= 3) {
      buyerSuspended = true;
      await pool.query(
        "UPDATE users SET inquiry_suspended_until = NOW() + INTERVAL '30 days', inquiry_suspended_reason = '3 reported inquiries within 30 days' WHERE user_id = $1",
        [row.buyer_id],
      );
      await pool.query(
        "INSERT INTO admin_flags (flag_type, target_type, target_id, details) VALUES ('BUYER_AUTO_SUSPENDED_INQUIRIES', 'USER', $1, $2::jsonb)",
        [row.buyer_id, JSON.stringify({ reportCount30d: Number(rptRes.rows[0]?.count ?? 3) })],
      );
      await writeAuditLog(pool, {
        actorId: null,
        actorRole: 'SYSTEM',
        action: 'BUYER_INQUIRY_RIGHTS_SUSPENDED',
        targetType: 'USER',
        targetId: row.buyer_id,
        afterState: { reason: '3 reported inquiries in 30 days' },
        requestId: req.requestId ?? null,
      });
    }

    res.json({ inquiryId: id, state: 'REPORTED', buyerSuspended });
  });

  router.post('/seller/blocks', async (req: Request, res: Response) => {
    if (!req.authUser || (req.authUser.role !== 'SELLER_APPROVED' && req.authUser.role !== 'SELLER_OTHER')) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const buyerId = String(req.body?.buyerId ?? '').trim();
    if (!buyerId) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'buyerId is required.' } });
      return;
    }
    await pool.query(
      'INSERT INTO seller_blocks (seller_id, buyer_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.authUser.userId, buyerId],
    );
    await writeAuditLog(pool, {
      actorId: req.authUser.userId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'SELLER_BLOCKED_BUYER',
      targetType: 'USER',
      targetId: buyerId,
      requestId: req.requestId ?? null,
    });
    res.json({ blocked: true, buyerId });
  });

  // Seller "Who has seen my contact (last 12 months)" (FR-PRIV-10)
  router.get('/seller/contact-access', async (req: Request, res: Response) => {
    if (!req.authUser || (req.authUser.role !== 'SELLER_APPROVED' && req.authUser.role !== 'SELLER_OTHER')) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const rows = await pool.query<{
      reveal_id: string;
      inquiry_id: string;
      buyer_name: string;
      channels: string[];
      revealed_at: string;
      revoked_at: string | null;
    }>(
      `SELECT cre.reveal_id, cre.inquiry_id, u.display_name AS buyer_name, cre.channels, cre.revealed_at, cre.revoked_at
       FROM contact_reveal_events cre
       JOIN users u ON u.user_id = cre.buyer_id
       WHERE cre.seller_id = $1 AND cre.revealed_at > NOW() - INTERVAL '12 months'
       ORDER BY cre.revealed_at DESC`,
      [req.authUser.userId],
    );
    res.json({ events: rows.rows });
  });

  router.get('/settings/notifications', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please log in to manage notification preferences.' } });
      return;
    }
    const rows = await pool.query<{
      event: string;
      email_enabled: boolean;
      sms_enabled: boolean;
      in_app_enabled: boolean;
    }>(
      'SELECT event, email_enabled, sms_enabled, in_app_enabled FROM notification_preferences WHERE user_id = $1',
      [req.authUser.userId],
    );
    const saved = new Map(rows.rows.map((r) => [r.event, r]));
    const events = (Object.keys(SRS_NOTIFICATION_MATRIX) as NotificationEventType[]).map((event) => {
      const spec = SRS_NOTIFICATION_MATRIX[event];
      const cur = saved.get(event);
      return {
        event,
        mandatory: spec.mandatory,
        emailEnabled: spec.mandatory ? spec.email : (cur?.email_enabled ?? spec.email),
        smsEnabled: spec.mandatory ? spec.sms : (cur?.sms_enabled ?? spec.sms),
        inAppEnabled: spec.mandatory ? spec.inApp : (cur?.in_app_enabled ?? spec.inApp),
      };
    });
    res.json({ preferences: events });
  });

  router.put('/settings/notifications', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please log in to update notification preferences.' } });
      return;
    }
    const parsed = prefUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid notification preferences.' } });
      return;
    }
    for (const pref of parsed.data.preferences) {
      const spec = SRS_NOTIFICATION_MATRIX[pref.event as NotificationEventType];
      if (!spec || spec.mandatory) continue;
      await pool.query(
        `INSERT INTO notification_preferences (user_id, event, email_enabled, sms_enabled, in_app_enabled, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (user_id, event) DO UPDATE SET
           email_enabled = EXCLUDED.email_enabled,
           sms_enabled = EXCLUDED.sms_enabled,
           in_app_enabled = EXCLUDED.in_app_enabled,
           updated_at = NOW()`,
        [req.authUser.userId, pref.event, pref.emailEnabled, pref.smsEnabled, pref.inAppEnabled],
      );
    }
    res.json({ saved: true });
  });

  router.get('/notifications', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Login required.' } });
      return;
    }
    const rows = await pool.query<{
      notification_id: string;
      event: string;
      payload: Record<string, unknown> | null;
      sent_at: string;
    }>(
      `SELECT notification_id, event, payload, sent_at
       FROM notifications
       WHERE user_id = $1 AND channel = 'IN_APP' AND status = 'SENT'
       ORDER BY sent_at DESC
       LIMIT 30`,
      [req.authUser.userId],
    );
    const role = req.authUser.role;
    res.json({
      notifications: rows.rows.map((r) => {
        const payload = r.payload ?? {};
        return {
          id: r.notification_id,
          event: r.event,
          text: formatNotificationMessage(r.event, payload),
          link: resolveNotificationLink(r.event, payload, role),
          sentAt: r.sent_at,
        };
      }),
    });
  });

  router.post('/notifications/read-all', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Login required.' } });
      return;
    }
    await pool.query(
      "UPDATE notifications SET status = 'READ' WHERE user_id = $1 AND channel = 'IN_APP' AND status = 'SENT'",
      [req.authUser.userId],
    );
    res.json({ cleared: true });
  });

  router.post('/notifications/:id/read', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Login required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    await pool.query(
      "UPDATE notifications SET status = 'READ' WHERE notification_id = $1 AND user_id = $2 AND channel = 'IN_APP'",
      [id, req.authUser.userId],
    );
    res.json({ read: true });
  });

  return router;
}
