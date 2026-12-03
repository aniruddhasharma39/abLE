# Deployment Plan (`docs/DEPLOYMENT-PLAN.md`)

> **STATUS: PLANNED, NOT IMPLEMENTED.**  
> Containerization and automated deployment are deferred until deployment to a dedicated host/cloud environment is approved (see `docs/DEFERRED.md` and `docs/adr/ADR-009-provider-interfaces-private-udid-storage.md`). This document captures the complete target deployment architecture so it can be implemented later without re-deriving any design decisions.

---

## 1. Deployable Components — PLANNED, NOT IMPLEMENTED

| Component                              | Artifact / Role                                                                                     | Related SRS IDs                                   |
| :------------------------------------- | :-------------------------------------------------------------------------------------------------- | :------------------------------------------------ |
| **Backend API (`@divyang/backend`)**   | Stateless Fastify REST/JSON API + `pg-boss` worker loop                                             | `SA-01`, `NFR-SCL-03`, `NFR-REL-01`               |
| **Frontend PWA (`@divyang/frontend`)** | Static Vite production bundle (`dist/`) + PWA manifest/SW                                           | `AM-01`, `NFR-PERF-01`, `NFR-PERF-06`             |
| **Database (`PostgreSQL 18`)**         | Relational store + FTS (`tsvector` + `pg_trgm`) + `pg-boss` + `audit_logs`                          | `SA-03`, `SA-05`, `NFR-SEC-02`, `NFR-REL-02`      |
| **UDID Private Store**                 | Physically separate private volume / India-region encrypted object bucket (`AES-256`, envelope KMS) | `SA-02`, `NFR-SEC-02`, `NFR-SEC-03`, `NFR-SEC-15` |
| **Public Media Store**                 | Separate public media volume / CDN-fronted object bucket (images only)                              | `SA-02`, `IF-MED-01`, `IF-MED-06`, `NFR-SCL-05`   |

---

## 2. Planned Container Images & Build Steps — PLANNED, NOT IMPLEMENTED

### 2.1 Backend Image (`infra/backend.Dockerfile`) — PLANNED, NOT IMPLEMENTED

- **Base image:** `node:24-alpine` (non-root user `node`).
- **Build stages (multi-stage):**
  1. Copy root `package.json`, `package-lock.json`, `shared/package.json`, `backend/package.json`, and run `npm ci --omit=dev --workspace=@divyang/shared --workspace=@divyang/backend` (or full `npm ci` in builder stage and prune).
  2. Copy `shared/` and `backend/` sources; verify ESM entrypoint.
- **Exposed port:** `3000` (configured via `PORT`).
- **Healthcheck:** `HEALTHCHECK` calling `GET http://127.0.0.1:3000/health` (liveness) and `/health/ready` (DB readiness, planned for Phase 1+).

### 2.2 Frontend Image (`infra/frontend.Dockerfile`) — PLANNED, NOT IMPLEMENTED

- **Builder stage:** `node:24-alpine` running `npm ci` and `npm run build --workspace=@divyang/frontend` to produce static `frontend/dist/`.
- **Runtime stage:** `nginx:1.27-alpine` (or dedicated reverse proxy serving static assets directly), unprivileged port `8080`.
- **Exposed port:** `8080`.
- **Healthcheck:** `GET http://127.0.0.1:8080/` returning HTTP `200`.

### 2.3 PostgreSQL Image — PLANNED, NOT IMPLEMENTED

- **Base image:** `postgres:18-alpine` (matching local major version `18`).
- **Initialization:** Enable `pg_trgm`, enforce India-region host placement (`NFR-SEC-15`), configure separate `app_user` (`SELECT, INSERT` on `audit_logs`, `REVOKE UPDATE, DELETE, TRUNCATE`) and `audit_reader` (`SELECT` on `audit_logs`) roles (`ADR-007`).
- **Healthcheck:** `pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"`.

---

## 3. Planned Docker Compose Topology — PLANNED, NOT IMPLEMENTED

- **File path (when implemented):** `infra/docker-compose.yml`.
- **Services:**
  - `postgres`: `postgres:18-alpine`, `restart: unless-stopped`, attached to internal network only (not exposed publicly in prod).
  - `backend`: built from `infra/backend.Dockerfile`, `restart: unless-stopped`, `depends_on: postgres (condition: service_healthy)`, mounts `udid_private_data` (private, never shared with `nginx` static root) and `media_public_data`.
  - `frontend`: built from `infra/frontend.Dockerfile`, `restart: unless-stopped`, serves static PWA and proxies `/api` to `backend:3000`.
