import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { Disclaimer } from '../components/Disclaimer';
import { InquiryForm } from '../components/InquiryForm';
import { ReportButton } from '../components/ReportButton';

interface ListingDetailDto {
  listingId: string;
  sellerId: string;
  sellerName: string;
  sellerSlug: string | null;
  type: 'PRODUCT' | 'SERVICE';
  categoryNameEn: string;
  categoryNameHi: string;
  title: string;
  priceMode: string;
  priceLabel: string;
  city: string;
  state: string;
  images: Array<{ mediaId: string; url: string; altText: string }>;
  isLimitedCard: boolean;
  loginPromptRequired?: boolean;
  description?: string;
  tags?: string[];
  moq?: number | null;
  leadTimeDays?: number | null;
  shippingScope?: string | null;
  corporateBulkAvailable?: boolean;
  customizationAvailable?: boolean;
  bulkCapacityPerMonth?: number | null;
  fssaiDisplay?: string;
  travelRadiusKm?: number | null;
  onlineOnly?: boolean;
  eventTypes?: string[];
  groupSizeRange?: string | null;
  durationRange?: string | null;
  sampleLinks?: Array<{ host: string; embedUrl: string; title: string }>;
}

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const [listing, setListing] = useState<ListingDetailDto | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadedEmbeds, setLoadedEmbeds] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!id) return;
    setNotFound(false);
    const token = window.localStorage.getItem('divyang_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    void apiFetch<ListingDetailDto>(`/listings/${encodeURIComponent(id)}`, { headers })
      .then(setListing)
      .catch(() => setNotFound(true));
  }, [id]);

  if (notFound) {
    return (
      <section aria-labelledby="listing-404-heading">
        <h1 id="listing-404-heading">{t('catalogue.notFoundHeading')}</h1>
        <p>{t('catalogue.notFoundBody')}</p>
        <Link to="/">{t('rbac.returnHome')}</Link>
      </section>
    );
  }

  if (!listing) {
    return <p>{t('app.loading')}</p>;
  }

  const categoryName = i18n.language === 'hi' ? listing.categoryNameHi : listing.categoryNameEn;

  return (
    <section aria-labelledby="listing-detail-heading">
      <div className="card">
        <span className="hero-badge">{categoryName}</span>
        <h1 id="listing-detail-heading">{listing.title}</h1>
        <p><strong>{listing.priceLabel}</strong></p>
        <p>
          {t('catalogue.sellerBy')}{' '}
          {listing.sellerSlug ? (
            <Link to={`/s/${listing.sellerSlug}`}>{listing.sellerName}</Link>
          ) : (
            listing.sellerName
          )}{' '}
          · {listing.city}, {listing.state}
        </p>

        {listing.images.length > 0 && (
          <div className="card-grid" style={{ marginTop: '12px' }}>
            {listing.images.map((img) => (
              <figure key={img.mediaId} className="card">
                <img src={img.url} alt={img.altText} className="portfolio-thumb" />
                <figcaption>{img.altText}</figcaption>
              </figure>
            ))}
          </div>
        )}

        {listing.isLimitedCard ? (
          <div className="status-banner" role="status" style={{ marginTop: '16px' }}>
            <p>{t('catalogue.limitedListingNotice')}</p>
            <Link to="/login">{t('publicProfile.loginToView')}</Link>
          </div>
        ) : (
          <div style={{ marginTop: '16px' }}>
            {listing.description && <p>{listing.description}</p>}
            {listing.fssaiDisplay && <p><strong>{listing.fssaiDisplay}</strong></p>}
            {listing.moq && <p>MOQ: {listing.moq}</p>}
            {typeof listing.leadTimeDays === 'number' && <p>Lead time: {listing.leadTimeDays} days</p>}
            {listing.shippingScope && <p>Shipping: {listing.shippingScope}</p>}
            {listing.corporateBulkAvailable && <p>Corporate bulk orders available</p>}
            {listing.customizationAvailable && <p>Customization available</p>}
            {listing.onlineOnly && <p>{t('catalogue.onlineOnlyLabel')}</p>}
            {typeof listing.travelRadiusKm === 'number' && !listing.onlineOnly && (
              <p>Travel radius: {listing.travelRadiusKm} km</p>
            )}
            {listing.eventTypes && listing.eventTypes.length > 0 && (
              <p>Events: {listing.eventTypes.join(', ')}</p>
            )}
            {listing.groupSizeRange && <p>Group size: {listing.groupSizeRange}</p>}
            {listing.durationRange && <p>Duration: {listing.durationRange}</p>}

            {listing.sampleLinks && listing.sampleLinks.length > 0 && (
              <div style={{ marginTop: '16px' }}>
                <h2>{t('publicProfile.embedsHeading')}</h2>
                {listing.sampleLinks.map((sample, idx) => (
                  <div key={sample.embedUrl} className="card" style={{ marginTop: '8px' }}>
                    <h3>{sample.title}</h3>
                    {loadedEmbeds[idx] ? (
                      <iframe
                        src={sample.embedUrl}
                        title={sample.title}
                        loading="lazy"
                        sandbox="allow-scripts allow-same-origin allow-presentation"
                        className="embed-frame"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setLoadedEmbeds((prev) => ({ ...prev, [idx]: true }))}
                      >
                        {t('publicProfile.loadAndPlay')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {!listing.isLimitedCard && (
        <>
          <InquiryForm
            sellerId={listing.sellerId}
            listingId={listing.listingId}
            listingType={listing.type}
          />
          <ReportButton targetType="LISTING" targetId={listing.listingId} />
        </>
      )}

      <div style={{ marginTop: '16px' }}>
        <Disclaimer />
      </div>
    </section>
  );
}
