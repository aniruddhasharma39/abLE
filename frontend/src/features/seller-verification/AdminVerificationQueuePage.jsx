import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from 'react-aria-components';
import {
  ADMIN_SCOPES,
  LIMITS,
  USER_ROLES,
  VERIFICATION_FLAGS,
  VERIFICATION_RECORD_STATUS,
  VERIFICATION_REJECT_REASONS,
} from '@divyang/shared';
import { ErrorSummary } from '../../components/index.js';
import { verificationApi } from './api.js';

export function AdminVerificationQueuePage({ session }) {
  const intl = useIntl();
  const [items, setItems] = useState([]);
  const [stateFilter, setStateFilter] = useState(VERIFICATION_RECORD_STATUS.SUBMITTED);
  const [flagFilter, setFlagFilter] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);
  const [docViewer, setDocViewer] = useState(null);
  const [reasonCode, setReasonCode] = useState(VERIFICATION_REJECT_REASONS.ILLEGIBLE);
  const [rejectNote, setRejectNote] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isReviewer =
    session?.user?.role === USER_ROLES.ADMIN &&
    (session.user.adminScopes?.includes(ADMIN_SCOPES.REVIEWER) ||
      session.user.adminScopes?.includes(ADMIN_SCOPES.SUPER_ADMIN));

  useEffect(() => {
    let active = true;
    if (!isReviewer || !session?.accessToken) {
      return undefined;
    }
    verificationApi
      .getAdminQueue(session.accessToken, {
        state: stateFilter || undefined,
        flag: flagFilter || undefined,
      })
      .then((res) => {
        if (active) setItems(res.items || []);
      })
      .catch((err) => {
        if (active) setServerError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isReviewer, session?.accessToken, stateFilter, flagFilter, reloadTick]);

  useEffect(() => {
    return () => {
      if (docViewer?.blobUrl) {
        URL.revokeObjectURL(docViewer.blobUrl);
      }
    };
  }, [docViewer]);

  if (!isReviewer) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="verif.adminHeading" />
        </h1>
        <p className="text-base text-slate-700">
          <FormattedMessage id="verif.adminRequiredRole" />
        </p>
      </div>
    );
  }

  async function handleOpenDocument(item) {
    setServerError('');
    try {
      const urlInfo = await verificationApi.issueDocumentUrl(
        session.accessToken,
        item.verificationId,
      );
      const fetched = await verificationApi.fetchSignedDocument(
        session.accessToken,
        urlInfo.signedUrl,
      );
      setDocViewer({
        ...fetched,
        watermark: urlInfo.watermark,
        expiresAt: urlInfo.expiresAt,
      });
    } catch (err) {
      setServerError(err.message);
    }
  }

  async function handleApprove(verificationId) {
    setServerError('');
    setErrors({});
    setSubmitting(true);
    try {
      await verificationApi.submitDecision(session.accessToken, verificationId, {
        decision: VERIFICATION_RECORD_STATUS.APPROVED,
      });
      setSelectedItem(null);
      setDocViewer(null);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject(event) {
    event.preventDefault();
    setServerError('');
    if (rejectNote.trim().length < LIMITS.UDID_REJECT_NOTE_MIN) {
      setErrors({
        'reject-note': intl.formatMessage({ id: 'verif.errRejectNoteMin' }),
      });
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await verificationApi.submitDecision(session.accessToken, selectedItem.verificationId, {
        decision: VERIFICATION_RECORD_STATUS.REJECTED,
        reasonCode,
        note: rejectNote.trim(),
      });
      setSelectedItem(null);
      setDocViewer(null);
      setRejectNote('');
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="verif.adminHeading" />
      </h1>

      <div className="flex flex-wrap gap-4">
        <div className="space-y-1">
          <label htmlFor="filter-state" className="block text-sm font-medium">
            <FormattedMessage id="verif.filterStateLabel" />
          </label>
          <select
            id="filter-state"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="min-h-11 rounded border border-slate-400 bg-white px-3 py-2 text-sm"
          >
            <option value="">{intl.formatMessage({ id: 'verif.filterAll' })}</option>
            {Object.values(VERIFICATION_RECORD_STATUS).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="filter-flag" className="block text-sm font-medium">
            <FormattedMessage id="verif.filterFlagLabel" />
          </label>
          <select
            id="filter-flag"
            value={flagFilter}
            onChange={(e) => setFlagFilter(e.target.value)}
            className="min-h-11 rounded border border-slate-400 bg-white px-3 py-2 text-sm"
          >
            <option value="">{intl.formatMessage({ id: 'verif.filterAll' })}</option>
            {Object.values(VERIFICATION_FLAGS).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
      </div>

      <ErrorSummary errors={errors} serverError={serverError} />

      {items.length === 0 ? (
        <p className="text-base text-slate-700">
          <FormattedMessage id="verif.emptyQueue" />
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-300 text-left text-sm">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 p-2">
                  <FormattedMessage id="verif.queueColSeller" />
                </th>
                <th className="border border-slate-300 p-2">
                  <FormattedMessage id="verif.queueColDoc" />
                </th>
                <th className="border border-slate-300 p-2">
                  <FormattedMessage id="verif.queueColNumber" />
                </th>
                <th className="border border-slate-300 p-2">
                  <FormattedMessage id="verif.queueColFlag" />
                </th>
                <th className="border border-slate-300 p-2">
                  <FormattedMessage id="verif.queueColStatus" />
                </th>
                <th className="border border-slate-300 p-2">
                  <FormattedMessage id="verif.queueColSubmitted" />
                </th>
                <th className="border border-slate-300 p-2">
                  <FormattedMessage id="verif.queueColAction" />
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.verificationId}>
                  <td className="border border-slate-300 p-2">{item.sellerName}</td>
                  <td className="border border-slate-300 p-2">{item.documentType}</td>
                  <td className="border border-slate-300 p-2">
                    <code>{item.udidNumber}</code>
                  </td>
                  <td className="border border-slate-300 p-2">{item.fraudFlag}</td>
                  <td className="border border-slate-300 p-2">{item.status}</td>
                  <td className="border border-slate-300 p-2">{item.submittedAt}</td>
                  <td className="border border-slate-300 p-2">
                    <Button
                      type="button"
                      onPress={() => {
                        setSelectedItem(item);
                        setDocViewer(null);
                        setErrors({});
                        setServerError('');
                      }}
                      className="min-h-11 rounded border border-slate-500 px-3 py-1 font-medium"
                    >
                      <FormattedMessage id="verif.reviewButton" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedItem ? (
        <section
          aria-labelledby="review-panel-heading"
          className="space-y-4 rounded border border-slate-300 bg-slate-50 p-4"
        >
          <h2 id="review-panel-heading" className="text-lg font-bold">
            {selectedItem.sellerName} — <code>{selectedItem.udidNumber}</code>
          </h2>

          <Button
            type="button"
            onPress={() => handleOpenDocument(selectedItem)}
            className="min-h-11 rounded border border-slate-600 px-4 py-2 text-sm font-medium"
          >
            <FormattedMessage id="verif.openWatermarkedButton" />
          </Button>

          {docViewer ? (
            <div
              className="relative rounded border border-slate-400 bg-white p-3"
              onContextMenu={(e) => e.preventDefault()}
            >
              <p className="mb-2 text-xs font-semibold text-slate-700">
                <FormattedMessage
                  id="verif.watermarkNotice"
                  values={{
                    reviewerId: docViewer.watermark.reviewerId,
                    timestamp: docViewer.watermark.generatedAt,
                  }}
                />
              </p>
              {docViewer.contentType.startsWith('image/') ? (
                <img
                  src={docViewer.blobUrl}
                  alt={selectedItem.sellerName}
                  className="max-h-96 select-none"
                />
              ) : (
                <iframe
                  title={selectedItem.sellerName}
                  src={docViewer.blobUrl}
                  className="h-96 w-full"
                />
              )}
            </div>
          ) : null}

          {selectedItem.status === VERIFICATION_RECORD_STATUS.SUBMITTED ? (
            <div className="space-y-4 border-t border-slate-300 pt-4">
              <Button
                type="button"
                isDisabled={submitting}
                onPress={() => handleApprove(selectedItem.verificationId)}
                className="min-h-11 rounded bg-emerald-800 px-5 py-2 text-base font-medium text-white"
              >
                <FormattedMessage id="verif.approveButton" />
              </Button>

              <form onSubmit={handleReject} noValidate className="space-y-3">
                <div className="space-y-1">
                  <label htmlFor="reject-reason-code" className="block text-sm font-medium">
                    <FormattedMessage id="verif.rejectReasonCodeLabel" />
                  </label>
                  <select
                    id="reject-reason-code"
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value)}
                    className="min-h-11 w-full rounded border border-slate-400 bg-white px-3 py-2 text-sm"
                  >
                    {Object.values(VERIFICATION_REJECT_REASONS).map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="reject-note" className="block text-sm font-medium">
                    <FormattedMessage id="verif.rejectNoteLabel" />
                  </label>
                  <textarea
                    id="reject-note"
                    rows={3}
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    aria-invalid={errors['reject-note'] ? 'true' : undefined}
                    aria-describedby={errors['reject-note'] ? 'reject-note-error' : undefined}
                    className="w-full rounded border border-slate-400 bg-white p-2 text-sm"
                  />
                  {errors['reject-note'] ? (
                    <p id="reject-note-error" className="text-sm font-medium text-red-700">
                      {errors['reject-note']}
                    </p>
                  ) : null}
                </div>

                <Button
                  type="submit"
                  isDisabled={submitting}
                  className="min-h-11 rounded bg-red-800 px-5 py-2 text-base font-medium text-white"
                >
                  <FormattedMessage id="verif.rejectButton" />
                </Button>
              </form>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
