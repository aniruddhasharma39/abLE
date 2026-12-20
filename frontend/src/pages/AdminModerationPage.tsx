import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AdminNav } from '../components/AdminNav';
import { useToast } from '../components/ToastContext';

interface ReportItem {
  reportId: string;
  referenceCode: string;
  reporterId: string;
  reporterName: string;
  targetType: string;
  targetId: string;
  reasonCode: string;
  note: string | null;
  priority: 'P1' | 'P2';
  status: string;
  assignedAdminId: string | null;
  actionTaken: string | null;
  resolutionNote: string | null;
  decidedByAdminId: string | null;
  appealNote: string | null;
  appealOutcome: string | null;
  slaHours: number;
  ageHours: number;
  remainingHours: number;
  slaBreached: boolean;
}

interface PendingEditItem {
  editId: string;
  kind: 'PROFILE' | 'LISTING';
  targetId: string;
  sellerId: string;
  sellerName: string;
  title: string;
  flagReasons: string[];
  createdAt: string;
}

const MODERATION_ACTIONS = [
  'DISMISS',
  'WARN',
  'HIDE_LISTING',
  'REMOVE_LISTING',
  'SUSPEND_USER',
  'REMOVE_USER',
  'REINSTATE_USER',
] as const;

export default function AdminModerationPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [summary, setSummary] = useState({ openP1: 0, openP2: 0, appealed: 0, breached: 0 });
  const [pendingEdits, setPendingEdits] = useState<PendingEditItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [selectedAction, setSelectedAction] = useState<Record<string, string>>({});
  const [actionReason, setActionReason] = useState<Record<string, string>>({});
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadData = useCallback(async () => {
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const headers = { Authorization: `Bearer ${token}` };
    const qs = new URLSearchParams();
    if (statusFilter !== 'ALL') qs.set('status', statusFilter);
    if (priorityFilter !== 'ALL') qs.set('priority', priorityFilter);

    try {
      const [repRes, editsRes] = await Promise.all([
        apiFetch<{ items: ReportItem[]; summary: typeof summary }>(
          `/admin/reports${qs.toString() ? `?${qs.toString()}` : ''}`,
          { headers },
        ),
        apiFetch<{ items: PendingEditItem[] }>('/admin/moderation/pending-edits', { headers }),
      ]);
      setReports(repRes.items);
      setSummary(repRes.summary);
      setPendingEdits(editsRes.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load moderation queue');
    }
  }, [statusFilter, priorityFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleClaim = async (rep: ReportItem) => {
    setFeedback('');
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    try {
      await apiFetch(`/admin/reports/${rep.reportId}/claim`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const msg = `Claimed ${rep.referenceCode}.`;
      setFeedback(msg);
      showToast(msg);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to claim report');
    }
  };

  const handleAction = async (rep: ReportItem) => {
    setFeedback('');
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const action = selectedAction[rep.reportId] ?? 'DISMISS';
    const reason = (actionReason[rep.reportId] ?? '').trim();
    if (reason.length < 3) {
      setErrorMsg('A mandatory moderation reason (at least 3 characters) is required.');
      return;
    }
    try {
      await apiFetch(`/admin/reports/${rep.reportId}/action`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, reason }),
      });
      const msg = `Applied ${action} on ${rep.referenceCode}.`;
      setFeedback(msg);
      showToast(msg);
      setReports((prev) =>
        statusFilter === 'ALL'
          ? prev.map((r) =>
              r.reportId === rep.reportId
                ? { ...r, status: action === 'DISMISS' ? 'DISMISSED' : 'ACTIONED', actionTaken: action }
                : r,
            )
          : prev.filter((r) => r.reportId !== rep.reportId),
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Moderation action failed');
    }
  };

  const handleAppealDecision = async (rep: ReportItem, decision: 'UPHOLD' | 'OVERTURN') => {
    setFeedback('');
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const reason = (actionReason[rep.reportId] ?? '').trim();
    if (reason.length < 3) {
      setErrorMsg('Please enter an appeal decision reason (at least 3 characters).');
      return;
    }
    try {
      await apiFetch(`/admin/reports/${rep.reportId}/appeal-decide`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision, reason }),
      });
      const msg = `Appeal ${decision.toLowerCase()} recorded on ${rep.referenceCode}.`;
      setFeedback(msg);
      showToast(msg);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Appeal decision failed');
    }
  };

  const handlePendingEdit = async (edit: PendingEditItem, decision: 'APPROVE' | 'REJECT') => {
    setFeedback('');
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const reason = (actionReason[edit.editId] ?? '').trim() || `Reviewed by moderator (${decision})`;
    try {
      await apiFetch(`/admin/moderation/pending-edits/${edit.editId}/decide`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind: edit.kind, decision, reason }),
      });
      const msg = `Pending ${edit.kind.toLowerCase()} edit ${decision.toLowerCase()}ed.`;
      setFeedback(msg);
      showToast(msg);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process pending edit');
    }
  };

  return (
    <section aria-labelledby="mod-heading">
      <AdminNav />

      <div className="admin-page-head">
        <h1 id="mod-heading" className="admin-page-title">
          <span>{t('mod.moderationHeading')}</span>
          <span className="admin-console-badge">Operations</span>
        </h1>
      </div>

      <div className="admin-kpi-grid" aria-label="Moderation summary">
        <div className="admin-kpi-card is-danger">
          <span className="admin-kpi-label">P1 Open</span>
          <span className="admin-kpi-value">{summary.openP1}</span>
        </div>
        <div className="admin-kpi-card is-warning">
          <span className="admin-kpi-label">P2 Open</span>
          <span className="admin-kpi-value">{summary.openP2}</span>
        </div>
        <div className="admin-kpi-card is-info">
          <span className="admin-kpi-label">Appealed</span>
          <span className="admin-kpi-value">{summary.appealed}</span>
        </div>
        <div className="admin-kpi-card is-danger">
          <span className="admin-kpi-label">SLA Breached</span>
          <span className="admin-kpi-value">{summary.breached}</span>
        </div>
      </div>

      <div className="admin-toolbar-card" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 240px))' }}>
        <div className="field">
          <label htmlFor="mod-status-filter">{t('mod.statusFilter')}</label>
          <select id="mod-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="OPEN">OPEN</option>
            <option value="IN_REVIEW">IN_REVIEW</option>
            <option value="APPEALED">APPEALED</option>
            <option value="ACTIONED">ACTIONED</option>
            <option value="DISMISSED">DISMISSED</option>
            <option value="ALL">ALL</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="mod-priority-filter">{t('mod.priorityFilter')}</label>
          <select id="mod-priority-filter" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
            <option value="ALL">ALL</option>
            <option value="P1">P1 (24h SLA)</option>
            <option value="P2">P2 (72h SLA)</option>
          </select>
        </div>
      </div>

      <div aria-live="polite">
        {feedback && <div className="status-banner" role="status">{feedback}</div>}
        {errorMsg && <div className="error-summary" role="alert">{errorMsg}</div>}
      </div>

      {reports.length === 0 ? (
        <div className="admin-empty-state">
          <strong>No reports in this view</strong>
          <span style={{ fontSize: '0.88rem' }}>All matching moderation incidents have been handled.</span>
        </div>
      ) : (
        <div className="admin-incident-grid">
          {reports.map((rep) => {
            const hasExtraNotes = Boolean(rep.note || rep.appealNote);
            const expanded = Boolean(expandedNotes[rep.reportId]);
            return (
              <article key={rep.reportId} className="admin-incident-card">
                <div className="admin-incident-body">
                  <div className="admin-incident-head">
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                      <h2 className="admin-incident-id">{rep.referenceCode}</h2>
                      <span className={`status-pill ${rep.priority === 'P1' ? 'danger' : 'warning'}`}>
                        {rep.priority}
                      </span>
                      <span className="status-pill neutral">{rep.status}</span>
                    </div>
                    <span className={`status-pill ${rep.slaBreached ? 'danger' : 'success'}`}>
                      {rep.slaBreached
                        ? `Breached by ${Math.abs(rep.remainingHours)}h`
                        : `${rep.remainingHours}h remaining`}
                    </span>
                  </div>

                  <div className="admin-kv-grid">
                    <div className="admin-kv-item">
                      <span>Target</span>
                      <strong>{rep.targetType}</strong>
                    </div>
                    <div className="admin-kv-item">
                      <span>Reason</span>
                      <strong>{rep.reasonCode}</strong>
                    </div>
                    <div className="admin-kv-item" style={{ gridColumn: '1 / -1' }}>
                      <span>Reporter</span>
                      <strong>{rep.reporterName}</strong>
                    </div>
                  </div>

                  {hasExtraNotes && (
                    <div>
                      <button
                        type="button"
                        className="chip"
                        aria-expanded={expanded}
                        onClick={() => setExpandedNotes((p) => ({ ...p, [rep.reportId]: !expanded }))}
                      >
                        {expanded ? t('mod.collapseNote') : `${t('mod.hasNoteBadge')} · ${t('mod.expandNote')}`}
                      </button>
                      {expanded && (
                        <div className="auth-inset-box" style={{ marginTop: '8px', fontSize: '0.88rem' }}>
                          {rep.note && <p style={{ margin: 0 }}>{rep.note}</p>}
                          {rep.appealNote && (
                            <p style={{ margin: 0 }}>
                              <strong>Appeal note:</strong> {rep.appealNote}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="admin-incident-footer">
                  <div className="field" style={{ margin: 0 }}>
                    <label htmlFor={`reason-${rep.reportId}`}>{t('mod.reasonInputLabel')}</label>
                    <input
                      id={`reason-${rep.reportId}`}
                      type="text"
                      placeholder="Enter moderation reason (min 3 chars)"
                      value={actionReason[rep.reportId] ?? ''}
                      onChange={(e) => setActionReason((prev) => ({ ...prev, [rep.reportId]: e.target.value }))}
                    />
                  </div>

                  {rep.status === 'APPEALED' ? (
                    <div className="admin-incident-footer-row" style={{ justifyContent: 'flex-end' }}>
                      <button type="button" className="btn sec" onClick={() => void handleAppealDecision(rep, 'UPHOLD')}>
                        {t('mod.upholdBtn')}
                      </button>
                      <button type="button" className="btn" onClick={() => void handleAppealDecision(rep, 'OVERTURN')}>
                        {t('mod.overturnBtn')}
                      </button>
                    </div>
                  ) : (
                    <div className="admin-incident-footer-row">
                      <select
                        id={`act-${rep.reportId}`}
                        aria-label={t('mod.actionSelectLabel')}
                        style={{ flex: '1 1 140px', minHeight: '40px' }}
                        value={selectedAction[rep.reportId] ?? 'DISMISS'}
                        onChange={(e) => setSelectedAction((prev) => ({ ...prev, [rep.reportId]: e.target.value }))}
                      >
                        {MODERATION_ACTIONS.map((a) => (
                          <option key={a} value={a}>{a}</option>
                        ))}
                      </select>
                      <button type="button" className="btn sec" onClick={() => void handleClaim(rep)}>
                        {t('mod.claimBtn')}
                      </button>
                      <button type="button" className="btn" onClick={() => void handleAction(rep)}>
                        {t('mod.applyAction')}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <section aria-labelledby="pending-edits-heading" style={{ marginTop: '32px' }}>
        <h2 id="pending-edits-heading" style={{ marginBottom: '12px' }}>{t('mod.pendingEditsHeading')}</h2>
        {pendingEdits.length === 0 ? (
          <div className="admin-empty-state">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <strong>No pending flagged edits.</strong>
            <span style={{ fontSize: '0.86rem' }}>Flagged profile and listing updates will appear here for review.</span>
          </div>
        ) : (
          <div className="admin-incident-grid">
            {pendingEdits.map((ed) => (
              <article key={ed.editId} className="admin-incident-card">
                <div className="admin-incident-body">
                  <div className="admin-incident-head">
                    <h3 className="admin-incident-id">{ed.title}</h3>
                    <span className="status-pill warning">{ed.kind}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--body)' }}>
                    <strong>Seller:</strong> {ed.sellerName} · <strong>Flags:</strong> {ed.flagReasons.join(', ')}
                  </p>
                </div>
                <div className="admin-incident-footer">
                  <div className="admin-incident-footer-row" style={{ justifyContent: 'flex-end' }}>
                    <button type="button" className="btn-danger-outline" onClick={() => void handlePendingEdit(ed, 'REJECT')}>
                      {t('mod.rejectEditBtn')}
                    </button>
                    <button type="button" className="btn" onClick={() => void handlePendingEdit(ed, 'APPROVE')}>
                      {t('mod.approveEditBtn')}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
