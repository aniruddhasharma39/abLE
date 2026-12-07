import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const ROUTES = [
  '/',
  '/search',
  '/join/seller',
  '/join/buyer',
  '/login',
  '/seller/verification',
  '/admin/verification',
  '/seller/profile',
  '/seller/listings',
  '/seller/inquiries',
  '/buyer/inquiries',
  '/notifications',
];

test('Phase 1 routes have zero critical or serious axe-core violations in EN and HI', async ({
  page,
}) => {
  for (const route of ROUTES) {
    await page.goto(route);

    const enResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    const enBlocking = enResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    );
    expect(enBlocking, `EN violations on ${route}`).toEqual([]);

    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

    const hiResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    const hiBlocking = hiResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    );
    expect(hiBlocking, `HI violations on ${route}`).toEqual([]);
  }
});

test('ACC-T1 keyboard operability, skip link focus, error summary, and 320px responsive reflow (FR-ONB-06, NFR-ACC-03, IF-UI-01)', async ({
  page,
}) => {
  // 1. Skip link is first keyboard focusable element and moves focus to #main-content.
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();

  // 2. Onboarding validation focusable error summary & aria-describedby (ACC-T1, FR-ONB-06).
  await page.goto('/join/buyer');
  await page.getByRole('button', { name: 'Continue' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toBeFocused();
  await expect(page.getByLabel('Full name')).toHaveAttribute('aria-invalid', 'true');

  // 3. 320px responsive reflow has zero horizontal scroll on primary routes (IF-UI-01).
  await page.setViewportSize({ width: 320, height: 640 });
  for (const route of ['/', '/search', '/join/buyer', '/join/seller']) {
    await page.goto(route);
    const hasHorizontalOverflow = await page
      .locator('html')
      .evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(hasHorizontalOverflow, `Horizontal overflow at 320px on ${route}`).toBe(false);
  }
});
