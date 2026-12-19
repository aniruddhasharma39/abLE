import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AdminNav } from '../components/AdminNav';

interface AuditRow {
  auditId: number;
  occurredAt: string;
  actorId: string | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  prevEntryHash: string;
  entryHash: string;
  requestId: string | null;
}

interface VerifyResponse {
  valid: boolean;
  checkedCount: number;
  brokenAtAuditId?: number;
  reason?: string;
}

export default function AdminAuditLogsPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [actionFilter, setActionFilter] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [targetFilter, setTargetFilter] = useState('');
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const loadLogs = useCallback(async () => {
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const qs = new URLSearchParams();
    if (actionFilter.trim()) qs.set('action', actionFilter.trim());
    if (actorFilter.trim()) qs.set('actorId', actorFilter.trim());
    if (targetFilter.trim()) qs.set('targetId', targetFilter.trim());

    try {
      const res = await apiFetch<{ total: number; items: AuditRow[] }>(
        `/admin/audit-logs${qs.toString() ? `?${qs.toString()}` : ''}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load audit logs');
    }
  }, [actionFilter, actorFilter, targetFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleFilterSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadLogs();
  };

  const handleVerifyChain = async () => {
    setErrorMsg('');
    setVerifyResult(null);
    const token = window.localStorage.getItem('divyang_token') ?? '';
    try {
      const res = await apiFetch<VerifyResponse>('/admin/audit-logs/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setVerifyResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Chain verification failed');
    }
  };

  return (
    <section aria-labelledby="audit-logs-heading">
      <AdminNav />
      <h1 id="audit-logs-heading">{t('mod.auditHeading')}</h1>

      <form onSubmit={handleFilterSubmit} className="nav-links" style={{ marginBottom: '12px' }}>
        <div>
          <label htmlFor="audit-action-input">{t('mod.filterActionLabel')}</label>
          <input
            id="audit-action-input"
            type="text"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="audit-actor-input">{t('mod.filterActorLabel')}</label>
          <input
            id="audit-actor-input"
            type="text"
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="audit-target-input">{t('mod.filterTargetLabel')}</label>
          <input
            id="audit-target-input"
            type="text"
            value={targetFilter}
            onChange={(e) => setTargetFilter(e.target.value)}
          />
        </div>
        <button type="submit">{t('mod.applyFilterBtn')}</button>
        <button type="button" onClick={() => void handleVerifyChain()}>
          {t('mod.verifyChainBtn')}
        </button>
      </form>

      <div aria-live="polite">
        {verifyResult && (
          <p role="status">
            {verifyResult.valid
              ? `Hash chain valid (${verifyResult.checkedCount} entries verified).`
              : `Hash chain broken at audit #${verifyResult.brokenAtAuditId}: ${verifyResult.reason}`}
          </p>
        )}
        {errorMsg && <p role="alert">{errorMsg}</p>}
      </div>

      <p>Total matching entries: {total}</p>

      <div
        role="region"
        aria-label={`${t('mod.auditHeading')} — ${t('nav.adminAuditLogs')}`}
        tabIndex={0}
        style={{ overflowX: 'auto' }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">Timestamp</th>
              <th scope="col">Actor Role</th>
              <th scope="col">Action</th>
              <th scope="col">Target</th>
              <th scope="col">Entry Hash</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.auditId} style={{ borderTop: '1px solid #cbd5e1' }}>
                <td>{row.auditId}</td>
                <td>{new Date(row.occurredAt).toLocaleString()}</td>
                <td>{row.actorRole}</td>
                <td>{row.action}</td>
                <td>
                  {row.targetType}: {row.targetId}
                </td>
                <td>
                  <code>{row.entryHash.slice(0, 16)}...</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
