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

  const expiryLabel = (expiresAt: string, state: string): string | null => {
    if (state !== 'SUBMITTED') return null;
    const msLeft = new Date(expiresAt).getTime() - Date.now();
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400_000));
    return `Expires in ${daysLeft} day(s)`;
  };

  return (
    <section aria-labelledby="buyer-inq-heading">
      <div className="admin-page-head">
        <h1 id="buyer-inq-heading" className="admin-page-title">
          <span>{t('inquiries.buyerHeading')}</span>
          <span className="status-pill neutral">{inquiries.length}</span>
        </h1>
        <Link className="btn sec" to="/search">
          {t('nav.discover')}
        </Link>
      </div>

      {resubmitTarget && (
        <div className="seller-form-card">
          <InquiryForm
            embedded
            sellerId={resubmitTarget.sellerId}
            listingId={resubmitTarget.listingId ?? undefined}
            resubmitOfInquiryId={resubmitTarget.inquiryId}
            onSubmitted={() => {
              setResubmitTarget(null);
              void load();
            }}
          />
        </div>
      )}

      {inquiries.length === 0 ? (
        <div className="admin-empty-state">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
            <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
          </svg>
          <strong style={{ color: 'var(--ink)' }}>{t('inquiries.emptyBuyer')}</strong>
          <Link className="btn" style={{ marginTop: '8px' }} to="/search">
            {t('nav.discover')}
          </Link>
        </div>
      ) : (
        <div className="seller-listings-grid">
          {inquiries.map((inq) => {
            const titleText = inq.listingTitle ?? inq.sellerName;
            const statusTone =
              inq.state === 'ACCEPTED'
                ? 'success'
                : inq.state === 'SUBMITTED'
                  ? 'warning'
                  : inq.state === 'DECLINED' || inq.state === 'EXPIRED'
                    ? 'danger'
                    : 'neutral';
            const expires = expiryLabel(inq.expiresAt, inq.state);
            const initial = (titleText || 'S').trim().charAt(0).toUpperCase();

            return (
              <article key={inq.inquiryId} className="seller-item-card">
                <div className="seller-item-body">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {inq.listingImage ? (
                      <AuthImage
                        src={inq.listingImage.url}
                        alt={inq.listingImage.altText || titleText}
                        className="inq-thumb"
                      />
                    ) : (
                      <span
                        className="account-monogram"
                        style={{ width: '44px', height: '44px', fontSize: '1rem', borderRadius: '12px' }}
                        aria-hidden="true"
                      >
                        {initial}
                      </span>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h2 className="seller-item-title">
                        {inq.listingId ? (
                          <Link to={`/l/${inq.listingId}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                            {titleText}
                          </Link>
                        ) : (
                          titleText
                        )}
                      </h2>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                        <span className={`status-pill ${statusTone}`}>{inq.state}</span>
                        {expires && <span className="status-pill neutral">{expires}</span>}
                      </div>
                    </div>
                  </div>

                  <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--body)', lineHeight: 1.5 }}>
                    {inq.message}
                  </p>

                  {inq.revealedContact && (
                    <div className="contact-info-box" role="status">
                      {inq.revealedContact.phone && (
                        <div className="contact-info-row">
                          <span>{t('inquiries.channelPhone')}</span>
                          <strong>{inq.revealedContact.phone}</strong>
                        </div>
                      )}
                      {inq.revealedContact.email && (
                        <div className="contact-info-row">
                          <span>{t('inquiries.channelEmail')}</span>
                          <strong className="contact-break">{inq.revealedContact.email}</strong>
                        </div>
                      )}
                      {inq.revealedContact.whatsapp && (
                        <div className="contact-info-row">
                          <span>{t('inquiries.channelWhatsapp')}</span>
                          <strong>{inq.revealedContact.whatsapp}</strong>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="seller-item-footer">
                  {inq.sellerSlug ? (
                    <Link to={`/s/${inq.sellerSlug}`} className="result-card-link">
                      <span>{inq.listingTitle ? inq.sellerName : 'View Seller Profile'}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                  ) : (
                    <span style={{ fontSize: '0.82rem', color: 'var(--mute)' }}>{inq.needType}</span>
                  )}
                  {inq.canResubmit && (
                    <button
                      type="button"
                      className="btn sec"
                      style={{ minHeight: '36px', padding: '6px 12px' }}
                      onClick={() => setResubmitTarget(inq)}
                    >
                      {t('inquiries.resubmitBtn')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
