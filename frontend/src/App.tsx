import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch, clearStoredSession, decodeJwtPayload, ensureValidAccessToken } from './api/client';
import { Disclaimer } from './components/Disclaimer';
import { RequireCapability } from './components/RequireCapability';
import { ToastProvider } from './components/ToastContext';

interface AuthSession {
  isLoggedIn: boolean;
  role: string | null;
  adminScope: string | null;
}

function getAuthSession(): AuthSession {
  if (typeof window === 'undefined') return { isLoggedIn: false, role: null, adminScope: null };
  const token = window.localStorage.getItem('divyang_token');
  if (!token) return { isLoggedIn: false, role: null, adminScope: null };
  const adminScope = window.localStorage.getItem('divyang_admin_scope');
  const payload = decodeJwtPayload(token);
  if (!payload) {
    return { isLoggedIn: true, role: null, adminScope };
  }
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
    const hasRefresh = Boolean(window.localStorage.getItem('divyang_refresh_token'));
    if (!hasRefresh) {
      clearStoredSession();
      return { isLoggedIn: false, role: null, adminScope: null };
    }
  }
  return { isLoggedIn: true, role: payload.role ?? null, adminScope };
}

const TILE_COLORS = ['#9fd8e6', '#ffd488', '#c9b8f5', '#f5b39a', '#a6e3b4'];

interface StripListing {
  listingId: string;
  title: string;
  sellerName: string;
  sellerSlug: string | null;
  priceLabel: string;
  firstImage: { url: string; altText: string } | null;
}

const HomePage = lazy(async () => ({
  default: function HomePage() {
    const { t } = useTranslation();
    const [items, setItems] = useState<StripListing[]>([]);

    useEffect(() => {
      void apiFetch<{ items: StripListing[] }>('/search?page=1')
        .then((res) => setItems(res.items.slice(0, 8)))
        .catch(() => {});
    }, []);

    const updateGlow = (el: HTMLElement, clientX: number, clientY: number) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--x', `${((clientX - r.left) / r.width) * 100}%`);
      el.style.setProperty('--y', `${((clientY - r.top) / r.height) * 100}%`);
    };

    return (
      <section aria-labelledby="home-heading">
        <div
          className="hero"
          onPointerMove={(e) => updateGlow(e.currentTarget, e.clientX, e.clientY)}
          onPointerDown={(e) => updateGlow(e.currentTarget, e.clientX, e.clientY)}
          onTouchMove={(e) => {
            const touch = e.touches[0];
            if (touch) updateGlow(e.currentTarget, touch.clientX, touch.clientY);
          }}
        >
          <h1 id="home-heading">
            {t('home.prismHeroTitlePre')}
            <span className="sp">{t('home.prismHeroTitleGlow')}</span>
            {t('home.prismHeroTitlePost')}
          </h1>
          <p className="m">{t('home.prismSubtitle')}</p>
          <div className="row">
            <Link to="/search" className="btn">
              {t('nav.discover')}
            </Link>
            <Link to="/join" className="btn o">
              {t('nav.join')}
            </Link>
          </div>
        </div>

        <h2 id="this-week-heading" style={{ marginTop: '36px', marginBottom: '12px' }}>{t('home.thisWeek')}</h2>
        <div className="strip" role="region" aria-labelledby="this-week-heading" tabIndex={0}>
          {items.map((item, idx) => (
            <Link
              key={item.listingId}
              to={`/l/${item.listingId}`}
              className="tile"
              style={{
                background: `linear-gradient(160deg, ${TILE_COLORS[idx % 5]}, ${TILE_COLORS[(idx + 2) % 5]})`,
              }}
            >
              {item.firstImage && (
                <img
                  src={item.firstImage.url}
                  alt=""
                  loading="lazy"
                  className="tile-img"
                />
              )}
              <b>{item.title}</b>
              <span>{item.sellerName}</span>
              <span className="ver" style={{ marginTop: '6px', color: '#0d1b2a' }}>
                {item.priceLabel}
              </span>
            </Link>
          ))}
        </div>

        <div className="card-grid" style={{ marginTop: '28px' }}>
          <article className="card">
            <h2>{t('home.buyerCardTitle')}</h2>
            <p className="m" style={{ marginTop: 0 }}>{t('home.buyerCardBody')}</p>
            <Link to="/join/buyer" className="btn">
              {t('nav.joinBuyer')}
            </Link>
          </article>
          <article className="card">
            <h2>{t('home.sellerCardTitle')}</h2>
            <p className="m" style={{ marginTop: 0 }}>{t('home.sellerCardBody')}</p>
            <Link to="/join/seller" className="btn o">
              {t('nav.joinSeller')}
            </Link>
          </article>
        </div>
      </section>
    );
  },
}));

