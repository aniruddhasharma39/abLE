# `backend/src/providers/udid-verifier/`

- **Purpose:** `UdidVerifier` interface with a manual Admin-queue implementation in v1 (government UDID-portal API adapter planned for v2 per `AM-02`).
- **SRS IDs:** `AM-02`, `A-01`, `FR-UDID-04..09`, `RK-02`.
- **Rules:** Never call external government endpoints in v1; only Admin Reviewers/SuperAdmins decide pending verifications via the queue (`3.2`).
