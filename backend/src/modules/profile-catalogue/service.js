import {
  ALLOWED_EMBED_HOSTS,
  ALLOWED_PUBLIC_IMAGE_MIME_TYPES,
  AVAILABILITY_STATUS,
  DISCLAIMERS,
  LIMITS,
  LISTING_STATUS,
  LISTING_TYPES,
  MEDIA_KINDS,
  PATTERNS,
  PRICE_MODES,
  PRICE_UNITS,
  USER_ROLES,
  VERIFICATION_STATES,
  VERIFIED_BADGE_TEXT,
} from '@divyang/shared';
import { newId } from '../../common/uuid.js';
import { AppError } from '../identity-consent/service.js';

const PRICE_UNIT_LABELS = Object.freeze({
  [PRICE_UNITS.PER_PIECE]: 'per piece',
  [PRICE_UNITS.PER_KG]: 'per kg',
  [PRICE_UNITS.PER_HOUR]: 'per hour',
  [PRICE_UNITS.PER_EVENT]: 'per event',
});

function isoTimestamp(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function failTx(statusCode, error, message) {
  return { __appError: new AppError(statusCode, error, message) };
}

function mediaUrl(mediaId) {
  return `/api/v1/catalogue/media/${mediaId}`;
}

export function toMediaAssetDto(row) {
  if (!row) return null;
  return {
    mediaId: row.media_id,
    kind: row.kind,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    altText: row.alt_text,
    sortOrder: Number(row.link_sort_order ?? row.sort_order ?? 0),
    url: mediaUrl(row.media_id),
    createdAt: isoTimestamp(row.created_at),
  };
}

function formatInr(value) {
  return Number(value).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  });
}

function formatPriceDisplay(row) {
  if (row.price_mode === PRICE_MODES.PUBLIC_FIXED && row.price_min !== null) {
    const unit = PRICE_UNIT_LABELS[row.price_unit] || '';
    return `₹${formatInr(row.price_min)}${unit ? ` ${unit}` : ''}`;
  }
  if (
    row.price_mode === PRICE_MODES.STARTING_FROM_RANGE &&
    row.price_min !== null &&
    row.price_max !== null
  ) {
    const unit = PRICE_UNIT_LABELS[row.price_unit] || '';
    return `Starting from ₹${formatInr(row.price_min)} – ₹${formatInr(row.price_max)}${unit ? ` ${unit}` : ''}`;
  }
  return 'Price on Request';
}

function formatFssaiDisplayLabel(row) {
  if (row.type !== LISTING_TYPES.PRODUCT || row.category_slug !== 'food-products') {
    return null;
  }
  if (row.fssai_number) {
    return 'Seller-declared FSSAI no.';
  }
  return 'FSSAI number not provided';
}

function baseListingFields(row, images = []) {
  const isApproved = row.seller_verification_state === VERIFICATION_STATES.APPROVED;
  return {
    listingId: row.listing_id,
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    sellerVerificationState: row.seller_verification_state,
    verifiedBadgeText: isApproved ? VERIFIED_BADGE_TEXT : null,
    type: row.type,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryNameEn: row.category_name_en,
    categoryNameHi: row.category_name_hi,
    title: row.title,
    description: row.description,
    tags: Array.isArray(row.tags) ? row.tags : [],
    status: row.status,
    priceMode: row.price_mode,
    priceDisplay: formatPriceDisplay(row),
    moq: row.moq !== null && row.moq !== undefined ? Number(row.moq) : null,
    leadTimeDays:
      row.lead_time_days !== null && row.lead_time_days !== undefined
        ? Number(row.lead_time_days)
        : null,
    shippingScope: row.shipping_scope || null,
    corporateBulkAvailable: Boolean(row.corporate_bulk_available),
    customizationAvailable: Boolean(row.customization_available),
    bulkCapacityPerMonth:
      row.bulk_capacity_per_month !== null && row.bulk_capacity_per_month !== undefined
        ? Number(row.bulk_capacity_per_month)
        : null,
    fssaiNumber: row.fssai_number || null,
    fssaiDisplayLabel: formatFssaiDisplayLabel(row),
    travelRadiusKm:
      row.travel_radius_km !== null && row.travel_radius_km !== undefined
        ? Number(row.travel_radius_km)
        : null,
    onlineOnly: Boolean(row.online_only),
    eventTypes: Array.isArray(row.event_types) ? row.event_types : [],
    availabilityWindow: row.availability_window || null,
    groupSizeRange: row.group_size_range || null,
    performanceDurationRange: row.performance_duration_range || null,
    sampleLinks: Array.isArray(row.sample_links) ? row.sample_links : [],
    city: row.city || null,
    state: row.state || null,
    images: images.map(toMediaAssetDto),
    disclaimer: DISCLAIMERS.NON_TRANSACTIONAL,
    createdAt: isoTimestamp(row.created_at),
    updatedAt: isoTimestamp(row.updated_at),
  };
}

/**
 * Public/Buyer DTO projection (ADR-003, FR-PRIV-03).
 * Never emits priceMin, priceMax, or priceUnit when priceMode === 'MASKED'.
 */
