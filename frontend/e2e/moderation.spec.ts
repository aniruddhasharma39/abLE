import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const REPORT_ID = '77777777-7777-4777-8777-777777777777';
const USER_ID = '44444444-4444-4444-8444-444444444444';

test.describe('Phase 7 Moderation, Admin Users, Analytics & Audit Logs', () => {
  test('Unauthenticated visitor receives accessible 403 Denied screen on /admin/moderation', async ({
    page,
  }) => {
    await page.route(
      (u) => u.pathname.startsWith('/api/'),
      async (route) => {
        if (route.request().url().includes('/api/auth/authorize')) {
          await route.fulfill({ status: 403, json: { error: { code: 'FORBIDDEN', message: 'Denied' } } });
          return;
        }
        await route.fulfill({ status: 403, json: {} });
      },
    );

    await page.goto('/admin/moderation');
    await expect(page.getByRole('heading', { name: /access denied/i })).toBeVisible();
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('Super Admin reviews moderation queue, user history, analytics table toggle, and audit hash verification', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('divyang_token', 'mock-super-admin-token');
      window.localStorage.setItem('divyang_admin_scope', 'SUPER_ADMIN');
    });

    await page.route(
      (u) => u.pathname.startsWith('/api/'),
      async (route) => {
        const url = route.request().url();
        const method = route.request().method();

        if (url.includes('/api/auth/authorize')) {
          await route.fulfill({ json: { allowed: true, role: 'ADMIN', adminScope: 'SUPER_ADMIN' } });
          return;
        }
        if (url.includes('/api/admin/reports') && method === 'GET') {
          await route.fulfill({
            json: {
              items: [
                {
                  reportId: REPORT_ID,
                  referenceCode: 'RPT-SEED-01',
                  reporterId: 'b1',
                  reporterName: 'Rohan Sharma',
                  targetType: 'LISTING',
                  targetId: 'l1',
                  reasonCode: 'FRAUD',
                  note: 'Suspicious bank transfer request',
                  priority: 'P1',
                  status: 'OPEN',
                  assignedAdminId: null,
                  actionTaken: null,
                  resolutionNote: null,
                  decidedByAdminId: null,
                  appealNote: null,
                  appealOutcome: null,
                  slaHours: 24,
                  ageHours: 2,
                  remainingHours: 22,
                  slaBreached: false,
                },
              ],
              summary: { openP1: 1, openP2: 0, appealed: 0, breached: 0 },
            },
          });
          return;
        }
        if (url.includes('/api/admin/moderation/pending-edits')) {
          await route.fulfill({ json: { items: [] } });
          return;
        }
        if (url.includes(`/api/admin/reports/${REPORT_ID}/action`) && method === 'POST') {
          await route.fulfill({ json: { reportId: REPORT_ID, status: 'ACTIONED', actionTaken: 'HIDE_LISTING' } });
          return;
        }
        if (url.includes('/api/admin/users') && url.includes('/history')) {
          await route.fulfill({
            json: {
              user: { userId: USER_ID, displayName: 'Meera Kumari', role: 'SELLER', accountStatus: 'ACTIVE', verificationState: 'APPROVED' },
              history: [{ historyId: 'h1', action: 'WARN', reason: 'First reminder', suspendUntil: null, createdAt: '2026-12-09T10:00:00Z', adminName: 'Super Admin' }],
              reports: [],
            },
          });
          return;
        }
        if (url.includes('/api/admin/users')) {
          await route.fulfill({
            json: {
              items: [
                {
                  userId: USER_ID,
                  displayName: 'Meera Kumari',
                  role: 'SELLER',
                  adminScope: null,
                  accountStatus: 'ACTIVE',
                  verificationState: 'APPROVED',
                  city: 'Jaipur',
                  state: 'Rajasthan',
                  createdAt: '2026-12-01T10:00:00Z',
                  historyCount: 1,
                },
              ],
            },
          });
          return;
        }
        if (url.includes('/api/admin/analytics')) {
          await route.fulfill({
            json: {
              range: '30d',
              from: '2026-11-10T00:00:00Z',
              to: '2026-12-10T00:00:00Z',
              sellersByVerificationState: [{ state: 'APPROVED', count: 5 }],
              udidTurnaround: { medianWorkingHours: 12, p90WorkingHours: 24, decidedCount: 4 },
              listingsByCategory: [{ categoryId: 'c1', nameEn: 'Handicrafts', nameHi: 'हस्तशिल्प', type: 'PRODUCT', count: 8 }],
              listingsByRegion: [{ state: 'Rajasthan', city: 'Jaipur', count: 8 }],
              inquiries: { total: 10, submitted: 0, accepted: 6, declined: 2, expired: 2, acceptanceRatePct: 60 },
              moderation: { openReports: 1, p1Open: 1, p2Open: 0, avgFirstResponseHours: 1.5, slaBreachCount: 0 },
            },
          });
          return;
        }
        if (url.includes('/api/admin/audit-logs/verify')) {
          await route.fulfill({ json: { valid: true, checkedCount: 42 } });
          return;
        }
        if (url.includes('/api/admin/audit-logs')) {
          await route.fulfill({
            json: {
              total: 1,
              items: [
                {
                  auditId: 42,
                  occurredAt: '2026-12-10T08:00:00Z',
                  actorId: USER_ID,
                  actorRole: 'ADMIN:SUPER_ADMIN',
                  action: 'MODERATION_HIDE_LISTING',
                  targetType: 'REPORT',
                  targetId: REPORT_ID,
                  prevEntryHash: 'GENESIS',
                  entryHash: 'abcdef1234567890abcdef',
                  requestId: 'req-42',
                },
              ],
            },
          });
          return;
        }
        await route.fulfill({ json: {} });
      },
    );

    // 1. Moderation queue
    await page.goto('/admin/moderation');
    await expect(page.getByText('RPT-SEED-01 — P1 (OPEN)')).toBeVisible();
    await page.getByLabel(/Moderation Reason/i).first().fill('Confirmed policy violation');
    await page.getByRole('button', { name: /Apply Moderation Action/i }).first().click();
    await expect(page.getByRole('status')).toContainText('Applied');
    let axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);

    // 2. Admin users + history drawer
    await page.goto('/admin/users');
    await expect(page.getByText('Meera Kumari')).toBeVisible();
    await page.getByRole('button', { name: /View History/i }).first().click();
    await expect(page.getByText(/First reminder/)).toBeVisible();
    axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);

    // 3. Analytics chart -> accessible table toggle
    await page.goto('/admin/analytics');
    await expect(page.getByText('Acceptance Rate: 60%')).toBeVisible();
    await page.getByRole('button', { name: /Show Data Table View/i }).click();
    await expect(page.getByRole('table', { name: /Active Listings by Category/i })).toBeVisible();
    axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);

    // 4. Audit Logs + Hash Chain verification
    await page.goto('/admin/audit-logs');
    await expect(page.getByText('MODERATION_HIDE_LISTING')).toBeVisible();
    await page.getByRole('button', { name: /Verify Hash Chain/i }).click();
    await expect(page.getByRole('status')).toContainText('Hash chain valid (42 entries verified)');
    axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);

    // 5. Switch to Hindi and check mobile viewport axe-core
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Display and language settings' }).click();
    await page.getByRole('button', { name: /हिन्दी/ }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('ऑडिट लॉग');
    axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations).toEqual([]);
  });
});
