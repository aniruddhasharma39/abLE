import { Pool } from 'pg';

export function createPool(databaseUrl: string): Pool {
  const needsSslNoVerify = databaseUrl.includes('sslmode=require');
  const cleanUrl = needsSslNoVerify
    ? databaseUrl.replace(/([?&])sslmode=require(&?)/, (_m, p1, p2) => (p2 ? p1 : '')).replace(/\?$/, '')
    : databaseUrl;
  return new Pool({
    connectionString: cleanUrl,
    ssl: needsSslNoVerify ? { rejectUnauthorized: false } : undefined,
  });
}

export async function checkDbHealth(pool: Pool): Promise<'ok' | 'error'> {
  try {
    await pool.query('SELECT 1');
    return 'ok';
  } catch {
    return 'error';
  }
}
