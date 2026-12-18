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
});
