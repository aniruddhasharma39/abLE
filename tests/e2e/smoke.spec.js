import { expect, test } from '@playwright/test';

test('Phase 0 shell and backend /health smoke check', async ({ page, request }) => {
  const healthRes = await request.get('http://127.0.0.1:3000/health');
  expect(healthRes.status()).toBe(200);
  expect(await healthRes.json()).toEqual({
    status: 'ok',
    service: 'divyang-marketplace-api',
  });

  await page.goto('/');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Connect verified Divyangjan talent and artisans with buyers',
    }),
  ).toBeVisible();
});