const JoinHubPage = lazy(async () => ({
  default: function JoinHubPage() {
    const { t } = useTranslation();
    const [track, setTrack] = useState<'seller' | 'buyer'>('seller');
    return (
      <section aria-labelledby="join-hub-heading">
        <div className="form-card">
          <h1 id="join-hub-heading" style={{ fontSize: '2rem' }}>
            {t('nav.join')} abLE
          </h1>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              background: 'var(--bg)',
              border: '1px solid var(--line)',
              borderRadius: '99px',
              padding: '4px',
              margin: '16px 0',
            }}
          >
            <button
              type="button"
              onClick={() => setTrack('buyer')}
              aria-pressed={track === 'buyer'}
              style={{
                borderRadius: '99px',
                background: track === 'buyer' ? 'var(--ink)' : 'transparent',
                color: track === 'buyer' ? 'var(--bg)' : 'var(--mute)',
                fontWeight: 600,
              }}
            >
              {t('inquiries.individual')} / {t('home.buyerCardTitle')}
            </button>
            <button
              type="button"
              onClick={() => setTrack('seller')}
              aria-pressed={track === 'seller'}
              style={{
                borderRadius: '99px',
                background: track === 'seller' ? 'var(--ink)' : 'transparent',
                color: track === 'seller' ? 'var(--bg)' : 'var(--mute)',
                fontWeight: 600,
              }}
            >
              {t('home.sellerCardTitle')}
            </button>
          </div>
          <p className="m">
            {track === 'buyer' ? t('home.buyerCardBody') : t('home.sellerCardBody')}
          </p>
          <Link
            to={track === 'buyer' ? '/join/buyer' : '/join/seller'}
            className="btn"
            style={{ width: '100%', marginTop: '16px' }}
          >
            {track === 'buyer' ? t('nav.joinBuyer') : t('nav.joinSeller')}
          </Link>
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

interface NotifItem {
  id: string;
  text: string;
}

function AppHeader({
  highContrast,
  setHighContrast,
  darkMode,
  setDarkMode,
  textSize,
  setTextSize,
  session,
  onLogout,
}: {
  highContrast: boolean;
  setHighContrast: (v: boolean | ((p: boolean) => boolean)) => void;
  darkMode: boolean;
  setDarkMode: (v: boolean | ((p: boolean) => boolean)) => void;
  textSize: TextSize;
  setTextSize: (v: TextSize) => void;
  session: AuthSession;
  onLogout: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotifItem[]>([
    { id: 'welcome', text: 'Welcome to abLE — Verified Divyangjan Marketplace.' },
  ]);
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        setNotifOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  const toggleLanguage = () => {
    const nextLng = i18n.language === 'hi' ? 'en' : 'hi';
    void i18n.changeLanguage(nextLng);
  };

  const cycleTextSize = () => {
    const order: TextSize[] = ['normal', 'large', 'xlarge'];
    const idx = order.indexOf(textSize);
    setTextSize(order[(idx + 1) % order.length]!);
  };

  const sizeLabel =
    textSize === 'normal'
      ? t('nav.textNormal')
      : textSize === 'large'
        ? t('nav.textLarge')
        : t('nav.textXLarge');

  const isSeller = session.role === 'SELLER_APPROVED' || session.role === 'SELLER_OTHER';
  const isAdmin = session.role === 'ADMIN';
  const isBuyer = session.role === 'BUYER';

  return (
    <div ref={headerRef}>
      <header className="prism-header">
        <Link to="/" className="logo" aria-label={`abLE — ${t('app.title')}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l9 16H3z" />
            <path d="M2 12l8 1" stroke="#ffc65c" />
            <path d="M16 11l6-2M16 14l6 1" stroke="#6cc7e0" />
          </svg>
          <span>abLE</span>
        </Link>

        <nav className="prism-nav" aria-label={t('app.title')}>
          <NavLink to="/" end>
            {t('nav.home')}
          </NavLink>
          <NavLink to="/search">{t('nav.discover')}</NavLink>
          {!session.isLoggedIn && <NavLink to="/join">{t('nav.join')}</NavLink>}
          {isBuyer && <NavLink to="/buyer/inquiries">{t('nav.buyerInquiries')}</NavLink>}
          {isSeller && <NavLink to="/seller/listings">{t('nav.sellerListings')}</NavLink>}
          {isAdmin && (
            <NavLink to={session.adminScope === 'MODERATOR' ? '/admin/moderation' : '/admin/verifications'}>
              {session.adminScope === 'MODERATOR' ? t('nav.adminModeration') : t('nav.review')}
            </NavLink>
          )}
        </nav>

        <div className="hd">
          <button
            type="button"
            className="ib"
            aria-label="Display and language settings"
            aria-expanded={settingsOpen}
            onClick={() => {
              setSettingsOpen((p) => !p);
              setNotifOpen(false);
            }}
          >
            Aa
          </button>

          {session.isLoggedIn && (
            <button
              type="button"
              className="ib"
              aria-label={
                notifications.length > 0
                  ? `${t('nav.notificationsBell')} (${notifications.length})`
                  : t('nav.notificationsBell')
              }
              aria-expanded={notifOpen}
              onClick={() => {
                setNotifOpen((p) => !p);
                setSettingsOpen(false);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {notifications.length > 0 && (
                <span className="badge-count" data-count={notifications.length} aria-hidden="true" />
              )}
            </button>
          )}

          {session.isLoggedIn ? (
            <button
              type="button"
              className="ib"
              onClick={onLogout}
            >
              {t('nav.logout')}
            </button>
          ) : (
            <Link to="/login" className="ib">
              {t('nav.login')}
            </Link>
          )}
        </div>
      </header>

      {settingsOpen && (
        <div className="pop" role="dialog" aria-label="Display and language settings">
          <button type="button" className="pop-row" onClick={toggleLanguage}>
            <strong>{t('nav.languageLabel')}</strong>
            <span>{i18n.language === 'hi' ? t('nav.switchToEnglish') : t('nav.switchToHindi')}</span>
          </button>
          <button type="button" className="pop-row" onClick={() => setHighContrast((p) => !p)}>
            <strong>{t('nav.highContrast')}</strong>
            <span>{highContrast ? 'On' : 'Off'}</span>
          </button>
          <button type="button" className="pop-row" onClick={() => setDarkMode((p) => !p)}>
            <strong>{t('nav.darkMode')}</strong>
            <span>{darkMode ? 'On' : 'Off'}</span>
          </button>
          <button type="button" className="pop-row" onClick={cycleTextSize}>
            <strong>{t('nav.textSizeLabel')}</strong>
            <span>{sizeLabel}</span>
          </button>
          {session.isLoggedIn && (
            <>
              <Link to="/settings/consent" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.consentSettings')}</span>
              </Link>
              <Link to="/settings/notifications" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.notificationSettings')}</span>
              </Link>
            </>
          )}
          {isSeller && (
            <>
              <Link to="/seller/profile" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.sellerProfile')}</span>
              </Link>
              <Link to="/seller/verification" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.sellerVerification')}</span>
              </Link>
              <Link to="/seller/inquiries" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.sellerInquiries')}</span>
              </Link>
            </>
          )}
          {isAdmin && (
            <>
              <Link to="/admin/moderation" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.adminModeration')}</span>
              </Link>
              <Link to="/admin/users" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.adminUsers')}</span>
              </Link>
              <Link to="/admin/analytics" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.adminAnalytics')}</span>
              </Link>
              <Link to="/admin/audit-logs" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.adminAuditLogs')}</span>
              </Link>
            </>
          )}
        </div>
      )}

      {notifOpen && (
        <div className="pop" role="dialog" aria-label={t('nav.notificationsBell')}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <strong>{t('nav.notificationsBell')}</strong>
            {notifications.length > 0 && (
              <button type="button" onClick={() => setNotifications([])} style={{ textDecoration: 'underline' }}>
                {t('nav.clearAll')}
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="m">{t('nav.noNotifications')}</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {notifications.map((n) => (
                <li key={n.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span>{n.text}</span>
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => setNotifications((prev) => prev.filter((x) => x.id !== n.id))}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function AppContent() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState<AuthSession>(() => getAuthSession());
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    return typeof window !== 'undefined' && window.localStorage.getItem('divyang_theme') === 'high-contrast';
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return typeof window !== 'undefined' && window.localStorage.getItem('divyang_dark') === 'true';
  });
  const [textSize, setTextSize] = useState<TextSize>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_text_size') : null;
    return saved === 'large' || saved === 'xlarge' ? saved : 'normal';
  });
  const [showTimeoutWarning, setShowTimeoutWarning] = useState(false);

  useEffect(() => {
    setSession(getAuthSession());
    void ensureValidAccessToken().then(() => {
      setSession(getAuthSession());
    });
  }, [location.pathname]);

  useEffect(() => {
    const onStorage = () => setSession(getAuthSession());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Hide floating bottom nav while an input is focused on mobile
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        document.body.classList.add('kb-open');
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          document.body.classList.remove('kb-open');
        }
      }, 120);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  useEffect(() => {
    if (highContrast) {
      document.documentElement.setAttribute('data-theme', 'high-contrast');
      document.documentElement.classList.add('hc');
      window.localStorage.setItem('divyang_theme', 'high-contrast');
    } else if (darkMode) {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.classList.remove('hc');
      window.localStorage.setItem('divyang_theme', 'dark');
    } else {
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.classList.remove('hc');
      window.localStorage.setItem('divyang_theme', 'normal');
    }
    window.localStorage.setItem('divyang_dark', String(darkMode));
  }, [highContrast, darkMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-text-size', textSize);
    window.localStorage.setItem('divyang_text_size', textSize);
  }, [textSize]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (window.localStorage.getItem('divyang_token')) {
        setShowTimeoutWarning(true);
      }
    }, 13 * 60_000);
    return () => window.clearTimeout(timer);
  }, []);

  const handleLogout = async () => {
    const refreshToken = window.localStorage.getItem('divyang_refresh_token');
    const token = window.localStorage.getItem('divyang_token');
    try {
      await apiFetch('/auth/logout', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // ignore logout error
    }
    clearStoredSession();
    setSession({ isLoggedIn: false, role: null, adminScope: null });
    navigate('/login');
  };

  return (
    <>
      <a href="#main-content" className="skip-link">
        {t('app.skipToContent')}
      </a>

      <AppHeader
        highContrast={highContrast}
        setHighContrast={setHighContrast}
        darkMode={darkMode}
        setDarkMode={setDarkMode}
        textSize={textSize}
        setTextSize={setTextSize}
        session={session}
        onLogout={() => void handleLogout()}
      />

      <main id="main-content" tabIndex={-1}>
        {showTimeoutWarning && (
          <div className="error-summary" role="alert">
            <span>{t('app.sessionWarning')}</span>
            <button type="button" className="btn o" onClick={() => setShowTimeoutWarning(false)}>
              {t('app.extendSession')}
            </button>
          </div>
        )}
        <Suspense fallback={<div role="status">{t('app.loading')}</div>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/discover" element={<SearchPage />} />
            <Route path="/join" element={<JoinHubPage />} />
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
    </>
  );
}

export function AppShell() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </BrowserRouter>
  );
}

export default AppShell;
