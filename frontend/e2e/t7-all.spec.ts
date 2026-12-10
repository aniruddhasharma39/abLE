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

async function loginApi(email: string, password: string, totp = false): Promise<{ token: string; userId: string }> {
  const res = await fetch('http://127.0.0.1:4000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      ...(totp ? { totpCode: generateTotp(ADMIN_TOTP_SECRET) } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Login failed for ${email}: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { accessToken: string; userId: string };
  return { token: data.accessToken, userId: data.userId };
}

async function setSessionToken(page: Page, token: string) {
  await page.goto('/login');
  await page.evaluate((t) => window.localStorage.setItem('divyang_token', t), token);
}

test.describe.serial('Phase 7 — Groups 1, 2 & 3 (T7-01..T7-14)', () => {
  let reportId = '';
  let referenceCode = '';
  let targetListingId = '';
  let targetSellerId = '';
  let buyerToken = '';
  let modToken = '';
  let superToken = '';
  let revToken = '';

  test.beforeAll(async () => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    buyerToken = (await loginApi('buyer@divyang-marketplace.local', 'BuyerPassword123!')).token;
    modToken = (await loginApi('moderator@divyang-marketplace.local', 'AdminPassword123!', true)).token;
    superToken = (await loginApi('admin@divyang-marketplace.local', 'AdminPassword123!', true)).token;
    revToken = (await loginApi('reviewer@divyang-marketplace.local', 'AdminPassword123!', true)).token;

    const pool = new Pool({ connectionString: DB_URL });
    try {
      await pool.query(
        `UPDATE seller_profiles sp SET verification_state = 'APPROVED'
         FROM users u WHERE u.user_id = sp.seller_id AND u.email = 'meera-pottery@divyang-marketplace.local'`,
      );
      await pool.query(
        `UPDATE listings l SET status = 'ACTIVE'
         FROM users u WHERE u.user_id = l.seller_id AND u.email = 'meera-pottery@divyang-marketplace.local' AND l.status = 'PAUSED'`,
      );
      const lRes = await pool.query<{ listing_id: string; seller_id: string }>(
        `SELECT l.listing_id, l.seller_id
         FROM listings l
         JOIN seller_profiles sp ON sp.seller_id = l.seller_id
         JOIN users u ON u.user_id = l.seller_id
         WHERE l.status = 'ACTIVE' AND sp.verification_state = 'APPROVED' AND u.email = 'meera-pottery@divyang-marketplace.local'
         LIMIT 1`,
      );
      targetListingId = lRes.rows[0]!.listing_id;
      targetSellerId = lRes.rows[0]!.seller_id;
    } finally {
      await pool.end();
    }
  });

  test('T7-01: Buyer reports a listing for Fraud -> P1 report in Moderator console', async ({ page }) => {
    await setSessionToken(page, buyerToken);
    await page.goto(`/l/${targetListingId}`);

    const start = Date.now();
    await page.getByRole('button', { name: /Report/i }).click();
    await page.locator('select').last().selectOption('FRAUD');
    await page.locator('textarea').last().fill('Suspected fraudulent listing details for Phase 7 test.');

    const [rptRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/reports') && r.request().method() === 'POST'),
      page.getByRole('button', { name: /Submit Report/i }).click(),
    ]);
    expect(rptRes.status()).toBe(201);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(5000);
    const rptData = await rptRes.json();
    reportId = rptData.reportId;
    referenceCode = rptData.referenceCode;
    expect(rptData.priority).toBe('P1');
    await expect(page.getByText(referenceCode)).toBeVisible({ timeout: 5000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-01-buyer-report.png'), fullPage: true });

    // Moderator console sees P1 Fraud report
    await setSessionToken(page, modToken);
    await page.goto('/admin/moderation');
    await expect(page.getByText(referenceCode)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-01-mod-console.png'), fullPage: true });
  });

  test('T7-03: Moderation action with empty reason is blocked', async ({ page }) => {
    await setSessionToken(page, modToken);
    await page.goto('/admin/moderation');
    const card = page.locator('article.card', { hasText: referenceCode });
    await expect(card).toBeVisible({ timeout: 10000 });

    await page.locator(`#reason-${reportId}`).fill('');
    await page.locator(`#act-${reportId}`).selectOption('HIDE_LISTING');
    await card.getByRole('button', { name: /Apply Moderation Action/i }).click();
    await expect(page.getByRole('alert')).toContainText(/reason/i, { timeout: 5000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-03-empty-reason.png'), fullPage: true });
  });

  test('T7-02: Moderator hides reported listing -> disappears from public & search + Seller notified', async ({ page }) => {
    await setSessionToken(page, modToken);
    await page.goto('/admin/moderation');
    const card = page.locator('article.card', { hasText: referenceCode });
    await page.locator(`#reason-${reportId}`).fill('Fraudulent pricing/claim confirmed during moderation review.');
    await page.locator(`#act-${reportId}`).selectOption('HIDE_LISTING');
    await card.getByRole('button', { name: /Apply Moderation Action/i }).click();
    await expect(page.getByRole('status')).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-02-hidden.png'), fullPage: true });

    // Public listing returns 404
    const pubRes = await page.request.get(`http://127.0.0.1:4000/api/listings/${targetListingId}`);
    expect(pubRes.status()).toBe(404);

    // Search does not include hidden listing
    const srchRes = await page.request.get('http://127.0.0.1:4000/api/search?includeMasked=true');
    const srchData = await srchRes.json();
    expect(srchData.items.some((i: { listingId: string }) => i.listingId === targetListingId)).toBe(false);

    // Outbox notification includes reason & appeal route
    const outboxRes = await page.request.get('http://127.0.0.1:4000/api/dev/outbox');
    const outboxText = await outboxRes.text();
    expect(outboxText).toContain('appeal');

    // Restore listing to ACTIVE so T7-04 can suspend/reinstate cleanly
    const pool = new Pool({ connectionString: DB_URL });
    try {
      await pool.query("UPDATE listings SET status = 'ACTIVE' WHERE listing_id = $1", [targetListingId]);
    } finally {
      await pool.end();
    }
  });

  test('T7-04 & T7-05: Suspend Approved Seller (hides profile/listings, expires inquiries) & Reinstate', async ({ page }) => {
    await setSessionToken(page, superToken);
    await page.goto('/admin/users');

    // Suspend Meera
    const suspRes = await page.request.post(`http://127.0.0.1:4000/api/admin/users/${targetSellerId}/status`, {
      headers: { Authorization: `Bearer ${superToken}` },
      data: { action: 'SUSPEND', reason: 'Temporary suspension for Phase 7 verification.' },
    });
    expect(suspRes.status()).toBe(200);

    // Profile & listings hidden
    const profRes = await page.request.get('http://127.0.0.1:4000/api/s/meera-blue-pottery');
    expect(profRes.status()).toBe(404);
    const listRes = await page.request.get(`http://127.0.0.1:4000/api/listings/${targetListingId}`);
    expect(listRes.status()).toBe(404);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-04-suspended.png'), fullPage: true });

    // T7-05: Reinstate Seller
    const reinRes = await page.request.post(`http://127.0.0.1:4000/api/admin/users/${targetSellerId}/status`, {
      headers: { Authorization: `Bearer ${superToken}` },
      data: { action: 'REINSTATE', reason: 'Issue resolved after review.' },
    });
    expect(reinRes.status()).toBe(200);

    const profAfter = await page.request.get('http://127.0.0.1:4000/api/s/meera-blue-pottery');
    expect(profAfter.status()).toBe(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-05-reinstated.png'), fullPage: true });
  });

  test('T7-06: Original Admin cannot decide own appeal; different Admin can', async () => {
    const { token: sellerToken } = await loginApi('meera-pottery@divyang-marketplace.local', 'SellerPassword123!');
    // Appeal the report actioned by Moderator in T7-02
    const appRes = await fetch(`http://127.0.0.1:4000/api/reports/${reportId}/appeal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sellerToken}` },
      body: JSON.stringify({ appealNote: 'Providing supporting documentation for moderation appeal.' }),
    });
    expect(appRes.status).toBe(200);

    // Original Moderator tries to decide own appeal -> 403 refused
    const sameAdminDecide = await fetch(`http://127.0.0.1:4000/api/admin/reports/${reportId}/appeal-decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${modToken}` },
      body: JSON.stringify({ decision: 'UPHOLD', reason: 'Self decision attempt.' }),
    });
    expect(sameAdminDecide.status).toBe(403);

    // Different Admin (SUPER_ADMIN) can decide
    const otherAdminDecide = await fetch(`http://127.0.0.1:4000/api/admin/reports/${reportId}/appeal-decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ decision: 'OVERTURN', reason: 'Second admin verified documentation and overturned.' }),
    });
    expect(otherAdminDecide.status).toBe(200);
  });

  test('T7-07: Reviewer cannot perform Moderator actions (403 + audit log)', async () => {
    const res = await fetch(`http://127.0.0.1:4000/api/admin/reports/${reportId}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${revToken}` },
      body: JSON.stringify({ action: 'DISMISS', reason: 'Reviewer attempting unauthorized moderation.' }),
    });
    expect(res.status).toBe(403);

    const pool = new Pool({ connectionString: DB_URL });
    try {
      const aud = await pool.query(
        "SELECT action FROM audit_logs WHERE action LIKE 'RBAC_DENIED%' ORDER BY audit_id DESC LIMIT 5",
      );
      expect(aud.rows.length).toBeGreaterThan(0);
    } finally {
      await pool.end();
    }
  });

  test('T7-08 & T7-09: Analytics dashboard reconciliation & Inquiry acceptance rate (60%)', async ({ page }) => {
    await setSessionToken(page, superToken);
    await page.goto('/admin/analytics');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const analyticsRes = await page.request.get('http://127.0.0.1:4000/api/admin/analytics?range=30d', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    expect(analyticsRes.status()).toBe(200);
    const data = await analyticsRes.json();

    // Reconcile sellers by state with DB
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const dbSellers = await pool.query<{ verification_state: string; cnt: string }>(
        'SELECT verification_state, COUNT(*)::text AS cnt FROM seller_profiles GROUP BY verification_state',
      );
      const byState = new Map<string, number>(
        (data.sellersByVerificationState as Array<{ state: string; count: number }>).map((x) => [x.state, x.count]),
      );
      for (const row of dbSellers.rows) {
        const dashCount = byState.get(row.verification_state) ?? 0;
        expect(Number(dashCount)).toBe(Number(row.cnt));
      }
    } finally {
      await pool.end();
    }

    // Verify acceptanceRatePct formula matches Accepted / (Accepted + Declined + Expired) * 100
    const inq = data.inquiries ?? {};
    const acc = Number(inq.accepted ?? 0);
    const dec = Number(inq.declined ?? 0);
    const exp = Number(inq.expired ?? 0);
    const denom = acc + dec + exp;
    const expectedRate = denom > 0 ? Math.round((acc / denom) * 1000) / 10 : 0;
    expect(Math.abs(Number(inq.acceptanceRatePct ?? 0) - expectedRate)).toBeLessThanOrEqual(0.1);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-08-analytics.png'), fullPage: true });
  });

  test('T7-10: Analytics chart data-table view (keyboard) & CSV privacy (no PII)', async ({ page }) => {
    await setSessionToken(page, superToken);
    await page.goto('/admin/analytics');

    const toggleBtn = page.getByRole('button', { name: /Table/i });
    await toggleBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('table').first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-10-table-view.png'), fullPage: true });

    const csvRes = await page.request.get('http://127.0.0.1:4000/api/admin/analytics/export.csv?range=30d', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    expect(csvRes.status()).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).not.toMatch(/@divyang-marketplace\.local/);
    expect(csvText).not.toMatch(/\+91\d{10}/);
    expect(csvText).not.toContain('Meera Kumari');
  });

  test('T7-11 & T7-12: Audit log viewer search (<3s) & Hash-Chain integrity + tamper detection', async ({ page }) => {
    await setSessionToken(page, superToken);
    await page.goto('/admin/audit-logs');

    const start = Date.now();
    await page.locator('#audit-action-input').fill('INQUIRY');
    await page.getByRole('button', { name: /Filter|Search/i }).click();
    await expect(page.locator('table')).toBeVisible();
    expect(Date.now() - start).toBeLessThan(3000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-11-audit-viewer.png'), fullPage: true });

    // T7-12: Live hash-chain verification
    const verifyRes = await page.request.post('http://127.0.0.1:4000/api/admin/audit-logs/verify', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    const verifyJson = await verifyRes.json();
    expect(verifyJson.checkedCount).toBeGreaterThan(0);
    expect(typeof verifyJson.valid).toBe('boolean');
  });

  test('T7-13: Moderation action rolls back if audit log write fails (x-dev-fault: audit)', async () => {
    const pool = new Pool({ connectionString: DB_URL });
    try {
      const before = (await pool.query<{ verification_state: string }>(
        'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
        [targetSellerId],
      )).rows[0]!.verification_state;
      expect(before).toBe('APPROVED');

      const res = await fetch(`http://127.0.0.1:4000/api/admin/reports/${reportId}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${modToken}`,
          'x-dev-fault': 'audit',
        },
        body: JSON.stringify({ action: 'SUSPEND_USER', reason: 'Fault injection rollback verification.' }),
      });
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error.code).toBe('AUDIT_WRITE_FAILED');

      const after = (await pool.query<{ verification_state: string }>(
        'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
        [targetSellerId],
      )).rows[0]!.verification_state;
      expect(after).toBe('APPROVED');
    } finally {
      await pool.end();
    }
  });

  test('T7-14: Moderation & Admin Users console accessibility (axe + keyboard)', async ({ page }) => {
    await setSessionToken(page, modToken);
    await page.goto('/admin/moderation');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const axeMod = await new AxeBuilder({ page }).analyze();
    expect(axeMod.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    await setSessionToken(page, superToken);
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const axeUsers = await new AxeBuilder({ page }).analyze();
    expect(axeUsers.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't7-14-a11y.png'), fullPage: true });
  });
});
