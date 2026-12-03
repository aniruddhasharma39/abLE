# Platform Invariants

These invariants hold in every phase, including the Phase 1 prototype. Violating any invariant is a release blocker.

1. **Non-transactional boundary (`FR-BND-01`, `FR-BND-02`, `FR-BND-03`, `FR-BND-04`, `SA-06`)**
   - No `Order`, `Payment`, or `Invoice` entity exists anywhere in the schema, API, or shared types.
   - No payment gateway, checkout flow, escrow, fund holding, or logistics API is integrated.
   - Wherever a price or quote is displayed (listing cards, listing details, inquiry confirmations), the `FR-BND-03` disclaimer MUST appear in the DOM and be read by screen readers (`FR-CAT-10`):  
     _"Payments and delivery are agreed directly between buyer and seller. The platform is not a party to the transaction."_

2. **Price masking and defaults (`FR-PRIV-03`, `FR-PRIV-04`, `SA-03`)**
   - When a listing's `price_mode` is `MASKED`, the stored price values (`price_min`, `price_max`, `price_unit`) MUST NEVER be sent to any client (Guest or Buyer), embedded in HTML, or stored in a public search response.
   - Defaults for new listings: `price_mode = MASKED`. Defaults for new Seller profiles: `contact_visibility = GATED`.

3. **Gated contact isolation (`FR-PRIV-05`, `FR-PRIV-06`, `FR-PRIV-11`, `SA-03`, `NFR-SEC-10`)**
   - When a Seller's `contact_visibility` is `GATED`, contact fields (`contact_phone`, `contact_email`, `contact_whatsapp`, and Buyer contact details) NEVER appear in HTML, API responses, search index, sitemap, or browser/PWA cache before the Seller accepts that Buyer's inquiry.
   - Contact details are never embedded in static HTML or structured-data markup and are rendered only via authenticated, `Cache-Control: no-store` API calls.

4. **UDID document and disability data protection (`FR-UDID-06`, `FR-UDID-13`, `SA-02`, `NFR-SEC-02`, `NFR-SEC-03`, `NFR-SEC-04`, `NFR-SEC-05`, `NFR-SEC-14`)**
   - UDID documents are stored outside any public path (`StorageProvider` private root, physically separate from public media).
   - Documents are served only via short-lived signed URLs (`<= 5 min`) to authorized Admin roles (`Reviewer`, `SuperAdmin`), with `Cache-Control: no-store` and every view audited.
   - UDID numbers and disability metadata are never public (`FR-UDID-13`: Buyers and Guests receive zero UDID fields; Sellers see masked first 4 + last 2 chars only) and are excluded from analytics exports, ad systems, and ML training (`NFR-SEC-05`).

5. **Server-side RBAC (`FR-AUTH-09`, `SA-01`, SRS Section 4.0)**
   - Authorization is enforced server-side on every API call per the Section 4.0 RBAC Permission Matrix and re-checked in the owning domain module.
   - Forbidden calls return `HTTP 403` and write an audit log entry.

6. **Transactional append-only audit log (`SA-05`, `NFR-AUD-01`, `DM-AUD`, `FR-AUD-01`, `FR-AUD-02`)**
   - Audit log entries are written in the same database transaction as the audited action (if the audit write fails, the action rolls back).
   - The `audit_logs` table is strictly append-only (`BEFORE UPDATE OR DELETE` trigger + `REVOKE UPDATE, DELETE, TRUNCATE` on the app DB role + read-only audit role).
   - The cryptographic hash chain (`prev_entry_hash`, `entry_hash` verification) is deferred to Phase 2, but the `DM-AUD` table columns are present from creation so the chain activates without schema redesign.

7. **Accessibility is P0 (`NFR-ACC-01..06`, `IF-UI-01..08`, `FR-PROF-02`, `FR-PROF-03`, `FR-CAT-02`)**
   - Target WCAG 2.2 AA (encompassing all 50 WCAG 2.1 A+AA success criteria plus SC 3.3.8).
   - Keyboard-first navigation, visible focus indicators (`>= 2 px`, `3:1` contrast), `>= 44 x 44 CSS px` touch targets.
   - Alt text is mandatory on all images; status is never conveyed by colour alone.
   - English (`en`) and Hindi (`hi`) are supported with all UI strings externalized in ICU message format (`react-intl`, `NFR-ACC-06`).

8. **No in-platform chat & no hosted video/audio (`FR-INQ-13`, `IF-MED-01`, `IF-MED-02`)**
   - No chat or messaging UI exists in v1; parties communicate offline after contact reveal.
   - Platform stores image assets only; audio/video links are validated against allow-listed hosts (`YouTube`, `Vimeo`, `SoundCloud`, `Instagram Reels`) and never uploaded or hosted.
