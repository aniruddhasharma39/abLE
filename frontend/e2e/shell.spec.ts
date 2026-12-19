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

  test('renders Prism logo, cursive tagline, no hero card, and routes header avatar to account with logout', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'divyang_token',
        'header.' + btoa(JSON.stringify({ sub: 'buyer-1', role: 'BUYER', exp: 9999999999 })) + '.sig',
      );
    });
    await page.route(
      (u) => u.pathname.startsWith('/api/'),
      async (route) => {
        const url = route.request().url();
        if (url.includes('/api/auth/me')) {
          await route.fulfill({
            json: {
              user: {
                userId: 'buyer-1',
                role: 'BUYER',
                adminScope: null,
                displayName: 'Asha Buyer',
                email: 'asha@example.com',
                mobile: null,
                city: 'Jaipur',
                state: 'Rajasthan',
                accountStatus: 'ACTIVE',
                verificationState: null,
                slug: null,
                headline: '',
                availabilityStatus: null,
                avatarUrl: null,
              },
            },
          });
          return;
        }
        await route.fulfill({ json: { items: [], notifications: [], categories: [] } });
      },
    );

    await page.goto('/');
    await expect(page.locator('header .logo-img')).toHaveAttribute('src', '/prism-logo.png');
    await expect(page.locator('.home-tagline-cursive')).toContainText('for the light you have');
    await expect(page.locator('.hero')).toHaveCount(0);

    await expect(page.locator('header .header-avatar-btn')).toBeVisible();
    await page.locator('header .header-avatar-btn').click();
    await expect(page).toHaveURL(/\/account/);
    await expect(page.getByRole('button', { name: 'Log Out' })).toBeVisible();
  });
});
