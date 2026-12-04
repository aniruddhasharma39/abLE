import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import {
  ACCOUNT_STATUS,
  ADMIN_SCOPES,
  CONSENT_NOTICE_VERSION,
  LANGUAGES,
  USER_ROLES,
} from '@divyang/shared';
import { loadEnv } from '../src/config/env.js';
import { createDb } from '../src/common/db.js';
import { createAuditLogger } from '../src/common/audit/index.js';
import { newId } from '../src/common/uuid.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');

if (fs.existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

/**
 * CLI helper to provision an Admin account (DEC-08, OQ-05, AM-04).
 * Usage: node scripts/create-admin.js <email> <password> <displayName> [REVIEWER,SUPER_ADMIN]
 */
async function main() {
  const [, , emailArg, passwordArg, displayNameArg, scopesArg] = process.argv;
  if (!emailArg || !passwordArg || !displayNameArg) {
    console.error(
      'Usage: node scripts/create-admin.js <email> <password> <displayName> [REVIEWER,MODERATOR,SUPER_ADMIN]',
    );
    process.exit(1);
  }

  const scopes = (
    scopesArg ? scopesArg.split(',') : [ADMIN_SCOPES.REVIEWER, ADMIN_SCOPES.SUPER_ADMIN]
  )
    .map((s) => s.trim())
    .filter((s) => Object.values(ADMIN_SCOPES).includes(s));

  const env = loadEnv();
  const db = createDb(env.DATABASE_URL);
  const auditLogger = createAuditLogger();

  try {
    const email = emailArg.trim().toLowerCase();
    const passwordHash = await argon2.hash(passwordArg, { type: argon2.argon2id });

    await db.transaction(async (trx) => {
      const existing = await trx('users')
        .whereRaw('LOWER(email) = LOWER(?)', [email])
        .whereNull('deleted_at')
        .first();
      if (existing) {
        throw new Error(`Account with email ${email} already exists.`);
      }

      const userId = newId();
      await trx('users').insert({
        user_id: userId,
        role: USER_ROLES.ADMIN,
        admin_scopes: scopes,
        email,
        email_verified: true,
        password_hash: passwordHash,
        display_name: displayNameArg.trim(),
        account_status: ACCOUNT_STATUS.ACTIVE,
        preferred_language: LANGUAGES.EN,
        consent_version: CONSENT_NOTICE_VERSION,
        consent_at: trx.fn.now(),
      });

      await auditLogger.log(trx, {
        actorId: userId,
        actorRole: USER_ROLES.ADMIN,
        action: 'ADMIN_PROVISIONED_CLI',
        targetType: 'USER',
        targetId: userId,
        afterState: { email, adminScopes: scopes },
      });

      console.log(`Provisioned Admin ${email} (${userId}) with scopes [${scopes.join(', ')}].`);
    });
  } finally {
    await db.destroy();
  }
}

main().catch((err) => {
  console.error('create-admin failed:', err.message);
  process.exit(1);
});
