import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch, notifyActivityUpdated } from '../api/client';
import { AuthImage } from '../components/AuthImage';
import { useToast } from '../components/ToastContext';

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

export default function SellerProfileEditorPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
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
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaFeedback, setMediaFeedback] = useState('');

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
        const msg = res.message ?? t('profile.moderationNotice');
        setStatusMsg(msg);
        if (!isAutosave) showToast(msg);
      } else {
        setStatusMsg(t('profile.autosaved'));
        if (!isAutosave) {
          showToast(t('profile.autosaved'));
          notifyActivityUpdated();
        }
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
      showToast,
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
      const msg = err instanceof Error ? err.message : 'Save failed';
      setErrorMsg(msg);
      showToast(msg);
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
      setStatusMsg(t('profile.slugSaved'));
      showToast(t('profile.slugSaved'));
      notifyActivityUpdated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Slug update failed';
      setErrorMsg(msg);
      showToast(msg);
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  const uploadMediaFile = useCallback(
    async (file: File) => {
      if (!token) return;
      setErrorMsg('');
      setMediaFeedback('');
      setUploadingMedia(true);
      try {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = String(reader.result ?? '');
            resolve(dataUrl.includes(',') ? dataUrl.split(',')[1]! : dataUrl);
          };
          reader.onerror = () => reject(new Error('Could not read file.'));
          reader.readAsDataURL(file);
        });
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
        setMedia((prev) => {
          if (uploadKind === 'COVER' || uploadKind === 'PHOTO') {
            return [...prev.filter((m) => m.kind !== uploadKind), created];
          }
          return [...prev, created];
        });
        setAltDrafts((prev) => ({ ...prev, [created.mediaId]: created.altText }));
        setUploadAlt('');
        setPendingUploadFile(null);
        if (mediaInputRef.current) mediaInputRef.current.value = '';
        setMediaFeedback(t('profile.imageSaved'));
        setStatusMsg(t('profile.imageSaved'));
        showToast(t('profile.imageSaved'));
        notifyActivityUpdated();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Image upload failed';
        setErrorMsg(msg);
        setMediaFeedback(msg);
        showToast(msg);
        setTimeout(() => errorSummaryRef.current?.focus(), 0);
      } finally {
        setUploadingMedia(false);
      }
    },
    [token, uploadKind, uploadAlt, t, showToast],
  );

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setPendingUploadFile(file);
    void uploadMediaFile(file);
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
      setStatusMsg(t('profile.altSaved'));
      showToast(t('profile.altSaved'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update alt text';
      setErrorMsg(msg);
      showToast(msg);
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
    try {
      await apiFetch(`/seller/media/images/${mediaId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setMedia((prev) => prev.filter((m) => m.mediaId !== mediaId));
      setStatusMsg(t('profile.mediaRemoved'));
      showToast(t('profile.mediaRemoved'));
      notifyActivityUpdated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to remove media';
      setErrorMsg(msg);
      showToast(msg);
    }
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
      const msg = created.warning ?? t('profile.embedAdded');
      setStatusMsg(msg);
      showToast(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add media link';
      setErrorMsg(msg);
      showToast(msg);
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  const handleDeleteEmbed = async (embedId: string) => {
    if (!token) return;
    try {
      await apiFetch(`/seller/media/embeds/${embedId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setEmbeds((prev) => prev.filter((e) => e.embedId !== embedId));
      setStatusMsg(t('profile.embedRemoved'));
      showToast(t('profile.embedRemoved'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to remove link';
      setErrorMsg(msg);
      showToast(msg);
    }
  };

  const handleSaveAll = async () => {
    if (!token) return;
    setErrorMsg('');
    try {
      if (pendingUploadFile) {
        await uploadMediaFile(pendingUploadFile);
      }
      for (const m of media) {
        const draft = (altDrafts[m.mediaId] ?? '').trim();
        if (draft && draft !== m.altText) {
          await apiFetch(`/seller/media/images/${m.mediaId}`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify({ altText: draft }),
          });
        }
      }
      await saveProfilePayload(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setErrorMsg(msg);
      showToast(msg);
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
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
      setStatusMsg(t('profile.publishedSuccess'));
      showToast(t('profile.publishedSuccess'));
      notifyActivityUpdated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Publish failed';
      setErrorMsg(msg);
      showToast(msg);
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  if (loading) {
    return <p>{t('app.loading')}</p>;
  }

  const galleryItems = media.filter((m) => m.kind === 'GALLERY');
  const otherMedia = media.filter((m) => m.kind !== 'GALLERY');

  return (
    <section aria-labelledby="profile-editor-heading" className={embedded ? undefined : 'account-shell'}>
      {embedded ? (
        <h2 id="profile-editor-heading" style={{ marginTop: '4px', marginBottom: 0 }}>
          {t('profile.editorHeading')}
        </h2>
      ) : (
        <div className="admin-page-head" style={{ marginBottom: 0 }}>
          <h1 id="profile-editor-heading" className="admin-page-title">
            <span>{t('profile.editorHeading')}</span>
            <span className={`status-pill ${verificationState === 'APPROVED' ? 'success' : 'neutral'}`}>
              {t('onboarding.statusLabel')}: {verificationState}
            </span>
          </h1>
          {publishedAt && slug && (
            <Link to={`/s/${slug}`} className="btn sec">
              {t('profile.viewPublicProfile')}
            </Link>
          )}
        </div>
      )}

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

      <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div className="account-details-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{t('profile.basicSection')}</h2>
            <span className={`status-pill ${verificationState === 'APPROVED' ? 'success' : 'neutral'}`}>
              {t('onboarding.statusLabel')}: {verificationState}
            </span>
          </div>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="prof-name">{t('onboarding.displayName')}</label>
              <input id="prof-name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} />
            </div>
            <div className="field">
              <label htmlFor="prof-headline">{t('profile.headline')}</label>
              <input id="prof-headline" type="text" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={120} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="prof-bio">{t('profile.bio')}</label>
            <textarea id="prof-bio" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={2000} />
          </div>
          <div className="field">
            <label htmlFor="prof-tags">{t('profile.tags')}</label>
            <input id="prof-tags" type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />
          </div>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="prof-city">{t('profile.city')}</label>
              <input id="prof-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="prof-state">{t('profile.state')}</label>
              <input id="prof-state" type="text" value={state} onChange={(e) => setState(e.target.value)} />
            </div>
          </div>
          <div className="form-grid-2">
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
          </div>
        </div>

        <div className="account-details-card">
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{t('profile.contactSection')}</h2>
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
          </div>
          <div className="info-callout">
            <p style={{ margin: 0 }}>{t('profile.contactVisibilityHelp')}</p>
            <p style={{ margin: '4px 0 0' }}>{t('inquiries.publicToGatedPolicy')}</p>
          </div>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="prof-phone">{t('profile.contactPhone')}</label>
              <input id="prof-phone" type="tel" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="prof-wa">{t('profile.contactWhatsapp')}</label>
              <input id="prof-wa" type="tel" value={contactWhatsapp} onChange={(e) => setContactWhatsapp(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="prof-email">{t('profile.contactEmail')}</label>
            <input id="prof-email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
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
          <div className="account-details-footer">
            <button type="submit" className="btn">{t('profile.saveProfile')}</button>
          </div>
        </div>
      </form>

      <div className="account-details-card">
        <div className="account-details-head">
          <h2>{t('profile.slugSection')}</h2>
          <p>{t('profile.slugNote')}</p>
        </div>
        <div className="field">
          <label htmlFor="prof-slug">{t('profile.slugLabel')}</label>
          <div className="slug-input-group">
            <span className="slug-prefix" aria-hidden="true">/s/</span>
            <input id="prof-slug" type="text" value={slug} onChange={(e) => setSlug(e.target.value)} />
          </div>
        </div>
        <div className="account-details-footer">
          <button type="button" className="btn sec" onClick={handleSaveSlug}>
            {t('profile.saveSlug')}
          </button>
        </div>
      </div>

      <div className="account-details-card">
        <div className="account-details-head">
          <h2>{t('profile.mediaSection')}</h2>
          <p>Upload a cover banner, profile photo, or gallery images with accessible alt text.</p>
        </div>
        <div className="form-grid-2">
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
        </div>
        <div className="upload-dropzone">
          <label htmlFor="media-file" style={{ fontSize: '0.86rem', fontWeight: 600 }}>
            {t('profile.chooseImage')}
          </label>
          <input
            ref={mediaInputRef}
            id="media-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleImageUpload}
            disabled={uploadingMedia}
          />
        </div>
        <div className="account-details-footer">
          <button
            type="button"
            className="btn"
            disabled={uploadingMedia}
            onClick={() => {
              if (pendingUploadFile) {
                void uploadMediaFile(pendingUploadFile);
              } else {
                setMediaFeedback(t('profile.chooseFileFirst'));
                showToast(t('profile.chooseFileFirst'));
              }
            }}
          >
            {uploadingMedia ? t('profile.uploadingImage') : t('profile.uploadImageButton')}
          </button>
        </div>
        {mediaFeedback && (
          <p className="m" style={{ margin: 0 }}>{mediaFeedback}</p>
        )}

        {(otherMedia.length > 0 || galleryItems.length > 0) && (
          <div className="form-grid-2" style={{ marginTop: '4px' }}>
            {otherMedia.map((m) => (
              <div key={m.mediaId} className="auth-inset-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="status-pill neutral">{m.kind}</span>
                </div>
                <AuthImage src={m.url} alt={m.altText || m.suggestedAltText} className="portfolio-thumb" />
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
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn sec"
                    style={{ minHeight: '36px', padding: '6px 10px', fontSize: '0.82rem' }}
                    onClick={() => setAltDrafts((prev) => ({ ...prev, [m.mediaId]: m.suggestedAltText }))}
                  >
                    {t('profile.useSuggestion')}
                  </button>
                  <button
                    type="button"
                    className="btn sec"
                    style={{ minHeight: '36px', padding: '6px 10px', fontSize: '0.82rem' }}
                    onClick={() => handleSaveAlt(m.mediaId)}
                  >
                    {t('profile.saveAltText')}
                  </button>
                  <button
                    type="button"
                    className="btn-danger-outline"
                    style={{ minHeight: '36px', padding: '6px 10px', fontSize: '0.82rem' }}
                    onClick={() => handleDeleteMedia(m.mediaId)}
                  >
                    {t('profile.removeItem')}
                  </button>
                </div>
              </div>
            ))}

            {galleryItems.map((m, idx) => (
              <div key={m.mediaId} className="auth-inset-box">
                <span className="status-pill info">GALLERY</span>
                <AuthImage src={m.url} alt={m.altText || m.suggestedAltText} className="portfolio-thumb" />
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
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn sec"
                    style={{ minHeight: '36px', padding: '6px 10px', fontSize: '0.82rem' }}
                    onClick={() => setAltDrafts((prev) => ({ ...prev, [m.mediaId]: m.suggestedAltText }))}
                  >
                    {t('profile.useSuggestion')}
                  </button>
                  <button
                    type="button"
                    className="btn sec"
                    style={{ minHeight: '36px', padding: '6px 10px', fontSize: '0.82rem' }}
                    onClick={() => handleSaveAlt(m.mediaId)}
                  >
                    {t('profile.saveAltText')}
                  </button>
                  <button
                    type="button"
                    className="btn sec"
                    style={{ minHeight: '36px', padding: '6px 10px', fontSize: '0.82rem' }}
                    disabled={idx === 0}
                    onClick={() => handleMoveGallery(idx, -1)}
                  >
                    {t('profile.moveUp')}
                  </button>
                  <button
                    type="button"
                    className="btn sec"
                    style={{ minHeight: '36px', padding: '6px 10px', fontSize: '0.82rem' }}
                    disabled={idx === galleryItems.length - 1}
                    onClick={() => handleMoveGallery(idx, 1)}
                  >
                    {t('profile.moveDown')}
                  </button>
                  <button
                    type="button"
                    className="btn-danger-outline"
                    style={{ minHeight: '36px', padding: '6px 10px', fontSize: '0.82rem' }}
                    onClick={() => handleDeleteMedia(m.mediaId)}
                  >
                    {t('profile.removeItem')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="account-details-card">
        <div className="account-details-head">
          <h2>{t('profile.embedsSection')}</h2>
          <p>Link YouTube, Vimeo, SoundCloud, or Instagram showcases of your work.</p>
        </div>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="embed-url">{t('profile.embedUrl')}</label>
            <input id="embed-url" type="url" placeholder="https://..." value={embedUrl} onChange={(e) => setEmbedUrl(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="embed-title">{t('profile.embedTitle')}</label>
            <input id="embed-title" type="text" value={embedTitle} onChange={(e) => setEmbedTitle(e.target.value)} maxLength={160} />
          </div>
        </div>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="embed-transcript">{t('profile.embedTranscript')}</label>
            <input id="embed-transcript" type="url" placeholder="https://..." value={embedTranscript} onChange={(e) => setEmbedTranscript(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="embed-desc">{t('profile.embedDescription')}</label>
            <input id="embed-desc" type="text" value={embedDescription} onChange={(e) => setEmbedDescription(e.target.value)} maxLength={500} />
          </div>
        </div>
        <div className="account-details-footer">
          <button type="button" className="btn sec" onClick={handleAddEmbed}>
            + {t('profile.addEmbed')}
          </button>
        </div>

        {embeds.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {embeds.map((em) => (
              <div key={em.embedId} className="auth-inset-box" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ display: 'block', fontSize: '0.94rem' }}>{em.title}</strong>
                  <span style={{ fontSize: '0.82rem', color: 'var(--mute)', wordBreak: 'break-all' }}>
                    {em.host} · {em.originalUrl}
                  </span>
                  {em.warning && <p role="status" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>{em.warning}</p>}
                </div>
                <button
                  type="button"
                  className="btn-danger-outline"
                  style={{ minHeight: '36px', padding: '6px 12px', fontSize: '0.82rem' }}
                  onClick={() => handleDeleteEmbed(em.embedId)}
                >
                  {t('profile.removeItem')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="account-details-card" style={{ padding: '18px 24px', flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '10px' }}>
        <button type="button" className="btn sec" onClick={handleSaveAll}>
          {t('profile.saveAllButton')}
        </button>
        <button type="button" className="btn" onClick={handlePublish}>
          {t('profile.publishButton')}
        </button>
      </div>
    </section>
  );
}
