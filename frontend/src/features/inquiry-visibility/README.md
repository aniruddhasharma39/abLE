# `frontend/src/features/inquiry-visibility/`

- **Purpose:** Structured inquiry form, Seller inbox (Accept/Decline/Report), price/contact visibility settings, and revealed-contact panel.
- **SRS IDs:** `FR-PRIV-01..11`, `FR-INQ-01..13`, `IF-NOT-01..02`.
- **Rules:** Never embed gated contacts in SSR/static markup (`FR-PRIV-11`); include `FR-BND-03` disclaimer on inquiry confirmations; zero chat UI (`FR-INQ-13`).
