/**
 * Phase 1a core schema: Users (DM-USR), minimal draft SellerProfiles (FR-ONB-03 / AM-03 stub),
 * ConsentRecords (FR-ONB-04), OtpChallenges (FR-AUTH-01/02), Sessions (FR-AUTH-04),
 * and append-only AuditLogs (DM-AUD, SA-05, ADR-007).
 *
 * Strictly zero Order, Payment, or Invoice entities (FR-BND-04).
 */

export async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm;');

  await knex.schema.createTable('users', (table) => {
    table.uuid('user_id').primary();
    table.text('role').notNullable();
    table.specificType('admin_scopes', 'text[]').notNullable().defaultTo('{}');
    table.text('email').nullable();
    table.boolean('email_verified').notNullable().defaultTo(false);
    table.text('mobile').nullable();
    table.boolean('mobile_verified').notNullable().defaultTo(false);
    table.text('password_hash').nullable();
    table.string('display_name', 100).notNullable();
    table.date('date_of_birth').nullable();
    table.string('gender', 40).nullable();
    table.string('city', 100).nullable();
    table.string('state', 100).nullable();
    table.text('buyer_type').nullable();
    table.string('org_name', 150).nullable();
    table.string('gstin', 15).nullable();
    table.string('designation', 100).nullable();
    table.text('account_status').notNullable().defaultTo('ACTIVE');
    table.text('preferred_language').notNullable().defaultTo('en');
    table.text('mfa_secret').nullable();
    table.text('consent_version').nullable();
    table.timestamp('consent_at', { useTz: true }).nullable();
    table.timestamp('last_login_at', { useTz: true }).nullable();
    table.timestamp('deleted_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.check("role IN ('ADMIN', 'SELLER', 'BUYER')", [], 'users_role_chk');
    table.check(
      "buyer_type IS NULL OR buyer_type IN ('INDIVIDUAL', 'CORPORATE')",
      [],
      'users_buyer_type_chk',
    );
    table.check(
      "account_status IN ('ACTIVE', 'SUSPENDED', 'REMOVED')",
      [],
      'users_account_status_chk',
    );
    table.check("preferred_language IN ('en', 'hi')", [], 'users_language_chk');
    table.check('(email IS NOT NULL OR mobile IS NOT NULL)', [], 'users_contact_required_chk');
  });

  await knex.raw(
    'CREATE UNIQUE INDEX users_email_uq ON users (LOWER(email)) WHERE email IS NOT NULL AND deleted_at IS NULL;',
  );
  await knex.raw(
    'CREATE UNIQUE INDEX users_mobile_uq ON users (mobile) WHERE mobile IS NOT NULL AND deleted_at IS NULL;',
  );

  // Enforce immutable role at DB level (FR-ONB-01).
  await knex.raw(`
    CREATE OR REPLACE FUNCTION prevent_user_role_change()
    RETURNS trigger AS $$
    BEGIN
      IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'users.role is immutable after creation (FR-ONB-01)';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER users_immutable_role_trg
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION prevent_user_role_change();
  `);

  await knex.schema.createTable('seller_profiles', (table) => {
    table.uuid('seller_id').primary().references('user_id').inTable('users').onDelete('CASCADE');
    table.text('verification_state').notNullable().defaultTo('DRAFT');
    table.string('city', 100).nullable();
    table.string('state', 100).nullable();
    table.text('contact_visibility').notNullable().defaultTo('GATED');
    // AM-03 minor/guardian schema stubs (full workflow deferred to Phase 2).
    table.boolean('is_minor').notNullable().defaultTo(false);
    table.uuid('guardian_user_id').nullable().references('user_id').inTable('users');
    table.boolean('managed_by_flag').notNullable().defaultTo(false);
    table.string('manager_name', 100).nullable();
    table.string('manager_relation', 100).nullable();
    table.string('manager_mobile', 20).nullable();
    table.timestamp('manager_consent_at', { useTz: true }).nullable();
    table.boolean('manager_disclosed_publicly').notNullable().defaultTo(false);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.check(
      "verification_state IN ('DRAFT', 'PENDING_VERIFICATION', 'APPROVED', 'REJECTED', 'SUSPENDED', 'UDID_EXPIRED')",
      [],
      'seller_profiles_state_chk',
    );
    table.check(
      "contact_visibility IN ('PUBLIC_TO_LOGGED_IN', 'GATED')",
      [],
      'seller_profiles_contact_visibility_chk',
    );
  });

  await knex.schema.createTable('consent_records', (table) => {
    table.uuid('consent_id').primary();
    table.uuid('user_id').notNullable().references('user_id').inTable('users').onDelete('CASCADE');
    table.text('purpose').notNullable();
    table.text('notice_version').notNullable();
    table.text('source_ip').nullable();
    table.timestamp('granted_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('withdrawn_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['user_id', 'purpose'], 'consent_records_user_purpose_idx');
  });

  await knex.schema.createTable('otp_challenges', (table) => {
    table.uuid('challenge_id').primary();
    table.uuid('user_id').nullable().references('user_id').inTable('users').onDelete('CASCADE');
    table.text('channel').notNullable();
    table.text('destination').notNullable();
    table.text('purpose').notNullable();
    table.text('otp_hash').notNullable();
    table.integer('attempt_count').notNullable().defaultTo(0);
    table.integer('max_attempts').notNullable().defaultTo(5);
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('locked_until', { useTz: true }).nullable();
    table.timestamp('consumed_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.check("channel IN ('MOBILE', 'EMAIL')", [], 'otp_challenges_channel_chk');
    table.check("purpose IN ('CHANNEL_VERIFY', 'LOGIN')", [], 'otp_challenges_purpose_chk');
    table.index(['destination', 'purpose', 'created_at'], 'otp_challenges_dest_purpose_idx');
  });

  await knex.schema.createTable('sessions', (table) => {
    table.uuid('session_id').primary();
    table.uuid('user_id').notNullable().references('user_id').inTable('users').onDelete('CASCADE');
    table.text('refresh_token_hash').notNullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('revoked_at', { useTz: true }).nullable();
    table.text('revoke_reason').nullable();
    table.text('ip_address').nullable();
    table.text('user_agent').nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['user_id', 'revoked_at'], 'sessions_user_revoked_idx');
  });

  await knex.schema.createTable('audit_logs', (table) => {
    table.bigIncrements('audit_id').primary();
    table.timestamp('occurred_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.uuid('actor_id').nullable().references('user_id').inTable('users');
    table.uuid('on_behalf_of_id').nullable().references('user_id').inTable('users');
    table.text('actor_role').notNullable();
    table.text('action').notNullable();
    table.text('target_type').notNullable();
    table.uuid('target_id').nullable();
    table.text('before_hash').nullable();
    table.text('after_hash').nullable();
    table.text('prev_entry_hash').nullable();
    table.text('entry_hash').nullable();
    table.text('ip_address').nullable();
    table.text('request_id').nullable();
    table.text('user_agent').nullable();

    table.index(['occurred_at'], 'audit_logs_occurred_at_idx');
    table.index(['actor_id', 'occurred_at'], 'audit_logs_actor_idx');
    table.index(['target_type', 'target_id'], 'audit_logs_target_idx');
  });

  // Enforce append-only immutability on audit_logs (DM-AUD, FR-AUD-02, ADR-007).
  await knex.raw(`
    CREATE OR REPLACE FUNCTION prevent_audit_logs_mutation()
    RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'audit_logs is append-only: UPDATE and DELETE are forbidden (DM-AUD)';
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER audit_logs_append_only_trg
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION prevent_audit_logs_mutation();

    REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM PUBLIC;

    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'able_audit_reader') THEN
        CREATE ROLE able_audit_reader NOLOGIN;
      END IF;
      GRANT SELECT ON audit_logs TO able_audit_reader;
    EXCEPTION
      WHEN insufficient_privilege THEN
        NULL;
    END $$;
  `);
}

export async function down(knex) {
  await knex.raw('DROP TRIGGER IF EXISTS audit_logs_append_only_trg ON audit_logs;');
  await knex.raw('DROP FUNCTION IF EXISTS prevent_audit_logs_mutation();');
  await knex.schema.dropTableIfExists('audit_logs');
  await knex.schema.dropTableIfExists('sessions');
  await knex.schema.dropTableIfExists('otp_challenges');
  await knex.schema.dropTableIfExists('consent_records');
  await knex.schema.dropTableIfExists('seller_profiles');
  await knex.raw('DROP TRIGGER IF EXISTS users_immutable_role_trg ON users;');
  await knex.raw('DROP FUNCTION IF EXISTS prevent_user_role_change();');
  await knex.schema.dropTableIfExists('users');
}
