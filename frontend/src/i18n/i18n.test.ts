import { describe, expect, it } from 'vitest';
import en from './en.json';
import hi from './hi.json';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return collectKeys(value as Record<string, unknown>, path);
    }
    return [path];
  });
}

describe('i18n message parity (NFR-ACC-06)', () => {
  it('has identical keys in English and Hindi', () => {
    const enKeys = collectKeys(en).sort();
    const hiKeys = collectKeys(hi).sort();
    expect(hiKeys).toEqual(enKeys);
  });
});
