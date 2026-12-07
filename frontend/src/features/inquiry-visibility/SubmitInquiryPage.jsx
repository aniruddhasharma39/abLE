import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link, useParams, useSearchParams } from 'react-router';
import { Button } from 'react-aria-components';
import { CONTACT_CHANNELS, LIMITS, LISTING_TYPES, NEED_TYPES, USER_ROLES } from '@divyang/shared';
import { ErrorSummary } from '../../components/index.js';
import { inquiryApi } from './api.js';

export function SubmitInquiryPage({ session }) {
  const intl = useIntl();
  const { sellerId } = useParams();
  const [searchParams] = useSearchParams();
  const listingId = searchParams.get('listingId') || null;
  const initialTargetType = searchParams.get('targetType') || LISTING_TYPES.PRODUCT;
  const resubmitFrom = searchParams.get('resubmitFrom') || null;

  const isBuyer = session?.user?.role === USER_ROLES.BUYER;

  const [needType, setNeedType] = useState(
    session?.user?.buyerType === 'CORPORATE' ? NEED_TYPES.CORPORATE : NEED_TYPES.INDIVIDUAL,
  );
  const [targetType, setTargetType] = useState(initialTargetType);
  const [quantity, setQuantity] = useState('1');
  const [eventDate, setEventDate] = useState('');
  const [locationCity, setLocationCity] = useState(session?.user?.city || '');
  const [locationState, setLocationState] = useState(session?.user?.state || '');
  const [budgetInr, setBudgetInr] = useState('');
  const [preferredChannel, setPreferredChannel] = useState(CONTACT_CHANNELS.EMAIL);
  const [orgName, setOrgName] = useState(session?.user?.orgName || '');
  const [designation, setDesignation] = useState(session?.user?.designation || '');
  const [gstin, setGstin] = useState(session?.user?.gstin || '');
  const [message, setMessage] = useState('');
  const [consentShareContact, setConsentShareContact] = useState(false);

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [createdInquiry, setCreatedInquiry] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isBuyer || !session?.accessToken) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="inq.submitHeading" />
        </h1>
        <p className="rounded border border-slate-300 bg-slate-50 p-4 text-slate-800" role="status">
          <FormattedMessage id="inq.buyerRequiredRole" />
        </p>
      </section>
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setServerError('');
    const nextErrors = {};

    const cleanMsg = message.trim();
    if (
      cleanMsg.length < LIMITS.INQUIRY_MESSAGE_MIN ||
      cleanMsg.length > LIMITS.INQUIRY_MESSAGE_MAX
    ) {
      nextErrors['inq-message'] = intl.formatMessage({ id: 'inq.errMessageLength' });
    }
    if (!locationCity.trim()) {
      nextErrors['inq-city'] = intl.formatMessage({ id: 'inq.errCityRequired' });
    }
    if (needType === NEED_TYPES.CORPORATE && (!orgName.trim() || !designation.trim())) {
      nextErrors['inq-org'] = intl.formatMessage({ id: 'inq.errCorporateFields' });
    }
    if (!consentShareContact) {
      nextErrors['inq-consent'] = intl.formatMessage({ id: 'inq.errConsentRequired' });
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);

    const payload = {
      sellerId,
      listingId,
      targetType,
      needType,
      quantity: targetType === LISTING_TYPES.PRODUCT ? Number(quantity) : null,
      eventDate: targetType === LISTING_TYPES.SERVICE ? eventDate : null,
      locationCity: locationCity.trim(),
      locationState: locationState.trim() || null,
      budgetInr: budgetInr.trim() ? Number(budgetInr) : null,
      preferredContactChannel: preferredChannel,
      consentShareContact: true,
      message: cleanMsg,
      resubmitFromInquiryId: resubmitFrom,
    };
    if (needType === NEED_TYPES.CORPORATE) {
      payload.orgName = orgName.trim();
      payload.designation = designation.trim();
      if (gstin.trim()) payload.gstin = gstin.trim().toUpperCase();
    }

    try {
      const res = await inquiryApi.submitInquiry(session.accessToken, payload);
      setCreatedInquiry(res.inquiry);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (createdInquiry) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="inq.submitHeading" />
        </h1>
        <div
          role="status"
          className="space-y-2 rounded border-2 border-emerald-700 bg-emerald-50 p-4 text-emerald-950"
        >
          <p className="font-semibold">
            <FormattedMessage id="inq.submittedSuccess" />
          </p>
          <p className="text-sm">{createdInquiry.disclaimer}</p>
        </div>
        <Link
          to="/buyer/inquiries"
          className="inline-flex min-h-11 items-center rounded bg-slate-900 px-5 py-2 text-sm font-medium text-white"
        >
          <FormattedMessage id="app.buyerInquiriesCta" />
        </Link>
      </section>
    );
  }

  const summaryItems = Object.entries(errors).map(([fieldId, msg]) => ({ fieldId, message: msg }));

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="inq.submitHeading" />
      </h1>

      <ErrorSummary errors={summaryItems} />
      {serverError ? (
        <div role="alert" className="rounded border-2 border-red-700 bg-red-50 p-3 text-red-900">
          {serverError}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4 rounded border border-slate-300 p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="inq-need-type" className="block font-medium">
              <FormattedMessage id="inq.needTypeLabel" />
            </label>
            <select
              id="inq-need-type"
              value={needType}
              onChange={(e) => setNeedType(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            >
              {Object.values(NEED_TYPES).map((nt) => (
                <option key={nt} value={nt}>
                  {intl.formatMessage({ id: `inq.need_${nt}` })}
                </option>
              ))}
            </select>
          </div>

          {!listingId ? (
            <div>
              <label htmlFor="inq-target-type" className="block font-medium">
                <FormattedMessage id="inq.targetTypeLabel" />
              </label>
              <select
                id="inq-target-type"
                value={targetType}
                onChange={(e) => setTargetType(e.target.value)}
                className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
              >
                {Object.values(LISTING_TYPES).map((lt) => (
                  <option key={lt} value={lt}>
                    {intl.formatMessage({ id: `cat.type_${lt}` })}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {needType === NEED_TYPES.CORPORATE ? (
          <div className="grid gap-4 rounded border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
            <div>
              <label htmlFor="inq-org" className="block text-sm font-medium">
                <FormattedMessage id="inq.orgNameLabel" />
              </label>
              <input
                id="inq-org"
                type="text"
                value={orgName}
                aria-invalid={Boolean(errors['inq-org'])}
                onChange={(e) => setOrgName(e.target.value)}
                className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
              />
            </div>
            <div>
              <label htmlFor="inq-designation" className="block text-sm font-medium">
                <FormattedMessage id="inq.designationLabel" />
              </label>
              <input
                id="inq-designation"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
              />
            </div>
            <div>
              <label htmlFor="inq-gstin" className="block text-sm font-medium">
                <FormattedMessage id="inq.gstinLabel" />
              </label>
              <input
                id="inq-gstin"
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
              />
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {targetType === LISTING_TYPES.PRODUCT ? (
            <div>
              <label htmlFor="inq-qty" className="block font-medium">
                <FormattedMessage id="inq.quantityLabel" />
              </label>
              <input
                id="inq-qty"
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="inq-event-date" className="block font-medium">
                <FormattedMessage id="inq.eventDateLabel" />
              </label>
              <input
                id="inq-event-date"
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
              />
            </div>
          )}

          <div>
            <label htmlFor="inq-pref-channel" className="block font-medium">
              <FormattedMessage id="inq.preferredChannelLabel" />
            </label>
            <select
              id="inq-pref-channel"
              value={preferredChannel}
              onChange={(e) => setPreferredChannel(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            >
              {Object.values(CONTACT_CHANNELS).map((c) => (
                <option key={c} value={c}>
                  {intl.formatMessage({ id: `inq.channel_${c}` })}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="inq-city" className="block font-medium">
              <FormattedMessage id="inq.locationCityLabel" />
            </label>
            <input
              id="inq-city"
              type="text"
              value={locationCity}
              aria-invalid={Boolean(errors['inq-city'])}
              onChange={(e) => setLocationCity(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="inq-state" className="block font-medium">
              <FormattedMessage id="inq.locationStateLabel" />
            </label>
            <input
              id="inq-state"
              type="text"
              value={locationState}
              onChange={(e) => setLocationState(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="inq-budget" className="block font-medium">
              <FormattedMessage id="inq.budgetInrLabel" />
            </label>
            <input
              id="inq-budget"
              type="number"
              min={1}
              value={budgetInr}
              onChange={(e) => setBudgetInr(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label htmlFor="inq-message" className="block font-medium">
            <FormattedMessage id="inq.messageLabel" />
          </label>
          <textarea
            id="inq-message"
            rows={4}
            maxLength={LIMITS.INQUIRY_MESSAGE_MAX}
            value={message}
            aria-invalid={Boolean(errors['inq-message'])}
            onChange={(e) => setMessage(e.target.value)}
            className="mt-1 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <label className="flex min-h-11 items-start gap-2">
          <input
            id="inq-consent"
            type="checkbox"
            checked={consentShareContact}
            aria-invalid={Boolean(errors['inq-consent'])}
            onChange={(e) => setConsentShareContact(e.target.checked)}
            className="mt-1"
          />
          <span>
            <FormattedMessage id="inq.consentShareLabel" />
          </span>
        </label>

        <p className="rounded bg-slate-50 p-3 text-sm text-slate-700">
          <FormattedMessage id="cat.priceDisclaimer" />
        </p>

        <Button
          type="submit"
          isDisabled={submitting}
          className="inline-flex min-h-11 items-center rounded bg-slate-900 px-5 py-2 font-medium text-white"
        >
          <FormattedMessage id="inq.submitButton" />
        </Button>
      </form>
    </section>
  );
}
