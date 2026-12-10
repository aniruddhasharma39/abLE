import crypto from 'node:crypto';

const DEV_KEY = crypto.createHash('sha256').update('divyang-dev-udid-envelope-key').digest();

export interface KeyProvider {
  getKey(): Buffer;
}

export const defaultKeyProvider: KeyProvider = {
  getKey: () => DEV_KEY,
};

export function encryptUdid(plain: string, keyProvider: KeyProvider = defaultKeyProvider): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyProvider.getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptUdid(cipherText: string, keyProvider: KeyProvider = defaultKeyProvider): string {
  const [ivHex, tagHex, dataHex] = cipherText.split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Invalid encrypted UDID payload');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    keyProvider.getKey(),
    Buffer.from(ivHex, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function hashUdid(plain: string): string {
  return crypto.createHash('sha256').update(plain.trim().toUpperCase()).digest('hex');
}

export function maskUdid(plain: string): string {
  const trimmed = plain.trim();
  if (trimmed.length <= 6) {
    return '****';
  }
  const first4 = trimmed.slice(0, 4);
  const last2 = trimmed.slice(-2);
  return `${first4}${'*'.repeat(trimmed.length - 6)}${last2}`;
}

export function createSignedDocToken(
  verificationId: string,
  reviewerId: string,
  secret: string,
  ttlSeconds = 300,
  nowMs = Date.now(),
): { exp: number; sig: string } {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `${verificationId}:${reviewerId}:${exp}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return { exp, sig };
}

export function verifySignedDocToken(
  verificationId: string,
  reviewerId: string,
  exp: number,
  sig: string,
  secret: string,
  nowMs = Date.now(),
): boolean {
  if (Math.floor(nowMs / 1000) > exp) {
    return false;
  }
  const payload = `${verificationId}:${reviewerId}:${exp}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
