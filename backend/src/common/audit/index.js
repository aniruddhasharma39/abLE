import crypto from 'node:crypto';

function canonicalize(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = canonicalize(value[key]);
    }
    return out;
  }
  return value;
}

export function sha256State(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const normalized = JSON.stringify(canonicalize(value));
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Append-only audit logger writing inside the active DB transaction (SA-05, NFR-AUD-01, DM-AUD).
 */
export function createAuditLogger() {
  return {
    async log(
      trx,
      {
        actorId = null,
        onBehalfOfId = null,
        actorRole,
        action,
        targetType,
        targetId = null,
        beforeState = null,
        afterState = null,
        ipAddress = null,
        requestId = null,
        userAgent = null,
      },
    ) {
      if (!trx || typeof trx !== 'function') {
        throw new Error('Audit log requires an active database transaction (SA-05)');
      }

      const [row] = await trx('audit_logs')
        .insert({
          actor_id: actorId,
          on_behalf_of_id: onBehalfOfId,
          actor_role: actorRole,
          action,
          target_type: targetType,
          target_id: targetId,
          before_hash: sha256State(beforeState),
          after_hash: sha256State(afterState),
          prev_entry_hash: null,
          entry_hash: null,
          ip_address: ipAddress,
          request_id: requestId,
          user_agent: userAgent,
        })
        .returning('*');

      return row;
    },
  };
}
