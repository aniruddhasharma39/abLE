import crypto from 'node:crypto';

export function maskUdidNumber(raw) {
  const value = String(raw || '').trim();
  if (value.length <= 6) {
    return '*'.repeat(Math.max(4, value.length));
  }
  const head = value.slice(0, 4);
  const tail = value.slice(-2);
  return `${head}${'*'.repeat(value.length - 6)}${tail}`;
}

export function hashUdidNumber(raw, hexKey) {
  const normalized = String(raw || '')
    .trim()
    .toUpperCase();
  return crypto.createHmac('sha256', Buffer.from(hexKey, 'hex')).update(normalized).digest('hex');
}

export function encryptUdidNumber(raw, hexKey) {
  const key = Buffer.from(hexKey, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(raw), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${ciphertext.toString('hex')}`;
}

export function decryptUdidNumber(encoded, hexKey) {
  const [ivHex, tagHex, dataHex] = String(encoded || '').split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Invalid encrypted UDID payload.');
  }
  const key = Buffer.from(hexKey, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const plain = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return plain.toString('utf8');
}
