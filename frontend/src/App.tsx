import { Component, Suspense, lazy, useEffect, useRef, useState, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  apiFetch,
  clearStoredSession,
  decodeJwtPayload,
  ensureValidAccessToken,
  getSeenSellerInquiryIds,
  markSellerInquiriesSeen,
} from './api/client';
import { AuthImage } from './components/AuthImage';
import { Disclaimer } from './components/Disclaimer';
import { UserAvatarIcon } from './components/Icons';
import { RequireCapability } from './components/RequireCapability';
import { ToastProvider, useToast } from './components/ToastContext';
import LoginPage from './pages/LoginPage';

function lazyWithRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const mod = await factory();
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem('prism_chunk_reload');
      }
      return mod;
    } catch (err) {
      if (typeof window !== 'undefined') {
        const retried = window.sessionStorage.getItem('prism_chunk_reload');
        if (!retried) {
          window.sessionStorage.setItem('prism_chunk_reload', '1');
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      }
      throw err;
    }
  });
}

class RouteErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Failed to render page' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled gracefully by fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="card" role="alert">
          <h1>Unable to load this page</h1>
          <p className="muted">
            A new version of Prism may have been deployed. Please reload the page to continue.
          </p>
          <button
            type="button"
            className="btn pri"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => window.location.reload()}
          >
            Reload Page
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}

interface AuthSession {
  isLoggedIn: boolean;
  userId: string | null;
  role: string | null;
  adminScope: string | null;
}

function getAuthSession(): AuthSession {
  if (typeof window === 'undefined') return { isLoggedIn: false, userId: null, role: null, adminScope: null };
  const token = window.localStorage.getItem('divyang_token');
  if (!token) return { isLoggedIn: false, userId: null, role: null, adminScope: null };
  const adminScope = window.localStorage.getItem('divyang_admin_scope');
  const payload = decodeJwtPayload(token);
  if (!payload) {
    return { isLoggedIn: true, userId: null, role: null, adminScope };
  }
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
    const hasRefresh = Boolean(window.localStorage.getItem('divyang_refresh_token'));
    if (!hasRefresh) {
      clearStoredSession();
      return { isLoggedIn: false, userId: null, role: null, adminScope: null };
    }
  }
  return {
    isLoggedIn: true,
    userId: typeof payload.sub === 'string' ? payload.sub : null,
    role: payload.role ?? null,
    adminScope,
  };
}

const TILE_COLORS = ['#9fd8e6', '#ffd488', '#c9b8f5', '#f5b39a', '#a6e3b4'];

interface StripListing {
  listingId: string;
  title: string;
  categoryNameEn?: string;
  categoryNameHi?: string;
  city?: string;
  sellerName: string;
  sellerSlug: string | null;
  priceLabel: string;
  firstImage: { url: string; altText: string } | null;
}

