import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Phase 1 Onboarding & Auth Accessibility (FR-ONB-01..06, NFR-ACC-01)', () => {
  const routes = ['/join/buyer', '/join/seller', '/login', '/settings/consent', '/dev/outbox'];

  for (const route of routes) {
    test(`${route} has zero critical/serious axe violations in EN and HI`, async ({ page }) => {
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

  test('keyboard-only failed submit focuses error summary on /join/buyer', async ({ page }) => {
    await page.goto('/join/buyer');
    await page.getByRole('button', { name: 'Create Buyer Account' }).click();
    await expect(page.locator('.error-summary')).toBeFocused();
  });
});
