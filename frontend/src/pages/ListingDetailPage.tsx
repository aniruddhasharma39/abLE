import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch, decodeJwtPayload, notifyActivityUpdated } from '../api/client';
import { AuthImage } from '../components/AuthImage';
import { Disclaimer } from '../components/Disclaimer';
import { InquiryForm } from '../components/InquiryForm';
import { ReportButton } from '../components/ReportButton';
import { useToast } from '../components/ToastContext';

type ViewerRole = 'GUEST' | 'BUYER' | 'SELLER_OWNER' | 'SELLER_OTHER' | 'ADMIN';

interface ListingDetailDto {
  listingId: string;
  sellerId: string;
  sellerName: string;
  sellerSlug: string | null;
  type: 'PRODUCT' | 'SERVICE';
  status?: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'REMOVED';
  viewerRole?: ViewerRole;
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

function resolveViewerRole(listing: ListingDetailDto): ViewerRole {
  if (listing.viewerRole) return listing.viewerRole;
  if (typeof window === 'undefined') {
    return listing.isLimitedCard ? 'GUEST' : 'BUYER';
  }
  const token = window.localStorage.getItem('divyang_token');
  if (!token) {
    return listing.isLimitedCard ? 'GUEST' : 'BUYER';
  }
  const payload = decodeJwtPayload(token);
  const storedRole = window.localStorage.getItem('divyang_user_role');
  const role = payload?.role ?? storedRole ?? '';
  if (payload?.sub && payload.sub === listing.sellerId) return 'SELLER_OWNER';
  if (role.startsWith('SELLER')) return 'SELLER_OTHER';
  if (role === 'ADMIN') return 'ADMIN';
  return listing.isLimitedCard ? 'GUEST' : 'BUYER';
}

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { showToast } = useToast();
  const [listing, setListing] = useState<ListingDetailDto | null>(null);
  const [ownerStatus, setOwnerStatus] = useState<'DRAFT' | 'ACTIVE' | 'PAUSED' | 'REMOVED' | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadedEmbeds, setLoadedEmbeds] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!id) return;
    setNotFound(false);
    setOwnerStatus(null);
    setStatusError(null);
    const token = window.localStorage.getItem('divyang_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    void apiFetch<ListingDetailDto>(`/listings/${encodeURIComponent(id)}`, { headers })
      .then((data) => {
        setListing(data);
        if (data.status) {
          setOwnerStatus(data.status);
        }
      })
      .catch(() => setNotFound(true));
  }, [id]);

  const viewerRole = listing ? resolveViewerRole(listing) : 'GUEST';

  useEffect(() => {
    if (!listing || viewerRole !== 'SELLER_OWNER' || listing.status) return;
    const token = window.localStorage.getItem('divyang_token');
    if (!token) return;
    void apiFetch<{ listings?: Array<{ listingId: string; status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'REMOVED' }> }>(
      '/seller/listings',
      { headers: { Authorization: `Bearer ${token}` } },
    )
      .then((res) => {
        const match = res.listings?.find((item) => item.listingId === listing.listingId);
        if (match?.status) setOwnerStatus(match.status);
      })
      .catch(() => {
        // optional enhancement when API mock doesn't implement /seller/listings
      });
  }, [listing, viewerRole]);

  async function handleOwnerStatusAction(action: 'activate' | 'pause' | 'resume') {
    if (!listing) return;
    const token = window.localStorage.getItem('divyang_token');
    if (!token) return;
    setStatusBusy(true);
    setStatusError(null);
    try {
      await apiFetch(`/seller/listings/${encodeURIComponent(listing.listingId)}/${action}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const nextStatus = action === 'pause' ? 'PAUSED' : 'ACTIVE';
      setOwnerStatus(nextStatus);
      notifyActivityUpdated();
      showToast(t('catalogue.statusUpdatedToast', { status: nextStatus }));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setStatusBusy(false);
    }
  }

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
  const currentStatus = ownerStatus ?? listing.status ?? 'ACTIVE';

  return (
    <section aria-labelledby="listing-detail-heading">
      <div className="pf pf-listing">
        <div className="pf-main-col">
          <div className="card">
            <div className="listing-meta-badges">
              <span className="hero-badge">{categoryName}</span>
              <span className="badge">{listing.type === 'PRODUCT' ? t('catalogue.typeProduct') : t('catalogue.typeService')}</span>
              {viewerRole === 'SELLER_OWNER' && (
                <span className="badge">{currentStatus}</span>
              )}
            </div>
            <h1 id="listing-detail-heading">{listing.title}</h1>
            <p className="listing-price-display"><strong>{listing.priceLabel}</strong></p>
            <p className="muted">
              {t('catalogue.sellerBy')}{' '}
              {listing.sellerSlug ? (
                <Link to={`/s/${listing.sellerSlug}`}>{listing.sellerName}</Link>
              ) : (
                listing.sellerName
              )}{' '}
              · {listing.city}, {listing.state}
            </p>

            {listing.images.length > 0 && (
              <div className="listing-gallery" style={{ marginTop: '16px' }}>
                {listing.images.map((img, idx) => (
                  <figure key={img.mediaId} className={idx === 0 ? 'listing-gallery-hero' : 'listing-gallery-thumb'}>
                    <AuthImage
                      src={img.url}
                      alt={img.altText}
                      className={idx === 0 ? 'listing-hero-img' : 'listing-sub-img'}
                    />
                    <figcaption className="muted">{img.altText}</figcaption>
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
              <div className="listing-specs" style={{ marginTop: '16px' }}>
                {listing.description && <p className="listing-description">{listing.description}</p>}
                {listing.fssaiDisplay && <p><strong>{listing.fssaiDisplay}</strong></p>}

                <dl className="spec-list">
                  {listing.moq && (
                    <div className="spec-row">
                      <dt>MOQ</dt>
                      <dd>{listing.moq}</dd>
                    </div>
                  )}
                  {typeof listing.leadTimeDays === 'number' && (
                    <div className="spec-row">
                      <dt>Lead time</dt>
                      <dd>{listing.leadTimeDays} days</dd>
                    </div>
                  )}
                  {listing.shippingScope && (
                    <div className="spec-row">
                      <dt>Shipping</dt>
                      <dd>{listing.shippingScope.replace(/_/g, ' ')}</dd>
                    </div>
                  )}
                  {listing.corporateBulkAvailable && (
                    <div className="spec-row">
                      <dt>Bulk Orders</dt>
                      <dd>{t('catalogue.corporateBulkLabel')}</dd>
                    </div>
                  )}
                  {listing.customizationAvailable && (
                    <div className="spec-row">
                      <dt>Customization</dt>
                      <dd>{t('catalogue.customizationLabel')}</dd>
                    </div>
                  )}
                  {listing.onlineOnly && (
                    <div className="spec-row">
                      <dt>Delivery Mode</dt>
                      <dd>{t('catalogue.onlineOnlyLabel')}</dd>
                    </div>
                  )}
                  {typeof listing.travelRadiusKm === 'number' && !listing.onlineOnly && (
                    <div className="spec-row">
                      <dt>Travel radius</dt>
                      <dd>{listing.travelRadiusKm} km</dd>
                    </div>
                  )}
                  {listing.eventTypes && listing.eventTypes.length > 0 && (
                    <div className="spec-row">
                      <dt>Events</dt>
                      <dd>{listing.eventTypes.join(', ')}</dd>
                    </div>
                  )}
                  {listing.groupSizeRange && (
                    <div className="spec-row">
                      <dt>Group size</dt>
                      <dd>{listing.groupSizeRange}</dd>
                    </div>
                  )}
                  {listing.durationRange && (
                    <div className="spec-row">
                      <dt>Duration</dt>
                      <dd>{listing.durationRange}</dd>
                    </div>
                  )}
                </dl>

                {listing.tags && listing.tags.length > 0 && (
                  <div className="chips" style={{ marginTop: '12px' }}>
                    {listing.tags.map((tag) => (
                      <span key={tag} className="badge">{tag}</span>
                    ))}
                  </div>
                )}

                {listing.sampleLinks && listing.sampleLinks.length > 0 && (
                  <div style={{ marginTop: '20px' }}>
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
                            className="btn sec"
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

          <div style={{ marginTop: '16px' }}>
            <Disclaimer />
          </div>
        </div>

        <aside className="side" aria-label={t('catalogue.listingActionsAria')}>
          {viewerRole === 'SELLER_OWNER' ? (
            <div className="owner-panel">
              <h2>{t('catalogue.ownerManageHeading')}</h2>
              <p className="muted">{t('catalogue.ownerManageBody')}</p>
              <p className="owner-status-line">
                <strong>{t('onboarding.statusLabel')}:</strong>{' '}
                <span className="badge">{currentStatus}</span>
              </p>
              {statusError && (
                <div className="error-summary" role="alert">
                  {statusError}
                </div>
              )}
              <div className="owner-action-stack">
                <Link className="btn pri" to={`/seller/listings?edit=${encodeURIComponent(listing.listingId)}`}>
                  {t('catalogue.editListingBtn')}
                </Link>
                {currentStatus === 'ACTIVE' && (
                  <button
                    type="button"
                    className="btn sec"
                    disabled={statusBusy}
                    onClick={() => void handleOwnerStatusAction('pause')}
                  >
                    {t('catalogue.pauseBtn')}
                  </button>
                )}
                {currentStatus === 'PAUSED' && (
                  <button
                    type="button"
                    className="btn sec"
                    disabled={statusBusy}
                    onClick={() => void handleOwnerStatusAction('resume')}
                  >
                    {t('catalogue.resumeBtn')}
                  </button>
                )}
                {currentStatus === 'DRAFT' && (
                  <button
                    type="button"
                    className="btn sec"
                    disabled={statusBusy}
                    onClick={() => void handleOwnerStatusAction('activate')}
                  >
                    {t('catalogue.activateBtn')}
                  </button>
                )}
                <Link className="btn sec" to="/seller/inquiries">
                  {t('nav.sellerInquiries')}
                </Link>
                <Link className="btn sec" to="/seller/listings">
                  {t('catalogue.backToListingsBtn')}
                </Link>
              </div>
            </div>
          ) : viewerRole === 'SELLER_OTHER' ? (
            <div className="owner-panel">
              <h2>{t('catalogue.sellerOtherHeading')}</h2>
              <p className="muted">{t('catalogue.sellerOtherNotice')}</p>
              <div className="owner-action-stack">
                <Link className="btn pri" to="/seller/listings">
                  {t('catalogue.backToListingsBtn')}
                </Link>
                <Link className="btn sec" to="/search">
                  {t('nav.discover')}
                </Link>
              </div>
              <ReportButton targetType="LISTING" targetId={listing.listingId} />
            </div>
          ) : viewerRole === 'ADMIN' ? (
            <div className="owner-panel">
              <h2>{t('catalogue.adminPreviewHeading')}</h2>
              <p className="muted">{t('catalogue.adminPreviewNotice')}</p>
              <div className="owner-action-stack">
                <Link className="btn pri" to="/admin/moderation">
                  {t('nav.adminModeration')}
                </Link>
                <Link className="btn sec" to="/search">
                  {t('nav.discover')}
                </Link>
              </div>
            </div>
          ) : viewerRole === 'SELLER_OTHER' ? (
            <div className="owner-panel">
              <h2>{t('inquiries.formHeading')}</h2>
              <p className="muted">You are signed in as a seller. Switch to a buyer account to send inquiries.</p>
              <div className="owner-action-stack">
                <Link className="btn sec" to="/search">
                  {t('nav.discover')}
                </Link>
              </div>
            </div>
          ) : listing.isLimitedCard ? (
            <div className="owner-panel">
              <h2>{t('inquiries.formHeading')}</h2>
              <p className="muted">{t('catalogue.limitedListingNotice')}</p>
              <div className="owner-action-stack">
                <Link className="btn pri" to="/login">
                  {t('publicProfile.loginToView')}
                </Link>
                <Link className="btn sec" to="/search">
                  {t('nav.discover')}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <InquiryForm
                embedded
                sellerId={listing.sellerId}
                listingId={listing.listingId}
                listingType={listing.type}
              />
              <ReportButton targetType="LISTING" targetId={listing.listingId} />
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
