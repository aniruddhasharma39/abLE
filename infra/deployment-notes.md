# Infrastructure Deployment Notes (`infra/deployment-notes.md`)

**Status: PLANNED, NOT IMPLEMENTED.**

Docker and automated deployment are deferred until deployment to a dedicated machine is approved. For local development, run raw on Node.js `>= 24` against local **PostgreSQL 18** (`pg_trgm` enabled via `npm run db:setup`).

See [../docs/DEPLOYMENT-PLAN.md](../docs/DEPLOYMENT-PLAN.md) for the complete planned container architecture, Compose service topology, private UDID storage volume isolation, TLS/security headers, database migrations/backups, and CI/CD rollout pipeline.
