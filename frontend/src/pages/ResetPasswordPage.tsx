import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api/client';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [validating, setValidating] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setError('This password reset link is invalid.');
      setValidating(false);
      return;
    }
    void apiFetch<{ valid: boolean }>(`/auth/password-reset/validate?token=${encodeURIComponent(token)}`)
      .then(() => {
        setTokenValid(true);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'This password reset link has expired or has already been used.');
      })
      .finally(() => setValidating(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ message: string }>('/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      });
      setMessage(res.message);
      setTokenValid(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    }
  };

  return (
    <section aria-labelledby="reset-heading">
      <h1 id="reset-heading">Reset Password</h1>
      {validating && <p>Validating reset link...</p>}
      {error && (
        <div className="error-summary" role="alert">
          <p>{error}</p>
        </div>
      )}
      {message && (
        <p role="status">
          {message} <Link to="/login">Log In</Link>
        </p>
      )}
      {!validating && tokenValid && (
        <form className="form-card" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="reset-password">New Password (min 10 chars, 1 letter, 1 digit)</label>
            <input
              id="reset-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit">Update Password</button>
        </form>
      )}
    </section>
  );
}
