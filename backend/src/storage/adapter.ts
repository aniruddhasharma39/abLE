export const REQUIRED_BUCKETS = [
  'udid-private',
  'media-private-originals',
  'media-public',
] as const;

export interface StorageAdapter {
  checkHealth(): Promise<'ok' | 'error'>;
}

export function createSupabaseStorageAdapter(
  supabaseUrl: string,
  serviceRoleKey: string,
): StorageAdapter {
  return {
    async checkHealth(): Promise<'ok' | 'error'> {
      try {
        const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/storage/v1/bucket`, {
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
  };
}
