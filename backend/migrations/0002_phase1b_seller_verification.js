/**
 * Phase 1b schema: UDIDVerifications (DM-UDV), VerificationFlags (FR-UDID-03 / RK-03),
 * SellerProfiles verification metadata (FR-UDID-09), and Notifications (7.8 / FR-UDID-04).
 */

export async function up(knex) {
  await knex.schema.alterTable('seller_profiles', (table) => {
    table.timestamp('verified_at', { useTz: true }).nullable();
    table.text('fraud_flag').notNullable().defaultTo('NONE');
  });

  await knex.raw(
    "ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_fraud_flag_chk CHECK (fraud_flag IN ('NONE', 'DUPLICATE_UDID'));",
  );

  await knex.schema.createTable('udid_verifications', (table) => {
    table.uuid('verification_id').primary();
    table
      .uuid('seller_id')
      .notNullable()
      .references('seller_id')
      .inTable('seller_profiles')
      .onDelete('CASCADE');
    table.integer('attempt_no').notNullable();
    table
      .uuid('prior_verification_id')
      .nullable()
      .references('verification_id')
      .inTable('udid_verifications');
    table.text('udid_number_enc').notNullable();
    table.text('udid_number_hash').notNullable();
    table.text('udid_number_masked').notNullable();
    table.text('document_type').notNullable();
    table.text('document_object_key').notNullable();
    table.text('document_mime_type').notNullable();
    table.integer('document_size_bytes').notNullable();
    table.text('validity_type').notNullable();
    table.date('valid_until').nullable();
    table.jsonb('precheck_result').notNullable().defaultTo('{}');
    table.text('fraud_flag').notNullable().defaultTo('NONE');
    table.text('status').notNullable().defaultTo('SUBMITTED');
    table.uuid('reviewer_id').nullable().references('user_id').inTable('users');
    table.text('decision_reason_code').nullable();
    table.text('decision_note').nullable();
    table.timestamp('submitted_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('decided_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.unique(['seller_id', 'attempt_no'], {
      indexName: 'udid_verifications_seller_attempt_uq',
    });
    table.check(
      "document_type IN ('UDID_CARD', 'DISABILITY_CERTIFICATE')",
      [],
      'udid_verifications_doc_type_chk',
    );
    table.check(
      "validity_type IN ('PERMANENT', 'TEMPORARY')",
      [],
      'udid_verifications_validity_chk',
    );
    table.check(
      "status IN ('SUBMITTED', 'APPROVED', 'REJECTED')",
      [],
      'udid_verifications_status_chk',
    );
    table.check(
      "fraud_flag IN ('NONE', 'DUPLICATE_UDID')",
      [],
      'udid_verifications_fraud_flag_chk',
    );
    table.index(['status', 'submitted_at'], 'udid_verifications_queue_idx');
  });

  await knex.raw(
    "CREATE UNIQUE INDEX udid_verifications_active_hash_uq ON udid_verifications (udid_number_hash) WHERE status IN ('SUBMITTED', 'APPROVED');",
  );

  await knex.schema.createTable('verification_flags', (table) => {
    table.uuid('flag_id').primary();
    table.text('flag_type').notNullable();
    table.text('udid_number_hash').notNullable();
    table
      .uuid('existing_seller_id')
      .notNullable()
      .references('seller_id')
      .inTable('seller_profiles')
      .onDelete('CASCADE');
    table
      .uuid('attempted_seller_id')
      .notNullable()
      .references('seller_id')
      .inTable('seller_profiles')
      .onDelete('CASCADE');
    table.text('status').notNullable().defaultTo('OPEN');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('resolved_at', { useTz: true }).nullable();

    table.index(['status', 'created_at'], 'verification_flags_open_idx');
  });

  await knex.schema.createTable('notifications', (table) => {
    table.uuid('notification_id').primary();
    table.uuid('user_id').notNullable().references('user_id').inTable('users').onDelete('CASCADE');
    table.text('event').notNullable();
    table.text('channel').notNullable();
    table.text('title').notNullable();
    table.text('body').notNullable();
    table.jsonb('metadata').notNullable().defaultTo('{}');
    table.text('status').notNullable().defaultTo('SENT');
    table.timestamp('sent_at', { useTz: true }).nullable();
    table.timestamp('read_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.check("channel IN ('IN_APP', 'EMAIL', 'SMS')", [], 'notifications_channel_chk');
    table.check("status IN ('PENDING', 'SENT', 'FAILED', 'READ')", [], 'notifications_status_chk');
    table.index(['user_id', 'created_at'], 'notifications_user_idx');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('notifications');
  await knex.schema.dropTableIfExists('verification_flags');
  await knex.schema.dropTableIfExists('udid_verifications');
  await knex.raw(
    'ALTER TABLE seller_profiles DROP CONSTRAINT IF EXISTS seller_profiles_fraud_flag_chk;',
  );
  await knex.schema.alterTable('seller_profiles', (table) => {
    table.dropColumn('fraud_flag');
    table.dropColumn('verified_at');
  });
}
