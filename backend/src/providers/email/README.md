# `backend/src/providers/email/`

- **Purpose:** `EmailProvider` interface and console-logging dev adapter (no local mail catcher required).
- **SRS IDs:** `A-04`, `FR-AUTH-01`, `FR-AUTH-03`, `IF-NOT-01`, `IF-NOT-04`, `IF-NOT-05`.
- **Rules:** Production emails must include accessible semantic HTML, image alt text, and plain-text alternatives (`IF-NOT-05`). Dev adapter logs messages to console only.
