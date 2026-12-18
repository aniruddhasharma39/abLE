import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '375x812', width: 375, height: 812 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x800', width: 1280, height: 800 },
] as const;

async function mockApi(page: Page) {
  await page.route(
    (u) => u.pathname.startsWith('/api/'),
    async (route) => {
      const url = route.request().url();
      if (url.includes('/api/auth/authorize')) {
        await route.fulfill({ json: { allowed: true, role: 'ADMIN' } });
        return;
      }
      if (url.includes('/api/categories')) {
        await route.fulfill({
          json: {
            categories: [
              { categoryId: 'c1', type: 'PRODUCT', nameEn: 'Handicrafts', nameHi: 'हस्तशिल्प' },
              { categoryId: 'c2', type: 'SERVICE', nameEn: 'Performance', nameHi: 'प्रदर्शन' },
            ],
          },
        });
        return;
      }
      if (url.includes('/api/search')) {
        await route.fulfill({
          json: {
            items: [
              {
                listingId: 'l1',
                sellerId: 's1',
                type: 'PRODUCT',
                title: 'Hand-Painted Jaipur Blue Pottery Tea Set',
                categoryNameEn: 'Handicrafts',
                categoryNameHi: 'हस्तशिल्प',
                sellerName: 'Meera Kumari',
                sellerSlug: 'meera-kumari',
                headline: 'Award-winning Blue Pottery Artisan',
                city: 'Jaipur',
                state: 'Rajasthan',
                priceMode: 'PUBLIC_FIXED',
                priceLabel: '₹1,850 / piece',
                firstImage: null,
                isLimitedCard: false,
              },
              {
                listingId: 'l2',
                sellerId: 's2',
                type: 'SERVICE',
                title: 'Event Anchoring & Inclusive Stage Host',
                categoryNameEn: 'Performance',
                categoryNameHi: 'प्रदर्शन',
                sellerName: 'Rohan Iyer',
                sellerSlug: 'rohan-iyer',
                headline: 'Bilingual Anchor',
                city: 'Pune',
                state: 'Maharashtra',
                priceMode: 'PUBLIC_FIXED',
                priceLabel: '₹15,000 / event',
                firstImage: null,
                isLimitedCard: false,
              },
            ],
            totalCount: 2,
            page: 1,
            pageSize: 12,
            totalPages: 1,
            nearestEnabled: false,
          },
        });
        return;
      }
      if (url.includes('/api/s/meera-kumari')) {
        await route.fulfill({
          json: {
            isLimitedCard: false,
            sellerId: 's1',
            slug: 'meera-kumari',
            displayName: 'Meera Kumari',
            headline: 'Jaipur Blue Pottery Artisan',
            bio: 'Award-winning artisan creating lead-free bowls and corporate gift sets.',
            specializationTags: ['Blue Pottery', 'Corporate Gifts'],
            city: 'Jaipur',
            state: 'Rajasthan',
            yearsExperience: 12,
            availabilityStatus: 'AVAILABLE',
            verified: true,
            canViewContact: true,
            gallery: [],
            embeds: [],
            listings: [
              {
                listingId: 'l1',
                type: 'PRODUCT',
                title: 'Hand-Painted Jaipur Blue Pottery Tea Set',
                priceMode: 'PUBLIC_FIXED',
                priceLabel: '₹1,850 / piece',
                city: 'Jaipur',
                state: 'Rajasthan',
              },
            ],
          },
        });
        return;
      }
      if (url.includes('/api/admin/verifications')) {
        await route.fulfill({
          json: {
            items: [
              {
                verification_id: 'v1',
                seller_id: 's1',
                display_name: 'Priya Nair',
                document_type: 'UDID_CARD',
                validity_type: 'PERMANENT',
                status: 'SUBMITTED',
                overdue: false,
                escalated: false,
              },
            ],
          },
        });
        return;
      }
      if (url.includes('/api/admin/reports')) {
        await route.fulfill({
          json: {
            items: [
              {
                reportId: 'r1',
                referenceCode: 'RPT-SEED-03',
                reporterId: 'b1',
                reporterName: 'Asha Buyer',
                targetType: 'PROFILE',
                targetId: 's1',
                reasonCode: 'SPAM',
                note: 'Repeated promotional text reported for moderation review.',
                priority: 'P2',
                status: 'OPEN',
                assignedAdminId: null,
                actionTaken: null,
                resolutionNote: null,
                decidedByAdminId: null,
                appealNote: null,
                appealOutcome: null,
                slaHours: 72,
                ageHours: 5,
                remainingHours: 67,
                slaBreached: false,
              },
            ],
            summary: { openP1: 0, openP2: 1, appealed: 0, breached: 0 },
          },
        });
        return;
      }
      if (url.includes('/api/admin/moderation/pending-edits')) {
        await route.fulfill({ json: { items: [] } });
        return;
      }
      if (url.includes('/api/auth/captcha')) {
        await route.fulfill({ json: { challengeId: 'c1', promptParams: { a: 2, b: 3 } } });
        return;
      }
      await route.fulfill({ json: {} });
    },
  );
}

