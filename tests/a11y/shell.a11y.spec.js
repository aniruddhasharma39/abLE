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

test('Phase 1a/1b routes have zero critical or serious axe-core violations in EN and HI', async ({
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
