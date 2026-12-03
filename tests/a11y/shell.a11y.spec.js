import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('Phase 0 shell has zero critical or serious axe-core violations in EN and HI', async ({
  page,
}) => {
  await page.goto('/');

  const enResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const enBlocking = enResults.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  expect(enBlocking).toEqual([]);

  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

  const hiResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const hiBlocking = hiResults.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  expect(hiBlocking).toEqual([]);
});
