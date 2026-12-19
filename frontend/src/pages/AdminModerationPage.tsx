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
      <h1 id="mod-heading" style={{ fontSize: 'clamp(1.8rem, 4vw, 2.4rem)', marginBottom: '12px' }}>
        {t('mod.moderationHeading')}
      </h1>

      <div className="row" style={{ marginBottom: '16px' }}>
        <span className="chip">P1 Open: {summary.openP1}</span>
        <span className="chip">P2 Open: {summary.openP2}</span>
        <span className="chip">Appealed: {summary.appealed}</span>
        <span className="chip">SLA Breached: {summary.breached}</span>
      </div>

      <div className="filter-grid" style={{ marginBottom: '16px' }}>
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

      <div className="card-grid">
        {reports.map((rep) => {
          const hasExtraNotes = Boolean(rep.note || rep.appealNote);
          const expanded = Boolean(expandedNotes[rep.reportId]);
          return (
            <article key={rep.reportId} className={`card ${hasExtraNotes ? 'card-highlight' : ''}`}>
              <div>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <h2 style={{ fontSize: '1.1rem', margin: 0 }}>
                    {rep.referenceCode} — {rep.priority} ({rep.status})
                  </h2>
                  {hasExtraNotes && (
                    <button
                      type="button"
                      className="chip"
                      aria-expanded={expanded}
                      onClick={() => setExpandedNotes((p) => ({ ...p, [rep.reportId]: !expanded }))}
                    >
                      {expanded ? t('mod.collapseNote') : `${t('mod.hasNoteBadge')} · ${t('mod.expandNote')}`}
                    </button>
                  )}
                </div>
                <p className="m" style={{ marginTop: '6px' }}>
                  <strong>Target:</strong> {rep.targetType} · <strong>Reason:</strong> {rep.reasonCode}
                </p>
                <p className="m" style={{ marginTop: '4px' }}>
                  <strong>Reporter:</strong> {rep.reporterName} ·{' '}
                  {rep.slaBreached
                    ? `BREACHED by ${Math.abs(rep.remainingHours)}h`
                    : `${rep.remainingHours}h remaining`}
                </p>
                {expanded && (
                  <div style={{ marginTop: '10px', padding: '10px', borderRadius: '12px', background: 'var(--bg)' }}>
                    {rep.note && <p>{rep.note}</p>}
                    {rep.appealNote && (
                      <p style={{ marginTop: '6px' }}>
                        <strong>Appeal note:</strong> {rep.appealNote}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div>
                <div className="field">
                  <label htmlFor={`reason-${rep.reportId}`}>{t('mod.reasonInputLabel')}</label>
                  <input
                    id={`reason-${rep.reportId}`}
                    type="text"
                    value={actionReason[rep.reportId] ?? ''}
                    onChange={(e) => setActionReason((prev) => ({ ...prev, [rep.reportId]: e.target.value }))}
                  />
                </div>

                {rep.status === 'APPEALED' ? (
                  <div className="q-actions">
                    <button type="button" className="btn o" onClick={() => void handleAppealDecision(rep, 'UPHOLD')}>
                      {t('mod.upholdBtn')}
                    </button>
                    <button type="button" className="btn" onClick={() => void handleAppealDecision(rep, 'OVERTURN')}>
                      {t('mod.overturnBtn')}
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`act-${rep.reportId}`}>{t('mod.actionSelectLabel')}</label>
                      <select
                        id={`act-${rep.reportId}`}
                        value={selectedAction[rep.reportId] ?? 'DISMISS'}
                        onChange={(e) => setSelectedAction((prev) => ({ ...prev, [rep.reportId]: e.target.value }))}
                      >
                        {MODERATION_ACTIONS.map((a) => (
                          <option key={a} value={a}>{a}</option>
                        ))}
                      </select>
                    </div>
                    <div className="q-actions">
                      <button type="button" className="btn o" onClick={() => void handleClaim(rep)}>
                        {t('mod.claimBtn')}
                      </button>
                      <button type="button" className="btn" onClick={() => void handleAction(rep)}>
                        {t('mod.applyAction')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <section aria-labelledby="pending-edits-heading" style={{ marginTop: '28px' }}>
        <h2 id="pending-edits-heading">{t('mod.pendingEditsHeading')}</h2>
        {pendingEdits.length === 0 ? (
          <p className="m">No pending flagged edits.</p>
        ) : (
          <div className="card-grid">
            {pendingEdits.map((ed) => (
              <article key={ed.editId} className="card">
                <h3>{ed.kind}: {ed.title} ({ed.sellerName})</h3>
                <p className="m">Flags: {ed.flagReasons.join(', ')}</p>
                <div className="q-actions">
                  <button type="button" className="btn o" onClick={() => void handlePendingEdit(ed, 'REJECT')}>
                    {t('mod.rejectEditBtn')}
                  </button>
                  <button type="button" className="btn" onClick={() => void handlePendingEdit(ed, 'APPROVE')}>
                    {t('mod.approveEditBtn')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
