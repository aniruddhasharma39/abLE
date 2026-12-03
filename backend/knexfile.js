import { loadEnv } from './src/config/env.js';

const env = loadEnv();

/** @type {import('knex').Knex.Config} */
const config = {
  client: 'pg',
  connection: env.DATABASE_URL,
  migrations: {
    directory: './migrations',
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: './seeds',
  },
  pool: {
    min: 2,
    max: 10,
  },
};

export default config;
