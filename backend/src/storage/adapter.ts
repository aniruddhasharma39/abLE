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
