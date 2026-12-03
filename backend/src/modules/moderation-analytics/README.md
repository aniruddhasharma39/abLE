# `backend/src/modules/moderation-analytics/`

- **Purpose:** User reporting, priority moderation queue with SLA timers, Admin actions & non-same-reviewer appeals, user/category administration, and non-PII analytics dashboard.
- **SRS IDs:** `FR-MOD-01..05`, `FR-ADM-01..04`, `FR-AUD-03`, `NFR-SEC-05`, `NFR-SEC-16`, `DM-RPT`, `AM-04`, `RK-02`, `RK-15`, `RK-18`, `RK-21`.
- **Rules:** Enforce Admin sub-role scopes (`REVIEWER`, `MODERATOR`, `SUPER_ADMIN`, `FR-ADM-04`) and prevent original reviewer from deciding appeals (`FR-MOD-05`, `AM-04`). Exclude all disability/UDID data and PII from analytics/CSV exports (`NFR-SEC-05`, `FR-ADM-03`).
