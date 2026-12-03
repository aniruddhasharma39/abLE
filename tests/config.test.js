import { describe, expect, it } from 'vitest';
import playwrightConfig from './playwright.config.js';

describe('@divyang/tests Phase 0 configuration', () => {
  it('configures Playwright E2E and a11y projects cleanly', () => {
    expect(playwrightConfig.testMatch).toEqual(['e2e/**/*.spec.js', 'a11y/**/*.spec.js']);
    expect(playwrightConfig.webServer).toHaveLength(2);
  });
});
