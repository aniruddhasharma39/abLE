import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { InquiryForm } from '../components/InquiryForm';
import { ReportButton } from '../components/ReportButton';

interface PublicProfileData {
  isLimitedCard: boolean;
  loginPromptRequired?: boolean;
  sellerId: string;
  slug: string;
  displayName: string;
  headline: string;
  bio?: string;
  specializationTags?: string[];
  city: string;
  state: string;
  yearsExperience?: number | null;
  availabilityStatus: 'AVAILABLE' | 'LIMITED' | 'NOT_TAKING_ORDERS';
  verified: boolean;
  firstImage?: { url: string; altText: string } | null;
  coverImage?: { url: string; altText: string } | null;
  photo?: { url: string; altText: string } | null;
  gallery?: Array<{ mediaId: string; url: string; altText: string }>;
  embeds?: Array<{
    embedId: string;
    host: string;
    embedUrl: string;
    title: string;
    transcriptUrl: string | null;
    description: string | null;
    status: string;
  }>;
  contactVisibility?: 'PUBLIC_TO_LOGGED_IN' | 'GATED';
  canViewContact?: boolean;
  managedByDisclosure?: { managerName: string | null; managerRelation: string | null } | null;
  listings?: Array<{
    listingId: string;
    type: 'PRODUCT' | 'SERVICE';
    title: string;
    priceMode: string;
    priceLabel: string;
    city: string;
    state: string;
  }>;
}

const AVAILABILITY_SYMBOL: Record<'AVAILABLE' | 'LIMITED' | 'NOT_TAKING_ORDERS', string> = {
  AVAILABLE: '●',
  LIMITED: '◐',
  NOT_TAKING_ORDERS: '■',
};

