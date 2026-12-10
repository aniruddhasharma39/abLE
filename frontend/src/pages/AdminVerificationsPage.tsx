import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

interface QueueItem {
  verification_id: string;
  seller_id: string;
  display_name: string;
  masked_udid?: string;
  document_type: string;
  validity_type: string;
  status: string;
  seller_state?: string;
  reviewer_id?: string | null;
  reviewer_name?: string | null;
  duplicate_flagged?: boolean;
  submitted_at?: string;
  overdue: boolean;
  escalated: boolean;
}

export default function AdminVerificationsPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState<QueueItem[]>([]);
  const [stateFilter, setStateFilter] = useState('SUBMITTED');
  const [sellerStateFilter, setSellerStateFilter] = useState('ALL');
  const [duplicateFilter, setDuplicateFilter] = useState('ALL');
  const [reviewerFilter, setReviewerFilter] = useState('');
  const [reasonCode, setReasonCode] = useState('BLURRY_DOC');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  useEffect(() => {
    if (!token) return;
    const params = new URLSearchParams();
    params.set('state', stateFilter);
    if (sellerStateFilter !== 'ALL') params.set('sellerState', sellerStateFilter);
    if (duplicateFilter !== 'ALL') params.set('duplicateFlag', duplicateFilter);
    if (reviewerFilter.trim()) params.set('reviewer', reviewerFilter.trim());

    void apiFetch<{ items: QueueItem[] }>(`/admin/verifications?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => setItems(res.items))
      .catch(() => {});
  }, [token, stateFilter, sellerStateFilter, duplicateFilter, reviewerFilter]);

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
          <label htmlFor="filter-verif-status">Verification Status</label>
          <select id="filter-verif-status" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
            <option value="SUBMITTED">Submitted (Pending)</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="ALL">All</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-seller-state">Seller State</label>
          <select id="filter-seller-state" value={sellerStateFilter} onChange={(e) => setSellerStateFilter(e.target.value)}>
            <option value="ALL">All Seller States</option>
            <option value="PENDING_VERIFICATION">Pending Verification</option>
            <option value="DRAFT">Draft</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="UDID_EXPIRED">UDID Expired</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-duplicate">Duplicate Flag</label>
          <select id="filter-duplicate" value={duplicateFilter} onChange={(e) => setDuplicateFilter(e.target.value)}>
            <option value="ALL">All</option>
            <option value="true">Duplicate Flagged Only</option>
            <option value="false">No Duplicate Flag</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-reviewer">Reviewer (name, ID, assigned, or unassigned)</label>
          <input
            id="filter-reviewer"
            type="text"
            placeholder="e.g. unassigned, assigned, or name"
            value={reviewerFilter}
            onChange={(e) => setReviewerFilter(e.target.value)}
          />
        </div>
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
            {item.masked_udid && <p>UDID: {item.masked_udid}</p>}
            {item.seller_state && <p>Seller state: {item.seller_state}</p>}
            <p>Reviewer: {item.reviewer_name ?? 'Unassigned'}</p>
            {item.submitted_at && <p>Submitted: {new Date(item.submitted_at).toLocaleDateString()}</p>}
            {item.duplicate_flagged && <p><strong>Duplicate UDID Flagged</strong></p>}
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
