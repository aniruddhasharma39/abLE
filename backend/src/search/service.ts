import type { Pool } from 'pg';
import { formatPriceLabel, NON_TRANSACTIONAL_DISCLAIMER, type PriceMode, type PriceUnit } from '../privacy/engine.js';
import { buildSearchableText, expandSearchTerms } from './transliteration.js';

export const SEARCH_PAGE_SIZE = 20;

export type SearchSort = 'relevance' | 'newest' | 'nearest' | 'recent_active';

export interface SearchQueryInput {
  q?: string;
  type?: 'PRODUCT' | 'SERVICE';
  categoryId?: string;
  city?: string;
  state?: string;
  corporateBulk?: boolean;
  priceMode?: PriceMode;
  minPrice?: number;
  maxPrice?: number;
  includeMasked?: boolean;
  availability?: 'AVAILABLE' | 'LIMITED' | 'NOT_TAKING_ORDERS';
  sort?: SearchSort;
  userCity?: string;
  page?: number;
  isGuest: boolean;
}

export interface SearchCardDto {
  listingId: string;
  sellerId: string;
  type?: 'PRODUCT' | 'SERVICE';
  title: string;
  categoryId: string;
  categoryNameEn: string;
  categoryNameHi: string;
  sellerName: string;
  sellerSlug: string | null;
  headline: string;
  city: string;
  state: string;
  availabilityStatus?: string;
  corporateBulkAvailable?: boolean;
  tags?: string[];
  priceMode: PriceMode;
  priceLabel: string;
  priceMin?: number;
  priceMax?: number;
  priceUnit?: PriceUnit;
  firstImage: { url: string; altText: string } | null;
  isLimitedCard: boolean;
  loginPromptRequired?: boolean;
}

