# `frontend/src/features/seller-verification/`

- **Purpose:** Seller UDID/certificate upload step and Admin watermarked verification review queue.
- **SRS IDs:** `FR-UDID-01..13`, `NFR-SEC-14`.
- **Rules:** Mask UDID numbers (`4...2`); Admin review queue is code-split and role-guarded (`FR-ADM-04`).
