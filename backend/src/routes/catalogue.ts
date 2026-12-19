import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { writeAuditLog } from '../audit/logger.js';
import { requireAdminScope, requireCapability } from '../middleware/auth.js';
import { parseAndValidateEmbedUrl } from '../media/embeds.js';
import { devContentScreener, type ContentModerationScreener } from '../moderation/screen.js';
import { rebuildSearchIndex, syncListingInSearchIndex } from '../search/service.js';
import { recordInAppActivityNotification } from '../notifications/service.js';
import {
  resolveViewerRole,
  toPublicListingDto,
  type PriceMode,
  type PriceUnit,
  type RawListingRow,
} from '../privacy/engine.js';

export const MAX_ACTIVE_LISTINGS_PER_SELLER = 100;

const categoryCreateSchema = z.object({
  type: z.enum(['PRODUCT', 'SERVICE']),
  nameEn: z.string().trim().min(2).max(80),
  nameHi: z.string().trim().min(1).max(80),
});

const categoryPatchSchema = z.object({
  nameEn: z.string().trim().min(2).max(80).optional(),
  nameHi: z.string().trim().min(1).max(80).optional(),
  active: z.boolean().optional(),
});

const sampleLinkInputSchema = z.object({
  url: z.string().trim().min(1),
  title: z.string().trim().min(1).max(160),
});

const listingInputSchema = z.object({
  type: z.enum(['PRODUCT', 'SERVICE']),
  categoryId: z.string().uuid('Please select a valid category.'),
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(100, 'Title must be 100 characters or less.'),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(3000, 'Description must be 3000 characters or less.'),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  priceMode: z.enum(['PUBLIC_FIXED', 'STARTING_FROM_RANGE', 'MASKED']).default('MASKED'),
  priceMin: z.number().min(0.01, 'Minimum price must be at least ₹0.01.').max(999_999_999).nullable().optional(),
  priceMax: z.number().min(0.01, 'Maximum price must be at least ₹0.01.').max(999_999_999).nullable().optional(),
  priceUnit: z.enum(['PER_PIECE', 'PER_KG', 'PER_HOUR', 'PER_EVENT']).nullable().optional(),
  imageIds: z.array(z.string().uuid()).min(1, 'At least 1 image is required.').max(10),
  city: z.string().trim().min(1, 'City is required.').max(80),
  state: z.string().trim().min(1, 'State is required.').max(80),
  activate: z.boolean().optional(),
  // Product fields
  moq: z.number().int().min(1).nullable().optional(),
  leadTimeDays: z.number().int().min(0).max(365).nullable().optional(),
  shippingScope: z.enum(['LOCAL_CITY', 'WITHIN_STATE', 'PAN_INDIA', 'PICKUP_ONLY']).nullable().optional(),
  corporateBulkAvailable: z.boolean().default(false),
  customizationAvailable: z.boolean().default(false),
  bulkCapacityPerMonth: z.number().int().min(1).nullable().optional(),
  fssaiNumber: z.string().trim().nullable().optional(),
  // Service fields
  travelRadiusKm: z.number().int().min(0).max(5000).nullable().optional(),
  onlineOnly: z.boolean().default(false),
  eventTypes: z.array(z.string().trim().min(1).max(40)).default([]),
  availabilityWindow: z.string().trim().max(200).nullable().optional(),
  groupSizeRange: z.string().trim().max(80).nullable().optional(),
  durationRange: z.string().trim().max(80).nullable().optional(),
  sampleLinks: z.array(sampleLinkInputSchema).max(10).default([]),
});

export interface CatalogueRouterDeps {
  pool: Pool;
  screener?: ContentModerationScreener;
}

function isSellerUser(role?: string): boolean {
  return role === 'SELLER_APPROVED' || role === 'SELLER_OTHER';
}

function validatePriceFields(
  priceMode: PriceMode,
  priceMin: number | null | undefined,
  priceMax: number | null | undefined,
  priceUnit: PriceUnit | null | undefined,
): string | null {
  if (priceMode === 'MASKED') return null;
  if (priceMin === null || priceMin === undefined || priceMin < 0.01) {
    return 'A valid price (at least 0.01 INR) is required for this visibility mode.';
  }
  if (!priceUnit) {
    return 'Price unit is required when price is visible.';
  }
  if (priceMode === 'STARTING_FROM_RANGE' && priceMax !== null && priceMax !== undefined && priceMax <= priceMin) {
    return 'Maximum price must be greater than minimum price.';
  }
  return null;
}

