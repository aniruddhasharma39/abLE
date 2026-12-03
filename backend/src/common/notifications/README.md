# `backend/src/common/notifications/`

- **Purpose:** Asynchronous notification dispatcher (in-app persistence + `EmailProvider` / `SmsProvider` fan-out with retries and fallback).
- **SRS IDs:** `SA-04`, `IF-NOT-01..05`, `NFR-REL-04`, `Notifications`, `AM-01`.
- **Rules:** No push notifications (`AM-01`). Never include Buyer contact details on initial inquiry submit (`FR-INQ-04`) or UDID/revealed contacts in SMS (`IF-NOT-03`).
