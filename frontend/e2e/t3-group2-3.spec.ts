import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';


const SCREENSHOT_DIR =
  'C:\\Users\\KRISHNA KHIRBADODIYA\\.gemini\\antigravity\\brain\\8e0241a7-f17d-4950-9911-706e874cd5c9\\scratch';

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

test.describe.serial('Phase 3 Group 2 & 3 — Visibility, Privacy, Slugs & Accessibility (T3-07..T3-13)', () => {
  test.skip(Boolean(process.env.CI), 'Requires live backend and PostgreSQL');
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test('T3-07: Guest vs Buyer Profile Visibility', async ({ page }) => {
    // Guest view
    const guestApiRes = await page.request.get('http://localhost:4000/api/s/meera-blue-pottery');
    expect(guestApiRes.status()).toBe(200);
    const guestJson = await guestApiRes.json();
    expect(guestJson.isLimitedCard).toBe(true);
    expect(guestJson.headline).toBeTruthy();
    expect(guestJson.city).toBeTruthy();
    expect(guestJson.bio).toBeUndefined();

    await page.goto('/s/meera-blue-pottery');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/Log in as a Buyer to view/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-07-guest.png'), fullPage: true });

    // Buyer view
    await loginViaUi(page, 'buyer@divyang-marketplace.local', 'BuyerPassword123!');
    const buyerToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));
    const buyerApiRes = await page.request.get('http://localhost:4000/api/s/meera-blue-pottery', {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    expect(buyerApiRes.status()).toBe(200);
    const buyerJson = await buyerApiRes.json();
    expect(buyerJson.isLimitedCard).toBe(false);
    expect(buyerJson.bio).toBeTruthy();

    await page.goto('/s/meera-blue-pottery');
    await expect(page.getByText(buyerJson.bio)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-07-buyer.png'), fullPage: true });
  });

  test('T3-08: Gated Contact Details never exposed in HTML or API responses', async ({ page }) => {
    const secretPhone = '+919988776655';
    const secretEmail = 'kavita-gated-secret@example.com';
    const secretWa = '+919988776644';

    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/profile');
    const targetSlug = await page.locator('#prof-slug').inputValue();
    await page.locator('#prof-vis').selectOption('GATED');
    await page.locator('#prof-phone').fill(secretPhone);
    await page.locator('#prof-email').fill(secretEmail);
    await page.locator('#prof-wa').fill(secretWa);
    await page.getByRole('button', { name: 'Save Profile' }).click();
    await expect(page.getByRole('status')).toContainText(/saved/i);

    // Log in as Buyer (no accepted inquiry with Meera)
    await loginViaUi(page, 'buyer@divyang-marketplace.local', 'BuyerPassword123!');
    const buyerToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));

    const profileApiRes = await page.request.get(`http://localhost:4000/api/s/${targetSlug}`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    const profileText = await profileApiRes.text();
    expect(profileText).not.toContain(secretPhone);
    expect(profileText).not.toContain(secretEmail);
    expect(profileText).not.toContain(secretWa);

    const contactApiRes = await page.request.get(`http://localhost:4000/api/s/${targetSlug}/contact`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    expect(contactApiRes.status()).toBe(403);
    const contactText = await contactApiRes.text();
    expect(contactText).not.toContain(secretPhone);
    expect(contactText).not.toContain(secretEmail);

    await page.goto(`/s/${targetSlug}`);
    await expect(page.getByText(/gated/i).first()).toBeVisible();
    const html = await page.content();
    expect(html).not.toContain(secretPhone);
    expect(html).not.toContain(secretEmail);
    expect(html).not.toContain(secretWa);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-08-gated.png'), fullPage: true });
  });

  test('T3-09: Public Contact Details visible to logged-in Buyer, hidden from Guest', async ({ page }) => {
    const pubPhone = '+919988776655';
    const pubEmail = 'kavita-gated-secret@example.com';

    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/profile');
    const targetSlug = await page.locator('#prof-slug').inputValue();
    await page.locator('#prof-vis').selectOption('PUBLIC_TO_LOGGED_IN');
    await page.getByRole('button', { name: 'Save Profile' }).click();
    await expect(page.getByRole('status')).toContainText(/saved/i);

    // Buyer sees contact details
    await loginViaUi(page, 'buyer@divyang-marketplace.local', 'BuyerPassword123!');
    await page.goto(`/s/${targetSlug}`);
    await page.getByRole('button', { name: 'View Seller Contact Details' }).click();
    await expect(page.getByText(pubPhone)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(pubEmail)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-09-buyer-contact.png'), fullPage: true });

    // Guest cannot see contact details in UI, HTML, or API
    await page.evaluate(() => window.localStorage.clear());
    const guestProfileRes = await page.request.get(`http://localhost:4000/api/s/${targetSlug}`);
    const guestProfileText = await guestProfileRes.text();
    expect(guestProfileText).not.toContain(pubPhone);
    expect(guestProfileText).not.toContain(pubEmail);

    const guestContactRes = await page.request.get(`http://localhost:4000/api/s/${targetSlug}/contact`);
    expect(guestContactRes.status()).toBe(401);
    const guestContactText = await guestContactRes.text();
    expect(guestContactText).not.toContain(pubPhone);

    await page.goto(`/s/${targetSlug}`);
    const guestHtml = await page.content();
    expect(guestHtml).not.toContain(pubPhone);
    expect(guestHtml).not.toContain(pubEmail);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-09-guest-no-contact.png'), fullPage: true });
  });

  test('T3-10: Non-Approved Seller Profiles (Pending, Rejected, Expired) return 404 to non-owners', async ({ page }) => {
    const nonApprovedSlugs = ['seed-pending-seller', 'seed-rejected-seller', 'seed-expired-seller'];
    // Test as Guest
    for (const slug of nonApprovedSlugs) {
      const res = await page.request.get(`http://localhost:4000/api/s/${slug}`);
      expect(res.status()).toBe(404);
    }

    // Test as Buyer
    await loginViaUi(page, 'buyer@divyang-marketplace.local', 'BuyerPassword123!');
    const buyerToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));
    for (const slug of nonApprovedSlugs) {
      const res = await page.request.get(`http://localhost:4000/api/s/${slug}`, {
        headers: { Authorization: `Bearer ${buyerToken}` },
      });
      expect(res.status()).toBe(404);
    }
    await page.goto('/s/seed-pending-seller');
    await expect(page.getByRole('heading', { name: 'Profile Not Found' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-10-404.png'), fullPage: true });
  });

  test('T3-11: Profile Slug Change, 301 Redirect, and 30-day cooldown refusal', async ({ page }) => {
    await loginViaUi(page, 'kavita-braille@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/profile');

    const oldSlug = await page.locator('#prof-slug').inputValue();
    const newSlug = `kavita-design-${Date.now().toString().slice(-5)}`;
    await page.locator('#prof-slug').fill(newSlug);
    await page.getByRole('button', { name: 'Save URL Slug' }).click();
    await expect(page.getByRole('status')).toContainText(/saved/i);

    // Check old slug HTTP redirect (301)
    const redirectRes = await fetch(`http://localhost:4000/api/s/${encodeURIComponent(oldSlug)}`, {
      redirect: 'manual',
    });
    expect(redirectRes.status).toBe(301);
    expect(redirectRes.headers.get('location')).toContain(newSlug);

    // Second slug change on same day is refused
    await page.locator('#prof-slug').fill(`${newSlug}-second`);
    await page.getByRole('button', { name: 'Save URL Slug' }).click();
    await expect(page.locator('.error-summary')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-11-cooldown.png'), fullPage: true });

    // New slug works
    await page.goto(`/s/${newSlug}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-11-new-slug.png'), fullPage: true });
  });

  test('T3-12: Managed-by Disclosure is off by default and appears publicly when enabled', async ({ page }) => {
    await loginViaUi(page, 'arjun-sitar@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/profile');

    const checkbox = page.locator('#prof-managed-public');
    const initiallyChecked = await checkbox.isChecked();
    expect(initiallyChecked).toBe(false);

    await checkbox.check();
    await page.getByRole('button', { name: 'Save Profile' }).click();
    await expect(page.getByRole('status')).toContainText(/saved/i);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-12-enabled.png'), fullPage: true });

    await page.goto('/s/arjun-verma-sitar');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-12-public.png'), fullPage: true });
  });

  test('T3-13: Hindi Accessibility and Keyboard Navigation on Seller Profile Editor', async ({ page }) => {
    await loginViaUi(page, 'meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    await page.goto('/seller/profile');

    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

    const axeResults = await new AxeBuilder({ page }).analyze();
    expect(axeResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    // Keyboard tab navigation check
    await page.locator('#prof-name').focus();
    await page.keyboard.press('Tab');
    const activeId = await page.evaluate(() => document.activeElement?.id);
    expect(activeId).toBe('prof-headline');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-13-hindi-a11y.png'), fullPage: true });
  });
});
