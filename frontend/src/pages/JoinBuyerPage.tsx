import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

interface CaptchaData {
  challengeId: string;
  promptParams: { a: number; b: number };
}

export default function JoinBuyerPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [buyerType, setBuyerType] = useState<'INDIVIDUAL' | 'CORPORATE'>('INDIVIDUAL');
  const [orgName, setOrgName] = useState('');
  const [gstin, setGstin] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [consentAccount, setConsentAccount] = useState(false);
  const [consentNotifications, setConsentNotifications] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaData | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState('');

  const refreshCaptcha = () => {
    setCaptchaAnswer('');
    void apiFetch<CaptchaData>('/auth/captcha').then(setCaptcha).catch(() => {});
  };

  useEffect(() => {
    refreshCaptcha();
  }, []);

  const handleRequestOtp = async () => {
    const target = email.trim() || mobile.trim();
    if (!target) {
      setErrors({ contact: 'Provide either an email or mobile number before requesting OTP.' });
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }
    setErrors({});
    try {
      const res = await apiFetch<{ message: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ target }),
      });
      setStatusMsg(`${res.message} ${t('onboarding.otpSentHint')}`);
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to send OTP' });
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    const req = (labelKey: string) => `${t(labelKey)}: ${t('auth.requiredField')}`;
    if (!displayName.trim()) nextErrors.displayName = req('onboarding.displayName');
    if (!email.trim() && !mobile.trim()) {
      nextErrors.contact = t('onboarding.contactRequired');
    }
    if (!city.trim()) nextErrors.city = req('onboarding.city');
    if (!state.trim()) nextErrors.state = req('onboarding.state');
    if (buyerType === 'CORPORATE' && !orgName.trim()) nextErrors.orgName = req('onboarding.orgName');
    if (!consentAccount) nextErrors.consentAccount = req('onboarding.consentAccount');
    if (!captchaAnswer.trim()) nextErrors.captchaAnswer = `Security check: ${t('auth.requiredField')}`;

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }

    setErrors({});
    try {
      const res = await apiFetch<{ message: string; accessToken?: string; refreshToken?: string }>('/auth/register/buyer', {
        method: 'POST',
        body: JSON.stringify({
          displayName,
          email: email || undefined,
          mobile: mobile || undefined,
          password: password || undefined,
          buyerType,
          orgName: orgName || undefined,
          gstin: gstin || undefined,
          city,
          state,
          otpCode: otpCode.trim() || undefined,
          captchaId: captcha?.challengeId ?? '',
          captchaAnswer,
          consent: { account: true, verification: false, notifications: consentNotifications },
        }),
      });
      if (res.accessToken) {
        window.localStorage.setItem('divyang_token', res.accessToken);
        if (res.refreshToken) {
          window.localStorage.setItem('divyang_refresh_token', res.refreshToken);
        }
        setStatusMsg(res.message);
        navigate('/');
      } else {
        setStatusMsg(res.message);
      }
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Registration failed' });
      refreshCaptcha();
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  return (
    <section aria-labelledby="buyer-heading" className="auth-page-shell">
      <div className="auth-page-topbar">
        <Link to="/join" className="btn sec btn-sm">
          ← Back
        </Link>
        <Link to="/join/seller" className="muted auth-switch-link">
          Join as Seller instead
        </Link>
      </div>
      <h1 id="buyer-heading" className="auth-page-title">{t('onboarding.buyerHeading')}</h1>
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
      <form className="auth-form-card" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="buyer-name">{t('onboarding.displayName')}</label>
          <input
            id="buyer-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            aria-describedby={errors.displayName ? 'buyer-name-err' : undefined}
          />
          {errors.displayName && <span id="buyer-name-err" className="field-error">{errors.displayName}</span>}
        </div>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="buyer-email">{t('auth.email')}</label>
            <input id="buyer-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="buyer-mobile">{t('onboarding.mobile')}</label>
            <input id="buyer-mobile" type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} />
          </div>
        </div>
        <div className="otp-inline-row">
          <div className="field">
            <label htmlFor="buyer-otp">{t('onboarding.otpLabel')}</label>
            <input id="buyer-otp" type="text" value={otpCode} onChange={(e) => setOtpCode(e.target.value)} />
          </div>
          <button type="button" className="btn sec" onClick={handleRequestOtp}>
            {t('onboarding.requestOtp')}
          </button>
        </div>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="buyer-password">{t('auth.password')}</label>
            <input id="buyer-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="buyer-type">{t('onboarding.buyerType')}</label>
            <select id="buyer-type" value={buyerType} onChange={(e) => setBuyerType(e.target.value as 'INDIVIDUAL' | 'CORPORATE')}>
              <option value="INDIVIDUAL">{t('onboarding.individual')}</option>
              <option value="CORPORATE">{t('onboarding.corporate')}</option>
            </select>
          </div>
        </div>
        {buyerType === 'CORPORATE' && (
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="buyer-org">{t('onboarding.orgName')}</label>
              <input
                id="buyer-org"
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                aria-invalid={Boolean(errors.orgName)}
                aria-describedby={errors.orgName ? 'buyer-org-err' : undefined}
              />
              {errors.orgName && <span id="buyer-org-err" className="field-error">{errors.orgName}</span>}
            </div>
            <div className="field">
              <label htmlFor="buyer-gstin">{t('onboarding.gstin')}</label>
              <input id="buyer-gstin" type="text" value={gstin} onChange={(e) => setGstin(e.target.value)} />
            </div>
          </div>
        )}
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="buyer-city">{t('onboarding.city')}</label>
            <input id="buyer-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} aria-describedby={errors.city ? 'buyer-city-err' : undefined} />
            {errors.city && <span id="buyer-city-err" className="field-error">{errors.city}</span>}
          </div>
          <div className="field">
            <label htmlFor="buyer-state">{t('onboarding.state')}</label>
            <input id="buyer-state" type="text" value={state} onChange={(e) => setState(e.target.value)} aria-describedby={errors.state ? 'buyer-state-err' : undefined} />
            {errors.state && <span id="buyer-state-err" className="field-error">{errors.state}</span>}
          </div>
        </div>
        <div className="auth-inset-box">
          {captcha && (
            <div className="field">
              <label htmlFor="buyer-captcha">
                {t('auth.captchaLabel', { a: captcha.promptParams.a, b: captcha.promptParams.b })}
              </label>
              <input id="buyer-captcha" type="text" value={captchaAnswer} onChange={(e) => setCaptchaAnswer(e.target.value)} />
            </div>
          )}
          <div className="checkbox-field">
            <input id="buyer-consent-acc" type="checkbox" checked={consentAccount} onChange={(e) => setConsentAccount(e.target.checked)} />
            <label htmlFor="buyer-consent-acc">{t('onboarding.consentAccount')}</label>
          </div>
          <div className="checkbox-field">
            <input id="buyer-consent-notif" type="checkbox" checked={consentNotifications} onChange={(e) => setConsentNotifications(e.target.checked)} />
            <label htmlFor="buyer-consent-notif">{t('onboarding.consentNotifications')}</label>
          </div>
        </div>
        <button type="submit" className="btn auth-submit-btn">{t('onboarding.submitBuyer')}</button>
      </form>
    </section>
  );
}
