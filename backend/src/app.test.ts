import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';

describe('Backend Foundation (SA-01)', () => {
  it('GET /api/health returns 200 with db and storage status when healthy', async () => {
    const mockPool = { query: async () => ({ rows: [{ '?column?': 1 }] }) } as unknown as Pool;
    const mockStorage = { checkHealth: async () => 'ok' as const };
    const app = createApp({ pool: mockPool, storage: mockStorage });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'ok', storage: 'ok' });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('GET /api/health returns 503 when db or storage is degraded', async () => {
    const mockPool = {
      query: async () => {
        throw new Error('db down');
      },
    } as unknown as Pool;
    const mockStorage = { checkHealth: async () => 'ok' as const };
    const app = createApp({ pool: mockPool, storage: mockStorage });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', db: 'error', storage: 'ok' });
  });

  it('loadEnv fails fast on missing required variables', () => {
    expect(() => loadEnv({})).toThrow(/Invalid environment configuration/);
  });
});
