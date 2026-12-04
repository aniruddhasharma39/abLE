import { LISTING_STATUS, MEDIA_KINDS, VERIFICATION_STATES } from '@divyang/shared';

export function createProfileCatalogueRepository(db) {
  return {
    async transaction(fn) {
      return db.transaction(fn);
    },

    async listActiveCategories(type = null) {
      const query = db('categories')
        .where('active', true)
        .orderBy([
          { column: 'type', order: 'asc' },
          { column: 'name_en', order: 'asc' },
        ]);
      if (type) {
        query.where('type', type);
      }
      return query;
    },

    async findCategoryById(trx, categoryId) {
      return trx('categories').where('category_id', categoryId).where('active', true).first();
    },

    async findSellerWithUser(trx, sellerId) {
      return trx('seller_profiles as sp')
        .join('users as u', 'u.user_id', 'sp.seller_id')
        .select(
          'sp.*',
          'u.display_name',
          'u.account_status',
          'u.city as user_city',
          'u.state as user_state',
        )
        .where('sp.seller_id', sellerId)
        .whereNull('u.deleted_at')
        .first();
    },

    async findSellerBySlug(trx, slug, excludeSellerId = null) {
      const q = trx('seller_profiles').where('slug', slug);
      if (excludeSellerId) {
        q.whereNot('seller_id', excludeSellerId);
      }
      return q.first();
    },

    async updateSellerProfile(trx, sellerId, patch) {
      const [row] = await trx('seller_profiles')
        .where('seller_id', sellerId)
        .update({
          ...patch,
          updated_at: trx.fn.now(),
        })
        .returning('*');
      return row;
    },

    async updateUserDisplayAndLocation(trx, userId, patch) {
      if (Object.keys(patch).length === 0) return;
      await trx('users')
        .where('user_id', userId)
        .update({
          ...patch,
          updated_at: trx.fn.now(),
        });
    },

    async countActiveMediaByOwnerKind(trx, ownerId, kind) {
      const row = await trx('media_assets')
        .where('owner_id', ownerId)
        .where('kind', kind)
        .where('status', 'ACTIVE')
        .count('* as cnt')
        .first();
      return Number(row?.cnt || 0);
    },

    async insertMediaAsset(trx, row) {
      const [inserted] = await trx('media_assets').insert(row).returning('*');
      return inserted;
    },

    async findMediaById(trxOrDb, mediaId) {
      return trxOrDb('media_assets').where('media_id', mediaId).where('status', 'ACTIVE').first();
    },

    async findMediaByIdsForOwner(trx, ownerId, mediaIds) {
      if (!mediaIds || mediaIds.length === 0) return [];
      return trx('media_assets')
        .where('owner_id', ownerId)
        .where('status', 'ACTIVE')
        .whereIn('media_id', mediaIds);
    },

    async listSellerGallery(trxOrDb, ownerId) {
      return trxOrDb('media_assets')
        .where('owner_id', ownerId)
        .where('kind', MEDIA_KINDS.PROFILE_GALLERY)
        .where('status', 'ACTIVE')
        .orderBy([
          { column: 'sort_order', order: 'asc' },
          { column: 'created_at', order: 'asc' },
        ]);
    },

    async softDeleteMediaAsset(trx, mediaId, ownerId) {
      const [updated] = await trx('media_assets')
        .where('media_id', mediaId)
        .where('owner_id', ownerId)
        .where('status', 'ACTIVE')
        .update({ status: 'REMOVED', updated_at: trx.fn.now() })
        .returning('*');
      if (updated) {
        await trx('seller_profiles')
          .where('cover_image_id', mediaId)
          .update({ cover_image_id: null, updated_at: trx.fn.now() });
        await trx('seller_profiles')
          .where('photo_id', mediaId)
          .update({ photo_id: null, updated_at: trx.fn.now() });
        await trx('listing_images').where('media_id', mediaId).del();
      }
      return updated;
    },

    async countActiveListingsForSeller(trxOrDb, sellerId) {
      const row = await trxOrDb('listings')
        .where('seller_id', sellerId)
        .where('status', LISTING_STATUS.ACTIVE)
        .whereNull('deleted_at')
        .count('* as cnt')
        .first();
      return Number(row?.cnt || 0);
    },

    async insertListing(trx, row) {
      const [inserted] = await trx('listings').insert(row).returning('*');
      return inserted;
    },

    async replaceListingImages(trx, listingId, mediaIds) {
      await trx('listing_images').where('listing_id', listingId).del();
      if (!mediaIds || mediaIds.length === 0) return;
      const rows = mediaIds.map((mediaId, idx) => ({
        listing_id: listingId,
        media_id: mediaId,
        sort_order: idx,
      }));
      await trx('listing_images').insert(rows);
    },

    async updateListingSearchVector(trx, listingId, searchText) {
      await trx.raw(
        `UPDATE listings
         SET search_vector = to_tsvector('simple', ?)
         WHERE listing_id = ?`,
        [searchText, listingId],
      );
    },

    async findListingRowById(trxOrDb, listingId) {
      return trxOrDb('listings as l')
        .join('categories as c', 'c.category_id', 'l.category_id')
        .join('seller_profiles as sp', 'sp.seller_id', 'l.seller_id')
        .join('users as u', 'u.user_id', 'l.seller_id')
        .select(
          'l.*',
          'c.slug as category_slug',
          'c.name_en as category_name_en',
          'c.name_hi as category_name_hi',
          'sp.verification_state as seller_verification_state',
          'u.display_name as seller_name',
          'u.account_status as seller_account_status',
          'u.deleted_at as seller_deleted_at',
        )
        .where('l.listing_id', listingId)
        .whereNull('l.deleted_at')
        .whereNot('l.status', LISTING_STATUS.REMOVED)
        .first();
    },

    async listSellerListings(trxOrDb, sellerId, { publicOnly = false } = {}) {
      const q = trxOrDb('listings as l')
        .join('categories as c', 'c.category_id', 'l.category_id')
        .join('seller_profiles as sp', 'sp.seller_id', 'l.seller_id')
        .join('users as u', 'u.user_id', 'l.seller_id')
        .select(
          'l.*',
          'c.slug as category_slug',
          'c.name_en as category_name_en',
          'c.name_hi as category_name_hi',
          'sp.verification_state as seller_verification_state',
          'u.display_name as seller_name',
        )
        .where('l.seller_id', sellerId)
        .whereNull('l.deleted_at')
        .whereNot('l.status', LISTING_STATUS.REMOVED)
        .orderBy('l.updated_at', 'desc');

      if (publicOnly) {
        q.where('l.status', LISTING_STATUS.ACTIVE).where(
          'sp.verification_state',
          VERIFICATION_STATES.APPROVED,
        );
      }

      return q;
    },

    async listImagesForListings(trxOrDb, listingIds) {
      if (!listingIds || listingIds.length === 0) return [];
      return trxOrDb('listing_images as li')
        .join('media_assets as ma', 'ma.media_id', 'li.media_id')
        .select('li.listing_id', 'li.sort_order as link_sort_order', 'ma.*')
        .whereIn('li.listing_id', listingIds)
        .where('ma.status', 'ACTIVE')
        .orderBy('li.sort_order', 'asc');
    },

    async updateListing(trx, listingId, patch) {
      const [row] = await trx('listings')
        .where('listing_id', listingId)
        .update({
          ...patch,
          updated_at: trx.fn.now(),
        })
        .returning('*');
      return row;
    },

    async softDeleteListing(trx, listingId) {
      const [row] = await trx('listings')
        .where('listing_id', listingId)
        .update({
          status: LISTING_STATUS.REMOVED,
          deleted_at: trx.fn.now(),
          updated_at: trx.fn.now(),
        })
        .returning('*');
      return row;
    },
  };
}
