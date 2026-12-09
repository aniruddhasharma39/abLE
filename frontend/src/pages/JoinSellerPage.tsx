import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

const DRAFT_KEY = 'divyang_seller_draft';

interface CaptchaData {
  challengeId: string;
  promptParams: { a: number; b: number };
}

export default function JoinSellerPage() {
  const { t } = useTranslation();
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const [displayName, setDisplayName] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [managedByFlag, setManagedByFlag] = useState(false);
  const [managerName, setManagerName] = useState('');
  const [managerRelation, setManagerRelation] = useState('');
  const [managerMobile, setManagerMobile] = useState('');
  const [consentAccount, setConsentAccount] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaData | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState('');

  const refreshCaptcha = () => {
    setCaptchaAnswer('');
    void apiFetch<CaptchaData>('/auth/captcha').then(setCaptcha).catch(() => {});
  };

  useEffect(() => {
    const saved = window.localStorage.getItem(DRAFT_KEY);
    if (saved) {
      try {
        const d = JSON.parse(saved) as Record<string, string>;
        if (d.displayName) setDisplayName(d.displayName);
        if (d.dob) setDob(d.dob);
        if (d.city) setCity(d.city);
        if (d.state) setState(d.state);
      } catch {
        // ignore invalid draft
      }
    }
    refreshCaptcha();
  }, []);

  // Draft autosave every 30s (IF-UI-10, FR-ONB-03)
  useEffect(() => {
    const timer = window.setInterval(() => {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ displayName, dob, city, state }));
      setStatusMsg(t('onboarding.draftSaved'));
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [displayName, dob, city, state, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!displayName.trim()) nextErrors.displayName = t('auth.requiredField');
    if (!dob) nextErrors.dob = t('auth.requiredField');
    if (!city.trim()) nextErrors.city = t('auth.requiredField');
    if (!state.trim()) nextErrors.state = t('auth.requiredField');
    if (!consentAccount) nextErrors.consentAccount = t('auth.requiredField');
    if (!captchaAnswer.trim()) nextErrors.captchaAnswer = t('auth.requiredField');

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }

    setErrors({});
    try {
      await apiFetch('/auth/register/seller', {
        method: 'POST',
        body: JSON.stringify({
          displayName,
          dob,
          gender: gender || undefined,
          city,
          state,
          mobile: mobile || undefined,
          email: email || undefined,
          password: password || undefined,
          managedByFlag,
          managerName: managedByFlag ? managerName : undefined,
          managerRelation: managedByFlag ? managerRelation : undefined,
          managerMobile: managedByFlag ? managerMobile : undefined,
          captchaId: captcha?.challengeId ?? '',
          captchaAnswer,
          consent: { account: true, verification: true, notifications: true },
        }),
      });
      window.localStorage.removeItem(DRAFT_KEY);
      setStatusMsg(t('onboarding.draftSaved'));
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Registration failed' });
      refreshCaptcha();
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  return (
    <section aria-labelledby="seller-heading">
      <h1 id="seller-heading">{t('onboarding.sellerHeading')}</h1>
      {Object.keys(errors).length > 0 && (
        <div ref={errorSummaryRef} tabIndex={-1} className="error-summary" role="alert">
          <h2>{t('auth.errorSummaryHeading')}</h2>
          <ul>
            {Object.entries(errors).map(([k, msg]) => (
              <li key={k}>{msg}</li>
            ))}
          </ul>
        </div>
      )}
      {statusMsg && <div className="status-banner" role="status">{statusMsg}</div>}
      <form className="form-card" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="seller-name">{t('onboarding.displayName')}</label>
          <input id="seller-name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} aria-describedby={errors.displayName ? 'seller-name-err' : undefined} />
          {errors.displayName && <span id="seller-name-err" className="field-error">{errors.displayName}</span>}
        </div>
        <div className="field">
          <label htmlFor="seller-dob">{t('onboarding.dob')}</label>
          <input id="seller-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="seller-gender">{t('onboarding.gender')}</label>
          <input id="seller-gender" type="text" value={gender} onChange={(e) => setGender(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="seller-city">{t('onboarding.city')}</label>
          <input id="seller-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="seller-state">{t('onboarding.state')}</label>
          <input id="seller-state" type="text" value={state} onChange={(e) => setState(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="seller-mobile">{t('onboarding.mobile')}</label>
          <input id="seller-mobile" type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="seller-email">{t('auth.email')}</label>
          <input id="seller-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="seller-password">{t('auth.password')}</label>
          <input id="seller-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="checkbox-field">
          <input id="seller-managed" type="checkbox" checked={managedByFlag} onChange={(e) => setManagedByFlag(e.target.checked)} />
          <label htmlFor="seller-managed">{t('onboarding.managedBy')}</label>
        </div>
        {managedByFlag && (
          <>
            <div className="field">
              <label htmlFor="mgr-name">{t('onboarding.managerName')}</label>
              <input id="mgr-name" type="text" value={managerName} onChange={(e) => setManagerName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="mgr-rel">{t('onboarding.managerRelation')}</label>
              <input id="mgr-rel" type="text" value={managerRelation} onChange={(e) => setManagerRelation(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="mgr-mob">{t('onboarding.managerMobile')}</label>
              <input id="mgr-mob" type="tel" value={managerMobile} onChange={(e) => setManagerMobile(e.target.value)} />
            </div>
          </>
        )}
        {captcha && (
          <div className="field">
            <label htmlFor="seller-captcha">
              {t('auth.captchaLabel', { a: captcha.promptParams.a, b: captcha.promptParams.b })}
            </label>
            <input id="seller-captcha" type="text" value={captchaAnswer} onChange={(e) => setCaptchaAnswer(e.target.value)} />
          </div>
        )}
        <div className="checkbox-field">
          <input id="seller-consent" type="checkbox" checked={consentAccount} onChange={(e) => setConsentAccount(e.target.checked)} />
          <label htmlFor="seller-consent">{t('onboarding.consentAccount')}</label>
        </div>
        <button type="submit">{t('onboarding.submitSellerDraft')}</button>
      </form>
    </section>
  );
}
