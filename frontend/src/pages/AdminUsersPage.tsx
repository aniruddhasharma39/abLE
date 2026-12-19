import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AdminNav } from '../components/AdminNav';
import { useToast } from '../components/ToastContext';

interface AdminUserRow {
  userId: string;
  displayName: string;
  role: string;
  adminScope: string | null;
  accountStatus: string;
  verificationState: string | null;
  city: string | null;
  state: string | null;
  createdAt: string;
  historyCount: number;
}

interface UserHistoryResponse {
  user: {
    userId: string;
    displayName: string;
    role: string;
    accountStatus: string;
    verificationState: string | null;
  };
  history: Array<{
    historyId: string;
    action: string;
    reason: string;
    suspendUntil: string | null;
    createdAt: string;
    adminName: string;
  }>;
  reports: Array<{
    reportId: string;
    referenceCode: string;
    reasonCode: string;
    priority: string;
    status: string;
    openedAt: string;
  }>;
}

export default function AdminUsersPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkAction, setBulkAction] = useState<'SUSPEND' | 'REINSTATE' | 'REMOVE'>('SUSPEND');
  const [bulkReason, setBulkReason] = useState('');
  const [bulkConfirmed, setBulkConfirmed] = useState(false);
  const [historyData, setHistoryData] = useState<UserHistoryResponse | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadUsers = useCallback(async () => {
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const qs = new URLSearchParams();
    if (roleFilter !== 'ALL') qs.set('role', roleFilter);
    if (statusFilter !== 'ALL') qs.set('status', statusFilter);
    if (searchQuery.trim()) qs.set('q', searchQuery.trim());

    try {
      const res = await apiFetch<{ items: AdminUserRow[] }>(
        `/admin/users${qs.toString() ? `?${qs.toString()}` : ''}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setUsers(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load users');
    }
  }, [roleFilter, statusFilter, searchQuery]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const selectedList = Object.entries(selectedIds)
    .filter(([, checked]) => checked)
    .map(([id]) => id);

  const handleBulkSubmit = async () => {
    setFeedback('');
    setErrorMsg('');
    if (selectedList.length === 0) {
      setErrorMsg('Select at least one user account first.');
      return;
    }
    if (selectedList.length > 100) {
      setErrorMsg('At most 100 users may be processed in a single bulk action.');
      return;
    }
    if (!bulkConfirmed || bulkReason.trim().length < 3) {
      setErrorMsg('Please confirm the action and provide a mandatory reason.');
      return;
    }
    const token = window.localStorage.getItem('divyang_token') ?? '';
    try {
      const res = await apiFetch<{ processedCount: number; action: string }>(
        '/admin/users/bulk-action',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            userIds: selectedList,
            action: bulkAction,
            reason: bulkReason.trim(),
            confirmed: bulkConfirmed,
          }),
        },
      );
      const msg = `Processed ${res.processedCount} user(s) with action ${res.action}.`;
      setFeedback(msg);
      showToast(msg);
      setSelectedIds({});
      setBulkConfirmed(false);
      await loadUsers();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bulk action failed';
      setErrorMsg(msg);
      showToast(msg);
    }
  };

  const handleViewHistory = async (userId: string) => {
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    try {
      const res = await apiFetch<UserHistoryResponse>(`/admin/users/${userId}/history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setHistoryData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load user history');
    }
  };

  const handleSingleStatus = async (
    userId: string,
    action: 'SUSPEND' | 'REINSTATE',
  ) => {
    setFeedback('');
    setErrorMsg('');
    const reason = bulkReason.trim() || `Admin ${action.toLowerCase()} via User Directory`;
    const token = window.localStorage.getItem('divyang_token') ?? '';
    try {
      await apiFetch(`/admin/users/${userId}/status`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, reason }),
      });
      const msg = `Updated user ${userId} (${action}).`;
      setFeedback(msg);
      showToast(msg);
      await loadUsers();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update user status';
      setErrorMsg(msg);
      showToast(msg);
    }
  };

  return (
    <section aria-labelledby="admin-users-heading">
      <AdminNav />
      <h1 id="admin-users-heading">{t('mod.usersHeading')}</h1>

      <div className="nav-links" style={{ marginBottom: '12px' }}>
        <div>
          <label htmlFor="users-search-q">{t('mod.searchUsersLabel')}</label>
          <input
            id="users-search-q"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="users-role-filter">{t('mod.roleFilter')}</label>
          <select
            id="users-role-filter"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="ALL">ALL</option>
            <option value="BUYER">BUYER</option>
            <option value="SELLER">SELLER</option>
            <option value="ADMIN">ADMIN</option>
          </select>
        </div>
        <div>
          <label htmlFor="users-status-filter">{t('mod.statusFilter')}</label>
          <select
            id="users-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">ALL</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="REMOVED">REMOVED</option>
          </select>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '16px' }}>
        <h2>
          {t('mod.bulkActionLabel')} ({selectedList.length} selected)
        </h2>
        <div className="form-group">
          <label htmlFor="bulk-reason-input">{t('mod.reasonInputLabel')}</label>
          <input
            id="bulk-reason-input"
            type="text"
            value={bulkReason}
            onChange={(e) => setBulkReason(e.target.value)}
          />
        </div>
        <div className="nav-links">
          <label htmlFor="bulk-action-select">{t('mod.actionSelectLabel')}</label>
          <select
            id="bulk-action-select"
            value={bulkAction}
            onChange={(e) =>
              setBulkAction(e.target.value as 'SUSPEND' | 'REINSTATE' | 'REMOVE')
            }
          >
            <option value="SUSPEND">SUSPEND</option>
            <option value="REINSTATE">REINSTATE</option>
            <option value="REMOVE">REMOVE</option>
          </select>
          <label>
            <input
              type="checkbox"
              checked={bulkConfirmed}
              onChange={(e) => setBulkConfirmed(e.target.checked)}
            />{' '}
            {t('mod.bulkConfirmLabel')}
          </label>
          <button type="button" onClick={() => void handleBulkSubmit()}>
            {t('mod.bulkExecuteBtn')}
          </button>
        </div>
      </div>

      <div aria-live="polite">
        {feedback && <p role="status">{feedback}</p>}
        {errorMsg && <p role="alert">{errorMsg}</p>}
      </div>

      <div
        role="region"
        aria-label={`${t('mod.usersHeading')} — ${t('nav.adminUsers')}`}
        tabIndex={0}
        style={{ overflowX: 'auto' }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th scope="col">Select</th>
              <th scope="col">Name</th>
              <th scope="col">Role</th>
              <th scope="col">Status</th>
              <th scope="col">Seller State</th>
              <th scope="col">Location</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.userId} style={{ borderTop: '1px solid #cbd5e1' }}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${u.displayName}`}
                    checked={Boolean(selectedIds[u.userId])}
                    onChange={(e) =>
                      setSelectedIds((prev) => ({
                        ...prev,
                        [u.userId]: e.target.checked,
                      }))
                    }
                  />
                </td>
                <td>{u.displayName}</td>
                <td>{u.adminScope ? `${u.role} (${u.adminScope})` : u.role}</td>
                <td>{u.accountStatus}</td>
                <td>{u.verificationState ?? '-'}</td>
                <td>{[u.city, u.state].filter(Boolean).join(', ') || '-'}</td>
                <td className="nav-links">
                  <button type="button" onClick={() => void handleViewHistory(u.userId)}>
                    {t('mod.viewHistoryBtn')} ({u.historyCount})
                  </button>
                  {u.accountStatus === 'ACTIVE' ? (
                    <button
                      type="button"
                      onClick={() => void handleSingleStatus(u.userId, 'SUSPEND')}
                    >
                      Suspend
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSingleStatus(u.userId, 'REINSTATE')}
                    >
                      Reinstate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {historyData && (
        <section aria-labelledby="user-history-heading" className="card" style={{ marginTop: '20px' }}>
          <h2 id="user-history-heading">
            Moderation History: {historyData.user.displayName} ({historyData.user.accountStatus})
          </h2>
          {historyData.history.length === 0 ? (
            <p>No moderation actions recorded for this user.</p>
          ) : (
            <ul>
              {historyData.history.map((h) => (
                <li key={h.historyId}>
                  <strong>{h.action}</strong> — {h.reason} ({new Date(h.createdAt).toLocaleString()} by{' '}
                  {h.adminName})
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}
