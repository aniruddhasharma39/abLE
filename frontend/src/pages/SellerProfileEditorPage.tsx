import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

interface MediaItem {
  mediaId: string;
  kind: 'COVER' | 'PHOTO' | 'GALLERY';
  url: string;
  mimeType: string;
  altText: string;
  suggestedAltText: string;
  sortOrder: number;
  status: string;
}

interface EmbedItem {
  embedId: string;
  host: string;
  originalUrl: string;
  embedUrl: string;
  title: string;
  transcriptUrl: string;
  description: string;
  status: string;
  warning?: string;
}

interface ProfileResponse {
  profile: {
    sellerId: string;
    displayName: string;
    verificationState: string;
    slug: string | null;
    headline: string;
    bio: string;
    specializationTags: string[];
    city: string;
    state: string;
    yearsExperience: number | null;
    availabilityStatus: 'AVAILABLE' | 'LIMITED' | 'NOT_TAKING_ORDERS';
    contactVisibility: 'PUBLIC_TO_LOGGED_IN' | 'GATED';
    contactPhone: string;
    contactEmail: string;
    contactWhatsapp: string;
    managerDisclosedPublicly: boolean;
    publishedAt: string | null;
  };
  media: MediaItem[];
  embeds: EmbedItem[];
  pendingModeration: { edit_id: string; flag_reasons: string[] } | null;
}

