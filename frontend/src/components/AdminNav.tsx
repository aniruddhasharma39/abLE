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
    <nav className="admin-nav-strip" aria-label={t('admin.consoleBtn')}>
      {canReview && (
        <NavLink to="/admin/verifications" className="chip">
          {t('admin.navSellerApprovals')}
        </NavLink>
      )}
      {canModerate && (
        <>
          <NavLink to="/admin/moderation" className="chip">
            {t('admin.navComplaints')}
          </NavLink>
          <NavLink to="/admin/categories" className="chip">
            {t('admin.navCategories')}
          </NavLink>
        </>
      )}
      {isSuper && (
        <>
          <NavLink to="/admin/users" className="chip">
            {t('admin.navUsers')}
          </NavLink>
          <NavLink to="/admin/analytics" className="chip">
            {t('admin.navAnalytics')}
          </NavLink>
          <NavLink to="/admin/audit-logs" className="chip">
            {t('admin.navAuditLogs')}
          </NavLink>
        </>
      )}
    </nav>
  );
}
