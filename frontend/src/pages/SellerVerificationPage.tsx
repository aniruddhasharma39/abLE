import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { useToast } from '../components/ToastContext';

export default function SellerVerificationPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [status, setStatus] = useState<string>('DRAFT');
  const [maskedUdid, setMaskedUdid] = useState<string | null>(null);
  const [udidNumber, setUdidNumber] = useState('');
  const [documentType, setDocumentType] = useState<'UDID_CARD' | 'DISABILITY_CERTIFICATE'>('UDID_CARD');
  const [validityType, setValidityType] = useState<'PERMANENT' | 'TEMPORARY'>('PERMANENT');
  const [validUntil, setValidUntil] = useState('');
  const [fileBase64, setFileBase64] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [imageQualityScore, setImageQualityScore] = useState<number | undefined>(undefined);
  const [isManagerSession, setIsManagerSession] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    file?: string;
    udidNumber?: string;
    validUntil?: string;
  }>({});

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

  const computeImageBlurScore = (dataUrl: string): Promise<number | undefined> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 400;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
          const w = Math.max(3, Math.round(img.width * scale));
          const h = Math.max(3, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(undefined);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const { data } = ctx.getImageData(0, 0, w, h);
          const gray = new Float64Array(w * h);
          for (let i = 0; i < w * h; i++) {
            const r = data[i * 4] ?? 0;
            const g = data[i * 4 + 1] ?? 0;
            const b = data[i * 4 + 2] ?? 0;
            gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
          }
          let sum = 0;
          let sumSq = 0;
          let count = 0;
          for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
              const idx = y * w + x;
              const lap =
                gray[idx - w]! +
                gray[idx + w]! +
                gray[idx - 1]! +
                gray[idx + 1]! -
                4 * gray[idx]!;
              sum += lap;
              sumSq += lap * lap;
              count++;
            }
          }
          if (count === 0) {
            resolve(undefined);
            return;
          }
          const mean = sum / count;
          const variance = sumSq / count - mean * mean;
          resolve(Math.round(variance * 100) / 100);
        } catch {
          resolve(undefined);
        }
      };
      img.onerror = () => resolve(undefined);
      img.src = dataUrl;
    });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    setMessage('');
    setFieldErrors((prev) => ({ ...prev, file: undefined }));
    const file = e.target.files?.[0];
    if (!file) {
      setFileBase64('');
      setFileName('');
      setImageQualityScore(undefined);
      setUploadStatus('No document selected.');
      return;
    }
    setFileName(file.name);
    setUploadStatus(`Reading and validating ${file.name}...`);
    if (file.size > 5 * 1024 * 1024) {
      const msg = 'File exceeds the 5 MB size limit. Please upload a smaller PDF, JPG, or PNG.';
      setFileBase64('');
      setImageQualityScore(undefined);
      setErrorMsg(msg);
      setFieldErrors((prev) => ({ ...prev, file: msg }));
      setUploadStatus(`Upload rejected: ${msg}`);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] ?? '' : '';
      setFileBase64(base64);
      if (file.type.startsWith('image/') && result) {
        const score = await computeImageBlurScore(result);
        setImageQualityScore(score);
        if (score !== undefined && score < 20) {
          const msg = 'Document image is too blurry to read. Please upload a clear, sharp photo or scan.';
          setErrorMsg(msg);
          setFieldErrors((prev) => ({ ...prev, file: msg }));
          setUploadStatus(`Upload rejected: ${msg}`);
          return;
        }
      } else {
        setImageQualityScore(undefined);
      }
      setUploadStatus(`Document ${file.name} is ready for submission.`);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErrorMsg('');
    setMessage('');
    setFieldErrors({});
    if (!fileBase64) {
      const msg = 'Please upload a valid UDID document (PDF, JPG, or PNG, max 5 MB).';
      setErrorMsg(msg);
      setFieldErrors({ file: msg });
      return;
    }
    setUploadStatus('Submitting UDID verification...');
    try {
      const res = await apiFetch<{ verificationState: string; maskedUdid: string }>('/seller/udid/submit', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          udidNumber,
          documentType,
          validityType,
          validUntil: validityType === 'TEMPORARY' ? validUntil : undefined,
          fileBase64,
          imageQualityScore,
        }),
      });
      setStatus(res.verificationState);
      setMaskedUdid(res.maskedUdid);
      setMessage(t('udid.turnaround'));
      setUploadStatus('UDID verification submitted successfully.');
      showToast('UDID verification submitted.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Submission failed';
      setErrorMsg(msg);
      setUploadStatus(`Submission failed: ${msg}`);
      showToast(msg);
      if (msg.toLowerCase().includes('expiry')) {
        setFieldErrors({ validUntil: msg });
      } else if (msg.toLowerCase().includes('udid')) {
        setFieldErrors({ udidNumber: msg });
      } else if (msg.toLowerCase().includes('file') || msg.toLowerCase().includes('blur') || msg.toLowerCase().includes('5 mb')) {
        setFieldErrors({ file: msg });
      }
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
        {status === 'UDID_EXPIRED' && (
          <p role="status">
            <strong>UDID Renewal Required:</strong> Your Temporary UDID has expired. Upload a renewed document below to restore your Approved status.
          </p>
        )}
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
      {errorMsg && (
        <div className="error-summary" role="alert">
          <p>{errorMsg}</p>
        </div>
      )}
      {uploadStatus && <p role="status" aria-live="polite">{uploadStatus}</p>}
      {message && <p role="status">{message}</p>}
      <form className="form-card" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="udid-file">{t('udid.fileLabel')}</label>
          <input
            id="udid-file"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={handleFileChange}
            disabled={isManagerSession}
            aria-invalid={Boolean(fieldErrors.file)}
            aria-describedby={fieldErrors.file ? 'udid-file-error' : undefined}
          />
          {fileName && <p><small>{fileName}</small></p>}
          {fieldErrors.file && (
            <p id="udid-file-error" className="error-text" role="alert">
              {fieldErrors.file}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="udid-num">{t('udid.udidNumber')}</label>
          <input
            id="udid-num"
            type="text"
            value={udidNumber}
            onChange={(e) => setUdidNumber(e.target.value)}
            disabled={isManagerSession}
            aria-invalid={Boolean(fieldErrors.udidNumber)}
            aria-describedby={fieldErrors.udidNumber ? 'udid-num-error' : undefined}
            required
          />
          {fieldErrors.udidNumber && (
            <p id="udid-num-error" className="error-text" role="alert">
              {fieldErrors.udidNumber}
            </p>
          )}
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
            <input
              id="udid-expiry"
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              aria-invalid={Boolean(fieldErrors.validUntil)}
              aria-describedby={fieldErrors.validUntil ? 'udid-expiry-error' : undefined}
              required
            />
            {fieldErrors.validUntil && (
              <p id="udid-expiry-error" className="error-text" role="alert">
                {fieldErrors.validUntil}
              </p>
            )}
          </div>
        )}
        <button type="submit" disabled={isManagerSession}>{t('udid.submit')}</button>
      </form>
    </section>
  );
}
