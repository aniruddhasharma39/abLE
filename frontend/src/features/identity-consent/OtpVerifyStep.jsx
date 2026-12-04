import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from 'react-aria-components';
import { PATTERNS } from '@divyang/shared';
import { ErrorSummary, FieldInput } from '../../components/index.js';
import { authApi } from './api.js';

export function OtpVerifyStep({ challenge, onVerified }) {
  const intl = useIntl();
  const [otp, setOtp] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setServerError('');
    if (!PATTERNS.OTP_6_DIGITS.test(otp.trim())) {
      setErrors({ 'verify-otp': intl.formatMessage({ id: 'auth.errOtpFormat' }) });
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const session = await authApi.verifyChannel({
        challengeId: challenge.challengeId,
        otp: otp.trim(),
      });
      onVerified(session);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="verify-channel-heading" className="space-y-4">
      <h2 id="verify-channel-heading" className="text-xl font-semibold">
        <FormattedMessage id="auth.verifyChannelHeading" />
      </h2>
      <p className="text-sm text-slate-700">
        <FormattedMessage id="auth.verifyChannelHelp" />
      </p>
      <ErrorSummary errors={errors} serverError={serverError} />
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FieldInput
          id="verify-otp"
          labelId="auth.otpLabel"
          value={otp}
          onChange={setOtp}
          error={errors['verify-otp']}
          autoComplete="one-time-code"
          required
        />
        <Button
          type="submit"
          isDisabled={submitting}
          className="min-h-11 rounded bg-slate-900 px-5 py-2 text-base font-medium text-white"
        >
          <FormattedMessage id="auth.verifySubmit" />
        </Button>
      </form>
    </section>
  );
}
