# `shared/src/state-machines/`

- **Purpose:** Pure transition lookup tables mirroring SRS Section 3.2 (Seller Verification) and Section 3.3 (Inquiry & Contact Reveal).
- **SRS IDs:** Section `3.2`, Section `3.3`, `FR-UDID-04..11`, `FR-INQ-05..07`, `FR-MOD-03..04`.
- **Rules:** Declarative transition tables only; server enforces guards, HTTP 409 rejections, and transactions. Populated in Phase 1b–1d.
