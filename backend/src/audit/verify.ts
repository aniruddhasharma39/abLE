import 'dotenv/config';
import type { Pool } from 'pg';
import { loadEnv } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { computeEntryHash } from './logger.js';

export interface AuditVerifyResult {
  valid: boolean;
  checkedCount: number;
  brokenAtAuditId?: number;
  reason?: string;
}

export async function verifyAuditHashChain(pool: Pool): Promise<AuditVerifyResult> {
  const res = await pool.query<{
    audit_id: string | number;
    occurred_at: Date | string;
    actor_id: string | null;
    on_behalf_of_id: string | null;
    actor_role: string;
    action: string;
    target_type: string;
    target_id: string;
    before_hash: string;
    after_hash: string;
    prev_entry_hash: string;
    entry_hash: string;
  }>(
    `SELECT audit_id, occurred_at, actor_id, on_behalf_of_id, actor_role, action,
            target_type, target_id, before_hash, after_hash, prev_entry_hash, entry_hash
     FROM audit_logs
     ORDER BY audit_id ASC`,
  );

  let expectedPrev = 'GENESIS';
  for (const row of res.rows) {
    const auditId = Number(row.audit_id);
    if (row.prev_entry_hash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: res.rows.length,
        brokenAtAuditId: auditId,
        reason: `prev_entry_hash mismatch at audit_id ${auditId}`,
      };
    }

    const occurredAtIso =
      row.occurred_at instanceof Date
        ? row.occurred_at.toISOString()
        : new Date(row.occurred_at).toISOString();

    const expectedHash = computeEntryHash(
      row.prev_entry_hash,
      occurredAtIso,
      {
        actorId: row.actor_id,
        onBehalfOfId: row.on_behalf_of_id,
        actorRole: row.actor_role,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
      },
      row.before_hash,
      row.after_hash,
    );

    if (row.entry_hash !== expectedHash) {
      return {
        valid: false,
        checkedCount: res.rows.length,
        brokenAtAuditId: auditId,
        reason: `entry_hash mismatch at audit_id ${auditId}`,
      };
    }

    expectedPrev = row.entry_hash;
  }

  return { valid: true, checkedCount: res.rows.length };
}

if (process.argv[1]?.endsWith('verify.ts') || process.argv[1]?.endsWith('verify.js')) {
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL);
  verifyAuditHashChain(pool)
    .then((result) => {
      console.log('Audit hash-chain verification:', result);
      if (!result.valid) process.exit(1);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
