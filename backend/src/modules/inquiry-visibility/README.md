# `backend/src/modules/inquiry-visibility/`

- **Purpose:** Privacy & visibility rules (`PUBLIC_FIXED`, `STARTING_FROM_RANGE`, `MASKED`; `PUBLIC_TO_LOGGED_IN`, `GATED`), structured inquiry workflow (`3.3`), atomic two-way contact reveal, anti-spam, and Seller Buyer-blocks.
- **SRS IDs:** `FR-PRIV-01..11`, `FR-INQ-01..13`, `DM-INQ`, `SellerBlocks`, `RK-06..10`.
- **Rules:** Default listing price mode is `MASKED` and profile contact visibility is `GATED` (`FR-PRIV-04`). Gated contact reveal happens ONLY on `Accepted` inside one ACID transaction (`FR-INQ-06`). Set `Cache-Control: no-store` on contact endpoints. No in-platform chat (`FR-INQ-13`).
