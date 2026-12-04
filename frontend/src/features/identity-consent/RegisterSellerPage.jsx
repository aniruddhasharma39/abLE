import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from 'react-aria-components';
import { CONSENT_PURPOSES, LIMITS, PATTERNS } from '@divyang/shared';
import { ErrorSummary, FieldInput } from '../../components/index.js';
import { authApi } from './api.js';
import { OtpVerifyStep } from './OtpVerifyStep.jsx';

export function RegisterSellerPage({ locale, onSessionEstablished }) {
  const intl = useIntl();
  const [step, setStep] = useState(1);
  const [challenge, setChallenge] = useState(null);

  const [displayName, setDisplayName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consents, setConsents] = useState({
    [CONSENT_PURPOSES.PLATFORM_TERMS]: false,
    [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: false,
    [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: false,
    [CONSENT_PURPOSES.DISABILITY_VERIFICATION]: false,
  });

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function validateStep(targetStep) {
    const nextErrors = {};
    const req = intl.formatMessage({ id: 'auth.errRequired' });

    if (targetStep === 1) {
      if (!displayName.trim()) nextErrors['seller-name'] = req;
      if (!dateOfBirth.trim()) nextErrors['seller-dob'] = req;
      if (!city.trim()) nextErrors['seller-city'] = req;
      if (!stateName.trim()) nextErrors['seller-state'] = req;
    }

    if (targetStep === 2) {
      if (!email.trim() && !mobile.trim()) {
        nextErrors['seller-mobile'] = intl.formatMessage({ id: 'auth.errContactRequired' });
      }
      if (email.trim()) {
        if (
          password.length < LIMITS.PASSWORD_MIN ||
          !PATTERNS.PASSWORD_LETTER.test(password) ||
          !PATTERNS.PASSWORD_DIGIT.test(password)
        ) {
          nextErrors['seller-password'] = intl.formatMessage({ id: 'auth.errPasswordPolicy' });
        }
      }
    }

    if (targetStep === 3) {
      if (
        !consents[CONSENT_PURPOSES.PLATFORM_TERMS] ||
        !consents[CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK] ||
        !consents[CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING] ||
        !consents[CONSENT_PURPOSES.DISABILITY_VERIFICATION]
      ) {
        nextErrors['seller-consent-terms'] = intl.formatMessage({ id: 'auth.errConsentRequired' });
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setServerError('');
    if (!validateStep(3)) return;

    setSubmitting(true);
    try {
      const payload = {
        displayName: displayName.trim(),
        dateOfBirth: dateOfBirth.trim(),
        city: city.trim(),
        state: stateName.trim(),
        preferredLanguage: locale,
        consents,
      };
      if (gender.trim()) payload.gender = gender.trim();
      if (mobile.trim()) payload.mobile = mobile.trim();
      if (email.trim()) {
        payload.email = email.trim();
        payload.password = password;
      }

      const res = await authApi.registerSeller(payload);
      setChallenge(res.verificationChallenge);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (challenge) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="auth.sellerPageHeading" />
        </h1>
        <OtpVerifyStep challenge={challenge} onVerified={onSessionEstablished} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="auth.sellerPageHeading" />
      </h1>
      <p className="text-sm font-medium text-slate-700" aria-live="polite">
        <FormattedMessage id="auth.stepIndicator" values={{ current: step, total: 3 }} />
      </p>
      <ErrorSummary errors={errors} serverError={serverError} />

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {step === 1 ? (
          <>
            <FieldInput
              id="seller-name"
              labelId="auth.displayNameLabel"
              value={displayName}
              onChange={setDisplayName}
              error={errors['seller-name']}
              autoComplete="name"
              required
            />
            <FieldInput
              id="seller-dob"
              labelId="auth.dobLabel"
              type="date"
              value={dateOfBirth}
              onChange={setDateOfBirth}
              error={errors['seller-dob']}
              autoComplete="bday"
              required
            />
            <FieldInput
              id="seller-gender"
              labelId="auth.genderLabel"
              value={gender}
              onChange={setGender}
            />
            <FieldInput
              id="seller-city"
              labelId="auth.cityLabel"
              value={city}
              onChange={setCity}
              error={errors['seller-city']}
              required
            />
            <FieldInput
              id="seller-state"
              labelId="auth.stateLabel"
              value={stateName}
              onChange={setStateName}
              error={errors['seller-state']}
              required
            />
            <Button
              type="button"
              onPress={() => {
                if (validateStep(1)) setStep(2);
              }}
              className="min-h-11 rounded bg-slate-900 px-5 py-2 text-base font-medium text-white"
            >
              <FormattedMessage id="auth.nextStep" />
            </Button>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <FieldInput
              id="seller-mobile"
              labelId="auth.mobileLabel"
              type="tel"
              value={mobile}
              onChange={setMobile}
              error={errors['seller-mobile']}
              autoComplete="tel"
            />
            <FieldInput
              id="seller-email"
              labelId="auth.emailLabel"
              type="email"
              value={email}
              onChange={setEmail}
              error={errors['seller-email']}
              autoComplete="email"
            />
            <FieldInput
              id="seller-password"
              labelId="auth.passwordLabel"
              type="password"
              value={password}
              onChange={setPassword}
              error={errors['seller-password']}
              autoComplete="new-password"
            />
            <div className="flex gap-3">
              <Button
                type="button"
                onPress={() => {
                  setErrors({});
                  setStep(1);
                }}
                className="min-h-11 rounded border border-slate-500 px-5 py-2 text-base font-medium"
              >
                <FormattedMessage id="auth.prevStep" />
              </Button>
              <Button
                type="button"
                onPress={() => {
                  if (validateStep(2)) setStep(3);
                }}
                className="min-h-11 rounded bg-slate-900 px-5 py-2 text-base font-medium text-white"
              >
                <FormattedMessage id="auth.nextStep" />
              </Button>
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <fieldset className="space-y-3 rounded border border-slate-300 p-4">
              <legend className="px-1 text-base font-semibold">
                <FormattedMessage id="auth.consentSectionHeading" />
              </legend>
              <label className="flex min-h-11 items-start gap-3">
                <input
                  id="seller-consent-terms"
                  type="checkbox"
                  checked={consents[CONSENT_PURPOSES.PLATFORM_TERMS]}
                  onChange={(e) =>
                    setConsents((c) => ({
                      ...c,
                      [CONSENT_PURPOSES.PLATFORM_TERMS]: e.target.checked,
                    }))
                  }
                  className="mt-1 h-5 w-5"
                />
                <span>
                  <FormattedMessage id="auth.consentTerms" />
                </span>
              </label>
              <label className="flex min-h-11 items-start gap-3">
                <input
                  type="checkbox"
                  checked={consents[CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]}
                  onChange={(e) =>
                    setConsents((c) => ({
                      ...c,
                      [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: e.target.checked,
                    }))
                  }
                  className="mt-1 h-5 w-5"
                />
                <span>
                  <FormattedMessage id="auth.consentNonTransactional" />
                </span>
              </label>
              <label className="flex min-h-11 items-start gap-3">
                <input
                  type="checkbox"
                  checked={consents[CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]}
                  onChange={(e) =>
                    setConsents((c) => ({
                      ...c,
                      [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: e.target.checked,
                    }))
                  }
                  className="mt-1 h-5 w-5"
                />
                <span>
                  <FormattedMessage id="auth.consentDataProcessing" />
                </span>
              </label>
              <label className="flex min-h-11 items-start gap-3">
                <input
                  type="checkbox"
                  checked={consents[CONSENT_PURPOSES.DISABILITY_VERIFICATION]}
                  onChange={(e) =>
                    setConsents((c) => ({
                      ...c,
                      [CONSENT_PURPOSES.DISABILITY_VERIFICATION]: e.target.checked,
                    }))
                  }
                  className="mt-1 h-5 w-5"
                />
                <span>
                  <FormattedMessage id="auth.consentDisabilityVerification" />
                </span>
              </label>
            </fieldset>

            <div className="flex gap-3">
              <Button
                type="button"
                onPress={() => {
                  setErrors({});
                  setStep(2);
                }}
                className="min-h-11 rounded border border-slate-500 px-5 py-2 text-base font-medium"
              >
                <FormattedMessage id="auth.prevStep" />
              </Button>
              <Button
                type="submit"
                isDisabled={submitting}
                className="min-h-11 rounded bg-slate-900 px-5 py-2 text-base font-medium text-white"
              >
                <FormattedMessage id="auth.submitRegister" />
              </Button>
            </div>
          </>
        ) : null}
      </form>
    </div>
  );
}
