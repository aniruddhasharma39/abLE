# ADR-009: Provider Interfaces, Private UDID Storage, and Deferred Containerization

- **Status:** Accepted
- **SRS / Amendment IDs:** `AM-02`, `AM-05`, `SA-02`, `NFR-SEC-02`, `NFR-SEC-03`, `NFR-SEC-15`

## Decision

1. Abstract all external integrations behind explicit provider interfaces in `backend/src/providers/` (`sms`, `email`, `storage`, `malware-scan`, `udid-verifier`) with local dev adapters:
   - `EmailProvider`: logs messages to console in dev (no local mail catcher required).
   - `SmsProvider`: logs OTP/notification payloads to console in dev (redacting/omitting sensitive fields per `IF-NOT-03`).
   - `StorageProvider`: separates **UDID private root** (`UDID_STORAGE_DIR`, outside any static/public route) from **public media root** (`MEDIA_STORAGE_DIR`), issuing HMAC-signed `<= 5 min` URLs only to `Reviewer`/`SuperAdmin` with `Cache-Control: no-store` (`SA-02`, `NFR-SEC-03`).
   - `MalwareScanner`: stub interface in prototype (`Phase 3` scanner hookup).
   - `UdidVerifier`: manual Admin queue implementation in v1 (`AM-02`).
2. **Defer containerization and automated deployment:** Do NOT create Dockerfiles or Docker Compose manifests yet; run raw on Node.js 24 against local PostgreSQL 18 (`pg_trgm`) during Phase 0–1, while preserving the complete target architecture in `docs/DEPLOYMENT-PLAN.md` (`PLANNED, NOT IMPLEMENTED`).

## Reason

1. Keeps domain services strictly isolated from vendor SDKs so production S3 (India region with KMS envelope encryption), DLT SMS, transactional email, ClamAV, and v2 government UDID APIs drop in without touching business logic.
2. Avoids premature Docker/infrastructure maintenance until deployment to a dedicated target machine is approved.

## Tradeoffs & Mitigations

- **Developer PostgreSQL drift:** Without containers, developers install PostgreSQL locally.  
  _Mitigation:_ Pin the required PostgreSQL major version (**18** with `pg_trgm`) in `README.md`, provide `npm run db:setup`, and configure GitHub Actions CI with a `postgres:18` service container wherever database integration tests run.
