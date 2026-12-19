import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { useToast } from '../components/ToastContext';

interface ConsentItem {
  consent_id: string;
  purpose: string;
  notice_version: string;
  granted_at: string;
  withdrawn_at: string | null;
}

export default function ConsentSettingsPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [consents, setConsents] = useState<ConsentItem[]>([]);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  useEffect(() => {
    if (!token) {
      setError(t('consent.loginRequired'));
      return;
    }
    void apiFetch<{ consents: ConsentItem[] }>('/settings/consent', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => setConsents(res.consents))
      .catch(() => setError(t('consent.loginRequired')));
  }, [token, t]);

  const handleWithdraw = async (purpose: string) => {
    if (!token) return;
    try {
      await apiFetch('/settings/consent/withdraw', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ purpose }),
      });
      setConsents((prev) =>
        prev.map((c) => (c.purpose === purpose ? { ...c, withdrawn_at: new Date().toISOString() } : c)),
      );
      setStatusMsg(t('consent.withdrawn'));
      showToast(t('consent.withdrawn'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to withdraw consent';
      setError(msg);
      showToast(msg);
    }
  };

  return (
    <section aria-labelledby="consent-heading">
      <h1 id="consent-heading">{t('consent.heading')}</h1>
      {error && <p role="alert">{error}</p>}
      {statusMsg && <p role="status">{statusMsg}</p>}
      <div className="card-grid">
        {consents.map((c) => (
          <div key={c.consent_id} className="card">
            <h2>{c.purpose}</h2>
            <p>{c.withdrawn_at ? t('consent.withdrawn') : t('consent.active')}</p>
            {!c.withdrawn_at && (
              <button type="button" onClick={() => handleWithdraw(c.purpose)}>
                {t('consent.withdraw')}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
