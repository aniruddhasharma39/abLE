import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from './api/client';
import { Disclaimer } from './components/Disclaimer';
import { RequireCapability } from './components/RequireCapability';

interface AuthSession {
  isLoggedIn: boolean;
  role: string | null;
}

function getAuthSession(): AuthSession {
  if (typeof window === 'undefined') return { isLoggedIn: false, role: null };
  const token = window.localStorage.getItem('divyang_token');
  if (!token) return { isLoggedIn: false, role: null };
  try {
    const parts = token.split('.');
    const payloadPart = parts[1];
    if (parts.length !== 3 || !payloadPart) return { isLoggedIn: true, role: null };
    const payload = JSON.parse(window.atob(payloadPart.replace(/-/g, '+').replace(/_/g, '/'))) as {
      role?: string;
    };
    return { isLoggedIn: true, role: payload.role ?? null };
  } catch {
    return { isLoggedIn: true, role: null };
  }
}

const HomePage = lazy(async () => ({
  default: function HomePage() {
    const { t } = useTranslation();
    return (
      <section aria-labelledby="home-heading">
        <div className="hero">
          <span className="hero-badge">{t('home.badge')}</span>
          <h1 id="home-heading">{t('home.heading')}</h1>
          <p>{t('home.subtitle')}</p>
          <div className="hero-actions">
            <Link to="/search" className="btn-primary">
              {t('nav.search')}
            </Link>
            <Link to="/login" className="btn-secondary">
              {t('nav.login')}
            </Link>
          </div>
        </div>
        <div className="card-grid">
          <article className="card">
            <h2>{t('home.buyerCardTitle')}</h2>
            <p>{t('home.buyerCardBody')}</p>
            <Link to="/join/buyer" className="btn-primary">
              {t('nav.joinBuyer')}
            </Link>
          </article>
          <article className="card">
            <h2>{t('home.sellerCardTitle')}</h2>
            <p>{t('home.sellerCardBody')}</p>
            <Link to="/join/seller" className="btn-primary">
              {t('nav.joinSeller')}
            </Link>
          </article>
        </div>
        <h2 style={{ marginTop: '32px' }}>{t('home.howItWorksHeading')}</h2>
        <div className="card-grid">
          <article className="card">
            <h3>{t('home.step1Title')}</h3>
            <p>{t('home.step1Body')}</p>
          </article>
          <article className="card">
            <h3>{t('home.step2Title')}</h3>
            <p>{t('home.step2Body')}</p>
          </article>
          <article className="card">
            <h3>{t('home.step3Title')}</h3>
            <p>{t('home.step3Body')}</p>
          </article>
        </div>
      </section>
    );
  },
}));

const JoinBuyerPage = lazy(() => import('./pages/JoinBuyerPage'));
const JoinSellerPage = lazy(() => import('./pages/JoinSellerPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const ConsentSettingsPage = lazy(() => import('./pages/ConsentSettingsPage'));
const DevOutboxPage = lazy(() => import('./pages/DevOutboxPage'));
const SellerVerificationPage = lazy(() => import('./pages/SellerVerificationPage'));
const SellerProfileEditorPage = lazy(() => import('./pages/SellerProfileEditorPage'));
const SellerListingsPage = lazy(() => import('./pages/SellerListingsPage'));
const SellerInquiriesPage = lazy(() => import('./pages/SellerInquiriesPage'));
const BuyerInquiriesPage = lazy(() => import('./pages/BuyerInquiriesPage'));
const NotificationSettingsPage = lazy(() => import('./pages/NotificationSettingsPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const PublicSellerProfilePage = lazy(() => import('./pages/PublicSellerProfilePage'));
const ListingDetailPage = lazy(() => import('./pages/ListingDetailPage'));
const AdminVerificationsPage = lazy(() => import('./pages/AdminVerificationsPage'));
const AdminCategoriesPage = lazy(() => import('./pages/AdminCategoriesPage'));
const AdminModerationPage = lazy(() => import('./pages/AdminModerationPage'));
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'));
const AdminAnalyticsPage = lazy(() => import('./pages/AdminAnalyticsPage'));
const AdminAuditLogsPage = lazy(() => import('./pages/AdminAuditLogsPage'));

const AccessibilityPage = lazy(async () => ({
  default: function AccessibilityPage() {
    const { t } = useTranslation();
    return (
      <section aria-labelledby="a11y-heading">
        <h1 id="a11y-heading">{t('accessibility.heading')}</h1>
        <p>{t('accessibility.conformance')}</p>
        <p>{t('accessibility.feedback')}</p>
      </section>
    );
  },
}));

const LegalPage = lazy(async () => ({
  default: function LegalPage({ kind }: { kind: 'terms' | 'privacy' | 'grievance' }) {
    const { t } = useTranslation();
    return (
      <section aria-labelledby="legal-heading">
        <h1 id="legal-heading">{t(`legal.${kind}Heading`)}</h1>
        <p>{t(`legal.${kind}Body`)}</p>
      </section>
    );
  },
}));

type TextSize = 'normal' | 'large' | 'xlarge';

export function AppShell() {
  const { t, i18n } = useTranslation();
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    return typeof window !== 'undefined' && window.localStorage.getItem('divyang_theme') === 'high-contrast';
  });
  const [textSize, setTextSize] = useState<TextSize>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_text_size') : null;
    return saved === 'large' || saved === 'xlarge' ? saved : 'normal';
  });
  const [showTimeoutWarning, setShowTimeoutWarning] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);

  useEffect(() => {
    if (highContrast) {
      document.documentElement.setAttribute('data-theme', 'high-contrast');
      window.localStorage.setItem('divyang_theme', 'high-contrast');
    } else {
      document.documentElement.removeAttribute('data-theme');
      window.localStorage.setItem('divyang_theme', 'normal');
    }
  }, [highContrast]);

  useEffect(() => {
    document.documentElement.setAttribute('data-text-size', textSize);
    window.localStorage.setItem('divyang_text_size', textSize);
  }, [textSize]);

  // Session timeout warning 2 minutes before 15-minute expiry (IF-UI-10)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (window.localStorage.getItem('divyang_token')) {
        setShowTimeoutWarning(true);
      }
    }, 13 * 60_000);
    return () => window.clearTimeout(timer);
  }, [sessionVersion]);

  const handleExtendSession = async () => {
    const refreshToken = window.localStorage.getItem('divyang_refresh_token');
    if (refreshToken) {
      try {
        const res = await apiFetch<{ accessToken: string }>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        });
        window.localStorage.setItem('divyang_token', res.accessToken);
      } catch {
        // fallback: still dismiss banner if refresh endpoint unavailable
      }
    }
    setShowTimeoutWarning(false);
    setSessionVersion((v) => v + 1);
  };

