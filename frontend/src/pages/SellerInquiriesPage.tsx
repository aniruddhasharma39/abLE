import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch, decodeJwtPayload, markSellerInquiriesSeen, notifyActivityUpdated } from '../api/client';
import { AuthImage } from '../components/AuthImage';
import { ShieldSupportIcon } from '../components/Icons';
import { ReportButton } from '../components/ReportButton';
import { useToast } from '../components/ToastContext';

interface SellerInquiryItem {
  inquiryId: string;
  buyerId: string;
  buyerName: string;
  listingId?: string | null;
  listingTitle: string | null;
  listingType?: string | null;
  listingImage?: { url: string; altText: string } | null;
  needType: 'INDIVIDUAL' | 'CORPORATE';
  locationCity: string;
  locationState: string;
  message: string;
  orgName: string | null;
  designation: string | null;
  state: string;
  canUndoDecline: boolean;
  buyerContact: { name?: string; mobile?: string; email?: string } | null;
}

interface ContactAccessEvent {
  reveal_id: string;
  buyer_name: string;
  channels: string[];
  revealed_at: string;
  revoked_at: string | null;
}

export default function SellerInquiriesPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [inquiries, setInquiries] = useState<SellerInquiryItem[]>([]);
  const [accessEvents, setAccessEvents] = useState<ContactAccessEvent[]>([]);
  const [stateFilter, setStateFilter] = useState('');
  const [needFilter, setNeedFilter] = useState('');
  const [channels, setChannels] = useState<Array<'phone' | 'email' | 'whatsapp'>>(['phone', 'email']);
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [supportOpenId, setSupportOpenId] = useState<string | null>(null);

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  const load = useCallback(async () => {
    if (!token) return;
    const qs = new URLSearchParams();
    if (stateFilter) qs.set('state', stateFilter);
    if (needFilter) qs.set('needType', needFilter);
    const [inqRes, accRes] = await Promise.all([
      apiFetch<{ inquiries: SellerInquiryItem[] }>(`/seller/inquiries${qs.toString() ? `?${qs.toString()}` : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      apiFetch<{ events: ContactAccessEvent[] }>('/seller/contact-access', {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);
    const loadedInquiries = inqRes.inquiries ?? [];
    setInquiries(loadedInquiries);
    setAccessEvents(accRes.events ?? []);
    const userId = decodeJwtPayload(token)?.sub ?? null;
    markSellerInquiriesSeen(
      userId,
      loadedInquiries.map((i) => i.inquiryId),
    );
    notifyActivityUpdated();
  }, [token, stateFilter, needFilter]);

  useEffect(() => {
    void load().catch(() => {});
  }, [load]);

  const toggleChannel = (ch: 'phone' | 'email' | 'whatsapp') => {
    setChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]));
  };

  const handleAction = async (id: string, action: 'accept' | 'decline' | 'undo-decline' | 'report') => {
    if (!token || busyId === id) return;
    setMessage('');
    setErrorMsg('');
    setBusyId(id);
    try {
      await apiFetch(`/seller/inquiries/${encodeURIComponent(id)}/${action}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: action === 'accept' ? JSON.stringify({ channels }) : JSON.stringify({}),
      });
      if (action === 'accept') {
        const msg = t('inquiries.acceptToast');
        setMessage(msg);
        showToast(msg);
      } else if (action === 'decline') {
        const msg = t('inquiries.declineToast');
        setMessage(msg);
        showToast(msg, () => {
          void handleAction(id, 'undo-decline');
        });
      } else if (action === 'undo-decline') {
        const msg = t('inquiries.undoDeclineToast');
        setMessage(msg);
        showToast(msg);
      } else {
        const msg = t('inquiries.reportToast');
        setMessage(msg);
        showToast(msg);
      }
      notifyActivityUpdated();
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed';
      setErrorMsg(msg);
      showToast(msg);
      await load().catch(() => {});
    } finally {
      setBusyId(null);
    }
  };

  const handleBlock = async (buyerId: string, inquiryId: string) => {
    if (!token || busyId === inquiryId) return;
    setMessage('');
    setErrorMsg('');
    setBusyId(inquiryId);
    try {
      await apiFetch('/seller/blocks', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ buyerId }),
      });
      const msg = t('inquiries.blockToast');
      setMessage(msg);
      showToast(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Block failed';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="seller-inq-heading">
      <div className="admin-page-head">
        <h1 id="seller-inq-heading" className="admin-page-title">
          <span>{t('inquiries.sellerHeading')}</span>
          <span className="status-pill neutral">{inquiries.length}</span>
        </h1>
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

      <div className="inq-toolbar-card">
        <div className="inq-toolbar-selects">
          <div className="field">
            <label htmlFor="sinq-state">{t('inquiries.filterState')}</label>
            <select id="sinq-state" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
              <option value="">{t('inquiries.allOption')}</option>
              <option value="SUBMITTED">SUBMITTED</option>
              <option value="ACCEPTED">ACCEPTED</option>
              <option value="DECLINED">DECLINED</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="REPORTED">REPORTED</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="sinq-need">{t('inquiries.filterNeedType')}</label>
            <select id="sinq-need" value={needFilter} onChange={(e) => setNeedFilter(e.target.value)}>
              <option value="">{t('inquiries.allOption')}</option>
              <option value="INDIVIDUAL">{t('inquiries.individual')}</option>
              <option value="CORPORATE">{t('inquiries.corporate')}</option>
            </select>
          </div>
        </div>

        <div className="field" style={{ margin: 0 }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--mute)' }}>
            {t('inquiries.channelsToShare')}
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {(
              [
                { id: 'phone', label: t('inquiries.channelPhone') },
                { id: 'email', label: t('inquiries.channelEmail') },
                { id: 'whatsapp', label: t('inquiries.channelWhatsapp') },
              ] as const
            ).map((ch) => (
              <label key={ch.id} className="filter-pill-toggle">
                <input type="checkbox" checked={channels.includes(ch.id)} onChange={() => toggleChannel(ch.id)} />
                <span>{ch.label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {inquiries.length === 0 ? (
        <div className="admin-empty-state">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
            <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
          </svg>
          <strong style={{ color: 'var(--ink)' }}>{t('inquiries.emptySeller')}</strong>
          <span style={{ fontSize: '0.86rem' }}>New buyer inquiries will appear here as soon as they arrive.</span>
        </div>
      ) : (
        <div className="card-grid inq-grid">
          {inquiries.map((inq) => {
            const isBusy = busyId === inq.inquiryId;
            const isSupportOpen = supportOpenId === inq.inquiryId;
            const contactParts = inq.buyerContact
              ? [inq.buyerContact.name, inq.buyerContact.mobile, inq.buyerContact.email].filter(Boolean)
              : [];
            const titleText = inq.listingTitle ?? inq.buyerName;
            const avatarLetter = (inq.buyerName || titleText).trim().charAt(0).toUpperCase() || 'A';

            return (
              <article key={inq.inquiryId} className="card inq-card">
                <div className="inq-card-top">
                  <div className="inq-card-head">
                    {inq.listingImage ? (
                      <AuthImage
                        src={inq.listingImage.url}
                        alt={inq.listingImage.altText || titleText}
                        className="inq-thumb"
                      />
                    ) : (
                      <span className="inq-avatar-fallback" aria-hidden="true">
                        {avatarLetter}
                      </span>
                    )}
                    <div className="inq-card-head-meta">
                      <div className="inq-meta-pills">
                        <span className="badge inq-state-badge" data-state={inq.state}>
                          {inq.state}
                        </span>
                        {inq.needType === 'CORPORATE' && (
                          <span className="hero-badge">{t('inquiries.corporateBadge')}</span>
                        )}
                      </div>
                      <h2>
                        {inq.listingId ? (
                          <Link to={`/l/${inq.listingId}`}>{titleText}</Link>
                        ) : (
                          titleText
                        )}
                      </h2>
                      <p className="muted inq-subtitle">
                        {t('inquiries.buyerPrefix')}: {inq.buyerName} · {inq.locationCity}, {inq.locationState}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="chip inq-support-btn"
                    aria-expanded={isSupportOpen}
                    aria-label={t('inquiries.supportBtnAria')}
                    title={t('inquiries.supportBtnAria')}
                    onClick={() => setSupportOpenId((prev) => (prev === inq.inquiryId ? null : inq.inquiryId))}
                  >
                    <ShieldSupportIcon />
                  </button>
                </div>

                {inq.orgName && (
                  <p className="muted inq-org-line">
                    {inq.orgName}
                    {inq.designation ? ` (${inq.designation})` : ''}
                  </p>
                )}

                <p className="inq-message">{inq.message}</p>

                {contactParts.length > 0 && (
                  <div className="status-banner inq-contact-box" role="status">
                    <p>{contactParts.join(' · ')}</p>
                  </div>
                )}

                {(inq.state === 'SUBMITTED' || inq.canUndoDecline) && (
                  <div className="listing-card-actions inq-primary-actions">
                    {inq.state === 'SUBMITTED' && (
                      <>
                        <button
                          type="button"
                          className="btn pri"
                          disabled={isBusy}
                          onClick={() => void handleAction(inq.inquiryId, 'accept')}
                        >
                          {t('inquiries.acceptBtn')}
                        </button>
                        <button
                          type="button"
                          className="btn sec"
                          disabled={isBusy}
                          onClick={() => void handleAction(inq.inquiryId, 'decline')}
                        >
                          {t('inquiries.declineBtn')}
                        </button>
                      </>
                    )}
                    {inq.canUndoDecline && (
                      <button
                        type="button"
                        className="btn sec"
                        disabled={isBusy}
                        onClick={() => void handleAction(inq.inquiryId, 'undo-decline')}
                      >
                        {t('inquiries.undoDeclineBtn')}
                      </button>
                    )}
                  </div>
                )}

                {isSupportOpen && (
                  <div className="inq-support-panel">
                    <div className="inq-support-head">
                      <span className="inq-support-title">
                        <ShieldSupportIcon />
                        <span>{t('inquiries.supportHeading')}</span>
                      </span>
                      <Link to="/grievance" className="inq-support-link">
                        {t('inquiries.supportLink')}
                      </Link>
                    </div>
                    <div className="inq-support-actions">
                      <button
                        type="button"
                        className="btn danger-outline"
                        disabled={isBusy}
                        onClick={() => void handleBlock(inq.buyerId, inq.inquiryId)}
                      >
                        {t('inquiries.blockBtn')}
                      </button>
                      {(inq.state === 'SUBMITTED' || inq.state === 'ACCEPTED') && (
                        <button
                          type="button"
                          className="btn sec"
                          disabled={isBusy}
                          onClick={() => void handleAction(inq.inquiryId, 'report')}
                        >
                          {t('inquiries.reportBtn')}
                        </button>
                      )}
                    </div>
                    <ReportButton targetType="INQUIRY" targetId={inq.inquiryId} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <section aria-labelledby="who-saw-heading" className="who-saw-card">
        <div className="who-saw-head">
          <span className="account-quick-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </span>
          <h2 id="who-saw-heading">{t('inquiries.whoSawHeading')}</h2>
          <span className="status-pill neutral" style={{ marginLeft: 'auto' }}>{accessEvents.length}</span>
        </div>
        {accessEvents.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--mute)' }}>
            No buyers have viewed your contact details in the last 12 months.
          </p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Buyer</th>
                  <th scope="col">Channels Shared</th>
                  <th scope="col">Viewed At</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {accessEvents.map((ev) => (
                  <tr key={ev.reveal_id}>
                    <td><strong>{ev.buyer_name}</strong></td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {ev.channels.map((ch) => (
                          <span key={ch} className="status-pill info">{ch}</span>
                        ))}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem', color: 'var(--body)' }}>
                      {new Date(ev.revealed_at).toLocaleString()}
                    </td>
                    <td>
                      {ev.revoked_at ? (
                        <span className="status-pill danger">
                          Withdrawn {new Date(ev.revoked_at).toLocaleDateString()}
                        </span>
                      ) : (
                        <span className="status-pill success">Active</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
