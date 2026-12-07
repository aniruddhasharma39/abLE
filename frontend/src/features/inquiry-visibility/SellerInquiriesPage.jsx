import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from 'react-aria-components';
import {
  CONTACT_CHANNELS,
  CONTACT_VISIBILITY,
  DECLINE_REASONS,
  INQUIRY_STATES,
  USER_ROLES,
} from '@divyang/shared';
import { inquiryApi } from './api.js';

export function SellerInquiriesPage({ session }) {
  const intl = useIntl();
  const isSeller = session?.user?.role === USER_ROLES.SELLER;

  const [visibility, setVisibility] = useState(CONTACT_VISIBILITY.GATED);
  const [initialVisibility, setInitialVisibility] = useState(CONTACT_VISIBILITY.GATED);
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactWhatsapp, setContactWhatsapp] = useState('');
  const [selectedChannels, setSelectedChannels] = useState([]);
  const [privacyNotice, setPrivacyNotice] = useState('');

  const [inquiries, setInquiries] = useState([]);
  const [confirmAcceptId, setConfirmAcceptId] = useState(null);
  const [declineReason, setDeclineReason] = useState(DECLINE_REASONS.OTHER);
  const [serverError, setServerError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    if (!isSeller || !session?.accessToken) {
      return undefined;
    }
    Promise.all([
      inquiryApi.getPrivacySettings(session.accessToken),
      inquiryApi.listSellerInquiries(session.accessToken),
    ])
      .then(([privRes, inqRes]) => {
        if (!active) return;
        const p = privRes.privacy;
        setVisibility(p.contactVisibility || CONTACT_VISIBILITY.GATED);
        setInitialVisibility(p.contactVisibility || CONTACT_VISIBILITY.GATED);
        setContactPhone(p.contactPhone || '');
        setContactEmail(p.contactEmail || '');
        setContactWhatsapp(p.contactWhatsapp || '');
        setSelectedChannels(p.selectedContactChannels || []);
        setInquiries(inqRes.inquiries || []);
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
      <section className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="inq.sellerInboxHeading" />
        </h1>
        <p className="rounded border border-slate-300 bg-slate-50 p-4" role="status">
          <FormattedMessage id="cat.sellerRequiredRole" />
        </p>
      </section>
    );
  }

  async function savePrivacy(event) {
    event.preventDefault();
    setServerError('');
    setStatusMessage('');
    try {
      const res = await inquiryApi.updatePrivacySettings(session.accessToken, {
        contactVisibility: visibility,
        contactPhone: contactPhone.trim() || null,
        contactEmail: contactEmail.trim() || null,
        contactWhatsapp: contactWhatsapp.trim() || null,
        selectedContactChannels: selectedChannels,
        confirmPolicySwitch: true,
      });
      setInitialVisibility(res.privacy.contactVisibility);
      setPrivacyNotice(res.privacy.retentionPolicyNotice || '');
      setStatusMessage(intl.formatMessage({ id: 'inq.privacySavedSuccess' }));
    } catch (err) {
      setServerError(err.message);
    }
  }

  async function confirmAccept(inquiryId) {
    setServerError('');
    try {
      await inquiryApi.acceptInquiry(session.accessToken, inquiryId);
      setConfirmAcceptId(null);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    }
  }

  async function startDecline(inquiryId) {
    setServerError('');
    try {
      await inquiryApi.declineInquiry(session.accessToken, inquiryId, { reason: declineReason });
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    }
  }

  async function undoDecline(inquiryId) {
    setServerError('');
    try {
      await inquiryApi.undoDecline(session.accessToken, inquiryId);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    }
  }

  async function reportInquiry(inquiryId) {
    setServerError('');
    try {
      await inquiryApi.reportInquiry(session.accessToken, inquiryId, {});
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    }
  }

  const switchingPublicToGated =
    initialVisibility === CONTACT_VISIBILITY.PUBLIC_TO_LOGGED_IN &&
    visibility === CONTACT_VISIBILITY.GATED;

  return (
    <section className="mx-auto max-w-4xl space-y-8">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="inq.sellerInboxHeading" />
      </h1>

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
          {statusMessage} {privacyNotice}
        </div>
      ) : null}

      <form onSubmit={savePrivacy} className="space-y-4 rounded border border-slate-300 p-4">
        <h2 className="text-xl font-semibold">
          <FormattedMessage id="inq.privacyHeading" />
        </h2>

        <div>
          <label htmlFor="priv-vis-mode" className="block font-medium">
            <FormattedMessage id="inq.visibilityModeLabel" />
          </label>
          <select
            id="priv-vis-mode"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
          >
            {[CONTACT_VISIBILITY.GATED, CONTACT_VISIBILITY.PUBLIC_TO_LOGGED_IN].map((v) => (
              <option key={v} value={v}>
                {intl.formatMessage({ id: `inq.vis_${v}` })}
              </option>
            ))}
          </select>
        </div>

        {switchingPublicToGated ? (
          <p className="rounded border border-amber-700 bg-amber-50 p-3 text-sm text-amber-950">
            <FormattedMessage id="inq.retentionWarningSwitch" />
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="priv-phone" className="block text-sm font-medium">
              <FormattedMessage id="inq.contactPhoneLabel" />
            </label>
            <input
              id="priv-phone"
              type="text"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-2 py-2"
            />
          </div>
          <div>
            <label htmlFor="priv-email" className="block text-sm font-medium">
              <FormattedMessage id="inq.contactEmailLabel" />
            </label>
            <input
              id="priv-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-2 py-2"
            />
          </div>
          <div>
            <label htmlFor="priv-wa" className="block text-sm font-medium">
              <FormattedMessage id="inq.contactWhatsappLabel" />
            </label>
            <input
              id="priv-wa"
              type="text"
              value={contactWhatsapp}
              onChange={(e) => setContactWhatsapp(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-2 py-2"
            />
          </div>
        </div>

        <fieldset>
          <legend className="font-medium">
            <FormattedMessage id="inq.selectedChannelsLabel" />
          </legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {Object.values(CONTACT_CHANNELS).map((ch) => (
              <label key={ch} className="inline-flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedChannels.includes(ch)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedChannels((prev) => [...prev, ch]);
                    } else {
                      setSelectedChannels((prev) => prev.filter((item) => item !== ch));
                    }
                  }}
                />
                <FormattedMessage id={`inq.channel_${ch}`} />
              </label>
            ))}
          </div>
        </fieldset>

        <Button
          type="submit"
          className="inline-flex min-h-11 items-center rounded bg-slate-900 px-5 py-2 font-medium text-white"
        >
          <FormattedMessage id="inq.savePrivacyButton" />
        </Button>
      </form>

      <div className="space-y-4">
        {inquiries.length === 0 ? (
          <p className="rounded border border-slate-200 p-4 text-slate-700">
            <FormattedMessage id="inq.emptyInbox" />
          </p>
        ) : (
          <ul className="space-y-4">
            {inquiries.map((inq) => (
              <li key={inq.inquiryId} className="space-y-2 rounded border border-slate-300 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-slate-400 px-2 py-1 text-xs font-semibold">
                      {inq.needTypeLabel}
                    </span>
                    <span className="rounded border border-slate-400 px-2 py-1 text-xs font-medium">
                      <FormattedMessage id={`inq.state_${inq.state}`} />
                    </span>
                  </div>
                  <span className="text-xs text-slate-600">
                    <FormattedMessage id="inq.expiresAtLabel" />:{' '}
                    {new Date(inq.expiresAt).toLocaleDateString()}
                  </span>
                </div>

                <h3 className="text-lg font-semibold">
                  {inq.listingTitle || inq.targetType} · {inq.locationCity}
                </h3>
                <p className="text-sm text-slate-800">{inq.message}</p>

                {inq.orgName ? (
                  <p className="text-sm text-slate-700">
                    {inq.orgName} ({inq.designation}) {inq.gstin ? `· GSTIN: ${inq.gstin}` : ''}
                  </p>
                ) : null}

                {inq.buyerContacts ? (
                  <div className="rounded border border-emerald-700 bg-emerald-50 p-3 text-sm text-emerald-950">
                    <p className="font-semibold">
                      <FormattedMessage id="inq.revealedBuyerHeading" />
                    </p>
                    <p>
                      {inq.buyerContacts.displayName}
                      {inq.buyerContacts.mobile ? ` · ${inq.buyerContacts.mobile}` : ''}
                      {inq.buyerContacts.email ? ` · ${inq.buyerContacts.email}` : ''}
                    </p>
                    <p className="pt-1 text-xs">
                      <FormattedMessage id="inq.noChatNotice" />
                    </p>
                  </div>
                ) : null}

                {inq.state === INQUIRY_STATES.SUBMITTED ? (
                  <div className="space-y-3 pt-2">
                    {confirmAcceptId === inq.inquiryId ? (
                      <div className="space-y-2 rounded border border-slate-400 bg-slate-50 p-3">
                        <p className="text-sm">
                          <FormattedMessage id="inq.confirmAcceptPrompt" />
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            onPress={() => confirmAccept(inq.inquiryId)}
                            className="min-h-11 rounded bg-slate-900 px-4 py-1 text-sm font-medium text-white"
                          >
                            <FormattedMessage id="inq.confirmButton" />
                          </Button>
                          <Button
                            type="button"
                            onPress={() => setConfirmAcceptId(null)}
                            className="min-h-11 rounded border border-slate-500 px-4 py-1 text-sm font-medium"
                          >
                            <FormattedMessage id="inq.cancelButton" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        <Button
                          type="button"
                          onPress={() => setConfirmAcceptId(inq.inquiryId)}
                          className="min-h-11 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white"
                        >
                          <FormattedMessage id="inq.acceptButton" />
                        </Button>

                        {inq.pendingDeclineUntil ? (
                          <Button
                            type="button"
                            onPress={() => undoDecline(inq.inquiryId)}
                            className="min-h-11 rounded border-2 border-amber-700 px-4 py-2 text-sm font-medium text-amber-900"
                          >
                            <FormattedMessage id="inq.undoDeclineButton" />
                          </Button>
                        ) : (
                          <>
                            <select
                              aria-label={intl.formatMessage({ id: 'inq.declineReasonLabel' })}
                              value={declineReason}
                              onChange={(e) => setDeclineReason(e.target.value)}
                              className="min-h-11 rounded border border-slate-400 px-2 py-2 text-sm"
                            >
                              {Object.values(DECLINE_REASONS).map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                            <Button
                              type="button"
                              onPress={() => startDecline(inq.inquiryId)}
                              className="min-h-11 rounded border border-slate-900 px-4 py-2 text-sm font-medium"
                            >
                              <FormattedMessage id="inq.declineButton" />
                            </Button>
                          </>
                        )}

                        <Button
                          type="button"
                          onPress={() => reportInquiry(inq.inquiryId)}
                          className="min-h-11 rounded border border-red-700 px-4 py-2 text-sm font-medium text-red-800"
                        >
                          <FormattedMessage id="inq.reportButton" />
                        </Button>
                      </div>
                    )}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
