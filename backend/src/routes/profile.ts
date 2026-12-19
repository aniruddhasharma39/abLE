import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { writeAuditLog } from '../audit/logger.js';
import { decryptUdid, encryptUdid } from '../udid/crypto.js';
import {
  detectPortfolioImageMime,
  MAX_PORTFOLIO_IMAGE_BYTES,
  stripImageMetadata,
  suggestAltText,
} from '../media/image.js';
import {
  checkEmbedAccessibility,
  devOEmbedValidator,
  parseAndValidateEmbedUrl,
  type OEmbedValidator,
} from '../media/embeds.js';
import { devContentScreener, type ContentModerationScreener } from '../moderation/screen.js';
import { getStorageObject, putStorageObject, type StorageAdapter } from '../storage/adapter.js';
import {
  canSee,
  formatPriceLabel,
  resolveViewerRole,
  type ContactVisibility,
  type PriceMode,
  type PriceUnit,
} from '../privacy/engine.js';
import { syncSellerInSearchIndex } from '../search/service.js';
import { recordInAppActivityNotification } from '../notifications/service.js';

export const MAX_GALLERY_IMAGES = 30;
export const MAX_PROFILE_EMBEDS = 10;
const MIN_PORTFOLIO_ITEMS_TO_PUBLISH = 3;
const SLUG_COOLDOWN_DAYS = 30;

const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  headline: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(2000).optional(),
  specializationTags: z.array(z.string().trim().min(1).max(40)).max(5).optional(),
  city: z.string().trim().min(1).max(80).optional(),
  state: z.string().trim().min(1).max(80).optional(),
  yearsExperience: z.number().int().min(0).max(70).nullable().optional(),
  availabilityStatus: z.enum(['AVAILABLE', 'LIMITED', 'NOT_TAKING_ORDERS']).optional(),
  contactVisibility: z.enum(['PUBLIC_TO_LOGGED_IN', 'GATED']).optional(),
  contactPhone: z.string().trim().max(30).nullable().optional(),
  contactEmail: z.string().trim().email().max(120).nullable().or(z.literal('')).optional(),
  contactWhatsapp: z.string().trim().max(30).nullable().optional(),
  revealChannels: z.array(z.enum(['phone', 'email', 'whatsapp'])).optional(),
  coverImageId: z.string().uuid().nullable().optional(),
  photoId: z.string().uuid().nullable().optional(),
  managerDisclosedPublicly: z.boolean().optional(),
});

const slugSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may contain only lowercase letters, numbers, and hyphens.')
    .min(3)
    .max(60),
});

const uploadImageSchema = z.object({
  kind: z.enum(['COVER', 'PHOTO', 'GALLERY', 'LISTING']),
  fileName: z.string().max(160).optional(),
  altText: z.string().trim().max(250).optional(),
  fileBase64: z.string().min(1),
});

const updateAltTextSchema = z.object({
  altText: z.string().trim().min(1, 'Alt text is required.').max(250),
});

const reorderSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1),
});

const createEmbedSchema = z.object({
  url: z.string().trim().min(1),
  title: z.string().trim().min(1, 'A title is required for every audio/video item.').max(160),
  transcriptUrl: z.string().trim().url().optional().or(z.literal('')),
  description: z.string().trim().max(500).optional(),
});

export interface ProfileRouterDeps {
  pool: Pool;
  storage: StorageAdapter;
  oembed?: OEmbedValidator;
  screener?: ContentModerationScreener;
}

function decryptOptional(enc: string | null): string | null {
  if (!enc) return null;
  try {
    return decryptUdid(enc);
  } catch {
    return null;
  }
}

async function resolveSellerPublicLink(pool: Pool, sellerId: string): Promise<string> {
  const res = await pool.query<{ slug: string | null }>(
    'SELECT slug FROM seller_profiles WHERE seller_id = $1',
    [sellerId],
  ).catch(() => ({ rows: [] as Array<{ slug: string | null }> }));
  const slug = res.rows[0]?.slug;
  return slug ? `/s/${slug}` : '/seller/profile';
}

function isSellerUser(role?: string): boolean {
  return role === 'SELLER_APPROVED' || role === 'SELLER_OTHER';
}

