import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Phase 5 Search & Discovery Accessibility (FR-SRCH-01..08, NFR-ACC-01)', () => {
  test('/search has zero critical/serious axe violations in EN, HI, and mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/search');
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

  test('URL filter parameters hydrate search controls cleanly', async ({ page }) => {
    await page.goto('/search?q=pottery&city=Jaipur&type=PRODUCT');
    await expect(page.locator('#srch-q')).toHaveValue('pottery');
    await expect(page.locator('#srch-city')).toHaveValue('Jaipur');
    await expect(page.locator('#srch-type')).toHaveValue('PRODUCT');
  });

  test('filter and sort panel starts collapsed and expands/collapses on toggle', async ({ page }) => {
    await page.goto('/search');
    const toggleBtn = page.getByRole('button', { name: /Filters & Sort/i });
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#search-filters-panel')).toHaveCount(0);

    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#search-filters-panel')).toBeVisible();
    await expect(page.locator('#srch-sort')).toBeVisible();

    await page.getByRole('button', { name: /Collapse/i }).click();
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#search-filters-panel')).toHaveCount(0);
  });
});
