import { useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Link } from 'react-router';
import { USER_ROLES } from '@divyang/shared';
import { inquiryApi } from './api.js';

export function BuyerInquiriesPage({ session }) {
  const isBuyer = session?.user?.role === USER_ROLES.BUYER;
  const [inquiries, setInquiries] = useState([]);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    let active = true;
    if (!isBuyer || !session?.accessToken) {
      return undefined;
    }
    inquiryApi
      .listBuyerInquiries(session.accessToken)
      .then((res) => {
        if (active) setInquiries(res.inquiries || []);
      })
      .catch((err) => {
        if (active) setServerError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isBuyer, session?.accessToken]);

  if (!isBuyer || !session?.accessToken) {
    return (
      <section className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="inq.buyerInboxHeading" />
        </h1>
        <p className="rounded border border-slate-300 bg-slate-50 p-4" role="status">
          <FormattedMessage id="inq.buyerRequiredRole" />
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="inq.buyerInboxHeading" />
      </h1>

      {serverError ? (
        <div role="alert" className="rounded border-2 border-red-700 bg-red-50 p-3 text-red-900">
          {serverError}
        </div>
      ) : null}

      {inquiries.length === 0 ? (
        <p className="rounded border border-slate-200 p-4 text-slate-700">
          <FormattedMessage id="inq.emptyInbox" />
        </p>
      ) : (
        <ul className="space-y-4">
          {inquiries.map((inq) => (
            <li key={inq.inquiryId} className="space-y-2 rounded border border-slate-300 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">
                  {inq.sellerName} {inq.listingTitle ? `· ${inq.listingTitle}` : ''}
                </h2>
                <span className="rounded border border-slate-400 px-2 py-1 text-xs font-medium">
                  <FormattedMessage id={`inq.state_${inq.state}`} />
                </span>
              </div>

              <p className="text-sm text-slate-800">{inq.message}</p>
              <p className="text-xs text-slate-600">
                <FormattedMessage id="inq.expiresAtLabel" />:{' '}
                {new Date(inq.expiresAt).toLocaleDateString()}
              </p>

              {inq.sellerContacts ? (
                <div className="rounded border border-emerald-700 bg-emerald-50 p-3 text-sm text-emerald-950">
                  <p className="font-semibold">
                    <FormattedMessage id="inq.revealedSellerHeading" />
                  </p>
                  <p>
                    {inq.sellerContacts.phone ? `Phone: ${inq.sellerContacts.phone} ` : ''}
                    {inq.sellerContacts.email ? `Email: ${inq.sellerContacts.email} ` : ''}
                    {inq.sellerContacts.whatsapp ? `WhatsApp: ${inq.sellerContacts.whatsapp}` : ''}
                  </p>
                  <p className="pt-1 text-xs">
                    <FormattedMessage id="inq.noChatNotice" />
                  </p>
                </div>
              ) : null}

              {inq.canResubmit ? (
                <div className="pt-2">
                  <Link
                    to={`/sellers/${inq.sellerId}/inquire?resubmitFrom=${inq.inquiryId}${inq.listingId ? `&listingId=${inq.listingId}` : ''}`}
                    className="inline-flex min-h-11 items-center rounded border-2 border-slate-900 px-4 py-2 text-sm font-medium"
                  >
                    <FormattedMessage id="inq.resubmitButton" />
                  </Link>
                </div>
              ) : null}

              <p className="text-xs text-slate-600">{inq.disclaimer}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