test.describe('Mobile-First Responsiveness Across All 6 Breakpoints', () => {
  for (const vp of VIEWPORTS) {
    test(`all 5 screens + popover + modal pass layout & axe-core at ${vp.name}`, async ({ page }) => {
      await page.addInitScript(() => {
        window.localStorage.setItem('divyang_token', 'mock-admin-token');
      });
      await mockApi(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of ['/', '/search', '/s/meera-kumari', '/join', '/admin/verifications', '/admin/moderation']) {
        await page.goto(route);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

        // Check zero horizontal overflow
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(overflow, `Overflow at ${vp.name} on ${route}`).toBe(false);

        // Check floating bottom nav sits at bottom and fits inside viewport on <=720px
        if (vp.width <= 720) {
          const navBox = await page.locator('nav.prism-nav').boundingBox();
          const headerBox = await page.locator('header.prism-header').boundingBox();
          expect(navBox).toBeTruthy();
          expect(headerBox).toBeTruthy();
          expect(navBox!.y).toBeGreaterThan(vp.height - 130);
          expect(navBox!.y).toBeGreaterThan(headerBox!.y + headerBox!.height);
          expect(navBox!.x).toBeGreaterThanOrEqual(0);
          expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(vp.width + 1);
        }

        // Check seller profile sidebar positioning: below bio on mobile, right column on >=720px
        if (route === '/s/meera-kumari') {
          const introBox = await page.locator('.pf-intro').boundingBox();
          const sideBox = await page.locator('aside.side').boundingBox();
          expect(introBox).toBeTruthy();
          expect(sideBox).toBeTruthy();
          if (vp.width < 720) {
            expect(sideBox!.y).toBeGreaterThanOrEqual(introBox!.y + introBox!.height - 2);
          } else {
            expect(sideBox!.x).toBeGreaterThan(introBox!.x + 100);
          }
        }

        // Check all buttons & links >= 44px height (excluding inline prose links)
        const smallControls = await page.evaluate(() => {
          const els = [...document.querySelectorAll('header button, header a, nav button, nav a, .btn, .chip')];
          return els
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && (r.height < 43 || r.width < 43);
            })
            .map((el) => el.textContent?.trim() || el.tagName);
        });
        expect(smallControls, `Small tap targets at ${vp.name} on ${route}`).toEqual([]);

        const axe = await new AxeBuilder({ page }).analyze();
        expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
      }

      // Check Aa Popover fits inside viewport and closes on Esc
      await page.goto('/');
      await page.getByRole('button', { name: 'Display and language settings' }).click();
      const popBox = await page.locator('.pop').boundingBox();
      expect(popBox).toBeTruthy();
      expect(popBox!.x).toBeGreaterThanOrEqual(0);
      expect(popBox!.x + popBox!.width).toBeLessThanOrEqual(vp.width);
      await page.keyboard.press('Escape');
      await expect(page.locator('.pop')).toHaveCount(0);

      // Check Toast on Review page sits above bottom nav and within viewport
      await page.goto('/admin/verifications');
      await page.getByRole('button', { name: /Approve/i }).first().click();
      const toastLoc = page.locator('#toast');
      await expect(toastLoc).toBeVisible();
      const toastBox = await toastLoc.boundingBox();
      expect(toastBox).toBeTruthy();
      expect(toastBox!.x).toBeGreaterThanOrEqual(0);
      expect(toastBox!.x + toastBox!.width).toBeLessThanOrEqual(vp.width + 1);
      if (vp.width <= 720) {
        const navBox = await page.locator('nav.prism-nav').boundingBox();
        expect(navBox).toBeTruthy();
        expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
      }

      // Check Seller Profile Inquiry Bottom-Sheet Modal
      await page.goto('/s/meera-kumari');
      await page.getByRole('button', { name: /Send Structured Inquiry/i }).click();
      await expect(page.locator('.sheet')).toBeVisible();
      const sheetOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(sheetOverflow).toBe(false);
      await page.keyboard.press('Escape');
      await expect(page.locator('.sheet')).toHaveCount(0);
    });
  }

  test('360px phone stress case: Hindi + Largest text + High Contrast & Dark mode pass', async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('divyang_token', 'mock-admin-token');
    });
    await mockApi(page);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');

    // Verify Dark mode background token (#0b1218 -> rgb(11, 18, 24))
    await page.getByRole('button', { name: 'Display and language settings' }).click();
    await page.getByRole('button', { name: /Dark Mode/i }).click();
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(darkBg).toBe('rgb(11, 18, 24)');

    await page.getByRole('button', { name: /हिन्दी/ }).click();
    await page.getByRole('button', { name: /High Contrast|उच्च कंट्रास्ट/ }).click();
    await page.getByRole('button', { name: /Text size|टेक्स्ट आकार/ }).click();
    await page.getByRole('button', { name: /Text size|टेक्स्ट आकार/ }).click();
    await page.keyboard.press('Escape');

    for (const route of ['/', '/search', '/s/meera-kumari', '/join', '/admin/verifications']) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Hindi + Largest overflow on ${route}`).toBe(false);

      const navBox = await page.locator('nav.prism-nav').boundingBox();
      expect(navBox).toBeTruthy();
      expect(navBox!.x).toBeGreaterThanOrEqual(0);
      expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(361);
    }
  });
});
