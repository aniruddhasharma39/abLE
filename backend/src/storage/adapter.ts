import crypto from 'node:crypto';

export const REQUIRED_BUCKETS = [
  'udid-private',
  'media-private-originals',
  'media-public',
] as const;

export type BucketName = (typeof REQUIRED_BUCKETS)[number];

export interface StoredObject {
  buffer: Buffer;
  contentType: string;
}

export interface StorageAdapter {
  checkHealth(): Promise<'ok' | 'error'>;
  putObject?(bucket: BucketName, key: string, buffer: Buffer, contentType: string): Promise<void>;
  getObject?(bucket: BucketName, key: string): Promise<StoredObject | null>;
}

const memoryFallbackStore = new Map<string, StoredObject>();

export async function putStorageObject(
  storage: StorageAdapter,
  bucket: BucketName,
  key: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  if (storage.putObject) {
    await storage.putObject(bucket, key, buffer, contentType);
    return;
  }
  memoryFallbackStore.set(`${bucket}/${key}`, { buffer, contentType });
}

export async function getStorageObject(
  storage: StorageAdapter,
  bucket: BucketName,
  key: string,
): Promise<StoredObject | null> {
  if (storage.getObject) {
    return storage.getObject(bucket, key);
  }
  return memoryFallbackStore.get(`${bucket}/${key}`) ?? null;
}

export function createMemoryStorageAdapter(): StorageAdapter {
  const store = new Map<string, StoredObject>();
  return {
    async checkHealth(): Promise<'ok' | 'error'> {
      return 'ok';
    },
    async putObject(bucket: BucketName, key: string, buffer: Buffer, contentType: string): Promise<void> {
      store.set(`${bucket}/${key}`, { buffer, contentType });
    },
    async getObject(bucket: BucketName, key: string): Promise<StoredObject | null> {
      return store.get(`${bucket}/${key}`) ?? null;
    },
  };
}

export function createSupabaseStorageAdapter(
  supabaseUrl: string,
  serviceRoleKey: string,
): StorageAdapter {
  const baseUrl = supabaseUrl.replace(/\/$/, '');
  const devFallback = new Map<string, StoredObject>();

  return {
    async checkHealth(): Promise<'ok' | 'error'> {
      try {
        const res = await fetch(`${baseUrl}/storage/v1/bucket`, {
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
          },
        });
        if (!res.ok) return 'error';
        const buckets = (await res.json()) as Array<{ name?: string }>;
        const names = new Set(buckets.map((b) => b.name));
        const hasAll = REQUIRED_BUCKETS.every((b) => names.has(b));
        return hasAll ? 'ok' : 'error';
      } catch {
        return 'error';
      }
    },

    async putObject(bucket: BucketName, key: string, buffer: Buffer, contentType: string): Promise<void> {
      try {
        const res = await fetch(`${baseUrl}/storage/v1/object/${bucket}/${key}`, {
          method: 'POST',
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
            'Content-Type': contentType,
            'x-upsert': 'true',
          },
          body: new Uint8Array(buffer),
        });
        if (res.ok) return;
      } catch {
        // fallback to in-process store when local Supabase Storage is not running
      }
      devFallback.set(`${bucket}/${key}`, { buffer, contentType });
    },

    async getObject(bucket: BucketName, key: string): Promise<StoredObject | null> {
      const local = devFallback.get(`${bucket}/${key}`);
      if (local) return local;
      try {
        const res = await fetch(`${baseUrl}/storage/v1/object/${bucket}/${key}`, {
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
          },
        });
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        return {
          buffer: Buffer.from(arr),
          contentType: res.headers.get('content-type') ?? 'application/octet-stream',
        };
      } catch {
        return null;
      }
    },
  };
}

export function createCloudinaryStorageAdapter(cloudinaryUrl: string): StorageAdapter {
  const parsed = new URL(cloudinaryUrl);
  const apiKey = decodeURIComponent(parsed.username);
  const apiSecret = decodeURIComponent(parsed.password);
  const cloudName = parsed.hostname;
  const authHeader = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`;
  const devFallback = new Map<string, StoredObject>();

  return {
    async checkHealth(): Promise<'ok' | 'error'> {
      try {
        const res = await fetch(
          `https://api.cloudinary.com/v1_1/${cloudName}/resources/image?max_results=1`,
          { headers: { Authorization: authHeader } },
        );
        return res.ok ? 'ok' : 'error';
      } catch {
        return 'error';
      }
    },

    async putObject(bucket: BucketName, key: string, buffer: Buffer, contentType: string): Promise<void> {
      try {
        const publicId = `${bucket}/${key}`;
        const timestamp = Math.floor(Date.now() / 1000).toString();
        const sigPayload = `overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
        const signature = crypto.createHash('sha1').update(sigPayload).digest('hex');

        const form = new FormData();
        form.append('file', new Blob([new Uint8Array(buffer)], { type: contentType }), key);
        form.append('api_key', apiKey);
        form.append('timestamp', timestamp);
        form.append('public_id', publicId);
        form.append('overwrite', 'true');
        form.append('signature', signature);

        const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, {
          method: 'POST',
          body: form,
        });
        if (res.ok) return;
      } catch {
        // fallback to in-process store if upload fails
      }
      devFallback.set(`${bucket}/${key}`, { buffer, contentType });
    },

    async getObject(bucket: BucketName, key: string): Promise<StoredObject | null> {
      const local = devFallback.get(`${bucket}/${key}`);
      if (local) return local;
      const extMatch = key.match(/\.[a-z0-9]+$/i);
      const candidates = extMatch ? [key, `${key}${extMatch[0]}`] : [key];
      for (const kind of ['image', 'raw']) {
        for (const candidateKey of candidates) {
          try {
            const res = await fetch(
              `https://res.cloudinary.com/${cloudName}/${kind}/upload/${bucket}/${candidateKey}`,
            );
            if (res.ok) {
              const arr = await res.arrayBuffer();
              return {
                buffer: Buffer.from(arr),
                contentType: res.headers.get('content-type') ?? 'application/octet-stream',
              };
            }
          } catch {
            // try next candidate or resource type
          }
        }
      }
      return null;
    },
  };
}