export default function PublicSellerProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadedEmbeds, setLoadedEmbeds] = useState<Record<string, boolean>>({});
  const [contactInfo, setContactInfo] = useState<{ phone: string | null; email: string | null; whatsapp: string | null } | null>(null);
  const [contactError, setContactError] = useState('');

  useEffect(() => {
    if (!slug) return;
    setNotFound(false);
    const token = window.localStorage.getItem('divyang_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    void apiFetch<PublicProfileData>(`/s/${encodeURIComponent(slug)}`, { headers })
      .then((res) => {
        setProfile(res);
        if (res.slug && res.slug !== slug) {
          navigate(`/s/${res.slug}`, { replace: true });
        }
      })
      .catch(() => setNotFound(true));
  }, [slug, navigate]);

  const handleRevealContact = async () => {
    if (!slug) return;
    setContactError('');
    const token = window.localStorage.getItem('divyang_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      const res = await apiFetch<{ phone: string | null; email: string | null; whatsapp: string | null }>(
        `/s/${encodeURIComponent(slug)}/contact`,
        { headers },
      );
      setContactInfo(res);
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Unable to load contact details.');
    }
  };

  if (notFound) {
    return (
      <section aria-labelledby="not-found-heading">
        <h1 id="not-found-heading">{t('publicProfile.notFoundHeading')}</h1>
        <p>{t('publicProfile.notFoundBody')}</p>
        <Link to="/">{t('rbac.returnHome')}</Link>
      </section>
    );
  }

  if (!profile) {
    return <p>{t('app.loading')}</p>;
  }

  const availText = t(`profile.avail_${profile.availabilityStatus}`);
  const availIcon = AVAILABILITY_SYMBOL[profile.availabilityStatus] ?? '●';

  if (profile.isLimitedCard) {
    return (
      <section aria-labelledby="public-seller-heading">
        <div className="card">
          <div className="badge-row">
            {profile.verified && <span className="hero-badge">{t('publicProfile.verifiedBadge')}</span>}
            <span className="status-pill">
              <span aria-hidden="true">{availIcon}</span> {availText}
            </span>
          </div>
          <h1 id="public-seller-heading">{profile.displayName}</h1>
          <p>{profile.headline}</p>
          <p>{profile.city}, {profile.state}</p>
          {profile.firstImage && (
            <img src={profile.firstImage.url} alt={profile.firstImage.altText} className="portfolio-thumb" />
          )}
          <div className="status-banner" role="status" style={{ marginTop: '16px' }}>
            <p>{t('publicProfile.limitedNotice')}</p>
            <Link to="/login">{t('publicProfile.loginToView')}</Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="public-seller-heading">
      {profile.coverImage && (
        <img src={profile.coverImage.url} alt={profile.coverImage.altText} className="cover-banner" />
      )}
      <div className="card" style={{ marginBottom: '20px' }}>
        {profile.photo && (
          <img src={profile.photo.url} alt={profile.photo.altText} className="avatar-img" />
        )}
        <div className="badge-row">
          {profile.verified && <span className="hero-badge">{t('publicProfile.verifiedBadge')}</span>}
          <span className="status-pill">
            <span aria-hidden="true">{availIcon}</span> {availText}
          </span>
        </div>
        <h1 id="public-seller-heading">{profile.displayName}</h1>
        <p><strong>{profile.headline}</strong></p>
        <p>
          {profile.city}, {profile.state}
          {typeof profile.yearsExperience === 'number' &&
            ` · ${t('publicProfile.yearsExp', { years: profile.yearsExperience })}`}
        </p>
        {profile.managedByDisclosure && (
          <p>
            <em>
              {t('publicProfile.managedByBadge', {
                name: profile.managedByDisclosure.managerName ?? '',
                relation: profile.managedByDisclosure.managerRelation ?? '',
              })}
            </em>
          </p>
        )}
        {profile.specializationTags && profile.specializationTags.length > 0 && (
          <ul className="tag-list">
            {profile.specializationTags.map((tag) => (
              <li key={tag} className="tag-chip">{tag}</li>
            ))}
          </ul>
        )}
        {profile.bio && <p>{profile.bio}</p>}
      </div>

      {profile.gallery && profile.gallery.length > 0 && (
        <section aria-labelledby="gallery-heading" style={{ marginBottom: '24px' }}>
          <h2 id="gallery-heading">{t('publicProfile.galleryHeading')}</h2>
          <div className="card-grid">
            {profile.gallery.map((img) => (
              <figure key={img.mediaId} className="card">
                <img src={img.url} alt={img.altText} className="portfolio-thumb" />
                <figcaption>{img.altText}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {profile.embeds && profile.embeds.length > 0 && (
        <section aria-labelledby="embeds-heading" style={{ marginBottom: '24px' }}>
          <h2 id="embeds-heading">{t('publicProfile.embedsHeading')}</h2>
          <div className="card-grid">
            {profile.embeds.map((em) => (
              <article key={em.embedId} className="card">
                <h3>{em.title}</h3>
                {em.description && <p>{em.description}</p>}
                {em.status === 'MEDIA_UNAVAILABLE' ? (
                  <p role="status">{t('publicProfile.mediaUnavailable')}</p>
                ) : loadedEmbeds[em.embedId] ? (
                  <iframe
                    src={em.embedUrl}
                    title={em.title}
                    loading="lazy"
                    sandbox="allow-scripts allow-same-origin allow-presentation"
                    className="embed-frame"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setLoadedEmbeds((prev) => ({ ...prev, [em.embedId]: true }))}
                  >
                    {t('publicProfile.loadAndPlay')}
                  </button>
                )}
                {em.transcriptUrl && (
                  <p>
                    <a href={em.transcriptUrl} target="_blank" rel="noopener noreferrer">
                      {t('publicProfile.transcriptLink')}
                    </a>
                  </p>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {profile.listings && profile.listings.length > 0 && (
        <section aria-labelledby="seller-listings-sec" style={{ marginBottom: '24px' }}>
          <h2 id="seller-listings-sec">{t('publicProfile.listingsHeading')}</h2>
          <div className="card-grid">
            {profile.listings.map((lst) => (
              <article key={lst.listingId} className="card">
                <h3>{lst.title}</h3>
                <p>{lst.type} · {lst.city}, {lst.state}</p>
                <p><strong>{lst.priceLabel}</strong></p>
                <Link to={`/l/${lst.listingId}`}>{t('catalogue.viewListing')}</Link>
              </article>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="contact-heading" className="card">
        <h2 id="contact-heading">{t('publicProfile.contactHeading')}</h2>
        {profile.canViewContact ? (
          <>
            {!contactInfo ? (
              <button type="button" onClick={handleRevealContact}>
                {t('publicProfile.revealContact')}
              </button>
            ) : (
              <div>
                {contactInfo.phone && <p>{t('profile.contactPhone')}: {contactInfo.phone}</p>}
                {contactInfo.email && <p>{t('profile.contactEmail')}: {contactInfo.email}</p>}
                {contactInfo.whatsapp && <p>{t('profile.contactWhatsapp')}: {contactInfo.whatsapp}</p>}
              </div>
            )}
            {contactError && <p role="alert">{contactError}</p>}
          </>
        ) : (
          <p>{t('publicProfile.contactGatedNote')}</p>
        )}
      </section>

      <InquiryForm sellerId={profile.sellerId} />
      <ReportButton targetType="PROFILE" targetId={profile.sellerId} />
    </section>
  );
}
