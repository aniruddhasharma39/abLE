# `backend/src/modules/profile-catalogue/`

- **Purpose:** Seller profiles, portfolio gallery/embeds, Product & Service listings, seeded/Admin-extensible categories, and seller-declared FSSAI numbers.
- **SRS IDs:** `FR-PROF-01..09`, `FR-CAT-01..11`, `FR-BND-03`, `IF-MED-01..07`, `DM-SLP`, `DM-LST`, `Categories`, `MediaAssets`, `RK-14`, `RK-19`, `RK-20`.
- **Rules:** Never provide a video/audio upload endpoint (`IF-MED-01`). Only `Approved` Sellers may publish profiles/listings (`FR-PROF-06`, `FR-CAT-01`). Enforce mandatory alt text (`FR-PROF-03`, `FR-CAT-02`) and explicit DTO projection for `MASKED` prices (`FR-PRIV-03`).
