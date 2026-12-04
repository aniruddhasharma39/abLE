import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from 'react-aria-components';
import {
  LIMITS,
  PATTERNS,
  UDID_DOCUMENT_TYPES,
  UDID_VALIDITY_TYPES,
  USER_ROLES,
  VERIFICATION_STATES,
} from '@divyang/shared';
import { ErrorSummary, FieldInput } from '../../components/index.js';
import { verificationApi } from './api.js';

export function SellerVerificationPage({ session }) {
  const intl = useIntl();
  const [statusData, setStatusData] = useState(null);
  const [documentType, setDocumentType] = useState(UDID_DOCUMENT_TYPES.UDID_CARD);
  const [udidNumber, setUdidNumber] = useState('');
  const [validityType, setValidityType] = useState(UDID_VALIDITY_TYPES.PERMANENT);
  const [validUntil, setValidUntil] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSeller = session?.user?.role === USER_ROLES.SELLER;

  useEffect(() => {
    let active = true;
    if (!isSeller || !session?.accessToken) {
      return undefined;
    }
    verificationApi
      .getMyVerification(session.accessToken)
      .then((res) => {
        if (active) setStatusData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isSeller, session?.accessToken]);

  if (!isSeller) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="verif.sellerHeading" />
        </h1>
        <p className="text-base text-slate-700">
          <FormattedMessage id="verif.sellerRequiredRole" />
        </p>
      </div>
    );
  }

  const currentState =
    statusData?.verificationState ||
    session.user.sellerVerificationState ||
    VERIFICATION_STATES.DRAFT;
  const canSubmit =
    currentState === VERIFICATION_STATES.DRAFT || currentState === VERIFICATION_STATES.REJECTED;

  function validate() {
    const next = {};
    const cleanNum = udidNumber.trim();
    if (documentType === UDID_DOCUMENT_TYPES.UDID_CARD) {
      if (!PATTERNS.UDID_CARD_18.test(cleanNum)) {
        next['udid-number'] = intl.formatMessage({ id: 'verif.errUdid18' });
      }
    } else if (cleanNum.length < LIMITS.UDID_CERTIFICATE_NUMBER_MIN) {
      next['udid-number'] = intl.formatMessage({ id: 'verif.errCertLength' });
    }

    if (validityType === UDID_VALIDITY_TYPES.TEMPORARY) {
      const todayIso = new Date().toISOString().slice(0, 10);
      if (!validUntil || validUntil <= todayIso) {
        next['udid-valid-until'] = intl.formatMessage({ id: 'verif.errExpiryFuture' });
      }
    }

    if (!selectedFile) {
      next['udid-file'] = intl.formatMessage({ id: 'verif.errFileRequired' });
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setServerError('');
    if (!validate()) return;

    const formData = new FormData();
    formData.append('documentType', documentType);
    formData.append('udidNumber', udidNumber.trim());
    formData.append('validityType', validityType);
    if (validityType === UDID_VALIDITY_TYPES.TEMPORARY) {
      formData.append('validUntil', validUntil);
    }
    formData.append('file', selectedFile);

    setSubmitting(true);
    try {
      await verificationApi.submitVerification(session.accessToken, formData);
      const refreshed = await verificationApi.getMyVerification(session.accessToken);
      setStatusData(refreshed);
      setSelectedFile(null);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="verif.sellerHeading" />
      </h1>

      <div className="rounded border border-slate-300 bg-slate-50 p-4 space-y-2" aria-live="polite">
        <p className="font-semibold text-slate-900">
          <FormattedMessage id="auth.verificationStateLabel" />: {currentState}
        </p>
        {currentState === VERIFICATION_STATES.PENDING_VERIFICATION ? (
          <p className="text-sm text-slate-800">
            <FormattedMessage id="verif.pendingNotice" />
          </p>
        ) : null}
        {currentState === VERIFICATION_STATES.APPROVED ? (
          <p className="text-sm font-medium text-emerald-900">
            <FormattedMessage id="verif.approvedNotice" />
          </p>
        ) : null}
        {currentState === VERIFICATION_STATES.REJECTED ? (
          <div className="space-y-1 text-sm text-red-900">
            <p className="font-medium">
              <FormattedMessage id="verif.rejectedNotice" />
            </p>
            {statusData?.latestVerification?.decisionReasonCode ? (
              <p>
                <FormattedMessage id="verif.rejectionReasonLabel" />:{' '}
                {statusData.latestVerification.decisionReasonCode} —{' '}
                {statusData.latestVerification.decisionNote}
              </p>
            ) : null}
          </div>
        ) : null}
        {statusData?.latestVerification?.maskedNumber ? (
          <p className="text-sm text-slate-700">
            <FormattedMessage id="verif.maskedNumberLabel" />:{' '}
            <code>{statusData.latestVerification.maskedNumber}</code>
          </p>
        ) : null}
      </div>

      {canSubmit ? (
        <section aria-labelledby="udid-form-heading" className="space-y-4">
          <h2 id="udid-form-heading" className="sr-only">
            <FormattedMessage id="verif.sellerHeading" />
          </h2>
          <ErrorSummary errors={errors} serverError={serverError} />
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-900">
                <FormattedMessage id="verif.documentTypeLabel" />
              </legend>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="radio"
                  name="documentType"
                  checked={documentType === UDID_DOCUMENT_TYPES.UDID_CARD}
                  onChange={() => setDocumentType(UDID_DOCUMENT_TYPES.UDID_CARD)}
                />
                <FormattedMessage id="verif.docTypeUdid" />
              </label>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="radio"
                  name="documentType"
                  checked={documentType === UDID_DOCUMENT_TYPES.DISABILITY_CERTIFICATE}
                  onChange={() => setDocumentType(UDID_DOCUMENT_TYPES.DISABILITY_CERTIFICATE)}
                />
                <FormattedMessage id="verif.docTypeCertificate" />
              </label>
            </fieldset>

            <FieldInput
              id="udid-number"
              labelId="verif.udidNumberLabel"
              value={udidNumber}
              onChange={setUdidNumber}
              error={errors['udid-number']}
              required
            />

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-900">
                <FormattedMessage id="verif.validityTypeLabel" />
              </legend>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="radio"
                  name="validityType"
                  checked={validityType === UDID_VALIDITY_TYPES.PERMANENT}
                  onChange={() => setValidityType(UDID_VALIDITY_TYPES.PERMANENT)}
                />
                <FormattedMessage id="verif.validityPermanent" />
              </label>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="radio"
                  name="validityType"
                  checked={validityType === UDID_VALIDITY_TYPES.TEMPORARY}
                  onChange={() => setValidityType(UDID_VALIDITY_TYPES.TEMPORARY)}
                />
                <FormattedMessage id="verif.validityTemporary" />
              </label>
            </fieldset>

            {validityType === UDID_VALIDITY_TYPES.TEMPORARY ? (
              <FieldInput
                id="udid-valid-until"
                labelId="verif.validUntilLabel"
                type="date"
                value={validUntil}
                onChange={setValidUntil}
                error={errors['udid-valid-until']}
                required
              />
            ) : null}

            <div className="space-y-1">
              <label htmlFor="udid-file" className="block text-sm font-medium text-slate-900">
                <FormattedMessage id="verif.fileLabel" />
              </label>
              <input
                id="udid-file"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                aria-invalid={errors['udid-file'] ? 'true' : undefined}
                aria-describedby={errors['udid-file'] ? 'udid-file-error' : undefined}
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="min-h-11 w-full rounded border border-slate-400 bg-white px-3 py-2 text-sm"
              />
              {errors['udid-file'] ? (
                <p id="udid-file-error" className="text-sm font-medium text-red-700">
                  {errors['udid-file']}
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              isDisabled={submitting}
              className="min-h-11 rounded bg-slate-900 px-5 py-2 text-base font-medium text-white"
            >
              <FormattedMessage id="verif.submitButton" />
            </Button>
          </form>
        </section>
      ) : null}

      {statusData?.notifications?.length ? (
        <section aria-labelledby="seller-notifs-heading" className="space-y-2">
          <h2 id="seller-notifs-heading" className="text-lg font-semibold">
            <FormattedMessage id="verif.notificationsHeading" />
          </h2>
          <ul className="space-y-2">
            {statusData.notifications.map((n) => (
              <li key={n.notificationId} className="rounded border border-slate-200 p-3 text-sm">
                <p className="font-medium text-slate-900">{n.title}</p>
                <p className="text-slate-700">{n.body}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