export function toPublicListingDto(row, images = []) {
  const dto = baseListingFields(row, images);
  if (row.price_mode !== PRICE_MODES.MASKED) {
    if (row.price_min !== null && row.price_min !== undefined) {
      dto.priceMin = Number(row.price_min);
    }
    if (row.price_max !== null && row.price_max !== undefined) {
      dto.priceMax = Number(row.price_max);
    }
    if (row.price_unit) {
      dto.priceUnit = row.price_unit;
    }
  }
  return dto;
}

/**
 * Seller-owner DTO projection. Also never sends stored numeric price values when MASKED (FR-PRIV-03).
 */
export function toSellerListingDto(row, images = []) {
  const dto = baseListingFields(row, images);
  if (row.price_mode === PRICE_MODES.MASKED) {
    dto.priceMin = null;
    dto.priceMax = null;
    dto.priceUnit = null;
  } else {
    dto.priceMin =
      row.price_min !== null && row.price_min !== undefined ? Number(row.price_min) : null;
    dto.priceMax =
      row.price_max !== null && row.price_max !== undefined ? Number(row.price_max) : null;
    dto.priceUnit = row.price_unit || null;
  }
  return dto;
}

function isProfilePublished(seller, activeListingCount, galleryCount) {
  return (
    seller.verification_state === VERIFICATION_STATES.APPROVED &&
    (activeListingCount >= 1 || galleryCount >= LIMITS.PROFILE_PORTFOLIO_PUBLISH_MIN)
  );
}

