import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch, decodeJwtPayload, notifyActivityUpdated } from '../api/client';
import { AuthImage } from '../components/AuthImage';
import { UserAvatarIcon } from '../components/Icons';
import { useToast } from '../components/ToastContext';
import SellerProfileEditorPage from './SellerProfileEditorPage';

interface AccountUser {
  userId: string;
  role: string;
  adminScope: string | null;
  displayName: string;
  email: string | null;
  mobile: string | null;
  city: string;
  state: string;
  accountStatus: string;
  verificationState: string | null;
  slug: string | null;
  headline: string;
  availabilityStatus: string | null;
  avatarUrl: string | null;
}

export default function AccountPage({ onLogout }: { onLogout: () => void }) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [user, setUser] = useState<AccountUser | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  const loadAccount = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{ user: AccountUser }>('/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUser(res.user);
      setDisplayName(res.user.displayName);
      setCity(res.user.city);
      setStateVal(res.user.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load account details.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const handleSaveBasic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || saving) return;
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiFetch('/auth/me', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          displayName: displayName.trim(),
          city: city.trim(),
          state: stateVal.trim(),
        }),
      });
      const msg = t('account.savedToast');
      setStatusMsg(msg);
      showToast(msg);
      notifyActivityUpdated();
      await loadAccount();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update account.';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  if (!token) {
    return (
      <section aria-labelledby="account-heading" className="account-shell">
        <div className="account-details-card">
          <div className="account-details-head">
            <h1 id="account-heading">{t('account.heading')}</h1>
            <p>{t('account.signInPrompt')}</p>
          </div>
          <Link to="/login" className="btn" style={{ alignSelf: 'flex-start' }}>
            {t('nav.login')}
          </Link>
        </div>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="account-shell" role="status" aria-label={t('app.loading')}>
        <div className="account-header-card">
          <div className="skeleton-shimmer" style={{ width: '64px', height: '64px', borderRadius: '50%' }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div className="skeleton-shimmer skeleton-line w-50" />
            <div className="skeleton-shimmer skeleton-line w-75" />
          </div>
        </div>
      </section>
    );
  }

  const tokenPayload = token ? decodeJwtPayload(token) : null;
  const effectiveRole =
    user?.role ??
    (tokenPayload?.role?.startsWith('SELLER') ? 'SELLER' : tokenPayload?.role ?? 'USER');
  const isSeller = effectiveRole === 'SELLER';
  const isAdmin = effectiveRole === 'ADMIN';
  const isBuyer = effectiveRole === 'BUYER';
  const initial = (user?.displayName || effectiveRole || 'U').trim().charAt(0).toUpperCase();
  const locationText =
    user?.city && user?.state ? `${user.city}, ${user.state}` : user?.city || user?.state || '';

  return (
    <section aria-labelledby="account-heading" className="account-shell">
      <div className="account-header-card">
        <div className="account-header-left">
          <div className="account-monogram">
            {user?.avatarUrl ? (
              <AuthImage src={user.avatarUrl} alt={user.displayName} />
            ) : initial ? (
              <span>{initial}</span>
            ) : (
              <UserAvatarIcon />
            )}
          </div>
          <div className="account-header-info">
            <div className="account-name-row">
              <h1 id="account-heading">{user?.displayName || t('account.heading')}</h1>
              {user?.adminScope ? (
                <span className="status-pill warning">{user.adminScope.replace(/_/g, ' ')}</span>
              ) : (
                <span className={`status-pill ${isAdmin ? 'info' : isSeller ? 'success' : 'neutral'}`}>
                  {user?.role ?? 'USER'}
                </span>
              )}
              {user?.verificationState && (
                <span className={`status-pill ${user.verificationState === 'APPROVED' ? 'success' : 'neutral'}`}>
                  {user.verificationState}
                </span>
              )}
            </div>
            <div className="account-meta-line">
              {user?.email && (
                <span className="account-meta-item">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  {user.email}
                </span>
              )}
              {user?.mobile && (
                <span className="account-meta-item">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72" />
                  </svg>
                  {user.mobile}
                </span>
              )}
              {locationText && (
                <span className="account-meta-item">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  {locationText}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="account-header-actions">
          {isSeller && user?.slug && (
            <Link to={`/s/${user.slug}`} className="btn sec">
              {t('profile.viewPublicProfile')}
            </Link>
          )}
          <button type="button" className="btn-danger-outline" onClick={onLogout}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>{t('nav.logout')}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="error-summary" role="alert">
          <p style={{ margin: 0 }}>{errorMsg}</p>
        </div>
      )}
      {statusMsg && (
        <div className="status-banner" role="status">
          <p style={{ margin: 0 }}>{statusMsg}</p>
        </div>
      )}

      <nav className={`account-quick-grid${isSeller ? ' cols-5' : ''}`} aria-label="Account shortcuts">
        {isAdmin && (
          <Link
            to={user?.adminScope === 'MODERATOR' ? '/admin/moderation' : '/admin/verifications'}
            className="account-quick-card"
          >
            <span className="account-quick-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            <span>{t('admin.consoleBtn')}</span>
            <span className="account-quick-arrow" aria-hidden="true">→</span>
          </Link>
        )}
        {isSeller && (
          <>
            <Link to="/seller/listings" className="account-quick-card">
              <span className="account-quick-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                  <path d="M3 6h18" />
                </svg>
              </span>
              <span>{t('nav.sellerListings')}</span>
              <span className="account-quick-arrow" aria-hidden="true">→</span>
            </Link>
            <Link to="/seller/inquiries" className="account-quick-card">
              <span className="account-quick-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </span>
              <span>{t('nav.sellerInquiries')}</span>
              <span className="account-quick-arrow" aria-hidden="true">→</span>
            </Link>
            <Link to="/seller/verification" className="account-quick-card">
              <span className="account-quick-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <span>{t('nav.sellerVerification')}</span>
              <span className="account-quick-arrow" aria-hidden="true">→</span>
            </Link>
          </>
        )}
        {isBuyer && (
          <Link to="/buyer/inquiries" className="account-quick-card">
            <span className="account-quick-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </span>
            <span>{t('nav.buyerInquiries')}</span>
            <span className="account-quick-arrow" aria-hidden="true">→</span>
          </Link>
        )}
        <Link to="/settings/consent" className="account-quick-card">
          <span className="account-quick-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </span>
          <span>{t('nav.consentSettings')}</span>
          <span className="account-quick-arrow" aria-hidden="true">→</span>
        </Link>
        <Link to="/settings/notifications" className="account-quick-card">
          <span className="account-quick-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
          </span>
          <span>{t('nav.notificationSettings')}</span>
          <span className="account-quick-arrow" aria-hidden="true">→</span>
        </Link>
      </nav>

      {!isSeller && (
        <form className="account-details-card" onSubmit={handleSaveBasic}>
          <div className="account-details-head">
            <h2>{t('account.detailsHeading')}</h2>
            <p>Update your display name and primary location.</p>
          </div>
          <div className="field">
            <label htmlFor="acc-name">{t('onboarding.displayName')}</label>
            <input
              id="acc-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              maxLength={100}
            />
          </div>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="acc-city">{t('onboarding.city')}</label>
              <input id="acc-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} />
            </div>
            <div className="field">
              <label htmlFor="acc-state">{t('onboarding.state')}</label>
              <input id="acc-state" type="text" value={stateVal} onChange={(e) => setStateVal(e.target.value)} maxLength={80} />
            </div>
          </div>
          <div className="account-details-footer">
            <button type="submit" className="btn" disabled={saving}>
              {saving ? t('app.loading') : t('account.saveBtn')}
            </button>
          </div>
        </form>
      )}

      {isSeller && (
        <div>
          <SellerProfileEditorPage embedded />
        </div>
      )}
    </section>
  );
}
