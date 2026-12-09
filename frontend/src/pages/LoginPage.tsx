import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaStep, setMfaStep] = useState(false);
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      const res = await apiFetch<{
        accessToken?: string;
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
        setMessage(t('auth.loginSuccess'));
        if (res.role === 'SELLER_OTHER' && res.verificationState === 'DRAFT') {
          navigate('/join/seller');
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
        {!mfaStep && (
          <p style={{ marginTop: '12px' }}>
            <Link to="/forgot-password">Forgot Password?</Link>
          </p>
        )}
      </form>
    </section>
  );
}
