import { Suspense, lazy, useEffect, useState } from 'react';
import { IntlProvider, FormattedMessage, useIntl } from 'react-intl';
import { Link, Route, Routes, useNavigate } from 'react-router';
import { Button } from 'react-aria-components';
import { ADMIN_SCOPES, LANGUAGES, USER_ROLES } from '@divyang/shared';
import enMessages from './i18n/en.json';
import hiMessages from './i18n/hi.json';
import { APP_ROUTES } from './routes/index.js';
import {
  AccountPage,
  LoginPage,
  RegisterBuyerPage,
  RegisterSellerPage,
} from './features/identity-consent/index.js';
import { SellerVerificationPage } from './features/seller-verification/index.js';
import {
  ListingDetailPage,
  PublicProfilePage,
  SellerListingsPage,
  SellerProfileEditorPage,
} from './features/profile-catalogue/index.js';
import { SearchPage } from './features/search-discovery/index.js';
import {
  BuyerInquiriesPage,
  NotificationsPage,
  SellerInquiriesPage,
  SubmitInquiryPage,
} from './features/inquiry-visibility/index.js';

// Code-split Admin route area per TECH-STACK.md & NFR-PERF-06.
const AdminVerificationQueuePage = lazy(() =>
  import('./features/seller-verification/AdminVerificationQueuePage.jsx').then((m) => ({
    default: m.AdminVerificationQueuePage,
  })),
);

const MESSAGES = {
  [LANGUAGES.EN]: enMessages,
  [LANGUAGES.HI]: hiMessages,
};

function HomePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">
        <FormattedMessage id="app.homeHeading" />
      </h1>
      <p className="text-base text-slate-700">
        <FormattedMessage id="app.homeIntro" />
      </p>
      <div className="flex flex-wrap gap-4">
        <Link
          to={APP_ROUTES.SEARCH}
          className="inline-flex min-h-11 items-center rounded border-2 border-slate-900 px-5 py-2 text-base font-medium text-slate-900"
        >
          <FormattedMessage id="app.searchCta" />
        </Link>
        <Link
          to={APP_ROUTES.JOIN_SELLER}
          className="inline-flex min-h-11 items-center rounded bg-slate-900 px-5 py-2 text-base font-medium text-white"
        >
          <FormattedMessage id="app.joinSellerCta" />
        </Link>
        <Link
          to={APP_ROUTES.JOIN_BUYER}
          className="inline-flex min-h-11 items-center rounded border-2 border-slate-900 px-5 py-2 text-base font-medium text-slate-900"
        >
          <FormattedMessage id="app.joinBuyerCta" />
        </Link>
      </div>
    </div>
  );
}