export function createCatalogueRouter(deps: CatalogueRouterDeps): Router {
  const router = Router();
  const { pool, screener = devContentScreener } = deps;

  router.get('/categories', async (req: Request, res: Response) => {
    const typeFilter = req.query.type ? String(req.query.type).toUpperCase() : null;
    const includeInactive = req.query.all === 'true' && req.authUser?.role === 'ADMIN';
    const rows = await pool.query<{
      category_id: string;
      type: 'PRODUCT' | 'SERVICE';
      name_en: string;
      name_hi: string;
      active: boolean;
    }>(
      `SELECT category_id, type, name_en, name_hi, active
       FROM categories
       WHERE ($1::boolean OR active = TRUE)
         AND ($2::text IS NULL OR type::text = $2)
       ORDER BY type ASC, name_en ASC`,
      [includeInactive, typeFilter === 'PRODUCT' || typeFilter === 'SERVICE' ? typeFilter : null],
    );
    res.json({
      categories: rows.rows.map((r) => ({
        categoryId: r.category_id,
        type: r.type,
        nameEn: r.name_en,
        nameHi: r.name_hi,
        active: r.active,
      })),
    });
  });

  router.post(
    '/admin/categories',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const parsed = categoryCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid category details.' } });
        return;
      }
      const { type, nameEn, nameHi } = parsed.data;
      const dup = await pool.query('SELECT 1 FROM categories WHERE type = $1 AND LOWER(name_en) = LOWER($2)', [
        type,
        nameEn,
      ]);
      if (dup.rows.length > 0) {
        res.status(409).json({ error: { code: 'CATEGORY_EXISTS', message: 'Category already exists.' } });
        return;
      }
      const categoryId = crypto.randomUUID();
      await pool.query(
        'INSERT INTO categories (category_id, type, name_en, name_hi, active) VALUES ($1, $2, $3, $4, TRUE)',
        [categoryId, type, nameEn, nameHi],
      );
      await writeAuditLog(pool, {
        actorId: req.authUser!.userId,
        actorRole: req.authUser!.role,
        action: 'CATEGORY_CREATED',
        targetType: 'CATEGORY',
        targetId: categoryId,
        afterState: { type, nameEn, nameHi },
        requestId: req.requestId ?? null,
      });
      res.status(201).json({ categoryId, type, nameEn, nameHi, active: true });
    },
  );

  router.patch(
    '/admin/categories/:id',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const parsed = categoryPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid category update.' } });
        return;
      }
      const id = String(req.params.id ?? '');
      const upd = await pool.query<{
        category_id: string;
        type: string;
        name_en: string;
        name_hi: string;
        active: boolean;
      }>(
        `UPDATE categories
         SET name_en = COALESCE($1, name_en),
             name_hi = COALESCE($2, name_hi),
             active = COALESCE($3, active),
             updated_at = NOW()
         WHERE category_id = $4
         RETURNING category_id, type, name_en, name_hi, active`,
        [parsed.data.nameEn ?? null, parsed.data.nameHi ?? null, parsed.data.active ?? null, id],
      );
      const row = upd.rows[0];
      if (!row) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Category not found.' } });
        return;
      }
      await writeAuditLog(pool, {
        actorId: req.authUser!.userId,
        actorRole: req.authUser!.role,
        action: 'CATEGORY_UPDATED',
        targetType: 'CATEGORY',
        targetId: id,
        afterState: row,
        requestId: req.requestId ?? null,
      });
      await rebuildSearchIndex(pool).catch(() => {});
      res.json({
        categoryId: row.category_id,
        type: row.type,
        nameEn: row.name_en,
        nameHi: row.name_hi,
        active: row.active,
      });
    },
  );

  router.get('/seller/listings', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const rows = await pool.query<{
      listing_id: string;
      type: string;
      category_id: string;
      category_name_en: string;
      title: string;
      description: string;
      tags: string[] | null;
      status: string;
      price_mode: PriceMode;
      price_min: string | null;
      price_max: string | null;
      price_unit: PriceUnit | null;
      city: string;
      state: string;
      moq: number | null;
      lead_time_days: number | null;
      shipping_scope: string | null;
      corporate_bulk_available: boolean;
      customization_available: boolean;
      bulk_capacity_per_month: number | null;
      fssai_number: string | null;
      travel_radius_km: number | null;
      online_only: boolean;
      event_types: string[] | null;
      group_size_range: string | null;
      duration_range: string | null;
      sample_links: Array<{ host?: string; originalUrl?: string; embedUrl?: string; title?: string }> | null;
      first_image_id: string | null;
      first_image_alt: string | null;
      image_ids: string[] | null;
      updated_at: string;
    }>(
      `SELECT l.listing_id, l.type, l.category_id, c.name_en AS category_name_en, l.title, l.description, l.tags,
              l.status, l.price_mode, l.price_min, l.price_max, l.price_unit, l.city, l.state,
              l.moq, l.lead_time_days, l.shipping_scope, l.corporate_bulk_available, l.customization_available,
              l.bulk_capacity_per_month, l.fssai_number, l.travel_radius_km, l.online_only, l.event_types,
              l.group_size_range, l.duration_range, l.sample_links, l.updated_at,
              img.media_id AS first_image_id, img.alt_text AS first_image_alt,
              COALESCE(
                (SELECT ARRAY_AGG(li2.media_id ORDER BY li2.sort_order ASC)
                 FROM listing_images li2
                 JOIN media_assets m2 ON m2.media_id = li2.media_id
                 WHERE li2.listing_id = l.listing_id AND m2.status <> 'REMOVED'),
                ARRAY[]::uuid[]
              ) AS image_ids
       FROM listings l
       JOIN categories c ON c.category_id = l.category_id
       LEFT JOIN LATERAL (
         SELECT m.media_id, m.alt_text
         FROM listing_images li
         JOIN media_assets m ON m.media_id = li.media_id
         WHERE li.listing_id = l.listing_id AND m.status <> 'REMOVED'
         ORDER BY li.sort_order ASC
         LIMIT 1
       ) img ON TRUE
       WHERE l.seller_id = $1 AND l.status <> 'REMOVED'
       ORDER BY l.updated_at DESC`,
      [req.authUser.userId],
    );
    res.json({
      listings: rows.rows.map((r) => ({
        listingId: r.listing_id,
        type: r.type,
        categoryId: r.category_id,
        categoryNameEn: r.category_name_en,
        title: r.title,
        description: r.description,
        tags: r.tags ?? [],
        status: r.status,
        priceMode: r.price_mode,
        priceMin: r.price_min !== null ? Number(r.price_min) : null,
        priceMax: r.price_max !== null ? Number(r.price_max) : null,
        priceUnit: r.price_unit,
        city: r.city,
        state: r.state,
        moq: r.moq,
        leadTimeDays: r.lead_time_days,
        shippingScope: r.shipping_scope,
        corporateBulkAvailable: r.corporate_bulk_available,
        customizationAvailable: r.customization_available,
        bulkCapacityPerMonth: r.bulk_capacity_per_month,
        fssaiNumber: r.fssai_number,
        travelRadiusKm: r.travel_radius_km,
        onlineOnly: r.online_only,
        eventTypes: r.event_types ?? [],
        groupSizeRange: r.group_size_range,
        durationRange: r.duration_range,
        sampleLinks: r.sample_links ?? [],
        imageIds: r.image_ids ?? [],
        firstImage: r.first_image_id
          ? { url: `/api/media/${r.first_image_id}`, altText: r.first_image_alt ?? r.title }
          : null,
        updatedAt: r.updated_at,
      })),
    });
  });

  router.post('/seller/listings', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const parsed = listingInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Please check your listing details.',
        },
      });
      return;
    }

    const sellerId = req.authUser.userId;
    const data = parsed.data;

    const priceErr = validatePriceFields(data.priceMode, data.priceMin, data.priceMax, data.priceUnit);
    if (priceErr) {
      res.status(400).json({ error: { code: 'INVALID_PRICE', message: priceErr } });
      return;
    }

    const catRes = await pool.query<{ type: string; name_en: string; active: boolean }>(
      'SELECT type, name_en, active FROM categories WHERE category_id = $1',
      [data.categoryId],
    );
    const cat = catRes.rows[0];
    if (!cat || !cat.active || cat.type !== data.type) {
      res.status(400).json({ error: { code: 'INVALID_CATEGORY', message: 'Select an active matching category.' } });
      return;
    }

    // FSSAI format check for Food Products (FR-CAT-05)
    let fssaiNumber: string | null = null;
    if (data.type === 'PRODUCT' && data.fssaiNumber) {
      if (cat.name_en.toLowerCase() !== 'food products') {
        res.status(400).json({ error: { code: 'INVALID_FSSAI', message: 'FSSAI number applies only to Food Products.' } });
        return;
      }
      if (!/^\d{14}$/.test(data.fssaiNumber)) {
        res.status(400).json({
          error: { code: 'INVALID_FSSAI', message: 'FSSAI number must be exactly 14 digits.' },
        });
        return;
      }
      fssaiNumber = data.fssaiNumber;
    }

    // Service sample link validation (FR-CAT-07)
    const validatedSamples: Array<{ host: string; originalUrl: string; embedUrl: string; title: string }> = [];
    if (data.type === 'SERVICE') {
      if (data.sampleLinks.length === 0) {
        res.status(400).json({
          error: {
            code: 'SAMPLE_LINK_REQUIRED',
            message: 'Services require at least 1 audio/video sample link from YouTube, Vimeo, SoundCloud, or Instagram.',
          },
        });
        return;
      }
      for (const link of data.sampleLinks) {
        const check = parseAndValidateEmbedUrl(link.url);
        if (!check.ok) {
          res.status(400).json({ error: { code: 'UNSUPPORTED_EMBED_HOST', message: check.reason } });
          return;
        }
        validatedSamples.push({ ...check.value, title: link.title });
      }
    }

    // Validate 1..10 owned images with non-empty alt_text (FR-CAT-02)
    const mediaRes = await pool.query<{ media_id: string; alt_text: string }>(
      "SELECT media_id, alt_text FROM media_assets WHERE owner_id = $1 AND media_id = ANY($2::uuid[]) AND status <> 'REMOVED'",
      [sellerId, data.imageIds],
    );
    if (mediaRes.rows.length !== data.imageIds.length) {
      res.status(400).json({ error: { code: 'INVALID_IMAGES', message: 'One or more selected images are invalid.' } });
      return;
    }
    if (mediaRes.rows.some((m) => !m.alt_text.trim())) {
      res.status(400).json({
        error: { code: 'ALT_TEXT_REQUIRED', message: 'Every listing image must have descriptive alt text.' },
      });
      return;
    }

    let initialStatus: 'DRAFT' | 'ACTIVE' = 'DRAFT';
    if (data.activate) {
      const spRes = await pool.query<{ verification_state: string }>(
        'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
        [sellerId],
      );
      if (spRes.rows[0]?.verification_state !== 'APPROVED') {
        res.status(403).json({
          error: { code: 'NOT_APPROVED', message: 'Only UDID-approved sellers can activate listings.' },
        });
        return;
      }
      const activeRes = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM listings WHERE seller_id = $1 AND status = 'ACTIVE'",
        [sellerId],
      );
      if (Number(activeRes.rows[0]?.count ?? 0) >= MAX_ACTIVE_LISTINGS_PER_SELLER) {
        res.status(400).json({
          error: {
            code: 'MAX_ACTIVE_LISTINGS',
            message: `You have reached the limit of ${MAX_ACTIVE_LISTINGS_PER_SELLER} active listings. Pause or remove an existing listing first.`,
          },
        });
        return;
      }
      initialStatus = 'ACTIVE';
    }

    const listingId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO listings (
         listing_id, seller_id, type, category_id, title, description, tags, status,
         price_mode, price_min, price_max, price_unit,
         moq, lead_time_days, shipping_scope, corporate_bulk_available, customization_available, bulk_capacity_per_month, fssai_number,
         travel_radius_km, online_only, event_types, availability_window, group_size_range, duration_range, sample_links,
         city, state
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,
         $9,$10,$11,$12,
         $13,$14,$15,$16,$17,$18,$19,
         $20,$21,$22,$23,$24,$25,$26::jsonb,
         $27,$28
       )`,
      [
        listingId,
        sellerId,
        data.type,
        data.categoryId,
        data.title,
        data.description,
        data.tags,
        initialStatus,
        data.priceMode,
        data.priceMin ?? null,
        data.priceMax ?? null,
        data.priceUnit ?? null,
        data.type === 'PRODUCT' ? (data.moq ?? null) : null,
        data.type === 'PRODUCT' ? (data.leadTimeDays ?? null) : null,
        data.type === 'PRODUCT' ? (data.shippingScope ?? null) : null,
        data.type === 'PRODUCT' ? data.corporateBulkAvailable : false,
        data.type === 'PRODUCT' ? data.customizationAvailable : false,
        data.type === 'PRODUCT' ? (data.bulkCapacityPerMonth ?? null) : null,
        fssaiNumber,
        data.type === 'SERVICE' ? (data.travelRadiusKm ?? null) : null,
        data.type === 'SERVICE' ? data.onlineOnly : false,
        data.type === 'SERVICE' ? data.eventTypes : [],
        data.type === 'SERVICE' ? (data.availabilityWindow ?? null) : null,
        data.type === 'SERVICE' ? (data.groupSizeRange ?? null) : null,
        data.type === 'SERVICE' ? (data.durationRange ?? null) : null,
        JSON.stringify(validatedSamples),
        data.city,
        data.state,
      ],
    );

    for (let i = 0; i < data.imageIds.length; i++) {
      await pool.query(
        'INSERT INTO listing_images (listing_id, media_id, sort_order) VALUES ($1, $2, $3)',
        [listingId, data.imageIds[i], i],
      );
    }

    await writeAuditLog(pool, {
      actorId: sellerId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'LISTING_CREATED',
      targetType: 'LISTING',
      targetId: listingId,
      afterState: { type: data.type, status: initialStatus, priceMode: data.priceMode },
      requestId: req.requestId ?? null,
    });
    await syncListingInSearchIndex(pool, listingId).catch(() => {});
    await recordInAppActivityNotification(pool, {
      userId: sellerId,
      event: 'LISTING_CREATED',
      message: `New listing added: "${data.title}".`,
      link: '/seller/listings',
      metadata: { listingId, title: data.title },
    });

    res.status(201).json({ listingId, status: initialStatus, priceMode: data.priceMode });
  });

  router.put('/seller/listings/:id', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    const parsed = listingInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Invalid listing update.',
        },
      });
      return;
    }
    const sellerId = req.authUser.userId;
    const existingRes = await pool.query<{
      listing_id: string;
      status: string;
      type: 'PRODUCT' | 'SERVICE';
      price_mode: PriceMode;
      price_min: string | null;
      price_max: string | null;
      price_unit: PriceUnit | null;
      title: string;
      category_id: string;
    }>(
      'SELECT listing_id, status, type, price_mode, price_min, price_max, price_unit, title, category_id FROM listings WHERE listing_id = $1 AND seller_id = $2',
      [id, sellerId],
    );
    const existing = existingRes.rows[0];
    if (!existing || existing.status === 'REMOVED') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Listing not found.' } });
      return;
    }

    const data = parsed.data;
    const nextPriceMode = data.priceMode ?? existing.price_mode;
    const nextMin = data.priceMin !== undefined ? data.priceMin : existing.price_min !== null ? Number(existing.price_min) : null;
    const nextMax = data.priceMax !== undefined ? data.priceMax : existing.price_max !== null ? Number(existing.price_max) : null;
    const nextUnit = data.priceUnit !== undefined ? data.priceUnit : existing.price_unit;

    const priceErr = validatePriceFields(nextPriceMode, nextMin, nextMax, nextUnit);
    if (priceErr) {
      res.status(400).json({ error: { code: 'INVALID_PRICE', message: priceErr } });
      return;
    }

    if (data.fssaiNumber && !/^\d{14}$/.test(data.fssaiNumber)) {
      res.status(400).json({ error: { code: 'INVALID_FSSAI', message: 'FSSAI number must be exactly 14 digits.' } });
      return;
    }

    // Material edits on ACTIVE listing trigger automated screen (FR-CAT-09)
    const materialEdit =
      existing.status === 'ACTIVE' &&
      (data.title !== undefined ||
        data.categoryId !== undefined ||
        data.priceMode !== undefined ||
        data.imageIds !== undefined);
    if (materialEdit) {
      const screenResult = await screener.screenTextFields({
        title: data.title,
        description: data.description,
      });
      if (screenResult.flagged) {
        await pool.query(
          'INSERT INTO listing_pending_edits (listing_id, seller_id, proposed_payload, flag_reasons) VALUES ($1, $2, $3::jsonb, $4)',
          [id, sellerId, JSON.stringify(data), screenResult.reasons],
        );
        await pool.query(
          "INSERT INTO admin_flags (flag_type, target_type, target_id, details) VALUES ('LISTING_EDIT_MODERATION', 'LISTING', $1, $2::jsonb)",
          [id, JSON.stringify({ reasons: screenResult.reasons })],
        );
        await writeAuditLog(pool, {
          actorId: sellerId,
          onBehalfOfId: req.authUser.onBehalfOfId ?? null,
          actorRole: req.authUser.role,
          action: 'LISTING_EDIT_HELD_FOR_MODERATION',
          targetType: 'LISTING',
          targetId: id,
          afterState: { reasons: screenResult.reasons },
          requestId: req.requestId ?? null,
        });
        res.status(202).json({
          pendingModeration: true,
          flagReasons: screenResult.reasons,
          message: 'Your edits are under review. The current active listing remains live.',
        });
        return;
      }
    }

    let validatedSamples: Array<{ host: string; originalUrl: string; embedUrl: string; title: string }> | null = null;
    if (existing.type === 'SERVICE' && data.sampleLinks !== undefined) {
      if (data.sampleLinks.length === 0) {
        res.status(400).json({
          error: {
            code: 'SAMPLE_LINK_REQUIRED',
            message: 'Services require at least 1 audio/video sample link from YouTube, Vimeo, SoundCloud, or Instagram.',
          },
        });
        return;
      }
      validatedSamples = [];
      for (const link of data.sampleLinks) {
        const check = parseAndValidateEmbedUrl(link.url);
        if (!check.ok) {
          res.status(400).json({ error: { code: 'UNSUPPORTED_EMBED_HOST', message: check.reason } });
          return;
        }
        validatedSamples.push({ ...check.value, title: link.title });
      }
    }

    await pool.query(
      `UPDATE listings
       SET title = COALESCE($1, title),
           description = COALESCE($2, description),
           category_id = COALESCE($3, category_id),
           tags = COALESCE($4, tags),
           price_mode = $5,
           price_min = $6,
           price_max = $7,
           price_unit = $8,
           fssai_number = CASE WHEN $9::boolean THEN $10 ELSE fssai_number END,
           city = COALESCE($11, city),
           state = COALESCE($12, state),
           moq = COALESCE($13, moq),
           lead_time_days = COALESCE($14, lead_time_days),
           shipping_scope = COALESCE($15, shipping_scope),
           corporate_bulk_available = COALESCE($16, corporate_bulk_available),
           customization_available = COALESCE($17, customization_available),
           bulk_capacity_per_month = COALESCE($18, bulk_capacity_per_month),
           travel_radius_km = COALESCE($19, travel_radius_km),
           online_only = COALESCE($20, online_only),
           event_types = COALESCE($21, event_types),
           group_size_range = COALESCE($22, group_size_range),
           duration_range = COALESCE($23, duration_range),
           sample_links = COALESCE($24::jsonb, sample_links),
           updated_at = NOW()
       WHERE listing_id = $25 AND seller_id = $26`,
      [
        data.title ?? null,
        data.description ?? null,
        data.categoryId ?? null,
        data.tags ?? null,
        nextPriceMode,
        nextMin,
        nextMax,
        nextUnit,
        data.fssaiNumber !== undefined,
        data.fssaiNumber ?? null,
        data.city ?? null,
        data.state ?? null,
        data.moq !== undefined ? data.moq : null,
        data.leadTimeDays !== undefined ? data.leadTimeDays : null,
        data.shippingScope !== undefined ? data.shippingScope : null,
        data.corporateBulkAvailable !== undefined ? data.corporateBulkAvailable : null,
        data.customizationAvailable !== undefined ? data.customizationAvailable : null,
        data.bulkCapacityPerMonth !== undefined ? data.bulkCapacityPerMonth : null,
        data.travelRadiusKm !== undefined ? data.travelRadiusKm : null,
        data.onlineOnly !== undefined ? data.onlineOnly : null,
        data.eventTypes !== undefined ? data.eventTypes : null,
        data.groupSizeRange !== undefined ? data.groupSizeRange : null,
        data.durationRange !== undefined ? data.durationRange : null,
        validatedSamples ? JSON.stringify(validatedSamples) : null,
        id,
        sellerId,
      ],
    );

    if (data.imageIds && data.imageIds.length > 0) {
      await pool.query('DELETE FROM listing_images WHERE listing_id = $1', [id]);
      for (let i = 0; i < data.imageIds.length; i++) {
        await pool.query('INSERT INTO listing_images (listing_id, media_id, sort_order) VALUES ($1, $2, $3)', [
          id,
          data.imageIds[i],
          i,
        ]);
      }
    }

    await writeAuditLog(pool, {
      actorId: sellerId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'LISTING_UPDATED',
      targetType: 'LISTING',
      targetId: id,
      afterState: { priceMode: nextPriceMode },
      requestId: req.requestId ?? null,
    });
    await syncListingInSearchIndex(pool, id).catch(() => {});
    await recordInAppActivityNotification(pool, {
      userId: sellerId,
      event: 'LISTING_UPDATED',
      message: `Listing updated: "${data.title ?? existing.title}".`,
      link: '/seller/listings',
      metadata: { listingId: id },
    });

    res.json({ listingId: id, updated: true });
  });

  async function transitionListing(req: Request, res: Response, target: 'ACTIVE' | 'PAUSED') {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    const sellerId = req.authUser.userId;

    const lRes = await pool.query<{ status: string; title: string }>(
      'SELECT status, title FROM listings WHERE listing_id = $1 AND seller_id = $2',
      [id, sellerId],
    );
    const current = lRes.rows[0]?.status;
    const listingTitle = lRes.rows[0]?.title ?? 'Listing';
    if (!current || current === 'REMOVED') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Listing not found.' } });
      return;
    }

    const allowed =
      (target === 'ACTIVE' && (current === 'DRAFT' || current === 'PAUSED')) ||
      (target === 'PAUSED' && current === 'ACTIVE');
    if (!allowed) {
      await writeAuditLog(pool, {
        actorId: sellerId,
        actorRole: req.authUser.role,
        action: 'ILLEGAL_LISTING_TRANSITION',
        targetType: 'LISTING',
        targetId: id,
        beforeState: { status: current },
        afterState: { attempted: target },
        requestId: req.requestId ?? null,
      });
      res.status(409).json({
        error: { code: 'ILLEGAL_TRANSITION', message: `Cannot move listing from ${current} to ${target}.` },
      });
      return;
    }

    if (target === 'ACTIVE') {
      const spRes = await pool.query<{ verification_state: string }>(
        'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
        [sellerId],
      );
      if (spRes.rows[0]?.verification_state !== 'APPROVED') {
        res.status(403).json({
          error: { code: 'NOT_APPROVED', message: 'Only UDID-approved sellers can activate listings.' },
        });
        return;
      }
      const activeRes = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM listings WHERE seller_id = $1 AND status = 'ACTIVE'",
        [sellerId],
      );
      if (Number(activeRes.rows[0]?.count ?? 0) >= MAX_ACTIVE_LISTINGS_PER_SELLER) {
        res.status(400).json({
          error: {
            code: 'MAX_ACTIVE_LISTINGS',
            message: `Maximum ${MAX_ACTIVE_LISTINGS_PER_SELLER} active listings reached.`,
          },
        });
        return;
      }
    }

    await pool.query('UPDATE listings SET status = $1, updated_at = NOW() WHERE listing_id = $2', [target, id]);
    await writeAuditLog(pool, {
      actorId: sellerId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: `LISTING_${target}`,
      targetType: 'LISTING',
      targetId: id,
      beforeState: { status: current },
      afterState: { status: target },
      requestId: req.requestId ?? null,
    });
    await syncListingInSearchIndex(pool, id).catch(() => {});
    await recordInAppActivityNotification(pool, {
      userId: sellerId,
      event: `LISTING_${target}`,
      message: `Listing "${listingTitle}" is now ${target === 'ACTIVE' ? 'active' : 'paused'}.`,
      link: '/seller/listings',
      metadata: { listingId: id },
    });
    res.json({ listingId: id, status: target });
  }

  router.post('/seller/listings/:id/activate', (req, res) => transitionListing(req, res, 'ACTIVE'));
  router.post('/seller/listings/:id/resume', (req, res) => transitionListing(req, res, 'ACTIVE'));
  router.post('/seller/listings/:id/pause', (req, res) => transitionListing(req, res, 'PAUSED'));

  router.delete('/seller/listings/:id', async (req: Request, res: Response) => {
    if (!req.authUser || !isSellerUser(req.authUser.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const id = String(req.params.id ?? '');
    const upd = await pool.query<{ status: string; title: string }>(
      "UPDATE listings SET status = 'REMOVED', deleted_at = NOW(), updated_at = NOW() WHERE listing_id = $1 AND seller_id = $2 AND status <> 'REMOVED' RETURNING status, title",
      [id, req.authUser.userId],
    );
    if (upd.rows.length === 0) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Listing not found.' } });
      return;
    }
    await writeAuditLog(pool, {
      actorId: req.authUser.userId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'LISTING_SOFT_DELETED',
      targetType: 'LISTING',
      targetId: id,
      afterState: { status: 'REMOVED', retentionDays: 30 },
      requestId: req.requestId ?? null,
    });
    await syncListingInSearchIndex(pool, id).catch(() => {});
    await recordInAppActivityNotification(pool, {
      userId: req.authUser.userId,
      event: 'LISTING_DELETED',
      message: `Listing removed: "${upd.rows[0]?.title ?? 'Listing'}".`,
      link: '/seller/listings',
      metadata: { listingId: id },
    });
    res.json({ listingId: id, status: 'REMOVED' });
  });

  router.post(
    '/admin/listings/:id/restore',
    requireCapability(pool, 'moderate_reports_listings'),
    requireAdminScope(pool, ['MODERATOR', 'SUPER_ADMIN']),
    async (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const upd = await pool.query(
        `UPDATE listings
         SET status = 'PAUSED', deleted_at = NULL, updated_at = NOW()
         WHERE listing_id = $1 AND status = 'REMOVED' AND deleted_at > NOW() - INTERVAL '30 days'
         RETURNING listing_id`,
        [id],
      );
      if (upd.rows.length === 0) {
        res.status(404).json({
          error: { code: 'NOT_RESTORABLE', message: 'Listing not found or 30-day retention period has expired.' },
        });
        return;
      }
      await writeAuditLog(pool, {
        actorId: req.authUser!.userId,
        actorRole: req.authUser!.role,
        action: 'LISTING_RESTORED',
        targetType: 'LISTING',
        targetId: id,
        afterState: { status: 'PAUSED' },
        requestId: req.requestId ?? null,
      });
      res.json({ listingId: id, status: 'PAUSED' });
    },
  );

  router.get('/listings/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    const lRes = await pool.query<
      Omit<RawListingRow, 'images'> & { verification_state: string }
    >(
      `SELECT l.listing_id, l.seller_id, u.display_name AS seller_name, sp.slug AS seller_slug,
              sp.verification_state, l.type, l.category_id, c.name_en AS category_name_en,
              c.name_hi AS category_name_hi, l.title, l.description, l.tags, l.status,
              l.price_mode, l.price_min, l.price_max, l.price_unit, l.moq, l.lead_time_days,
              l.shipping_scope, l.corporate_bulk_available, l.customization_available,
              l.bulk_capacity_per_month, l.fssai_number, l.travel_radius_km, l.online_only,
              l.event_types, l.availability_window, l.group_size_range, l.duration_range,
              l.sample_links, l.city, l.state
       FROM listings l
       JOIN seller_profiles sp ON sp.seller_id = l.seller_id
       JOIN users u ON u.user_id = l.seller_id
       JOIN categories c ON c.category_id = l.category_id
       WHERE l.listing_id = $1 AND u.account_status = 'ACTIVE'`,
      [id],
    );
    const row = lRes.rows[0];
    if (!row || row.status === 'REMOVED') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Listing not found.' } });
      return;
    }

    const viewer = resolveViewerRole(req.authUser, row.seller_id);
    const isVisible = row.status === 'ACTIVE' && row.verification_state === 'APPROVED';
    if (!isVisible && viewer !== 'SELLER_OWNER' && viewer !== 'ADMIN') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Listing not found.' } });
      return;
    }

    const imgRes = await pool.query<{ media_id: string; alt_text: string }>(
      `SELECT m.media_id, m.alt_text
       FROM listing_images li
       JOIN media_assets m ON m.media_id = li.media_id
       WHERE li.listing_id = $1 AND m.status <> 'REMOVED'
       ORDER BY li.sort_order ASC`,
      [id],
    );

    const dto = toPublicListingDto(
      {
        ...row,
        images: imgRes.rows.map((img) => ({
          mediaId: img.media_id,
          url: `/api/media/${img.media_id}`,
          altText: img.alt_text,
        })),
      },
      viewer,
    );

    res.json(dto);
  });

  return router;
}
