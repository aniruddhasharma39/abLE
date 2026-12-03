import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

describe('@divyang/backend Phase 0 skeleton', () => {
  let app;

  beforeAll(async () => {
    app = await buildApp({ env: loadEnv({ NODE_ENV: 'test' }) });
  });

  afterAll(async () => {
    await app.close();
  });

  it('responds 200 on GET /health with liveness payload only', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      status: 'ok',
      service: 'divyang-marketplace-api',
    });
  });

  it('publishes OpenAPI 3.x contract at /documentation/json', async () => {
    const res = await app.inject({ method: 'GET', url: '/documentation/json' });
    expect(res.statusCode).toBe(200);
    const spec = res.json();
    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.paths['/health']).toBeDefined();
  });

  it('validates environment config via JSON Schema', () => {
    expect(() => loadEnv({ NODE_ENV: 'invalid-env' })).toThrow(/Invalid environment configuration/);
  });
});
