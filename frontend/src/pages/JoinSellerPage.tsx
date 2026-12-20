import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

const DRAFT_KEY = 'divyang_seller_draft';

interface CaptchaData {
  challengeId: string;
  promptParams: { a: number; b: number };
}

interface SellerDraftData {
  step?: number;
  displayName?: string;
  dob?: string;
  gender?: string;
  city?: string;
  state?: string;
  mobile?: string;
  email?: string;
  managedByFlag?: boolean;
  managerName?: string;
  managerRelation?: string;
  managerMobile?: string;
  verificationState?: string;
}

export default function JoinSellerPage() {
  const { t } = useTranslation();
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<number>(1);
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
  const [otpCode, setOtpCode] = useState('');
  const [verificationState, setVerificationState] = useState<string>('DRAFT');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState('');

  const refreshCaptcha = () => {
    setCaptchaAnswer('');
    void apiFetch<CaptchaData>('/auth/captcha').then(setCaptcha).catch(() => {});
  };

  useEffect(() => {
    let savedStep = 1;
    const saved = window.localStorage.getItem(DRAFT_KEY);
    if (saved) {
      try {
        const d = JSON.parse(saved) as SellerDraftData;
        if (d.displayName) setDisplayName(d.displayName);
        if (d.dob) setDob(d.dob);
        if (d.gender) setGender(d.gender);
        if (d.city) setCity(d.city);
        if (d.state) setState(d.state);
        if (d.mobile) setMobile(d.mobile);
        if (d.email) setEmail(d.email);
        if (typeof d.managedByFlag === 'boolean') setManagedByFlag(d.managedByFlag);
        if (d.managerName) setManagerName(d.managerName);
        if (d.managerRelation) setManagerRelation(d.managerRelation);
        if (d.managerMobile) setManagerMobile(d.managerMobile);
        if (d.step && d.step >= 1 && d.step <= 3) {
          savedStep = d.step;
          setStep(d.step);
        }
      } catch {
        // ignore invalid draft
      }
    }

    const token = window.localStorage.getItem('divyang_token');
    if (token) {
      void apiFetch<SellerDraftData>('/auth/seller/draft', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((d) => {
          if (d.displayName) setDisplayName(d.displayName);
          if (d.dob) setDob(d.dob);
          if (d.gender) setGender(d.gender);
          if (d.city) setCity(d.city);
          if (d.state) setState(d.state);
          if (d.mobile) setMobile(d.mobile);
          if (d.email) setEmail(d.email);
          if (typeof d.managedByFlag === 'boolean') setManagedByFlag(d.managedByFlag);
          if (d.managerName) setManagerName(d.managerName);
          if (d.managerRelation) setManagerRelation(d.managerRelation);
          if (d.managerMobile) setManagerMobile(d.managerMobile);
          if (d.verificationState) setVerificationState(d.verificationState);
          if (savedStep < 3) setStep(3);
          setStatusMsg(t('onboarding.draftSaved'));
        })
        .catch(() => {});
    }

    refreshCaptcha();
  }, [t]);

  // Immediate draft persistence on field/step changes
  useEffect(() => {
    const payload: SellerDraftData = {
      step,
      displayName,
      dob,
      gender,
      city,
      state,
      mobile,
      email,
      managedByFlag,
      managerName,
      managerRelation,
      managerMobile,
    };
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
  }, [step, displayName, dob, gender, city, state, mobile, email, managedByFlag, managerName, managerRelation, managerMobile]);

  // Draft autosave indicator every 30s (IF-UI-10, FR-ONB-03)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setStatusMsg(t('onboarding.draftSaved'));
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [t]);

  const handleStep1Next = () => {
    const nextErrors: Record<string, string> = {};
    const req = (labelKey: string) => `${t(labelKey)}: ${t('auth.requiredField')}`;
    if (!displayName.trim()) nextErrors.displayName = req('onboarding.displayName');
    if (!dob) nextErrors.dob = req('onboarding.dob');
    if (!city.trim()) nextErrors.city = req('onboarding.city');
    if (!state.trim()) nextErrors.state = req('onboarding.state');

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }
    setErrors({});
    setStep(2);
    setStatusMsg(t('onboarding.draftSaved'));
  };

  const handleRequestOtp = async () => {
    const target = email.trim() || mobile.trim();
    if (!target) {
      setErrors({ contact: t('onboarding.contactRequired') });
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }
    setErrors({});
    try {
      const res = await apiFetch<{ message: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ target, purpose: 'REGISTER' }),
      });
      setStatusMsg(`${res.message} ${t('onboarding.otpSentHint')}`);
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to send OTP' });
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = window.localStorage.getItem('divyang_token');
    const nextErrors: Record<string, string> = {};
    const req = (labelKey: string) => `${t(labelKey)}: ${t('auth.requiredField')}`;
    if (!displayName.trim()) nextErrors.displayName = req('onboarding.displayName');
    if (!dob) nextErrors.dob = req('onboarding.dob');
    if (!city.trim()) nextErrors.city = req('onboarding.city');
    if (!state.trim()) nextErrors.state = req('onboarding.state');
    if (!email.trim() && !mobile.trim()) {
      nextErrors.contact = t('onboarding.contactRequired');
    }
    if (managedByFlag && (!managerName.trim() || !managerRelation.trim() || !managerMobile.trim())) {
      nextErrors.manager = 'Manager name, relationship, and mobile are required.';
    }
    if (!token) {
      if (!consentAccount) nextErrors.consentAccount = req('onboarding.consentAccount');
      if (!captchaAnswer.trim()) nextErrors.captchaAnswer = `Security check: ${t('auth.requiredField')}`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }

    setErrors({});
    try {
      if (token) {
        await apiFetch('/auth/seller/draft', {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            displayName,
            dob,
            gender: gender || undefined,
            city,
            state,
            managedByFlag,
            managerName: managedByFlag ? managerName : undefined,
            managerRelation: managedByFlag ? managerRelation : undefined,
            managerMobile: managedByFlag ? managerMobile : undefined,
          }),
        });
      } else {
        const res = await apiFetch<{ accessToken?: string; refreshToken?: string; verificationState?: string }>('/auth/register/seller', {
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
            otpCode: otpCode.trim() || undefined,
            managedByFlag,
            managerName: managedByFlag ? managerName : undefined,
            managerRelation: managedByFlag ? managerRelation : undefined,
            managerMobile: managedByFlag ? managerMobile : undefined,
            captchaId: captcha?.challengeId ?? '',
            captchaAnswer,
            consent: { account: true, verification: true, notifications: true },
          }),
        });
        if (res.accessToken) {
          window.localStorage.setItem('divyang_token', res.accessToken);
        }
        if (res.refreshToken) {
          window.localStorage.setItem('divyang_refresh_token', res.refreshToken);
        }
        if (res.verificationState) {
          setVerificationState(res.verificationState);
        }
      }
      setStep(3);
      setStatusMsg(t('onboarding.draftSaved'));
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Registration failed' });
      refreshCaptcha();
      setTimeout(() => errorSummaryRef.current?.focus(), 0);
    }
  };

  return (
    <section aria-labelledby="seller-heading" className="auth-page-shell">
      <div className="auth-page-topbar">
        <Link to="/join" className="btn sec btn-sm">
          ← Back
        </Link>
        <Link to="/join/buyer" className="muted auth-switch-link">
          Join as Buyer instead
        </Link>
      </div>
      <h1 id="seller-heading" className="auth-page-title">{t('onboarding.sellerHeading')}</h1>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '8px' }}>
        <span style={{ fontSize: '0.88rem', color: 'var(--body)', fontWeight: 500 }}>
          {t('onboarding.stepProgress', { step })}
        </span>
        <span className="draft-pill">{t('onboarding.statusLabel')}: {verificationState}</span>
      </div>
      <div className="stepper-bar" aria-hidden="true">
        {[
          { num: 1, label: '1. Basic Details' },
          { num: 2, label: '2. Contact & Verify' },
          { num: 3, label: '3. Review Draft' },
        ].map((s) => (
          <div
            key={s.num}
            className={`stepper-item${step === s.num ? ' is-active' : step > s.num ? ' is-done' : ''}`}
          >
            <div className="stepper-track" />
            <span className="stepper-label">{s.label}</span>
          </div>
        ))}
      </div>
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
        {step === 1 && (
          <>
            <div className="field">
              <label htmlFor="seller-name">{t('onboarding.displayName')}</label>
              <input id="seller-name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="seller-dob">{t('onboarding.dob')}</label>
                <input id="seller-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="seller-gender">{t('onboarding.gender')}</label>
                <input id="seller-gender" type="text" value={gender} onChange={(e) => setGender(e.target.value)} />
              </div>
            </div>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="seller-city">{t('onboarding.city')}</label>
                <input id="seller-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="seller-state">{t('onboarding.state')}</label>
                <input id="seller-state" type="text" value={state} onChange={(e) => setState(e.target.value)} />
              </div>
            </div>
            <button type="button" className="btn auth-submit-btn" onClick={handleStep1Next}>
              {t('onboarding.saveAndContinue')}
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="seller-email">{t('auth.email')}</label>
                <input id="seller-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="seller-mobile">{t('onboarding.mobile')}</label>
                <input id="seller-mobile" type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} />
              </div>
            </div>
            {!window.localStorage.getItem('divyang_token') && (
              <div className="otp-inline-row">
                <div className="field">
                  <label htmlFor="seller-otp">{t('onboarding.otpLabel')}</label>
                  <input id="seller-otp" type="text" value={otpCode} onChange={(e) => setOtpCode(e.target.value)} />
                </div>
                <button type="button" className="btn sec" onClick={handleRequestOtp}>
                  {t('onboarding.requestOtp')}
                </button>
              </div>
            )}
            <div className="field">
              <label htmlFor="seller-password">{t('auth.password')}</label>
              <input id="seller-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="checkbox-field">
              <input id="seller-managed" type="checkbox" checked={managedByFlag} onChange={(e) => setManagedByFlag(e.target.checked)} />
              <label htmlFor="seller-managed">{t('onboarding.managedBy')}</label>
            </div>
            {managedByFlag && (
              <div className="form-grid-2">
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
              </div>
            )}
            {!window.localStorage.getItem('divyang_token') && captcha && (
              <div className="auth-inset-box">
                <div className="field">
                  <label htmlFor="seller-captcha">
                    {t('auth.captchaLabel', { a: captcha.promptParams.a, b: captcha.promptParams.b })}
                  </label>
                  <input id="seller-captcha" type="text" value={captchaAnswer} onChange={(e) => setCaptchaAnswer(e.target.value)} />
                </div>
                <div className="checkbox-field">
                  <input id="seller-consent" type="checkbox" checked={consentAccount} onChange={(e) => setConsentAccount(e.target.checked)} />
                  <label htmlFor="seller-consent">{t('onboarding.consentAccount')}</label>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button type="button" className="btn sec" onClick={() => setStep(1)}>
                ← {t('onboarding.back')}
              </button>
              <button type="submit" className="btn" style={{ flex: 1 }}>
                {t('onboarding.submitSellerDraft')}
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 style={{ margin: 0 }}>{t('onboarding.draftSummary')}</h2>
            <div className="auth-inset-box">
              <p style={{ margin: 0 }}>
                <strong>{t('onboarding.displayName')}:</strong> {displayName}
              </p>
              <p style={{ margin: 0 }}>
                <strong>{t('onboarding.city')}:</strong> {city}, {state}
              </p>
              <p style={{ margin: 0 }}>
                <strong>{t('onboarding.statusLabel')}:</strong> {verificationState}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
              <button type="button" className="btn sec" onClick={() => setStep(2)}>
                {t('onboarding.editDetails')}
              </button>
              <Link to="/seller/verification" className="btn" style={{ flex: 1 }}>
                {t('onboarding.continueToUdid')} →
              </Link>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}
