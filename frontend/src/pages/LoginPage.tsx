import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'PASSWORD' | 'MANAGER'>('PASSWORD');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaStep, setMfaStep] = useState(false);
  const [managerMobile, setManagerMobile] = useState('');
  const [managerOtp, setManagerOtp] = useState('');
  const [message, setMessage] = useState('');

  const handleRequestManagerOtp = async () => {
    setMessage('');
    if (!managerMobile.trim()) {
      setMessage(t('auth.requiredField'));
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ target: managerMobile.trim() }),
      });
      setMessage(`${res.message} ${t('onboarding.otpSentHint')}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to send OTP');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      if (mode === 'MANAGER') {
        const res = await apiFetch<{
          accessToken?: string;
          refreshToken?: string;
          role?: string;
          verificationState?: string;
        }>('/auth/manager/login', {
          method: 'POST',
          body: JSON.stringify({ mobile: managerMobile.trim(), otpCode: managerOtp.trim() }),
        });
        if (res.accessToken) {
          window.localStorage.setItem('divyang_token', res.accessToken);
          if (res.refreshToken) {
            window.localStorage.setItem('divyang_refresh_token', res.refreshToken);
          }
          setMessage(t('auth.loginSuccess'));
          navigate('/join/seller');
        }
        return;
      }

      const res = await apiFetch<{
        accessToken?: string;
        refreshToken?: string;
        mfaRequired?: boolean;
        role?: string;
        verificationState?: string;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          totpCode: mfaStep ? totpCode : undefined,
        }),
      });
      if (res.mfaRequired) {
        setMfaStep(true);
        return;
      }
      if (res.accessToken) {
        window.localStorage.setItem('divyang_token', res.accessToken);
        if (res.refreshToken) {
          window.localStorage.setItem('divyang_refresh_token', res.refreshToken);
        }
        setMessage(t('auth.loginSuccess'));
        if (res.role === 'SELLER_OTHER' && res.verificationState === 'DRAFT') {
          navigate('/join/seller');
        } else if (res.role === 'SELLER_APPROVED') {
          navigate('/seller/profile');
        } else if (res.role === 'ADMIN') {
          navigate('/admin/verifications');
        }
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Login failed');
    }
  };

  return (
    <section aria-labelledby="login-heading">
      <h1 id="login-heading">{t('auth.loginHeading')}</h1>
      {message && <p role="status">{message}</p>}
      <form className="form-card" onSubmit={handleSubmit}>
        {mode === 'MANAGER' ? (
          <>
            <div className="field">
              <label htmlFor="mgr-login-mobile">{t('auth.managerMobile')}</label>
              <input
                id="mgr-login-mobile"
                type="tel"
                value={managerMobile}
                onChange={(e) => setManagerMobile(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <button type="button" onClick={handleRequestManagerOtp}>
                {t('onboarding.requestOtp')}
              </button>
            </div>
            <div className="field">
              <label htmlFor="mgr-login-otp">{t('onboarding.otpLabel')}</label>
              <input
                id="mgr-login-otp"
                type="text"
                value={managerOtp}
                onChange={(e) => setManagerOtp(e.target.value)}
                required
              />
            </div>
            <button type="submit">{t('auth.managerLoginSubmit')}</button>
          </>
        ) : (
          <>
            {!mfaStep ? (
              <>
                <div className="field">
                  <label htmlFor="login-email">{t('auth.email')}</label>
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="login-password">{t('auth.password')}</label>
                  <input
                    id="login-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </>
            ) : (
              <div className="field">
                <p>{t('auth.totpPrompt')}</p>
                <label htmlFor="login-totp">{t('auth.totpCode')}</label>
                <input
                  id="login-totp"
                  type="text"
                  inputMode="numeric"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            )}
            <button type="submit">{t('auth.submitLogin')}</button>
          </>
        )}
        <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {!mfaStep && mode === 'PASSWORD' && (
            <Link to="/forgot-password">{t('auth.forgotPassword')}</Link>
          )}
          <button
            type="button"
            onClick={() => {
              setMode((prev) => (prev === 'PASSWORD' ? 'MANAGER' : 'PASSWORD'));
              setMfaStep(false);
              setMessage('');
            }}
          >
            {mode === 'PASSWORD' ? t('auth.managerLoginToggle') : t('auth.passwordLoginToggle')}
          </button>
        </div>
      </form>
    </section>
  );
}
