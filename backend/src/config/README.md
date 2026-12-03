# `backend/src/config/`

- **Purpose:** Schema-validated JavaScript environment configuration loader (`Ajv` JSON Schema validation; no TypeScript).
- **SRS IDs:** `NFR-SEC-13`, `NFR-MNT-01`, `SA-02`.
- **Rules:** Fail fast on invalid configuration; never commit real secrets or production credentials.
