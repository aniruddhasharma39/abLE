import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AdminNav } from '../components/AdminNav';
import { useToast } from '../components/ToastContext';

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

function getActionTone(action: string): string {
  if (/DENIED|FAIL|SUSPEND|REMOVE|REJECT|BREACH/i.test(action)) return 'danger';
  if (/LOGIN_SUCCESS|APPROVE|CREATED|REINSTATE/i.test(action)) return 'success';
  if (/UDID|VIEW|URL|DOWNLOAD|PREVIEW/i.test(action)) return 'info';
  return '';
}

function getActorTone(role: string): string {
  if (role.includes('ADMIN')) return 'info';
  if (role.includes('SELLER')) return 'success';
  return 'neutral';
}

export default function AdminAuditLogsPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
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

  const copyText = (val: string, label: string) => {
    void navigator.clipboard?.writeText(val).then(() => showToast(`${label} copied.`));
  };

  return (
    <section aria-labelledby="audit-logs-heading">
      <AdminNav />

      <div className="admin-page-head">
        <h1 id="audit-logs-heading" className="admin-page-title">
          <span>{t('mod.auditHeading')}</span>
          <span className="status-pill neutral">{total} entries</span>
        </h1>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          {verifyResult && (
            <span className={`status-pill ${verifyResult.valid ? 'success' : 'danger'}`}>
              {verifyResult.valid
                ? `✓ Chain Verified (${verifyResult.checkedCount})`
                : `⚠ Integrity Alert (#${verifyResult.brokenAtAuditId})`}
            </span>
          )}
          <button type="button" className="btn sec" onClick={() => void handleVerifyChain()}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>{t('mod.verifyChainBtn')}</span>
          </button>
        </div>
      </div>

      <form onSubmit={handleFilterSubmit} className="audit-filter-card">
        <div className="field">
          <label htmlFor="audit-action-input">{t('mod.filterActionLabel')}</label>
          <input
            id="audit-action-input"
            type="text"
            placeholder="e.g. LOGIN_SUCCESS"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="audit-actor-input">{t('mod.filterActorLabel')}</label>
          <input
            id="audit-actor-input"
            type="text"
            placeholder="Actor UUID"
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="audit-target-input">{t('mod.filterTargetLabel')}</label>
          <input
            id="audit-target-input"
            type="text"
            placeholder="Target UUID"
            value={targetFilter}
            onChange={(e) => setTargetFilter(e.target.value)}
          />
        </div>
        <button type="submit" className="btn">
          {t('mod.applyFilterBtn')}
        </button>
      </form>

      <div aria-live="polite">
        {verifyResult && (
          <div className={verifyResult.valid ? 'status-banner' : 'error-summary'} role="status">
            <p style={{ margin: 0 }}>
              {verifyResult.valid
                ? `Hash chain valid (${verifyResult.checkedCount} entries verified).`
                : `Hash chain broken at audit #${verifyResult.brokenAtAuditId}: ${verifyResult.reason}`}
            </p>
          </div>
        )}
        {errorMsg && (
          <div className="error-summary" role="alert">
            <p style={{ margin: 0 }}>{errorMsg}</p>
          </div>
        )}
      </div>

      <div
        className="admin-table-wrap"
        role="region"
        aria-label={`${t('mod.auditHeading')} — ${t('nav.adminAuditLogs')}`}
        tabIndex={0}
      >
        <table className="admin-table">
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
            {items.map((row) => {
              const dt = new Date(row.occurredAt);
              const tsLabel = `${dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
              return (
                <tr key={row.auditId}>
                  <td style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--mute)' }}>#{row.auditId}</td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem', color: 'var(--body)' }}>{tsLabel}</td>
                  <td>
                    <span className={`status-pill ${getActorTone(row.actorRole)}`}>{row.actorRole}</span>
                  </td>
                  <td>
                    <span className={`mono-chip ${getActionTone(row.action)}`}>{row.action}</span>
                  </td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <span className="mono-chip" title={`${row.targetType}: ${row.targetId}`}>
                        {row.targetType}: {row.targetId.slice(0, 8)}…
                      </span>
                      <button
                        type="button"
                        className="copy-icon-btn"
                        aria-label="Copy target ID"
                        title="Copy full Target ID"
                        onClick={() => copyText(row.targetId, 'Target ID')}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="9" y="9" width="13" height="13" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                      </button>
                    </span>
                  </td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <span className="mono-chip" title={row.entryHash}>
                        {row.entryHash.slice(0, 14)}…
                      </span>
                      <button
                        type="button"
                        className="copy-icon-btn"
                        aria-label="Copy entry hash"
                        title="Copy full entry hash"
                        onClick={() => copyText(row.entryHash, 'Entry hash')}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="9" y="9" width="13" height="13" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
