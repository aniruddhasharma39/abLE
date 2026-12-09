import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { ALL_CAPABILITIES, ALL_ROLES, authorize } from './matrix.js';
import { requireCapability } from '../middleware/auth.js';

describe('SRS 4.0 RBAC Matrix (FR-AUTH-09)', () => {
  it('enforces every cell of the 14x5 RBAC matrix and audits 403 denials', async () => {
    for (const capability of ALL_CAPABILITIES) {
      for (const role of ALL_ROLES) {
        const expectedAllowed = authorize(role, capability, { isOwner: true, isDraftOnly: true });

        const queries: string[] = [];
        const mockPool = {
          query: vi.fn(async (sql: string) => {
            queries.push(sql);
            return { rows: [] };
          }),
        } as unknown as Pool;

        const app = express();
        app.use((req, _res, next) => {
          if (role !== 'GUEST') {
            req.authUser = { userId: 'user-1', role };
          }
          next();
        });
        app.get(
          '/test',
          requireCapability(mockPool, capability, () => ({ isOwner: true, isDraftOnly: true })),
          (_req, res) => res.status(200).json({ ok: true }),
        );

        const res = await request(app).get('/test');
        if (expectedAllowed) {
          expect(res.status).toBe(200);
        } else {
          expect(res.status).toBe(403);
          expect(queries.some((q) => q.includes('INSERT INTO audit_logs'))).toBe(true);
        }
      }
    }
  });
});
