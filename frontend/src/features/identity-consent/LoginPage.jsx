import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from 'react-aria-components';
import { PATTERNS } from '@divyang/shared';
import { ErrorSummary, FieldInput } from '../../components/index.js';
import { authApi } from './api.js';

export function LoginPage({ onSessionEstablished }) {
  const intl = useIntl();
  const [mode, setMode] = useState('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mobile, setMobile] = useState('');
  const [challengeId, setChallengeId] = useState(null);
  const [otp, setOtp] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handlePasswordLogin(event) {
    event.preventDefault();
    setServerError('');
    const nextErrors = {};
    const req = intl.formatMessage({ id: 'auth.errRequired' });
    if (!email.trim()) nextErrors['login-email'] = req;
    if (!password) nextErrors['login-password'] = req;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const session = await authApi.loginPassword({
        email: email.trim(),
        password,
      });
      onSessionEstablished(session);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestOtp() {
    setServerError('');
    if (!mobile.trim()) {
      setErrors({ 'login-mobile': intl.formatMessage({ id: 'auth.errRequired' }) });
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const res = await authApi.requestLoginOtp({ mobile: mobile.trim() });
      setChallengeId(res.challengeId || 'pending');
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpLogin(event) {
    event.preventDefault();
    setServerError('');
    if (!PATTERNS.OTP_6_DIGITS.test(otp.trim())) {
      setErrors({ 'login-otp': intl.formatMessage({ id: 'auth.errOtpFormat' }) });
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const session = await authApi.loginOtp({
        challengeId,
        otp: otp.trim(),
      });
      onSessionEstablished(session);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="auth.loginPageHeading" />
      </h1>

      <div
        className="flex flex-wrap gap-3"
        role="tablist"
        aria-label={intl.formatMessage({ id: 'auth.loginPageHeading' })}
      >
        <Button
          type="button"
          onPress={() => {
            setMode('password');
            setErrors({});
            setServerError('');
          }}
          aria-pressed={mode === 'password'}
          className="min-h-11 rounded border border-slate-400 px-4 py-2 text-sm font-medium"
        >
          <FormattedMessage id="auth.loginModePassword" />
        </Button>
        <Button
          type="button"
          onPress={() => {
            setMode('otp');
            setErrors({});
            setServerError('');
          }}
          aria-pressed={mode === 'otp'}
          className="min-h-11 rounded border border-slate-400 px-4 py-2 text-sm font-medium"
        >
          <FormattedMessage id="auth.loginModeOtp" />
        </Button>
      </div>

      <ErrorSummary errors={errors} serverError={serverError} />

      {mode === 'password' ? (
        <form onSubmit={handlePasswordLogin} noValidate className="space-y-4">
          <FieldInput
            id="login-email"
            labelId="auth.emailLabel"
            type="email"
            value={email}
            onChange={setEmail}
            error={errors['login-email']}
            autoComplete="email"
            required
          />
          <FieldInput
            id="login-password"
            labelId="auth.passwordLabel"
            type="password"
            value={password}
            onChange={setPassword}
            error={errors['login-password']}
            autoComplete="current-password"
            required
          />
          <Button
            type="submit"
            isDisabled={submitting}
            className="min-h-11 rounded bg-slate-900 px-5 py-2 text-base font-medium text-white"
          >
            <FormattedMessage id="auth.loginSubmitButton" />
          </Button>
        </form>
      ) : (
        <form onSubmit={handleOtpLogin} noValidate className="space-y-4">
          <FieldInput
            id="login-mobile"
            labelId="auth.mobileLabel"
            type="tel"
            value={mobile}
            onChange={setMobile}
            error={errors['login-mobile']}
            autoComplete="tel"
            required
          />
          <Button
            type="button"
            isDisabled={submitting}
            onPress={handleRequestOtp}
            className="min-h-11 rounded border border-slate-500 px-4 py-2 text-base font-medium"
          >
            <FormattedMessage id="auth.requestOtpButton" />
          </Button>

          {challengeId ? (
            <>
              <FieldInput
                id="login-otp"
                labelId="auth.otpLabel"
                value={otp}
                onChange={setOtp}
                error={errors['login-otp']}
                autoComplete="one-time-code"
                required
              />
              <Button
                type="submit"
                isDisabled={submitting}
                className="min-h-11 rounded bg-slate-900 px-5 py-2 text-base font-medium text-white"
              >
                <FormattedMessage id="auth.loginSubmitButton" />
              </Button>
            </>
          ) : null}
        </form>
      )}
    </div>
  );
}