function AppShell({ locale, setLocale }) {
  const intl = useIntl();
  const navigate = useNavigate();
  const [session, setSession] = useState(null);

  function handleSessionEstablished(nextSession) {
    setSession(nextSession);
    if (nextSession?.user?.role === USER_ROLES.SELLER) {
      navigate(APP_ROUTES.SELLER_VERIFICATION);
    } else if (
      nextSession?.user?.role === USER_ROLES.ADMIN &&
      (nextSession.user.adminScopes?.includes(ADMIN_SCOPES.REVIEWER) ||
        nextSession.user.adminScopes?.includes(ADMIN_SCOPES.SUPER_ADMIN))
    ) {
      navigate(APP_ROUTES.ADMIN_VERIFICATION);
    } else {
      navigate(APP_ROUTES.ACCOUNT);
    }
  }

  const isSeller = session?.user?.role === USER_ROLES.SELLER;
  const isBuyer = session?.user?.role === USER_ROLES.BUYER;
  const isAdminReviewer =
    session?.user?.role === USER_ROLES.ADMIN &&
    (session.user.adminScopes?.includes(ADMIN_SCOPES.REVIEWER) ||
      session.user.adminScopes?.includes(ADMIN_SCOPES.SUPER_ADMIN));

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-slate-900 focus:px-4 focus:py-3 focus:text-white"
      >
        <FormattedMessage id="app.skipToContent" />
      </a>

      <header className="border-b border-slate-200 px-4 py-4">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
          <Link
            to={APP_ROUTES.HOME}
            className="inline-flex min-h-11 items-center text-lg font-semibold"
          >
            <FormattedMessage id="app.title" />
          </Link>

          <div className="flex flex-wrap items-center gap-4">
            <nav
              aria-label={intl.formatMessage({ id: 'app.navLabel' })}
              className="flex flex-wrap gap-3"
            >
              <Link
                to={APP_ROUTES.SEARCH}
                className="inline-flex min-h-11 items-center px-2 underline"
              >
                <FormattedMessage id="app.searchCta" />
              </Link>
              <Link
                to={APP_ROUTES.JOIN_SELLER}
                className="inline-flex min-h-11 items-center px-2 underline"
              >
                <FormattedMessage id="app.joinSellerCta" />
              </Link>
              <Link
                to={APP_ROUTES.JOIN_BUYER}
                className="inline-flex min-h-11 items-center px-2 underline"
              >
                <FormattedMessage id="app.joinBuyerCta" />
              </Link>
              {isSeller ? (
                <>
                  <Link
                    to={APP_ROUTES.SELLER_VERIFICATION}
                    className="inline-flex min-h-11 items-center px-2 underline"
                  >
                    <FormattedMessage id="app.sellerVerificationCta" />
                  </Link>
                  <Link
                    to={APP_ROUTES.SELLER_PROFILE}
                    className="inline-flex min-h-11 items-center px-2 underline"
                  >
                    <FormattedMessage id="app.sellerProfileCta" />
                  </Link>
                  <Link
                    to={APP_ROUTES.SELLER_LISTINGS}
                    className="inline-flex min-h-11 items-center px-2 underline"
                  >
                    <FormattedMessage id="app.sellerListingsCta" />
                  </Link>
                  <Link
                    to={APP_ROUTES.SELLER_INQUIRIES}
                    className="inline-flex min-h-11 items-center px-2 underline"
                  >
                    <FormattedMessage id="app.sellerInquiriesCta" />
                  </Link>
                </>
              ) : null}
              {isBuyer ? (
                <Link
                  to={APP_ROUTES.BUYER_INQUIRIES}
                  className="inline-flex min-h-11 items-center px-2 underline"
                >
                  <FormattedMessage id="app.buyerInquiriesCta" />
                </Link>
              ) : null}
              {isAdminReviewer ? (
                <Link
                  to={APP_ROUTES.ADMIN_VERIFICATION}
                  className="inline-flex min-h-11 items-center px-2 underline"
                >
                  <FormattedMessage id="app.adminQueueCta" />
                </Link>
              ) : null}
              {session ? (
                <>
                  <Link
                    to={APP_ROUTES.NOTIFICATIONS}
                    className="inline-flex min-h-11 items-center px-2 underline"
                  >
                    <FormattedMessage id="app.notificationsCta" />
                  </Link>
                  <Link
                    to={APP_ROUTES.ACCOUNT}
                    className="inline-flex min-h-11 items-center px-2 underline"
                  >
                    <FormattedMessage id="app.accountCta" />
                  </Link>
                </>
              ) : (
                <Link
                  to={APP_ROUTES.LOGIN}
                  className="inline-flex min-h-11 items-center px-2 underline"
                >
                  <FormattedMessage id="app.loginCta" />
                </Link>
              )}
            </nav>

            <div
              role="group"
              aria-label={intl.formatMessage({ id: 'app.languageLabel' })}
              className="flex gap-2"
            >
              <Button
                type="button"
                onPress={() => setLocale(LANGUAGES.EN)}
                aria-pressed={locale === LANGUAGES.EN}
                className="min-h-11 min-w-11 rounded border border-slate-400 px-3 py-2 text-sm font-medium"
              >
                English
              </Button>
              <Button
                type="button"
                onPress={() => setLocale(LANGUAGES.HI)}
                aria-pressed={locale === LANGUAGES.HI}
                lang="hi"
                className="min-h-11 min-w-11 rounded border border-slate-400 px-3 py-2 text-sm font-medium"
              >
                हिन्दी
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Suspense fallback={<p>...</p>}>
          <Routes>
            <Route path={APP_ROUTES.HOME} element={<HomePage />} />
            <Route
              path={APP_ROUTES.JOIN_BUYER}
              element={
                <RegisterBuyerPage
                  locale={locale}
                  onSessionEstablished={handleSessionEstablished}
                />
              }
            />
            <Route
              path={APP_ROUTES.JOIN_SELLER}
              element={
                <RegisterSellerPage
                  locale={locale}
                  onSessionEstablished={handleSessionEstablished}
                />
              }
            />
            <Route
              path={APP_ROUTES.LOGIN}
              element={<LoginPage onSessionEstablished={handleSessionEstablished} />}
            />
            <Route
              path={APP_ROUTES.ACCOUNT}
              element={<AccountPage session={session} onSignOut={() => setSession(null)} />}
            />
            <Route
              path={APP_ROUTES.SELLER_VERIFICATION}
              element={<SellerVerificationPage session={session} />}
            />
            <Route
              path={APP_ROUTES.ADMIN_VERIFICATION}
              element={<AdminVerificationQueuePage session={session} />}
            />
            <Route
              path={APP_ROUTES.SELLER_PROFILE}
              element={<SellerProfileEditorPage session={session} />}
            />
            <Route
              path={APP_ROUTES.SELLER_LISTINGS}
              element={<SellerListingsPage session={session} locale={locale} />}
            />
            <Route
              path={APP_ROUTES.PUBLIC_PROFILE}
              element={<PublicProfilePage session={session} locale={locale} />}
            />
            <Route
              path={APP_ROUTES.LISTING_DETAIL}
              element={<ListingDetailPage session={session} locale={locale} />}
            />
            <Route
              path={APP_ROUTES.SEARCH}
              element={<SearchPage session={session} locale={locale} />}
            />
            <Route
              path={APP_ROUTES.INQUIRE_SELLER}
              element={<SubmitInquiryPage session={session} />}
            />
            <Route
              path={APP_ROUTES.SELLER_INQUIRIES}
              element={<SellerInquiriesPage session={session} />}
            />
            <Route
              path={APP_ROUTES.BUYER_INQUIRIES}
              element={<BuyerInquiriesPage session={session} />}
            />
            <Route
              path={APP_ROUTES.NOTIFICATIONS}
              element={<NotificationsPage session={session} />}
            />
          </Routes>
        </Suspense>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-700">
        <div className="mx-auto max-w-5xl">
          <FormattedMessage id="app.nonTransactionalNotice" />
        </div>
      </footer>
    </div>
  );
}

export function App({ initialLocale = LANGUAGES.EN }) {
  const [locale, setLocale] = useState(initialLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <IntlProvider locale={locale} messages={MESSAGES[locale]} defaultLocale={LANGUAGES.EN}>
      <AppShell locale={locale} setLocale={setLocale} />
    </IntlProvider>
  );
}
