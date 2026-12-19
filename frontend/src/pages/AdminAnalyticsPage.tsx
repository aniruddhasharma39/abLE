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
      <h1 id="analytics-heading">{t('mod.analyticsHeading')}</h1>

      <div className="nav-links" style={{ marginBottom: '16px' }}>
        <div>
          <label htmlFor="analytics-range-select">{t('mod.rangeLabel')}</label>
          <select
            id="analytics-range-select"
            value={range}
            onChange={(e) => setRange(e.target.value as '7d' | '30d' | '90d')}
          >
            <option value="7d">7 days</option>
            <option value="30d">30 days</option>
            <option value="90d">90 days</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setViewMode((m) => (m === 'chart' ? 'table' : 'chart'))}
          aria-pressed={viewMode === 'table'}
        >
          {viewMode === 'chart' ? t('mod.tableModeBtn') : t('mod.chartModeBtn')}
        </button>

        <button type="button" onClick={() => void handleExportCsv()}>
          {t('mod.exportCsvBtn')}
        </button>
      </div>

      {errorMsg && <p role="alert">{errorMsg}</p>}

      {data && (
        <>
          <div className="card-grid" style={{ marginBottom: '20px' }}>
            <article className="card">
              <h2>UDID Turnaround</h2>
              <p>Median: {data.udidTurnaround.medianWorkingHours}h</p>
              <p>P90: {data.udidTurnaround.p90WorkingHours}h</p>
              <p>Decisions: {data.udidTurnaround.decidedCount}</p>
            </article>
            <article className="card">
              <h2>Inquiry Funnel</h2>
              <p>Total: {data.inquiries.total}</p>
              <p>Accepted: {data.inquiries.accepted} | Declined: {data.inquiries.declined} | Expired: {data.inquiries.expired}</p>
              <p>Acceptance Rate: {data.inquiries.acceptanceRatePct}%</p>
            </article>
            <article className="card">
              <h2>Moderation SLA</h2>
              <p>Open Reports: {data.moderation.openReports} (P1: {data.moderation.p1Open}, P2: {data.moderation.p2Open})</p>
              <p>Avg First Response: {data.moderation.avgFirstResponseHours}h</p>
              <p>SLA Breaches: {data.moderation.slaBreachCount}</p>
            </article>
          </div>

          {viewMode === 'chart' ? (
            <section aria-labelledby="cat-chart-heading" className="card">
              <h2 id="cat-chart-heading">Active Listings by Category (Visual Bar Chart)</h2>
              <ul style={{ listStyle: 'none', padding: 0 }}>
                {data.listingsByCategory.map((c) => {
                  const pct = Math.round((c.count / maxCategoryCount) * 100);
                  return (
                    <li key={c.categoryId} style={{ marginBottom: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>
                          {c.nameEn} ({c.type})
                        </span>
                        <strong>{c.count}</strong>
                      </div>
                      <div
                        role="progressbar"
                        aria-valuenow={c.count}
                        aria-valuemin={0}
                        aria-valuemax={maxCategoryCount}
                        aria-label={`${c.nameEn}: ${c.count}`}
                        style={{
                          height: '12px',
                          background: '#e2e8f0',
                          borderRadius: '4px',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: '100%',
                            background: '#0f172a',
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <section aria-labelledby="cat-table-heading" className="card">
              <h2 id="cat-table-heading">Analytics Data Tables (Accessible View)</h2>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '16px' }}>
                <caption>Active Listings by Category</caption>
                <thead>
                  <tr>
                    <th scope="col">Category</th>
                    <th scope="col">Type</th>
                    <th scope="col">Active Count</th>
                  </tr>
                </thead>
                <tbody>
                  {data.listingsByCategory.map((c) => (
                    <tr key={c.categoryId} style={{ borderTop: '1px solid #cbd5e1' }}>
                      <td>{c.nameEn}</td>
                      <td>{c.type}</td>
                      <td>{c.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <caption>Sellers by Verification State</caption>
                <thead>
                  <tr>
                    <th scope="col">Verification State</th>
                    <th scope="col">Seller Count</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sellersByVerificationState.map((s) => (
                    <tr key={s.state} style={{ borderTop: '1px solid #cbd5e1' }}>
                      <td>{s.state}</td>
                      <td>{s.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </section>
  );
}
