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
      <section aria-labelledby="account-heading" className="card">
        <h1 id="account-heading">{t('account.heading')}</h1>
        <p className="muted">{t('account.signInPrompt')}</p>
        <Link to="/login" className="btn pri" style={{ alignSelf: 'flex-start' }}>
          {t('nav.login')}
        </Link>
      </section>
    );
  }

  if (loading) {
    return <p role="status">{t('app.loading')}</p>;
  }

  const tokenPayload = token ? decodeJwtPayload(token) : null;
  const effectiveRole =
    user?.role ??
    (tokenPayload?.role?.startsWith('SELLER') ? 'SELLER' : tokenPayload?.role ?? 'USER');
  const isSeller = effectiveRole === 'SELLER';
  const isAdmin = effectiveRole === 'ADMIN';
  const isBuyer = effectiveRole === 'BUYER';
  const initial = (user?.displayName || effectiveRole || 'U').trim().charAt(0).toUpperCase();

  return (
    <section aria-labelledby="account-heading" className="account-page">
      <div className="card account-summary-card">
        <div className="account-summary-main">
          <div className="account-avatar-lg">
            {user?.avatarUrl ? (
              <AuthImage src={user.avatarUrl} alt={user.displayName} className="account-avatar-img" />
            ) : initial ? (
              <span>{initial}</span>
            ) : (
              <UserAvatarIcon />
            )}
          </div>
          <div className="account-summary-meta">
            <div className="inq-meta-pills">
              <span className="badge">{user?.role ?? 'USER'}</span>
              {user?.verificationState && <span className="badge">{user.verificationState}</span>}
              {user?.adminScope && <span className="badge">{user.adminScope}</span>}
            </div>
            <h1 id="account-heading">{user?.displayName || t('account.heading')}</h1>
            <p className="muted">
              {[user?.email, user?.mobile, user?.city && user?.state ? `${user.city}, ${user.state}` : user?.city || user?.state]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>

        <div className="account-summary-actions">
          {isSeller && user?.slug && (
            <Link to={`/s/${user.slug}`} className="btn sec">
              {t('profile.viewPublicProfile')}
            </Link>
          )}
          <button type="button" className="btn danger-outline" onClick={onLogout}>
            {t('nav.logout')}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="error-summary" role="alert">
          <p>{errorMsg}</p>
        </div>
      )}
      {statusMsg && (
        <div className="status-banner" role="status">
          <p>{statusMsg}</p>
        </div>
      )}

      <div className="account-quick-links">
        {isSeller && (
          <>
            <Link to="/seller/listings" className="chip">
              {t('nav.sellerListings')}
            </Link>
            <Link to="/seller/inquiries" className="chip">
              {t('nav.sellerInquiries')}
            </Link>
            <Link to="/seller/verification" className="chip">
              {t('nav.sellerVerification')}
            </Link>
          </>
        )}
        {isBuyer && (
          <Link to="/buyer/inquiries" className="chip">
            {t('nav.buyerInquiries')}
          </Link>
        )}
        {isAdmin && (
          <Link to={user?.adminScope === 'MODERATOR' ? '/admin/moderation' : '/admin/verifications'} className="chip">
            {t('admin.consoleBtn')}
          </Link>
        )}
        <Link to="/settings/consent" className="chip">
          {t('nav.consentSettings')}
        </Link>
        <Link to="/settings/notifications" className="chip">
          {t('nav.notificationSettings')}
        </Link>
      </div>

      {!isSeller && (
        <form className="form-card" onSubmit={handleSaveBasic} style={{ marginTop: '16px' }}>
          <h2>{t('account.detailsHeading')}</h2>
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
          <div className="filter-grid">
            <div className="field">
              <label htmlFor="acc-city">{t('onboarding.city')}</label>
              <input id="acc-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} />
            </div>
            <div className="field">
              <label htmlFor="acc-state">{t('onboarding.state')}</label>
              <input id="acc-state" type="text" value={stateVal} onChange={(e) => setStateVal(e.target.value)} maxLength={80} />
            </div>
          </div>
          <button type="submit" className="btn pri" disabled={saving}>
            {saving ? t('app.loading') : t('account.saveBtn')}
          </button>
        </form>
      )}

      {isSeller && (
        <div style={{ marginTop: '20px' }}>
          <SellerProfileEditorPage embedded />
        </div>
      )}
    </section>
  );
}
