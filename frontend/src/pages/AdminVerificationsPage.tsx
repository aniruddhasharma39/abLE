import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AdminNav } from '../components/AdminNav';
import { ChevronIcon, FilterSlidersIcon, SortArrowsIcon } from '../components/Icons';
import { useToast } from '../components/ToastContext';

interface QueueItem {
  verification_id: string;
  seller_id: string;
  display_name: string;
  email?: string | null;
  mobile?: string | null;
  city?: string | null;
  state?: string | null;
  headline?: string | null;
  masked_udid?: string;
  document_type: string;
  validity_type: string;
  status: string;
  seller_state?: string;
  reviewer_id?: string | null;
  reviewer_name?: string | null;
  duplicate_flagged?: boolean;
  submitted_at?: string;
  decision_reason_code?: string | null;
  decision_note?: string | null;
  overdue: boolean;
  escalated: boolean;
}

interface DocPreviewInfo {
  note: string;
  expiresAt: string;
  viewedAt: string;
}

const REASON_PRESETS = ['BLURRY_DOC', 'EXPIRED_CERTIFICATE', 'MISMATCHED_NAME', 'INVALID_UDID', 'OTHER'] as const;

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
  const [errorMsg, setErrorMsg] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [docPreviews, setDocPreviews] = useState<Record<string, DocPreviewInfo>>({});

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
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load verification queue');
      });
  }, [token, stateFilter, sellerStateFilter, duplicateFilter, reviewerFilter]);

  const handleDecision = async (item: QueueItem, decision: 'APPROVE' | 'REJECT') => {
    if (!token) return;
    setErrorMsg('');
    setMessage('');
    if (decision === 'REJECT' && note.trim().length < 20) {
      const warn = t('admin.rejectNoteHint');
      setErrorMsg(warn);
      showToast(warn);
      return;
    }
    try {
      await apiFetch(`/admin/verifications/${item.verification_id}/decision`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision, reasonCode, note: note.trim() }),
      });
      setItems((prev) => prev.filter((i) => i.verification_id !== item.verification_id));
      const msg = decision === 'APPROVE' ? `${item.display_name} approved` : `${item.display_name} rejected`;
      setMessage(msg);
      showToast(msg);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Decision failed';
      setErrorMsg(errMsg);
      showToast(errMsg);
    }
  };

  const handlePreviewDocument = async (item: QueueItem) => {
    if (!token) return;
    setErrorMsg('');
    try {
      const signed = await apiFetch<{ url: string; expiresAt: string }>(
        `/admin/verifications/${item.verification_id}/signed-url`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const docRes = await apiFetch<{ note: string; watermark: { viewedAt: string } }>(
        signed.url.replace(/^\/api/, ''),
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setDocPreviews((prev) => ({
        ...prev,
        [item.verification_id]: {
          note: docRes.note,
          expiresAt: signed.expiresAt,
          viewedAt: docRes.watermark.viewedAt,
        },
      }));
      showToast(t('admin.docPreviewPrefix'));
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to preview document';
      setErrorMsg(errMsg);
      showToast(errMsg);
    }
  };

  return (
    <section aria-labelledby="admin-verif-heading">
      <AdminNav />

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

      <div className="chips" role="group" aria-label={t('udid.adminHeading')}>
        {(
          [
            { value: 'SUBMITTED', label: 'Pending Review' },
            { value: 'APPROVED', label: 'Verified' },
            { value: 'REJECTED', label: 'Declined' },
            { value: 'ALL', label: 'All' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.value}
            type="button"
            className="chip"
            aria-pressed={stateFilter === tab.value}
            onClick={() => setStateFilter(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="error-summary" role="alert">
          <p>{errorMsg}</p>
        </div>
      )}
      {message && (
        <div className="status-banner" role="status">
          <p>{message}</p>
        </div>
      )}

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
            <select id="admin-reason" value={reasonCode} onChange={(e) => setReasonCode(e.target.value)}>
              {REASON_PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="admin-note">{t('udid.noteLabel')}</label>
            <input
              id="admin-note"
              type="text"
              placeholder={t('admin.rejectNoteHint')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
      </div>

      <p className="m" style={{ marginBottom: '12px' }}>
        {items.length} {stateFilter === 'SUBMITTED' ? 'waiting' : 'records'}
      </p>

      {items.length === 0 ? (
        <p className="m">All caught up.</p>
      ) : (
        items.map((item) => {
          const preview = docPreviews[item.verification_id];
          const locationText = [item.city, item.state].filter(Boolean).join(', ');
          return (
            <article key={item.verification_id} className="q">
              <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                <div className="inq-meta-pills" style={{ marginBottom: '4px' }}>
                  <span className="badge">{item.status}</span>
                  {item.seller_state && <span className="badge">{item.seller_state}</span>}
                  {item.duplicate_flagged && <span className="badge">DUPLICATE UDID</span>}
                  {item.overdue && <span className="badge">{t('udid.overdue')}</span>}
                  {item.escalated && <span className="badge">{t('udid.escalated')}</span>}
                </div>
                <h2 style={{ fontSize: '1.08rem', margin: 0 }}>{item.display_name}</h2>
                {item.headline && <p className="muted" style={{ margin: '2px 0' }}>{item.headline}</p>}
                <small className="m" style={{ display: 'block', marginTop: '4px' }}>
                  {item.document_type} · {item.validity_type}
                  {item.masked_udid ? ` · ${item.masked_udid}` : ''}
                  {locationText ? ` · ${locationText}` : ''}
                  {item.email ? ` · ${item.email}` : ''}
                  {item.mobile ? ` · ${item.mobile}` : ''}
                </small>
                {item.decision_reason_code && (
                  <p className="muted" style={{ marginTop: '6px' }}>
                    {item.decision_reason_code}
                    {item.decision_note ? ` — ${item.decision_note}` : ''}
                  </p>
                )}
                {preview && (
                  <div className="admin-doc-preview">
                    <strong>{t('admin.docPreviewPrefix')}:</strong> {preview.note} (expires{' '}
                    {new Date(preview.expiresAt).toLocaleTimeString()})
                  </div>
                )}
              </div>
              <div className="q-actions">
                <button type="button" className="btn sec" onClick={() => void handlePreviewDocument(item)}>
                  {t('admin.previewDoc')}
                </button>
                {item.status === 'SUBMITTED' && (
                  <>
                    <button type="button" className="btn o" onClick={() => void handleDecision(item, 'REJECT')}>
                      {t('udid.reject')}
                    </button>
                    <button type="button" className="btn" onClick={() => void handleDecision(item, 'APPROVE')}>
                      {t('udid.approve')}
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })
      )}
    </section>
  );
}
