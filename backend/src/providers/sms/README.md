# `backend/src/providers/sms/`

- **Purpose:** `SmsProvider` interface and console-logging dev adapter (DLT-compliant SMS gateway adapter in production).
- **SRS IDs:** `A-04`, `FR-AUTH-01`, `FR-AUTH-03`, `IF-NOT-01`, `IF-NOT-03`, `IF-NOT-04`.
- **Rules:** Never include UDID numbers or revealed contact details inside SMS messages (`IF-NOT-03`). Never log real OTPs in production logs.
