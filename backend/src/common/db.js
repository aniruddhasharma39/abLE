import knex from 'knex';

export function createDb(databaseUrl) {
  return knex({
    client: 'pg',
    connection: databaseUrl,
    pool: {
      min: 1,
      max: 10,
    },
  });
}