function HomePage() {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<StripListing[]>([]);

    useEffect(() => {
      void apiFetch<{ items: StripListing[] }>('/search?page=1')
        .then((res) => setItems(res.items.slice(0, 20)))
        .catch(() => {});
    }, []);

    const stripItems = items.slice(0, 10);

    return (
      <section aria-labelledby="home-heading">
        <div className="home-brand-intro">
          <h1 id="home-heading" className="home-brand-h1">
            {t('home.brandHeading')}
          </h1>
          <p className="home-tagline-cursive">{t('app.tagline')}</p>
        </div>

        <h2 id="this-week-heading" style={{ marginTop: '14px', marginBottom: '12px' }}>{t('home.thisWeek')}</h2>
        <div className="strip" role="region" aria-labelledby="this-week-heading" tabIndex={0}>
          {stripItems.map((item, idx) => (
            <Link
              key={item.listingId}
              to={`/l/${item.listingId}`}
              className="tile tile-card tile-strip"
            >
              <div
                className="tile-media"
                style={{
                  background: `linear-gradient(145deg, ${TILE_COLORS[idx % 5]}, ${TILE_COLORS[(idx + 2) % 5]})`,
                }}
              >
                {item.firstImage ? (
                  <AuthImage
                    src={item.firstImage.url}
                    alt=""
                    loading={idx < 6 ? 'eager' : 'lazy'}
                    className="tile-photo"
                  />
                ) : (
                  <span className="tile-fallback-tag">
                    {i18n.language === 'hi' && item.categoryNameHi ? item.categoryNameHi : item.categoryNameEn ?? ''}
                  </span>
                )}
              </div>
              <div className="tile-body">
                <b className="tile-title-link">{item.title}</b>
                <span className="tile-sub">{item.sellerName}</span>
                <span className="ver tile-price">
                  {item.priceLabel}
                </span>
              </div>
            </Link>
          ))}
        </div>

        {items.length > 0 && (
          <div style={{ marginTop: '36px' }}>
            <div className="page-head-actions" style={{ marginBottom: '12px' }}>
              <h2 id="featured-marketplace-heading">{t('home.featuredCatalogHeading')}</h2>
              <Link to="/search" className="btn sec">
                {t('home.browseAllBtn')}
              </Link>
            </div>
            <div className="grid" aria-labelledby="featured-marketplace-heading">
              {items.map((item, idx) => (
                <article key={`grid-${item.listingId}`} className="tile tile-card">
                  <Link
                    to={`/l/${item.listingId}`}
                    className="tile-media"
                    style={{
                      background: `linear-gradient(145deg, ${TILE_COLORS[idx % 5]}, ${TILE_COLORS[(idx + 2) % 5]})`,
                    }}
                  >
                    {item.firstImage ? (
                      <AuthImage
                        src={item.firstImage.url}
                        alt={item.firstImage.altText || item.title}
                        loading={idx < 8 ? 'eager' : 'lazy'}
                        className="tile-photo"
                      />
                    ) : (
                      <span className="tile-fallback-tag">
                        {i18n.language === 'hi' && item.categoryNameHi ? item.categoryNameHi : item.categoryNameEn ?? ''}
                      </span>
                    )}
                  </Link>
                  <div className="tile-body">
                    <Link to={`/l/${item.listingId}`} className="tile-title-link">
                      {item.title}
                    </Link>
                    <span className="tile-sub">
                      {(i18n.language === 'hi' && item.categoryNameHi ? item.categoryNameHi : item.categoryNameEn) ?? ''}
                      {item.city ? ` · ${item.city}` : ''}
                    </span>
                    <span className="ver tile-price">{item.priceLabel}</span>
                    {item.sellerSlug ? (
                      <Link to={`/s/${item.sellerSlug}`} className="tile-seller-link">
                        {item.sellerName}
                      </Link>
                    ) : (
                      <span className="tile-sub">{item.sellerName}</span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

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
}

const JoinHubPage = lazy(async () => ({
  default: function JoinHubPage() {
    const { t } = useTranslation();
    const [track, setTrack] = useState<'seller' | 'buyer'>('seller');
    return (
      <section aria-labelledby="join-hub-heading">
        <div className="form-card">
          <h1 id="join-hub-heading" style={{ fontSize: '2rem' }}>
            {t('nav.join')} Prism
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

const JoinBuyerPage = lazyWithRetry(() => import('./pages/JoinBuyerPage'));
const JoinSellerPage = lazyWithRetry(() => import('./pages/JoinSellerPage'));
const ForgotPasswordPage = lazyWithRetry(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazyWithRetry(() => import('./pages/ResetPasswordPage'));
const ConsentSettingsPage = lazyWithRetry(() => import('./pages/ConsentSettingsPage'));
const DevOutboxPage = lazyWithRetry(() => import('./pages/DevOutboxPage'));
const SellerVerificationPage = lazyWithRetry(() => import('./pages/SellerVerificationPage'));
const SellerProfileEditorPage = lazyWithRetry(() => import('./pages/SellerProfileEditorPage'));
const SellerListingsPage = lazyWithRetry(() => import('./pages/SellerListingsPage'));
const SellerInquiriesPage = lazyWithRetry(() => import('./pages/SellerInquiriesPage'));
const BuyerInquiriesPage = lazyWithRetry(() => import('./pages/BuyerInquiriesPage'));
const NotificationSettingsPage = lazyWithRetry(() => import('./pages/NotificationSettingsPage'));
const SearchPage = lazyWithRetry(() => import('./pages/SearchPage'));
const PublicSellerProfilePage = lazyWithRetry(() => import('./pages/PublicSellerProfilePage'));
const ListingDetailPage = lazyWithRetry(() => import('./pages/ListingDetailPage'));
const AdminVerificationsPage = lazyWithRetry(() => import('./pages/AdminVerificationsPage'));
const AdminCategoriesPage = lazyWithRetry(() => import('./pages/AdminCategoriesPage'));
const AdminModerationPage = lazyWithRetry(() => import('./pages/AdminModerationPage'));
const AdminUsersPage = lazyWithRetry(() => import('./pages/AdminUsersPage'));
const AdminAnalyticsPage = lazyWithRetry(() => import('./pages/AdminAnalyticsPage'));
const AdminAuditLogsPage = lazyWithRetry(() => import('./pages/AdminAuditLogsPage'));
const AccountPage = lazyWithRetry(() => import('./pages/AccountPage'));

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
  event?: string;
  text: string;
  link?: string;
  sentAt?: string;
}

function AppHeader({
  highContrast,
  setHighContrast,
  darkMode,
  setDarkMode,
  textSize,
  setTextSize,
  session,
}: {
  highContrast: boolean;
  setHighContrast: (v: boolean | ((p: boolean) => boolean)) => void;
  darkMode: boolean;
  setDarkMode: (v: boolean | ((p: boolean) => boolean)) => void;
  textSize: TextSize;
  setTextSize: (v: TextSize) => void;
  session: AuthSession;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotifItem[]>([]);
  const [pendingInquiryCount, setPendingInquiryCount] = useState(0);
  const [meInfo, setMeInfo] = useState<{ displayName: string; avatarUrl: string | null } | null>(null);
  const headerRef = useRef<HTMLDivElement>(null);

  const isSeller = session.role === 'SELLER_APPROVED' || session.role === 'SELLER_OTHER';
  const isAdmin = session.role === 'ADMIN';
  const isBuyer = session.role === 'BUYER';

  useEffect(() => {
    if (!session.isLoggedIn) {
      setNotifications([]);
      setPendingInquiryCount(0);
      setMeInfo(null);
      return;
    }
    let cancelled = false;
    const refreshHeaderActivity = async () => {
      const token = await ensureValidAccessToken();
      if (!token || cancelled) return;
      const headers = { Authorization: `Bearer ${token}` };
      void apiFetch<{ user?: { displayName?: string; avatarUrl?: string | null } }>('/auth/me', { headers })
        .then((res) => {
          if (!cancelled && res?.user) {
            setMeInfo({
              displayName: res.user.displayName || '',
              avatarUrl: res.user.avatarUrl ?? null,
            });
          }
        })
        .catch(() => {});
      void apiFetch<{ notifications?: NotifItem[] }>('/notifications', { headers })
        .then((res) => {
          if (!cancelled && Array.isArray(res?.notifications)) {
            setNotifications(res.notifications);
          }
        })
        .catch(() => {});
      if (isSeller) {
        if (location.pathname.startsWith('/seller/inquiries')) {
          setPendingInquiryCount(0);
        }
        void apiFetch<{ inquiries?: Array<{ inquiryId: string }> }>('/seller/inquiries?state=SUBMITTED', { headers })
          .then((res) => {
            if (cancelled || !Array.isArray(res?.inquiries)) return;
            const ids = res.inquiries.map((i) => i.inquiryId).filter(Boolean);
            if (location.pathname.startsWith('/seller/inquiries')) {
              markSellerInquiriesSeen(session.userId, ids);
              setPendingInquiryCount(0);
              return;
            }
            const seenIds = getSeenSellerInquiryIds(session.userId);
            setPendingInquiryCount(ids.filter((id) => !seenIds.has(id)).length);
          })
          .catch(() => {});
      } else {
        setPendingInquiryCount(0);
      }
    };
    void refreshHeaderActivity();
    const onUpdated = () => {
      void refreshHeaderActivity();
    };
    window.addEventListener('able:notifications-changed', onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('able:notifications-changed', onUpdated);
    };
  }, [session.isLoggedIn, session.userId, isSeller, location.pathname]);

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

  return (
    <div ref={headerRef} className="header-sticky-host">
      <header className="prism-header">
        <Link to="/" className="logo">
          <img src="/prism-logo.png" alt="" className="logo-img" />
          <span className="logo-wordmark">
            <span className="logo-title">Prism</span>
            <span className="logo-tagline">{t('app.tagline')}</span>
          </span>
        </Link>

        <nav className="prism-nav" aria-label={t('app.title')}>
          <NavLink to="/" end>
            {t('nav.home')}
          </NavLink>
          <NavLink to="/search">{t('nav.discover')}</NavLink>
          {!session.isLoggedIn && <NavLink to="/join">{t('nav.join')}</NavLink>}
          {isBuyer && <NavLink to="/buyer/inquiries">{t('nav.buyerInquiries')}</NavLink>}
          {isSeller && (
            <>
              <NavLink to="/seller/listings">{t('nav.sellerListings')}</NavLink>
              <NavLink to="/seller/inquiries" className="nav-inq-link">
                <span>{t('nav.inquiriesTab')}</span>
                {pendingInquiryCount > 0 && (
                  <span
                    className="nav-red-dot"
                    role="img"
                    aria-label={t('nav.unreadInquiriesAria', { count: pendingInquiryCount })}
                    title={`${pendingInquiryCount}`}
                  />
                )}
              </NavLink>
            </>
          )}
          {isAdmin && (
            <>
              {session.adminScope !== 'MODERATOR' && (
                <NavLink to="/admin/verifications">{t('admin.navApprovals')}</NavLink>
              )}
              {session.adminScope !== 'REVIEWER' && (
                <NavLink to="/admin/moderation">{t('admin.navComplaints')}</NavLink>
              )}
            </>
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
            <Link
              to="/account"
              className="ib header-avatar-btn"
              aria-label={
                meInfo?.displayName
                  ? `${t('nav.accountProfile')} — ${meInfo.displayName}`
                  : t('nav.accountProfile')
              }
              title={meInfo?.displayName || t('nav.accountProfile')}
            >
              {meInfo?.avatarUrl ? (
                <AuthImage src={meInfo.avatarUrl} alt={meInfo.displayName} className="header-avatar-img" />
              ) : meInfo?.displayName ? (
                <span className="header-avatar-initial" aria-hidden="true">
                  {meInfo.displayName.trim().charAt(0).toUpperCase()}
                </span>
              ) : (
                <UserAvatarIcon />
              )}
            </Link>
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
              <Link to="/account" className="pop-row" onClick={() => setSettingsOpen(false)}>
                <span>{t('nav.accountProfile')}</span>
              </Link>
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
              <button
                type="button"
                onClick={() => {
                  setNotifications([]);
                  void ensureValidAccessToken().then((tk) => {
                    if (!tk) return;
                    void apiFetch('/notifications/read-all', {
                      method: 'POST',
                      headers: { Authorization: `Bearer ${tk}` },
                    }).catch(() => {});
                  });
                }}
                style={{ textDecoration: 'underline' }}
              >
                {t('nav.clearAll')}
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="m">{t('nav.noNotifications')}</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {notifications.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className="pop-row notif-row"
                    onClick={() => {
                      setNotifications((prev) => prev.filter((x) => x.id !== n.id));
                      setNotifOpen(false);
                      void ensureValidAccessToken().then((tk) => {
                        if (!tk) return;
                        void apiFetch(`/notifications/${encodeURIComponent(n.id)}/read`, {
                          method: 'POST',
                          headers: { Authorization: `Bearer ${tk}` },
                        }).catch(() => {});
                      });
                      if (n.link) {
                        navigate(n.link);
                      }
                    }}
                  >
                    <span>{n.text}</span>
                    {n.sentAt && (
                      <small className="notif-time">{new Date(n.sentAt).toLocaleString()}</small>
                    )}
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
  const { showToast } = useToast();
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

  // Hide floating bottom nav on mobile only while a text-entry control is focused
  useEffect(() => {
    const isTextInput = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag !== 'INPUT') return false;
      const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase();
      return !new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'image']).has(
        inputType,
      );
    };
    const onFocusIn = (e: FocusEvent) => {
      if (isTextInput(e.target)) {
        document.body.classList.add('kb-open');
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        if (!isTextInput(document.activeElement)) {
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
    const checkSession = () => {
      const token = window.localStorage.getItem('divyang_token');
      if (!token) {
        setShowTimeoutWarning(false);
        return;
      }
      const payload = decodeJwtPayload(token);
      if (!payload || typeof payload.exp !== 'number') return;
      const msLeft = payload.exp * 1000 - Date.now();
      if (msLeft <= 5 * 60_000) {
        const hasRefresh = Boolean(window.localStorage.getItem('divyang_refresh_token'));
        if (hasRefresh) {
          void ensureValidAccessToken(true).then((fresh) => {
            if (!fresh && msLeft > 0) setShowTimeoutWarning(true);
            else setShowTimeoutWarning(false);
          });
        } else {
          setShowTimeoutWarning(msLeft > 0 && msLeft <= 2 * 60_000);
        }
      } else {
        setShowTimeoutWarning(false);
      }
    };
    checkSession();
    const interval = window.setInterval(checkSession, 30_000);
    return () => window.clearInterval(interval);
  }, [location.pathname]);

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
    setSession({ isLoggedIn: false, userId: null, role: null, adminScope: null });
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
      />

      <main id="main-content" tabIndex={-1}>
        {showTimeoutWarning && (
          <div className="error-summary" role="alert">
            <span>{t('app.sessionWarning')}</span>
            <button
              type="button"
              className="btn o"
              onClick={() => {
                void ensureValidAccessToken(true).finally(() => {
                  setShowTimeoutWarning(false);
                  showToast('Session extended.');
                });
              }}
            >
              {t('app.extendSession')}
            </button>
          </div>
        )}
        <RouteErrorBoundary>
          <Suspense fallback={<div role="status">{t('app.loading')}</div>}>
            <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/discover" element={<SearchPage />} />
            <Route path="/join" element={<JoinHubPage />} />
            <Route path="/join/buyer" element={<JoinBuyerPage />} />
            <Route path="/join/seller" element={<JoinSellerPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/account" element={<AccountPage onLogout={() => void handleLogout()} />} />
            <Route path="/profile" element={<AccountPage onLogout={() => void handleLogout()} />} />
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
        </RouteErrorBoundary>
      </main>

      <div className="safety-wrap">
        <section className="safety-section" aria-labelledby="safety-security-heading">
          <div className="safety-header">
            <h2 id="safety-security-heading">{t('footer.safetyHeading')}</h2>
          </div>
          <div className="safety-links">
            <Link to="/accessibility">{t('nav.accessibility')}</Link>
            <Link to="/terms">{t('footer.terms')}</Link>
            <Link to="/privacy">{t('footer.privacy')}</Link>
            <Link to="/grievance">{t('footer.grievance')}</Link>
          </div>
          <Disclaimer />
        </section>
      </div>

      <footer className="solid-footer" />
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
