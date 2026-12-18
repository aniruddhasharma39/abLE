import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SELLER_ID = '11111111-1111-4111-8111-111111111111';
const BUYER_ID = '22222222-2222-4222-8222-222222222222';
const LISTING_ID = '33333333-3333-4333-8333-333333333333';
const INQ_ID = '44444444-4444-4444-8444-444444444444';

test.describe('Authenticated End-to-End UI Journeys (Phases 3-6)', () => {
  test('Buyer views masked Food listing, submits inquiry, and Seller accepts to reveal contact (T4-05, T4-06, T6-01..03)', async ({
    page,
  }) => {
    let inquiryAccepted = false;

    await page.addInitScript(() => {
      window.localStorage.setItem('divyang_token', 'mock-jwt-token');
    });

    await page.route(
      (u) => u.pathname.startsWith('/api/'),
      async (route) => {
      const url = route.request().url();
      const method = route.request().method();

      if (url.includes('/api/auth/authorize')) {
        await route.fulfill({ json: { allowed: true, role: 'BUYER' } });
        return;
      }
      if (url.includes(`/api/listings/${LISTING_ID}`)) {
        await route.fulfill({
          json: {
            listingId: LISTING_ID,
            sellerId: SELLER_ID,
            sellerName: 'Meera Kumari',
            sellerSlug: 'meera-blue-pottery',
            type: 'PRODUCT',
            categoryNameEn: 'Food Products',
            categoryNameHi: 'खाद्य उत्पाद',
            title: 'Artisanal Almond Chocolates',
            status: 'ACTIVE',
            priceMode: 'MASKED',
            priceLabel: 'Price on Request',
            city: 'Jaipur',
            state: 'Rajasthan',
            images: [{ mediaId: 'm1', url: '/api/media/m1', altText: 'Chocolate box' }],
            isLimitedCard: false,
            description: 'Small-batch dark chocolates crafted with roasted almonds.',
            fssaiDisplay: 'Seller-declared FSSAI no.: 21524001001234',
            moq: 2,
          },
        });
        return;
      }
      if (url.includes('/api/inquiries') && method === 'POST') {
        await route.fulfill({ status: 201, json: { inquiryId: INQ_ID, state: 'SUBMITTED' } });
        return;
      }
      if (url.includes('/api/seller/inquiries') && url.endsWith('/accept')) {
        inquiryAccepted = true;
        await route.fulfill({
          json: {
            inquiryId: INQ_ID,
            state: 'ACCEPTED',
            channels: ['phone', 'email'],
            buyerContact: { name: 'Asha Buyer', mobile: '+919811110000', email: 'buyer@example.com' },
          },
        });
        return;
      }
      if (url.includes('/api/seller/inquiries')) {
        await route.fulfill({
          json: {
            inquiries: [
              {
                inquiryId: INQ_ID,
                buyerId: BUYER_ID,
                buyerName: 'Asha Buyer',
                listingTitle: 'Artisanal Almond Chocolates',
                needType: 'CORPORATE',
                locationCity: 'Mumbai',
                locationState: 'Maharashtra',
                message: 'Ordering 50 chocolate gift boxes for our annual inclusion summit.',
                orgName: 'Naya Horizons CSR Ltd',
                designation: 'CSR Head',
                state: inquiryAccepted ? 'ACCEPTED' : 'SUBMITTED',
                canUndoDecline: false,
                buyerContact: inquiryAccepted
                  ? { name: 'Asha Buyer', mobile: '+919811110000', email: 'buyer@example.com' }
                  : null,
              },
            ],
          },
        });
        return;
      }
      if (url.includes('/api/seller/contact-access')) {
        await route.fulfill({
          json: {
            events: inquiryAccepted
              ? [
                  {
                    reveal_id: 'rev-1',
                    buyer_name: 'Asha Buyer',
                    channels: ['phone', 'email'],
                    revealed_at: '2026-12-10T10:00:00Z',
                    revoked_at: null,
                  },
                ]
              : [],
          },
        });
        return;
      }
      if (url.includes('/api/buyer/inquiries')) {
        await route.fulfill({
          json: {
            inquiries: [
              {
                inquiryId: INQ_ID,
                sellerId: SELLER_ID,
                sellerName: 'Meera Kumari',
                sellerSlug: 'meera-blue-pottery',
                listingId: LISTING_ID,
                listingTitle: 'Artisanal Almond Chocolates',
                needType: 'CORPORATE',
                message: 'Ordering 50 chocolate gift boxes for our annual inclusion summit.',
                state: inquiryAccepted ? 'ACCEPTED' : 'SUBMITTED',
                canResubmit: false,
                expiresAt: '2026-12-17T10:00:00Z',
                revealedContact: inquiryAccepted
                  ? { phone: '+919800000001', email: 'meera@example.com' }
                  : null,
              },
            ],
          },
        });
        return;
      }
      await route.fulfill({ json: {} });
    });

    // 1. Listing detail shows Price on Request, Seller-declared FSSAI (never "verified"), and Disclaimer
    await page.goto(`/l/${LISTING_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Artisanal Almond Chocolates' })).toBeVisible();
    await expect(page.getByText('Price on Request')).toBeVisible();
    await expect(page.getByText('Seller-declared FSSAI no.: 21524001001234')).toBeVisible();
    await expect(page.locator('#main-content').getByText(/Payments and delivery are agreed directly/)).toBeVisible();
    const htmlContent = await page.content();
    expect(htmlContent.toLowerCase()).not.toContain('verified fssai');

    // Submit structured inquiry
    await page.locator('#inq-city').fill('Mumbai');
    await page.locator('#inq-state').fill('Maharashtra');
    await page
      .locator('#inq-msg')
      .fill('Ordering 50 chocolate gift boxes for our annual inclusion summit next month.');
    await page.locator('#inq-consent').check();
    await page.getByRole('button', { name: 'Submit Inquiry' }).click();
    await expect(page.getByRole('status')).toContainText('Inquiry submitted');

    // 2. Seller Inbox: see Corporate inquiry badge, Accept & Reveal Contact, check axe
    await page.goto('/seller/inquiries');
    await expect(page.getByText('Corporate inquiry')).toBeVisible();
    await page.getByRole('button', { name: 'Accept & Reveal Contact' }).click();
    await expect(page.getByText('+919811110000')).toBeVisible();

    const sellerAxe = await new AxeBuilder({ page }).analyze();
    expect(sellerAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    // 3. Buyer My Inquiries sees revealed contact
    await page.goto('/buyer/inquiries');
    await expect(page.getByText('+919800000001')).toBeVisible();
    const buyerAxe = await new AxeBuilder({ page }).analyze();
    expect(buyerAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test('Seller Profile Editor supports keyboard gallery reorder with aria-live announcement (T3-06, T3-13)', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('divyang_token', 'mock-seller-token');
    });

    await page.route(
      (u) => u.pathname.startsWith('/api/'),
      async (route) => {
      const url = route.request().url();
      if (url.includes('/api/auth/authorize')) {
        await route.fulfill({ json: { allowed: true, role: 'SELLER_APPROVED' } });
        return;
      }
      if (url.includes('/api/seller/profile')) {
        await route.fulfill({
          json: {
            profile: {
              sellerId: SELLER_ID,
              displayName: 'Meera Kumari',
              verificationState: 'APPROVED',
              slug: 'meera-blue-pottery',
              headline: 'Blue Pottery Artisan',
              bio: 'Handcrafted ceramic studio in Jaipur.',
              specializationTags: ['Blue Pottery'],
              city: 'Jaipur',
              state: 'Rajasthan',
              yearsExperience: 10,
              availabilityStatus: 'AVAILABLE',
              contactVisibility: 'GATED',
              contactPhone: '+919800000001',
              contactEmail: 'meera@example.com',
              contactWhatsapp: '',
              managerDisclosedPublicly: false,
              publishedAt: null,
            },
            media: [
              {
                mediaId: 'm-1',
                kind: 'GALLERY',
                url: '/api/media/m-1',
                mimeType: 'image/png',
                altText: 'Blue vase',
                suggestedAltText: 'Blue vase',
                sortOrder: 0,
                status: 'ACTIVE',
              },
              {
                mediaId: 'm-2',
                kind: 'GALLERY',
                url: '/api/media/m-2',
                mimeType: 'image/png',
                altText: 'Ceramic bowl',
                suggestedAltText: 'Ceramic bowl',
                sortOrder: 1,
                status: 'ACTIVE',
              },
            ],
            embeds: [],
            pendingModeration: null,
          },
        });
        return;
      }
      await route.fulfill({ json: { reordered: true } });
    });

    await page.goto('/seller/profile');
    await expect(page.getByRole('heading', { level: 1, name: /Seller Profile/ })).toBeVisible();
    await page.getByRole('button', { name: 'Move Down' }).first().click();
    await expect(page.locator('[aria-live="polite"]')).toContainText('Moved Blue vase to position 2 of 2.');

    const enAxe = await new AxeBuilder({ page }).analyze();
    expect(enAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

    await page.getByRole('button', { name: 'Display and language settings' }).click();
    await page.getByRole('button', { name: /हिन्दी/ }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    const hiAxe = await new AxeBuilder({ page }).analyze();
    expect(hiAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test('Search pagination moves focus to results heading and zero-result shows suggestions (T5-07, T5-10)', async ({
    page,
  }) => {
    await page.route('**/api/categories', async (route) => {
      await route.fulfill({
        json: {
          categories: [{ categoryId: 'c1', type: 'PRODUCT', nameEn: 'Art & Craft', nameHi: 'कला और शिल्प' }],
        },
      });
    });

    await page.route('**/api/search**', async (route) => {
      const url = new URL(route.request().url());
      const q = url.searchParams.get('q') ?? '';
      const p = Number(url.searchParams.get('page') ?? 1);
      if (q === 'nonexistentxyz') {
        await route.fulfill({
          json: {
            items: [],
            totalCount: 0,
            page: 1,
            pageSize: 20,
            totalPages: 1,
            nearestEnabled: false,
            suggestions: {
              message: 'No exact matches found. Explore popular categories below.',
              categories: [{ categoryId: 'c1', nameEn: 'Art & Craft', nameHi: 'कला और शिल्प', type: 'PRODUCT' }],
            },
          },
        });
        return;
      }
      await route.fulfill({
        json: {
          items: [
            {
              listingId: LISTING_ID,
              sellerId: SELLER_ID,
              title: `Pottery Item Page ${p}`,
              categoryNameEn: 'Art & Craft',
              categoryNameHi: 'कला और शिल्प',
              sellerName: 'Meera Kumari',
              sellerSlug: 'meera-blue-pottery',
              headline: 'Blue Pottery',
              city: 'Jaipur',
              state: 'Rajasthan',
              priceMode: 'MASKED',
              priceLabel: 'Price on Request',
              firstImage: null,
              isLimitedCard: true,
              loginPromptRequired: true,
            },
          ],
          totalCount: 25,
          page: p,
          pageSize: 20,
          totalPages: 2,
          nearestEnabled: false,
        },
      });
    });

    await page.goto('/search?q=pottery');
    await expect(page.getByText('Pottery Item Page 1')).toBeVisible();
    await page.getByRole('link', { name: 'Next' }).click();
    await expect(page.getByText('Pottery Item Page 2')).toBeVisible();
    await expect(page.locator('#search-results-heading')).toBeFocused();

    await page.goto('/search?q=nonexistentxyz');
    await expect(page.getByText('No matching listings found')).toBeVisible();
    await expect(page.locator('.card').getByRole('button', { name: 'Art & Craft' })).toBeVisible();
  });
});
