import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function resolveFromRepoRoot(targetPath) {
  return path.isAbsolute(targetPath) ? targetPath : path.resolve(REPO_ROOT, targetPath);
}

const envSchema = {
  type: 'object',
  additionalProperties: true,
  properties: {
    NODE_ENV: {
      type: 'string',
      enum: ['development', 'test', 'production'],
      default: 'development',
    },
    HOST: { type: 'string', minLength: 1, default: '127.0.0.1' },
    PORT: { type: 'integer', minimum: 0, maximum: 65535, default: 3000 },
    LOG_LEVEL: {
      type: 'string',
      enum: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
      default: 'info',
    },
    DATABASE_URL: {
      type: 'string',
      minLength: 1,
      default: 'postgres://postgres:postgres@127.0.0.1:5432/able_dev',
    },
    CORS_ORIGIN: {
      type: 'string',
      default: 'http://127.0.0.1:5173,http://localhost:5173',
    },
    JWT_ACCESS_SECRET: {
      type: 'string',
      minLength: 16,
      default: 'dev-only-change-me-access-secret-min-32-chars',
    },
    JWT_REFRESH_SECRET: {
      type: 'string',
      minLength: 16,
      default: 'dev-only-change-me-refresh-secret-min-32-chars',
    },
    UDID_STORAGE_DIR: {
      type: 'string',
      minLength: 1,
      default: './backend/.local-storage/udid-private',
    },
    MEDIA_STORAGE_DIR: {
      type: 'string',
      minLength: 1,
      default: './backend/.local-storage/media-public',
    },
    UDID_SIGNED_URL_SECRET: {
      type: 'string',
      minLength: 16,
      default: 'dev-only-change-me-udid-signed-url-secret-32ch',
    },
    UDID_SIGNED_URL_TTL_SECONDS: {
      type: 'integer',
      minimum: 1,
      maximum: 300,
      default: 300,
    },
    UDID_FIELD_ENCRYPTION_KEY: {
      type: 'string',
      pattern: '^[0-9a-fA-F]{64}$',
      default: '0000000000000000000000000000000000000000000000000000000000000000',
    },
  },
  required: ['NODE_ENV', 'HOST', 'PORT', 'DATABASE_URL'],
};

const ajv = new Ajv({
  allErrors: true,
  coerceTypes: true,
  useDefaults: true,
});

const validateEnv = ajv.compile(envSchema);

export function loadEnv(source = process.env) {
  const candidate = { ...source };
  const valid = validateEnv(candidate);

  if (!valid) {
    const details = (validateEnv.errors || [])
      .map((err) => `${err.instancePath || '/'} ${err.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return Object.freeze({
    NODE_ENV: candidate.NODE_ENV,
    HOST: candidate.HOST,
    PORT: candidate.PORT,
    LOG_LEVEL: candidate.LOG_LEVEL,
    DATABASE_URL: candidate.DATABASE_URL,
    CORS_ORIGIN: candidate.CORS_ORIGIN,
    JWT_ACCESS_SECRET: candidate.JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET: candidate.JWT_REFRESH_SECRET,
    UDID_STORAGE_DIR: resolveFromRepoRoot(candidate.UDID_STORAGE_DIR),
    MEDIA_STORAGE_DIR: resolveFromRepoRoot(candidate.MEDIA_STORAGE_DIR),
    UDID_SIGNED_URL_SECRET: candidate.UDID_SIGNED_URL_SECRET,
    UDID_SIGNED_URL_TTL_SECONDS: candidate.UDID_SIGNED_URL_TTL_SECONDS,
    UDID_FIELD_ENCRYPTION_KEY: candidate.UDID_FIELD_ENCRYPTION_KEY,
  });
}
