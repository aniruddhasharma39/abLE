import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router';
import { Button } from 'react-aria-components';
import { AVAILABILITY_STATUS, LIMITS, MEDIA_KINDS, USER_ROLES } from '@divyang/shared';
import { ErrorSummary } from '../../components/index.js';
import { catalogueApi, resolveMediaSrc } from './api.js';

function suggestAltText(filename) {
  if (!filename) return '';
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, LIMITS.ALT_TEXT_MAX);
}

export function SellerProfileEditorPage({ session }) {
  const intl = useIntl();
  const [profile, setProfile] = useState(null);
  const [displayName, setDisplayName] = useState('');
  const [slug, setSlug] = useState('');
  const [headline, setHeadline] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [yearsExperience, setYearsExperience] = useState('');
  const [availabilityStatus, setAvailabilityStatus] = useState(AVAILABILITY_STATUS.AVAILABLE);

  const [mediaKind, setMediaKind] = useState(MEDIA_KINDS.PROFILE_GALLERY);
  const [selectedFile, setSelectedFile] = useState(null);
  const [altText, setAltText] = useState('');

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const isSeller = session?.user?.role === USER_ROLES.SELLER;

  useEffect(() => {
    let active = true;
    if (!isSeller || !session?.accessToken) {
      return undefined;
    }
    catalogueApi
      .getMyProfile(session.accessToken)
      .then((res) => {
        if (!active || !res?.profile) return;
        const p = res.profile;
        setProfile(p);
        setDisplayName(p.displayName || '');
        setSlug(p.slug || '');
        setHeadline(p.headline || '');
        setTagsText((p.specializationTags || []).join(', '));
        setBio(p.bio || '');
        setCity(p.city || '');
        setStateName(p.state || '');
        setYearsExperience(
          p.yearsExperience !== null && p.yearsExperience !== undefined
            ? String(p.yearsExperience)
            : '',
        );
        setAvailabilityStatus(p.availabilityStatus || AVAILABILITY_STATUS.AVAILABLE);
      })
      .catch((err) => {
        if (active) setServerError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isSeller, session?.accessToken, reloadTick]);

  if (!isSeller || !session?.accessToken) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="cat.profileEditorHeading" />
        </h1>
        <p className="rounded border border-slate-300 bg-slate-50 p-4 text-slate-800" role="status">
          <FormattedMessage id="cat.sellerRequiredRole" />
        </p>
      </section>
    );
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    setErrors({});
    setServerError('');
    setStatusMessage('');
    setSaving(true);

    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const res = await catalogueApi.updateMyProfile(session.accessToken, {
        displayName: displayName.trim() || undefined,
        slug: slug.trim() || null,
        headline: headline.trim() || null,
        specializationTags: tags,
        bio: bio.trim() || null,
        city: city.trim() || null,
        state: stateName.trim() || null,
        yearsExperience: yearsExperience === '' ? null : Number(yearsExperience),
        availabilityStatus,
      });
      setProfile(res.profile);
      setStatusMessage(intl.formatMessage({ id: 'cat.profileSavedSuccess' }));
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadMedia(event) {
    event.preventDefault();
    setServerError('');
    setStatusMessage('');
    const nextErrors = {};
    if (!selectedFile) {
      nextErrors['media-file'] = intl.formatMessage({ id: 'cat.errImageFileRequired' });
    }
    if (!altText.trim()) {
      nextErrors['media-alt'] = intl.formatMessage({ id: 'cat.errAltTextRequired' });
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSaving(true);
    const formData = new FormData();
    formData.append('kind', mediaKind);
    formData.append('altText', altText.trim());
    formData.append('file', selectedFile);

    try {
      await catalogueApi.uploadMedia(session.accessToken, formData);
      setSelectedFile(null);
      setAltText('');
      setStatusMessage(intl.formatMessage({ id: 'cat.mediaUploadedSuccess' }));
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveMedia(mediaId) {
    setServerError('');
    setStatusMessage('');
    try {
      await catalogueApi.deleteMedia(session.accessToken, mediaId);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    }
  }

  const summaryItems = Object.entries(errors).map(([fieldId, message]) => ({ fieldId, message }));

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="cat.profileEditorHeading" />
        </h1>
        {profile?.sellerId ? (
          <Link
            to={`/sellers/${profile.sellerId}`}
            className="inline-flex min-h-11 items-center rounded border-2 border-slate-900 px-4 py-2 text-sm font-medium text-slate-900"
          >
            <FormattedMessage id="cat.viewPublicProfileLink" />
          </Link>
        ) : null}
      </div>

      {profile ? (
        <div className="rounded border border-slate-300 bg-slate-50 p-4" role="status">
          <p className="font-semibold">
            <FormattedMessage id="cat.publishedStatusLabel" />:{' '}
            <FormattedMessage
              id={profile.published ? 'cat.statusPublished' : 'cat.statusUnpublished'}
            />
          </p>
        </div>
      ) : null}

      <ErrorSummary errors={summaryItems} />
      {serverError ? (
        <div role="alert" className="rounded border-2 border-red-700 bg-red-50 p-3 text-red-900">
          {serverError}
        </div>
      ) : null}
      {statusMessage ? (
        <div
          role="status"
          className="rounded border-2 border-emerald-700 bg-emerald-50 p-3 text-emerald-900"
        >
          {statusMessage}
        </div>
      ) : null}

      <form onSubmit={handleSaveProfile} className="space-y-4 rounded border border-slate-200 p-4">
        <div>
          <label htmlFor="profile-display-name" className="block font-medium">
            <FormattedMessage id="cat.displayNameLabel" />
          </label>
          <input
            id="profile-display-name"
            type="text"
            value={displayName}
            maxLength={LIMITS.DISPLAY_NAME_MAX}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="profile-slug" className="block font-medium">
            <FormattedMessage id="cat.slugLabel" />
          </label>
          <input
            id="profile-slug"
            type="text"
            value={slug}
            maxLength={80}
            onChange={(e) => setSlug(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="profile-headline" className="block font-medium">
            <FormattedMessage id="cat.headlineLabel" />
          </label>
          <input
            id="profile-headline"
            type="text"
            value={headline}
            maxLength={LIMITS.HEADLINE_MAX}
            onChange={(e) => setHeadline(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="profile-tags" className="block font-medium">
            <FormattedMessage id="cat.specializationTagsLabel" />
          </label>
          <input
            id="profile-tags"
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="profile-bio" className="block font-medium">
            <FormattedMessage id="cat.bioLabel" />
          </label>
          <textarea
            id="profile-bio"
            rows={4}
            value={bio}
            maxLength={LIMITS.BIO_MAX}
            onChange={(e) => setBio(e.target.value)}
            className="mt-1 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="profile-city" className="block font-medium">
              <FormattedMessage id="cat.cityLabel" />
            </label>
            <input
              id="profile-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="profile-state" className="block font-medium">
              <FormattedMessage id="cat.stateLabel" />
            </label>
            <input
              id="profile-state"
              type="text"
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="profile-years" className="block font-medium">
              <FormattedMessage id="cat.yearsExperienceLabel" />
            </label>
            <input
              id="profile-years"
              type="number"
              min={0}
              max={LIMITS.YEARS_EXPERIENCE_MAX}
              value={yearsExperience}
              onChange={(e) => setYearsExperience(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label htmlFor="profile-availability" className="block font-medium">
            <FormattedMessage id="cat.availabilityLabel" />
          </label>
          <select
            id="profile-availability"
            value={availabilityStatus}
            onChange={(e) => setAvailabilityStatus(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
          >
            {Object.values(AVAILABILITY_STATUS).map((val) => (
              <option key={val} value={val}>
                {intl.formatMessage({ id: `cat.avail_${val}` })}
              </option>
            ))}
          </select>
        </div>

        <Button
          type="submit"
          isDisabled={saving}
          className="inline-flex min-h-11 items-center rounded bg-slate-900 px-5 py-2 font-medium text-white"
        >
          <FormattedMessage id="cat.saveProfileButton" />
        </Button>
      </form>

      <div className="space-y-4 rounded border border-slate-200 p-4">
        <h2 className="text-xl font-semibold">
          <FormattedMessage id="cat.mediaHeading" />
        </h2>

        <form onSubmit={handleUploadMedia} className="space-y-4">
          <div>
            <label htmlFor="media-kind" className="block font-medium">
              <FormattedMessage id="cat.mediaKindLabel" />
            </label>
            <select
              id="media-kind"
              value={mediaKind}
              onChange={(e) => setMediaKind(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            >
              {[
                MEDIA_KINDS.PROFILE_COVER,
                MEDIA_KINDS.PROFILE_PHOTO,
                MEDIA_KINDS.PROFILE_GALLERY,
              ].map((k) => (
                <option key={k} value={k}>
                  {intl.formatMessage({ id: `cat.kind_${k}` })}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="media-file" className="block font-medium">
              <FormattedMessage id="cat.imageFileLabel" />
            </label>
            <input
              id="media-file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-invalid={Boolean(errors['media-file'])}
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setSelectedFile(file);
                if (file && !altText.trim()) {
                  setAltText(suggestAltText(file.name));
                }
              }}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="media-alt" className="block font-medium">
              <FormattedMessage id="cat.altTextLabel" />
            </label>
            <input
              id="media-alt"
              type="text"
              maxLength={LIMITS.ALT_TEXT_MAX}
              value={altText}
              aria-invalid={Boolean(errors['media-alt'])}
              onChange={(e) => setAltText(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>

          <Button
            type="submit"
            isDisabled={saving}
            className="inline-flex min-h-11 items-center rounded bg-slate-900 px-5 py-2 font-medium text-white"
          >
            <FormattedMessage id="cat.uploadMediaButton" />
          </Button>
        </form>

        {profile?.gallery?.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-2">
            {profile.gallery.map((item) => (
              <li key={item.mediaId} className="space-y-2 rounded border border-slate-200 p-3">
                <img
                  src={resolveMediaSrc(item.url)}
                  alt={item.altText}
                  className="h-40 w-full rounded object-cover"
                />
                <p className="text-sm text-slate-700">{item.altText}</p>
                <Button
                  type="button"
                  onPress={() => handleRemoveMedia(item.mediaId)}
                  className="inline-flex min-h-11 items-center rounded border border-red-700 px-3 py-1 text-sm font-medium text-red-800"
                >
                  <FormattedMessage id="cat.removePhotoButton" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