export function createProfileRouter(deps: ProfileRouterDeps): Router {
  const router = Router();
  const {
    pool,
    storage,
    oembed = devOEmbedValidator,
    screener = devContentScreener,
  } = deps;

  router.get('/seller/profile', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const sellerId = req.authUser.userId;

    const spRes = await pool.query<{
      seller_id: string;
      display_name: string;
      verification_state: string;
      slug: string | null;
      slug_changed_at: string | null;
      headline: string | null;
      bio: string | null;
      specialization_tags: string[] | null;
      city: string | null;
      state: string | null;
      years_experience: number | null;
      availability_status: string;
      cover_image_id: string | null;
      photo_id: string | null;
      contact_visibility: string;
      contact_phone_enc: string | null;
      contact_email_enc: string | null;
      contact_whatsapp_enc: string | null;
      reveal_channels: string[] | null;
      managed_by_flag: boolean;
      manager_name: string | null;
      manager_relation: string | null;
      manager_disclosed_publicly: boolean;
      published_at: string | null;
    }>(
      `SELECT sp.seller_id, u.display_name, sp.verification_state, sp.slug, sp.slug_changed_at,
              sp.headline, sp.bio, sp.specialization_tags, COALESCE(sp.city, u.city) AS city,
              COALESCE(sp.state, u.state) AS state, sp.years_experience, sp.availability_status,
              sp.cover_image_id, sp.photo_id, sp.contact_visibility, sp.contact_phone_enc,
              sp.contact_email_enc, sp.contact_whatsapp_enc, sp.reveal_channels,
              sp.managed_by_flag, sp.manager_name, sp.manager_relation,
              sp.manager_disclosed_publicly, sp.published_at
       FROM seller_profiles sp
       JOIN users u ON u.user_id = sp.seller_id
       WHERE sp.seller_id = $1`,
      [sellerId],
    );
    const sp = spRes.rows[0];
    if (!sp) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Seller profile not found.' } });
      return;
    }

    const mediaRes = await pool.query<{
      media_id: string;
      kind: string;
      mime_type: string;
      alt_text: string;
      suggested_alt_text: string;
      sort_order: number;
      status: string;
    }>(
      `SELECT media_id, kind, mime_type, alt_text, suggested_alt_text, sort_order, status
       FROM media_assets
       WHERE owner_id = $1 AND status <> 'REMOVED'
       ORDER BY sort_order ASC, created_at ASC`,
      [sellerId],
    );

    const embedsRes = await pool.query<{
      embed_id: string;
      host: string;
      original_url: string;
      embed_url: string;
      title: string;
      transcript_url: string | null;
      description: string | null;
      sort_order: number;
      status: string;
    }>(
      `SELECT embed_id, host, original_url, embed_url, title, transcript_url, description, sort_order, status
       FROM profile_embeds
       WHERE seller_id = $1
       ORDER BY sort_order ASC, created_at ASC`,
      [sellerId],
    );

    const pendingRes = await pool.query<{ edit_id: string; flag_reasons: string[]; created_at: string }>(
      "SELECT edit_id, flag_reasons, created_at FROM profile_pending_edits WHERE seller_id = $1 AND status = 'PENDING' ORDER BY created_at DESC LIMIT 1",
      [sellerId],
    );

    res.json({
      profile: {
        sellerId: sp.seller_id,
        displayName: sp.display_name,
        verificationState: sp.verification_state,
        slug: sp.slug,
        slugChangedAt: sp.slug_changed_at,
        headline: sp.headline ?? '',
        bio: sp.bio ?? '',
        specializationTags: sp.specialization_tags ?? [],
        city: sp.city ?? '',
        state: sp.state ?? '',
        yearsExperience: sp.years_experience,
        availabilityStatus: sp.availability_status,
        coverImageId: sp.cover_image_id,
        photoId: sp.photo_id,
        contactVisibility: sp.contact_visibility,
        contactPhone: decryptOptional(sp.contact_phone_enc) ?? '',
        contactEmail: decryptOptional(sp.contact_email_enc) ?? '',
        contactWhatsapp: decryptOptional(sp.contact_whatsapp_enc) ?? '',
        revealChannels: sp.reveal_channels ?? [],
        managedByFlag: sp.managed_by_flag,
        managerName: sp.manager_name ?? '',
        managerRelation: sp.manager_relation ?? '',
        managerDisclosedPublicly: sp.manager_disclosed_publicly,
        publishedAt: sp.published_at,
      },
      media: mediaRes.rows.map((m) => ({
        mediaId: m.media_id,
        kind: m.kind,
        url: `/api/media/${m.media_id}`,
        mimeType: m.mime_type,
        altText: m.alt_text,
        suggestedAltText: m.suggested_alt_text,
        sortOrder: m.sort_order,
        status: m.status,
      })),
      embeds: embedsRes.rows.map((e) => ({
        embedId: e.embed_id,
        host: e.host,
        originalUrl: e.original_url,
        embedUrl: e.embed_url,
        title: e.title,
        transcriptUrl: e.transcript_url ?? '',
        description: e.description ?? '',
        status: e.status,
        ...checkEmbedAccessibility(e.transcript_url, e.description),
      })),
      pendingModeration: pendingRes.rows[0] ?? null,
    });
  });

  router.put('/seller/profile', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Please check your profile details.',
        },
      });
      return;
    }

    const sellerId = req.authUser.userId;
    const data = parsed.data;

    const currentRes = await pool.query<{ published_at: string | null; contact_visibility: string }>(
      'SELECT published_at, contact_visibility FROM seller_profiles WHERE seller_id = $1',
      [sellerId],
    );
    const isAlreadyPublished = Boolean(currentRes.rows[0]?.published_at);
    const prevContactVis = currentRes.rows[0]?.contact_visibility;

    // Automated screening for name, headline, bio (FR-PROF-07)
    const screenResult = await screener.screenTextFields({
      displayName: data.displayName,
      headline: data.headline,
      bio: data.bio,
    });

    if (screenResult.flagged && isAlreadyPublished) {
      await pool.query(
        'INSERT INTO profile_pending_edits (seller_id, proposed_payload, flag_reasons) VALUES ($1, $2::jsonb, $3)',
        [
          sellerId,
          JSON.stringify({
            displayName: data.displayName,
            headline: data.headline,
            bio: data.bio,
            coverImageId: data.coverImageId,
            photoId: data.photoId,
          }),
          screenResult.reasons,
        ],
      );
      await pool.query(
        "INSERT INTO admin_flags (flag_type, target_type, target_id, details) VALUES ('PROFILE_EDIT_MODERATION', 'SELLER_PROFILE', $1, $2::jsonb)",
        [sellerId, JSON.stringify({ reasons: screenResult.reasons })],
      );
      await writeAuditLog(pool, {
        actorId: sellerId,
        onBehalfOfId: req.authUser.onBehalfOfId ?? null,
        actorRole: req.authUser.role,
        action: 'PROFILE_EDIT_HELD_FOR_MODERATION',
        targetType: 'SELLER_PROFILE',
        targetId: sellerId,
        afterState: { reasons: screenResult.reasons },
        requestId: req.requestId ?? null,
      });
      res.status(202).json({
        pendingModeration: true,
        flagReasons: screenResult.reasons,
        message: 'Your edits are under review. Your existing public profile stays live in the meantime.',
      });
      return;
    }

    if (data.displayName || data.city || data.state) {
      await pool.query(
        `UPDATE users
         SET display_name = COALESCE($1, display_name),
             city = COALESCE($2, city),
             state = COALESCE($3, state),
             updated_at = NOW()
         WHERE user_id = $4`,
        [data.displayName ?? null, data.city ?? null, data.state ?? null, sellerId],
      );
    }

    const phoneEnc =
      data.contactPhone !== undefined
        ? data.contactPhone
          ? encryptUdid(data.contactPhone)
          : null
        : undefined;
    const emailEnc =
      data.contactEmail !== undefined
        ? data.contactEmail
          ? encryptUdid(data.contactEmail)
          : null
        : undefined;
    const whatsappEnc =
      data.contactWhatsapp !== undefined
        ? data.contactWhatsapp
          ? encryptUdid(data.contactWhatsapp)
          : null
        : undefined;

    await pool.query(
      `UPDATE seller_profiles
       SET headline = COALESCE($1, headline),
           bio = COALESCE($2, bio),
           specialization_tags = COALESCE($3, specialization_tags),
           city = COALESCE($4, city),
           state = COALESCE($5, state),
           years_experience = CASE WHEN $6::boolean THEN $7 ELSE years_experience END,
           availability_status = COALESCE($8, availability_status),
           contact_visibility = COALESCE($9, contact_visibility),
           contact_phone_enc = CASE WHEN $10::boolean THEN $11 ELSE contact_phone_enc END,
           contact_email_enc = CASE WHEN $12::boolean THEN $13 ELSE contact_email_enc END,
           contact_whatsapp_enc = CASE WHEN $14::boolean THEN $15 ELSE contact_whatsapp_enc END,
           reveal_channels = COALESCE($16, reveal_channels),
           cover_image_id = CASE WHEN $17::boolean THEN $18 ELSE cover_image_id END,
           photo_id = CASE WHEN $19::boolean THEN $20 ELSE photo_id END,
           manager_disclosed_publicly = COALESCE($21, manager_disclosed_publicly),
           updated_at = NOW()
       WHERE seller_id = $22`,
      [
        data.headline ?? null,
        data.bio ?? null,
        data.specializationTags ?? null,
        data.city ?? null,
        data.state ?? null,
        data.yearsExperience !== undefined,
        data.yearsExperience ?? null,
        data.availabilityStatus ?? null,
        data.contactVisibility ?? null,
        phoneEnc !== undefined,
        phoneEnc ?? null,
        emailEnc !== undefined,
        emailEnc ?? null,
        whatsappEnc !== undefined,
        whatsappEnc ?? null,
        data.revealChannels ?? null,
        data.coverImageId !== undefined,
        data.coverImageId ?? null,
        data.photoId !== undefined,
        data.photoId ?? null,
        data.managerDisclosedPublicly ?? null,
        sellerId,
      ],
    );

    await writeAuditLog(pool, {
      actorId: sellerId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'SELLER_PROFILE_UPDATED',
      targetType: 'SELLER_PROFILE',
      targetId: sellerId,
      requestId: req.requestId ?? null,
    });
    if (prevContactVis === 'PUBLIC_TO_LOGGED_IN' && data.contactVisibility === 'GATED') {
      await pool.query(
        `UPDATE inquiries
         SET reveal_access_until = COALESCE(reveal_access_until, NOW() + INTERVAL '90 days')
         WHERE seller_id = $1 AND state = 'ACCEPTED'`,
        [sellerId],
      ).catch(() => {});
    }
    await syncSellerInSearchIndex(pool, sellerId).catch(() => {});
    const publicLink = await resolveSellerPublicLink(pool, sellerId);
    await recordInAppActivityNotification(pool, {
      userId: sellerId,
      event: 'PROFILE_UPDATED',
      message: 'Seller profile details were updated.',
      link: publicLink,
    });

    res.json({ saved: true, pendingModeration: false });
  });

  router.put('/seller/profile/slug', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const parsed = slugSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_SLUG',
          message: parsed.error.issues[0]?.message ?? 'Invalid profile URL slug.',
        },
      });
      return;
    }

    const sellerId = req.authUser.userId;
    const newSlug = parsed.data.slug;

    const spRes = await pool.query<{ slug: string | null; slug_changed_at: string | null }>(
      'SELECT slug, slug_changed_at FROM seller_profiles WHERE seller_id = $1',
      [sellerId],
    );
    const current = spRes.rows[0];
    if (!current) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Seller profile not found.' } });
      return;
    }
    if (current.slug === newSlug) {
      res.json({ slug: newSlug });
      return;
    }

    if (current.slug && current.slug_changed_at) {
      const elapsedDays = (Date.now() - new Date(current.slug_changed_at).getTime()) / 86400_000;
      if (elapsedDays < SLUG_COOLDOWN_DAYS) {
        res.status(429).json({
          error: {
            code: 'SLUG_COOLDOWN',
            message: 'Profile URL slug can only be changed once every 30 days.',
          },
        });
        return;
      }
    }

    const conflict = await pool.query(
      'SELECT 1 FROM seller_profiles WHERE slug = $1 AND seller_id <> $2',
      [newSlug, sellerId],
    );
    if (conflict.rows.length > 0) {
      res.status(409).json({ error: { code: 'SLUG_TAKEN', message: 'This profile URL slug is already in use.' } });
      return;
    }

    if (current.slug) {
      await pool.query(
        `INSERT INTO slug_redirects (old_slug, seller_id, new_slug, expires_at)
         VALUES ($1, $2, $3, NOW() + INTERVAL '90 days')
         ON CONFLICT (old_slug) DO UPDATE SET new_slug = EXCLUDED.new_slug, expires_at = EXCLUDED.expires_at`,
        [current.slug, sellerId, newSlug],
      );
    }

    await pool.query(
      'UPDATE seller_profiles SET slug = $1, slug_changed_at = NOW(), updated_at = NOW() WHERE seller_id = $2',
      [newSlug, sellerId],
    );

    await writeAuditLog(pool, {
      actorId: sellerId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'SELLER_SLUG_CHANGED',
      targetType: 'SELLER_PROFILE',
      targetId: sellerId,
      beforeState: { slug: current.slug },
      afterState: { slug: newSlug },
      requestId: req.requestId ?? null,
    });
    await syncSellerInSearchIndex(pool, sellerId).catch(() => {});
    await recordInAppActivityNotification(pool, {
      userId: sellerId,
      event: 'PROFILE_SLUG_UPDATED',
      message: `Public profile URL updated to /s/${newSlug}.`,
      link: `/s/${newSlug}`,
    });

    res.json({ slug: newSlug });
  });

  router.post('/seller/media/images', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const parsed = uploadImageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please choose an image to upload.' } });
      return;
    }

    const sellerId = req.authUser.userId;
    const { kind, fileName, altText, fileBase64 } = parsed.data;
    const rawBuffer = Buffer.from(fileBase64, 'base64');

    if (rawBuffer.length === 0) {
      res.status(400).json({ error: { code: 'EMPTY_FILE', message: 'Uploaded image is empty.' } });
      return;
    }
    if (rawBuffer.length > MAX_PORTFOLIO_IMAGE_BYTES) {
      res.status(400).json({ error: { code: 'FILE_TOO_LARGE', message: 'Image exceeds the 10 MB size limit.' } });
      return;
    }
    const mime = detectPortfolioImageMime(rawBuffer);
    if (!mime) {
      res.status(400).json({
        error: { code: 'UNSUPPORTED_IMAGE', message: 'Unsupported image format. Upload JPG, PNG, or WebP.' },
      });
      return;
    }

    if (kind === 'GALLERY') {
      const countRes = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM media_assets WHERE owner_id = $1 AND kind = 'GALLERY' AND status <> 'REMOVED'",
        [sellerId],
      );
      if (Number(countRes.rows[0]?.count ?? 0) >= MAX_GALLERY_IMAGES) {
        res.status(400).json({
          error: { code: 'GALLERY_LIMIT', message: `Gallery can contain at most ${MAX_GALLERY_IMAGES} images.` },
        });
        return;
      }
    }

    // Strip EXIF GPS & metadata (IF-MED-07)
    const cleanBuffer = stripImageMetadata(rawBuffer, mime);
    const mediaId = crypto.randomUUID();
    const objectKey = `${sellerId}/${kind.toLowerCase()}/${mediaId}`;
    await putStorageObject(storage, 'media-public', objectKey, cleanBuffer, mime);

    const suggested = suggestAltText(kind, fileName);
    const maxSortRes = await pool.query<{ max_sort: number | null }>(
      "SELECT MAX(sort_order) AS max_sort FROM media_assets WHERE owner_id = $1 AND kind = 'GALLERY'",
      [sellerId],
    );
    const sortOrder = (maxSortRes.rows[0]?.max_sort ?? -1) + 1;

    await pool.query(
      `INSERT INTO media_assets (media_id, owner_id, kind, object_key, mime_type, byte_size, alt_text, suggested_alt_text, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        mediaId,
        sellerId,
        kind,
        objectKey,
        mime,
        cleanBuffer.length,
        altText?.trim() ?? '',
        suggested,
        sortOrder,
      ],
    );

    if (kind === 'COVER') {
      await pool.query('UPDATE seller_profiles SET cover_image_id = $1, updated_at = NOW() WHERE seller_id = $2', [
        mediaId,
        sellerId,
      ]);
    } else if (kind === 'PHOTO') {
      await pool.query('UPDATE seller_profiles SET photo_id = $1, updated_at = NOW() WHERE seller_id = $2', [
        mediaId,
        sellerId,
      ]);
    }

    await writeAuditLog(pool, {
      actorId: sellerId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'MEDIA_IMAGE_UPLOADED',
      targetType: 'MEDIA_ASSET',
      targetId: mediaId,
      afterState: { kind, mime, byteSize: cleanBuffer.length },
      requestId: req.requestId ?? null,
    });

    if (kind === 'COVER' || kind === 'PHOTO' || kind === 'GALLERY') {
      const label =
        kind === 'COVER' ? 'Cover banner' : kind === 'PHOTO' ? 'Profile photo' : 'Portfolio gallery image';
      const publicLink = await resolveSellerPublicLink(pool, sellerId);
      await recordInAppActivityNotification(pool, {
        userId: sellerId,
        event: `MEDIA_${kind}_UPDATED`,
        message: `${label} updated on your profile.`,
        link: publicLink,
      });
    }

    res.status(201).json({
      mediaId,
      kind,
      url: `/api/media/${mediaId}`,
      mimeType: mime,
      altText: altText?.trim() ?? '',
      suggestedAltText: suggested,
      sortOrder,
    });
  });

  router.patch('/seller/media/images/:id', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const parsed = updateAltTextSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'ALT_TEXT_REQUIRED', message: 'Alt text (1-250 characters) is required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    const upd = await pool.query(
      "UPDATE media_assets SET alt_text = $1, updated_at = NOW() WHERE media_id = $2 AND owner_id = $3 AND status <> 'REMOVED' RETURNING media_id",
      [parsed.data.altText, id, req.authUser.userId],
    );
    if (upd.rows.length === 0) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Media item not found.' } });
      return;
    }
    res.json({ mediaId: id, altText: parsed.data.altText });
  });

  router.put('/seller/media/images/reorder', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const parsed = reorderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide orderedIds array.' } });
      return;
    }
    const sellerId = req.authUser.userId;
    for (let i = 0; i < parsed.data.orderedIds.length; i++) {
      await pool.query(
        "UPDATE media_assets SET sort_order = $1, updated_at = NOW() WHERE media_id = $2 AND owner_id = $3 AND kind = 'GALLERY'",
        [i, parsed.data.orderedIds[i], sellerId],
      );
    }
    res.json({ reordered: true });
  });

  router.delete('/seller/media/images/:id', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    await pool.query(
      "UPDATE media_assets SET status = 'REMOVED', updated_at = NOW() WHERE media_id = $1 AND owner_id = $2",
      [id, req.authUser.userId],
    );
    const publicLink = await resolveSellerPublicLink(pool, req.authUser.userId);
    await recordInAppActivityNotification(pool, {
      userId: req.authUser.userId,
      event: 'MEDIA_REMOVED',
      message: 'A media image was removed from your profile.',
      link: publicLink,
    });
    res.json({ deleted: true });
  });

  router.post('/seller/media/embeds', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const parsed = createEmbedSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid embed payload.' },
      });
      return;
    }

    const sellerId = req.authUser.userId;
    const countRes = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM profile_embeds WHERE seller_id = $1',
      [sellerId],
    );
    if (Number(countRes.rows[0]?.count ?? 0) >= MAX_PROFILE_EMBEDS) {
      res.status(400).json({
        error: { code: 'EMBED_LIMIT', message: `You can add at most ${MAX_PROFILE_EMBEDS} audio/video links.` },
      });
      return;
    }

    const urlCheck = parseAndValidateEmbedUrl(parsed.data.url);
    if (!urlCheck.ok) {
      res.status(400).json({ error: { code: 'UNSUPPORTED_EMBED_HOST', message: urlCheck.reason } });
      return;
    }

    const oembedCheck = await oembed.validate(urlCheck.value.originalUrl, urlCheck.value.host);
    if (!oembedCheck.ok) {
      res.status(400).json({
        error: { code: 'OEMBED_FAILED', message: oembedCheck.reason ?? 'Could not validate media link.' },
      });
      return;
    }

    const embedId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO profile_embeds (embed_id, seller_id, host, original_url, embed_url, title, transcript_url, description, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        embedId,
        sellerId,
        urlCheck.value.host,
        urlCheck.value.originalUrl,
        urlCheck.value.embedUrl,
        parsed.data.title,
        parsed.data.transcriptUrl || null,
        parsed.data.description || null,
        Number(countRes.rows[0]?.count ?? 0),
      ],
    );

    const a11y = checkEmbedAccessibility(parsed.data.transcriptUrl, parsed.data.description);
    res.status(201).json({
      embedId,
      host: urlCheck.value.host,
      originalUrl: urlCheck.value.originalUrl,
      embedUrl: urlCheck.value.embedUrl,
      title: parsed.data.title,
      transcriptUrl: parsed.data.transcriptUrl || '',
      description: parsed.data.description || '',
      status: 'ACTIVE',
      ...a11y,
    });
  });

  router.delete('/seller/media/embeds/:id', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    await pool.query('DELETE FROM profile_embeds WHERE embed_id = $1 AND seller_id = $2', [
      id,
      req.authUser.userId,
    ]);
    res.json({ deleted: true });
  });

  router.post('/seller/profile/publish', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const sellerId = req.authUser.userId;

    const spRes = await pool.query<{
      verification_state: string;
      slug: string | null;
      headline: string | null;
      bio: string | null;
      specialization_tags: string[] | null;
      cover_image_id: string | null;
      photo_id: string | null;
    }>(
      'SELECT verification_state, slug, headline, bio, specialization_tags, cover_image_id, photo_id FROM seller_profiles WHERE seller_id = $1',
      [sellerId],
    );
    const sp = spRes.rows[0];
    if (!sp) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Seller profile not found.' } });
      return;
    }
    if (sp.verification_state !== 'APPROVED') {
      res.status(403).json({
        error: { code: 'NOT_APPROVED', message: 'Only UDID-approved sellers can publish a public profile.' },
      });
      return;
    }
    if (!sp.headline?.trim() || !sp.bio?.trim() || !sp.specialization_tags?.length) {
      res.status(400).json({
        error: {
          code: 'PROFILE_INCOMPLETE',
          message: 'Headline, bio, and at least one specialization tag are required before publishing.',
        },
      });
      return;
    }

    const mediaRes = await pool.query<{ media_id: string; kind: string; alt_text: string }>(
      "SELECT media_id, kind, alt_text FROM media_assets WHERE owner_id = $1 AND status <> 'REMOVED'",
      [sellerId],
    );
    const missingAlt = mediaRes.rows.filter(
      (m) =>
        (m.kind === 'GALLERY' || m.media_id === sp.cover_image_id || m.media_id === sp.photo_id) &&
        !m.alt_text.trim(),
    );
    if (missingAlt.length > 0) {
      res.status(400).json({
        error: {
          code: 'ALT_TEXT_REQUIRED',
          message: 'Every image (cover, profile photo, and gallery) must have descriptive alt text before publishing.',
        },
      });
      return;
    }

    const galleryCount = mediaRes.rows.filter((m) => m.kind === 'GALLERY').length;
    const embedRes = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM profile_embeds WHERE seller_id = $1 AND status = 'ACTIVE'",
      [sellerId],
    );
    const listingCountRes = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM listings WHERE seller_id = $1 AND status = 'ACTIVE'",
      [sellerId],
    );
    const portfolioCount = galleryCount + Number(embedRes.rows[0]?.count ?? 0);
    const activeListingCount = Number(listingCountRes.rows[0]?.count ?? 0);
    if (portfolioCount < MIN_PORTFOLIO_ITEMS_TO_PUBLISH && activeListingCount < 1) {
      res.status(400).json({
        error: {
          code: 'MIN_PORTFOLIO_REQUIRED',
          message: `Add at least ${MIN_PORTFOLIO_ITEMS_TO_PUBLISH} portfolio items or 1 active listing before publishing.`,
        },
      });
      return;
    }

    let finalSlug = sp.slug;
    if (!finalSlug) {
      const userRes = await pool.query<{ display_name: string }>('SELECT display_name FROM users WHERE user_id = $1', [
        sellerId,
      ]);
      const base = (userRes.rows[0]?.display_name ?? 'seller')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      finalSlug = `${base || 'seller'}-${sellerId.slice(0, 6)}`;
    }

    await pool.query(
      'UPDATE seller_profiles SET slug = $1, published_at = COALESCE(published_at, NOW()), updated_at = NOW() WHERE seller_id = $2',
      [finalSlug, sellerId],
    );

    await writeAuditLog(pool, {
      actorId: sellerId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'SELLER_PROFILE_PUBLISHED',
      targetType: 'SELLER_PROFILE',
      targetId: sellerId,
      afterState: { slug: finalSlug, portfolioCount },
      requestId: req.requestId ?? null,
    });
    await recordInAppActivityNotification(pool, {
      userId: sellerId,
      event: 'PROFILE_PUBLISHED',
      message: `Your public profile is live at /s/${finalSlug}.`,
      link: `/s/${finalSlug}`,
    });

    res.json({ published: true, slug: finalSlug });
  });

  router.get('/media/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Image not found.' } });
      return;
    }
    const mediaRes = await pool.query<{
      owner_id: string;
      object_key: string;
      mime_type: string;
      byte_size: number;
      alt_text: string;
      status: string;
      verification_state: string;
      published_at: string | null;
      has_active_listing: boolean;
    }>(
      `SELECT m.owner_id, m.object_key, m.mime_type, m.byte_size, m.alt_text, m.status,
              sp.verification_state, sp.published_at,
              EXISTS (
                SELECT 1 FROM listing_images li
                JOIN listings l ON l.listing_id = li.listing_id
                WHERE li.media_id = m.media_id AND l.status = 'ACTIVE'
              ) AS has_active_listing
       FROM media_assets m
       JOIN seller_profiles sp ON sp.seller_id = m.owner_id
       WHERE m.media_id = $1`,
      [id],
    );
    const asset = mediaRes.rows[0];
    if (!asset || asset.status === 'REMOVED') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Image not found.' } });
      return;
    }

    const isOwnerOrAdmin =
      req.authUser?.userId === asset.owner_id || req.authUser?.role === 'ADMIN';
    if (
      !isOwnerOrAdmin &&
      (asset.verification_state !== 'APPROVED' || (!asset.published_at && !asset.has_active_listing))
    ) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Image not found.' } });
      return;
    }

    if (asset.object_key.startsWith('seed-assets/')) {
      const assetFile = path.basename(asset.object_key);
      const diskPath = path.resolve(process.cwd(), 'src', 'db', 'seed-assets', assetFile);
      try {
        const buf = await fs.readFile(diskPath);
        res.setHeader('Content-Type', asset.mime_type || 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(buf);
        return;
      } catch {
        // fall through to storage adapter
      }
    }

    const stored = await getStorageObject(storage, 'media-public', asset.object_key);
    if (!stored) {
      if (asset.byte_size === 128) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#9fd8e6"/><stop offset="50%" stop-color="#ffd488"/><stop offset="100%" stop-color="#c9b8f5"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="200" cy="200" r="96" fill="rgba(255,255,255,0.28)"/><path d="M200 132l68 118H132z" fill="none" stroke="rgba(13,27,42,0.45)" stroke-width="6" stroke-linejoin="round"/></svg>`;
        res.setHeader('Content-Type', 'image/svg+xml');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(svg);
        return;
      }
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Image file unavailable.' } });
      return;
    }
    res.setHeader('Content-Type', stored.contentType || asset.mime_type);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(stored.buffer);
  });

  router.get('/s/:slug', async (req: Request, res: Response) => {
    const slug = String(req.params.slug ?? '').trim().toLowerCase();

    const spRes = await pool.query<{
      seller_id: string;
      display_name: string;
      verification_state: string;
      slug: string;
      headline: string | null;
      bio: string | null;
      specialization_tags: string[] | null;
      city: string | null;
      state: string | null;
      years_experience: number | null;
      availability_status: string;
      cover_image_id: string | null;
      photo_id: string | null;
      contact_visibility: string;
      managed_by_flag: boolean;
      manager_name: string | null;
      manager_relation: string | null;
      manager_disclosed_publicly: boolean;
      published_at: string | null;
    }>(
      `SELECT sp.seller_id, u.display_name, sp.verification_state, sp.slug, sp.headline, sp.bio,
              sp.specialization_tags, COALESCE(sp.city, u.city) AS city, COALESCE(sp.state, u.state) AS state,
              sp.years_experience, sp.availability_status, sp.cover_image_id, sp.photo_id,
              sp.contact_visibility, sp.managed_by_flag, sp.manager_name, sp.manager_relation,
              sp.manager_disclosed_publicly, sp.published_at
       FROM seller_profiles sp
       JOIN users u ON u.user_id = sp.seller_id
       WHERE sp.slug = $1 AND u.account_status = 'ACTIVE'`,
      [slug],
    );

    const sp = spRes.rows[0];
    if (!sp) {
      const redirRes = await pool.query<{ new_slug: string }>(
        'SELECT new_slug FROM slug_redirects WHERE old_slug = $1 AND expires_at > NOW()',
        [slug],
      );
      const newSlug = redirRes.rows[0]?.new_slug;
      if (newSlug) {
        res.redirect(301, `/api/s/${newSlug}`);
        return;
      }
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Seller profile not found.' } });
      return;
    }

    const mediaRes = await pool.query<{
      media_id: string;
      kind: string;
      alt_text: string;
      sort_order: number;
    }>(
      `SELECT media_id, kind, alt_text, sort_order
       FROM media_assets
       WHERE owner_id = $1 AND status = 'ACTIVE'
       ORDER BY sort_order ASC, created_at ASC`,
      [sp.seller_id],
    );

    const embedsRes = await pool.query<{
      embed_id: string;
      host: string;
      original_url: string;
      embed_url: string;
      title: string;
      transcript_url: string | null;
      description: string | null;
      status: string;
    }>(
      `SELECT embed_id, host, original_url, embed_url, title, transcript_url, description, status
       FROM profile_embeds
       WHERE seller_id = $1
       ORDER BY sort_order ASC, created_at ASC`,
      [sp.seller_id],
    );

    const listingsRes = await pool.query<{
      listing_id: string;
      type: 'PRODUCT' | 'SERVICE';
      title: string;
      price_mode: PriceMode;
      price_min: string | null;
      price_max: string | null;
      price_unit: PriceUnit | null;
      city: string;
      state: string;
      first_image_id: string | null;
      first_image_alt: string | null;
    }>(
      `SELECT l.listing_id, l.type, l.title, l.price_mode, l.price_min, l.price_max, l.price_unit, l.city, l.state,
              img.media_id AS first_image_id, img.alt_text AS first_image_alt
       FROM listings l
       LEFT JOIN LATERAL (
         SELECT m.media_id, m.alt_text
         FROM listing_images li
         JOIN media_assets m ON m.media_id = li.media_id
         WHERE li.listing_id = l.listing_id AND m.status <> 'REMOVED'
         ORDER BY li.sort_order ASC
         LIMIT 1
       ) img ON TRUE
       WHERE l.seller_id = $1 AND l.status = 'ACTIVE'
       ORDER BY l.updated_at DESC
       LIMIT 50`,
      [sp.seller_id],
    );

    const gallery = mediaRes.rows.filter((m) => m.kind === 'GALLERY');
    const activeEmbedCount = embedsRes.rows.filter((e) => e.status === 'ACTIVE').length;
    const portfolioCount = gallery.length + activeEmbedCount;
    const activeListingCount = listingsRes.rows.length;

    const viewer = resolveViewerRole(req.authUser, sp.seller_id);
    const isOwner = viewer === 'SELLER_OWNER';
    const isAdmin = viewer === 'ADMIN';
    const isPubliclyVisible =
      sp.verification_state === 'APPROVED' &&
      Boolean(sp.published_at) &&
      (portfolioCount >= MIN_PORTFOLIO_ITEMS_TO_PUBLISH || activeListingCount >= 1);

    if (!isPubliclyVisible && !isOwner && !isAdmin) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Seller profile not found.' } });
      return;
    }

    const firstImage = gallery[0] ?? mediaRes.rows.find((m) => m.media_id === sp.photo_id) ?? null;

    // Guest view: limited card only (FR-PROF-06, RBAC 4.0)
    if (!req.authUser) {
      res.json({
        isLimitedCard: true,
        loginPromptRequired: true,
        sellerId: sp.seller_id,
        slug: sp.slug,
        displayName: sp.display_name,
        headline: sp.headline ?? '',
        city: sp.city ?? '',
        state: sp.state ?? '',
        availabilityStatus: sp.availability_status,
        verified: sp.verification_state === 'APPROVED',
        firstImage: firstImage
          ? { url: `/api/media/${firstImage.media_id}`, altText: firstImage.alt_text }
          : null,
      });
      return;
    }

    const coverAsset = mediaRes.rows.find((m) => m.media_id === sp.cover_image_id);
    const photoAsset = mediaRes.rows.find((m) => m.media_id === sp.photo_id);

    let inquiryAccepted = false;
    if (viewer === 'BUYER') {
      const accRes = await pool.query<{ inquiry_id: string }>(
        `SELECT i.inquiry_id
         FROM inquiries i
         LEFT JOIN contact_reveal_events cre ON cre.inquiry_id = i.inquiry_id
         WHERE i.buyer_id = $1
           AND i.seller_id = $2
           AND i.state = 'ACCEPTED'
           AND cre.revoked_at IS NULL
           AND (i.reveal_access_until IS NULL OR i.reveal_access_until > NOW())
         LIMIT 1`,
        [req.authUser.userId, sp.seller_id],
      ).catch(() => ({ rows: [] }));
      inquiryAccepted = accRes.rows.length > 0;
    }

    const canViewContact = canSee(viewer, 'contact_fields', {
      contactVisibility: sp.contact_visibility as ContactVisibility,
      inquiryAccepted,
    });

    res.json({
      isLimitedCard: false,
      sellerId: sp.seller_id,
      slug: sp.slug,
      displayName: sp.display_name,
      headline: sp.headline ?? '',
      bio: sp.bio ?? '',
      specializationTags: sp.specialization_tags ?? [],
      city: sp.city ?? '',
      state: sp.state ?? '',
      yearsExperience: sp.years_experience,
      availabilityStatus: sp.availability_status,
      verified: sp.verification_state === 'APPROVED',
      coverImage: coverAsset
        ? { mediaId: coverAsset.media_id, url: `/api/media/${coverAsset.media_id}`, altText: coverAsset.alt_text }
        : null,
      photo: photoAsset
        ? { mediaId: photoAsset.media_id, url: `/api/media/${photoAsset.media_id}`, altText: photoAsset.alt_text }
        : null,
      gallery: gallery.map((g) => ({
        mediaId: g.media_id,
        url: `/api/media/${g.media_id}`,
        altText: g.alt_text,
      })),
      embeds: embedsRes.rows.map((e) => ({
        embedId: e.embed_id,
        host: e.host,
        originalUrl: e.original_url,
        embedUrl: e.embed_url,
        title: e.title,
        transcriptUrl: e.transcript_url,
        description: e.description,
        status: e.status,
      })),
      listings: listingsRes.rows.map((l) => ({
        listingId: l.listing_id,
        type: l.type,
        title: l.title,
        priceMode: l.price_mode,
        priceLabel: formatPriceLabel(
          l.price_mode,
          l.price_mode === 'MASKED' || l.price_min === null ? null : Number(l.price_min),
          l.price_mode === 'MASKED' || l.price_max === null ? null : Number(l.price_max),
          l.price_mode === 'MASKED' ? null : l.price_unit,
        ),
        city: l.city,
        state: l.state,
        firstImage: l.first_image_id
          ? { url: `/api/media/${l.first_image_id}`, altText: l.first_image_alt ?? l.title }
          : null,
      })),
      contactVisibility: sp.contact_visibility,
      canViewContact,
      managedByDisclosure:
        sp.managed_by_flag && sp.manager_disclosed_publicly
          ? { managerName: sp.manager_name, managerRelation: sp.manager_relation }
          : null,
    });
  });

  router.get('/s/:slug/contact', async (req: Request, res: Response) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');

    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Log in to view seller contact details.' } });
      return;
    }

    const slug = String(req.params.slug ?? '').trim().toLowerCase();
    const spRes = await pool.query<{
      seller_id: string;
      verification_state: string;
      contact_visibility: string;
      contact_phone_enc: string | null;
      contact_email_enc: string | null;
      contact_whatsapp_enc: string | null;
      published_at: string | null;
    }>(
      `SELECT sp.seller_id, sp.verification_state, sp.contact_visibility,
              sp.contact_phone_enc, sp.contact_email_enc, sp.contact_whatsapp_enc, sp.published_at
       FROM seller_profiles sp
       JOIN users u ON u.user_id = sp.seller_id
       WHERE sp.slug = $1 AND u.account_status = 'ACTIVE'`,
      [slug],
    );

    const sp = spRes.rows[0];
    if (!sp || sp.verification_state !== 'APPROVED' || !sp.published_at) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Seller profile not found.' } });
      return;
    }

    const viewer = resolveViewerRole(req.authUser, sp.seller_id);
    let inquiryAccepted = false;
    let revealedChannels: string[] | null = null;
    if (viewer === 'BUYER') {
      const accRes = await pool.query<{ revealed_channels: string[] | null }>(
        `SELECT i.revealed_channels
         FROM inquiries i
         LEFT JOIN contact_reveal_events cre ON cre.inquiry_id = i.inquiry_id
         WHERE i.buyer_id = $1
           AND i.seller_id = $2
           AND i.state = 'ACCEPTED'
           AND cre.revoked_at IS NULL
           AND (i.reveal_access_until IS NULL OR i.reveal_access_until > NOW())
         ORDER BY i.contact_revealed_at DESC NULLS LAST
         LIMIT 1`,
        [req.authUser.userId, sp.seller_id],
      ).catch(() => ({ rows: [] as Array<{ revealed_channels: string[] | null }> }));
      if (accRes.rows.length > 0) {
        inquiryAccepted = true;
        revealedChannels = accRes.rows[0]?.revealed_channels ?? null;
      }
    }

    if (!canSee(viewer, 'contact_fields', { contactVisibility: sp.contact_visibility as ContactVisibility, inquiryAccepted })) {
      res.status(403).json({
        error: {
          code: 'CONTACT_GATED',
          message: 'Seller contact details are gated until an inquiry is accepted.',
        },
      });
      return;
    }

    const phone = decryptOptional(sp.contact_phone_enc);
    const email = decryptOptional(sp.contact_email_enc);
    const whatsapp = decryptOptional(sp.contact_whatsapp_enc);
    if (viewer === 'BUYER' && sp.contact_visibility === 'GATED' && revealedChannels) {
      res.json({
        phone: revealedChannels.includes('phone') ? phone : null,
        email: revealedChannels.includes('email') ? email : null,
        whatsapp: revealedChannels.includes('whatsapp') ? whatsapp : null,
      });
      return;
    }

    res.json({ phone, email, whatsapp });
  });

  return router;
}
