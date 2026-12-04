import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLocalStorageProvider } from '../src/providers/storage/index.js';

describe('LocalStorageProvider UDID isolation & signed URLs (SA-02, FR-UDID-06, NFR-SEC-03)', () => {
  const tempDirs = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('rejects overlapping UDID and public media directories', () => {
    expect(() =>
      createLocalStorageProvider({
        udidDir: '/tmp/shared-media',
        mediaDir: '/tmp/shared-media',
        signedUrlSecret: 'test-signed-url-secret-123456',
      }),
    ).toThrow(/strictly separate/);

    expect(() =>
      createLocalStorageProvider({
        udidDir: '/tmp/media/udid',
        mediaDir: '/tmp/media',
        signedUrlSecret: 'test-signed-url-secret-123456',
      }),
    ).toThrow(/strictly separate/);
  });

  it('stores UDID files with randomized keys and enforces signed URL expiry', async () => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), 'able-storage-'));
    tempDirs.push(base);

    const provider = createLocalStorageProvider({
      udidDir: path.join(base, 'udid-private'),
      mediaDir: path.join(base, 'media-public'),
      signedUrlSecret: 'test-signed-url-secret-123456',
      ttlSeconds: 300,
    });

    const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const { objectKey } = await provider.saveUdidDocument({
      buffer: samplePdf,
      mimeType: 'application/pdf',
    });

    expect(objectKey).toMatch(/^udid_[0-9a-f-]+\.pdf$/);
    const readBack = await provider.readUdidDocument(objectKey);
    expect(readBack.equals(samplePdf)).toBe(true);

    const t0 = 1_700_000_000_000;
    const { token, ttlSeconds } = provider.issueSignedUdidToken({
      verificationId: '01900000-0000-7000-8000-000000000001',
      objectKey,
      reviewerId: '01900000-0000-7000-8000-000000000002',
      nowMs: t0,
    });
    expect(ttlSeconds).toBe(300);

    expect(provider.verifySignedUdidToken(token, t0 + 60_000).valid).toBe(true);
    expect(provider.verifySignedUdidToken(token, t0 + 301_000)).toMatchObject({
      valid: false,
      reason: 'EXPIRED',
    });
    expect(provider.verifySignedUdidToken(`${token}tamper`, t0 + 10_000)).toMatchObject({
      valid: false,
      reason: 'INVALID',
    });
  });
});
