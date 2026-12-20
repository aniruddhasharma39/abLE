import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch, notifyActivityUpdated } from '../api/client';
import { useToast } from './ToastContext';

interface InquiryFormProps {
  sellerId: string;
  listingId?: string;
  listingType?: 'PRODUCT' | 'SERVICE';
  resubmitOfInquiryId?: string;
  embedded?: boolean;
  hideHeading?: boolean;
  onSubmitted?: () => void;
}

export function InquiryForm({
  sellerId,
  listingId,
  listingType = 'PRODUCT',
  resubmitOfInquiryId,
  embedded = false,
  hideHeading = false,
  onSubmitted,
}: InquiryFormProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const errorRef = useRef<HTMLDivElement>(null);
  const [needType, setNeedType] = useState<'INDIVIDUAL' | 'CORPORATE'>('INDIVIDUAL');
  const [orgName, setOrgName] = useState('');
  const [designation, setDesignation] = useState('');
  const [gstin, setGstin] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [eventDate, setEventDate] = useState('');
  const [locationCity, setLocationCity] = useState('');
  const [locationState, setLocationState] = useState('');
  const [budgetInr, setBudgetInr] = useState('');
  const [preferredChannel, setPreferredChannel] = useState<'phone' | 'email' | 'whatsapp'>('email');
  const [message, setMessage] = useState('');
  const [consentToShare, setConsentToShare] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;
  if (!token) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch<{ inquiryId: string; moqWarning?: string }>('/inquiries', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          sellerId,
          listingId: listingId ?? null,
          needType,
          quantity: listingType === 'PRODUCT' ? Number(quantity || 1) : null,
          eventDate: listingType === 'SERVICE' ? eventDate : null,
          locationCity,
          locationState,
          budgetInr: budgetInr.trim() ? Number(budgetInr) : null,
          message,
          preferredChannel,
          orgName: needType === 'CORPORATE' ? orgName : null,
          designation: needType === 'CORPORATE' ? designation : null,
          gstin: needType === 'CORPORATE' && gstin.trim() ? gstin.trim() : null,
          consentToShare,
          resubmitOfInquiryId: resubmitOfInquiryId ?? null,
        }),
      });
      const successText = res.moqWarning
        ? `${t('inquiries.submittedSuccess')} ${res.moqWarning}`
        : t('inquiries.submittedSuccess');
      setStatusMsg(successText);
      showToast(successText);
      notifyActivityUpdated();
      setMessage('');
      onSubmitted?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('auth.requiredField');
      setErrorMsg(msg);
      showToast(msg);
      setTimeout(() => errorRef.current?.focus(), 0);
    }
  };

  return (
    <section
      aria-labelledby={hideHeading ? undefined : 'inquiry-form-heading'}
      className={embedded || hideHeading ? undefined : 'form-card'}
      style={embedded || hideHeading ? undefined : { marginTop: '20px' }}
    >
      {!hideHeading && (
        <h2 id="inquiry-form-heading" style={embedded ? { marginTop: 0, marginBottom: '12px' } : undefined}>
          {t('inquiries.formHeading')}
        </h2>
      )}
      {errorMsg && (
        <div ref={errorRef} tabIndex={-1} className="error-summary" role="alert">
          <p>{errorMsg}</p>
        </div>
      )}
      {statusMsg && <div className="status-banner" role="status">{statusMsg}</div>}
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="inq-need">{t('inquiries.needType')}</label>
          <select id="inq-need" value={needType} onChange={(e) => setNeedType(e.target.value as 'INDIVIDUAL' | 'CORPORATE')}>
            <option value="INDIVIDUAL">{t('inquiries.individual')}</option>
            <option value="CORPORATE">{t('inquiries.corporate')}</option>
          </select>
        </div>
        {needType === 'CORPORATE' && (
          <>
            <div className="field">
              <label htmlFor="inq-org">{t('inquiries.orgName')}</label>
              <input id="inq-org" type="text" value={orgName} onChange={(e) => setOrgName(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="inq-desig">{t('inquiries.designation')}</label>
              <input id="inq-desig" type="text" value={designation} onChange={(e) => setDesignation(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="inq-gstin">{t('inquiries.gstin')}</label>
              <input id="inq-gstin" type="text" value={gstin} onChange={(e) => setGstin(e.target.value)} />
            </div>
          </>
        )}
        {listingType === 'PRODUCT' ? (
          <div className="field">
            <label htmlFor="inq-qty">{t('inquiries.quantity')}</label>
            <input id="inq-qty" type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
          </div>
        ) : (
          <div className="field">
            <label htmlFor="inq-date">{t('inquiries.eventDate')}</label>
            <input id="inq-date" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} required />
          </div>
        )}
        <div className="field">
          <label htmlFor="inq-city">{t('inquiries.city')}</label>
          <input id="inq-city" type="text" value={locationCity} onChange={(e) => setLocationCity(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="inq-state">{t('inquiries.state')}</label>
          <input id="inq-state" type="text" value={locationState} onChange={(e) => setLocationState(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="inq-budget">{t('inquiries.budgetInr')}</label>
          <input id="inq-budget" type="number" min={1} value={budgetInr} onChange={(e) => setBudgetInr(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="inq-chan">{t('inquiries.preferredChannel')}</label>
          <select id="inq-chan" value={preferredChannel} onChange={(e) => setPreferredChannel(e.target.value as 'phone' | 'email' | 'whatsapp')}>
            <option value="email">{t('inquiries.channelEmail')}</option>
            <option value="phone">{t('inquiries.channelPhone')}</option>
            <option value="whatsapp">{t('inquiries.channelWhatsapp')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="inq-msg">{t('inquiries.message')}</label>
          <textarea id="inq-msg" rows={4} minLength={30} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} required />
        </div>
        <div className="checkbox-field">
          <input id="inq-consent" type="checkbox" checked={consentToShare} onChange={(e) => setConsentToShare(e.target.checked)} required />
          <label htmlFor="inq-consent">{t('inquiries.consentShare')}</label>
        </div>
        <button type="submit">{t('inquiries.submitBtn')}</button>
      </form>
    </section>
  );
}
