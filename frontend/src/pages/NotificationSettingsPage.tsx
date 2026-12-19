import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { useToast } from '../components/ToastContext';

interface PrefItem {
  event: string;
  mandatory: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  inAppEnabled: boolean;
}

export default function NotificationSettingsPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [prefs, setPrefs] = useState<PrefItem[]>([]);
  const [message, setMessage] = useState('');
  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  useEffect(() => {
    if (!token) return;
    void apiFetch<{ preferences: PrefItem[] }>('/settings/notifications', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => setPrefs(res.preferences))
      .catch(() => {});
  }, [token]);

  const toggle = (event: string, field: 'emailEnabled' | 'smsEnabled' | 'inAppEnabled') => {
    setPrefs((prev) =>
      prev.map((p) => (p.event === event && !p.mandatory ? { ...p, [field]: !p[field] } : p)),
    );
  };

  const handleSave = async () => {
    if (!token) return;
    try {
      await apiFetch('/settings/notifications', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ preferences: prefs }),
      });
      const msg = 'Notification preferences saved.';
      setMessage(msg);
      showToast(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save preferences';
      setMessage(msg);
      showToast(msg);
    }
  };

  return (
    <section aria-labelledby="notif-heading">
      <h1 id="notif-heading">{t('inquiries.notifHeading')}</h1>
      {message && <p role="status">{message}</p>}
      <div className="card-grid">
        {prefs.map((p) => (
          <article key={p.event} className="card">
            <h2>{p.event}</h2>
            {p.mandatory && <p><small>{t('inquiries.notifMandatory')}</small></p>}
            <div className="nav-links">
              <label className="checkbox-field">
                <input type="checkbox" checked={p.emailEnabled} disabled={p.mandatory} onChange={() => toggle(p.event, 'emailEnabled')} />
                <span>Email</span>
              </label>
              <label className="checkbox-field">
                <input type="checkbox" checked={p.smsEnabled} disabled={p.mandatory} onChange={() => toggle(p.event, 'smsEnabled')} />
                <span>SMS</span>
              </label>
              <label className="checkbox-field">
                <input type="checkbox" checked={p.inAppEnabled} disabled={p.mandatory} onChange={() => toggle(p.event, 'inAppEnabled')} />
                <span>In-App</span>
              </label>
            </div>
          </article>
        ))}
      </div>
      <div style={{ marginTop: '16px' }}>
        <button type="button" onClick={handleSave}>{t('inquiries.savePrefs')}</button>
      </div>
    </section>
  );
}
