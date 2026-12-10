import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  createPostgresSearchService,
  type SearchQueryInput,
  type SearchResultDto,
  type SearchService,
  type SearchSort,
} from '../search/service.js';

export const GUEST_SEARCH_LIMIT_PER_MIN = 60;
export const AUTH_SEARCH_LIMIT_PER_MIN = 120;

const searchQuerySchema = z.object({
  q: z.string().max(120).optional(),
  type: z.enum(['PRODUCT', 'SERVICE']).optional(),
  categoryId: z.string().uuid().optional(),
  city: z.string().max(80).optional(),
  state: z.string().max(80).optional(),
  corporateBulk: z.enum(['true', 'false', '1', '0']).optional(),
  priceMode: z.enum(['PUBLIC_FIXED', 'STARTING_FROM_RANGE', 'MASKED']).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  includeMasked: z.enum(['true', 'false', '1', '0']).optional(),
  availability: z.enum(['AVAILABLE', 'LIMITED', 'NOT_TAKING_ORDERS']).optional(),
  sort: z.enum(['relevance', 'newest', 'nearest', 'recent_active']).optional(),
  userCity: z.string().max(80).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
});

export function createSearchRateLimiter(
  guestLimit = GUEST_SEARCH_LIMIT_PER_MIN,
  authLimit = AUTH_SEARCH_LIMIT_PER_MIN,
) {
  const buckets = new Map<string, number[]>();

  return (key: string, isAuthenticated: boolean, nowMs = Date.now()): { allowed: true } | { allowed: false; retryAfter: number } => {
    const limit = isAuthenticated ? authLimit : guestLimit;
    const cutoff = nowMs - 60_000;
    const prev = (buckets.get(key) ?? []).filter((t) => t > cutoff);
    if (prev.length >= limit) {
      const oldest = prev[0]!;
      const retryAfter = Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000));
      buckets.set(key, prev);
      return { allowed: false, retryAfter };
    }
    prev.push(nowMs);
    buckets.set(key, prev);
    return { allowed: true };
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseSearchInput(req: Request): SearchQueryInput {
  const raw = {
    q: req.query.q ? String(req.query.q) : undefined,
    type: req.query.type ? String(req.query.type).toUpperCase() : undefined,
    categoryId: req.query.categoryId ? String(req.query.categoryId) : undefined,
    city: req.query.city ? String(req.query.city) : undefined,
    state: req.query.state ? String(req.query.state) : undefined,
    corporateBulk: req.query.corporateBulk ? String(req.query.corporateBulk) : undefined,
    priceMode: req.query.priceMode ? String(req.query.priceMode).toUpperCase() : undefined,
    minPrice: req.query.minPrice !== undefined && req.query.minPrice !== '' ? req.query.minPrice : undefined,
    maxPrice: req.query.maxPrice !== undefined && req.query.maxPrice !== '' ? req.query.maxPrice : undefined,
    includeMasked: req.query.includeMasked ? String(req.query.includeMasked) : undefined,
    availability: req.query.availability ? String(req.query.availability).toUpperCase() : undefined,
    sort: req.query.sort ? String(req.query.sort) : undefined,
    userCity: req.query.userCity ? String(req.query.userCity) : undefined,
    page: req.query.page ? req.query.page : undefined,
  };
  const parsed = searchQuerySchema.safeParse(raw);
  const v = parsed.success ? parsed.data : {};
  return {
    q: v.q,
    type: v.type,
    categoryId: v.categoryId,
    city: v.city,
    state: v.state,
    corporateBulk: v.corporateBulk === 'true' || v.corporateBulk === '1',
    priceMode: v.priceMode,
    minPrice: v.minPrice,
    maxPrice: v.maxPrice,
    includeMasked: v.includeMasked === 'true' || v.includeMasked === '1',
    availability: v.availability,
    sort: (v.sort as SearchSort | undefined) ?? 'relevance',
    userCity: v.userCity,
    page: v.page ?? 1,
    isGuest: !req.authUser,
  };
}

function renderSsrSearchHtml(query: SearchQueryInput, result: SearchResultDto): string {
  const qEsc = escapeHtml(query.q ?? '');
  const cityEsc = escapeHtml(query.city ?? '');
  const cardsHtml = result.items
    .map(
      (item) => `
      <article style="border:1px solid #767676;padding:16px;margin-bottom:12px;">
        <h3><a href="/l/${escapeHtml(item.listingId)}">${escapeHtml(item.title)}</a></h3>
        <p>${escapeHtml(item.categoryNameEn)} · ${escapeHtml(item.city)}, ${escapeHtml(item.state)}</p>
        <p>${escapeHtml(item.headline)}</p>
        <p><strong>${escapeHtml(item.priceLabel)}</strong></p>
        ${item.loginPromptRequired ? '<p><a href="/login">Log in to view full profile</a></p>' : ''}
      </article>`,
    )
    .join('\n');

  const prevLink =
    result.page > 1
      ? `<a href="/search?q=${encodeURIComponent(query.q ?? '')}&page=${result.page - 1}">Previous</a>`
      : '';
  const nextLink =
    result.page < result.totalPages
      ? `<a href="/search?q=${encodeURIComponent(query.q ?? '')}&page=${result.page + 1}">Next</a>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Search Marketplace — Divyang Talent & Enterprise Marketplace</title>
</head>
<body>
  <main style="max-width:960px;margin:24px auto;font-family:sans-serif;padding:0 16px;">
    <h1>Search Marketplace</h1>
    <form method="GET" action="/search">
      <label for="ssr-q">Search products, services, or sellers</label>
      <input id="ssr-q" name="q" type="search" value="${qEsc}" />
      <label for="ssr-city">City</label>
      <input id="ssr-city" name="city" type="text" value="${cityEsc}" />
      <button type="submit">Search</button>
    </form>
    <h2 id="search-results-heading" tabindex="-1">${result.totalCount} results (Page ${result.page} of ${result.totalPages})</h2>
    ${result.items.length === 0 && result.suggestions ? `<p>${escapeHtml(result.suggestions.message)}</p>` : cardsHtml}
    <nav aria-label="Pagination">${prevLink} ${nextLink}</nav>
    <aside aria-label="Disclaimer"><p>${escapeHtml(result.disclaimer)}</p></aside>
  </main>
</body>
</html>`;
}

export interface SearchRouterDeps {
  pool: Pool;
  searchService?: SearchService;
}

export function createSearchRouter(deps: SearchRouterDeps): Router {
  const router = Router();
  const service = deps.searchService ?? createPostgresSearchService(deps.pool);
  const checkLimit = createSearchRateLimiter();

  function enforceRateLimit(req: Request, res: Response): boolean {
    const isAuth = Boolean(req.authUser);
    const key = isAuth ? `user:${req.authUser!.userId}` : `ip:${req.ip ?? 'unknown'}`;
    const check = checkLimit(key, isAuth);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfter));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: `Too many search requests. Please retry in ${check.retryAfter} seconds.`,
        },
      });
      return false;
    }
    return true;
  }

  router.get('/api/search', async (req: Request, res: Response) => {
    if (!enforceRateLimit(req, res)) return;
    const input = parseSearchInput(req);
    const result = await service.search(input);
    res.json(result);
  });

  // Server-rendered no-JS search page (Prompt P5, T5-12)
  router.get('/search', async (req: Request, res: Response) => {
    if (!enforceRateLimit(req, res)) return;
    const input = parseSearchInput(req);
    const result = await service.search(input);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderSsrSearchHtml(input, result));
  });

  return router;
}
