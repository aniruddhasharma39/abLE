import { useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Link, useParams } from 'react-router';
import { LISTING_TYPES } from '@divyang/shared';
import { SellerContactPanel } from '../inquiry-visibility/SellerContactPanel.jsx';
import { catalogueApi, resolveMediaSrc } from './api.js';

export function ListingDetailPage({ session, locale = 'en' }) {
  const { listingId } = useParams();
  const [listing, setListing] = useState(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    catalogueApi
      .getPublicListing(listingId, session?.accessToken)
      .then((res) => {
        if (active) {
          setListing(res.listing);
          setUnavailable(false);
        }
      })
      .catch(() => {
        if (active) setUnavailable(true);
      });
    return () => {
      active = false;
    };
  }, [listingId, session?.accessToken]);

  if (unavailable || !listing) {
    return (
      <section className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="cat.activeListingsHeading" />
        </h1>
        <p className="rounded border border-slate-300 bg-slate-50 p-4 text-slate-800" role="status">
          <FormattedMessage id="cat.listingUnavailable" />
        </p>
        <Link to="/" className="inline-flex min-h-11 items-center underline">
          <FormattedMessage id="cat.backToHome" />
        </Link>
      </section>
    );
  }

  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <p className="text-sm text-slate-700">
          {locale === 'hi' ? listing.categoryNameHi : listing.categoryNameEn}
        </p>
        <h1 className="text-2xl font-bold">{listing.title}</h1>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link to={`/sellers/${listing.sellerId}`} className="font-medium underline">
            {listing.sellerName}
          </Link>
          {listing.verifiedBadgeText ? (
            <span className="rounded border border-slate-400 px-2 py-1 font-medium">
              {listing.verifiedBadgeText}
            </span>
          ) : null}
        </div>
      </div>

      {listing.images?.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {listing.images.map((img) => (
            <li key={img.mediaId} className="rounded border border-slate-200 p-2">
              <img
                src={resolveMediaSrc(img.url)}
                alt={img.altText}
                className="h-56 w-full rounded object-cover"
              />
            </li>
          ))}
        </ul>
      ) : null}

      <div className="space-y-2 rounded border border-slate-300 bg-slate-50 p-4">
        <p className="text-xl font-bold text-slate-900">{listing.priceDisplay}</p>
        <p className="text-sm text-slate-700">{listing.disclaimer}</p>
      </div>

      <p className="whitespace-pre-line text-slate-800">{listing.description}</p>

      {listing.fssaiDisplayLabel ? (
        <p className="rounded border border-slate-200 p-3 text-sm text-slate-800">
          {listing.fssaiNumber ? (
            <FormattedMessage id="cat.fssaiDeclared" values={{ number: listing.fssaiNumber }} />
          ) : (
            <FormattedMessage id="cat.fssaiNotProvided" />
          )}
        </p>
      ) : null}

      {listing.type === LISTING_TYPES.SERVICE && listing.sampleLinks?.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">
            <FormattedMessage id="cat.sampleLinksHeading" />
          </h2>
          <ul className="list-disc space-y-1 pl-5">
            {listing.sampleLinks.map((link) => (
              <li key={link.url}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-900 underline"
                >
                  {link.title || link.url}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <SellerContactPanel
        session={session}
        sellerId={listing.sellerId}
        listingId={listing.listingId}
        targetType={listing.type}
      />
    </article>
  );
}