interface NavHeaderProps {
  highContrast: boolean;
  onToggleHighContrast: () => void;
  textSize: TextSize;
  onChangeTextSize: (size: TextSize) => void;
  onToggleLanguage: () => void;
}

function NavHeader({
  highContrast,
  onToggleHighContrast,
  textSize,
  onChangeTextSize,
  onToggleLanguage,
}: NavHeaderProps) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [auth, setAuth] = useState<AuthSession>(() => getAuthSession());

  useEffect(() => {
    setAuth(getAuthSession());
  }, [location.pathname]);

  useEffect(() => {
    const onStorage = () => setAuth(getAuthSession());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const handleLogout = () => {
    window.localStorage.removeItem('divyang_token');
    window.localStorage.removeItem('divyang_refresh_token');
    window.localStorage.removeItem('divyang_admin_scope');
    setAuth({ isLoggedIn: false, role: null });
    navigate('/');
  };

  const isBuyer = auth.role === 'BUYER';
  const isSeller = auth.role === 'SELLER_APPROVED' || auth.role === 'SELLER_OTHER';
  const isAdmin = auth.role === 'ADMIN';

  return (
    <header>
      <nav className="nav-bar" aria-label={t('app.title')}>
        <Link to="/" className="nav-brand">
          abLE
        </Link>
        <div className="nav-links">
          <NavLink to="/" end>
            {t('nav.home')}
          </NavLink>
          <NavLink to="/search">{t('nav.search')}</NavLink>
          {!auth.isLoggedIn && <NavLink to="/login">{t('nav.login')}</NavLink>}
          {isSeller && (
            <>
              <NavLink to="/seller/profile">{t('nav.sellerProfile')}</NavLink>
              <NavLink to="/seller/listings">{t('nav.sellerListings')}</NavLink>
              <NavLink to="/seller/inquiries">{t('nav.sellerInquiries')}</NavLink>
            </>
          )}
          {isBuyer && <NavLink to="/buyer/inquiries">{t('nav.buyerInquiries')}</NavLink>}
          {auth.isLoggedIn && (
            <>
              <NavLink to="/settings/notifications">{t('nav.notificationSettings')}</NavLink>
              <NavLink to="/settings/consent">{t('nav.consentSettings')}</NavLink>
            </>
          )}
          {isAdmin && (
            <>
              <NavLink to="/admin/moderation">{t('nav.adminModeration')}</NavLink>
              <NavLink to="/admin/users">{t('nav.adminUsers')}</NavLink>
              <NavLink to="/admin/analytics">{t('nav.adminAnalytics')}</NavLink>
              <NavLink to="/admin/audit-logs">{t('nav.adminAuditLogs')}</NavLink>
            </>
          )}
          {import.meta.env.DEV && <NavLink to="/dev/outbox">{t('nav.devOutbox')}</NavLink>}
        </div>
        <div className="nav-utils">
          {auth.isLoggedIn && (
            <button type="button" className="btn-secondary" onClick={handleLogout}>
              {t('nav.logout')}
            </button>
          )}
          <button type="button" onClick={onToggleLanguage}>
            {i18n.language === 'hi' ? t('nav.switchToEnglish') : t('nav.switchToHindi')}
          </button>
          <button type="button" onClick={onToggleHighContrast} aria-pressed={highContrast}>
            {t('nav.highContrast')}: {highContrast ? 'On' : 'Off'}
          </button>
          <label htmlFor="text-size-select">{t('nav.textSizeLabel')}</label>
          <select
            id="text-size-select"
            value={textSize}
            onChange={(e) => onChangeTextSize(e.target.value as TextSize)}
          >
            <option value="normal">{t('nav.textNormal')}</option>
            <option value="large">{t('nav.textLarge')}</option>
            <option value="xlarge">{t('nav.textXLarge')}</option>
          </select>
        </div>
      </nav>
    </header>
  );
}
  const toggleLanguage = () => {
    const nextLng = i18n.language === 'hi' ? 'en' : 'hi';
    void i18n.changeLanguage(nextLng);
  };

  return (
    <BrowserRouter>
      <a href="#main-content" className="skip-link">
        {t('app.skipToContent')}
      </a>
      <NavHeader
        highContrast={highContrast}
        onToggleHighContrast={() => setHighContrast((prev) => !prev)}
        textSize={textSize}
        onChangeTextSize={setTextSize}
        onToggleLanguage={toggleLanguage}
      />
      <main id="main-content" tabIndex={-1}>
        {showTimeoutWarning && (
          <div className="error-summary" role="alert">
            <span>{t('app.sessionWarning')}</span>
            <button type="button" onClick={handleExtendSession}>
              {t('app.extendSession')}
            </button>
          </div>
        )}
        <Suspense fallback={<div className="loading-state" role="status">{t('app.loading')}</div>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/join/buyer" element={<JoinBuyerPage />} />
            <Route path="/join/seller" element={<JoinSellerPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/settings/consent" element={<ConsentSettingsPage />} />
            <Route path="/settings/notifications" element={<NotificationSettingsPage />} />
            <Route
              path="/buyer/inquiries"
              element={
                <RequireCapability capability="submit_inquiry">
                  <BuyerInquiriesPage />
                </RequireCapability>
              }
            />
            <Route
              path="/seller/inquiries"
              element={
                <RequireCapability capability="manage_listing">
                  <SellerInquiriesPage />
                </RequireCapability>
              }
            />
            <Route
              path="/seller/verification"
              element={
                <RequireCapability capability="manage_listing">
                  <SellerVerificationPage />
                </RequireCapability>
              }
            />
            <Route
              path="/seller/profile"
              element={
                <RequireCapability capability="manage_listing">
                  <SellerProfileEditorPage />
                </RequireCapability>
              }
            />
            <Route
              path="/seller/listings"
              element={
                <RequireCapability capability="manage_listing">
                  <SellerListingsPage />
                </RequireCapability>
              }
            />
            <Route path="/s/:slug" element={<PublicSellerProfilePage />} />
            <Route path="/l/:id" element={<ListingDetailPage />} />
            <Route
              path="/admin/categories"
              element={
                <RequireCapability capability="moderate_reports_listings">
                  <AdminCategoriesPage />
                </RequireCapability>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireCapability capability="approve_reject_seller">
                  <AdminVerificationsPage />
                </RequireCapability>
              }
            />
            <Route
              path="/admin/verifications"
              element={
                <RequireCapability capability="approve_reject_seller">
                  <AdminVerificationsPage />
                </RequireCapability>
              }
            />
            <Route
              path="/admin/moderation"
              element={
                <RequireCapability capability="moderate_reports_listings">
                  <AdminModerationPage />
                </RequireCapability>
              }
            />
            <Route
              path="/admin/users"
              element={
                <RequireCapability capability="manage_user_status">
                  <AdminUsersPage />
                </RequireCapability>
              }
            />
            <Route
              path="/admin/analytics"
              element={
                <RequireCapability capability="view_analytics">
                  <AdminAnalyticsPage />
                </RequireCapability>
              }
            />
            <Route
              path="/admin/audit-logs"
              element={
                <RequireCapability capability="read_audit_log">
                  <AdminAuditLogsPage />
                </RequireCapability>
              }
            />
            {import.meta.env.DEV && <Route path="/dev/outbox" element={<DevOutboxPage />} />}
            <Route path="/accessibility" element={<AccessibilityPage />} />
            <Route path="/terms" element={<LegalPage kind="terms" />} />
            <Route path="/privacy" element={<LegalPage kind="privacy" />} />
            <Route path="/grievance" element={<LegalPage kind="grievance" />} />
          </Routes>
        </Suspense>
      </main>
      <footer>
        <div className="footer-inner">
          <div className="footer-links">
            <Link to="/accessibility">{t('nav.accessibility')}</Link>
            <Link to="/terms">{t('footer.terms')}</Link>
            <Link to="/privacy">{t('footer.privacy')}</Link>
            <Link to="/grievance">{t('footer.grievance')}</Link>
          </div>
          <Disclaimer />
        </div>
      </footer>
    </BrowserRouter>
  );
}

export default AppShell;
