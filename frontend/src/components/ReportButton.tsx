import { useState, type FormEvent } from 'react';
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
    <div style={{ marginTop: '12px' }}>
      <button
        type="button"
        className="btn o"
        style={{ width: '100%' }}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        {t('mod.reportOpenBtn')}
      </button>

      <div aria-live="polite">
        {statusMessage && <p role="status">{statusMessage}</p>}
        {errorMessage && <p role="alert">{errorMessage}</p>}
      </div>

      {open && (
        <form
          onSubmit={handleSubmit}
          className="card"
          style={{ marginTop: '8px', maxWidth: '480px' }}
        >
          <h3>{t('mod.reportHeading')}</h3>
          <div className="form-group">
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
          <div className="form-group">
            <label htmlFor={noteId}>{t('mod.noteLabel')}</label>
            <textarea
              id={noteId}
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="nav-links">
            <button type="submit" disabled={submitting}>
              {t('mod.submitReport')}
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              {t('mod.cancel')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
