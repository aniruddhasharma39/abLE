import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

export default function SellerVerificationPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<string>('DRAFT');
  const [maskedUdid, setMaskedUdid] = useState<string | null>(null);
  const [udidNumber, setUdidNumber] = useState('');
  const [documentType, setDocumentType] = useState<'UDID_CARD' | 'DISABILITY_CERTIFICATE'>('UDID_CARD');
  const [validityType, setValidityType] = useState<'PERMANENT' | 'TEMPORARY'>('PERMANENT');
  const [validUntil, setValidUntil] = useState('');
  const [isManagerSession, setIsManagerSession] = useState(false);
  const [message, setMessage] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  useEffect(() => {
    if (!token) return;
    void apiFetch<{ verificationState: string; maskedUdid: string | null; isManagerSession?: boolean }>('/seller/udid/status', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        setStatus(res.verificationState);
        setMaskedUdid(res.maskedUdid);
        setIsManagerSession(Boolean(res.isManagerSession));
      })
      .catch(() => {});
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      const res = await apiFetch<{ verificationState: string; maskedUdid: string }>('/seller/udid/submit', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          udidNumber,
          documentType,
          validityType,
          validUntil: validityType === 'TEMPORARY' ? validUntil : undefined,
          fileBase64: btoa('%PDF-1.4\n%dev-placeholder'),
        }),
      });
      setStatus(res.verificationState);
      setMaskedUdid(res.maskedUdid);
      setMessage(t('udid.turnaround'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Submission failed');
    }
  };

  return (
    <section aria-labelledby="udid-heading">
      <h1 id="udid-heading">{t('udid.sellerHeading')}</h1>
      <div className="card" style={{ marginBottom: '20px' }}>
        <p>
          <strong>{t('udid.statusLabel')}:</strong> {status}
        </p>
        {status === 'APPROVED' && <p>{t('udid.verifiedBadge')}</p>}
        {maskedUdid && (
          <p>
            <strong>{t('udid.maskedUdid')}:</strong> {maskedUdid}
          </p>
        )}
        <p>{t('udid.turnaround')}</p>
      </div>
      {isManagerSession && (
        <div className="error-summary" role="alert">
          <p>{t('udid.managerBlocked')}</p>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      <form className="form-card" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="udid-num">{t('udid.udidNumber')}</label>
          <input id="udid-num" type="text" value={udidNumber} onChange={(e) => setUdidNumber(e.target.value)} disabled={isManagerSession} required />
        </div>
        <div className="field">
          <label htmlFor="udid-doc-type">{t('udid.documentType')}</label>
          <select id="udid-doc-type" value={documentType} onChange={(e) => setDocumentType(e.target.value as 'UDID_CARD' | 'DISABILITY_CERTIFICATE')}>
            <option value="UDID_CARD">{t('udid.udidCard')}</option>
            <option value="DISABILITY_CERTIFICATE">{t('udid.disabilityCert')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="udid-val-type">{t('udid.validityType')}</label>
          <select id="udid-val-type" value={validityType} onChange={(e) => setValidityType(e.target.value as 'PERMANENT' | 'TEMPORARY')}>
            <option value="PERMANENT">{t('udid.permanent')}</option>
            <option value="TEMPORARY">{t('udid.temporary')}</option>
          </select>
        </div>
        {validityType === 'TEMPORARY' && (
          <div className="field">
            <label htmlFor="udid-expiry">{t('udid.validUntil')}</label>
            <input id="udid-expiry" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} required />
          </div>
        )}
        <button type="submit" disabled={isManagerSession}>{t('udid.submit')}</button>
      </form>
    </section>
  );
}
