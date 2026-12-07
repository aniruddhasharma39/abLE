import { useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Link } from 'react-router';
import { USER_ROLES } from '@divyang/shared';
import { inquiryApi } from './api.js';

/**
 * Authenticated-only contact visibility section (FR-PRIV-05, FR-PRIV-06, FR-PRIV-11).
 * Never embeds Seller contact fields in static HTML or search markup.
 */
export function SellerContactPanel({ session, sellerId, listingId = null, targetType = null }) {
  const [contactState, setContactState] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  const isBuyer = session?.user?.role === USER_ROLES.BUYER;
  const canQueryContact = Boolean(
    session?.accessToken &&
    (isBuyer || session?.user?.userId === sellerId || session?.user?.role === USER_ROLES.ADMIN),
  );

  useEffect(() => {
    let active = true;
    if (!canQueryContact || !sellerId) {
      return undefined;
    }
    inquiryApi
      .getSellerContact(session.accessToken, sellerId)
      .then((res) => {
        if (active) {
          setContactState(res);
          setErrorMessage('');
        }
      })
      .catch((err) => {
        if (active) setErrorMessage(err.message);
      });
    return () => {
      active = false;
    };
  }, [canQueryContact, sellerId, session?.accessToken]);

  const qs = new URLSearchParams();
  if (listingId) qs.set('listingId', listingId);
  if (targetType) qs.set('targetType', targetType);
  const inquiryPath = `/sellers/${sellerId}/inquire${qs.toString() ? `?${qs.toString()}` : ''}`;

  return (
    <div className="space-y-3 rounded border border-slate-300 bg-slate-50 p-4">
      <h2 className="text-lg font-semibold">
        <FormattedMessage id="inq.contactHeading" />
      </h2>

      {!session?.accessToken ? (
        <p className="text-sm text-slate-800">
          <FormattedMessage id="inq.buyerRequiredRole" />
        </p>
      ) : errorMessage ? (
        <p className="text-sm text-red-800" role="alert">
          {errorMessage}
        </p>
      ) : contactState?.contactRevealed && contactState.contacts ? (
        <div className="space-y-1 text-sm text-slate-900">
          <p className="font-medium">
            <FormattedMessage id="inq.contactRevealedBanner" />
          </p>
          <ul className="list-disc pl-5">
            {contactState.contacts.phone ? (
              <li>
                <FormattedMessage id="inq.channel_PHONE" />: {contactState.contacts.phone}
              </li>
            ) : null}
            {contactState.contacts.email ? (
              <li>
                <FormattedMessage id="inq.channel_EMAIL" />: {contactState.contacts.email}
              </li>
            ) : null}
            {contactState.contacts.whatsapp ? (
              <li>
                <FormattedMessage id="inq.channel_WHATSAPP" />: {contactState.contacts.whatsapp}
              </li>
            ) : null}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-slate-800">
          <FormattedMessage id="inq.contactGatedLocked" />
        </p>
      )}

      {isBuyer ? (
        <div className="pt-1">
          <Link
            to={inquiryPath}
            className="inline-flex min-h-11 items-center rounded bg-slate-900 px-5 py-2 text-sm font-medium text-white"
          >
            <FormattedMessage id="inq.sendInquiryCta" />
          </Link>
        </div>
      ) : null}
    </div>
  );
}
