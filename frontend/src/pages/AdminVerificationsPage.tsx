import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { useToast } from '../components/ToastContext';
import { ChevronIcon, FilterSlidersIcon, SortArrowsIcon } from '../components/Icons';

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
  const { showToast } = useToast();
  const [items, setItems] = useState<QueueItem[]>([]);
  const [stateFilter, setStateFilter] = useState('SUBMITTED');
  const [sellerStateFilter, setSellerStateFilter] = useState('ALL');
  const [duplicateFilter, setDuplicateFilter] = useState('ALL');
  const [reviewerFilter, setReviewerFilter] = useState('');
  const [reasonCode, setReasonCode] = useState('BLURRY_DOC');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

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
      .catch((err) => {
        setMessage(err instanceof Error ? err.message : 'Failed to load verification queue');
      });
  }, [token, stateFilter, sellerStateFilter, duplicateFilter, reviewerFilter]);

  const handleDecision = async (item: QueueItem, decision: 'APPROVE' | 'REJECT') => {
    if (!token) return;
    try {
      await apiFetch(`/admin/verifications/${item.verification_id}/decision`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision, reasonCode, note }),
      });
      setItems((prev) => prev.filter((i) => i.verification_id !== item.verification_id));
      const msg = decision === 'APPROVE' ? `${item.display_name} approved` : `${item.display_name} rejected`;
      setMessage(msg);
      showToast(msg);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Decision failed';
      setMessage(errMsg);
      showToast(errMsg);
    }
  };

  return (
    <section aria-labelledby="admin-verif-heading">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h1 id="admin-verif-heading" style={{ fontSize: 'clamp(1.8rem, 4vw, 2.4rem)' }}>
          {t('udid.adminHeading')}
        </h1>
        <button type="button" className="chip filter-toggle-btn" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((p) => !p)}>
          <FilterSlidersIcon />
          <SortArrowsIcon />
          <span>{t('search.toggleFilters')}</span>
          <ChevronIcon expanded={filtersOpen} />
        </button>
      </div>

      {message && <div className="status-banner" role="status">{message}</div>}

      {filtersOpen && (
        <div className="filter-drawer">
          <div className="filter-grid">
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
              <label htmlFor="filter-reviewer">Reviewer</label>
              <input
                id="filter-reviewer"
                type="text"
                placeholder="unassigned, assigned, or name"
                value={reviewerFilter}
                onChange={(e) => setReviewerFilter(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      <div className="form-card" style={{ marginBottom: '20px', maxWidth: '100%' }}>
        <div className="filter-grid">
          <div className="field">
            <label htmlFor="admin-reason">{t('udid.reasonCode')}</label>
            <input id="admin-reason" type="text" value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="admin-note">{t('udid.noteLabel')}</label>
            <input id="admin-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
      </div>

      <p className="m" style={{ marginBottom: '12px' }}>{items.length} waiting</p>

      {items.length === 0 ? (
        <p className="m">All caught up.</p>
      ) : (
        items.map((item) => (
          <article key={item.verification_id} className="q">
            <div style={{ minWidth: 0, flex: '1 1 220px' }}>
              <h2 style={{ fontSize: '1.05rem', margin: 0 }}>{item.display_name}</h2>
              <small className="m">
                {item.document_type} · {item.validity_type}
                {item.masked_udid ? ` · ${item.masked_udid}` : ''}
              </small>
              {item.overdue && <p><strong>{t('udid.overdue')}</strong></p>}
              {item.escalated && <p><strong>{t('udid.escalated')}</strong></p>}
            </div>
            <div className="q-actions">
              <button type="button" className="btn o" onClick={() => void handleDecision(item, 'REJECT')}>
                {t('udid.reject')}
              </button>
              <button type="button" className="btn" onClick={() => void handleDecision(item, 'APPROVE')}>
                {t('udid.approve')}
              </button>
            </div>
          </article>
        ))
      )}
    </section>
  );
}
