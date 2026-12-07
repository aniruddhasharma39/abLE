/**
 * Phase 1d schema: Seller contact visibility channels (FR-PRIV-05..08, DEC-13),
 * pg_trgm indexes for bilingual/typo search (FR-SRCH-01),
 * and Inquiries (DM-INQ, FR-INQ-01..07, DEC-11..12).
 *
 * Strictly zero Order, Payment, or Invoice entities (FR-BND-04).
 */

export async function up(knex) {
  await knex.schema.alterTable('seller_profiles', (table) => {
    table.text('contact_phone').nullable();
    table.text('contact_email').nullable();
    table.text('contact_whatsapp').nullable();
    table.specificType('selected_contact_channels', 'text[]').notNullable().defaultTo('{}');
    table.timestamp('contact_mode_switched_at', { useTz: true }).nullable();
  });

  await knex.raw(
    'CREATE INDEX IF NOT EXISTS listings_title_trgm_idx ON listings USING GIN (title gin_trgm_ops);',
  );
  await knex.raw(
    'CREATE INDEX IF NOT EXISTS listings_description_trgm_idx ON listings USING GIN (description gin_trgm_ops);',
  );
  await knex.raw(
    'CREATE INDEX IF NOT EXISTS seller_profiles_headline_trgm_idx ON seller_profiles USING GIN (headline gin_trgm_ops);',
  );
  await knex.raw(
    'CREATE INDEX IF NOT EXISTS users_display_name_trgm_idx ON users USING GIN (display_name gin_trgm_ops);',
  );

  await knex.schema.createTable('inquiries', (table) => {
    table.uuid('inquiry_id').primary();
    table.uuid('buyer_id').notNullable().references('user_id').inTable('users').onDelete('CASCADE');
    table
      .uuid('seller_id')
      .notNullable()
      .references('seller_id')
      .inTable('seller_profiles')
      .onDelete('CASCADE');
    table
      .uuid('listing_id')
      .nullable()
      .references('listing_id')
      .inTable('listings')
      .onDelete('SET NULL');
    table.text('target_type').notNullable();
    table.text('need_type').notNullable();
    table.integer('quantity').nullable();
    table.date('event_date').nullable();
    table.string('location_city', 100).notNullable();
    table.string('location_state', 100).nullable();
    table.decimal('budget_inr', 14, 2).nullable();
    table.text('message').notNullable();
    table.text('preferred_contact_channel').notNullable();
    table.boolean('consent_share_contact').notNullable();
    table.string('org_name', 150).nullable();
    table.string('designation', 100).nullable();
    table.string('gstin', 15).nullable();
    table.text('buyer_contact_snapshot_enc').notNullable();
    table.specificType('revealed_seller_channels', 'text[]').notNullable().defaultTo('{}');
    table.text('seller_contact_snapshot_enc').nullable();
    table.text('state').notNullable().defaultTo('SUBMITTED');
    table.text('decline_reason').nullable();
    table.text('decline_note').nullable();
    table.timestamp('pending_decline_until', { useTz: true }).nullable();
    table
      .uuid('resubmitted_from_inquiry_id')
      .nullable()
      .references('inquiry_id')
      .inTable('inquiries');
    table.timestamp('reminder_day2_sent_at', { useTz: true }).nullable();
    table.timestamp('reminder_day5_sent_at', { useTz: true }).nullable();
    table.timestamp('submitted_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('responded_at', { useTz: true }).nullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('contact_revealed_at', { useTz: true }).nullable();
    table.timestamp('reveal_access_until', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.check("target_type IN ('PRODUCT', 'SERVICE')", [], 'inquiries_target_type_chk');
    table.check("need_type IN ('INDIVIDUAL', 'CORPORATE')", [], 'inquiries_need_type_chk');
    table.check(
      "preferred_contact_channel IN ('PHONE', 'EMAIL', 'WHATSAPP')",
      [],
      'inquiries_pref_channel_chk',
    );
    table.check(
      "state IN ('SUBMITTED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REPORTED')",
      [],
      'inquiries_state_chk',
    );
    table.check('consent_share_contact = true', [], 'inquiries_consent_required_chk');

    table.index(['seller_id', 'state', 'submitted_at'], 'inquiries_seller_inbox_idx');
    table.index(['buyer_id', 'state', 'submitted_at'], 'inquiries_buyer_inbox_idx');
    table.index(['state', 'expires_at'], 'inquiries_expiry_idx');
  });

  await knex.raw(
    'CREATE UNIQUE INDEX inquiries_single_resubmit_uq ON inquiries (resubmitted_from_inquiry_id) WHERE resubmitted_from_inquiry_id IS NOT NULL;',
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('inquiries');

  await knex.raw('DROP INDEX IF EXISTS users_display_name_trgm_idx;');
  await knex.raw('DROP INDEX IF EXISTS seller_profiles_headline_trgm_idx;');
  await knex.raw('DROP INDEX IF EXISTS listings_description_trgm_idx;');
  await knex.raw('DROP INDEX IF EXISTS listings_title_trgm_idx;');

  await knex.schema.alterTable('seller_profiles', (table) => {
    table.dropColumn('contact_mode_switched_at');
    table.dropColumn('selected_contact_channels');
    table.dropColumn('contact_whatsapp');
    table.dropColumn('contact_email');
    table.dropColumn('contact_phone');
  });
}
