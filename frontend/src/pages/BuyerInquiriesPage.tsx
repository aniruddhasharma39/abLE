import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { InquiryForm } from '../components/InquiryForm';

interface BuyerInquiryItem {
  inquiryId: string;
  sellerId: string;
  sellerName: string;
  sellerSlug: string | null;
  listingId: string | null;
  listingTitle: string | null;
  needType: string;
  message: string;
  state: string;
  canResubmit: boolean;
  expiresAt: string;
  revealedContact: { phone?: string | null; email?: string | null; whatsapp?: string | null } | null;
}

export default function BuyerInquiriesPage() {
  const { t } = useTranslation();
  const [inquiries, setInquiries] = useState<BuyerInquiryItem[]>([]);
  const [resubmitTarget, setResubmitTarget] = useState<BuyerInquiryItem | null>(null);
  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  const load = useCallback(async () => {
    if (!token) return;
    const res = await apiFetch<{ inquiries: BuyerInquiryItem[] }>('/buyer/inquiries', {
      headers: { Authorization: `Bearer ${token}` },
    });
    setInquiries(res.inquiries);
  }, [token]);

  useEffect(() => {
    void load().catch(() => {});
  }, [load]);

  const expiryText = (expiresAt: string, state: string) => {
    if (state !== 'SUBMITTED') return state;
    const msLeft = new Date(expiresAt).getTime() - Date.now();
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400_000));
    return `Expires in ${daysLeft} day(s)`;
  };

  return (
    <section aria-labelledby="buyer-inq-heading">
      <h1 id="buyer-inq-heading">{t('inquiries.buyerHeading')}</h1>
      {resubmitTarget && (
        <InquiryForm
          sellerId={resubmitTarget.sellerId}
          listingId={resubmitTarget.listingId ?? undefined}
          resubmitOfInquiryId={resubmitTarget.inquiryId}
          onSubmitted={() => {
            setResubmitTarget(null);
            void load();
          }}
        />
      )}
      <div className="card-grid" style={{ marginTop: '16px' }}>
        {inquiries.map((inq) => (
          <article key={inq.inquiryId} className="card">
            <h2>{inq.listingTitle ?? inq.sellerName}</h2>
            <p>
              <strong>{inq.state}</strong> · {expiryText(inq.expiresAt, inq.state)}
            </p>
            <p>{inq.message}</p>
            {inq.sellerSlug && (
              <p>
                <Link to={`/s/${inq.sellerSlug}`}>{inq.sellerName}</Link>
              </p>
            )}
            {inq.revealedContact && (
              <div className="status-banner" role="status">
                {inq.revealedContact.phone && <p>{t('inquiries.channelPhone')}: {inq.revealedContact.phone}</p>}
                {inq.revealedContact.email && <p>{t('inquiries.channelEmail')}: {inq.revealedContact.email}</p>}
                {inq.revealedContact.whatsapp && <p>{t('inquiries.channelWhatsapp')}: {inq.revealedContact.whatsapp}</p>}
              </div>
            )}
            {inq.canResubmit && (
              <button type="button" onClick={() => setResubmitTarget(inq)}>
                {t('inquiries.resubmitBtn')}
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