export default function SellerProfileEditorPage() {
  const { t } = useTranslation();
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState('');
  const [verificationState, setVerificationState] = useState('DRAFT');
  const [slug, setSlug] = useState('');
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [yearsExperience, setYearsExperience] = useState('');
  const [availabilityStatus, setAvailabilityStatus] = useState<'AVAILABLE' | 'LIMITED' | 'NOT_TAKING_ORDERS'>('AVAILABLE');
  const [contactVisibility, setContactVisibility] = useState<'PUBLIC_TO_LOGGED_IN' | 'GATED'>('GATED');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactWhatsapp, setContactWhatsapp] = useState('');
  const [managerDisclosedPublicly, setManagerDisclosedPublicly] = useState(false);

  const [media, setMedia] = useState<MediaItem[]>([]);
  const [altDrafts, setAltDrafts] = useState<Record<string, string>>({});
  const [uploadKind, setUploadKind] = useState<'COVER' | 'PHOTO' | 'GALLERY'>('GALLERY');
  const [uploadAlt, setUploadAlt] = useState('');

  const [embeds, setEmbeds] = useState<EmbedItem[]>([]);
  const [embedUrl, setEmbedUrl] = useState('');
  const [embedTitle, setEmbedTitle] = useState('');
  const [embedTranscript, setEmbedTranscript] = useState('');
  const [embedDescription, setEmbedDescription] = useState('');

  const [pendingModeration, setPendingModeration] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  const loadProfile = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch<ProfileResponse>('/seller/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const p = res.profile;
      setDisplayName(p.displayName);
      setVerificationState(p.verificationState);
      setSlug(p.slug ?? '');
      setPublishedAt(p.publishedAt);
      setHeadline(p.headline);
      setBio(p.bio);
      setTagsInput(p.specializationTags.join(', '));
      setCity(p.city);
      setState(p.state);
      setYearsExperience(p.yearsExperience !== null ? String(p.yearsExperience) : '');
      setAvailabilityStatus(p.availabilityStatus);
      setContactVisibility(p.contactVisibility);
      setContactPhone(p.contactPhone);
      setContactEmail(p.contactEmail);
      setContactWhatsapp(p.contactWhatsapp);
      setManagerDisclosedPublicly(p.managerDisclosedPublicly);
      setMedia(res.media);
      const nextAlts: Record<string, string> = {};
      for (const m of res.media) nextAlts[m.mediaId] = m.altText;
      setAltDrafts(nextAlts);
      setEmbeds(res.embeds);
      setPendingModeration(Boolean(res.pendingModeration));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const saveProfilePayload = useCallback(
    async (isAutosave = false) => {
      if (!token) return;
      const tags = tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5);
      const yearsNum = yearsExperience.trim() === '' ? null : Number(yearsExperience);
      const res = await apiFetch<{ saved?: boolean; pendingModeration?: boolean; message?: string }>(
        '/seller/profile',
        {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            displayName: displayName || undefined,
            headline,
            bio,
            specializationTags: tags,
            city: city || undefined,
            state: state || undefined,
            yearsExperience: Number.isFinite(yearsNum) ? yearsNum : null,
            availabilityStatus,
            contactVisibility,
            contactPhone: contactPhone || null,
            contactEmail: contactEmail || null,
            contactWhatsapp: contactWhatsapp || null,
            managerDisclosedPublicly,
          }),
        },
      );
      if (res.pendingModeration) {
        setPendingModeration(true);
        setStatusMsg(res.message ?? t('profile.moderationNotice'));
      } else {
        setStatusMsg(isAutosave ? t('profile.autosaved') : t('profile.autosaved'));
      }
    },
    [
      token,
      tagsInput,
      yearsExperience,
      displayName,
      headline,
      bio,
      city,
      state,
      availabilityStatus,
      contactVisibility,
      contactPhone,
      contactEmail,
      contactWhatsapp,
      managerDisclosedPublicly,
      t,
    ],
  );

  // 30-second autosave (Prompt P3)
  useEffect(() => {
    if (loading || !token) return;
    const timer = window.setInterval(() => {
      void saveProfilePayload(true).catch(() => {});
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [loading, token, saveProfilePayload]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await saveProfilePayload(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed');
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  const handleSaveSlug = async () => {
    if (!token) return;
    setErrorMsg('');
    try {
      const res = await apiFetch<{ slug: string }>('/seller/profile/slug', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ slug }),
      });
      setSlug(res.slug);
      setStatusMsg(t('profile.autosaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Slug update failed');
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result ?? '');
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1]! : dataUrl;
        const created = await apiFetch<MediaItem>('/seller/media/images', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            kind: uploadKind,
            fileName: file.name,
            altText: uploadAlt.trim() || undefined,
            fileBase64: base64,
          }),
        });
        setMedia((prev) => [...prev, created]);
        setAltDrafts((prev) => ({ ...prev, [created.mediaId]: created.altText }));
        setUploadAlt('');
        e.target.value = '';
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Image upload failed');
        setTimeout(() => errorSummaryRef.current?.focus(), 0);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAlt = async (mediaId: string) => {
    if (!token) return;
    setErrorMsg('');
    const altText = altDrafts[mediaId] ?? '';
    try {
      await apiFetch(`/seller/media/images/${mediaId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ altText }),
      });
      setMedia((prev) => prev.map((m) => (m.mediaId === mediaId ? { ...m, altText } : m)));
      setStatusMsg(t('profile.autosaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update alt text');
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  const handleMoveGallery = async (index: number, direction: -1 | 1) => {
    if (!token) return;
    const gallery = media.filter((m) => m.kind === 'GALLERY');
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= gallery.length) return;
    const reordered = [...gallery];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(targetIdx, 0, moved);

    const others = media.filter((m) => m.kind !== 'GALLERY');
    setMedia([...others, ...reordered]);
    setAnnouncement(
      t('profile.reorderedAnnouncement', {
        title: moved.altText || moved.suggestedAltText || 'Image',
        pos: targetIdx + 1,
        total: reordered.length,
      }),
    );

    await apiFetch('/seller/media/images/reorder', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ orderedIds: reordered.map((m) => m.mediaId) }),
    }).catch(() => {});
  };

  const handleDeleteMedia = async (mediaId: string) => {
    if (!token) return;
    await apiFetch(`/seller/media/images/${mediaId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    setMedia((prev) => prev.filter((m) => m.mediaId !== mediaId));
  };

  const handleAddEmbed = async () => {
    if (!token) return;
    setErrorMsg('');
    try {
      const created = await apiFetch<EmbedItem>('/seller/media/embeds', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          url: embedUrl,
          title: embedTitle,
          transcriptUrl: embedTranscript || undefined,
          description: embedDescription || undefined,
        }),
      });
      setEmbeds((prev) => [...prev, created]);
      setEmbedUrl('');
      setEmbedTitle('');
      setEmbedTranscript('');
      setEmbedDescription('');
      if (created.warning) setStatusMsg(created.warning);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add media link');
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  const handleDeleteEmbed = async (embedId: string) => {
    if (!token) return;
    await apiFetch(`/seller/media/embeds/${embedId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    setEmbeds((prev) => prev.filter((e) => e.embedId !== embedId));
  };

  const handlePublish = async () => {
    if (!token) return;
    setErrorMsg('');
    try {
      await saveProfilePayload(false);
      const res = await apiFetch<{ published: boolean; slug: string }>('/seller/profile/publish', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setSlug(res.slug);
      setPublishedAt(new Date().toISOString());
      setStatusMsg(t('profile.autosaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Publish failed');
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  if (loading) {
    return <p>{t('app.loading')}</p>;
  }

  const galleryItems = media.filter((m) => m.kind === 'GALLERY');
  const otherMedia = media.filter((m) => m.kind !== 'GALLERY');

  return (
    <section aria-labelledby="profile-editor-heading">
      <h1 id="profile-editor-heading">{t('profile.editorHeading')}</h1>
      <p>
        <strong>{t('onboarding.statusLabel')}:</strong> {verificationState}
        {publishedAt && slug && (
          <>
            {' · '}
            <Link to={`/s/${slug}`}>{t('profile.viewPublicProfile')}</Link>
          </>
        )}
      </p>

      {pendingModeration && (
        <div className="status-banner" role="status">
          {t('profile.moderationNotice')}
        </div>
      )}
      {errorMsg && (
        <div ref={errorSummaryRef} tabIndex={-1} className="error-summary" role="alert">
          <p>{errorMsg}</p>
        </div>
      )}
      {statusMsg && (
        <div className="status-banner" role="status">
          {statusMsg}
        </div>
      )}
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <form className="form-card" onSubmit={handleSaveProfile}>
        <h2>{t('profile.basicSection')}</h2>
        <div className="field">
          <label htmlFor="prof-name">{t('onboarding.displayName')}</label>
          <input id="prof-name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} />
        </div>
        <div className="field">
          <label htmlFor="prof-headline">{t('profile.headline')}</label>
          <input id="prof-headline" type="text" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={120} />
        </div>
        <div className="field">
          <label htmlFor="prof-bio">{t('profile.bio')}</label>
          <textarea id="prof-bio" rows={4} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={2000} />
        </div>
        <div className="field">
          <label htmlFor="prof-tags">{t('profile.tags')}</label>
          <input id="prof-tags" type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="prof-city">{t('profile.city')}</label>
          <input id="prof-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="prof-state">{t('profile.state')}</label>
          <input id="prof-state" type="text" value={state} onChange={(e) => setState(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="prof-years">{t('profile.yearsExperience')}</label>
          <input id="prof-years" type="number" min={0} max={70} value={yearsExperience} onChange={(e) => setYearsExperience(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="prof-availability">{t('profile.availability')}</label>
          <select
            id="prof-availability"
            value={availabilityStatus}
            onChange={(e) => setAvailabilityStatus(e.target.value as 'AVAILABLE' | 'LIMITED' | 'NOT_TAKING_ORDERS')}
          >
            <option value="AVAILABLE">{t('profile.avail_AVAILABLE')}</option>
            <option value="LIMITED">{t('profile.avail_LIMITED')}</option>
            <option value="NOT_TAKING_ORDERS">{t('profile.avail_NOT_TAKING_ORDERS')}</option>
          </select>
        </div>

        <h2>{t('profile.contactSection')}</h2>
        <div className="field">
          <label htmlFor="prof-vis">{t('profile.contactVisibility')}</label>
          <select
            id="prof-vis"
            value={contactVisibility}
            onChange={(e) => setContactVisibility(e.target.value as 'PUBLIC_TO_LOGGED_IN' | 'GATED')}
          >
            <option value="GATED">{t('profile.visibilityGated')}</option>
            <option value="PUBLIC_TO_LOGGED_IN">{t('profile.visibilityPublic')}</option>
          </select>
          <small>{t('profile.contactVisibilityHelp')}</small>
          <small>{t('inquiries.publicToGatedPolicy')}</small>
        </div>
        <div className="field">
          <label htmlFor="prof-phone">{t('profile.contactPhone')}</label>
          <input id="prof-phone" type="tel" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="prof-email">{t('profile.contactEmail')}</label>
          <input id="prof-email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="prof-wa">{t('profile.contactWhatsapp')}</label>
          <input id="prof-wa" type="tel" value={contactWhatsapp} onChange={(e) => setContactWhatsapp(e.target.value)} />
        </div>
        <div className="checkbox-field">
          <input
            id="prof-managed-public"
            type="checkbox"
            checked={managerDisclosedPublicly}
            onChange={(e) => setManagerDisclosedPublicly(e.target.checked)}
          />
          <label htmlFor="prof-managed-public">{t('profile.managedDisclosure')}</label>
        </div>

        <button type="submit">{t('profile.saveProfile')}</button>
      </form>

      <div className="form-card" style={{ marginTop: '20px' }}>
        <h2>{t('profile.slugSection')}</h2>
        <p>{t('profile.slugNote')}</p>
        <div className="field">
          <label htmlFor="prof-slug">{t('profile.slugLabel')}</label>
          <input id="prof-slug" type="text" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </div>
        <button type="button" onClick={handleSaveSlug}>
          {t('profile.saveSlug')}
        </button>
      </div>

      <div className="form-card" style={{ marginTop: '20px' }}>
        <h2>{t('profile.mediaSection')}</h2>
        <div className="field">
          <label htmlFor="media-kind">{t('profile.uploadKind')}</label>
          <select id="media-kind" value={uploadKind} onChange={(e) => setUploadKind(e.target.value as 'COVER' | 'PHOTO' | 'GALLERY')}>
            <option value="GALLERY">{t('profile.kindGallery')}</option>
            <option value="COVER">{t('profile.kindCover')}</option>
            <option value="PHOTO">{t('profile.kindPhoto')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="media-upload-alt">{t('profile.altTextLabel')}</label>
          <input id="media-upload-alt" type="text" value={uploadAlt} onChange={(e) => setUploadAlt(e.target.value)} maxLength={250} />
        </div>
        <div className="field">
          <label htmlFor="media-file">{t('profile.chooseImage')}</label>
          <input id="media-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageUpload} />
        </div>

        {otherMedia.map((m) => (
          <div key={m.mediaId} className="card" style={{ marginTop: '12px' }}>
            <p><strong>{m.kind}</strong></p>
            <img src={m.url} alt={m.altText || m.suggestedAltText} className="portfolio-thumb" />
            <div className="field">
              <label htmlFor={`alt-${m.mediaId}`}>{t('profile.altTextLabel')}</label>
              <input
                id={`alt-${m.mediaId}`}
                type="text"
                value={altDrafts[m.mediaId] ?? ''}
                onChange={(e) => setAltDrafts((prev) => ({ ...prev, [m.mediaId]: e.target.value }))}
                maxLength={250}
              />
            </div>
            <div className="nav-links">
              <button
                type="button"
                onClick={() => setAltDrafts((prev) => ({ ...prev, [m.mediaId]: m.suggestedAltText }))}
              >
                {t('profile.useSuggestion')}
              </button>
              <button type="button" onClick={() => handleSaveAlt(m.mediaId)}>
                {t('profile.saveAltText')}
              </button>
              <button type="button" onClick={() => handleDeleteMedia(m.mediaId)}>
                {t('profile.removeItem')}
              </button>
            </div>
          </div>
        ))}

        {galleryItems.map((m, idx) => (
          <div key={m.mediaId} className="card" style={{ marginTop: '12px' }}>
            <img src={m.url} alt={m.altText || m.suggestedAltText} className="portfolio-thumb" />
            <div className="field">
              <label htmlFor={`alt-${m.mediaId}`}>{t('profile.altTextLabel')}</label>
              <input
                id={`alt-${m.mediaId}`}
                type="text"
                value={altDrafts[m.mediaId] ?? ''}
                onChange={(e) => setAltDrafts((prev) => ({ ...prev, [m.mediaId]: e.target.value }))}
                maxLength={250}
              />
            </div>
            <div className="nav-links">
              <button
                type="button"
                onClick={() => setAltDrafts((prev) => ({ ...prev, [m.mediaId]: m.suggestedAltText }))}
              >
                {t('profile.useSuggestion')}
              </button>
              <button type="button" onClick={() => handleSaveAlt(m.mediaId)}>
                {t('profile.saveAltText')}
              </button>
              <button type="button" disabled={idx === 0} onClick={() => handleMoveGallery(idx, -1)}>
                {t('profile.moveUp')}
              </button>
              <button type="button" disabled={idx === galleryItems.length - 1} onClick={() => handleMoveGallery(idx, 1)}>
                {t('profile.moveDown')}
              </button>
              <button type="button" onClick={() => handleDeleteMedia(m.mediaId)}>
                {t('profile.removeItem')}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="form-card" style={{ marginTop: '20px' }}>
        <h2>{t('profile.embedsSection')}</h2>
        <div className="field">
          <label htmlFor="embed-url">{t('profile.embedUrl')}</label>
          <input id="embed-url" type="url" value={embedUrl} onChange={(e) => setEmbedUrl(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="embed-title">{t('profile.embedTitle')}</label>
          <input id="embed-title" type="text" value={embedTitle} onChange={(e) => setEmbedTitle(e.target.value)} maxLength={160} />
        </div>
        <div className="field">
          <label htmlFor="embed-transcript">{t('profile.embedTranscript')}</label>
          <input id="embed-transcript" type="url" value={embedTranscript} onChange={(e) => setEmbedTranscript(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="embed-desc">{t('profile.embedDescription')}</label>
          <input id="embed-desc" type="text" value={embedDescription} onChange={(e) => setEmbedDescription(e.target.value)} maxLength={500} />
        </div>
        <button type="button" onClick={handleAddEmbed}>
          {t('profile.addEmbed')}
        </button>

        {embeds.map((em) => (
          <div key={em.embedId} className="card" style={{ marginTop: '12px' }}>
            <h3>{em.title}</h3>
            <p>{em.host} · {em.originalUrl}</p>
            {em.warning && <p role="status">{em.warning}</p>}
            <button type="button" onClick={() => handleDeleteEmbed(em.embedId)}>
              {t('profile.removeItem')}
            </button>
          </div>
        ))}
      </div>

      <div style={{ marginTop: '20px' }}>
        <button type="button" onClick={handlePublish}>
          {t('profile.publishButton')}
        </button>
      </div>
    </section>
  );
}
