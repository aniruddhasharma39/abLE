import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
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
  const [rejectTarget, setRejectTarget] = useState<QueueItem | null>(null);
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
        body: JSON.stringify({
          decision,
          reasonCode: decision === 'REJECT' ? reasonCode : 'APPROVED',
          note: decision === 'REJECT' ? note.trim() : '',
        }),
      });
      setItems((prev) => prev.filter((i) => i.verification_id !== item.verification_id));
      const msg = decision === 'APPROVE' ? `${item.display_name} approved` : `${item.display_name} rejected`;
      setMessage(msg);
      showToast(msg);
      if (decision === 'REJECT') {
        setRejectTarget(null);
        setNote('');
      }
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

  const noteLen = note.trim().length;

  return (
    <section aria-labelledby="admin-verif-heading">
      <AdminNav />

      <div className="admin-page-head">
        <h1 id="admin-verif-heading" className="admin-page-title">
          <span>{t('udid.adminHeading')}</span>
          <span className="admin-console-badge">Admin Console</span>
        </h1>
        <button
          type="button"
          className="btn sec"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((p) => !p)}
        >
          <FilterSlidersIcon />
          <SortArrowsIcon />
          <span>{t('search.toggleFilters')}</span>
          <ChevronIcon expanded={filtersOpen} />
        </button>
      </div>

      <div className="admin-tabs-bar" role="group" aria-label={t('udid.adminHeading')}>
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
            className="admin-tab-btn"
            aria-pressed={stateFilter === tab.value}
            onClick={() => setStateFilter(tab.value)}
          >
            <span>{tab.label}</span>
            {stateFilter === tab.value && <span className="admin-tab-count">{items.length}</span>}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="error-summary" role="alert">
          <p style={{ margin: 0 }}>{errorMsg}</p>
        </div>
      )}
      {message && (
        <div className="status-banner" role="status">
          <p style={{ margin: 0 }}>{message}</p>
        </div>
      )}

      {filtersOpen && (
        <div className="search-filter-card" style={{ marginBottom: '20px', marginTop: 0 }}>
          <div className="search-filter-grid">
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

      {items.length === 0 ? (
        <div className="admin-empty-state">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <path d="m9 11 3 3L22 4" />
          </svg>
          <strong>All caught up</strong>
          <span style={{ fontSize: '0.88rem' }}>No seller verification records match the current filter.</span>
        </div>
      ) : (
        <div className="admin-queue-list">
          {items.map((item) => {
            const preview = docPreviews[item.verification_id];
            const locationText = [item.city, item.state].filter(Boolean).join(', ');
            const statusTone =
              item.status === 'APPROVED' ? 'success' : item.status === 'REJECTED' ? 'danger' : 'warning';
            return (
              <article key={item.verification_id} className="admin-queue-card">
                <div className="admin-queue-info">
                  <div className="admin-queue-badges">
                    <span className={`status-pill ${statusTone}`}>{item.status}</span>
                    {item.seller_state && <span className="status-pill neutral">{item.seller_state}</span>}
                    {item.overdue && <span className="status-pill danger">⚠ {t('udid.overdue')}</span>}
                    {item.duplicate_flagged && <span className="status-pill warning">DUPLICATE UDID</span>}
                    {item.escalated && <span className="status-pill danger">{t('udid.escalated')}</span>}
                  </div>
                  <h2 className="admin-queue-name">{item.display_name}</h2>
                  {item.headline && (
                    <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--body)' }}>{item.headline}</p>
                  )}
                  <div className="admin-queue-meta">
                    <span>{item.document_type} · {item.validity_type}</span>
                    {item.masked_udid && <span>UDID: <strong>{item.masked_udid}</strong></span>}
                    {locationText && <span>{locationText}</span>}
                    {item.email && <span>{item.email}</span>}
                    {item.mobile && <span>{item.mobile}</span>}
                  </div>
                  {item.decision_reason_code && (
                    <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--body)' }}>
                      <strong>{item.decision_reason_code}</strong>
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

                <div className="admin-queue-actions">
                  <button type="button" className="btn sec" onClick={() => void handlePreviewDocument(item)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    <span>{t('admin.previewDoc')}</span>
                  </button>
                  {item.status === 'SUBMITTED' && (
                    <>
                      <button
                        type="button"
                        className="btn-danger-outline"
                        onClick={() => {
                          setRejectTarget(item);
                          setNote('');
                          setReasonCode('BLURRY_DOC');
                          setErrorMsg('');
                        }}
                      >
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
          })}
        </div>
      )}

      {rejectTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="admin-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-modal-title"
            onClick={() => setRejectTarget(null)}
          >
            <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
              <div className="admin-modal-head">
                <div>
                  <h2 id="reject-modal-title">Reject Verification</h2>
                  <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--body)' }}>
                    Declining <strong>{rejectTarget.display_name}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  className="ib"
                  aria-label="Close modal"
                  onClick={() => setRejectTarget(null)}
                >
                  ✕
                </button>
              </div>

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
                <textarea
                  id="admin-note"
                  rows={3}
                  placeholder={t('admin.rejectNoteHint')}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <span className={`char-counter${noteLen >= 20 ? ' is-valid' : ''}`}>
                  {noteLen} / 20 min characters
                </span>
              </div>

              <div className="admin-modal-footer">
                <button type="button" className="btn sec" onClick={() => setRejectTarget(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-danger-outline"
                  disabled={noteLen < 20}
                  onClick={() => void handleDecision(rejectTarget, 'REJECT')}
                >
                  Confirm Rejection
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
