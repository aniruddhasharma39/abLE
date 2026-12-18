import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch, ensureValidAccessToken } from '../api/client';

interface RequireCapabilityProps {
  capability: string;
  children: ReactNode;
}

export function RequireCapability({ capability, children }: RequireCapabilityProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const [status, setStatus] = useState<'loading' | 'allowed' | 'denied'>('loading');

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    void (async () => {
      const token = await ensureValidAccessToken();
      if (cancelled) return;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      try {
        await apiFetch<{ allowed: boolean }>(
          `/auth/authorize?capability=${encodeURIComponent(capability)}&path=${encodeURIComponent(location.pathname)}`,
          { headers },
        );
        if (!cancelled) setStatus('allowed');
      } catch {
        if (!cancelled) setStatus('denied');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [capability, location.pathname]);

  if (status === 'loading') {
    return <p>{t('rbac.checking')}</p>;
  }

  if (status === 'denied') {
    const hasToken = typeof window !== 'undefined' && Boolean(window.localStorage.getItem('divyang_token'));
    return (
      <section aria-labelledby="forbidden-heading" role="alert">
        <h1 id="forbidden-heading">{t('rbac.deniedHeading')}</h1>
        <p className="m">{t('rbac.deniedBody')}</p>
        <div className="row" style={{ marginTop: '16px' }}>
          {!hasToken && (
            <Link to="/login" className="btn">
              {t('nav.login')}
            </Link>
          )}
          <Link to="/" className="btn o">
            {t('rbac.returnHome')}
          </Link>
        </div>
      </section>
    );
  }

  return <>{children}</>;
}
