import { Component, Suspense, lazy, useEffect, useRef, useState, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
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
      .then((res) => setItems(res.items.slice(0, 12)))
      .catch(() => {});
  }, []);

  const spotlightItems = items.slice(0, 4);
  const catalogItems = items.slice(0, 8);

  return (
    <section aria-labelledby="home-heading">
      <div className="hero-editorial">
        <div>
          <span className="hero-eyebrow">✓ Verified Divyangjan Marketplace</span>
          <h1 id="home-heading" className="hero-title">
            Discover Verified Divyangjan Talent &amp; Craft
          </h1>
          <p className="hero-subtitle">
            Connect directly with verified artisans, creators, and service providers across India — transparent, accessible, and built on trust.
          </p>
          <div className="hero-cta-row">
            <Link to="/search" className="btn">
              Explore Talent
            </Link>
            <Link to="/join" className="btn o">
              Join Prism
            </Link>
          </div>
        </div>

        <aside className="hero-spotlight" aria-labelledby="this-week-heading">
          <div className="hero-spotlight-head">
            <h2 id="this-week-heading">{t('home.thisWeek')}</h2>
            <Link to="/search" style={{ fontSize: '0.84rem', fontWeight: 600, textDecoration: 'none' }}>
              View all →
            </Link>
          </div>
          {spotlightItems.length > 0 ? (
            <div className="hero-spotlight-grid">
              {spotlightItems.map((item, idx) => (
                <Link key={item.listingId} to={`/l/${item.listingId}`} className="spotlight-mini-card">
                  <div
                    className="spotlight-mini-media"
                    style={{
                      background: `linear-gradient(145deg, ${TILE_COLORS[idx % 5]}, ${TILE_COLORS[(idx + 2) % 5]})`,
                    }}
                  >
                    {item.firstImage ? (
                      <AuthImage src={item.firstImage.url} alt="" loading="eager" className="tile-photo" />
                    ) : (
                      <span className="tile-fallback-tag">
                        {i18n.language === 'hi' && item.categoryNameHi ? item.categoryNameHi : item.categoryNameEn ?? ''}
                      </span>
                    )}
                  </div>
                  <div className="spotlight-mini-body">
                    <span className="spotlight-mini-title">{item.title}</span>
                    <span className="spotlight-mini-meta">{item.sellerName}</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="hero-spotlight-grid">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton-card">
                  <div className="skeleton-shimmer" style={{ height: '92px' }} />
                  <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div className="skeleton-shimmer skeleton-line w-75" />
                    <div className="skeleton-shimmer skeleton-line w-50" />
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="hero-trust-stats">
            <div className="trust-stat">
              <strong>UDID</strong>
              <span>Verified sellers</span>
            </div>
            <div className="trust-stat">
              <strong>Direct</strong>
              <span>Zero middlemen</span>
            </div>
            <div className="trust-stat">
              <strong>Bilingual</strong>
              <span>EN &amp; हिन्दी</span>
            </div>
          </div>
        </aside>
      </div>

      <div className="trust-bar" aria-label="How Prism works">
        <div className="trust-step">
          <span className="trust-step-num">1</span>
          <div>
            <strong>Browse Verified Profiles</strong>
            <span>Discover trusted artisans and service providers by category or city.</span>
          </div>
        </div>
        <div className="trust-step">
          <span className="trust-step-num">2</span>
          <div>
            <strong>Send Direct Inquiries</strong>
            <span>Share individual or corporate bulk requirements with no commission fees.</span>
          </div>
        </div>
        <div className="trust-step">
          <span className="trust-step-num">3</span>
          <div>
            <strong>Transact Directly</strong>
            <span>Agree on pricing, customization, and delivery directly with the creator.</span>
          </div>
        </div>
      </div>

      {catalogItems.length > 0 && (
        <div style={{ marginTop: '36px' }}>
          <div className="page-head-actions" style={{ marginBottom: '16px' }}>
            <h2 id="featured-marketplace-heading">{t('home.featuredCatalogHeading')}</h2>
            <Link to="/search" className="btn sec">
              {t('home.browseAllBtn')}
            </Link>
          </div>
          <div className="grid" aria-labelledby="featured-marketplace-heading">
            {catalogItems.map((item, idx) => (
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
                      loading={idx < 4 ? 'eager' : 'lazy'}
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

      <div className="onboard-grid">
        <article className="onboard-card">
          <div className="onboard-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
              <path d="M3 6h18" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
          </div>
          <h2>{t('home.buyerCardTitle')}</h2>
          <p>{t('home.buyerCardBody')}</p>
          <ul className="onboard-benefits">
            <li>Browse UDID-verified crafts &amp; services</li>
            <li>Send individual or corporate bulk inquiries</li>
            <li>Transparent pricing with direct contact</li>
          </ul>
          <Link to="/join/buyer" className="btn">
            {t('nav.joinBuyer')}
          </Link>
        </article>
        <article className="onboard-card">
          <div className="onboard-icon seller" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2z" />
            </svg>
          </div>
          <h2>{t('home.sellerCardTitle')}</h2>
          <p>{t('home.sellerCardBody')}</p>
          <ul className="onboard-benefits">
            <li>Showcase products and services for free</li>
            <li>Receive verified buyer inquiries directly</li>
            <li>Full control over your profile &amp; privacy</li>
          </ul>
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
    const [track, setTrack] = useState<'seller' | 'buyer'>('buyer');
    return (
      <section aria-labelledby="join-hub-heading">
        <div className="join-hub-card">
          <h1 id="join-hub-heading" style={{ fontSize: 'clamp(1.75rem, 3vw, 2.25rem)', marginBottom: '6px' }}>
            {t('nav.join')} Prism
          </h1>
          <p style={{ color: 'var(--body)', margin: 0 }}>
            Choose how you would like to participate in the verified Divyangjan marketplace.
          </p>

          <div className="join-hub-grid" role="group" aria-label="Choose account type">
            <button
              type="button"
              className="join-select-card"
              onClick={() => setTrack('buyer')}
              aria-pressed={track === 'buyer'}
            >
              <div className="onboard-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                  <path d="M3 6h18" />
                </svg>
              </div>
              <strong>{t('inquiries.individual')} / {t('home.buyerCardTitle')}</strong>
              <p>{t('home.buyerCardBody')}</p>
            </button>
            <button
              type="button"
              className="join-select-card"
              onClick={() => setTrack('seller')}
              aria-pressed={track === 'seller'}
            >
              <div className="onboard-icon seller" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2z" />
                </svg>
              </div>
              <strong>{t('home.sellerCardTitle')}</strong>
              <p>{t('home.sellerCardBody')}</p>
            </button>
          </div>

          <Link
            to={track === 'buyer' ? '/join/buyer' : '/join/seller'}
            className="btn auth-submit-btn"
          >
            {track === 'buyer' ? t('nav.joinBuyer') : t('nav.joinSeller')} →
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

function LegalQuickNav() {
  const { t } = useTranslation();
  return (
    <nav className="legal-quick-nav" aria-label="Trust and legal documents">
      <NavLink to="/accessibility">{t('nav.accessibility')}</NavLink>
      <NavLink to="/terms">{t('footer.terms')}</NavLink>
      <NavLink to="/privacy">{t('footer.privacy')}</NavLink>
      <NavLink to="/grievance">{t('footer.grievance')}</NavLink>
    </nav>
  );
}

const AccessibilityPage = lazy(async () => ({
  default: function AccessibilityPage() {
    const { t } = useTranslation();
    return (
      <section aria-labelledby="a11y-heading" className="legal-shell">
        <span className="hero-eyebrow">Trust &amp; Legal</span>
        <h1 id="a11y-heading" className="legal-title">{t('accessibility.heading')}</h1>
        <p className="legal-updated">Last updated: December 2026</p>
        <LegalQuickNav />
        <article className="legal-card">
          <section className="legal-section">
            <h2>Conformance &amp; Standards</h2>
            <p>{t('accessibility.conformance')}</p>
            <ul className="legal-list">
              <li>Full keyboard navigation and visible focus indicators across all interactive elements.</li>
              <li>Built-in Light, Dark, and High Contrast (WCAG 2.1 AA/AAA) color themes.</li>
              <li>Adjustable text scaling (Normal, Large, Extra Large) and bilingual English / हिन्दी support.</li>
            </ul>
          </section>
          <section className="legal-section">
            <h2>Feedback &amp; Assistance</h2>
            <p>{t('accessibility.feedback')}</p>
          </section>
        </article>
      </section>
    );
  },
}));

const LegalPage = lazy(async () => ({
  default: function LegalPage({ kind }: { kind: 'terms' | 'privacy' | 'grievance' }) {
    const { t } = useTranslation();
    return (
      <section aria-labelledby="legal-heading" className="legal-shell">
        <span className="hero-eyebrow">Trust &amp; Legal</span>
        <h1 id="legal-heading" className="legal-title">{t(`legal.${kind}Heading`)}</h1>
        <p className="legal-updated">Last updated: December 2026</p>
        <LegalQuickNav />
        <article className="legal-card">
          <section className="legal-section">
            <h2>Overview</h2>
            <p>{t(`legal.${kind}Body`)}</p>
          </section>
          {kind === 'grievance' ? (
            <div className="grievance-contact-card">
              <div className="grievance-row">
                <strong>Officer Status</strong>
                <span>Contact details will be published prior to launch</span>
              </div>
              <div className="grievance-row">
                <strong>Expected Response SLA</strong>
                <span>Acknowledgement within 48 hours · Resolution within 15 working days</span>
              </div>
              <div className="grievance-row">
                <strong>Scope</strong>
                <span>Accessibility barriers, content moderation appeals, privacy requests, and account disputes</span>
              </div>
            </div>
          ) : (
            <section className="legal-section">
              <h2>Key Principles</h2>
              <ul className="legal-list">
                <li>Prism operates as a discovery and introduction platform connecting verified Divyangjan creators with buyers.</li>
                <li>All payments, pricing agreements, and deliveries are handled directly between buyer and seller offline.</li>
                <li>Personal verification documents (such as UDID records) are stored securely and never displayed publicly.</li>
              </ul>
            </section>
          )}
        </article>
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
  const [menuOpen, setMenuOpen] = useState(false);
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
    if (!menuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        setNotifOpen(false);
        setMenuOpen(false);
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
            <Link to="/login" className="ib header-login-btn">
              {t('nav.login')}
            </Link>
          )}

          <button
            type="button"
            className="ib header-menu-btn"
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen((p) => !p);
              setSettingsOpen(false);
              setNotifOpen(false);
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {menuOpen ? (
                <>
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </>
              ) : (
                <>
                  <path d="M4 6h16" />
                  <path d="M4 12h16" />
                  <path d="M4 18h16" />
                </>
              )}
            </svg>
          </button>
        </div>
      </header>

      {settingsOpen && (
        <div className="pop a11y-pop" role="dialog" aria-label="Display and language settings">
          <div className="a11y-section">
            <span className="a11y-label">{t('nav.languageLabel')}</span>
            <div className="segmented-control" role="group" aria-label={t('nav.languageLabel')}>
              <button
                type="button"
                aria-pressed={i18n.language !== 'hi'}
                onClick={() => void i18n.changeLanguage('en')}
              >
                English
              </button>
              <button
                type="button"
                aria-pressed={i18n.language === 'hi'}
                onClick={() => void i18n.changeLanguage('hi')}
              >
                हिन्दी
              </button>
            </div>
          </div>

          <div className="a11y-section">
            <div className="switch-row" onClick={() => setHighContrast((p) => !p)}>
              <span className="switch-row-label">{t('nav.highContrast')}</span>
              <button
                type="button"
                role="switch"
                className="pill-switch"
                aria-checked={highContrast}
                aria-label={t('nav.highContrast')}
                onClick={(e) => {
                  e.stopPropagation();
                  setHighContrast((p) => !p);
                }}
              >
                <span className="pill-switch-thumb" aria-hidden="true" />
              </button>
            </div>

            <div className="switch-row" onClick={() => setDarkMode((p) => !p)}>
              <span className="switch-row-label">{t('nav.darkMode')}</span>
              <button
                type="button"
                role="switch"
                className="pill-switch"
                aria-checked={darkMode}
                aria-label={t('nav.darkMode')}
                onClick={(e) => {
                  e.stopPropagation();
                  setDarkMode((p) => !p);
                }}
              >
                <span className="pill-switch-thumb" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="a11y-section">
            <span className="a11y-label">{t('nav.textSizeLabel')}</span>
            <div className="segmented-control cols-3" role="group" aria-label={t('nav.textSizeLabel')}>
              <button
                type="button"
                aria-pressed={textSize === 'normal'}
                onClick={() => setTextSize('normal')}
              >
                A-
              </button>
              <button
                type="button"
                aria-pressed={textSize === 'large'}
                onClick={() => setTextSize('large')}
              >
                Normal
              </button>
              <button
                type="button"
                aria-pressed={textSize === 'xlarge'}
                onClick={() => setTextSize('xlarge')}
              >
                A+
              </button>
            </div>
          </div>

          {(session.isLoggedIn || isSeller || isAdmin) && (
            <>
              <hr className="a11y-divider" />
              <div className="a11y-links">
                {session.isLoggedIn && (
                  <>
                    <Link to="/account" onClick={() => setSettingsOpen(false)}>
                      {t('nav.accountProfile')}
                    </Link>
                    <Link to="/settings/consent" onClick={() => setSettingsOpen(false)}>
                      {t('nav.consentSettings')}
                    </Link>
                    <Link to="/settings/notifications" onClick={() => setSettingsOpen(false)}>
                      {t('nav.notificationSettings')}
                    </Link>
                  </>
                )}
                {isSeller && (
                  <>
                    <Link to="/seller/profile" onClick={() => setSettingsOpen(false)}>
                      {t('nav.sellerProfile')}
                    </Link>
                    <Link to="/seller/verification" onClick={() => setSettingsOpen(false)}>
                      {t('nav.sellerVerification')}
                    </Link>
                    <Link to="/seller/inquiries" onClick={() => setSettingsOpen(false)}>
                      {t('nav.sellerInquiries')}
                    </Link>
                  </>
                )}
                {isAdmin && (
                  <>
                    <Link to="/admin/moderation" onClick={() => setSettingsOpen(false)}>
                      {t('nav.adminModeration')}
                    </Link>
                    <Link to="/admin/users" onClick={() => setSettingsOpen(false)}>
                      {t('nav.adminUsers')}
                    </Link>
                    <Link to="/admin/analytics" onClick={() => setSettingsOpen(false)}>
                      {t('nav.adminAnalytics')}
                    </Link>
                    <Link to="/admin/audit-logs" onClick={() => setSettingsOpen(false)}>
                      {t('nav.adminAuditLogs')}
                    </Link>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {menuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="mobile-drawer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            onClick={() => setMenuOpen(false)}
          >
            <div className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
              <div className="mobile-drawer-head">
                <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem' }}>Prism</strong>
                <button
                  type="button"
                  className="ib"
                  aria-label="Close navigation menu"
                  onClick={() => setMenuOpen(false)}
                >
                  ✕
                </button>
              </div>
              <nav className="mobile-drawer-nav" aria-label="Mobile menu">
                <NavLink to="/" end onClick={() => setMenuOpen(false)}>
                  {t('nav.home')}
                </NavLink>
                <NavLink to="/search" onClick={() => setMenuOpen(false)}>
                  {t('nav.discover')}
                </NavLink>
                {!session.isLoggedIn && (
                  <>
                    <NavLink to="/join" onClick={() => setMenuOpen(false)}>
                      {t('nav.join')}
                    </NavLink>
                    <Link
                      to="/login"
                      className="btn"
                      style={{ marginTop: '12px', justifyContent: 'center' }}
                      onClick={() => setMenuOpen(false)}
                    >
                      {t('nav.login')}
                    </Link>
                  </>
                )}
                {isBuyer && (
                  <NavLink to="/buyer/inquiries" onClick={() => setMenuOpen(false)}>
                    {t('nav.buyerInquiries')}
                  </NavLink>
                )}
                {isSeller && (
                  <>
                    <NavLink to="/seller/listings" onClick={() => setMenuOpen(false)}>
                      {t('nav.sellerListings')}
                    </NavLink>
                    <NavLink to="/seller/inquiries" onClick={() => setMenuOpen(false)}>
                      {t('nav.inquiriesTab')}
                    </NavLink>
                  </>
                )}
                {isAdmin && (
                  <>
                    <NavLink to="/admin/verifications" onClick={() => setMenuOpen(false)}>
                      {t('admin.navApprovals')}
                    </NavLink>
                    <NavLink to="/admin/moderation" onClick={() => setMenuOpen(false)}>
                      {t('admin.navComplaints')}
                    </NavLink>
                  </>
                )}
              </nav>
            </div>
          </div>,
          document.body,
        )}

      {notifOpen && (
        <div className="pop notif-pop" role="dialog" aria-label={t('nav.notificationsBell')}>
          <div className="notif-pop-head">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <strong>{t('nav.notificationsBell')}</strong>
              {notifications.length > 0 && (
                <span className="notif-count-pill">{notifications.length}</span>
              )}
            </div>
            {notifications.length > 0 && (
              <button
                type="button"
                className="notif-clear-btn"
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
              >
                {t('nav.clearAll')}
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <div className="notif-empty">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" />
                <path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                <line x1="2" y1="2" x2="22" y2="22" />
              </svg>
              <span>You&apos;re all caught up</span>
            </div>
          ) : (
            <ul className="notif-list">
              {(() => {
                const grouped: Array<{ item: NotifItem; ids: string[]; count: number }> = [];
                for (const n of notifications) {
                  const existing = grouped.find(
                    (g) => g.item.text === n.text && g.item.link === n.link,
                  );
                  if (existing) {
                    existing.ids.push(n.id);
                    existing.count += 1;
                  } else {
                    grouped.push({ item: n, ids: [n.id], count: 1 });
                  }
                }
                return grouped.map(({ item: n, ids, count }) => {
                  const isSuccess = /approv|accept|verif|publish|saved/i.test(n.text);
                  const isSecurity = /udid|report|suspend|reject|alert|breach|security/i.test(n.text);
                  const dt = n.sentAt ? new Date(n.sentAt) : null;
                  const diffMin = dt ? Math.floor((Date.now() - dt.getTime()) / 60_000) : null;
                  const relTime = !dt
                    ? ''
                    : diffMin !== null && diffMin < 1
                      ? 'Just now'
                      : diffMin !== null && diffMin < 60
                        ? `${diffMin}m ago`
                        : `${dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        className="notif-item-btn"
                        onClick={() => {
                          const idSet = new Set(ids);
                          setNotifications((prev) => prev.filter((x) => !idSet.has(x.id)));
                          setNotifOpen(false);
                          void ensureValidAccessToken().then((tk) => {
                            if (!tk) return;
                            for (const id of ids) {
                              void apiFetch(`/notifications/${encodeURIComponent(id)}/read`, {
                                method: 'POST',
                                headers: { Authorization: `Bearer ${tk}` },
                              }).catch(() => {});
                            }
                          });
                          if (n.link) {
                            navigate(n.link);
                          }
                        }}
                      >
                        <span
                          className={`notif-icon-badge${isSuccess ? ' is-ok' : isSecurity ? ' is-warn' : ''}`}
                          aria-hidden="true"
                        >
                          {isSuccess ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                              <path d="m9 11 3 3L22 4" />
                            </svg>
                          ) : isSecurity ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                            </svg>
                          ) : (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                            </svg>
                          )}
                        </span>
                        <span className="notif-item-content">
                          <span className="notif-item-text">
                            {n.text}
                            {count > 1 && <span className="notif-repeat-pill">×{count}</span>}
                          </span>
                          {relTime && (
                            <small className="notif-item-time" title={dt ? dt.toLocaleString() : undefined}>
                              {relTime}
                            </small>
                          )}
                        </span>
                        <span className="notif-unread-dot" aria-hidden="true" />
                      </button>
                    </li>
                  );
                });
              })()}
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

      <footer className="site-footer" aria-labelledby="safety-security-heading">
        <div className="site-footer-inner">
          <div className="site-footer-top">
            <div className="site-footer-brand">
              <strong id="safety-security-heading">Prism</strong>
              <span>· {t('footer.safetyHeading')}</span>
            </div>
            <nav className="site-footer-links" aria-label={t('footer.safetyHeading')}>
              <Link to="/accessibility">{t('nav.accessibility')}</Link>
              <Link to="/terms">{t('footer.terms')}</Link>
              <Link to="/privacy">{t('footer.privacy')}</Link>
              <Link to="/grievance">{t('footer.grievance')}</Link>
            </nav>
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
