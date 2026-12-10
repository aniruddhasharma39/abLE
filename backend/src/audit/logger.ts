import crypto from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export interface AuditEntryInput {
  actorId: string | null;
  onBehalfOfId?: string | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  beforeState?: unknown;
  afterState?: unknown;
  ipAddress?: string | null;
  requestId?: string | null;
  userAgent?: string | null;
}

export function sha256Json(value: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex');
}

export function computeEntryHash(
  prevEntryHash: string,
  occurredAtIso: string,
  input: Pick<AuditEntryInput, 'actorId' | 'onBehalfOfId' | 'actorRole' | 'action' | 'targetType' | 'targetId'>,
  beforeHash: string,
  afterHash: string,
): string {
  const payload = [
    prevEntryHash,
    occurredAtIso,
    input.actorId ?? 'anonymous',
    input.onBehalfOfId ?? '',
    input.actorRole,
    input.action,
    input.targetType,
    input.targetId,
    beforeHash,
    afterHash,
  ].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

let auditQueue: Promise<void> = Promise.resolve();

function serializeAudit<T>(fn: () => Promise<T>): Promise<T> {
  const next = auditQueue.then(fn, fn);
  auditQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export async function writeAuditLogWithClient(
  client: Pool | PoolClient,
  input: AuditEntryInput,
  forceFail = false,
): Promise<void> {
  if (forceFail) {
    throw Object.assign(new Error('Injected audit write failure'), { code: 'AUDIT_WRITE_FAILED' });
  }
  await serializeAudit(async () => {
    const occurredAt = new Date().toISOString();
    const beforeHash = sha256Json(input.beforeState);
    const afterHash = sha256Json(input.afterState);

    const prevRes = await client.query<{ entry_hash: string }>(
      'SELECT entry_hash FROM audit_logs ORDER BY audit_id DESC LIMIT 1',
    );
    const prevEntryHash = prevRes.rows[0]?.entry_hash ?? 'GENESIS';
    const entryHash = computeEntryHash(prevEntryHash, occurredAt, input, beforeHash, afterHash);

    await client.query(
      `INSERT INTO audit_logs (
        occurred_at, actor_id, on_behalf_of_id, actor_role, action,
        target_type, target_id, before_hash, after_hash,
        prev_entry_hash, entry_hash, ip_address, request_id, user_agent
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        occurredAt,
        input.actorId,
        input.onBehalfOfId ?? null,
        input.actorRole,
        input.action,
        input.targetType,
        input.targetId,
        beforeHash,
        afterHash,
        prevEntryHash,
        entryHash,
        input.ipAddress ?? null,
        input.requestId ?? null,
        input.userAgent ?? null,
      ],
    );
  });
}

export async function writeAuditLog(pool: Pool, input: AuditEntryInput): Promise<void> {
  await writeAuditLogWithClient(pool, input);
}
