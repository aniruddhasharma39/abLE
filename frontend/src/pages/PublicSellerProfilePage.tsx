import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AuthImage } from '../components/AuthImage';
import { InquiryForm } from '../components/InquiryForm';
import { ReportButton } from '../components/ReportButton';
import { useToast } from '../components/ToastContext';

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
    firstImage?: { url: string; altText: string } | null;
  }>;
}

export default function PublicSellerProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadedEmbeds, setLoadedEmbeds] = useState<Record<string, boolean>>({});
  const [expandedListings, setExpandedListings] = useState<Record<string, boolean>>({});
  const [contactInfo, setContactInfo] = useState<{ phone: string | null; email: string | null; whatsapp: string | null } | null>(null);
  const [contactError, setContactError] = useState('');
  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const inquiryTriggerRef = useRef<HTMLButtonElement>(null);
  const sheetPanelRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!inquiryModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    const triggerEl = inquiryTriggerRef.current;
    document.body.style.overflow = 'hidden';

    const panel = sheetPanelRef.current;
    const focusableSelector =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusables = panel ? [...panel.querySelectorAll<HTMLElement>(focusableSelector)] : [];
    focusables[0]?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInquiryModalOpen(false);
        return;
      }
      if (e.key === 'Tab' && panel) {
        const items = [...panel.querySelectorAll<HTMLElement>(focusableSelector)].filter(
          (el) => el.offsetParent !== null,
        );
        if (items.length === 0) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      triggerEl?.focus();
    };
  }, [inquiryModalOpen]);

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
      showToast('Contact details revealed.');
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
  const isLoggedIn = Boolean(typeof window !== 'undefined' && window.localStorage.getItem('divyang_token'));

  if (profile.isLimitedCard) {
    return (
      <section aria-labelledby="public-seller-heading">
        <Link to="/search" className="chip" style={{ marginBottom: '12px' }}>
          ← {t('nav.discover')}
        </Link>
        <div className="card">
          {profile.verified && <span className="ver">{t('publicProfile.verifiedBadge')}</span>}
          <span className="live" data-status={profile.availabilityStatus}>
            {availText}
          </span>
          <h1 id="public-seller-heading" style={{ fontSize: 'clamp(1.8rem, 4vw, 2.6rem)' }}>
            {profile.displayName}
          </h1>
          <p>{profile.headline}</p>
          <p className="m">{profile.city}, {profile.state}</p>
          {profile.firstImage && (
            <AuthImage src={profile.firstImage.url} alt={profile.firstImage.altText} loading="lazy" style={{ width: '100%', maxWidth: '320px', aspectRatio: '1', objectFit: 'cover', borderRadius: '18px' }} />
          )}
          <div className="status-banner" role="status" style={{ marginTop: '12px' }}>
            <p>{t('publicProfile.limitedNotice')}</p>
            <Link to="/login" className="btn" style={{ marginTop: '8px' }}>
              {t('publicProfile.loginToView')}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="public-seller-heading">
      <Link to="/search" className="chip" style={{ marginBottom: '12px' }}>
        ← {t('nav.discover')}
      </Link>

      <div className="pf pf-profile">
        <div className="pf-intro">
          {profile.coverImage && (
            <AuthImage
              src={profile.coverImage.url}
              alt={profile.coverImage.altText || `${profile.displayName} cover banner`}
              className="pf-cover"
            />
          )}
          <div className="row" style={{ alignItems: 'center', gap: '18px' }}>
            {profile.photo ? (
              <AuthImage src={profile.photo.url} alt={profile.photo.altText} className="av" loading="lazy" />
            ) : (
              <div className="av" style={{ background: 'linear-gradient(160deg, #9fd8e6, #c9b8f5)' }}>
                {profile.displayName.charAt(0)}
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              {profile.verified && <span className="ver">{t('publicProfile.verifiedBadge')}</span>}
              <h1 id="public-seller-heading" style={{ fontSize: 'clamp(1.8rem, 4vw, 2.6rem)', marginTop: '4px' }}>
                {profile.displayName}
              </h1>
            </div>
          </div>

          <div>
            <p><strong>{profile.headline}</strong></p>
            <p className="m" style={{ marginTop: '4px' }}>
              {profile.city}, {profile.state}
              {typeof profile.yearsExperience === 'number' &&
                ` · ${t('publicProfile.yearsExp', { years: profile.yearsExperience })}`}
            </p>
            {profile.managedByDisclosure && (
              <p className="m">
                <em>
                  {t('publicProfile.managedByBadge', {
                    name: profile.managedByDisclosure.managerName ?? '',
                    relation: profile.managedByDisclosure.managerRelation ?? '',
                  })}
                </em>
              </p>
            )}
            {profile.specializationTags && profile.specializationTags.length > 0 && (
              <ul className="tags">
                {profile.specializationTags.map((tag) => (
                  <li key={tag}>{tag}</li>
                ))}
              </ul>
            )}
            {profile.bio && <p className="m">{profile.bio}</p>}
          </div>
        </div>

        {/* Integrated right panel inside main header band on >=720px; flows directly below bio on mobile */}
        <aside className="side" aria-labelledby="contact-heading">
          <span className="live" data-status={profile.availabilityStatus}>
            {availText}
          </span>
          <h2 id="contact-heading" style={{ margin: '10px 0 8px' }}>
            {t('publicProfile.contactHeading')}
          </h2>
          {isLoggedIn ? (
            <button
              ref={inquiryTriggerRef}
              type="button"
              className="btn"
              style={{ width: '100%' }}
              onClick={() => setInquiryModalOpen(true)}
            >
              {t('inquiries.formHeading')}
            </button>
          ) : (
            <Link to="/login" className="btn" style={{ width: '100%' }}>
              {t('publicProfile.loginToView')}
            </Link>
          )}
          {profile.canViewContact ? (
            <div style={{ marginTop: '10px' }}>
              {!contactInfo ? (
                <button type="button" className="btn sec" style={{ width: '100%' }} onClick={handleRevealContact}>
                  {t('publicProfile.revealContact')}
                </button>
              ) : (
                <div className="contact-info-box">
                  {contactInfo.phone && (
                    <div className="contact-info-row">
                      <span>{t('profile.contactPhone')}</span>
                      <strong>{contactInfo.phone}</strong>
                    </div>
                  )}
                  {contactInfo.email && (
                    <div className="contact-info-row">
                      <span>{t('profile.contactEmail')}</span>
                      <strong className="contact-break">{contactInfo.email}</strong>
                    </div>
                  )}
                  {contactInfo.whatsapp && (
                    <div className="contact-info-row">
                      <span>{t('profile.contactWhatsapp')}</span>
                      <strong>{contactInfo.whatsapp}</strong>
                    </div>
                  )}
                </div>
              )}
              {contactError && <p role="alert" className="field-error">{contactError}</p>}
            </div>
          ) : (
            <p className="m">{t('publicProfile.contactGatedNote')}</p>
          )}
          <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid var(--line)' }}>
            <ReportButton targetType="PROFILE" targetId={profile.sellerId} />
          </div>
        </aside>

        <div className="pf-details">
          {profile.gallery && profile.gallery.length > 0 && (
            <section aria-labelledby="gallery-heading">
              <h2 id="gallery-heading">{t('publicProfile.galleryHeading')}</h2>
              <div className="gal">
                {profile.gallery.map((img) => (
                  <AuthImage key={img.mediaId} src={img.url} alt={img.altText} loading="lazy" />
                ))}
              </div>
            </section>
          )}

          {profile.listings && profile.listings.length > 0 && (
            <section aria-labelledby="seller-listings-sec">
              <h2 id="seller-listings-sec">{t('publicProfile.listingsHeading')}</h2>
              {profile.listings.map((lst) => {
                const open = Boolean(expandedListings[lst.listingId]);
                return (
                  <div key={lst.listingId} className="it">
                    <button
                      type="button"
                      className="it-row"
                      aria-expanded={open}
                      onClick={() => setExpandedListings((p) => ({ ...p, [lst.listingId]: !open }))}
                    >
                      {lst.firstImage && (
                        <AuthImage
                          src={lst.firstImage.url}
                          alt={lst.firstImage.altText || lst.title}
                          className="it-thumb"
                        />
                      )}
                      <span className="it-title">
                        <strong>{lst.title}</strong>
                        <br />
                        <small className="m">{lst.type} · {lst.city}, {lst.state}</small>
                      </span>
                      <span className="p">{lst.priceLabel}</span>
                    </button>
                    {open && (
                      <div style={{ paddingBottom: '16px' }}>
                        <Link to={`/l/${lst.listingId}`} className="chip">
                          {t('catalogue.viewListing')}
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {profile.embeds && profile.embeds.length > 0 && (
            <section aria-labelledby="embeds-heading">
              <h2 id="embeds-heading">{t('publicProfile.embedsHeading')}</h2>
              <div className="card-grid">
                {profile.embeds.map((em) => (
                  <article key={em.embedId} className="card">
                    <h3>{em.title}</h3>
                    {em.description && <p className="m">{em.description}</p>}
                    {em.status === 'MEDIA_UNAVAILABLE' ? (
                      <p role="status">{t('publicProfile.mediaUnavailable')}</p>
                    ) : loadedEmbeds[em.embedId] ? (
                      <iframe
                        src={em.embedUrl}
                        title={em.title}
                        loading="lazy"
                        sandbox="allow-scripts allow-same-origin allow-presentation"
                        style={{ width: '100%', minHeight: '220px', border: 0, borderRadius: '14px' }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="btn o"
                        onClick={() => setLoadedEmbeds((prev) => ({ ...prev, [em.embedId]: true }))}
                      >
                        {t('publicProfile.loadAndPlay')}
                      </button>
                    )}
                    {em.transcriptUrl && (
                      <a href={em.transcriptUrl} target="_blank" rel="noopener noreferrer">
                        {t('publicProfile.transcriptLink')}
                      </a>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {inquiryModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="admin-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={t('inquiries.formHeading')}
            onClick={(e) => {
              if (e.target === e.currentTarget) setInquiryModalOpen(false);
            }}
          >
            <div className="admin-modal inquiry-modal-panel" ref={sheetPanelRef}>
              <div className="admin-modal-head">
                <h2>{t('inquiries.formHeading')}</h2>
                <button
                  type="button"
                  className="ib"
                  aria-label={t('mod.cancel')}
                  onClick={() => setInquiryModalOpen(false)}
                >
                  ✕
                </button>
              </div>
              <InquiryForm
                embedded
                hideHeading
                sellerId={profile.sellerId}
                onSubmitted={() => {
                  setInquiryModalOpen(false);
                  showToast(t('inquiries.submittedSuccess'));
                }}
              />
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
