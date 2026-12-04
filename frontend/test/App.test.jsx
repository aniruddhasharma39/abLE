import { fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ADMIN_SCOPES, USER_ROLES, VERIFICATION_STATES } from '@divyang/shared';
import { App } from '../src/App.jsx';
import enMessages from '../src/i18n/en.json';
import {
  AdminVerificationQueuePage,
  SellerVerificationPage,
  verificationApi,
} from '../src/features/seller-verification/index.js';
import {
  ListingDetailPage,
  SellerListingsPage,
  catalogueApi,
} from '../src/features/profile-catalogue/index.js';

describe('@divyang/frontend Phase 1a & 1b UI', () => {
  it('renders semantic landmarks, separate Seller/Buyer CTAs, and switches EN/HI cleanly', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getAllByRole('link', { name: 'Join as Seller (Divyang)' })[0]).toHaveAttribute(
      'href',
      '/join/seller',
    );
    expect(screen.getAllByRole('link', { name: 'Join as Buyer' })[0]).toHaveAttribute(
      'href',
      '/join/buyer',
    );

    fireEvent.click(screen.getByRole('button', { name: 'हिन्दी' }));
    expect(document.documentElement.lang).toBe('hi');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'सत्यापित दिव्यांगजन प्रतिभा और कारीगरों को खरीदारों से जोड़ें',
      }),
    ).toBeInTheDocument();
  });

  it('shows focusable error summary and aria-describedby error on invalid Buyer onboarding step', () => {
    render(
      <MemoryRouter initialEntries={['/join/buyer']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Join as Buyer' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveFocus();
    expect(screen.getByLabelText('Full name')).toHaveAttribute('aria-invalid', 'true');
  });

  it('renders Seller onboarding with unbundled DPDP consent step (FR-ONB-01/03/04)', () => {
    render(
      <MemoryRouter initialEntries={['/join/seller']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Aarti Devi' } });
    fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '1994-05-10' } });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Jaipur' } });
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Rajasthan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    fireEvent.change(
      screen.getByLabelText('Mobile number (with country code, e.g. +919876543210)'),
      { target: { value: '+919876543210' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(4);
    for (const box of checkboxes) {
      expect(box).not.toBeChecked();
    }
  });

  it('validates UDID upload fields and displays Verified text badge on SellerVerificationPage (FR-UDID-01, 09)', async () => {
    const spy = vi.spyOn(verificationApi, 'getMyVerification').mockResolvedValue({
      verificationState: VERIFICATION_STATES.DRAFT,
      verifiedBadge: false,
      badgeText: null,
      latestVerification: null,
      notifications: [],
    });

    const sellerSession = {
      accessToken: 'tok',
      user: {
        userId: '01900000-0000-7000-8000-000000000001',
        role: USER_ROLES.SELLER,
        sellerVerificationState: VERIFICATION_STATES.DRAFT,
      },
    };

    const { unmount } = render(
      <IntlProvider locale="en" messages={enMessages}>
        <SellerVerificationPage session={sellerSession} />
      </IntlProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Submit for verification' }));
    expect(screen.getByRole('alert')).toHaveFocus();
    expect(screen.getByLabelText('UDID or Certificate number')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    unmount();

    spy.mockResolvedValue({
      verificationState: VERIFICATION_STATES.APPROVED,
      verifiedBadge: true,
      badgeText: 'Verified by platform staff',
      latestVerification: {
        maskedNumber: 'MH04************90',
      },
      notifications: [],
    });

    render(
      <IntlProvider locale="en" messages={enMessages}>
        <SellerVerificationPage
          session={{
            ...sellerSession,
            user: {
              ...sellerSession.user,
              sellerVerificationState: VERIFICATION_STATES.APPROVED,
            },
          }}
        />
      </IntlProvider>,
    );

    expect(
      await screen.findByText('Status: Approved — Verified by platform staff.'),
    ).toBeInTheDocument();
    spy.mockRestore();
  });

  it('renders Admin queue and blocks short rejection notes on AdminVerificationQueuePage (FR-UDID-05, 07)', async () => {
    const spy = vi.spyOn(verificationApi, 'getAdminQueue').mockResolvedValue({
      items: [
        {
          verificationId: '01900000-0000-7000-8000-000000000099',
          sellerId: '01900000-0000-7000-8000-000000000001',
          sellerName: 'Kiran Artisan',
          documentType: 'UDID_CARD',
          udidNumber: 'MH0420201234567890',
          fraudFlag: 'NONE',
          status: 'SUBMITTED',
          submittedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      duplicateFlags: [],
    });

    render(
      <IntlProvider locale="en" messages={enMessages}>
        <AdminVerificationQueuePage
          session={{
            accessToken: 'adm-tok',
            user: {
              userId: '01900000-0000-7000-8000-000000000002',
              role: USER_ROLES.ADMIN,
              adminScopes: [ADMIN_SCOPES.REVIEWER],
            },
          }}
        />
      </IntlProvider>,
    );

    expect(await screen.findByText('Kiran Artisan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reject Seller' }));
    expect(screen.getByRole('alert')).toHaveFocus();
    expect(screen.getByLabelText('Rejection note (minimum 20 characters)')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    spy.mockRestore();
  });

  it('loads DB categories and defaults new listings to MASKED Price on Request with FR-BND-03 disclaimer', async () => {
    const catSpy = vi.spyOn(catalogueApi, 'listCategories').mockResolvedValue({
      categories: [
        {
          categoryId: '11111111-1111-4111-8111-111111111106',
          type: 'PRODUCT',
          slug: 'food-products',
          nameEn: 'Food Products',
          nameHi: 'खाद्य उत्पाद',
        },
      ],
    });
    const listSpy = vi.spyOn(catalogueApi, 'listMyListings').mockResolvedValue({ listings: [] });

    render(
      <MemoryRouter>
        <IntlProvider locale="en" messages={enMessages}>
          <SellerListingsPage
            locale="en"
            session={{
              accessToken: 'sel-tok',
              user: {
                userId: '01900000-0000-7000-8000-000000000003',
                role: USER_ROLES.SELLER,
              },
            }}
          />
        </IntlProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('option', { name: 'Food Products' })).toBeInTheDocument();
    expect(screen.getByLabelText('Price visibility mode')).toHaveValue('MASKED');
    expect(
      screen.getByLabelText('Seller-declared FSSAI registration number (14 digits, optional)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Payments and delivery are agreed directly between buyer and seller. The platform is not a party to the transaction.',
      ),
    ).toBeInTheDocument();

    catSpy.mockRestore();
    listSpy.mockRestore();
  });

  it('renders ListingDetailPage with MASKED Price on Request, Seller-declared FSSAI, and FR-BND-03 disclaimer', async () => {
    const detailSpy = vi.spyOn(catalogueApi, 'getPublicListing').mockResolvedValue({
      listing: {
        listingId: '33333333-3333-4333-8333-333333333301',
        sellerId: '44444444-4444-4444-8444-444444444401',
        sellerName: 'Meera Foods',
        sellerVerificationState: VERIFICATION_STATES.APPROVED,
        verifiedBadgeText: 'Verified by platform staff',
        type: 'PRODUCT',
        categoryId: '11111111-1111-4111-8111-111111111106',
        categorySlug: 'food-products',
        categoryNameEn: 'Food Products',
        categoryNameHi: 'खाद्य उत्पाद',
        title: 'Millet Laddoo Pack',
        description: 'Homemade festive snacks.',
        tags: [],
        status: 'ACTIVE',
        priceMode: 'MASKED',
        priceDisplay: 'Price on Request',
        fssaiNumber: '12345678901234',
        fssaiDisplayLabel: 'Seller-declared FSSAI no.',
        sampleLinks: [],
        images: [],
        disclaimer:
          'Payments and delivery are agreed directly between buyer and seller. The platform is not a party to the transaction.',
      },
    });

    render(
      <MemoryRouter initialEntries={['/listings/33333333-3333-4333-8333-333333333301']}>
        <IntlProvider locale="en" messages={enMessages}>
          <ListingDetailPage locale="en" />
        </IntlProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Price on Request')).toBeInTheDocument();
    expect(screen.getByText('Seller-declared FSSAI no.: 12345678901234')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Payments and delivery are agreed directly between buyer and seller. The platform is not a party to the transaction.',
      ),
    ).toBeInTheDocument();
    detailSpy.mockRestore();
  });
});
