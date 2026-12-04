/**
 * Phase 1c schema: SellerProfiles profile columns (DM-SLP, FR-PROF-01..03, 06),
 * Categories (7.8 / FR-CAT-03, FR-CAT-06), MediaAssets (7.8 / IF-MED-01),
 * Listings (DM-LST, FR-CAT-01..08, FR-PRIV-01..04), and ListingImages junction.
 *
 * Strictly zero Order, Payment, or Invoice entities (FR-BND-04).
 */

export async function up(knex) {
  await knex.schema.alterTable('seller_profiles', (table) => {
    table.text('slug').nullable().unique();
    table.string('headline', 120).nullable();
    table.text('bio').nullable();
    table.specificType('specialization_tags', 'text[]').notNullable().defaultTo('{}');
    table.integer('years_experience').nullable();
    table.text('availability_status').notNullable().defaultTo('AVAILABLE');
    table.uuid('cover_image_id').nullable();
    table.uuid('photo_id').nullable();
    table.timestamp('published_at', { useTz: true }).nullable();
  });

  await knex.raw(
    "ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_availability_chk CHECK (availability_status IN ('AVAILABLE', 'LIMITED', 'NOT_TAKING_ORDERS'));",
  );
  await knex.raw(
    'ALTER TABLE seller_profiles ADD CONSTRAINT seller_profiles_years_exp_chk CHECK (years_experience IS NULL OR (years_experience >= 0 AND years_experience <= 70));',
  );

  await knex.schema.createTable('categories', (table) => {
    table.uuid('category_id').primary();
    table.text('type').notNullable();
    table.text('slug').notNullable().unique();
    table.text('name_en').notNullable();
    table.text('name_hi').notNullable();
    table.boolean('active').notNullable().defaultTo(true);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.check("type IN ('PRODUCT', 'SERVICE')", [], 'categories_type_chk');
    table.index(['type', 'active'], 'categories_type_active_idx');
  });

  await knex.schema.createTable('media_assets', (table) => {
    table.uuid('media_id').primary();
    table.uuid('owner_id').notNullable().references('user_id').inTable('users').onDelete('CASCADE');
    table.text('kind').notNullable();
    table.text('object_key').notNullable().unique();
    table.text('mime_type').notNullable();
    table.integer('size_bytes').notNullable();
    table.string('alt_text', 250).notNullable();
    table.text('status').notNullable().defaultTo('ACTIVE');
    table.integer('sort_order').notNullable().defaultTo(0);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.check(
      "kind IN ('PROFILE_COVER', 'PROFILE_PHOTO', 'PROFILE_GALLERY', 'LISTING_IMAGE')",
      [],
      'media_assets_kind_chk',
    );
    table.check(
      "mime_type IN ('image/jpeg', 'image/png', 'image/webp')",
      [],
      'media_assets_mime_chk',
    );
    table.check("status IN ('ACTIVE', 'REMOVED')", [], 'media_assets_status_chk');
    table.index(['owner_id', 'kind', 'status'], 'media_assets_owner_kind_idx');
  });

  await knex.schema.alterTable('seller_profiles', (table) => {
    table
      .foreign('cover_image_id')
      .references('media_id')
      .inTable('media_assets')
      .onDelete('SET NULL');
    table.foreign('photo_id').references('media_id').inTable('media_assets').onDelete('SET NULL');
  });

  await knex.schema.createTable('listings', (table) => {
    table.uuid('listing_id').primary();
    table
      .uuid('seller_id')
      .notNullable()
      .references('seller_id')
      .inTable('seller_profiles')
      .onDelete('CASCADE');
    table.text('type').notNullable();
    table.uuid('category_id').notNullable().references('category_id').inTable('categories');
    table.string('title', 100).notNullable();
    table.text('description').notNullable();
    table.specificType('tags', 'text[]').notNullable().defaultTo('{}');
    table.text('status').notNullable().defaultTo('DRAFT');
    table.text('price_mode').notNullable().defaultTo('MASKED');
    table.decimal('price_min', 14, 2).nullable();
    table.decimal('price_max', 14, 2).nullable();
    table.text('price_unit').nullable();
    table.integer('moq').nullable();
    table.integer('lead_time_days').nullable();
    table.text('shipping_scope').nullable();
    table.boolean('corporate_bulk_available').notNullable().defaultTo(false);
    table.boolean('customization_available').notNullable().defaultTo(false);
    table.integer('bulk_capacity_per_month').nullable();
    table.string('fssai_number', 14).nullable();
    table.integer('travel_radius_km').nullable();
    table.boolean('online_only').notNullable().defaultTo(false);
    table.specificType('event_types', 'text[]').notNullable().defaultTo('{}');
    table.text('availability_window').nullable();
    table.text('group_size_range').nullable();
    table.text('performance_duration_range').nullable();
    table.jsonb('sample_links').notNullable().defaultTo('[]');
    table.string('city', 100).nullable();
    table.string('state', 100).nullable();
    table.specificType('search_vector', 'tsvector').nullable();
    table.timestamp('deleted_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.check("type IN ('PRODUCT', 'SERVICE')", [], 'listings_type_chk');
    table.check(
      "status IN ('DRAFT', 'ACTIVE', 'PAUSED', 'REMOVED', 'HIDDEN_BY_ADMIN')",
      [],
      'listings_status_chk',
    );
    table.check(
      "price_mode IN ('PUBLIC_FIXED', 'STARTING_FROM_RANGE', 'MASKED')",
      [],
      'listings_price_mode_chk',
    );
    table.check(
      "price_unit IS NULL OR price_unit IN ('PER_PIECE', 'PER_KG', 'PER_HOUR', 'PER_EVENT')",
      [],
      'listings_price_unit_chk',
    );
    table.check(
      "shipping_scope IS NULL OR shipping_scope IN ('LOCAL_CITY', 'WITHIN_STATE', 'PAN_INDIA', 'PICKUP_ONLY')",
      [],
      'listings_shipping_scope_chk',
    );
    table.index(['seller_id', 'status'], 'listings_seller_status_idx');
  });

  await knex.raw('CREATE INDEX listings_search_vector_gin ON listings USING GIN (search_vector);');

  await knex.schema.createTable('listing_images', (table) => {
    table
      .uuid('listing_id')
      .notNullable()
      .references('listing_id')
      .inTable('listings')
      .onDelete('CASCADE');
    table
      .uuid('media_id')
      .notNullable()
      .references('media_id')
      .inTable('media_assets')
      .onDelete('CASCADE');
    table.integer('sort_order').notNullable().defaultTo(0);

    table.primary(['listing_id', 'media_id']);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('listing_images');
  await knex.schema.dropTableIfExists('listings');

  await knex.schema.alterTable('seller_profiles', (table) => {
    table.dropForeign('cover_image_id');
    table.dropForeign('photo_id');
  });

  await knex.schema.dropTableIfExists('media_assets');
  await knex.schema.dropTableIfExists('categories');

  await knex.raw(
    'ALTER TABLE seller_profiles DROP CONSTRAINT IF EXISTS seller_profiles_years_exp_chk;',
  );
  await knex.raw(
    'ALTER TABLE seller_profiles DROP CONSTRAINT IF EXISTS seller_profiles_availability_chk;',
  );
  await knex.schema.alterTable('seller_profiles', (table) => {
    table.dropColumn('published_at');
    table.dropColumn('photo_id');
    table.dropColumn('cover_image_id');
    table.dropColumn('availability_status');
    table.dropColumn('years_experience');
    table.dropColumn('specialization_tags');
    table.dropColumn('bio');
    table.dropColumn('headline');
    table.dropColumn('slug');
  });
}
