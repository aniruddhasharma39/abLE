import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

function getCurrentAdminScope(): string {
  if (typeof window === 'undefined') return 'SUPER_ADMIN';
  return window.localStorage.getItem('divyang_admin_scope') || 'SUPER_ADMIN';
}

export function AdminNav() {
  const { t } = useTranslation();
  const scope = getCurrentAdminScope();

  const canReview = scope === 'SUPER_ADMIN' || scope === 'REVIEWER';
  const canModerate = scope === 'SUPER_ADMIN' || scope === 'MODERATOR';
  const isSuper = scope === 'SUPER_ADMIN';

  return (
    <div className="admin-subnav-wrap">
      <nav className="admin-subnav" aria-label={t('admin.consoleBtn')}>
        {canReview && (
          <NavLink to="/admin/verifications" className="admin-subnav-link">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>{t('admin.navSellerApprovals')}</span>
          </NavLink>
        )}
        {canModerate && (
          <>
            <NavLink to="/admin/moderation" className="admin-subnav-link">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                <path d="M12 9v4" />
                <path d="M12 17h.01" />
              </svg>
              <span>{t('admin.navComplaints')}</span>
            </NavLink>
            <NavLink to="/admin/categories" className="admin-subnav-link">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
                <path d="M7 7h.01" />
              </svg>
              <span>{t('admin.navCategories')}</span>
            </NavLink>
          </>
        )}
        {isSuper && (
          <>
            <NavLink to="/admin/users" className="admin-subnav-link">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <span>{t('admin.navUsers')}</span>
            </NavLink>
            <NavLink to="/admin/analytics" className="admin-subnav-link">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 3v18h18" />
                <path d="m19 9-5 5-4-4-3 3" />
              </svg>
              <span>{t('admin.navAnalytics')}</span>
            </NavLink>
            <NavLink to="/admin/audit-logs" className="admin-subnav-link">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <path d="M14 2v6h6" />
                <path d="M16 13H8" />
                <path d="M16 17H8" />
              </svg>
              <span>{t('admin.navAuditLogs')}</span>
            </NavLink>
          </>
        )}
      </nav>
    </div>
  );
}
