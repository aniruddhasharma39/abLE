import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from 'react-aria-components';
import { BUYER_TYPES, CONSENT_PURPOSES, LIMITS, PATTERNS } from '@divyang/shared';
import { ErrorSummary, FieldInput } from '../../components/index.js';
import { authApi } from './api.js';
import { OtpVerifyStep } from './OtpVerifyStep.jsx';

export function RegisterBuyerPage({ locale, onSessionEstablished }) {
  const intl = useIntl();
  const [step, setStep] = useState(1);
  const [challenge, setChallenge] = useState(null);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [buyerType, setBuyerType] = useState(BUYER_TYPES.INDIVIDUAL);
  const [orgName, setOrgName] = useState('');
  const [gstin, setGstin] = useState('');
  const [designation, setDesignation] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [consents, setConsents] = useState({
    [CONSENT_PURPOSES.PLATFORM_TERMS]: false,
    [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: false,
    [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: false,
  });

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function validateStep(targetStep) {
    const nextErrors = {};
    const req = intl.formatMessage({ id: 'auth.errRequired' });

    if (targetStep === 1) {
      if (!displayName.trim()) nextErrors['buyer-name'] = req;
      if (!email.trim() && !mobile.trim()) {
        nextErrors['buyer-email'] = intl.formatMessage({ id: 'auth.errContactRequired' });
      }
      if (email.trim()) {
        if (
          password.length < LIMITS.PASSWORD_MIN ||
          !PATTERNS.PASSWORD_LETTER.test(password) ||
          !PATTERNS.PASSWORD_DIGIT.test(password)
        ) {
          nextErrors['buyer-password'] = intl.formatMessage({ id: 'auth.errPasswordPolicy' });
        }
      }
    }

    if (targetStep === 2) {
      if (!city.trim()) nextErrors['buyer-city'] = req;
      if (!stateName.trim()) nextErrors['buyer-state'] = req;
      if (buyerType === BUYER_TYPES.CORPORATE && !orgName.trim()) {
        nextErrors['buyer-org'] = req;
      }
    }

    if (targetStep === 3) {
      if (
        !consents[CONSENT_PURPOSES.PLATFORM_TERMS] ||
        !consents[CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK] ||
        !consents[CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]
      ) {
        nextErrors['buyer-consent-terms'] = intl.formatMessage({ id: 'auth.errConsentRequired' });
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleRegister(event) {
    event.preventDefault();
    setServerError('');
    if (!validateStep(3)) return;

    setSubmitting(true);
    try {
      const payload = {
        displayName: displayName.trim(),
        buyerType,
        city: city.trim(),
        state: stateName.trim(),
        preferredLanguage: locale,
        consents,
      };
      if (email.trim()) {
        payload.email = email.trim();
        payload.password = password;
      }
      if (mobile.trim()) payload.mobile = mobile.trim();
      if (buyerType === BUYER_TYPES.CORPORATE) {
        payload.orgName = orgName.trim();
        if (gstin.trim()) payload.gstin = gstin.trim().toUpperCase();
        if (designation.trim()) payload.designation = designation.trim();
      }

      const res = await authApi.registerBuyer(payload);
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
          <FormattedMessage id="auth.buyerPageHeading" />
        </h1>
        <OtpVerifyStep challenge={challenge} onVerified={onSessionEstablished} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="auth.buyerPageHeading" />
      </h1>
      <p className="text-sm font-medium text-slate-700" aria-live="polite">
        <FormattedMessage id="auth.stepIndicator" values={{ current: step, total: 3 }} />
      </p>
      <ErrorSummary errors={errors} serverError={serverError} />

      <form onSubmit={handleRegister} noValidate className="space-y-4">
        {step === 1 ? (
          <>
            <FieldInput
              id="buyer-name"
              labelId="auth.displayNameLabel"
              value={displayName}
              onChange={setDisplayName}
              error={errors['buyer-name']}
              autoComplete="name"
              required
            />
            <FieldInput
              id="buyer-mobile"
              labelId="auth.mobileLabel"
              type="tel"
              value={mobile}
              onChange={setMobile}
              error={errors['buyer-mobile']}
              autoComplete="tel"
            />
            <FieldInput
              id="buyer-email"
              labelId="auth.emailLabel"
              type="email"
              value={email}
              onChange={setEmail}
              error={errors['buyer-email']}
              autoComplete="email"
            />
            <FieldInput
              id="buyer-password"
              labelId="auth.passwordLabel"
              type="password"
              value={password}
              onChange={setPassword}
              error={errors['buyer-password']}
              autoComplete="new-password"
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
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-900">
                <FormattedMessage id="auth.buyerTypeLabel" />
              </legend>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="radio"
                  name="buyerType"
                  checked={buyerType === BUYER_TYPES.INDIVIDUAL}
                  onChange={() => setBuyerType(BUYER_TYPES.INDIVIDUAL)}
                />
                <FormattedMessage id="auth.buyerTypeIndividual" />
              </label>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="radio"
                  name="buyerType"
                  checked={buyerType === BUYER_TYPES.CORPORATE}
                  onChange={() => setBuyerType(BUYER_TYPES.CORPORATE)}
                />
                <FormattedMessage id="auth.buyerTypeCorporate" />
              </label>
            </fieldset>

            {buyerType === BUYER_TYPES.CORPORATE ? (
              <>
                <FieldInput
                  id="buyer-org"
                  labelId="auth.orgNameLabel"
                  value={orgName}
                  onChange={setOrgName}
                  error={errors['buyer-org']}
                  autoComplete="organization"
                  required
                />
                <FieldInput
                  id="buyer-designation"
                  labelId="auth.designationLabel"
                  value={designation}
                  onChange={setDesignation}
                  autoComplete="organization-title"
                />
                <FieldInput
                  id="buyer-gstin"
                  labelId="auth.gstinLabel"
                  value={gstin}
                  onChange={setGstin}
                />
              </>
            ) : null}

            <FieldInput
              id="buyer-city"
              labelId="auth.cityLabel"
              value={city}
              onChange={setCity}
              error={errors['buyer-city']}
              required
            />
            <FieldInput
              id="buyer-state"
              labelId="auth.stateLabel"
              value={stateName}
              onChange={setStateName}
              error={errors['buyer-state']}
              required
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
                  id="buyer-consent-terms"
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