function normalizeTags(rawTags, maxCount, fieldName) {
  if (rawTags === undefined) return undefined;
  const seen = new Set();
  const out = [];
  for (const tag of rawTags) {
    const clean = String(tag || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  if (out.length > maxCount) {
    throw new AppError(400, 'TOO_MANY_TAGS', `${fieldName} cannot exceed ${maxCount} tags.`);
  }
  return out;
}

function validateSampleLinks(rawLinks) {
  if (rawLinks === undefined) return undefined;
  if (rawLinks.length > LIMITS.SAMPLE_LINKS_MAX) {
    throw new AppError(
      400,
      'TOO_MANY_SAMPLE_LINKS',
      `At most ${LIMITS.SAMPLE_LINKS_MAX} sample links are permitted.`,
    );
  }
  const normalized = [];
  for (const item of rawLinks) {
    let parsed;
    try {
      parsed = new URL(String(item.url || '').trim());
    } catch {
      throw new AppError(400, 'INVALID_SAMPLE_URL', 'Sample link must be a valid URL.');
    }
    if (parsed.protocol !== 'https:') {
      throw new AppError(400, 'INVALID_SAMPLE_URL', 'Sample links must use https:// URLs.');
    }
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_EMBED_HOSTS.includes(host)) {
      throw new AppError(
        400,
        'EMBED_HOST_NOT_ALLOWED',
        `Sample links must be hosted on an allow-listed provider (${ALLOWED_EMBED_HOSTS.join(', ')}).`,
      );
    }
    normalized.push({
      url: parsed.toString(),
      title: item.title ? String(item.title).trim() : null,
    });
  }
  return normalized;
}

function validatePricing({ priceMode, priceMin, priceMax, priceUnit }) {
  const mode = priceMode || PRICE_MODES.MASKED;
  if (mode === PRICE_MODES.MASKED) {
    return {
      price_mode: PRICE_MODES.MASKED,
      price_min: null,
      price_max: null,
      price_unit: null,
    };
  }
  if (!priceUnit || !Object.values(PRICE_UNITS).includes(priceUnit)) {
    throw new AppError(
      400,
      'PRICE_UNIT_REQUIRED',
      'A price unit is required for visible price modes.',
    );
  }
  const min = Number(priceMin);
  if (!Number.isFinite(min) || min < LIMITS.PRICE_MIN_INR || min > LIMITS.PRICE_MAX_INR) {
    throw new AppError(
      400,
      'INVALID_PRICE',
      `Price must be between ₹${LIMITS.PRICE_MIN_INR} and ₹${LIMITS.PRICE_MAX_INR}.`,
    );
  }
  if (mode === PRICE_MODES.PUBLIC_FIXED) {
    return {
      price_mode: PRICE_MODES.PUBLIC_FIXED,
      price_min: Number(min.toFixed(2)),
      price_max: null,
      price_unit: priceUnit,
    };
  }
  const max = Number(priceMax);
  if (
    !Number.isFinite(max) ||
    max < LIMITS.PRICE_MIN_INR ||
    max > LIMITS.PRICE_MAX_INR ||
    max <= min
  ) {
    throw new AppError(
      400,
      'INVALID_PRICE_RANGE',
      'Range pricing requires Y > X within valid INR bounds (FR-PRIV-02).',
    );
  }
  return {
    price_mode: PRICE_MODES.STARTING_FROM_RANGE,
    price_min: Number(min.toFixed(2)),
    price_max: Number(max.toFixed(2)),
    price_unit: priceUnit,
  };
}

function buildSearchText(listingRow, categoryRow) {
  return [
    listingRow.title,
    listingRow.description,
    categoryRow.name_en,
    categoryRow.name_hi,
    ...(Array.isArray(listingRow.tags) ? listingRow.tags : []),
    listingRow.city || '',
    listingRow.state || '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function createProfileCatalogueService({
  repo,
  auditLogger,
  storageProvider,
  malwareScanner = null,
}) {
  async function runTx(fn) {
    const out = await repo.transaction(fn);
    if (out && out.__appError) {
      throw out.__appError;
    }
    return out;
  }

  async function buildSellerProfileDto(trxOrDb, seller, { includeListings = false } = {}) {
    const [coverRow, photoRow, galleryRows, activeListingCount, listingRows] = await Promise.all([
      seller.cover_image_id ? repo.findMediaById(trxOrDb, seller.cover_image_id) : null,
      seller.photo_id ? repo.findMediaById(trxOrDb, seller.photo_id) : null,
      repo.listSellerGallery(trxOrDb, seller.seller_id),
      repo.countActiveListingsForSeller(trxOrDb, seller.seller_id),
      includeListings
        ? repo.listSellerListings(trxOrDb, seller.seller_id, { publicOnly: true })
        : [],
    ]);

    const published = isProfilePublished(seller, activeListingCount, galleryRows.length);
    const isApproved = seller.verification_state === VERIFICATION_STATES.APPROVED;

    const base = {
      sellerId: seller.seller_id,
      slug: seller.slug || null,
      displayName: seller.display_name,
      headline: seller.headline || null,
      bio: seller.bio || null,
      specializationTags: Array.isArray(seller.specialization_tags)
        ? seller.specialization_tags
        : [],
      city: seller.city || seller.user_city || null,
      state: seller.state || seller.user_state || null,
      yearsExperience:
        seller.years_experience !== null && seller.years_experience !== undefined
          ? Number(seller.years_experience)
          : null,
      availabilityStatus: seller.availability_status || AVAILABILITY_STATUS.AVAILABLE,
      verificationState: seller.verification_state,
      verifiedBadgeText: isApproved ? VERIFIED_BADGE_TEXT : null,
      coverImage: toMediaAssetDto(coverRow),
      photo: toMediaAssetDto(photoRow),
      gallery: galleryRows.map(toMediaAssetDto),
    };

    if (!includeListings) {
      return {
        ...base,
        activeListingCount,
        published,
        publishedAt: isoTimestamp(seller.published_at),
      };
    }

    const listingIds = listingRows.map((l) => l.listing_id);
    const imageRows = await repo.listImagesForListings(trxOrDb, listingIds);
    const imagesByListing = new Map();
    for (const img of imageRows) {
      const list = imagesByListing.get(img.listing_id) || [];
      list.push(img);
      imagesByListing.set(img.listing_id, list);
    }

    return {
      ...base,
      listings: listingRows.map((row) =>
        toPublicListingDto(row, imagesByListing.get(row.listing_id) || []),
      ),
      disclaimer: DISCLAIMERS.NON_TRANSACTIONAL,
    };
  }

  async function syncPublishedTimestamp(trx, sellerId) {
    const seller = await repo.findSellerWithUser(trx, sellerId);
    if (!seller) return null;
    const [activeListingCount, galleryRows] = await Promise.all([
      repo.countActiveListingsForSeller(trx, sellerId),
      repo.listSellerGallery(trx, sellerId),
    ]);
    const published = isProfilePublished(seller, activeListingCount, galleryRows.length);
    if (published && !seller.published_at) {
      return repo.updateSellerProfile(trx, sellerId, { published_at: trx.fn.now() });
    }
    if (!published && seller.published_at) {
      return repo.updateSellerProfile(trx, sellerId, { published_at: null });
    }
    return seller;
  }

  function validateActivationReadiness(listingRow, categoryRow, imageCount) {
    if (imageCount < LIMITS.LISTING_IMAGES_MIN || imageCount > LIMITS.LISTING_IMAGES_MAX) {
      throw new AppError(
        400,
        'LISTING_IMAGES_REQUIRED',
        `Active listings require between ${LIMITS.LISTING_IMAGES_MIN} and ${LIMITS.LISTING_IMAGES_MAX} images with alt text (FR-CAT-02).`,
      );
    }
    if (listingRow.type === LISTING_TYPES.SERVICE) {
      const links = Array.isArray(listingRow.sample_links) ? listingRow.sample_links : [];
      if (links.length < 1) {
        throw new AppError(
          400,
          'SAMPLE_LINK_REQUIRED',
          'Active service listings require at least 1 allow-listed portfolio/performance sample link (FR-CAT-07).',
        );
      }
      if (
        !listingRow.online_only &&
        (listingRow.travel_radius_km === null || listingRow.travel_radius_km === undefined)
      ) {
        throw new AppError(
          400,
          'TRAVEL_SCOPE_REQUIRED',
          'Service listings must specify either onlineOnly=true or a travel radius in km (FR-CAT-04).',
        );
      }
    }
    if (
      listingRow.fssai_number &&
      (listingRow.type !== LISTING_TYPES.PRODUCT || categoryRow.slug !== 'food-products')
    ) {
      throw new AppError(
        400,
        'FSSAI_NOT_APPLICABLE',
        'FSSAI number is only supported on Food Products listings (FR-CAT-05).',
      );
    }
  }

  return {
    async listCategories(type = null) {
      const rows = await repo.listActiveCategories(type);
      return {
        categories: rows.map((row) => ({
          categoryId: row.category_id,
          type: row.type,
          slug: row.slug,
          nameEn: row.name_en,
          nameHi: row.name_hi,
        })),
      };
    },

    async uploadMedia(authUser, { kind, altText, fileBuffer, mimeType }, meta) {
      const resolvedKind = kind || MEDIA_KINDS.LISTING_IMAGE;
      if (!Object.values(MEDIA_KINDS).includes(resolvedKind)) {
        throw new AppError(400, 'INVALID_MEDIA_KIND', 'Unsupported media kind.');
      }

      if (!ALLOWED_PUBLIC_IMAGE_MIME_TYPES.includes(mimeType)) {
        throw new AppError(
          400,
          'MEDIA_TYPE_NOT_ALLOWED',
          'Only JPG, PNG, and WebP images are supported. Video and audio files cannot be uploaded (IF-MED-01).',
        );
      }

      if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
        throw new AppError(400, 'FILE_REQUIRED', 'An image file is required.');
      }

      if (fileBuffer.length > LIMITS.PUBLIC_IMAGE_MAX_BYTES) {
        throw new AppError(
          400,
          'FILE_TOO_LARGE',
          `Image must be ${Math.floor(LIMITS.PUBLIC_IMAGE_MAX_BYTES / (1024 * 1024))} MB or smaller.`,
        );
      }

      const cleanAlt = String(altText || '').trim();
      if (!cleanAlt || cleanAlt.length > LIMITS.ALT_TEXT_MAX) {
        throw new AppError(
          400,
          'ALT_TEXT_REQUIRED',
          `Image alt text is required (1 to ${LIMITS.ALT_TEXT_MAX} characters) for accessibility (FR-PROF-03, FR-CAT-02).`,
        );
      }

      if (malwareScanner) {
        const scan = await malwareScanner.scanBuffer({ buffer: fileBuffer, mimeType });
        if (!scan.clean) {
          throw new AppError(400, 'UPLOAD_REJECTED', 'Uploaded image failed security check.');
        }
      }

      return runTx(async (trx) => {
        const seller = await repo.findSellerWithUser(trx, authUser.userId);
        if (!seller) {
          return failTx(404, 'SELLER_NOT_FOUND', 'Seller profile not found.');
        }

        if (resolvedKind === MEDIA_KINDS.PROFILE_GALLERY) {
          const existingCount = await repo.countActiveMediaByOwnerKind(
            trx,
            authUser.userId,
            MEDIA_KINDS.PROFILE_GALLERY,
          );
          if (existingCount >= LIMITS.GALLERY_IMAGES_MAX) {
            return failTx(
              400,
              'GALLERY_LIMIT_REACHED',
              `Portfolio gallery cannot exceed ${LIMITS.GALLERY_IMAGES_MAX} images (FR-PROF-03).`,
            );
          }
        }

        const { objectKey } = await storageProvider.savePublicImage({
          buffer: fileBuffer,
          mimeType,
        });

        const mediaId = newId();
        const mediaRow = await repo.insertMediaAsset(trx, {
          media_id: mediaId,
          owner_id: authUser.userId,
          kind: resolvedKind,
          object_key: objectKey,
          mime_type: mimeType,
          size_bytes: fileBuffer.length,
          alt_text: cleanAlt,
          status: 'ACTIVE',
          sort_order: 0,
        });

        if (resolvedKind === MEDIA_KINDS.PROFILE_COVER) {
          await repo.updateSellerProfile(trx, authUser.userId, { cover_image_id: mediaId });
        } else if (resolvedKind === MEDIA_KINDS.PROFILE_PHOTO) {
          await repo.updateSellerProfile(trx, authUser.userId, { photo_id: mediaId });
        } else if (resolvedKind === MEDIA_KINDS.PROFILE_GALLERY) {
          await syncPublishedTimestamp(trx, authUser.userId);
        }

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'MEDIA_UPLOADED',
          targetType: 'MEDIA_ASSET',
          targetId: mediaId,
          afterState: {
            kind: resolvedKind,
            mimeType,
            sizeBytes: fileBuffer.length,
          },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        return { media: toMediaAssetDto(mediaRow) };
      });
    },

    async deleteMedia(authUser, mediaId, meta) {
      return runTx(async (trx) => {
        const existing = await repo.findMediaById(trx, mediaId);
        if (!existing) {
          return failTx(404, 'MEDIA_NOT_FOUND', 'Media asset not found.');
        }
        if (existing.owner_id !== authUser.userId && authUser.role !== USER_ROLES.ADMIN) {
          await auditLogger.log(trx, {
            actorId: authUser.userId,
            actorRole: authUser.role,
            action: 'AUTHZ_FORBIDDEN',
            targetType: 'MEDIA_ASSET',
            targetId: mediaId,
            ipAddress: meta.ip,
            requestId: meta.requestId,
            userAgent: meta.userAgent,
          });
          return failTx(403, 'FORBIDDEN', 'You can only remove your own media.');
        }

        await repo.softDeleteMediaAsset(trx, mediaId, existing.owner_id);
        await syncPublishedTimestamp(trx, existing.owner_id);

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'MEDIA_REMOVED',
          targetType: 'MEDIA_ASSET',
          targetId: mediaId,
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        return { deleted: true, mediaId };
      });
    },

    async readPublicMedia(mediaId) {
      const row = await repo.findMediaById(repo.rawDb || undefined, mediaId);
      if (!row) {
        throw new AppError(404, 'MEDIA_NOT_FOUND', 'Image not found.');
      }
      const buffer = await storageProvider.readPublicImage(row.object_key);
      return {
        buffer,
        mimeType: row.mime_type,
      };
    },

    async getMyProfile(authUser) {
      return runTx(async (trx) => {
        const seller = await repo.findSellerWithUser(trx, authUser.userId);
        if (!seller) {
          return failTx(404, 'SELLER_NOT_FOUND', 'Seller profile not found.');
        }
        return {
          profile: await buildSellerProfileDto(trx, seller, { includeListings: false }),
        };
      });
    },

    async updateMyProfile(authUser, input, meta) {
      const specializationTags = normalizeTags(
        input.specializationTags,
        LIMITS.SPECIALIZATION_TAGS_MAX,
        'specializationTags',
      );

      let cleanSlug = input.slug;
      if (cleanSlug !== undefined && cleanSlug !== null) {
        cleanSlug = String(cleanSlug).trim().toLowerCase();
        if (cleanSlug === '') {
          cleanSlug = null;
        } else if (!PATTERNS.SLUG.test(cleanSlug)) {
          throw new AppError(
            400,
            'INVALID_SLUG',
            'Profile slug must use lowercase letters, numbers, and hyphens only.',
          );
        }
      }

      return runTx(async (trx) => {
        const seller = await repo.findSellerWithUser(trx, authUser.userId);
        if (!seller) {
          return failTx(404, 'SELLER_NOT_FOUND', 'Seller profile not found.');
        }

        if (cleanSlug) {
          const conflict = await repo.findSellerBySlug(trx, cleanSlug, authUser.userId);
          if (conflict) {
            return failTx(409, 'SLUG_TAKEN', 'This profile slug is already in use.');
          }
        }

        for (const mediaIdField of ['coverImageId', 'photoId']) {
          const mid = input[mediaIdField];
          if (mid) {
            const media = await repo.findMediaById(trx, mid);
            if (!media || media.owner_id !== authUser.userId) {
              return failTx(
                400,
                'INVALID_MEDIA_REF',
                `${mediaIdField} must reference your own active image.`,
              );
            }
          }
        }

        const sellerPatch = {};
        if (input.slug !== undefined) sellerPatch.slug = cleanSlug;
        if (input.headline !== undefined)
          sellerPatch.headline = input.headline ? input.headline.trim() : null;
        if (input.bio !== undefined) sellerPatch.bio = input.bio ? input.bio.trim() : null;
        if (specializationTags !== undefined) sellerPatch.specialization_tags = specializationTags;
        if (input.city !== undefined) sellerPatch.city = input.city ? input.city.trim() : null;
        if (input.state !== undefined) sellerPatch.state = input.state ? input.state.trim() : null;
        if (input.yearsExperience !== undefined)
          sellerPatch.years_experience = input.yearsExperience;
        if (input.availabilityStatus !== undefined) {
          sellerPatch.availability_status = input.availabilityStatus;
        }
        if (input.coverImageId !== undefined) sellerPatch.cover_image_id = input.coverImageId;
        if (input.photoId !== undefined) sellerPatch.photo_id = input.photoId;

        if (Object.keys(sellerPatch).length > 0) {
          await repo.updateSellerProfile(trx, authUser.userId, sellerPatch);
        }

        const userPatch = {};
        if (input.displayName !== undefined) {
          userPatch.display_name = input.displayName.trim();
        }
        if (input.city !== undefined) userPatch.city = input.city ? input.city.trim() : null;
        if (input.state !== undefined) userPatch.state = input.state ? input.state.trim() : null;
        await repo.updateUserDisplayAndLocation(trx, authUser.userId, userPatch);

        await syncPublishedTimestamp(trx, authUser.userId);

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'SELLER_PROFILE_UPDATED',
          targetType: 'SELLER_PROFILE',
          targetId: authUser.userId,
          beforeState: {
            availabilityStatus: seller.availability_status,
            slug: seller.slug,
          },
          afterState: {
            availabilityStatus: input.availabilityStatus ?? seller.availability_status,
            slug: cleanSlug !== undefined ? cleanSlug : seller.slug,
          },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const updatedSeller = await repo.findSellerWithUser(trx, authUser.userId);
        return {
          profile: await buildSellerProfileDto(trx, updatedSeller, { includeListings: false }),
        };
      });
    },

    async getPublicProfile(authUser, sellerId) {
      return runTx(async (trx) => {
        const seller = await repo.findSellerWithUser(trx, sellerId);
        if (!seller || seller.account_status !== 'ACTIVE') {
          return failTx(404, 'PROFILE_NOT_FOUND', 'Seller profile not found.');
        }

        const isOwner = authUser?.userId === sellerId;
        const isAdmin = authUser?.role === USER_ROLES.ADMIN;

        if (!isOwner && !isAdmin) {
          const [activeListingCount, galleryRows] = await Promise.all([
            repo.countActiveListingsForSeller(trx, sellerId),
            repo.listSellerGallery(trx, sellerId),
          ]);
          if (!isProfilePublished(seller, activeListingCount, galleryRows.length)) {
            return failTx(404, 'PROFILE_NOT_FOUND', 'Seller profile is not published.');
          }
        }

        return {
          profile: await buildSellerProfileDto(trx, seller, { includeListings: true }),
        };
      });
    },

    async listMyListings(authUser) {
      return runTx(async (trx) => {
        const rows = await repo.listSellerListings(trx, authUser.userId, { publicOnly: false });
        const imageRows = await repo.listImagesForListings(
          trx,
          rows.map((r) => r.listing_id),
        );
        const map = new Map();
        for (const img of imageRows) {
          const arr = map.get(img.listing_id) || [];
          arr.push(img);
          map.set(img.listing_id, arr);
        }
        return {
          listings: rows.map((row) => toSellerListingDto(row, map.get(row.listing_id) || [])),
        };
      });
    },

    async createListing(authUser, input, meta) {
      const tags = normalizeTags(input.tags || [], LIMITS.LISTING_TAGS_MAX, 'tags');
      const sampleLinks = validateSampleLinks(input.sampleLinks || []);
      const pricing = validatePricing({
        priceMode: input.priceMode,
        priceMin: input.priceMin,
        priceMax: input.priceMax,
        priceUnit: input.priceUnit,
      });

      return runTx(async (trx) => {
        const seller = await repo.findSellerWithUser(trx, authUser.userId);
        if (!seller) {
          return failTx(404, 'SELLER_NOT_FOUND', 'Seller profile not found.');
        }

        const category = await repo.findCategoryById(trx, input.categoryId);
        if (!category || category.type !== input.type) {
          return failTx(
            400,
            'INVALID_CATEGORY',
            'Category does not exist or does not match listing type.',
          );
        }

        const cleanFssai = input.fssaiNumber ? String(input.fssaiNumber).trim() : null;
        if (cleanFssai) {
          if (input.type !== LISTING_TYPES.PRODUCT || category.slug !== 'food-products') {
            return failTx(
              400,
              'FSSAI_NOT_APPLICABLE',
              'FSSAI number is only allowed on Food Products listings (FR-CAT-05).',
            );
          }
          if (!PATTERNS.FSSAI_14.test(cleanFssai)) {
            return failTx(
              400,
              'INVALID_FSSAI',
              'FSSAI registration number must be exactly 14 digits (FR-CAT-05).',
            );
          }
        }

        const imageIds = [...new Set(input.imageIds || [])];
        if (imageIds.length > LIMITS.LISTING_IMAGES_MAX) {
          return failTx(
            400,
            'TOO_MANY_IMAGES',
            `Listings support at most ${LIMITS.LISTING_IMAGES_MAX} images.`,
          );
        }
        if (imageIds.length > 0) {
          const ownedImages = await repo.findMediaByIdsForOwner(trx, authUser.userId, imageIds);
          if (ownedImages.length !== imageIds.length) {
            return failTx(400, 'INVALID_MEDIA_REF', 'All listing images must belong to you.');
          }
        }

        let targetStatus = LISTING_STATUS.DRAFT;
        if (input.activate) {
          if (seller.verification_state !== VERIFICATION_STATES.APPROVED) {
            await auditLogger.log(trx, {
              actorId: authUser.userId,
              actorRole: authUser.role,
              action: 'LISTING_ACTIVATION_DENIED',
              targetType: 'LISTING',
              afterState: { verificationState: seller.verification_state },
              ipAddress: meta.ip,
              requestId: meta.requestId,
              userAgent: meta.userAgent,
            });
            return failTx(
              403,
              'SELLER_NOT_APPROVED',
              'Only UDID-approved sellers can publish active listings (FR-CAT-01).',
            );
          }
          targetStatus = LISTING_STATUS.ACTIVE;
        }

        const listingId = newId();
        const rowPayload = {
          listing_id: listingId,
          seller_id: authUser.userId,
          type: input.type,
          category_id: category.category_id,
          title: input.title.trim(),
          description: input.description.trim(),
          tags,
          status: targetStatus,
          ...pricing,
          moq: input.moq ?? null,
          lead_time_days: input.leadTimeDays ?? null,
          shipping_scope: input.shippingScope || null,
          corporate_bulk_available: Boolean(input.corporateBulkAvailable),
          customization_available: Boolean(input.customizationAvailable),
          bulk_capacity_per_month: input.bulkCapacityPerMonth ?? null,
          fssai_number: cleanFssai,
          travel_radius_km: input.travelRadiusKm ?? null,
          online_only: Boolean(input.onlineOnly),
          event_types: input.eventTypes || [],
          availability_window: input.availabilityWindow ? input.availabilityWindow.trim() : null,
          group_size_range: input.groupSizeRange ? input.groupSizeRange.trim() : null,
          performance_duration_range: input.performanceDurationRange
            ? input.performanceDurationRange.trim()
            : null,
          sample_links: JSON.stringify(sampleLinks),
          city:
            input.city !== undefined
              ? input.city?.trim() || null
              : seller.city || seller.user_city || null,
          state:
            input.state !== undefined
              ? input.state?.trim() || null
              : seller.state || seller.user_state || null,
        };

        if (targetStatus === LISTING_STATUS.ACTIVE) {
          validateActivationReadiness(
            { ...rowPayload, sample_links: sampleLinks },
            category,
            imageIds.length,
          );
        }

        await repo.insertListing(trx, rowPayload);
        await repo.replaceListingImages(trx, listingId, imageIds);
        await repo.updateListingSearchVector(trx, listingId, buildSearchText(rowPayload, category));
        await syncPublishedTimestamp(trx, authUser.userId);

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'LISTING_CREATED',
          targetType: 'LISTING',
          targetId: listingId,
          afterState: {
            type: input.type,
            status: targetStatus,
            priceMode: pricing.price_mode,
          },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const fullRow = await repo.findListingRowById(trx, listingId);
        const images = await repo.listImagesForListings(trx, [listingId]);
        return {
          listing: toSellerListingDto(fullRow, images),
        };
      });
    },

    async updateListing(authUser, listingId, input, meta) {
      return runTx(async (trx) => {
        const existing = await repo.findListingRowById(trx, listingId);
        if (!existing) {
          return failTx(404, 'LISTING_NOT_FOUND', 'Listing not found.');
        }
        if (existing.seller_id !== authUser.userId) {
          await auditLogger.log(trx, {
            actorId: authUser.userId,
            actorRole: authUser.role,
            action: 'AUTHZ_FORBIDDEN',
            targetType: 'LISTING',
            targetId: listingId,
            ipAddress: meta.ip,
            requestId: meta.requestId,
            userAgent: meta.userAgent,
          });
          return failTx(403, 'FORBIDDEN', 'You can only edit your own listings.');
        }

        const seller = await repo.findSellerWithUser(trx, authUser.userId);
        if (
          seller.verification_state !== VERIFICATION_STATES.APPROVED &&
          existing.status !== LISTING_STATUS.DRAFT
        ) {
          return failTx(
            403,
            'FORBIDDEN',
            'Only draft listings may be modified before seller verification is approved.',
          );
        }

        const nextType = input.type || existing.type;
        const nextCategoryId = input.categoryId || existing.category_id;
        const category = await repo.findCategoryById(trx, nextCategoryId);
        if (!category || category.type !== nextType) {
          return failTx(
            400,
            'INVALID_CATEGORY',
            'Category does not exist or does not match listing type.',
          );
        }

        const patch = {
          type: nextType,
          category_id: nextCategoryId,
        };
        if (input.title !== undefined) patch.title = input.title.trim();
        if (input.description !== undefined) patch.description = input.description.trim();
        if (input.tags !== undefined) {
          patch.tags = normalizeTags(input.tags, LIMITS.LISTING_TAGS_MAX, 'tags');
        }
        if (
          input.priceMode !== undefined ||
          input.priceMin !== undefined ||
          input.priceMax !== undefined ||
          input.priceUnit !== undefined
        ) {
          const pricing = validatePricing({
            priceMode: input.priceMode ?? existing.price_mode,
            priceMin: input.priceMin !== undefined ? input.priceMin : existing.price_min,
            priceMax: input.priceMax !== undefined ? input.priceMax : existing.price_max,
            priceUnit: input.priceUnit !== undefined ? input.priceUnit : existing.price_unit,
          });
          Object.assign(patch, pricing);
        }

        if (input.moq !== undefined) patch.moq = input.moq;
        if (input.leadTimeDays !== undefined) patch.lead_time_days = input.leadTimeDays;
        if (input.shippingScope !== undefined) patch.shipping_scope = input.shippingScope;
        if (input.corporateBulkAvailable !== undefined) {
          patch.corporate_bulk_available = input.corporateBulkAvailable;
        }
        if (input.customizationAvailable !== undefined) {
          patch.customization_available = input.customizationAvailable;
        }
        if (input.bulkCapacityPerMonth !== undefined) {
          patch.bulk_capacity_per_month = input.bulkCapacityPerMonth;
        }
        if (input.fssaiNumber !== undefined) {
          const cleanFssai = input.fssaiNumber ? String(input.fssaiNumber).trim() : null;
          if (cleanFssai) {
            if (nextType !== LISTING_TYPES.PRODUCT || category.slug !== 'food-products') {
              return failTx(
                400,
                'FSSAI_NOT_APPLICABLE',
                'FSSAI number is only allowed on Food Products listings (FR-CAT-05).',
              );
            }
            if (!PATTERNS.FSSAI_14.test(cleanFssai)) {
              return failTx(
                400,
                'INVALID_FSSAI',
                'FSSAI registration number must be 14 digits (FR-CAT-05).',
              );
            }
          }
          patch.fssai_number = cleanFssai;
        }
        if (input.travelRadiusKm !== undefined) patch.travel_radius_km = input.travelRadiusKm;
        if (input.onlineOnly !== undefined) patch.online_only = input.onlineOnly;
        if (input.eventTypes !== undefined) patch.event_types = input.eventTypes;
        if (input.availabilityWindow !== undefined) {
          patch.availability_window = input.availabilityWindow
            ? input.availabilityWindow.trim()
            : null;
        }
        if (input.groupSizeRange !== undefined) {
          patch.group_size_range = input.groupSizeRange ? input.groupSizeRange.trim() : null;
        }
        if (input.performanceDurationRange !== undefined) {
          patch.performance_duration_range = input.performanceDurationRange
            ? input.performanceDurationRange.trim()
            : null;
        }
        if (input.sampleLinks !== undefined) {
          const links = validateSampleLinks(input.sampleLinks);
          patch.sample_links = JSON.stringify(links);
        }
        if (input.city !== undefined) patch.city = input.city ? input.city.trim() : null;
        if (input.state !== undefined) patch.state = input.state ? input.state.trim() : null;

        let nextImageCount;
        if (input.imageIds !== undefined) {
          const imageIds = [...new Set(input.imageIds)];
          if (imageIds.length > LIMITS.LISTING_IMAGES_MAX) {
            return failTx(
              400,
              'TOO_MANY_IMAGES',
              `Listings support at most ${LIMITS.LISTING_IMAGES_MAX} images.`,
            );
          }
          if (imageIds.length > 0) {
            const owned = await repo.findMediaByIdsForOwner(trx, authUser.userId, imageIds);
            if (owned.length !== imageIds.length) {
              return failTx(400, 'INVALID_MEDIA_REF', 'All listing images must belong to you.');
            }
          }
          await repo.replaceListingImages(trx, listingId, imageIds);
          nextImageCount = imageIds.length;
        } else {
          const currentImgs = await repo.listImagesForListings(trx, [listingId]);
          nextImageCount = currentImgs.length;
        }

        const merged = {
          ...existing,
          ...patch,
          sample_links: input.sampleLinks !== undefined ? input.sampleLinks : existing.sample_links,
        };
        if (existing.status === LISTING_STATUS.ACTIVE) {
          validateActivationReadiness(merged, category, nextImageCount);
        }

        await repo.updateListing(trx, listingId, patch);
        await repo.updateListingSearchVector(trx, listingId, buildSearchText(merged, category));

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'LISTING_UPDATED',
          targetType: 'LISTING',
          targetId: listingId,
          beforeState: { priceMode: existing.price_mode, status: existing.status },
          afterState: { priceMode: merged.price_mode, status: existing.status },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const updated = await repo.findListingRowById(trx, listingId);
        const images = await repo.listImagesForListings(trx, [listingId]);
        return { listing: toSellerListingDto(updated, images) };
      });
    },

    async changeListingStatus(authUser, listingId, status, meta) {
      return runTx(async (trx) => {
        const existing = await repo.findListingRowById(trx, listingId);
        if (!existing) {
          return failTx(404, 'LISTING_NOT_FOUND', 'Listing not found.');
        }
        if (existing.seller_id !== authUser.userId) {
          return failTx(403, 'FORBIDDEN', 'You can only manage your own listings.');
        }
        if (existing.status === LISTING_STATUS.HIDDEN_BY_ADMIN) {
          return failTx(
            409,
            'LISTING_MODERATED',
            'Moderator-hidden listings cannot be re-activated by the seller.',
          );
        }

        const seller = await repo.findSellerWithUser(trx, authUser.userId);
        if (
          status === LISTING_STATUS.ACTIVE &&
          seller.verification_state !== VERIFICATION_STATES.APPROVED
        ) {
          await auditLogger.log(trx, {
            actorId: authUser.userId,
            actorRole: authUser.role,
            action: 'LISTING_ACTIVATION_DENIED',
            targetType: 'LISTING',
            targetId: listingId,
            afterState: { verificationState: seller.verification_state },
            ipAddress: meta.ip,
            requestId: meta.requestId,
            userAgent: meta.userAgent,
          });
          return failTx(
            403,
            'SELLER_NOT_APPROVED',
            'Only UDID-approved sellers can publish active listings (FR-CAT-01).',
          );
        }

        if (status === LISTING_STATUS.ACTIVE) {
          const [category, images] = await Promise.all([
            repo.findCategoryById(trx, existing.category_id),
            repo.listImagesForListings(trx, [listingId]),
          ]);
          validateActivationReadiness(existing, category, images.length);
        }

        await repo.updateListing(trx, listingId, { status });
        await syncPublishedTimestamp(trx, authUser.userId);

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: status === LISTING_STATUS.ACTIVE ? 'LISTING_PUBLISHED' : 'LISTING_PAUSED',
          targetType: 'LISTING',
          targetId: listingId,
          beforeState: { status: existing.status },
          afterState: { status },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const updated = await repo.findListingRowById(trx, listingId);
        const images = await repo.listImagesForListings(trx, [listingId]);
        return { listing: toSellerListingDto(updated, images) };
      });
    },

    async deleteListing(authUser, listingId, meta) {
      return runTx(async (trx) => {
        const existing = await repo.findListingRowById(trx, listingId);
        if (!existing) {
          return failTx(404, 'LISTING_NOT_FOUND', 'Listing not found.');
        }
        if (existing.seller_id !== authUser.userId) {
          return failTx(403, 'FORBIDDEN', 'You can only remove your own listings.');
        }

        await repo.softDeleteListing(trx, listingId);
        await syncPublishedTimestamp(trx, authUser.userId);

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'LISTING_REMOVED',
          targetType: 'LISTING',
          targetId: listingId,
          beforeState: { status: existing.status },
          afterState: { status: LISTING_STATUS.REMOVED },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        return {
          deleted: true,
          listingId,
          status: LISTING_STATUS.REMOVED,
        };
      });
    },

    async getPublicListing(authUser, listingId) {
      return runTx(async (trx) => {
        const row = await repo.findListingRowById(trx, listingId);
        if (!row || row.seller_account_status !== 'ACTIVE' || row.seller_deleted_at) {
          return failTx(404, 'LISTING_NOT_FOUND', 'Listing not found.');
        }

        const isOwner = authUser?.userId === row.seller_id;
        const isAdmin = authUser?.role === USER_ROLES.ADMIN;

        if (!isOwner && !isAdmin) {
          if (
            row.status !== LISTING_STATUS.ACTIVE ||
            row.seller_verification_state !== VERIFICATION_STATES.APPROVED
          ) {
            return failTx(404, 'LISTING_NOT_FOUND', 'Listing not found.');
          }
        }

        const images = await repo.listImagesForListings(trx, [listingId]);
        return { listing: toPublicListingDto(row, images) };
      });
    },
  };
}
