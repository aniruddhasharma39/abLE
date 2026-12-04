import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { LIMITS } from '@divyang/shared';
import { newId } from '../../common/uuid.js';

const MIME_TO_EXT = Object.freeze({
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
});

const PUBLIC_IMAGE_MIME_TO_EXT = Object.freeze({
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
});

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

/**
 * StorageProvider interface + local disk adapter (ADR-009, SA-02, NFR-SEC-03).
 * UDID documents live in udidDir strictly outside any static/public media path.
 */
export function createLocalStorageProvider({
  udidDir,
  mediaDir,
  signedUrlSecret,
  ttlSeconds = LIMITS.UDID_SIGNED_URL_MAX_SECONDS,
}) {
  const resolvedUdidDir = path.resolve(udidDir);
  const resolvedMediaDir = path.resolve(mediaDir);

  if (
    resolvedUdidDir === resolvedMediaDir ||
    resolvedUdidDir.startsWith(`${resolvedMediaDir}${path.sep}`) ||
    resolvedMediaDir.startsWith(`${resolvedUdidDir}${path.sep}`)
  ) {
    throw new Error('UDID private storage directory must be strictly separate from public media.');
  }

  const effectiveTtl = Math.min(Number(ttlSeconds) || 300, LIMITS.UDID_SIGNED_URL_MAX_SECONDS);

  function safePathIn(rootDir, objectKey) {
    if (!objectKey || !/^[a-zA-Z0-9._-]+$/.test(objectKey)) {
      throw new Error('Invalid storage object key.');
    }
    const target = path.resolve(rootDir, objectKey);
    if (!target.startsWith(`${rootDir}${path.sep}`)) {
      throw new Error('Storage path traversal rejected.');
    }
    return target;
  }

  function safeUdidPath(objectKey) {
    return safePathIn(resolvedUdidDir, objectKey);
  }

  function safeMediaPath(objectKey) {
    return safePathIn(resolvedMediaDir, objectKey);
  }

  function signPayload(encodedPayload) {
    return crypto.createHmac('sha256', signedUrlSecret).update(encodedPayload).digest('base64url');
  }

  return {
    async saveUdidDocument({ buffer, mimeType }) {
      const ext = MIME_TO_EXT[mimeType];
      if (!ext) {
        throw new Error(`Unsupported UDID document MIME type: ${mimeType}`);
      }
      await fs.mkdir(resolvedUdidDir, { recursive: true });
      // Randomized storage key per NFR-SEC-12.
      const objectKey = `udid_${newId()}${ext}`;
      const filePath = safeUdidPath(objectKey);
      await fs.writeFile(filePath, buffer, { mode: 0o600 });
      return { objectKey };
    },

    async readUdidDocument(objectKey) {
      const filePath = safeUdidPath(objectKey);
      return fs.readFile(filePath);
    },

    async savePublicImage({ buffer, mimeType }) {
      const ext = PUBLIC_IMAGE_MIME_TO_EXT[mimeType];
      if (!ext) {
        throw new Error(`Unsupported public image MIME type: ${mimeType}`);
      }
      await fs.mkdir(resolvedMediaDir, { recursive: true });
      const objectKey = `img_${newId()}${ext}`;
      const filePath = safeMediaPath(objectKey);
      await fs.writeFile(filePath, buffer, { mode: 0o644 });
      return { objectKey };
    },

    async readPublicImage(objectKey) {
      const filePath = safeMediaPath(objectKey);
      return fs.readFile(filePath);
    },

    issueSignedUdidToken({ verificationId, objectKey, reviewerId, nowMs = Date.now() }) {
      const exp = Math.floor(nowMs / 1000) + effectiveTtl;
      const payload = JSON.stringify({
        vid: verificationId,
        key: objectKey,
        rid: reviewerId,
        exp,
      });
      const encoded = base64UrlEncode(payload);
      const sig = signPayload(encoded);
      return {
        token: `${encoded}.${sig}`,
        expiresAt: new Date(exp * 1000).toISOString(),
        ttlSeconds: effectiveTtl,
      };
    },

    verifySignedUdidToken(token, nowMs = Date.now()) {
      if (typeof token !== 'string') {
        return { valid: false, reason: 'INVALID' };
      }
      const parts = token.split('.');
      if (parts.length !== 2) {
        return { valid: false, reason: 'INVALID' };
      }
      const [encoded, sig] = parts;
      const expectedSig = signPayload(encoded);

      const sigBuf = Buffer.from(sig);
      const expectedBuf = Buffer.from(expectedSig);
      if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return { valid: false, reason: 'INVALID' };
      }

      let parsed;
      try {
        parsed = JSON.parse(base64UrlDecode(encoded));
      } catch {
        return { valid: false, reason: 'INVALID' };
      }

      if (!parsed || typeof parsed.exp !== 'number' || !parsed.vid || !parsed.key || !parsed.rid) {
        return { valid: false, reason: 'INVALID' };
      }

      if (parsed.exp <= Math.floor(nowMs / 1000)) {
        return { valid: false, reason: 'EXPIRED', payload: parsed };
      }

      return { valid: true, payload: parsed };
    },
  };
}
