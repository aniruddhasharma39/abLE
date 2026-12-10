import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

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
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [summary, setSummary] = useState({ openP1: 0, openP2: 0, appealed: 0, breached: 0 });
  const [pendingEdits, setPendingEdits] = useState<PendingEditItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [selectedAction, setSelectedAction] = useState<Record<string, string>>({});
  const [actionReason, setActionReason] = useState<Record<string, string>>({});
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

  const handleClaim = async (reportId: string) => {
    setFeedback('');
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    try {
      await apiFetch(`/admin/reports/${reportId}/claim`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setFeedback(`Claimed report ${reportId}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to claim report');
    }
  };

  const handleAction = async (reportId: string) => {
    setFeedback('');
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const action = selectedAction[reportId] ?? 'DISMISS';
    const reason = (actionReason[reportId] ?? '').trim();
    if (reason.length < 3) {
      setErrorMsg('A mandatory moderation reason (at least 3 characters) is required.');
      return;
    }
    try {
      await apiFetch(`/admin/reports/${reportId}/action`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, reason }),
      });
      setFeedback(`Applied ${action} on report.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Moderation action failed');
    }
  };

  const handleAppealDecision = async (reportId: string, decision: 'UPHOLD' | 'OVERTURN') => {
    setFeedback('');
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const reason = (actionReason[reportId] ?? '').trim();
    if (reason.length < 3) {
      setErrorMsg('Please enter an appeal decision reason (at least 3 characters).');
      return;
    }
    try {
      await apiFetch(`/admin/reports/${reportId}/appeal-decide`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision, reason }),
      });
      setFeedback(`Appeal ${decision.toLowerCase()} decision recorded.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Appeal decision failed');
    }
  };

  const handlePendingEdit = async (
    edit: PendingEditItem,
    decision: 'APPROVE' | 'REJECT',
  ) => {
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
      setFeedback(`Pending ${edit.kind.toLowerCase()} edit ${decision.toLowerCase()}ed.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process pending edit');
    }
  };

  return (
    <section aria-labelledby="mod-heading">
      <h1 id="mod-heading">{t('mod.moderationHeading')}</h1>

      <div className="nav-links" style={{ marginBottom: '12px' }}>
        <span className="badge">P1 Open: {summary.openP1}</span>
        <span className="badge">P2 Open: {summary.openP2}</span>
        <span className="badge">Appealed: {summary.appealed}</span>
        <span className="badge">SLA Breached: {summary.breached}</span>
      </div>

      <div className="nav-links" style={{ marginBottom: '16px' }}>
        <div>
          <label htmlFor="mod-status-filter">{t('mod.statusFilter')}</label>
          <select
            id="mod-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">ALL</option>
            <option value="OPEN">OPEN</option>
            <option value="IN_REVIEW">IN_REVIEW</option>
            <option value="APPEALED">APPEALED</option>
            <option value="ACTIONED">ACTIONED</option>
            <option value="DISMISSED">DISMISSED</option>
          </select>
        </div>
        <div>
          <label htmlFor="mod-priority-filter">{t('mod.priorityFilter')}</label>
          <select
            id="mod-priority-filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="ALL">ALL</option>
            <option value="P1">P1 (24h SLA)</option>
            <option value="P2">P2 (72h SLA)</option>
          </select>
        </div>
      </div>

      <div aria-live="polite">
        {feedback && <p role="status">{feedback}</p>}
        {errorMsg && <p role="alert">{errorMsg}</p>}
      </div>

      <div className="card-grid">
        {reports.map((rep) => (
          <article key={rep.reportId} className="card">
            <h2>
              {rep.referenceCode} — {rep.priority} ({rep.status})
            </h2>
            <p>
              <strong>Target:</strong> {rep.targetType} ({rep.targetId}) |{' '}
              <strong>Reason:</strong> {rep.reasonCode}
            </p>
            <p>
              <strong>Reporter:</strong> {rep.reporterName} |{' '}
              <strong>SLA:</strong> {rep.slaHours}h (
              {rep.slaBreached
                ? `BREACHED by ${Math.abs(rep.remainingHours)}h`
                : `${rep.remainingHours}h remaining`}
              )
            </p>
            {rep.note && <p>{rep.note}</p>}
            {rep.appealNote && (
              <p>
                <strong>Appeal note:</strong> {rep.appealNote}
              </p>
            )}

            <div className="form-group">
              <label htmlFor={`reason-${rep.reportId}`}>{t('mod.reasonInputLabel')}</label>
              <input
                id={`reason-${rep.reportId}`}
                type="text"
                value={actionReason[rep.reportId] ?? ''}
                onChange={(e) =>
                  setActionReason((prev) => ({ ...prev, [rep.reportId]: e.target.value }))
                }
              />
            </div>

            {rep.status === 'APPEALED' ? (
              <div>
                <p>
                  <strong>{t('mod.appealDecideHeading')}</strong>
                </p>
                <div className="nav-links">
                  <button
                    type="button"
                    onClick={() => void handleAppealDecision(rep.reportId, 'UPHOLD')}
                  >
                    {t('mod.upholdBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAppealDecision(rep.reportId, 'OVERTURN')}
                  >
                    {t('mod.overturnBtn')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="nav-links">
                <button type="button" onClick={() => void handleClaim(rep.reportId)}>
                  {t('mod.claimBtn')}
                </button>
                <label htmlFor={`act-${rep.reportId}`}>{t('mod.actionSelectLabel')}</label>
                <select
                  id={`act-${rep.reportId}`}
                  value={selectedAction[rep.reportId] ?? 'DISMISS'}
                  onChange={(e) =>
                    setSelectedAction((prev) => ({ ...prev, [rep.reportId]: e.target.value }))
                  }
                >
                  {MODERATION_ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => void handleAction(rep.reportId)}>
                  {t('mod.applyAction')}
                </button>
              </div>
            )}
          </article>
        ))}
      </div>

      <section aria-labelledby="pending-edits-heading" style={{ marginTop: '28px' }}>
        <h2 id="pending-edits-heading">{t('mod.pendingEditsHeading')}</h2>
        {pendingEdits.length === 0 ? (
          <p>No pending flagged edits.</p>
        ) : (
          <div className="card-grid">
            {pendingEdits.map((ed) => (
              <article key={ed.editId} className="card">
                <h3>
                  {ed.kind}: {ed.title} ({ed.sellerName})
                </h3>
                <p>Flags: {ed.flagReasons.join(', ')}</p>
                <div className="nav-links">
                  <button
                    type="button"
                    onClick={() => void handlePendingEdit(ed, 'APPROVE')}
                  >
                    {t('mod.approveEditBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePendingEdit(ed, 'REJECT')}
                  >
                    {t('mod.rejectEditBtn')}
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
