import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

export default function LoginPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, totpCode: totpCode || undefined }),
      });
      window.localStorage.setItem('divyang_token', res.accessToken);
      setMessage(t('auth.loginSuccess'));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Login failed');
    }
  };

  return (
    <section aria-labelledby="login-heading">
      <h1 id="login-heading">{t('auth.loginHeading')}</h1>
      {message && <p role="status">{message}</p>}
      <form className="form-card" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="login-email">{t('auth.email')}</label>
          <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="login-password">{t('auth.password')}</label>
          <input id="login-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="login-totp">{t('auth.totpCode')}</label>
          <input id="login-totp" type="text" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} />
        </div>
        <button type="submit">{t('auth.submitLogin')}</button>
      </form>
    </section>
  );
}
