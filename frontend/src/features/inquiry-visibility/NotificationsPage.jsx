import { useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Button } from 'react-aria-components';
import { inquiryApi } from './api.js';

export function NotificationsPage({ session }) {
  const [notifications, setNotifications] = useState([]);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    if (!session?.accessToken) {
      return undefined;
    }
    inquiryApi
      .listNotifications(session.accessToken)
      .then((res) => {
        if (active) setNotifications(res.notifications || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.accessToken, reloadTick]);

  if (!session?.accessToken) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="notif.heading" />
        </h1>
        <p className="rounded border border-slate-300 bg-slate-50 p-4" role="status">
          <FormattedMessage id="notif.authRequired" />
        </p>
      </section>
    );
  }

  async function markRead(id) {
    await inquiryApi.markNotificationRead(session.accessToken, id);
    setReloadTick((t) => t + 1);
  }

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="notif.heading" />
      </h1>

      {notifications.length === 0 ? (
        <p className="rounded border border-slate-200 p-4 text-slate-700">
          <FormattedMessage id="notif.empty" />
        </p>
      ) : (
        <ul className="space-y-3">
          {notifications.map((n) => (
            <li key={n.notificationId} className="space-y-2 rounded border border-slate-300 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{n.title}</h2>
                {n.readAt ? (
                  <span className="rounded border border-slate-300 px-2 py-1 text-xs">
                    <FormattedMessage id="notif.readLabel" />
                  </span>
                ) : (
                  <Button
                    type="button"
                    onPress={() => markRead(n.notificationId)}
                    className="min-h-11 rounded border border-slate-900 px-3 py-1 text-xs font-medium"
                  >
                    <FormattedMessage id="notif.markReadButton" />
                  </Button>
                )}
              </div>
              <p className="text-sm text-slate-800">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
