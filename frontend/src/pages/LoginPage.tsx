import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { useToast } from '../components/ToastContext';

export default function LoginPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'PASSWORD' | 'OTP' | 'MANAGER'>('PASSWORD');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpTarget, setOtpTarget] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [managerMobile, setManagerMobile] = useState('');
  const [managerOtp, setManagerOtp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');

  const handleRequestOtp = async (target: string, purpose: 'LOGIN' | 'REGISTER') => {
    setMessage('');
    if (!target.trim()) {
      setMessage(t('onboarding.contactRequired'));
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ target: target.trim(), purpose }),
      });
      setMessage(`${res.message} ${t('onboarding.otpSentHint')}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to send OTP');
    }
  };

  const handleAuthSuccess = (res: {
    accessToken?: string;
    refreshToken?: string;
    role?: string;
    verificationState?: string;
    adminScope?: string | null;
  }) => {
    if (!res.accessToken) return;
    window.localStorage.setItem('divyang_token', res.accessToken);
    if (res.refreshToken) {
      window.localStorage.setItem('divyang_refresh_token', res.refreshToken);
    }
    if (res.adminScope) {
      window.localStorage.setItem('divyang_admin_scope', res.adminScope);
    } else {
      window.localStorage.removeItem('divyang_admin_scope');
    }
    setMessage(t('auth.loginSuccess'));
    showToast(t('auth.loginSuccess'));
    window.dispatchEvent(new Event('storage'));
    if (res.role === 'SELLER_OTHER' && res.verificationState === 'DRAFT') {
      navigate('/join/seller');
    } else if (res.role === 'SELLER_APPROVED') {
      navigate('/seller/profile');
    } else if (res.role === 'ADMIN') {
      if (res.adminScope === 'MODERATOR') {
        navigate('/admin/moderation');
      } else {
        navigate('/admin/verifications');
      }
    } else if (res.role === 'BUYER') {
      navigate('/');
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
        handleAuthSuccess(res);
        if (res.accessToken) navigate('/join/seller');
        return;
      }

      if (mode === 'OTP') {
        const res = await apiFetch<{
          accessToken?: string;
          refreshToken?: string;
          role?: string;
          verificationState?: string;
        }>('/auth/otp/login', {
          method: 'POST',
          body: JSON.stringify({ target: otpTarget.trim(), otpCode: otpCode.trim() }),
        });
        handleAuthSuccess(res);
        return;
      }

      const res = await apiFetch<{
        accessToken?: string;
        refreshToken?: string;
        role?: string;
        verificationState?: string;
        adminScope?: string | null;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
        }),
      });
      handleAuthSuccess(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setMessage(msg);
      showToast(msg);
    }
  };

  return (
    <section aria-labelledby="login-heading" className="login-page-shell">
      <div className="login-card">
        <div className="login-card-head">
          <h1 id="login-heading" className="login-title">
            {t('auth.loginHeading')}
          </h1>
          <p className="login-subtitle">
            Welcome back. Access your verified marketplace account.
          </p>
        </div>

        {message && (
          <div className="error-summary" role="status" style={{ marginBottom: '4px' }}>
            <p style={{ margin: 0 }}>{message}</p>
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit}>
          {mode === 'MANAGER' ? (
            <>
              <div className="field">
                <label htmlFor="mgr-login-mobile">{t('auth.managerMobile')}</label>
                <input
                  id="mgr-login-mobile"
                  type="tel"
                  placeholder="9876543210"
                  value={managerMobile}
                  onChange={(e) => setManagerMobile(e.target.value)}
                  required
                />
              </div>
              <div className="otp-inline-row">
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
                <button type="button" className="btn sec" onClick={() => handleRequestOtp(managerMobile, 'LOGIN')}>
                  {t('onboarding.requestOtp')}
                </button>
              </div>
              <button type="submit" className="btn auth-submit-btn">
                {t('auth.managerLoginSubmit')}
              </button>
            </>
          ) : mode === 'OTP' ? (
            <>
              <div className="field">
                <label htmlFor="otp-login-target">{t('auth.otpTargetLabel')}</label>
                <input
                  id="otp-login-target"
                  type="text"
                  autoComplete="username"
                  placeholder="name@example.com or 9876543210"
                  value={otpTarget}
                  onChange={(e) => setOtpTarget(e.target.value)}
                  required
                />
              </div>
              <div className="otp-inline-row">
                <div className="field">
                  <label htmlFor="otp-login-code">{t('onboarding.otpLabel')}</label>
                  <input
                    id="otp-login-code"
                    type="text"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    required
                  />
                </div>
                <button type="button" className="btn sec" onClick={() => handleRequestOtp(otpTarget, 'LOGIN')}>
                  {t('onboarding.requestOtp')}
                </button>
              </div>
              <button type="submit" className="btn auth-submit-btn">
                {t('auth.mobileOtpSubmit')}
              </button>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="login-email">{t('auth.email')}</label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <div className="login-label-row">
                  <label htmlFor="login-password">{t('auth.password')}</label>
                  <Link to="/forgot-password" className="login-forgot-link">
                    {t('auth.forgotPassword')}
                  </Link>
                </div>
                <div className="password-input-wrap">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((p) => !p)}
                  >
                    {showPassword ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
              <button type="submit" className="btn auth-submit-btn">
                {t('auth.submitLogin')}
              </button>
            </>
          )}
        </form>

        <div className="login-or-divider" aria-hidden="true">
          <span>OR</span>
        </div>

        <div className="login-alt-actions">
          {mode !== 'OTP' && (
            <button
              type="button"
              className="btn sec login-alt-btn"
              onClick={() => {
                setMode('OTP');
                setMessage('');
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              <span>{t('auth.mobileOtpToggle')}</span>
            </button>
          )}
          {mode !== 'MANAGER' && (
            <button
              type="button"
              className="btn sec login-alt-btn"
              onClick={() => {
                setMode('MANAGER');
                setMessage('');
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <span>{t('auth.managerLoginToggle')}</span>
            </button>
          )}
          {mode !== 'PASSWORD' && (
            <button
              type="button"
              className="btn sec login-alt-btn"
              onClick={() => {
                setMode('PASSWORD');
                setMessage('');
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>{t('auth.passwordLoginToggle')}</span>
            </button>
          )}
        </div>

        <p className="login-footer-cta">
          New to Prism? <Link to="/join">Join as Buyer or Seller</Link>
        </p>
      </div>
    </section>
  );
}
