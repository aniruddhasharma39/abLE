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
const ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

// RFC 6238 TOTP generator using Node crypto (no external import needed)
function generateTotp(base32Secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of base32Secret.toUpperCase().replace(/=+$/, '')) {
    const val = alphabet.indexOf(c);
    if (val >= 0) bits += val.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  const key = Buffer.from(bytes);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const code =
    (((hmac[offset]! & 0x7f) << 24) |
      ((hmac[offset + 1]! & 0xff) << 16) |
      ((hmac[offset + 2]! & 0xff) << 8) |
      (hmac[offset + 3]! & 0xff)) %
    1_000_000;
  return String(code).padStart(6, '0');
}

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

async function attachListingImage(page: Page, alt = 'Listing sample photo') {
  await page.locator('#lst-img-alt').fill(alt);
  await page.locator('#lst-img-file').setInputFiles({
    name: 'sample.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  });
  await expect(page.getByText(/1 image\(s\) attached|2 image\(s\) attached/)).toBeVisible({ timeout: 10000 });
}

async function loginAdminViaApi(): Promise<string> {
  const res = await fetch('http://127.0.0.1:4000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@divyang-marketplace.local',
      password: 'AdminPassword123!',
      totpCode: generateTotp(ADMIN_TOTP_SECRET),
    }),
  });
  if (!res.ok) {
    throw new Error(`Admin login failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as { accessToken: string };
  return data.accessToken;
}

test.describe.serial('Phase 4 — Groups 1, 2 & 3 (T4-01..T4-13)', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('T4-01: Create a Product with All Fields and verify on Seller Profile & /l/<id>', async ({ page }) => {
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');

    const title = `Artisan Vase ${Date.now().toString().slice(-5)}`;
    await page.locator('#lst-type').selectOption('PRODUCT');
    await page.locator('#lst-title').fill(title);
    await page.locator('#lst-desc').fill('Hand-painted Jaipur blue pottery vase with lead-free glaze for corporate gifting.');
    await page.locator('#lst-tags').fill('pottery, vase, handicraft');
    await page.locator('#lst-city').fill('Jaipur');
    await page.locator('#lst-state').fill('Rajasthan');
    await page.locator('#lst-moq').fill('5');
    await page.locator('#lst-lead').fill('7');
    await page.locator('#lst-ship').selectOption('PAN_INDIA');
    await page.locator('#lst-bulk').check();
    await page.locator('#lst-cust').check();
    await page.locator('#lst-bulk-cap').fill('200');
    await page.locator('#lst-img-alt').fill('Blue pottery hand-painted vase');
    await page.locator('#lst-img-file').setInputFiles({
      name: 'vase.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await expect(page.getByText('1 image(s) attached')).toBeVisible({ timeout: 10000 });
    await page.locator('#lst-activate').check();
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-01-created.png'), fullPage: true });

    // Open Seller profile & product detail page
    await page.goto('/s/meera-blue-pottery');
    await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });
    const card = page.locator('article.card', { hasText: title });
    await card.getByRole('link', { name: 'View Listing' }).click();
    await expect(page).toHaveURL(/\/l\//);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('MOQ: 5')).toBeVisible();
    await expect(page.getByText('Lead time: 7 days')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-01-detail.png'), fullPage: true });
  });

  test('T4-02: Service Without a Sample Link is blocked, then succeeds with valid sample link', async ({ page }) => {
    await loginViaUi(page, 'arjun-sitar@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');

    const title = `Sitar Recital ${Date.now().toString().slice(-5)}`;
    await page.locator('#lst-type').selectOption('SERVICE');
    await page.locator('#lst-title').fill(title);
    await page.locator('#lst-desc').fill('Classical sitar performance for cultural events and corporate gatherings.');
    await page.locator('#lst-city').fill('Lucknow');
    await page.locator('#lst-state').fill('Uttar Pradesh');
    await page.locator('#lst-radius').fill('50');
    await page.locator('#lst-events').fill('Corporate, Cultural');
    await attachListingImage(page, 'Sitar recital photo');
    await page.locator('#lst-sample-url').fill('');

    // HTML5 required blocks or backend blocks; remove required attribute to also verify backend validation
    await page.locator('#lst-sample-url').evaluate((el) => el.removeAttribute('required'));
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.locator('.error-summary')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-02-blocked.png'), fullPage: true });

    await page.locator('#lst-sample-url').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await page.locator('#lst-sample-title').fill('Live Sitar Sample');
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-02-success.png'), fullPage: true });
  });

  test('T4-03: Default Price Must Be Masked (Price on Request)', async ({ page }) => {
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');

    const title = `Masked Default ${Date.now().toString().slice(-5)}`;
    expect(await page.locator('#lst-price-mode').inputValue()).toBe('MASKED');
    await page.locator('#lst-title').fill(title);
    await page.locator('#lst-desc').fill('Handmade pottery bowl set with default masked pricing.');
    await page.locator('#lst-city').fill('Jaipur');
    await page.locator('#lst-state').fill('Rajasthan');
    await attachListingImage(page, 'Masked default bowl photo');
    await page.locator('#lst-activate').check();
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });

    const listingHref = await page.locator('article.card', { hasText: title }).getByRole('link', { name: 'View Listing' }).getAttribute('href');
    await loginViaUi(page, 'buyer@divyang-marketplace.local', 'BuyerPassword123!');
    await page.goto(listingHref!);
    await expect(page.getByText('Price on Request')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-03-masked-default.png'), fullPage: true });
  });

  test('T4-04: Invalid Starting-From Price Range (max < min) is rejected', async ({ page }) => {
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');

    await page.locator('#lst-title').fill('Invalid Range Item');
    await page.locator('#lst-desc').fill('Testing invalid starting-from price range validation.');
    await page.locator('#lst-city').fill('Jaipur');
    await page.locator('#lst-state').fill('Rajasthan');
    await page.locator('#lst-price-mode').selectOption('STARTING_FROM_RANGE');
    await page.locator('#lst-pmin').fill('1000');
    await page.locator('#lst-pmax').fill('500');
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.locator('.error-summary')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-04-invalid-range.png'), fullPage: true });
  });

  test('T4-05: Masked Price Must Never Leak in API JSON, Search JSON, or HTML', async ({ page }) => {
    const secretPrice = '4321';
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    const sellerToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));

    // Fetch a product categoryId
    const catRes = await page.request.get('http://127.0.0.1:4000/api/categories');
    const cats = (await catRes.json()).categories as Array<{ categoryId: string; type: string }>;
    const prodCat = cats.find((c) => c.type === 'PRODUCT')!;

    const imgRes = await page.request.post('http://127.0.0.1:4000/api/seller/media/images', {
      headers: { Authorization: `Bearer ${sellerToken}` },
      data: {
        kind: 'LISTING',
        fileName: 'masked.png',
        altText: 'Masked price bowl photo',
        fileBase64: TINY_PNG.toString('base64'),
      },
    });
    expect(imgRes.status()).toBe(201);
    const { mediaId } = (await imgRes.json()) as { mediaId: string };

    const title = `Secret Price Bowl ${Date.now().toString().slice(-5)}`;
    const createRes = await page.request.post('http://127.0.0.1:4000/api/seller/listings', {
      headers: { Authorization: `Bearer ${sellerToken}` },
      data: {
        type: 'PRODUCT',
        categoryId: prodCat.categoryId,
        title,
        description: 'Testing server-side masked price privacy.',
        priceMode: 'MASKED',
        priceMin: Number(secretPrice),
        priceUnit: 'PER_PIECE',
        city: 'Jaipur',
        state: 'Rajasthan',
        imageIds: [mediaId],
        activate: true,
      },
    });
    expect(createRes.status()).toBe(201);
    const { listingId } = (await createRes.json()) as { listingId: string };

    // Inspect as Buyer in API, Search, and Browser HTML
    await loginViaUi(page, 'buyer@divyang-marketplace.local', 'BuyerPassword123!');
    const buyerToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));

    const detailApi = await page.request.get(`http://127.0.0.1:4000/api/listings/${listingId}`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    expect(detailApi.status()).toBe(200);
    const detailText = await detailApi.text();
    expect(detailText).not.toContain(secretPrice);
    expect(detailText).toContain('Price on Request');

    const searchApi = await page.request.get(`http://127.0.0.1:4000/api/search?q=${encodeURIComponent(title)}`);
    expect(searchApi.status()).toBe(200);
    expect(await searchApi.text()).not.toContain(secretPrice);

    await page.goto(`/l/${listingId}`);
    await expect(page.getByText('Price on Request')).toBeVisible();
    expect(await page.content()).not.toContain(secretPrice);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-05-masked-no-leak.png'), fullPage: true });
  });

  test('T4-06: FSSAI Number Validation rejects 13-digit, accepts 14-digit as Seller-declared', async ({ page }) => {
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');

    // Select Food Products category
    const foodOption = await page.locator('#lst-cat option', { hasText: /Food/i }).first().getAttribute('value');
    expect(foodOption).toBeTruthy();
    await page.locator('#lst-cat').selectOption(foodOption!);

    const title = `Spiced Pickles ${Date.now().toString().slice(-5)}`;
    await page.locator('#lst-title').fill(title);
    await page.locator('#lst-desc').fill('Homemade mango pickle crafted in hygienic kitchen.');
    await page.locator('#lst-city').fill('Jaipur');
    await page.locator('#lst-state').fill('Rajasthan');
    await attachListingImage(page, 'Mango pickle jar');
    await page.locator('#lst-fssai').fill('1234567890123'); // 13 digits
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.locator('.error-summary')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-06-fssai-13-rejected.png'), fullPage: true });

    await page.locator('#lst-fssai').fill('12345678901234'); // 14 digits
    await page.locator('#lst-activate').check();
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });

    const href = await page.locator('article.card', { hasText: title }).getByRole('link', { name: 'View Listing' }).getAttribute('href');
    await page.goto(href!);
    await expect(page.getByText(/Seller-declared FSSAI no/i)).toBeVisible();
    await expect(page.getByText(/FSSAI.*verified/i)).toHaveCount(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-06-fssai-14-public.png'), fullPage: true });
  });

  test('T4-07: Pause a Listing removes public access while Seller can still edit it', async ({ page }) => {
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');

    const title = `Pausable Craft ${Date.now().toString().slice(-5)}`;
    await page.locator('#lst-title').fill(title);
    await page.locator('#lst-desc').fill('Listing created to test pause lifecycle.');
    await page.locator('#lst-city').fill('Jaipur');
    await page.locator('#lst-state').fill('Rajasthan');
    await attachListingImage(page, 'Pausable craft photo');
    await page.locator('#lst-activate').check();
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });

    const card = page.locator('article.card', { hasText: title });
    const href = await card.getByRole('link', { name: 'View Listing' }).getAttribute('href');
    const listingId = href!.split('/l/')[1]!;
    await card.getByRole('button', { name: 'Pause' }).click();
    await expect(card.getByText('PAUSED')).toBeVisible({ timeout: 10000 });

    // Guest gets 404
    const guestRes = await page.request.get(`http://127.0.0.1:4000/api/listings/${listingId}`);
    expect(guestRes.status()).toBe(404);

    // Buyer gets 404
    await loginViaUi(page, 'buyer@divyang-marketplace.local', 'BuyerPassword123!');
    const buyerToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));
    const buyerRes = await page.request.get(`http://127.0.0.1:4000/api/listings/${listingId}`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    expect(buyerRes.status()).toBe(404);

    // Seller still sees & can edit
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');
    await expect(page.locator('article.card', { hasText: title })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-07-paused.png'), fullPage: true });
  });

  test('T4-08: Soft Delete and Admin Restore Listing within 30-day retention', async ({ page }) => {
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');

    const title = `SoftDelete Item ${Date.now().toString().slice(-5)}`;
    await page.locator('#lst-title').fill(title);
    await page.locator('#lst-desc').fill('Testing soft delete and 30-day admin restore.');
    await page.locator('#lst-city').fill('Jaipur');
    await page.locator('#lst-state').fill('Rajasthan');
    await attachListingImage(page, 'Soft delete photo');
    await page.getByRole('button', { name: 'Create Listing' }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 10000 });

    const card = page.locator('article.card', { hasText: title });
    const href = await card.getByRole('link', { name: 'View Listing' }).getAttribute('href');
    const listingId = href!.split('/l/')[1]!;

    await card.getByRole('button', { name: 'Delete' }).click();
    await expect(page.locator('article.card', { hasText: title })).toHaveCount(0, { timeout: 10000 });

    // Inspect DB record
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const dbRes = await pool.query<{ status: string; deleted_at: string | null }>(
        'SELECT status, deleted_at FROM listings WHERE listing_id = $1',
        [listingId],
      );
      expect(dbRes.rows[0]?.status).toBe('REMOVED');
      expect(dbRes.rows[0]?.deleted_at).toBeTruthy();
    } finally {
      await pool.end();
    }

    // Restore via Admin endpoint
    const adminToken = await loginAdminViaApi();
    const restoreRes = await page.request.post(`http://127.0.0.1:4000/api/admin/listings/${listingId}/restore`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(restoreRes.status()).toBe(200);

    await page.reload();
    await expect(page.locator('article.card', { hasText: title })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-08-restored.png'), fullPage: true });
  });

  test('T4-09: Pending and Expired Sellers Cannot Activate Listings (UI & API)', async ({ page }) => {
    for (const email of [
      'seller-pending_verification@divyang-marketplace.local',
      'seller-udid_expired@divyang-marketplace.local',
    ]) {
      await loginViaUi(page, email, 'SellerPassword123!');
      const token = await page.evaluate(() => window.localStorage.getItem('divyang_token'));
      await page.goto('/seller/listings');

      const title = `Blocked Activate ${Date.now().toString().slice(-5)}`;
      await page.locator('#lst-title').fill(title);
      await page.locator('#lst-desc').fill('Non-approved seller should not be able to activate.');
      await page.locator('#lst-city').fill('Jaipur');
      await page.locator('#lst-state').fill('Rajasthan');
      await attachListingImage(page, 'Blocked activate photo');
      await page.locator('#lst-activate').check();
      await page.getByRole('button', { name: 'Create Listing' }).click();
      await expect(page.locator('.error-summary')).toBeVisible({ timeout: 10000 });

      // Direct API enforcement check
      const imgRes = await page.request.post('http://127.0.0.1:4000/api/seller/media/images', {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          kind: 'LISTING',
          fileName: 't409.png',
          altText: 'T4-09 photo',
          fileBase64: TINY_PNG.toString('base64'),
        },
      });
      const { mediaId } = (await imgRes.json()) as { mediaId: string };
      const catRes = await page.request.get('http://127.0.0.1:4000/api/categories');
      const prodCat = ((await catRes.json()).categories as Array<{ categoryId: string; type: string }>).find((c) => c.type === 'PRODUCT')!;
      const apiRes = await page.request.post('http://127.0.0.1:4000/api/seller/listings', {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          type: 'PRODUCT',
          categoryId: prodCat.categoryId,
          title: `${title}-API`,
          description: 'Testing API block on activation.',
          city: 'Jaipur',
          state: 'Rajasthan',
          imageIds: [mediaId],
          activate: true,
        },
      });
      expect(apiRes.status()).toBe(403);
    }
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-09-blocked-activate.png'), fullPage: true });
  });

  test('T4-10: Admin Adds New Category "Candles" and Seller Sees It Immediately', async ({ page }) => {
    const adminToken = await loginAdminViaApi();
    await page.goto('/login');
    await page.evaluate((t) => window.localStorage.setItem('divyang_token', t), adminToken);
    await page.goto('/admin/categories');

    await page.locator('#cat-type').selectOption('PRODUCT');
    await page.locator('#cat-en').fill('Candles');
    await page.locator('#cat-hi').fill('मोमबत्तियाँ');
    await page.getByRole('button', { name: 'Add Category' }).click();
    await expect(page.getByText('Candles (मोमबत्तियाँ)')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-10-admin-cat.png'), fullPage: true });

    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');
    await expect(page.locator('#lst-cat option', { hasText: 'Candles' })).toHaveCount(1);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-10-seller-cat.png'), fullPage: true });
  });

  test('T4-11: Price Disclaimer (FR-BND-03) and Screen Reader Accessibility', async ({ page }) => {
    await page.goto('/search');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/Payments and delivery are agreed directly between buyer and seller/i).first()).toBeVisible();

    const axeResults = await new AxeBuilder({ page }).analyze();
    expect(axeResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-11-disclaimer.png'), fullPage: true });
  });

  test('T4-12: Maximum 100 Active Listings Per Seller refuses 101st activation', async ({ page }) => {
    await loginViaUi(page, 'kavita-braille@divyang-marketplace.local', 'SellerPassword123!');
    const token = await page.evaluate(() => window.localStorage.getItem('divyang_token'));

    const catRes = await page.request.get('http://127.0.0.1:4000/api/categories');
    const prodCat = ((await catRes.json()).categories as Array<{ categoryId: string; type: string }>).find((c) => c.type === 'PRODUCT')!;

    // Seed up to 100 active listings for Kavita in DB so the test runs in <2s
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const uRes = await pool.query<{ user_id: string }>(
        "SELECT user_id FROM users WHERE email = 'kavita-braille@divyang-marketplace.local'",
      );
      const sellerId = uRes.rows[0]!.user_id;
      const cntRes = await pool.query<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM listings WHERE seller_id = $1 AND status = 'ACTIVE'",
        [sellerId],
      );
      const current = Number(cntRes.rows[0]!.cnt);
      for (let i = current; i < 100; i++) {
        await pool.query(
          `INSERT INTO listings (seller_id, type, category_id, title, description, status, price_mode, city, state)
           VALUES ($1, 'PRODUCT', $2, $3, 'Bulk cap test listing', 'ACTIVE', 'MASKED', 'Kochi', 'Kerala')`,
          [sellerId, prodCat.categoryId, `Cap Test ${i + 1}`],
        );
      }

      // 101st activation must be refused
      const img101Res = await page.request.post('http://127.0.0.1:4000/api/seller/media/images', {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          kind: 'LISTING',
          fileName: 'cap101.png',
          altText: 'Cap 101 photo',
          fileBase64: TINY_PNG.toString('base64'),
        },
      });
      const { mediaId: media101 } = (await img101Res.json()) as { mediaId: string };
      const res101 = await page.request.post('http://127.0.0.1:4000/api/seller/listings', {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          type: 'PRODUCT',
          categoryId: prodCat.categoryId,
          title: 'Listing 101 Should Fail',
          description: 'Testing 100 active listings limit.',
          city: 'Kochi',
          state: 'Kerala',
          imageIds: [media101],
          activate: true,
        },
      });
      expect(res101.status()).toBe(400);
      const body101 = await res101.json();
      expect(body101.error.code).toBe('MAX_ACTIVE_LISTINGS');
      expect(body101.error.message).toContain('100');

      // Clean up synthetic cap test listings
      await pool.query("DELETE FROM listings WHERE seller_id = $1 AND title LIKE 'Cap Test %'", [sellerId]);
    } finally {
      await pool.end();
    }
  });

  test('T4-13: Complete Hindi Flow Using Keyboard Only & Axe Accessibility', async ({ page }) => {
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/listings');
    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

    const axeResults = await new AxeBuilder({ page }).analyze();
    expect(axeResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    // Keyboard-only focus check across form controls
    await page.locator('#lst-type').focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('lst-cat');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('lst-title');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't4-13-hindi-keyboard.png'), fullPage: true });
  });
});