- **Networks:**
  - `app_internal` (`internal: true` for `postgres`).
  - `app_edge` (reverse proxy / frontend <-> backend).
- **Volumes (strict physical isolation per `SA-02` & `NFR-SEC-03`):**
  - `pg_data` -> `/var/lib/postgresql/data` (encrypted disk / volume in India region, `NFR-SEC-02`, `NFR-SEC-15`).
  - `udid_private_data` -> mounted ONLY inside `backend` at `UDID_STORAGE_DIR`; NEVER mounted into `frontend` or any static web server.
  - `media_public_data` -> public image derivatives only (`IF-MED-06`).

---

## 4. Environment, Secrets, Migrations, Backups & Logging — PLANNED, NOT IMPLEMENTED

- **Configuration contract:** All non-secret variables mirror `.env.example` (`NODE_ENV`, `PORT`, `HOST`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `UDID_SIGNED_URL_SECRET`, `UDID_FIELD_ENCRYPTION_KEY`, `UDID_STORAGE_DIR`, `MEDIA_STORAGE_DIR`, `CORS_ORIGIN`, `LOG_LEVEL`).
- **Secrets management (`NFR-SEC-13`):** Never commit `.env` or real secrets. Production injects secrets from a managed vault / cloud KMS at runtime; rotate UDID encryption keys `<= 12 months` (`NFR-SEC-02`).
- **Migrations on deploy:** Run a pre-traffic one-off migration step (`npm run db:migrate`) against the target DB before shifting traffic to new backend containers. Never run destructive rollbacks blindly; maintain backward-compatible schema migrations.
- **Backups & recovery (`NFR-REL-02`):** Automated daily full PostgreSQL snapshots + continuous WAL archiving to India-region encrypted storage targeting `RPO <= 15 min` and `RTO <= 4 h`; test restores quarterly.
- **Logging (`NFR-REL-05`):** Fastify Pino structured JSON logs to `stdout`/`stderr` (never logging PII, UDID numbers, OTPs, passwords, or signed URLs) collected by the host log shipper with request ID correlation (`DM-AUD.request_id`).

---

## 5. Reverse Proxy, TLS, Security Headers & Frontend Serving — PLANNED, NOT IMPLEMENTED

- **TLS & HSTS (`NFR-SEC-01`):** Terminate TLS 1.2+ (prefer TLS 1.3) at the edge reverse proxy (Caddy/Nginx/Cloud LB) with `Strict-Transport-Security: max-age=31536000; includeSubDomains` and no mixed content.
- **Security Headers (`NFR-SEC-11`, `IF-MED-03`):**
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Content-Security-Policy`: `default-src 'self'; font-src 'self'; img-src 'self' data:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://w.soundcloud.com https://www.instagram.com;` (no inline unsafe scripts).
- **Frontend Serving & Cache Rules (`FR-PRIV-06`, `FR-PRIV-11`, `NFR-SEC-03`):**
  - Serve hashed static Vite assets (`assets/*`) with long immutable cache headers; serve `index.html` and `sw.js` with `Cache-Control: no-cache`.
  - Reverse proxy routes `/api/*` directly to Fastify with `Cache-Control: no-store` on all auth, profile contact, inquiry reveal, and UDID endpoints.
  - Serve `/robots.txt` disallowing contact, inquiry, and admin paths (`NFR-SEC-10`).

---

## 6. CI/CD Deployment Pipeline — PLANNED, NOT IMPLEMENTED

1. **PR & Main CI (active in `.github/workflows/ci.yml`):** `npm ci` -> `npm run lint` -> `npm run format:check` -> `npm run build` -> `npm test` (with Postgres 18 service container when DB tests apply) -> Playwright + `axe-core` scan (`0` critical/serious violations).
2. **Release Build (planned):** Build immutable backend and frontend OCI images tagged by git SHA; run container vulnerability scan (`0` critical findings, `NFR-MNT-01`).
3. **Registry Push (planned):** Push signed images to private container registry in India region.
4. **Target Host Rollout (planned):**
   - Pull new images on dedicated target machine.
   - Run `npm run db:migrate` inside a one-shot backend container.
   - Start updated `backend` and wait for `/health` (and `/health/ready`) green.
   - Swap `frontend` / reverse proxy upstream cleanly.
5. **Rollback (planned):** Re-point compose/proxy tag to the previous verified image SHA and verify `/health`; database migrations follow expand-and-contract rules so previous app SHA stays compatible.
