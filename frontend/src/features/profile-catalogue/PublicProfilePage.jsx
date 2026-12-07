import { useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Link, useParams } from 'react-router';
import { SellerContactPanel } from '../inquiry-visibility/SellerContactPanel.jsx';
import { catalogueApi, resolveMediaSrc } from './api.js';

export function PublicProfilePage({ session, locale = 'en' }) {
  const { sellerId } = useParams();
  const [profile, setProfile] = useState(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    catalogueApi
      .getPublicProfile(sellerId, session?.accessToken)
      .then((res) => {
        if (active) {
          setProfile(res.profile);
          setUnavailable(false);
        }
      })
      .catch(() => {
        if (active) setUnavailable(true);
      });
    return () => {
      active = false;
    };
  }, [sellerId, session?.accessToken]);

  if (unavailable || !profile) {
    return (
      <section className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="cat.publicProfileHeading" />
        </h1>
        <p className="rounded border border-slate-300 bg-slate-50 p-4 text-slate-800" role="status">
          <FormattedMessage id="cat.profileUnavailable" />
        </p>
        <Link to="/" className="inline-flex min-h-11 items-center underline">
          <FormattedMessage id="cat.backToHome" />
        </Link>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      {profile.coverImage ? (
        <img
          src={resolveMediaSrc(profile.coverImage.url)}
          alt={profile.coverImage.altText}
          className="h-52 w-full rounded object-cover"
        />
      ) : null}

      <div className="flex flex-wrap items-start gap-4">
        {profile.photo ? (
          <img
            src={resolveMediaSrc(profile.photo.url)}
            alt={profile.photo.altText}
            className="h-24 w-24 rounded-full border border-slate-300 object-cover"
          />
        ) : null}
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">{profile.displayName}</h1>
          {profile.headline ? <p className="text-lg text-slate-700">{profile.headline}</p> : null}
          <div className="flex flex-wrap gap-3 text-sm">
            {profile.verifiedBadgeText ? (
              <span className="rounded border border-slate-400 px-2 py-1 font-medium">
                {profile.verifiedBadgeText}
              </span>
            ) : null}
            <span className="rounded border border-slate-400 px-2 py-1 font-medium">
              <FormattedMessage id={`cat.avail_${profile.availabilityStatus}`} />
            </span>
          </div>
          <p className="text-sm text-slate-700">
            {[profile.city, profile.state].filter(Boolean).join(', ')}
            {profile.yearsExperience !== null && profile.yearsExperience !== undefined ? (
              <>
                {' · '}
                <FormattedMessage
                  id="cat.yearsExperienceValue"
                  values={{ years: profile.yearsExperience }}
                />
              </>
            ) : null}
          </p>
        </div>
      </div>

      {profile.bio ? <p className="whitespace-pre-line text-slate-800">{profile.bio}</p> : null}

      {profile.specializationTags?.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {profile.specializationTags.map((tag) => (
            <li key={tag} className="rounded border border-slate-300 px-3 py-1 text-sm">
              {tag}
            </li>
          ))}
        </ul>
      ) : null}

      {profile.gallery?.length > 0 ? (
        <div className="space-y-3">
          <h2 className="text-xl font-semibold">
            <FormattedMessage id="cat.portfolioGalleryHeading" />
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {profile.gallery.map((img) => (
              <li key={img.mediaId} className="rounded border border-slate-200 p-2">
                <img
                  src={resolveMediaSrc(img.url)}
                  alt={img.altText}
                  className="h-44 w-full rounded object-cover"
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-3">
        <h2 className="text-xl font-semibold">
          <FormattedMessage id="cat.activeListingsHeading" />
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {(profile.listings || []).map((item) => (
            <li key={item.listingId} className="space-y-2 rounded border border-slate-300 p-4">
              {item.images?.[0] ? (
                <img
                  src={resolveMediaSrc(item.images[0].url)}
                  alt={item.images[0].altText}
                  className="h-40 w-full rounded object-cover"
                />
              ) : null}
              <h3 className="text-lg font-semibold">
                <Link to={`/listings/${item.listingId}`} className="underline">
                  {item.title}
                </Link>
              </h3>
              <p className="text-sm text-slate-700">
                {locale === 'hi' ? item.categoryNameHi : item.categoryNameEn}
              </p>
              <p className="font-semibold text-slate-900">{item.priceDisplay}</p>
              {item.fssaiDisplayLabel ? (
                <p className="text-sm text-slate-700">
                  {item.fssaiNumber ? (
                    <FormattedMessage
                      id="cat.fssaiDeclared"
                      values={{ number: item.fssaiNumber }}
                    />
                  ) : (
                    <FormattedMessage id="cat.fssaiNotProvided" />
                  )}
                </p>
              ) : null}
              <p className="text-xs text-slate-600">{item.disclaimer}</p>
            </li>
          ))}
        </ul>
      </div>

      <SellerContactPanel session={session} sellerId={profile.sellerId} />

      <p className="rounded border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        {profile.disclaimer}
      </p>
    </section>
  );
}
