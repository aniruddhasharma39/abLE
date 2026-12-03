# `backend/src/providers/`

- **Purpose:** Swappable external provider interfaces and local dev adapters (`sms`, `email`, `storage`, `malware-scan`, `udid-verifier`).
- **SRS IDs:** `AM-02`, `AM-05`, `SA-02`, `SA-04`, `IF-NOT-*`, `NFR-SEC-02..03`, `NFR-SEC-12`, `ADR-009`.
- **Rules:** Domain modules depend ONLY on provider interfaces, never on concrete cloud SDKs or dev console adapters. Phase 0 provides empty skeletons only.
