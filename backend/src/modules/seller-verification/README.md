# `backend/src/modules/seller-verification/`

- **Purpose:** Seller verification state machine (`3.2`), UDID/certificate intake, duplicate hash check, signed short-lived Admin review URLs, Approve/Reject workflow, and expiry tracking (Phase 3).
- **SRS IDs:** `FR-UDID-01..13`, `SA-02`, `NFR-SEC-02..05`, `NFR-SEC-14`, `DM-SLP`, `DM-UDV`, `AM-02`, `RK-01..05`, `RK-16`, `RK-17`.
- **Rules:** UDID files stay in private storage (`SA-02`); signed URLs expire `<= 5 min` with `Cache-Control: no-store` and audited views (`FR-UDID-06`); zero UDID fields ever returned to Guests or Buyers (`FR-UDID-13`).
