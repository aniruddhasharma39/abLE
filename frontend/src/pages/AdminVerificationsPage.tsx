import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

interface QueueItem {
  verification_id: string;
  display_name: string;
  document_type: string;
  validity_type: string;
  status: string;
  overdue: boolean;
  escalated: boolean;
}

export default function AdminVerificationsPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState<QueueItem[]>([]);
  const [reasonCode, setReasonCode] = useState('BLURRY_DOC');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  useEffect(() => {
    if (!token) return;
    void apiFetch<{ items: QueueItem[] }>('/admin/verifications', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => setItems(res.items))
      .catch(() => {});
  }, [token]);

  const handleDecision = async (id: string, decision: 'APPROVE' | 'REJECT') => {
    if (!token) return;
    try {
      await apiFetch(`/admin/verifications/${id}/decision`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision, reasonCode, note }),
      });
      setItems((prev) => prev.filter((i) => i.verification_id !== id));
      setMessage(`${decision} recorded.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Decision failed');
    }
  };

  return (
    <section aria-labelledby="admin-verif-heading">
      <h1 id="admin-verif-heading">{t('udid.adminHeading')}</h1>
      {message && <p role="status">{message}</p>}
      <div className="form-card" style={{ marginBottom: '20px' }}>
        <div className="field">
          <label htmlFor="admin-reason">{t('udid.reasonCode')}</label>
          <input id="admin-reason" type="text" value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="admin-note">{t('udid.noteLabel')}</label>
          <input id="admin-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      <div className="card-grid">
        {items.map((item) => (
          <article key={item.verification_id} className="card">
            <h2>{item.display_name}</h2>
            <p>{item.document_type} · {item.validity_type}</p>
            {item.overdue && <p><strong>{t('udid.overdue')}</strong></p>}
            {item.escalated && <p><strong>{t('udid.escalated')}</strong></p>}
            <div className="nav-links">
              <button type="button" onClick={() => handleDecision(item.verification_id, 'APPROVE')}>
                {t('udid.approve')}
              </button>
              <button type="button" onClick={() => handleDecision(item.verification_id, 'REJECT')}>
                {t('udid.reject')}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
