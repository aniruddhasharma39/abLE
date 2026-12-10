import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { ReportButton } from '../components/ReportButton';

interface SellerInquiryItem {
  inquiryId: string;
  buyerId: string;
  buyerName: string;
  listingTitle: string | null;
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
  const [inquiries, setInquiries] = useState<SellerInquiryItem[]>([]);
  const [accessEvents, setAccessEvents] = useState<ContactAccessEvent[]>([]);
  const [stateFilter, setStateFilter] = useState('');
  const [needFilter, setNeedFilter] = useState('');
  const [channels, setChannels] = useState<Array<'phone' | 'email' | 'whatsapp'>>(['phone', 'email']);
  const [message, setMessage] = useState('');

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
    setInquiries(inqRes.inquiries);
    setAccessEvents(accRes.events);
  }, [token, stateFilter, needFilter]);

  useEffect(() => {
    void load().catch(() => {});
  }, [load]);

  const toggleChannel = (ch: 'phone' | 'email' | 'whatsapp') => {
    setChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]));
  };

  const handleAction = async (id: string, action: 'accept' | 'decline' | 'undo-decline' | 'report') => {
    if (!token) return;
    setMessage('');
    try {
      await apiFetch(`/seller/inquiries/${id}/${action}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: action === 'accept' ? JSON.stringify({ channels }) : JSON.stringify({}),
      });
      setMessage(`Action ${action} completed.`);
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleBlock = async (buyerId: string) => {
    if (!token) return;
    await apiFetch('/seller/blocks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ buyerId }),
    });
    setMessage('Buyer blocked from future inquiries.');
  };

  return (
    <section aria-labelledby="seller-inq-heading">
      <h1 id="seller-inq-heading">{t('inquiries.sellerHeading')}</h1>
      {message && <p role="status">{message}</p>}

      <div className="form-card" style={{ marginBottom: '16px' }}>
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
        <div className="nav-links">
          {(['phone', 'email', 'whatsapp'] as const).map((ch) => (
            <label key={ch} className="checkbox-field">
              <input type="checkbox" checked={channels.includes(ch)} onChange={() => toggleChannel(ch)} />
              <span>{ch}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="card-grid">
        {inquiries.map((inq) => (
          <article key={inq.inquiryId} className="card">
            {inq.needType === 'CORPORATE' && <span className="hero-badge">{t('inquiries.corporateBadge')}</span>}
            <h2>{inq.listingTitle ?? inq.buyerName}</h2>
            <p>
              <strong>{inq.state}</strong> · {inq.locationCity}, {inq.locationState}
            </p>
            {inq.orgName && <p>{inq.orgName} ({inq.designation})</p>}
            <p>{inq.message}</p>
            {inq.buyerContact && (
              <div className="status-banner" role="status">
                <p>{inq.buyerContact.name} · {inq.buyerContact.mobile} · {inq.buyerContact.email}</p>
              </div>
            )}
            <div className="nav-links">
              {inq.state === 'SUBMITTED' && (
                <>
                  <button type="button" onClick={() => handleAction(inq.inquiryId, 'accept')}>
                    {t('inquiries.acceptBtn')}
                  </button>
                  <button type="button" onClick={() => handleAction(inq.inquiryId, 'decline')}>
                    {t('inquiries.declineBtn')}
                  </button>
                </>
              )}
              {inq.canUndoDecline && (
                <button type="button" onClick={() => handleAction(inq.inquiryId, 'undo-decline')}>
                  {t('inquiries.undoDeclineBtn')}
                </button>
              )}
              {(inq.state === 'SUBMITTED' || inq.state === 'ACCEPTED') && (
                <button type="button" onClick={() => handleAction(inq.inquiryId, 'report')}>
                  {t('inquiries.reportBtn')}
                </button>
              )}
              <button type="button" onClick={() => handleBlock(inq.buyerId)}>
                {t('inquiries.blockBtn')}
              </button>
            </div>
            <ReportButton targetType="INQUIRY" targetId={inq.inquiryId} />
          </article>
        ))}
      </div>

      <section aria-labelledby="who-saw-heading" style={{ marginTop: '24px' }}>
        <h2 id="who-saw-heading">{t('inquiries.whoSawHeading')}</h2>
        <div className="card-grid">
          {accessEvents.map((ev) => (
            <article key={ev.reveal_id} className="card">
              <h3>{ev.buyer_name}</h3>
              <p>Channels: {ev.channels.join(', ')}</p>
              <p>{new Date(ev.revealed_at).toLocaleString()}</p>
              {ev.revoked_at && <p>Access withdrawn: {new Date(ev.revoked_at).toLocaleDateString()}</p>}
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
