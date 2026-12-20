import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { useToast } from './ToastContext';

export interface ReportButtonProps {
  targetType: 'USER' | 'LISTING' | 'INQUIRY' | 'PROFILE';
  targetId: string;
}

const REASON_CODES = [
  'FRAUD',
  'FAKE_DISABILITY_CLAIM',
  'ABUSIVE',
  'INAPPROPRIATE_CONTENT',
  'SPAM',
  'IP_VIOLATION',
  'CHILD_SAFETY',
  'OTHER',
] as const;

export function ReportButton({ targetType, targetId }: ReportButtonProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState<(typeof REASON_CODES)[number]>('SPAM');
  const [note, setNote] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectId = `report-reason-${targetType}-${targetId}`;
  const noteId = `report-note-${targetType}-${targetId}`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const token = window.localStorage.getItem('divyang_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await apiFetch<{ referenceCode: string }>('/reports', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          targetType,
          targetId,
          reasonCode,
          note: note.trim() || undefined,
        }),
      });
      const successMsg = t('mod.reportSuccess', { ref: res.referenceCode });
      setStatusMessage(successMsg);
      showToast(successMsg);
      setNote('');
      setOpen(false);
    } catch {
      const errMsg = t('mod.reportFailed');
      setErrorMessage(errMsg);
      showToast(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ marginTop: '8px', textAlign: 'center' }}>
      <button
        type="button"
        className="report-subtle-btn"
        onClick={() => setOpen(true)}
        aria-expanded={open}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
          <line x1="4" y1="22" x2="4" y2="15" />
        </svg>
        <span>{t('mod.reportOpenBtn')}</span>
      </button>

      <div aria-live="polite">
        {statusMessage && <p role="status" style={{ fontSize: '0.84rem', marginTop: '6px' }}>{statusMessage}</p>}
        {errorMessage && <p role="alert" className="field-error" style={{ marginTop: '6px' }}>{errorMessage}</p>}
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="admin-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={t('mod.reportHeading')}
            onClick={() => setOpen(false)}
          >
            <form
              onSubmit={handleSubmit}
              className="admin-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="admin-modal-head">
                <h2>{t('mod.reportHeading')}</h2>
                <button
                  type="button"
                  className="ib"
                  aria-label={t('mod.cancel')}
                  onClick={() => setOpen(false)}
                >
                  ✕
                </button>
              </div>
              <div className="field">
                <label htmlFor={selectId}>{t('mod.reasonLabel')}</label>
                <select
                  id={selectId}
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value as (typeof REASON_CODES)[number])}
                >
                  {REASON_CODES.map((code) => (
                    <option key={code} value={code}>
                      {t(`mod.reasons.${code}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor={noteId}>{t('mod.noteLabel')}</label>
                <textarea
                  id={noteId}
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                />
              </div>
              <div className="admin-modal-footer">
                <button type="button" className="btn sec" onClick={() => setOpen(false)}>
                  {t('mod.cancel')}
                </button>
                <button type="submit" className="btn" disabled={submitting}>
                  {t('mod.reportSubmitBtn')}
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </div>
  );
}
