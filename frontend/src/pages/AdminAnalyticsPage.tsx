import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AdminNav } from '../components/AdminNav';

interface AnalyticsData {
  range: string;
  from: string;
  to: string;
  sellersByVerificationState: Array<{ state: string; count: number }>;
  udidTurnaround: {
    medianWorkingHours: number;
    p90WorkingHours: number;
    decidedCount: number;
  };
  listingsByCategory: Array<{
    categoryId: string;
    nameEn: string;
    nameHi: string;
    type: string;
    count: number;
  }>;
  listingsByRegion: Array<{ state: string; city: string; count: number }>;
  inquiries: {
    total: number;
    submitted: number;
    accepted: number;
    declined: number;
    expired: number;
    acceptanceRatePct: number;
  };
  moderation: {
    openReports: number;
    p1Open: number;
    p2Open: number;
    avgFirstResponseHours: number;
    slaBreachCount: number;
  };
}

export default function AdminAnalyticsPage() {
  const { t } = useTranslation();
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const loadAnalytics = useCallback(async () => {
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    try {
      const res = await apiFetch<AnalyticsData>(`/admin/analytics?range=${range}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load analytics');
    }
  }, [range]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleExportCsv = async () => {
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token') ?? '';
    const base = import.meta.env.VITE_API_BASE_URL ?? '/api';
    try {
      const res = await fetch(`${base}/admin/analytics/export.csv?range=${range}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('CSV export failed');
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `able-analytics-${range}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not download CSV');
    }
  };

  const maxCategoryCount = Math.max(
    1,
    ...(data?.listingsByCategory.map((c) => c.count) ?? [1]),
  );

  return (
    <section aria-labelledby="analytics-heading">
      <AdminNav />

      <div className="admin-page-head">
        <h1 id="analytics-heading" className="admin-page-title">
          <span>{t('mod.analyticsHeading')}</span>
          <span className="status-pill success">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            PII-Free
          </span>
        </h1>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <select
            id="analytics-range-select"
            aria-label={t('mod.rangeLabel')}
            style={{ minHeight: '40px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--line)', background: 'var(--card)' }}
            value={range}
            onChange={(e) => setRange(e.target.value as '7d' | '30d' | '90d')}
          >
            <option value="7d">7 days</option>
            <option value="30d">30 days</option>
            <option value="90d">90 days</option>
          </select>

          <button
            type="button"
            className="btn sec"
            onClick={() => setViewMode((m) => (m === 'chart' ? 'table' : 'chart'))}
            aria-pressed={viewMode === 'table'}
          >
            {viewMode === 'chart' ? t('mod.tableModeBtn') : t('mod.chartModeBtn')}
          </button>

          <button type="button" className="btn" onClick={() => void handleExportCsv()}>
            {t('mod.exportCsvBtn')}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="error-summary" role="alert">
          <p style={{ margin: 0 }}>{errorMsg}</p>
        </div>
      )}

      {data && (
        <>
          <div className="analytics-kpi-grid">
            <article className="analytics-kpi-card">
              <h2>UDID Turnaround</h2>
              <span className="analytics-kpi-primary">Median: {data.udidTurnaround.medianWorkingHours}h</span>
              <div className="analytics-kpi-row">
                <span>P90: <strong>{data.udidTurnaround.p90WorkingHours}h</strong></span>
                <span>Decisions: <strong>{data.udidTurnaround.decidedCount}</strong></span>
              </div>
            </article>

            <article className="analytics-kpi-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <h2>Inquiry Funnel</h2>
                <span className="status-pill info">{data.inquiries.acceptanceRatePct}% accepted</span>
              </div>
              <span className="analytics-kpi-primary">Total: {data.inquiries.total}</span>
              <div className="analytics-kpi-row">
                <span>Accepted: <strong>{data.inquiries.accepted}</strong></span>
                <span>Declined: <strong>{data.inquiries.declined}</strong></span>
                <span>Expired: <strong>{data.inquiries.expired}</strong></span>
              </div>
            </article>

            <article className="analytics-kpi-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <h2>Moderation SLA</h2>
                <span className={`status-pill ${data.moderation.slaBreachCount > 0 ? 'danger' : 'success'}`}>
                  SLA Breaches: {data.moderation.slaBreachCount}
                </span>
              </div>
              <span className="analytics-kpi-primary">Open: {data.moderation.openReports}</span>
              <div className="analytics-kpi-row">
                <span>P1: <strong>{data.moderation.p1Open}</strong></span>
                <span>P2: <strong>{data.moderation.p2Open}</strong></span>
                <span>Avg Response: <strong>{data.moderation.avgFirstResponseHours}h</strong></span>
              </div>
            </article>
          </div>

          {viewMode === 'chart' ? (
            <section aria-labelledby="cat-chart-heading" className="analytics-chart-card">
              <div className="analytics-chart-head">
                <h2 id="cat-chart-heading">Active Listings by Category</h2>
                <div className="analytics-legend" aria-hidden="true">
                  <span><i className="legend-dot product" />PRODUCT</span>
                  <span><i className="legend-dot service" />SERVICE</span>
                </div>
              </div>
              <ul className="analytics-bar-list">
                {data.listingsByCategory.map((c) => {
                  const pct = Math.round((c.count / maxCategoryCount) * 100);
                  const isService = c.type === 'SERVICE';
                  return (
                    <li key={c.categoryId}>
                      <div className="analytics-bar-meta">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                          <span>{c.nameEn}</span>
                          <span className={`status-pill ${isService ? 'warning' : 'info'}`}>{c.type}</span>
                        </span>
                        <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{c.count}</strong>
                      </div>
                      <div
                        className="analytics-bar-track"
                        role="progressbar"
                        aria-valuenow={c.count}
                        aria-valuemin={0}
                        aria-valuemax={maxCategoryCount}
                        aria-label={`${c.nameEn}: ${c.count}`}
                      >
                        <div
                          className={`analytics-bar-fill ${isService ? 'service' : 'product'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <caption style={{ textAlign: 'left', padding: '14px 16px', fontWeight: 700, color: 'var(--ink)' }}>
                    Active Listings by Category
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col">Type</th>
                      <th scope="col">Active Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.listingsByCategory.map((c) => (
                      <tr key={c.categoryId}>
                        <td><strong>{c.nameEn}</strong></td>
                        <td><span className={`status-pill ${c.type === 'SERVICE' ? 'warning' : 'info'}`}>{c.type}</span></td>
                        <td><strong style={{ fontVariantNumeric: 'tabular-nums' }}>{c.count}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="admin-table-wrap">
                <table className="admin-table">
                  <caption style={{ textAlign: 'left', padding: '14px 16px', fontWeight: 700, color: 'var(--ink)' }}>
                    Sellers by Verification State
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Verification State</th>
                      <th scope="col">Seller Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sellersByVerificationState.map((s) => (
                      <tr key={s.state}>
                        <td><span className="status-pill neutral">{s.state}</span></td>
                        <td><strong style={{ fontVariantNumeric: 'tabular-nums' }}>{s.count}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
