import 'dotenv/config';
import type { Pool } from 'pg';
import { loadEnv } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { writeAuditLog } from '../audit/logger.js';

export interface EmbedCheckResult {
  checkedCount: number;
  unavailableCount: number;
}

export type EmbedFetcher = (url: string) => Promise<{ ok: boolean; status: number }>;

export const defaultEmbedFetcher: EmbedFetcher = async (url: string) => {
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
};

export async function runBrokenEmbedChecker(
  pool: Pool,
  fetcher: EmbedFetcher = defaultEmbedFetcher,
): Promise<EmbedCheckResult> {
  const rows = await pool.query<{
    embed_id: string;
    seller_id: string;
    original_url: string;
    title: string;
  }>("SELECT embed_id, seller_id, original_url, title FROM profile_embeds WHERE status = 'ACTIVE'");

  let checkedCount = 0;
  let unavailableCount = 0;

  for (const row of rows.rows) {
    checkedCount++;
    const result = await fetcher(row.original_url);
    if (!result.ok && (result.status >= 400 || result.status === 0)) {
      await pool.query(
        "UPDATE profile_embeds SET status = 'MEDIA_UNAVAILABLE', last_checked_at = NOW(), updated_at = NOW() WHERE embed_id = $1",
        [row.embed_id],
      );
      await pool.query(
        "INSERT INTO notifications (user_id, event, channel, payload) VALUES ($1, 'EMBED_MEDIA_UNAVAILABLE', 'IN_APP', $2::jsonb)",
        [row.seller_id, JSON.stringify({ embedId: row.embed_id, title: row.title, status: result.status })],
      );
      await writeAuditLog(pool, {
        actorId: null,
        actorRole: 'SCHEDULER',
        action: 'EMBED_MARKED_UNAVAILABLE',
        targetType: 'PROFILE_EMBED',
        targetId: row.embed_id,
        afterState: { status: 'MEDIA_UNAVAILABLE', httpStatus: result.status },
      });
      unavailableCount++;
    } else {
      await pool.query('UPDATE profile_embeds SET last_checked_at = NOW() WHERE embed_id = $1', [
        row.embed_id,
      ]);
    }
  }

  return { checkedCount, unavailableCount };
}

if (process.argv[1]?.endsWith('checkEmbeds.ts') || process.argv[1]?.endsWith('checkEmbeds.js')) {
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL);
  runBrokenEmbedChecker(pool)
    .then((res) => {
      console.log('Embed check completed:', res);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
