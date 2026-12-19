import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Phase 6 Inquiries & Notifications Accessibility (FR-INQ-01..13, NFR-ACC-01)', () => {
  const routes = ['/buyer/inquiries', '/seller/inquiries', '/settings/notifications'];

  for (const route of routes) {
    test(`${route} has zero critical/serious axe violations in EN, HI, and mobile`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      const enResults = await new AxeBuilder({ page }).analyze();
      expect(enResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

      await page.getByRole('button', { name: 'Display and language settings' }).click();
      await page.getByRole('button', { name: /हिन्दी/ }).click();
      await page.keyboard.press('Escape');
      await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

      const hiResults = await new AxeBuilder({ page }).analyze();
      expect(hiResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    });
  }

  test('seller inbox organizes minimalist cards, keeps navbar visible on channel toggle, and clears red dot on visit', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'divyang_token',
        'header.' + btoa(JSON.stringify({ sub: 'seller-1', role: 'SELLER_APPROVED', exp: 9999999999 })) + '.sig',
      );
    });

    let pendingInquiries = [
      {
        inquiryId: 'inq-1',
        buyerId: 'buyer-1',
        buyerName: 'AITR Buyer',
        listingId: 'list-1',
        listingTitle: 'Marigold Candle Hamper',
        listingType: 'PRODUCT',
        listingImage: null,
        needType: 'INDIVIDUAL',
        locationCity: 'Indore',
        locationState: 'MP',
        message: 'Looking for 40 custom hampers.',
        orgName: null,
        designation: null,
        state: 'SUBMITTED',
        canUndoDecline: false,
        buyerContact: null,
      },
    ];

    await page.route(
      (u) => u.pathname.startsWith('/api/'),
      async (route) => {
        const url = route.request().url();
        if (url.includes('/api/notifications')) {
          await route.fulfill({ json: { notifications: [] } });
          return;
        }
        if (url.includes('/api/seller/inquiries')) {
          await route.fulfill({ json: { inquiries: pendingInquiries } });
          return;
        }
        if (url.includes('/api/seller/contact-access')) {
          await route.fulfill({ json: { events: [] } });
          return;
        }
        if (url.includes('/api/listings') || url.includes('/api/categories')) {
          await route.fulfill({ json: { items: [], listings: [], categories: [] } });
          return;
        }
        await route.fulfill({ json: {} });
      },
    );

    // 1. On Home, seller sees red dot for unseen submitted inquiry
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.locator('nav.prism-nav a[href="/seller/inquiries"] .nav-red-dot')).toBeVisible();

    // 2. Navigate to /seller/inquiries -> red dot disappears & cards stay minimalist
    await page.locator('nav.prism-nav a[href="/seller/inquiries"]').click();
    await expect(page).toHaveURL(/\/seller\/inquiries/);
    await expect(page.locator('.inq-card')).toHaveCount(1);
    await expect(page.locator('nav.prism-nav a[href="/seller/inquiries"] .nav-red-dot')).toHaveCount(0);

    // Safety buttons are collapsed behind Support icon by default
    await expect(page.getByRole('button', { name: 'Block Buyer' })).toHaveCount(0);
    await page.getByRole('button', { name: /Support & safety options/i }).click();
    await expect(page.getByRole('button', { name: 'Block Buyer' })).toBeVisible();

    // Toggling channel checkboxes does NOT hide navbar
    await page.getByLabel('WhatsApp').check();
    await expect(page.locator('header.prism-header')).toBeVisible();
    await expect(page.locator('nav.prism-nav')).toBeVisible();

    // 3. Returning to Home keeps red dot cleared for already-viewed inquiry
    await page.locator('nav.prism-nav a[href="/"]').click();
    await expect(page.locator('nav.prism-nav a[href="/seller/inquiries"] .nav-red-dot')).toHaveCount(0);

    // 4. When a brand-new unseen inquiry arrives, red dot reappears
    pendingInquiries = [
      ...pendingInquiries,
      {
        ...pendingInquiries[0]!,
        inquiryId: 'inq-2',
        buyerName: 'New Buyer',
      },
    ];
    await page.reload();
    await expect(page.locator('nav.prism-nav a[href="/seller/inquiries"] .nav-red-dot')).toBeVisible();
  });
});
