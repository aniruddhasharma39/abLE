import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { Pool } from 'pg';

test.use({ channel: 'chrome' });

const SCREENSHOT_DIR =
  'C:\\Users\\KRISHNA KHIRBADODIYA\\.gemini\\antigravity\\brain\\8e0241a7-f17d-4950-9911-706e874cd5c9\\scratch';
const DB_URL = 'postgresql://able_app:able_app_local@127.0.0.1:5432/able_dev';
const BACKEND_DIR = 'C:\\Users\\KRISHNA KHIRBADODIYA\\Desktop\\AcroProjects\\aBLE\\abLE\\backend';

async function loginViaUi(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.evaluate(() => window.localStorage.clear());
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  const captchaLabel = page.locator('label[for="login-captcha"]');
  if (await captchaLabel.isVisible().catch(() => false)) {
    const text = (await captchaLabel.textContent()) ?? '';
    const m = text.match(/(\d+)\s*\+\s*(\d+)/);
    if (m) {
      await page.locator('#login-captcha').fill(String(Number(m[1]) + Number(m[2])));
    }
  }
  await page.locator('form button[type="submit"]').click();
  await page.waitForFunction(() => Boolean(window.localStorage.getItem('divyang_token')), { timeout: 10000 });
}

async function loginViaApi(email: string, password: string): Promise<{ token: string; userId: string }> {
  const res = await fetch('http://127.0.0.1:4000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`Login failed for ${email}: ${res.status}`);
  const data = (await res.json()) as { accessToken: string; userId: string };
  return { token: data.accessToken, userId: data.userId };
}

test.describe.serial('Phase 6 — Groups 1, 2 & 3 (T6-01..T6-15)', () => {
  let buyer1Email = '';
  let buyer1Id = '';
  let buyer2Email = '';
  let gatedSellerEmail = 'arjun-sitar@divyang-marketplace.local';
  let gatedSellerId = '';
  let gatedListingId = '';
  let t601InquiryId = '';
  const sellerPhone = '+919811122233';
  const sellerEmail = 'arjun-gated-contact@example.com';
  const sellerWa = '+919811122244';

  test.beforeAll(async () => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const pool = new Pool({ connectionString: DB_URL });
    try {
      // Create 2 clean verified Buyer accounts (>48h old so they have 5/day quota)
      const { userId: arjunId } = await loginViaApi(gatedSellerEmail, 'SellerPassword123!');
      gatedSellerId = arjunId;

      const lRes = await pool.query<{ listing_id: string }>(
        "SELECT listing_id FROM listings WHERE seller_id = $1 AND status = 'ACTIVE' LIMIT 1",
        [gatedSellerId],
      );
      gatedListingId = lRes.rows[0]!.listing_id;

      // Ensure Arjun is GATED with phone/email/whatsapp configured via API
      const { token: sellerToken } = await loginViaApi(gatedSellerEmail, 'SellerPassword123!');
      await fetch('http://127.0.0.1:4000/api/seller/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerToken}` },
        body: JSON.stringify({
          contactVisibility: 'GATED',
          contactPhone: sellerPhone,
          contactEmail: sellerEmail,
          contactWhatsapp: sellerWa,
        }),
      });

      const buyerSample = await pool.query<{ password_hash: string }>(
        "SELECT password_hash FROM users WHERE email = 'buyer@divyang-marketplace.local'",
      );
      const pwHash = buyerSample.rows[0]!.password_hash;

      for (const idx of [1, 2]) {
        const email = `t6-buyer${idx}-${Date.now()}@divyang-marketplace.local`;
        const uRes = await pool.query<{ user_id: string }>(
          `INSERT INTO users (role, email, email_verified, mobile, mobile_verified, password_hash, display_name, buyer_type, account_status, preferred_language, city, state, created_at)
           VALUES ('BUYER', $1, TRUE, $2, TRUE, $3, $4, 'INDIVIDUAL', 'ACTIVE', 'en', 'Jaipur', 'Rajasthan', NOW() - INTERVAL '3 days')
           RETURNING user_id`,
          [email, `+9190${idx}${crypto.randomInt(1000000, 9999999)}`, pwHash, `T6 Buyer ${idx}`],
        );
        if (idx === 1) {
          buyer1Email = email;
          buyer1Id = uRes.rows[0]!.user_id;
        } else {
          buyer2Email = email;
        }
      }
    } finally {
      await pool.end();
    }
  });

  test('T6-01: Submit an inquiry to a Gated Seller', async ({ page }) => {
    await loginViaUi(page, buyer1Email, 'BuyerPassword123!');
    await page.goto(`/l/${gatedListingId}`);

    await page.locator('#inq-need').selectOption('INDIVIDUAL');
    if (await page.locator('#inq-qty').isVisible().catch(() => false)) {
      await page.locator('#inq-qty').fill('1');
    }
    const futureDate = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
    if (await page.locator('#inq-date').isVisible().catch(() => false)) {
      await page.locator('#inq-date').fill(futureDate);
    }
    await page.locator('#inq-city').fill('Jaipur');
    await page.locator('#inq-state').fill('Rajasthan');
    await page.locator('#inq-chan').selectOption('email');
    await page.locator('#inq-msg').fill('Looking to book a classical sitar performance for our upcoming family cultural event in Jaipur.');
    await page.locator('#inq-consent').check();

    const [inqRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/inquiries') && r.request().method() === 'POST'),
      page.getByRole('button', { name: 'Submit Inquiry' }).click(),
    ]);
    expect(inqRes.status()).toBe(201);
    const inqData = await inqRes.json();
    expect(inqData.state).toBe('SUBMITTED');
    t601InquiryId = inqData.inquiryId;
    await expect(page.getByText(/Inquiry submitted/i)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-01-submitted.png'), fullPage: true });

    // Seller inspects inbox & outbox notification (no buyer email/phone in notification)
    await loginViaUi(page, gatedSellerEmail, 'SellerPassword123!');
    await page.goto('/seller/inquiries');
    await expect(page.getByText(/family cultural event in Jaipur/i).first()).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-01-seller-inbox.png'), fullPage: true });

    const outboxRes = await page.request.get('http://127.0.0.1:4000/api/dev/outbox');
    const outboxText = await outboxRes.text();
    expect(outboxText).not.toContain(buyer1Email);
  });

  test('T6-02: Verify contact is hidden before acceptance (UI, HTML, API)', async ({ page }) => {
    await loginViaUi(page, buyer1Email, 'BuyerPassword123!');
    const buyerToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));

    const profApi = await page.request.get('http://127.0.0.1:4000/api/s/arjun-verma-sitar', {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    const profText = await profApi.text();
    expect(profText).not.toContain(sellerPhone);
    expect(profText).not.toContain(sellerEmail);
    expect(profText).not.toContain(sellerWa);

    const listApi = await page.request.get(`http://127.0.0.1:4000/api/listings/${gatedListingId}`, {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    const listText = await listApi.text();
    expect(listText).not.toContain(sellerPhone);
    expect(listText).not.toContain(sellerEmail);

    await page.goto('/s/arjun-verma-sitar');
    const html = await page.content();
    expect(html).not.toContain(sellerPhone);
    expect(html).not.toContain(sellerEmail);
    expect(html).not.toContain(sellerWa);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-02-hidden.png'), fullPage: true });
  });

  test('T6-03: Accept inquiry and reveal selected contact channels + audit log', async ({ page }) => {
    await loginViaUi(page, gatedSellerEmail, 'SellerPassword123!');
    await page.goto('/seller/inquiries');

    // Accept via UI (default checkboxes or select email only via API/UI)
    const card = page.locator('article.card', { hasText: 'family cultural event in Jaipur' }).first();
    await expect(card).toBeVisible({ timeout: 10000 });
    // Uncheck Phone and WhatsApp if checkboxes exist, keeping Email only
    const phoneCb = page.getByLabel('phone', { exact: true });
    const waCb = page.getByLabel('whatsapp', { exact: true });
    if (await phoneCb.isChecked()) await phoneCb.uncheck();
    if (await waCb.isChecked()) await waCb.uncheck();

    await card.getByRole('button', { name: /Accept/i }).click();
    await expect(card.getByText('ACCEPTED')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-03-seller-accepted.png'), fullPage: true });

    // Buyer sees ONLY Email channel (not Phone/WhatsApp)
    await loginViaUi(page, buyer1Email, 'BuyerPassword123!');
    const buyerToken = await page.evaluate(() => window.localStorage.getItem('divyang_token'));
    const contactRes = await page.request.get('http://127.0.0.1:4000/api/s/arjun-verma-sitar/contact', {
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    expect(contactRes.status()).toBe(200);
    const contactJson = await contactRes.json();
    expect(contactJson.email).toBe(sellerEmail);
    expect(contactJson.phone).toBeNull();
    expect(contactJson.whatsapp).toBeNull();

    await page.goto('/buyer/inquiries');
    await expect(page.getByText(sellerEmail)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-03-buyer-revealed.png'), fullPage: true });

    // Check audit log
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const aud = await pool.query<{ action: string }>(
        "SELECT action FROM audit_logs WHERE target_id = $1 AND action = 'INQUIRY_ACCEPTED_CONTACT_REVEALED'",
        [t601InquiryId],
      );
      expect(aud.rows.length).toBeGreaterThan(0);
    } finally {
      await pool.end();
    }
  });

  test('T6-04: Verify another Buyer cannot see revealed contact or access original Buyer inquiry', async ({ page }) => {
    await loginViaUi(page, buyer2Email, 'BuyerPassword123!');
    const buyer2Token = await page.evaluate(() => window.localStorage.getItem('divyang_token'));

    const contactRes = await page.request.get('http://127.0.0.1:4000/api/s/arjun-verma-sitar/contact', {
      headers: { Authorization: `Bearer ${buyer2Token}` },
    });
    expect(contactRes.status()).toBe(403);
    expect(await contactRes.text()).not.toContain(sellerEmail);

    // Buyer 2's /buyer/inquiries must not contain Buyer 1's inquiry
    const listRes = await page.request.get('http://127.0.0.1:4000/api/buyer/inquiries', {
      headers: { Authorization: `Bearer ${buyer2Token}` },
    });
    expect(await listRes.text()).not.toContain(t601InquiryId);

    await page.goto('/s/arjun-verma-sitar');
    expect(await page.content()).not.toContain(sellerEmail);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-04-other-buyer-blocked.png'), fullPage: true });
  });

  test('T6-05: Decline an inquiry and use Undo within 10 seconds', async ({ page }) => {
    const { token: b2Token } = await loginViaApi(buyer2Email, 'BuyerPassword123!');
    const futureDate = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
    const createRes = await fetch('http://127.0.0.1:4000/api/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${b2Token}` },
      body: JSON.stringify({
        sellerId: gatedSellerId,
        listingId: gatedListingId,
        needType: 'INDIVIDUAL',
        quantity: 1,
        eventDate: futureDate,
        locationCity: 'Jaipur',
        locationState: 'Rajasthan',
        preferredChannel: 'email',
        message: 'Inquiry created specifically to test decline and undo within ten seconds.',
        consentToShare: true,
      }),
    });
    expect(createRes.status).toBe(201);

    await loginViaUi(page, gatedSellerEmail, 'SellerPassword123!');
    await page.goto('/seller/inquiries');
    const card = page.locator('article.card', { hasText: 'test decline and undo within ten seconds' }).first();
    await expect(card).toBeVisible({ timeout: 10000 });

    await card.getByRole('button', { name: 'Decline', exact: true }).click();
    await expect(card.getByText('DECLINED')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-05-declined.png'), fullPage: true });

    await card.getByRole('button', { name: /Undo Decline/i }).click();
    await expect(card.getByText('SUBMITTED')).toBeVisible({ timeout: 10000 });
    await page.reload();
    await expect(page.locator('article.card', { hasText: 'test decline and undo within ten seconds' }).first().getByText('SUBMITTED')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-05-undone.png'), fullPage: true });
  });

  test('T6-06: Reject messages containing URLs, phone, email, or EN/HI abuse terms', async () => {
    const { token: b2Token } = await loginViaApi(buyer2Email, 'BuyerPassword123!');
    const futureDate = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
    const badMessages = [
      'Check out https://one.example.com and https://two.example.com for details please.',
      'Please call me back at 9876543210 regarding this corporate inquiry order.',
      'You can reach me directly at secret.buyer@example.com for more details.',
      'You are a bloody idiot scammer, reply soon to my inquiry message.',
    ];
    for (const msg of badMessages) {
      const res = await fetch('http://127.0.0.1:4000/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${b2Token}` },
        body: JSON.stringify({
          sellerId: gatedSellerId,
          listingId: gatedListingId,
          needType: 'INDIVIDUAL',
          quantity: 1,
          eventDate: futureDate,
          locationCity: 'Jaipur',
          locationState: 'Rajasthan',
          preferredChannel: 'email',
          message: msg,
          consentToShare: true,
        }),
      });
      expect(res.status).toBe(400);
    }
  });

  test('T6-07: Inquiry anti-spam limits (5/day, 2/seller/week, 2/day for <24h account)', async () => {
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const pwHash = (await pool.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE email = 'buyer@divyang-marketplace.local'")).rows[0]!.password_hash;
      const sellers = (await pool.query<{ seller_id: string }>("SELECT seller_id FROM seller_profiles WHERE verification_state = 'APPROVED' LIMIT 6")).rows.map((r) => r.seller_id);

      // 1. Old account: 5/day allowed, 6th blocked; and 2/seller/week -> 3rd blocked
      const oldEmail = `t607-old-${Date.now()}@divyang-marketplace.local`;
      await pool.query(
        `INSERT INTO users (role, email, email_verified, mobile, mobile_verified, password_hash, display_name, buyer_type, account_status, preferred_language, city, state, created_at)
         VALUES ('BUYER', $1, TRUE, $2, TRUE, $3, 'T607 Old', 'INDIVIDUAL', 'ACTIVE', 'en', 'Jaipur', 'Rajasthan', NOW() - INTERVAL '5 days')`,
        [oldEmail, `+9191${crypto.randomInt(10000000, 99999999)}`, pwHash],
      );
      const { token: oldToken } = await loginViaApi(oldEmail, 'BuyerPassword123!');

      // 2 to same seller -> 3rd to same seller blocked
      for (let i = 0; i < 2; i++) {
        const r = await fetch('http://127.0.0.1:4000/api/inquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oldToken}` },
          body: JSON.stringify({
            sellerId: sellers[0],
            needType: 'INDIVIDUAL',
            locationCity: 'Jaipur',
            locationState: 'Rajasthan',
            preferredChannel: 'email',
            message: `Weekly seller limit test inquiry number ${i + 1} with sufficient length.`,
            consentToShare: true,
          }),
        });
        expect(r.status).toBe(201);
      }
      const rSame3 = await fetch('http://127.0.0.1:4000/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oldToken}` },
        body: JSON.stringify({
          sellerId: sellers[0],
          needType: 'INDIVIDUAL',
          locationCity: 'Jaipur',
          locationState: 'Rajasthan',
          preferredChannel: 'email',
          message: 'Third inquiry to the exact same seller within seven days should fail.',
          consentToShare: true,
        }),
      });
      expect(rSame3.status).toBe(429);

      // 3 more to other sellers -> total 5/day, 6th blocked
      for (let i = 1; i <= 3; i++) {
        const r = await fetch('http://127.0.0.1:4000/api/inquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oldToken}` },
          body: JSON.stringify({
            sellerId: sellers[i] ?? sellers[1],
            needType: 'INDIVIDUAL',
            locationCity: 'Jaipur',
            locationState: 'Rajasthan',
            preferredChannel: 'email',
            message: `Daily limit test inquiry number ${i + 2} with sufficient character length.`,
            consentToShare: true,
          }),
        });
        expect(r.status).toBe(201);
      }
      const r6 = await fetch('http://127.0.0.1:4000/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oldToken}` },
        body: JSON.stringify({
          sellerId: sellers[4] ?? sellers[2],
          needType: 'INDIVIDUAL',
          locationCity: 'Jaipur',
          locationState: 'Rajasthan',
          preferredChannel: 'email',
          message: 'Sixth inquiry within 24 hours must be blocked by backend rate limit.',
          consentToShare: true,
        }),
      });
      expect(r6.status).toBe(429);

      // 2. New account (<24h): max 2/day
      const newEmail = `t607-new-${Date.now()}@divyang-marketplace.local`;
      await pool.query(
        `INSERT INTO users (role, email, email_verified, mobile, mobile_verified, password_hash, display_name, buyer_type, account_status, preferred_language, city, state, created_at)
         VALUES ('BUYER', $1, TRUE, $2, TRUE, $3, 'T607 New', 'INDIVIDUAL', 'ACTIVE', 'en', 'Jaipur', 'Rajasthan', NOW())`,
        [newEmail, `+9192${crypto.randomInt(10000000, 99999999)}`, pwHash],
      );
      const { token: newToken } = await loginViaApi(newEmail, 'BuyerPassword123!');
      for (let i = 0; i < 2; i++) {
        const r = await fetch('http://127.0.0.1:4000/api/inquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${newToken}` },
          body: JSON.stringify({
            sellerId: sellers[i],
            needType: 'INDIVIDUAL',
            locationCity: 'Jaipur',
            locationState: 'Rajasthan',
            preferredChannel: 'email',
            message: `New account daily limit inquiry ${i + 1} with enough characters here.`,
            consentToShare: true,
          }),
        });
        expect(r.status).toBe(201);
      }
      const rNew3 = await fetch('http://127.0.0.1:4000/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${newToken}` },
        body: JSON.stringify({
          sellerId: sellers[2] ?? sellers[0],
          needType: 'INDIVIDUAL',
          locationCity: 'Jaipur',
          locationState: 'Rajasthan',
          preferredChannel: 'email',
          message: 'Third inquiry for account under 24 hours old must be blocked.',
          consentToShare: true,
        }),
      });
      expect(rNew3.status).toBe(429);
    } finally {
      await pool.end();
    }
  });

  test('T6-08: Reminders (Day 2, Day 5), 7-day Expiry (Day 8), and 1-time Resubmission', async ({ page }) => {
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const pwHash = (await pool.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE email = 'buyer@divyang-marketplace.local'")).rows[0]!.password_hash;
      const bEmail = `t608-buyer-${Date.now()}@divyang-marketplace.local`;
      const bRes = await pool.query<{ user_id: string }>(
        `INSERT INTO users (role, email, email_verified, mobile, mobile_verified, password_hash, display_name, buyer_type, account_status, preferred_language, city, state, created_at)
         VALUES ('BUYER', $1, TRUE, $2, TRUE, $3, 'T608 Buyer', 'INDIVIDUAL', 'ACTIVE', 'en', 'Jaipur', 'Rajasthan', NOW() - INTERVAL '5 days')
         RETURNING user_id`,
        [bEmail, `+9193${crypto.randomInt(10000000, 99999999)}`, pwHash],
      );
      const bId = bRes.rows[0]!.user_id;
      const { token: bToken } = await loginViaApi(bEmail, 'BuyerPassword123!');

      const cRes = await fetch('http://127.0.0.1:4000/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bToken}` },
        body: JSON.stringify({
          sellerId: gatedSellerId,
          listingId: gatedListingId,
          needType: 'INDIVIDUAL',
          quantity: 1,
          eventDate: new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10),
          locationCity: 'Jaipur',
          locationState: 'Rajasthan',
          preferredChannel: 'email',
          message: 'Inquiry to test Day 2 reminder, Day 5 reminder, Day 8 expiry, and resubmit.',
          consentToShare: true,
        }),
      });
      expect(cRes.status).toBe(201);
      const { inquiryId } = (await cRes.json()) as { inquiryId: string };

      const day2 = new Date(Date.now() + 2.1 * 86400_000).toISOString();
      const day5 = new Date(Date.now() + 5.1 * 86400_000).toISOString();
      const day8 = new Date(Date.now() + 8.1 * 86400_000).toISOString();

      execSync(`npm run jobs:inquiries -- --as-of ${day2}`, { cwd: BACKEND_DIR, stdio: 'pipe' });
      execSync(`npm run jobs:inquiries -- --as-of ${day5}`, { cwd: BACKEND_DIR, stdio: 'pipe' });
      execSync(`npm run jobs:inquiries -- --as-of ${day8}`, { cwd: BACKEND_DIR, stdio: 'pipe' });

      const inqRow = (await pool.query<{ state: string; day2_reminded_at: string | null; day5_reminded_at: string | null }>(
        'SELECT state, day2_reminded_at, day5_reminded_at FROM inquiries WHERE inquiry_id = $1',
        [inquiryId],
      )).rows[0]!;
      expect(inqRow.day2_reminded_at).toBeTruthy();
      expect(inqRow.day5_reminded_at).toBeTruthy();
      expect(inqRow.state).toBe('EXPIRED');

      // Resubmit once -> 201, second resubmit -> 409
      const resub1 = await fetch('http://127.0.0.1:4000/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bToken}` },
        body: JSON.stringify({
          sellerId: gatedSellerId,
          listingId: gatedListingId,
          needType: 'INDIVIDUAL',
          quantity: 1,
          eventDate: new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10),
          locationCity: 'Jaipur',
          locationState: 'Rajasthan',
          preferredChannel: 'email',
          message: 'First permitted resubmission of the expired inquiry with enough text.',
          consentToShare: true,
          resubmitOfInquiryId: inquiryId,
        }),
      });
      expect(resub1.status).toBe(201);

      const resub2 = await fetch('http://127.0.0.1:4000/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bToken}` },
        body: JSON.stringify({
          sellerId: gatedSellerId,
          listingId: gatedListingId,
          needType: 'INDIVIDUAL',
          quantity: 1,
          eventDate: new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10),
          locationCity: 'Jaipur',
          locationState: 'Rajasthan',
          preferredChannel: 'email',
          message: 'Second resubmission attempt of the same expired inquiry must fail.',
          consentToShare: true,
          resubmitOfInquiryId: inquiryId,
        }),
      });
      expect(resub2.status).toBe(409);

      await loginViaUi(page, bEmail, 'BuyerPassword123!');
      await page.goto('/buyer/inquiries');
      await expect(page.getByText('EXPIRED').first()).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-08-expired-resubmit.png'), fullPage: true });
      void bId;
    } finally {
      await pool.end();
    }
  });

  test('T6-09: Automatic suspension after 3 reports within 30 days', async () => {
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const pwHash = (await pool.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE email = 'buyer@divyang-marketplace.local'")).rows[0]!.password_hash;
      const bEmail = `t609-buyer-${Date.now()}@divyang-marketplace.local`;
      const bId = (await pool.query<{ user_id: string }>(
        `INSERT INTO users (role, email, email_verified, mobile, mobile_verified, password_hash, display_name, buyer_type, account_status, preferred_language, city, state, created_at)
         VALUES ('BUYER', $1, TRUE, $2, TRUE, $3, 'T609 Buyer', 'INDIVIDUAL', 'ACTIVE', 'en', 'Jaipur', 'Rajasthan', NOW() - INTERVAL '5 days')
         RETURNING user_id`,
        [bEmail, `+9194${crypto.randomInt(10000000, 99999999)}`, pwHash],
      )).rows[0]!.user_id;
      const { token: bToken } = await loginViaApi(bEmail, 'BuyerPassword123!');
      const sellers = (await pool.query<{ seller_id: string; email: string }>(
        "SELECT sp.seller_id, u.email FROM seller_profiles sp JOIN users u ON u.user_id = sp.seller_id WHERE sp.verification_state = 'APPROVED' AND u.email IN ('meera-pottery@divyang-marketplace.local','arjun-sitar@divyang-marketplace.local','kavita-braille@divyang-marketplace.local')",
      )).rows;

      for (const s of sellers) {
        const cr = await fetch('http://127.0.0.1:4000/api/inquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bToken}` },
          body: JSON.stringify({
            sellerId: s.seller_id,
            needType: 'INDIVIDUAL',
            locationCity: 'Jaipur',
            locationState: 'Rajasthan',
            preferredChannel: 'email',
            message: 'Inquiry that will be reported by seller for spam behavior testing.',
            consentToShare: true,
          }),
        });
        expect(cr.status).toBe(201);
        const { inquiryId } = (await cr.json()) as { inquiryId: string };
        const { token: sToken } = await loginViaApi(s.email, 'SellerPassword123!');
        const rpt = await fetch(`http://127.0.0.1:4000/api/seller/inquiries/${inquiryId}/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
          body: JSON.stringify({ reasonCode: 'SPAM', note: 'Repeated spam inquiry.' }),
        });
        expect(rpt.status).toBe(200);
      }

      const uRow = (await pool.query<{ inquiry_suspended_until: string | null }>(
        'SELECT inquiry_suspended_until FROM users WHERE user_id = $1',
        [bId],
      )).rows[0]!;
      expect(uRow.inquiry_suspended_until).toBeTruthy();

      const blocked = await fetch('http://127.0.0.1:4000/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bToken}` },
        body: JSON.stringify({
          sellerId: gatedSellerId,
          needType: 'INDIVIDUAL',
          locationCity: 'Jaipur',
          locationState: 'Rajasthan',
          preferredChannel: 'email',
          message: 'Suspended buyer attempting to submit a fourth inquiry must fail.',
          consentToShare: true,
        }),
      });
      expect(blocked.status).toBe(403);
    } finally {
      await pool.end();
    }
  });

  test('T6-10: Transaction rollback during contact reveal on fault injection', async () => {
    const { token: b2Token } = await loginViaApi(buyer2Email, 'BuyerPassword123!');
    const cr = await fetch('http://127.0.0.1:4000/api/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${b2Token}` },
      body: JSON.stringify({
        sellerId: gatedSellerId,
        listingId: gatedListingId,
        needType: 'INDIVIDUAL',
        quantity: 1,
        eventDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
        locationCity: 'Jaipur',
        locationState: 'Rajasthan',
        preferredChannel: 'email',
        message: 'Inquiry created specifically to test atomic rollback on fault injection.',
        consentToShare: true,
      }),
    });
    expect(cr.status).toBe(201);
    const { inquiryId } = (await cr.json()) as { inquiryId: string };

    const { token: sToken } = await loginViaApi(gatedSellerEmail, 'SellerPassword123!');
    const faultRes = await fetch(`http://127.0.0.1:4000/api/seller/inquiries/${inquiryId}/accept?fault=reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({ revealedChannels: ['email'] }),
    });
    expect(faultRes.status).toBe(500);

    const pool = new Pool({ connectionString: DB_URL });
    try {
      const stateRow = (await pool.query<{ state: string }>('SELECT state FROM inquiries WHERE inquiry_id = $1', [inquiryId])).rows[0]!;
      expect(stateRow.state).toBe('SUBMITTED');
      const revRows = (await pool.query('SELECT * FROM contact_reveal_events WHERE inquiry_id = $1', [inquiryId])).rows;
      expect(revRows).toHaveLength(0);
    } finally {
      await pool.end();
    }
  });

  test('T6-11: 90-day contact access withdrawal after Public -> Gated switch', async ({ page }) => {
    await loginViaUi(page, gatedSellerEmail, 'SellerPassword123!');
    await page.goto('/seller/profile');
    await expect(page.getByText(/Switching from Public to Gated.*90 days/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-11-90d-notice.png'), fullPage: true });

    // Switch Gated -> Public -> Gated via API (sets reveal_access_until = NOW() + 90 days)
    const { token: sToken } = await loginViaApi(gatedSellerEmail, 'SellerPassword123!');
    await fetch('http://127.0.0.1:4000/api/seller/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({ contactVisibility: 'PUBLIC_TO_LOGGED_IN' }),
    });
    await fetch('http://127.0.0.1:4000/api/seller/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
      body: JSON.stringify({ contactVisibility: 'GATED' }),
    });

    const day91 = new Date(Date.now() + 91 * 86400_000).toISOString();
    execSync(`npm run jobs:inquiries -- --as-of ${day91}`, { cwd: BACKEND_DIR, stdio: 'pipe' });

    const { token: b1Token } = await loginViaApi(buyer1Email, 'BuyerPassword123!');
    const after91 = await fetch('http://127.0.0.1:4000/api/s/arjun-verma-sitar/contact', {
      headers: { Authorization: `Bearer ${b1Token}` },
    });
    expect(after91.status).toBe(403);
  });

  test('T6-12: Seller can block a Buyer with neutral refusal message', async ({ page }) => {
    await loginViaUi(page, gatedSellerEmail, 'SellerPassword123!');
    await page.goto('/seller/inquiries');
    const card = page.locator('article.card', { hasText: 'test atomic rollback' }).first();
    await card.getByRole('button', { name: 'Block Buyer' }).click();
    await expect(page.getByText(/Buyer blocked/i)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-12-blocked.png'), fullPage: true });

    const { token: b2Token } = await loginViaApi(buyer2Email, 'BuyerPassword123!');
    const blockedRes = await fetch('http://127.0.0.1:4000/api/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${b2Token}` },
      body: JSON.stringify({
        sellerId: gatedSellerId,
        needType: 'INDIVIDUAL',
        locationCity: 'Jaipur',
        locationState: 'Rajasthan',
        preferredChannel: 'email',
        message: 'Blocked buyer trying to send another inquiry to same seller.',
        consentToShare: true,
      }),
    });
    expect(blockedRes.status).toBe(403);
    const body = await blockedRes.json();
    expect(body.error.message).not.toMatch(/block|moderation/i);
  });

  test('T6-13: Contact reveal rate limit (30/24h -> 31st returns 429 + Admin flag)', async () => {
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const pwHash = (await pool.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE email = 'buyer@divyang-marketplace.local'")).rows[0]!.password_hash;
      const bEmail = `t613-buyer-${Date.now()}@divyang-marketplace.local`;
      const bId = (await pool.query<{ user_id: string }>(
        `INSERT INTO users (role, email, email_verified, mobile, mobile_verified, password_hash, display_name, buyer_type, account_status, preferred_language, city, state, created_at)
         VALUES ('BUYER', $1, TRUE, $2, TRUE, $3, 'T613 Buyer', 'INDIVIDUAL', 'ACTIVE', 'en', 'Jaipur', 'Rajasthan', NOW() - INTERVAL '5 days')
         RETURNING user_id`,
        [bEmail, `+9195${crypto.randomInt(10000000, 99999999)}`, pwHash],
      )).rows[0]!.user_id;

      // Seed 30 reveal events in last 24h + 1 SUBMITTED inquiry to accept
      for (let i = 0; i < 30; i++) {
        const iid = (await pool.query<{ inquiry_id: string }>(
          `INSERT INTO inquiries (buyer_id, seller_id, need_type, location_city, location_state, preferred_channel, message, buyer_contact_snapshot_enc, state)
           VALUES ($1, $2, 'INDIVIDUAL', 'Jaipur', 'Rajasthan', 'email', 'Seeded reveal rate limit inquiry', 'enc', 'ACCEPTED')
           RETURNING inquiry_id`,
          [bId, gatedSellerId],
        )).rows[0]!.inquiry_id;
        await pool.query(
          `INSERT INTO contact_reveal_events (inquiry_id, buyer_id, seller_id)
           VALUES ($1, $2, $3)`,
          [iid, bId, gatedSellerId],
        );
      }
      const inq31 = (await pool.query<{ inquiry_id: string }>(
        `INSERT INTO inquiries (buyer_id, seller_id, need_type, location_city, location_state, preferred_channel, message, buyer_contact_snapshot_enc, state)
         VALUES ($1, $2, 'INDIVIDUAL', 'Jaipur', 'Rajasthan', 'email', '31st reveal attempt inquiry', 'enc', 'SUBMITTED')
         RETURNING inquiry_id`,
        [bId, gatedSellerId],
      )).rows[0]!.inquiry_id;

      const { token: sToken } = await loginViaApi(gatedSellerEmail, 'SellerPassword123!');
      const res31 = await fetch(`http://127.0.0.1:4000/api/seller/inquiries/${inq31}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sToken}` },
        body: JSON.stringify({ revealedChannels: ['email'] }),
      });
      expect(res31.status).toBe(429);

      const flag = await pool.query(
        "SELECT * FROM admin_flags WHERE flag_type = 'BUYER_REVEAL_RATE_LIMIT' AND target_id = $1",
        [bId],
      );
      expect(flag.rows.length).toBeGreaterThan(0);
    } finally {
      await pool.end();
    }
  });

  test('T6-14: Accessible email notifications in /dev/outbox (semantic HTML + plain-text)', async ({ page }) => {
    const outboxRes = await page.request.get('http://127.0.0.1:4000/api/dev/outbox');
    expect(outboxRes.status()).toBe(200);
    const outbox = (await outboxRes.json()) as {
      messages: Array<{ channel: string; textBody?: string; htmlBody?: string }>;
    };
    const emailMsg = outbox.messages.find((m) => m.channel === 'EMAIL' && m.htmlBody && m.textBody);
    expect(emailMsg).toBeTruthy();
    expect(emailMsg!.htmlBody).toContain('<main role="main">');
    expect(emailMsg!.htmlBody).toContain('<h1>');
    expect(emailMsg!.textBody!.length).toBeGreaterThan(10);

    await page.goto('/dev/outbox');
    await expect(page.getByText(/Accessible HTML \+ plain-text part included/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-14-outbox.png'), fullPage: true });
  });

  test('T6-15: Complete inquiry journey in Hindi using keyboard & axe accessibility', async ({ page }) => {
    await loginViaUi(page, buyer1Email, 'BuyerPassword123!');
    await page.goto(`/l/${gatedListingId}`);
    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

    const axeBuyer = await new AxeBuilder({ page }).analyze();
    expect(axeBuyer.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    await page.locator('#inq-need').focus();
    await page.keyboard.press('Tab');
    const activeId = await page.evaluate(() => document.activeElement?.id);
    expect(['inq-qty', 'inq-date']).toContain(activeId);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-15-hindi-buyer.png'), fullPage: true });

    await loginViaUi(page, gatedSellerEmail, 'SellerPassword123!');
    await page.goto('/seller/inquiries');
    await page.getByRole('button', { name: 'हिन्दी' }).click();
    const axeSeller = await new AxeBuilder({ page }).analyze();
    expect(axeSeller.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't6-15-hindi-seller.png'), fullPage: true });
  });
});
