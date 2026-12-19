import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AuthImage } from '../components/AuthImage';
import { InquiryForm } from '../components/InquiryForm';
import { useToast } from '../components/ToastContext';

interface BuyerInquiryItem {
  inquiryId: string;
  sellerId: string;
  sellerName: string;
  sellerSlug: string | null;
  listingId: string | null;
  listingTitle: string | null;
  listingType?: string | null;
  listingImage?: { url: string; altText: string } | null;
  needType: string;
  message: string;
  state: string;
  canResubmit: boolean;
  expiresAt: string;
  revealedContact: { phone?: string | null; email?: string | null; whatsapp?: string | null } | null;
}

export default function BuyerInquiriesPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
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
    void load().catch((err) => {
      showToast(err instanceof Error ? err.message : 'Failed to load inquiries');
    });
  }, [load, showToast]);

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
      {inquiries.length === 0 ? (
        <div className="card" style={{ marginTop: '16px' }}>
          <p className="muted">{t('inquiries.emptyBuyer')}</p>
          <Link className="btn sec" to="/search">{t('nav.discover')}</Link>
        </div>
      ) : (
        <div className="card-grid" style={{ marginTop: '16px' }}>
          {inquiries.map((inq) => (
            <article key={inq.inquiryId} className="card inq-card">
              <div className="inq-card-head">
                {inq.listingImage && (
                  <AuthImage
                    src={inq.listingImage.url}
                    alt={inq.listingImage.altText || inq.listingTitle || inq.sellerName}
                    className="inq-thumb"
                  />
                )}
                <div className="inq-card-head-meta">
                  <h2>
                    {inq.listingId ? (
                      <Link to={`/l/${inq.listingId}`}>{inq.listingTitle ?? inq.sellerName}</Link>
                    ) : (
                      inq.listingTitle ?? inq.sellerName
                    )}
                  </h2>
                  <p className="muted">
                    <strong>{inq.state}</strong> · {expiryText(inq.expiresAt, inq.state)}
                  </p>
                </div>
              </div>
              <p>{inq.message}</p>
              {inq.sellerSlug && (
                <p>
                  {t('catalogue.sellerBy')} <Link to={`/s/${inq.sellerSlug}`}>{inq.sellerName}</Link>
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
                <button type="button" className="btn sec" onClick={() => setResubmitTarget(inq)}>
                  {t('inquiries.resubmitBtn')}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
