import {
  ACCOUNT_STATUS,
  LISTING_STATUS,
  PRICE_MODES,
  SEARCH_SORT_OPTIONS,
  VERIFICATION_STATES,
} from '@divyang/shared';

export function buildSearchDocumentText(row) {
  return [
    row.title,
    row.description,
    row.category_name_en,
    row.category_name_hi,
    ...(Array.isArray(row.tags) ? row.tags : []),
    row.seller_name,
    row.seller_headline,
    row.city,
    row.state,
  ]
    .filter(Boolean)
    .join(' ');
}

export function createSearchRepository(db) {
  return {
    async rebuildAllSearchVectors(trxOrDb = db) {
      const rows = await trxOrDb('listings as l')
        .join('categories as c', 'c.category_id', 'l.category_id')
        .join('seller_profiles as sp', 'sp.seller_id', 'l.seller_id')
        .join('users as u', 'u.user_id', 'l.seller_id')
        .select(
          'l.listing_id',
          'l.title',
          'l.description',
          'l.tags',
          'l.city',
          'l.state',
          'c.name_en as category_name_en',
          'c.name_hi as category_name_hi',
          'u.display_name as seller_name',
          'sp.headline as seller_headline',
        )
        .whereNull('l.deleted_at');

      for (const row of rows) {
        const doc = buildSearchDocumentText(row);
        await trxOrDb.raw(
          `UPDATE listings SET search_vector = to_tsvector('simple', ?) WHERE listing_id = ?`,
          [doc, row.listing_id],
        );
      }

      return rows.length;
    },

    async searchActiveListings(filters) {
      const {
        expandedTerms = [],
        rawQuery = '',
        type = null,
        categoryId = null,
        categorySlug = null,
        city = null,
        state = null,
        viewerCity = null,
        corporateBulkAvailable = null,
        priceMode = null,
        priceMin = null,
        priceMax = null,
        includeMasked = false,
        availabilityStatus = null,
        sort = SEARCH_SORT_OPTIONS.RELEVANCE,
        limit = 20,
        offset = 0,
      } = filters;

      const base = db('listings as l')
        .join('categories as c', 'c.category_id', 'l.category_id')
        .join('seller_profiles as sp', 'sp.seller_id', 'l.seller_id')
        .join('users as u', 'u.user_id', 'l.seller_id')
        // Strictly enforce FR-SRCH-04: ONLY Active listings of Approved Active Sellers.
        .where('l.status', LISTING_STATUS.ACTIVE)
        .whereNull('l.deleted_at')
        .where('sp.verification_state', VERIFICATION_STATES.APPROVED)
        .where('u.account_status', ACCOUNT_STATUS.ACTIVE)
        .whereNull('u.deleted_at');

      if (type) base.where('l.type', type);
      if (categoryId) base.where('l.category_id', categoryId);
      if (categorySlug) base.where('c.slug', categorySlug);
      if (city) base.whereRaw('LOWER(l.city) = LOWER(?)', [city]);
      if (state) base.whereRaw('LOWER(l.state) = LOWER(?)', [state]);
      if (corporateBulkAvailable !== null && corporateBulkAvailable !== undefined) {
        base.where('l.corporate_bulk_available', Boolean(corporateBulkAvailable));
      }
      if (priceMode) base.where('l.price_mode', priceMode);
      if (availabilityStatus) base.where('sp.availability_status', availabilityStatus);

      // FR-PRIV-03: Price-range filters exclude MASKED listings unless includeMasked=true.
      const hasPriceRange =
        (priceMin !== null && priceMin !== undefined) ||
        (priceMax !== null && priceMax !== undefined);
      if (hasPriceRange) {
        base.where(function priceFilterGroup() {
          this.where(function publicPriceMatch() {
            this.whereNot('l.price_mode', PRICE_MODES.MASKED);
            if (priceMin !== null && priceMin !== undefined) {
              this.whereRaw('COALESCE(l.price_max, l.price_min) >= ?', [Number(priceMin)]);
            }
            if (priceMax !== null && priceMax !== undefined) {
              this.where('l.price_min', '<=', Number(priceMax));
            }
          });
          if (includeMasked) {
            this.orWhere('l.price_mode', PRICE_MODES.MASKED);
          }
        });
      }

      const cleanQ = String(rawQuery || '').trim();
      let tsQueryExpr = null;

      if (cleanQ) {
        const safeOrTokens = expandedTerms
          .map((t) => t.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim())
          .filter(Boolean)
          .flatMap((phrase) => phrase.split(/\s+/))
          .filter(Boolean)
          .map((tok) => `${tok}:*`);

        const uniqueTokens = [...new Set(safeOrTokens)];
        tsQueryExpr = uniqueTokens.length > 0 ? uniqueTokens.join(' | ') : null;

        base.where(function textMatchGroup() {
          if (tsQueryExpr) {
            this.whereRaw(
              `to_tsvector('simple', coalesce(l.title,'') || ' ' || coalesce(l.description,'') || ' ' || coalesce(c.name_en,'') || ' ' || coalesce(c.name_hi,'') || ' ' || coalesce(array_to_string(l.tags, ' '),'') || ' ' || coalesce(u.display_name,'') || ' ' || coalesce(sp.headline,'')) @@ to_tsquery('simple', ?)`,
              [tsQueryExpr],
            );
          }
          for (const term of expandedTerms) {
            const likeTerm = `%${term}%`;
            this.orWhereRaw(
              `l.title ILIKE ? OR l.description ILIKE ? OR c.name_en ILIKE ? OR c.name_hi ILIKE ? OR u.display_name ILIKE ? OR coalesce(sp.headline, '') ILIKE ?`,
              [likeTerm, likeTerm, likeTerm, likeTerm, likeTerm, likeTerm],
            );
          }
          // pg_trgm typo tolerance (~= edit distance 1 on >= 4 chars, FR-SRCH-01)
          if (cleanQ.length >= 4) {
            this.orWhereRaw(
              `strict_word_similarity(?, l.title) >= 0.45 OR strict_word_similarity(?, u.display_name) >= 0.45 OR strict_word_similarity(?, coalesce(sp.headline, '')) >= 0.45`,
              [cleanQ, cleanQ, cleanQ],
            );
          }
        });
      }

      const countRow = await base.clone().countDistinct('l.listing_id as cnt').first();
      const totalCount = Number(countRow?.cnt || 0);

      const dataQuery = base
        .clone()
        .select(
          'l.*',
          'c.slug as category_slug',
          'c.name_en as category_name_en',
          'c.name_hi as category_name_hi',
          'sp.verification_state as seller_verification_state',
          'sp.headline as seller_headline',
          'sp.availability_status as seller_availability_status',
          'u.display_name as seller_name',
        );

      if (cleanQ && tsQueryExpr) {
        dataQuery.select(
          db.raw(
            `GREATEST(
              ts_rank_cd(to_tsvector('simple', coalesce(l.title,'') || ' ' || coalesce(l.description,'') || ' ' || coalesce(u.display_name,'') || ' ' || coalesce(sp.headline,'')), to_tsquery('simple', ?)),
              strict_word_similarity(?, l.title)
            ) as relevance_score`,
            [tsQueryExpr, cleanQ],
          ),
        );
      } else {
        dataQuery.select(db.raw('0 as relevance_score'));
      }

      // FR-SRCH-03: Stable sorting with listing_id tie-breaker.
      if (sort === SEARCH_SORT_OPTIONS.NEWEST) {
        dataQuery.orderBy('l.created_at', 'desc').orderBy('l.listing_id', 'asc');
      } else if (sort === SEARCH_SORT_OPTIONS.RECENTLY_ACTIVE) {
        dataQuery.orderBy('l.updated_at', 'desc').orderBy('l.listing_id', 'asc');
      } else if (sort === SEARCH_SORT_OPTIONS.NEAREST_CITY && viewerCity) {
        dataQuery
          .orderByRaw('CASE WHEN LOWER(l.city) = LOWER(?) THEN 0 ELSE 1 END ASC', [viewerCity])
          .orderBy('l.updated_at', 'desc')
          .orderBy('l.listing_id', 'asc');
      } else if (cleanQ) {
        dataQuery
          .orderBy('relevance_score', 'desc')
          .orderBy('l.updated_at', 'desc')
          .orderBy('l.listing_id', 'asc');
      } else {
        dataQuery.orderBy('l.updated_at', 'desc').orderBy('l.listing_id', 'asc');
      }

      dataQuery.limit(limit).offset(offset);
      const rows = await dataQuery;

      const listingIds = rows.map((r) => r.listing_id);
      const firstImages =
        listingIds.length > 0
          ? await db('listing_images as li')
              .join('media_assets as ma', 'ma.media_id', 'li.media_id')
              .select('li.listing_id', 'li.sort_order as link_sort_order', 'ma.*')
              .whereIn('li.listing_id', listingIds)
              .where('ma.status', 'ACTIVE')
              .orderBy([
                { column: 'li.listing_id', order: 'asc' },
                { column: 'li.sort_order', order: 'asc' },
              ])
          : [];

      const firstImageByListing = new Map();
      for (const img of firstImages) {
        if (!firstImageByListing.has(img.listing_id)) {
          firstImageByListing.set(img.listing_id, img);
        }
      }

      return {
        rows,
        totalCount,
        firstImageByListing,
      };
    },
  };
}
