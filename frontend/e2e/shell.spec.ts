import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Phase 0 Shell & Accessibility (NFR-ACC-01, IF-UI-01..10, FR-BND-03)', () => {
  test('language switch persists across reload', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page.getByRole('button', { name: 'Display and language settings' }).click();
    await page.getByRole('button', { name: /हिन्दी/ }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('प्रिज़्म');
  });

  test('theme and text size persist across reload', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Display and language settings' }).click();
    await page.getByRole('button', { name: /High Contrast/i }).click();
    await page.getByRole('button', { name: /Text size/i }).click();
    await page.getByRole('button', { name: /Text size/i }).click();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'high-contrast');
    await expect(page.locator('html')).toHaveAttribute('data-text-size', 'xlarge');
  });

  test('keyboard-only tour reaches header controls in logical order', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip-link')).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.locator('header .logo')).toBeFocused();
  });

  test('axe-core passes in both themes and both languages', async ({ page }) => {
    await page.goto('/');

    for (const lang of ['en', 'hi'] as const) {
      if (lang === 'hi') {
        await page.getByRole('button', { name: 'Display and language settings' }).click();
        await page.getByRole('button', { name: /हिन्दी/ }).click();
        await page.keyboard.press('Escape');
      }
      for (const highContrast of [false, true]) {
        if (highContrast) {
          await page.getByRole('button', { name: 'Display and language settings' }).click();
          await page.getByRole('button', { name: /High Contrast|उच्च कंट्रास्ट/ }).click();
          await page.keyboard.press('Escape');
        }
        const results = await new AxeBuilder({ page }).analyze();
        const seriousOrCritical = results.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        expect(seriousOrCritical).toEqual([]);
      }
    }
  });

  test('320px width has no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);
  });
});
