import { expect, test } from '@playwright/test';

test('Phase 1 OpenAPI 3.x contract, language switch, and Search UI smoke check', async ({
  page,
  request,
}) => {
  const healthRes = await request.get('http://127.0.0.1:3000/health');
  expect(healthRes.status()).toBe(200);
  expect(await healthRes.json()).toEqual({
    status: 'ok',
    service: 'divyang-marketplace-api',
  });

  const openApiRes = await request.get('http://127.0.0.1:3000/documentation/json');
  expect(openApiRes.status()).toBe(200);
  const spec = await openApiRes.json();
  expect(spec.openapi).toMatch(/^3\./);
  expect(spec.paths).toHaveProperty('/health');

  await page.goto('/');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Connect verified Divyangjan talent and artisans with buyers',
    }),
  ).toBeVisible();

  await expect(
    page.getByText(
      'Payments and delivery are agreed directly between buyer and seller. The platform is not a party to the transaction.',
    ),
  ).toBeVisible();

  // Single-action EN -> HI switch updates <html lang> and headings (IF-UI-07).
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'सत्यापित दिव्यांगजन प्रतिभा और कारीगरों को खरीदारों से जोड़ें',
    }),
  ).toBeVisible();

  // Navigate to Explore Catalogue page (FR-SRCH-02, FR-SRCH-06).
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('link', { name: 'Explore catalogue' }).first().click();
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Discover Verified Talent & Creations',
    }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Log in to view profile' }).first()).toBeVisible();
});
