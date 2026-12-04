import { useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Button } from 'react-aria-components';
import { authApi } from './api.js';

export function AccountPage({ session, onSignOut }) {
  const [consents, setConsents] = useState([]);

  useEffect(() => {
    let active = true;
    if (!session?.accessToken) {
      return undefined;
    }
    authApi
      .consents(session.accessToken)
      .then((res) => {
        if (active) setConsents(res.consents || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.accessToken]);

  if (!session) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="auth.accountPageHeading" />
        </h1>
        <p className="text-base text-slate-700">
          <FormattedMessage id="auth.signedOutNotice" />
        </p>
      </div>
    );
  }

  const { user } = session;

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="auth.accountPageHeading" />
      </h1>

      <dl className="divide-y divide-slate-200 rounded border border-slate-300 bg-slate-50 p-4">
        <div className="flex justify-between py-2">
          <dt className="font-medium text-slate-700">
            <FormattedMessage id="auth.displayNameLabel" />
          </dt>
          <dd className="text-slate-900">{user.displayName}</dd>
        </div>
        <div className="flex justify-between py-2">
          <dt className="font-medium text-slate-700">
            <FormattedMessage id="auth.roleLabel" />
          </dt>
          <dd className="font-semibold text-slate-900">{user.role}</dd>
        </div>
        <div className="flex justify-between py-2">
          <dt className="font-medium text-slate-700">
            <FormattedMessage id="auth.statusLabel" />
          </dt>
          <dd className="text-slate-900">{user.accountStatus}</dd>
        </div>
        {user.sellerVerificationState ? (
          <div className="flex justify-between py-2">
            <dt className="font-medium text-slate-700">
              <FormattedMessage id="auth.verificationStateLabel" />
            </dt>
            <dd className="font-semibold text-slate-900">{user.sellerVerificationState}</dd>
          </div>
        ) : null}
      </dl>

      <section aria-labelledby="consents-heading" className="space-y-2">
        <h2 id="consents-heading" className="text-lg font-semibold">
          <FormattedMessage id="auth.consentsHeading" />
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {consents.map((c) => (
            <li key={c.consentId}>
              {c.purpose} ({c.noticeVersion})
            </li>
          ))}
        </ul>
      </section>

      <Button
        type="button"
        onPress={async () => {
          await authApi.logout(session.accessToken).catch(() => {});
          onSignOut();
        }}
        className="min-h-11 rounded border border-slate-500 px-5 py-2 text-base font-medium"
      >
        <FormattedMessage id="auth.logoutButton" />
      </Button>
    </div>
  );
}