export interface SearchResultDto {
  items: SearchCardDto[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  nearestEnabled: boolean;
  suggestions?: {
    message: string;
    categories: Array<{ categoryId: string; nameEn: string; nameHi: string; type: string }>;
  };
  disclaimer: string;
}

export interface SearchService {
  search(input: SearchQueryInput): Promise<SearchResultDto>;
  syncListing(listingId: string): Promise<void>;
  syncSeller(sellerId: string): Promise<void>;
  rebuildAll(): Promise<number>;
}

interface IndexableRow {
  listing_id: string;
  seller_id: string;
  type: 'PRODUCT' | 'SERVICE';
  category_id: string;
  category_name_en: string;
  category_name_hi: string;
  title: string;
  description: string;
  tags: string[];
  seller_name: string;
  seller_slug: string | null;
  headline: string | null;
  city: string;
  state: string;
  availability_status: 'AVAILABLE' | 'LIMITED' | 'NOT_TAKING_ORDERS';
  corporate_bulk_available: boolean;
  price_mode: PriceMode;
  price_min: string | number | null;
  price_max: string | number | null;
  price_unit: PriceUnit | null;
  first_image_id: string | null;
  first_image_alt: string | null;
  listing_updated_at: string;
  seller_updated_at: string;
}

async function upsertIndexRow(pool: Pool, row: IndexableRow): Promise<void> {
  const searchText = buildSearchableText([
    row.title,
    row.description,
    ...(row.tags ?? []),
    row.seller_name,
    row.headline,
    row.category_name_en,
    row.category_name_hi,
    row.city,
    row.state,
  ]);

  const isMasked = row.price_mode === 'MASKED';
  const publicMin = isMasked ? null : row.price_min;
  const publicMax = isMasked ? null : row.price_max;
  const publicUnit = isMasked ? null : row.price_unit;

  await pool.query(
    `INSERT INTO search_index (
       listing_id, seller_id, type, category_id, category_name_en, category_name_hi,
       title, description, tags, seller_name, seller_slug, headline,
       city, state, availability_status, corporate_bulk_available,
       price_mode, public_price_min, public_price_max, price_unit,
       first_image_id, first_image_alt, search_text, search_vector,
       listing_updated_at, seller_updated_at, indexed_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,
       $7,$8,$9,$10,$11,$12,
       $13,$14,$15,$16,
       $17,$18,$19,$20,
       $21,$22,$23,to_tsvector('simple', $23),
       $24,$25,NOW()
     )
     ON CONFLICT (listing_id) DO UPDATE SET
       seller_id = EXCLUDED.seller_id,
       type = EXCLUDED.type,
       category_id = EXCLUDED.category_id,
       category_name_en = EXCLUDED.category_name_en,
       category_name_hi = EXCLUDED.category_name_hi,
       title = EXCLUDED.title,
       description = EXCLUDED.description,
       tags = EXCLUDED.tags,
       seller_name = EXCLUDED.seller_name,
       seller_slug = EXCLUDED.seller_slug,
       headline = EXCLUDED.headline,
       city = EXCLUDED.city,
       state = EXCLUDED.state,
       availability_status = EXCLUDED.availability_status,
       corporate_bulk_available = EXCLUDED.corporate_bulk_available,
       price_mode = EXCLUDED.price_mode,
       public_price_min = EXCLUDED.public_price_min,
       public_price_max = EXCLUDED.public_price_max,
       price_unit = EXCLUDED.price_unit,
       first_image_id = EXCLUDED.first_image_id,
       first_image_alt = EXCLUDED.first_image_alt,
       search_text = EXCLUDED.search_text,
       search_vector = EXCLUDED.search_vector,
       listing_updated_at = EXCLUDED.listing_updated_at,
       seller_updated_at = EXCLUDED.seller_updated_at,
       indexed_at = NOW()`,
    [
      row.listing_id,
      row.seller_id,
      row.type,
      row.category_id,
      row.category_name_en,
      row.category_name_hi,
      row.title,
      row.description,
      row.tags ?? [],
      row.seller_name,
      row.seller_slug,
      row.headline ?? '',
      row.city,
      row.state,
      row.availability_status,
      row.corporate_bulk_available,
      row.price_mode,
      publicMin,
      publicMax,
      publicUnit,
      row.first_image_id,
      row.first_image_alt,
      searchText,
      row.listing_updated_at,
      row.seller_updated_at,
    ],
  );
}

const INDEXABLE_SELECT = `
  SELECT l.listing_id, l.seller_id, l.type, l.category_id,
         c.name_en AS category_name_en, c.name_hi AS category_name_hi,
         l.title, l.description, l.tags,
         u.display_name AS seller_name, sp.slug AS seller_slug, sp.headline,
         l.city, l.state, sp.availability_status, l.corporate_bulk_available,
         l.price_mode, l.price_min, l.price_max, l.price_unit,
         img.media_id AS first_image_id, img.alt_text AS first_image_alt,
         l.updated_at AS listing_updated_at, sp.updated_at AS seller_updated_at
  FROM listings l
  JOIN seller_profiles sp ON sp.seller_id = l.seller_id
  JOIN users u ON u.user_id = l.seller_id
  JOIN categories c ON c.category_id = l.category_id
  LEFT JOIN LATERAL (
    SELECT m.media_id, m.alt_text
    FROM listing_images li
    JOIN media_assets m ON m.media_id = li.media_id
    WHERE li.listing_id = l.listing_id AND m.status <> 'REMOVED'
    ORDER BY li.sort_order ASC
    LIMIT 1
  ) img ON TRUE
  WHERE l.status = 'ACTIVE'
    AND sp.verification_state = 'APPROVED'
    AND u.account_status = 'ACTIVE'
    AND c.active = TRUE
`;

export async function syncListingInSearchIndex(pool: Pool, listingId: string): Promise<void> {
  const res = await pool.query<IndexableRow>(`${INDEXABLE_SELECT} AND l.listing_id = $1`, [listingId]);
  if (res.rows.length === 0) {
    await pool.query('DELETE FROM search_index WHERE listing_id = $1', [listingId]);
    return;
  }
  await upsertIndexRow(pool, res.rows[0]!);
}

export async function syncSellerInSearchIndex(pool: Pool, sellerId: string): Promise<void> {
  await pool.query('DELETE FROM search_index WHERE seller_id = $1', [sellerId]);
  const res = await pool.query<IndexableRow>(`${INDEXABLE_SELECT} AND l.seller_id = $1`, [sellerId]);
  for (const row of res.rows) {
    await upsertIndexRow(pool, row);
  }
}

export async function rebuildSearchIndex(pool: Pool): Promise<number> {
  const res = await pool.query<IndexableRow>(INDEXABLE_SELECT);
  const activeIds = res.rows.map((r) => r.listing_id);
  if (activeIds.length === 0) {
    await pool.query('DELETE FROM search_index');
    return 0;
  }
  await pool.query('DELETE FROM search_index WHERE NOT (listing_id = ANY($1::uuid[]))', [activeIds]);
  for (const row of res.rows) {
    await upsertIndexRow(pool, row);
  }
  return res.rows.length;
}

export function createPostgresSearchService(pool: Pool): SearchService {
  return {
    async syncListing(listingId: string): Promise<void> {
      await syncListingInSearchIndex(pool, listingId);
    },
    async syncSeller(sellerId: string): Promise<void> {
      await syncSellerInSearchIndex(pool, sellerId);
    },
    async rebuildAll(): Promise<number> {
      return rebuildSearchIndex(pool);
    },
    async search(input: SearchQueryInput): Promise<SearchResultDto> {
      const page = Math.max(1, input.page ?? 1);
      const offset = (page - 1) * SEARCH_PAGE_SIZE;
      const where: string[] = [];
      const params: unknown[] = [];

      const addParam = (val: unknown): string => {
        params.push(val);
        return `$${params.length}`;
      };

      // Safety join guard ensuring only ACTIVE listings of APPROVED sellers appear (FR-SRCH-04)
      const baseJoin = `
        FROM search_index si
        JOIN listings l ON l.listing_id = si.listing_id
        JOIN seller_profiles sp ON sp.seller_id = si.seller_id
        JOIN users u ON u.user_id = si.seller_id
      `;
      where.push("l.status = 'ACTIVE'", "sp.verification_state = 'APPROVED'", "u.account_status = 'ACTIVE'");

      let rankExpr = '0::float';
      if (input.q && input.q.trim()) {
        const terms = expandSearchTerms(input.q);
        const rawP = addParam(input.q.trim().toLowerCase());
        const termsArrP = addParam(terms);
        const termPatterns = terms.map((t) => `%${t}%`);
        const patArrP = addParam(termPatterns);

        where.push(`(
          si.search_vector @@ plainto_tsquery('simple', ${rawP})
          OR si.search_text ILIKE ANY(${patArrP})
          OR EXISTS (
            SELECT 1 FROM unnest(${termsArrP}::text[]) AS t
            WHERE similarity(si.search_text, t) >= 0.12
               OR word_similarity(t, si.search_text) >= 0.45
          )
        )`);

        rankExpr = `(
          ts_rank(si.search_vector, plainto_tsquery('simple', ${rawP})) * 2.0
          + word_similarity(${rawP}, si.search_text)
        )`;
      }

      if (input.type) {
        where.push(`si.type = ${addParam(input.type)}`);
      }
      if (input.categoryId) {
        where.push(`si.category_id = ${addParam(input.categoryId)}`);
      }
      if (input.city?.trim()) {
        where.push(`LOWER(si.city) = LOWER(${addParam(input.city.trim())})`);
      }
      if (input.state?.trim()) {
        where.push(`LOWER(si.state) = LOWER(${addParam(input.state.trim())})`);
      }
      if (input.corporateBulk) {
        where.push('si.corporate_bulk_available = TRUE');
      }
      if (input.priceMode) {
        where.push(`si.price_mode = ${addParam(input.priceMode)}`);
      }
      if (input.availability) {
        where.push(`si.availability_status = ${addParam(input.availability)}`);
      }

      const hasPriceRange = input.minPrice !== undefined || input.maxPrice !== undefined;
      if (hasPriceRange) {
        const rangeParts: string[] = ["si.price_mode <> 'MASKED'"];
        if (input.minPrice !== undefined) {
          rangeParts.push(`COALESCE(si.public_price_max, si.public_price_min) >= ${addParam(input.minPrice)}`);
        }
        if (input.maxPrice !== undefined) {
          rangeParts.push(`si.public_price_min <= ${addParam(input.maxPrice)}`);
        }
        const rangeSql = `(${rangeParts.join(' AND ')})`;
        if (input.includeMasked) {
          where.push(`(si.price_mode = 'MASKED' OR ${rangeSql})`);
        } else {
          where.push(rangeSql);
        }
      }

      const nearestEnabled = Boolean(input.userCity?.trim());
      let orderBy = `${rankExpr} DESC, si.listing_updated_at DESC, si.listing_id ASC`;
      if (input.sort === 'newest') {
        orderBy = 'si.listing_updated_at DESC, si.listing_id ASC';
      } else if (input.sort === 'recent_active') {
        orderBy = 'GREATEST(si.listing_updated_at, si.seller_updated_at) DESC, si.listing_id ASC';
      } else if (input.sort === 'nearest' && nearestEnabled) {
        const cityP = addParam(input.userCity!.trim());
        orderBy = `(CASE WHEN LOWER(si.city) = LOWER(${cityP}) THEN 0 ELSE 1 END) ASC, ${rankExpr} DESC, si.listing_id ASC`;
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const countRes = await pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total ${baseJoin} ${whereSql}`,
        params,
      );
      const totalCount = Number(countRes.rows[0]?.total ?? 0);

      const limitP = addParam(SEARCH_PAGE_SIZE);
      const offsetP = addParam(offset);
      const rowsRes = await pool.query<{
        listing_id: string;
        seller_id: string;
        type: 'PRODUCT' | 'SERVICE';
        category_id: string;
        category_name_en: string;
        category_name_hi: string;
        title: string;
        tags: string[];
        seller_name: string;
        seller_slug: string | null;
        headline: string;
        city: string;
        state: string;
        availability_status: string;
        corporate_bulk_available: boolean;
        price_mode: PriceMode;
        public_price_min: string | null;
        public_price_max: string | null;
        price_unit: PriceUnit | null;
        first_image_id: string | null;
        first_image_alt: string | null;
      }>(
        `SELECT si.listing_id, si.seller_id, si.type, si.category_id, si.category_name_en, si.category_name_hi,
                si.title, si.tags, si.seller_name, si.seller_slug, si.headline,
                si.city, si.state, si.availability_status, si.corporate_bulk_available,
                si.price_mode, si.public_price_min, si.public_price_max, si.price_unit,
                si.first_image_id, si.first_image_alt
         ${baseJoin}
         ${whereSql}
         ORDER BY ${orderBy}
         LIMIT ${limitP} OFFSET ${offsetP}`,
        params,
      );

      const items: SearchCardDto[] = rowsRes.rows.map((r) => {
        const isMasked = r.price_mode === 'MASKED';
        const minNum = !isMasked && r.public_price_min !== null ? Number(r.public_price_min) : null;
        const maxNum = !isMasked && r.public_price_max !== null ? Number(r.public_price_max) : null;
        const card: SearchCardDto = {
          listingId: r.listing_id,
          sellerId: r.seller_id,
          title: r.title,
          categoryId: r.category_id,
          categoryNameEn: r.category_name_en,
          categoryNameHi: r.category_name_hi,
          sellerName: r.seller_name,
          sellerSlug: r.seller_slug,
          headline: r.headline,
          city: r.city,
          state: r.state,
          priceMode: r.price_mode,
          priceLabel: formatPriceLabel(
            r.price_mode,
            minNum,
            maxNum,
            isMasked ? null : r.price_unit,
          ),
          firstImage: r.first_image_id
            ? { url: `/api/media/${r.first_image_id}`, altText: r.first_image_alt ?? r.title }
            : null,
          isLimitedCard: input.isGuest,
        };

        if (!isMasked && minNum !== null) {
          card.priceMin = minNum;
          if (r.price_mode === 'STARTING_FROM_RANGE' && maxNum !== null) {
            card.priceMax = maxNum;
          }
          if (r.price_unit) {
            card.priceUnit = r.price_unit;
          }
        }

        if (input.isGuest) {
          card.loginPromptRequired = true;
        } else {
          card.type = r.type;
          card.availabilityStatus = r.availability_status;
          card.corporateBulkAvailable = r.corporate_bulk_available;
          card.tags = r.tags ?? [];
        }
        return card;
      });

      let suggestions: SearchResultDto['suggestions'];
      if (totalCount === 0) {
        const catRes = await pool.query<{
          category_id: string;
          name_en: string;
          name_hi: string;
          type: string;
        }>('SELECT category_id, name_en, name_hi, type FROM categories WHERE active = TRUE ORDER BY name_en ASC LIMIT 6');
        suggestions = {
          message: 'No exact matches found. Try clearing one or more filters or explore popular categories below.',
          categories: catRes.rows.map((c) => ({
            categoryId: c.category_id,
            nameEn: c.name_en,
            nameHi: c.name_hi,
            type: c.type,
          })),
        };
      }

      return {
        items,
        totalCount,
        page,
        pageSize: SEARCH_PAGE_SIZE,
        totalPages: Math.max(1, Math.ceil(totalCount / SEARCH_PAGE_SIZE)),
        nearestEnabled,
        suggestions,
        disclaimer: NON_TRANSACTIONAL_DISCLAIMER,
      };
    },
  };
}
