# `backend/src/common/rate-limit/`

- **Purpose:** `RateLimiter` interface and in-memory adapter for login, search, inquiry anti-spam, and contact reveal throttles (`ADR-006`).
- **SRS IDs:** `FR-AUTH-06`, `FR-SRCH-08`, `FR-PRIV-09`, `FR-INQ-08`, `NFR-SEC-10`.
- **Rules:** Always program against the `RateLimiter` interface so a Redis adapter can replace the in-memory store before multi-instance deployment. Return `HTTP 429` with `Retry-After`.
