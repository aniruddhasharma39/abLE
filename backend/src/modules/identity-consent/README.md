# `backend/src/modules/identity-consent/`

- **Purpose:** Registration tracks, OTP/password auth, sessions, Admin MFA (Phase 2), DPDP consent ledger & data-principal rights, and delegated Guardian/Caregiver/NGO auth (Phase 2).
- **SRS IDs:** `FR-AUTH-01..09`, `FR-ONB-01..06`, `NFR-SEC-06..08`, `DM-USR`, `ConsentRecords`, `DataRequests`, `AM-03`, `AM-04`.
- **Rules:** Enforce one mobile/email per account (`FR-AUTH-08`), immutable track role (`FR-ONB-01`), Argon2id hashing (`FR-AUTH-01`), and same-transaction audit logging (`SA-05`).
