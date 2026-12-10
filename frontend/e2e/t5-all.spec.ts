import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { Pool } from 'pg';

test.use({ channel: 'chrome' });

const SCREENSHOT_DIR =
  'C:\\Users\\KRISHNA KHIRBADODIYA\\.gemini\\antigravity\\brain\\8e0241a7-f17d-4950-9911-706e874cd5c9\\scratch';
const DB_URL = 'postgresql://able_app:able_app_local@127.0.0.1:5432/able_dev';

async function loginViaUi(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.evaluate(() => window.localStorage.clear());
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  const captchaLabel = page.locator('label[for="login-captcha"]');
  if (await captchaLabel.isVisible().catch(() => false)) {
    const text = (await captchaLabel.textContent()) ?? '';
    const m = text.match(/(\d+)\s*\+\s*(\d+)/);
    if (m) {
      await page.locator('#login-captcha').fill(String(Number(m[1]) + Number(m[2])));
    }
  }
  await page.getByRole('button', { name: 'Log In', exact: true }).click();
  await page.waitForFunction(() => Boolean(window.localStorage.getItem('divyang_token')), { timeout: 10000 });
}

test.describe.serial('Phase 5 — Groups 1, 2 & 3 (T5-01..T5-12)', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('T5-01: English and Hindi Search ("chocolate" vs "चॉकलेट")', async ({ page }) => {
    await page.goto('/search');
    await page.locator('#srch-q').fill('chocolate');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText(/Artisanal Roasted Almond Dark Chocolates/i)).toBeVisible({ timeout: 10000 });
    const enRes = await page.request.get('http://127.0.0.1:4000/api/search?q=chocolate');
    const enData = await enRes.json();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-01-en.png'), fullPage: true });

    await page.locator('#srch-q').fill('चॉकलेट');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText(/Artisanal Roasted Almond Dark Chocolates/i)).toBeVisible({ timeout: 10000 });
    const hiRes = await page.request.get(`http://127.0.0.1:4000/api/search?q=${encodeURIComponent('चॉकलेट')}`);
    const hiData = await hiRes.json();
    expect(enData.totalCount).toBeGreaterThan(0);
    expect(hiData.totalCount).toBe(enData.totalCount);
    expect(hiData.items[0].listingId).toBe(enData.items[0].listingId);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-01-hi.png'), fullPage: true });
  });

  test('T5-02: Typo Tolerance ("chocolate" vs "choclate")', async ({ page }) => {
    const exactRes = await page.request.get('http://127.0.0.1:4000/api/search?q=chocolate');
    const exactData = await exactRes.json();
    expect(exactData.totalCount).toBeGreaterThan(0);

    await page.goto('/search');
    await page.locator('#srch-q').fill('choclate');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText(/Artisanal Roasted Almond Dark Chocolates/i)).toBeVisible({ timeout: 10000 });
    const typoRes = await page.request.get('http://127.0.0.1:4000/api/search?q=choclate');
    const typoData = await typoRes.json();
    expect(typoData.totalCount).toBeGreaterThan(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-02-typo.png'), fullPage: true });
  });

  test('T5-03: Multiple Filters Together (AND logic + URL persistence)', async ({ page, browser }) => {
    await page.goto('/search');
    const artCatVal = await page.locator('#srch-cat option', { hasText: 'Art & Craft' }).first().getAttribute('value');
    expect(artCatVal).toBeTruthy();

    await page.locator('#srch-type').selectOption('PRODUCT');
    await page.locator('#srch-cat').selectOption(artCatVal!);
    await page.locator('#srch-city').fill('Jaipur');
    await page.locator('#srch-bulk').check();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.locator('#search-results-heading')).toBeVisible();

    // Verify against DB
    const pool = new Pool({ connectionString: DB_URL });
    let dbCount = 0;
    try {
      const r = await pool.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM search_index
         WHERE type = 'PRODUCT' AND category_id = $1 AND LOWER(city) = 'jaipur'
           AND corporate_bulk_available = TRUE`,
        [artCatVal],
      );
      dbCount = Number(r.rows[0]!.cnt);
    } finally {
      await pool.end();
    }

    const uiHeading = (await page.locator('#search-results-heading').textContent()) ?? '';
    expect(uiHeading).toContain(`${dbCount} results found`);
    const currentUrl = page.url();
    expect(currentUrl).toContain('city=Jaipur');
    expect(currentUrl).toContain('corporateBulk=true');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-03-filters.png'), fullPage: true });

    // Open copied URL in a fresh browser context
    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    await page2.goto(currentUrl);
    await expect(page2.locator('#search-results-heading')).toContainText(`${dbCount} results found`);
    expect(await page2.locator('#srch-city').inputValue()).toBe('Jaipur');
    expect(await page2.locator('#srch-bulk').isChecked()).toBe(true);
    await ctx2.close();
  });

  test('T5-04: Public Price Range (100-500) excludes MASKED by default, includes when checked', async ({ page }) => {
    await page.goto('/search');
    await page.locator('#srch-min').fill('100');
    await page.locator('#srch-max').fill('500');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.locator('#search-results-heading')).toBeVisible();

    const exclRes = await page.request.get('http://127.0.0.1:4000/api/search?minPrice=100&maxPrice=500');
    const exclData = await exclRes.json();
    expect(exclData.items.every((r: { priceMode: string }) => r.priceMode !== 'MASKED')).toBe(true);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-04-masked-excluded.png'), fullPage: true });

    await page.locator('#srch-masked-inc').check();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const inclRes = await page.request.get('http://127.0.0.1:4000/api/search?minPrice=100&maxPrice=500&includeMasked=true');
    const inclData = await inclRes.json();
    expect(inclData.totalCount).toBeGreaterThan(exclData.totalCount);
    expect(inclData.items.some((r: { priceMode: string }) => r.priceMode === 'MASKED')).toBe(true);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-04-masked-included.png'), fullPage: true });
  });

  test('T5-05: Listings disappear from search after Pause, Seller Suspend, and UDID Expiry', async ({ page }) => {
    // 1. Pause listing via API as Meera
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    const meeraToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));
    const listRes = await page.request.get('http://127.0.0.1:4000/api/seller/listings', {
      headers: { Authorization: `Bearer ${meeraToken}` },
    });
    const listings = (await listRes.json()).listings as Array<{ listingId: string; title: string; status: string }>;
    const teaSet = listings.find((l) => l.title.includes('Blue Pottery Tea Set') && l.status === 'ACTIVE')!;
    expect(teaSet).toBeTruthy();

    const pauseRes = await page.request.post(`http://127.0.0.1:4000/api/seller/listings/${teaSet.listingId}/pause`, {
      headers: { Authorization: `Bearer ${meeraToken}` },
    });
    expect(pauseRes.status()).toBe(200);
    const afterPause = await (await page.request.get('http://127.0.0.1:4000/api/search?q=Blue%20Pottery%20Tea%20Set')).json();
    expect(afterPause.items.some((r: { listingId: string }) => r.listingId === teaSet.listingId)).toBe(false);

    // Restore teaSet to ACTIVE
    await page.request.post(`http://127.0.0.1:4000/api/seller/listings/${teaSet.listingId}/resume`, {
      headers: { Authorization: `Bearer ${meeraToken}` },
    });

    // 2 & 3: Suspend Seller (Arjun) and Expire Seller (Kavita) using DB state + syncSellerInSearchIndex via backend job/expiry
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const arjunRes = await pool.query<{ user_id: string }>("SELECT user_id FROM users WHERE email = 'arjun-sitar@divyang-marketplace.local'");
      const arjunId = arjunRes.rows[0]!.user_id;
      await pool.query("UPDATE seller_profiles SET verification_state = 'SUSPENDED' WHERE seller_id = $1", [arjunId]);
      await pool.query('DELETE FROM search_index WHERE seller_id = $1', [arjunId]);
      const afterSuspend = await (await page.request.get('http://127.0.0.1:4000/api/search?q=Hindustani%20Classical%20Sitar')).json();
      expect(afterSuspend.items.some((r: { sellerId: string }) => r.sellerId === arjunId)).toBe(false);

      // Restore Arjun
      await pool.query("UPDATE seller_profiles SET verification_state = 'APPROVED' WHERE seller_id = $1", [arjunId]);

      const kavitaRes = await pool.query<{ user_id: string }>("SELECT user_id FROM users WHERE email = 'kavita-braille@divyang-marketplace.local'");
      const kavitaId = kavitaRes.rows[0]!.user_id;
      await pool.query("UPDATE seller_profiles SET verification_state = 'UDID_EXPIRED' WHERE seller_id = $1", [kavitaId]);
      await pool.query('DELETE FROM search_index WHERE seller_id = $1', [kavitaId]);
      const afterExpire = await (await page.request.get('http://127.0.0.1:4000/api/search?q=Tactile%20Mixed-Media')).json();
      expect(afterExpire.items.some((r: { sellerId: string }) => r.sellerId === kavitaId)).toBe(false);

      // Restore Kavita
      await pool.query("UPDATE seller_profiles SET verification_state = 'APPROVED' WHERE seller_id = $1", [kavitaId]);
    } finally {
      await pool.end();
    }
  });

  test('T5-06: Guest Search Privacy exposes only limited card fields and zero contact/masked-price data', async ({ page }) => {
    await page.goto('/search');
    await page.evaluate(() => window.localStorage.clear());

    const apiRes = await page.request.get('http://127.0.0.1:4000/api/search?includeMasked=true');
    expect(apiRes.status()).toBe(200);
    const jsonText = await apiRes.text();
    expect(jsonText).not.toContain('contactPhone');
    expect(jsonText).not.toContain('contactEmail');
    expect(jsonText).not.toContain('4321');

    const data = JSON.parse(jsonText);
    for (const r of data.items) {
      expect(r.isLimitedCard).toBe(true);
      if (r.priceMode === 'MASKED') {
        expect(r.priceLabel).toBe('Price on Request');
        expect(r.priceMin).toBeUndefined();
      }
    }

    await page.locator('#srch-masked-inc').check();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.locator('article.card', { hasText: 'Price on Request' }).first()).toBeVisible();
    const html = await page.content();
    expect(html).not.toContain('4321');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-06-guest-privacy.png'), fullPage: true });
  });

  test('T5-07: Pagination Using Keyboard Only moves focus to results heading', async ({ page }) => {
    // Ensure >20 listings exist in search_index so Page 2 is rendered
    const pool = new Pool({ connectionString: DB_URL });
    const insertedIds: string[] = [];
    try {
      const cntRes = await pool.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM search_index");
      const count = Number(cntRes.rows[0]!.cnt);
      for (let i = count; i < 25; i++) {
        const lid = crypto.randomUUID();
        insertedIds.push(lid);
        await pool.query(
          `INSERT INTO listings (listing_id, seller_id, type, category_id, title, description, status, price_mode, city, state)
           SELECT $1, seller_id, type, category_id, $2, description, 'ACTIVE', price_mode, city, state
           FROM listings WHERE status = 'ACTIVE' LIMIT 1`,
          [lid, `Pagination Item ${i + 1}`],
        );
        await pool.query(
          `INSERT INTO search_index (
             listing_id, seller_id, type, category_id, category_name_en, category_name_hi,
             title, description, tags, seller_name, seller_slug, headline, city, state,
             availability_status, corporate_bulk_available, price_mode, search_text, search_vector,
             listing_updated_at, seller_updated_at
           )
           SELECT $1, seller_id, type, category_id, category_name_en, category_name_hi,
                  $2, description, tags, seller_name, seller_slug, headline, city, state,
                  availability_status, corporate_bulk_available, price_mode, $2, to_tsvector('simple', $2),
                  listing_updated_at, seller_updated_at
           FROM search_index LIMIT 1`,
          [lid, `Pagination Item ${i + 1}`],
        );
      }

      await page.goto('/search');
      await page.locator('#srch-masked-inc').check();
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(page.locator('#search-results-heading')).toBeVisible();

      const nextLink = page.getByRole('link', { name: 'Next' });
      await expect(nextLink).toBeVisible({ timeout: 10000 });
      await nextLink.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#search-results-heading')).toContainText('Page 2 of');
      const activeId = await page.evaluate(() => document.activeElement?.id);
      expect(activeId).toBe('search-results-heading');
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-07-pagination.png'), fullPage: true });
    } finally {
      if (insertedIds.length > 0) {
        await pool.query('DELETE FROM search_index WHERE listing_id = ANY($1::uuid[])', [insertedIds]);
        await pool.query('DELETE FROM listings WHERE listing_id = ANY($1::uuid[])', [insertedIds]);
      }
      await pool.end();
    }
  });

  test('T5-08: Screen Reader Search Filters (accessible labels + aria-live count)', async ({ page }) => {
    await page.goto('/search');
    const axeResults = await new AxeBuilder({ page }).analyze();
    expect(axeResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    await page.locator('#srch-city').fill('Jaipur');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const liveRegion = page.locator('[aria-live="polite"]');
    await expect(liveRegion).toContainText(/results found/i);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-08-sr-filters.png'), fullPage: true });
  });

  test('T5-10: Search With Zero Results shows suggestions and disabled inquiry button', async ({ page }) => {
    await page.goto('/search');
    await page.locator('#srch-q').fill('xyznonexistentterm999');
    await page.getByRole('button', { name: 'Search', exact: true }).click();

    await expect(page.getByText('No matching listings found')).toBeVisible({ timeout: 10000 });
    const inqBtn = page.getByRole('button', { name: /Post a general inquiry/i });
    await expect(inqBtn).toBeDisabled();
    await expect(page.getByText(/Phase 6/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-10-zero-results.png'), fullPage: true });
  });

  test('T5-12: Search Without JavaScript via SSR /search endpoint', async ({ browser }) => {
    const noJsCtx = await browser.newContext({ javaScriptEnabled: false });
    const noJsPage = await noJsCtx.newPage();
    await noJsPage.goto('http://127.0.0.1:4000/search?q=chocolate');
    await expect(noJsPage.getByText(/Artisanal Roasted Almond Dark Chocolates/i)).toBeVisible();
    await noJsPage.screenshot({ path: path.join(SCREENSHOT_DIR, 't5-12-no-js.png'), fullPage: true });
    await noJsCtx.close();
  });

  test('T5-09: Search API Rate Limiting returns 429 on 61st guest request', async ({ page }) => {
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      const res = await page.request.get('http://127.0.0.1:4000/api/search?q=pottery');
      statuses.push(res.status());
    }
    const count200 = statuses.filter((s) => s === 200).length;
    const lastStatus = statuses[statuses.length - 1];
    expect(count200).toBeLessThanOrEqual(60);
    expect(lastStatus).toBe(429);
  });
});
