import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

describe('Phase 1e OpenAPI 3.x & Liveness Contract (NFR-MNT-01)', () => {
  it('generates OpenAPI 3.x JSON covering health and Phase 1 route groups with explicit schemas', async () => {
    const app = await buildApp({
      env: loadEnv({
        NODE_ENV: 'test',
        JWT_SECRET: 'test-jwt-secret-must-be-at-least-32-characters-long',
        COOKIE_SECRET: 'test-cookie-secret-must-be-at-least-32-characters',
      }),
    });

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({
      status: 'ok',
      service: 'divyang-marketplace-api',
    });

    const specRes = await app.inject({ method: 'GET', url: '/documentation/json' });
    expect(specRes.statusCode).toBe(200);
    const spec = specRes.json();
    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.paths).toHaveProperty('/health');
    expect(spec.info.title).toContain('Divyang Talent & Enterprise Marketplace Platform');

    await app.close();
  });

  it('publishes full Phase 1 API path specs when repositories are wired', async () => {
    const noopRepo = new Proxy(
      {},
      {
        get() {
          return async () => null;
        },
      },
    );
    const app = await buildApp({
      env: loadEnv({
        NODE_ENV: 'test',
        JWT_SECRET: 'test-jwt-secret-must-be-at-least-32-characters-long',
        COOKIE_SECRET: 'test-cookie-secret-must-be-at-least-32-characters',
      }),
      identityRepo: noopRepo,
      verificationRepo: noopRepo,
      catalogueRepo: noopRepo,
      searchRepo: noopRepo,
      inquiryRepo: noopRepo,
    });

    const specRes = await app.inject({ method: 'GET', url: '/documentation/json' });
    expect(specRes.statusCode).toBe(200);
    const { paths } = specRes.json();

    expect(paths).toHaveProperty('/api/v1/auth/register/buyer');
    expect(paths).toHaveProperty('/api/v1/auth/register/seller');
    expect(paths).toHaveProperty('/api/v1/verification/submit');
    expect(paths).toHaveProperty('/api/v1/verification/admin/queue');
    expect(paths).toHaveProperty('/api/v1/catalogue/categories');
    expect(paths).toHaveProperty('/api/v1/catalogue/listings');
    expect(paths).toHaveProperty('/api/v1/search/');
    expect(paths).toHaveProperty('/api/v1/inquiries/');
    expect(paths).toHaveProperty('/api/v1/inquiries/{inquiryId}/accept');

    await app.close();
  });
});
