import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

interface RequireCapabilityProps {
  capability: string;
  children: ReactNode;
}

export function RequireCapability({ capability, children }: RequireCapabilityProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const [status, setStatus] = useState<'loading' | 'allowed' | 'denied'>('loading');

  useEffect(() => {
    setStatus('loading');
    const token = window.localStorage.getItem('divyang_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    void apiFetch<{ allowed: boolean }>(
      `/auth/authorize?capability=${encodeURIComponent(capability)}&path=${encodeURIComponent(location.pathname)}`,
      { headers },
    )
      .then(() => setStatus('allowed'))
      .catch(() => setStatus('denied'));
  }, [capability, location.pathname]);

  if (status === 'loading') {
    return <p>{t('rbac.checking')}</p>;
  }

  if (status === 'denied') {
    return (
      <section aria-labelledby="forbidden-heading" role="alert">
        <h1 id="forbidden-heading">{t('rbac.deniedHeading')}</h1>
        <p>{t('rbac.deniedBody')}</p>
        <p>
          <Link to="/">{t('rbac.returnHome')}</Link>
        </p>
      </section>
    );
  }

  return <>{children}</>;
}
