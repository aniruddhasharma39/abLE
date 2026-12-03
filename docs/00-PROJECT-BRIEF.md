# Project Brief: Divyang Talent & Enterprise Marketplace Platform

## 1. What We Are Building

A non-transactional, accessibility-first Progressive Web App (PWA) enabling verified **Divyangjan** (persons with disabilities in India, as defined in the RPwD Act 2016) to showcase professional portfolios, handmade/artisan products, and creative/event services, and receive structured inquiries from individual and corporate buyers.

## 2. Target Users (SRS Section 2.2)

- **Sellers (Divyangjan)**: Verified creators, artisans, and performers (10,000 Year-1 target), potentially assisted by a Guardian, Caregiver, or NGO (`FR-ONB-05`, `AM-03`).
- **Buyers — Individual**: Consumers and private event hosts seeking authentic artisan goods or event talent (100,000 Year-1 target).
- **Buyers — Corporate**: Companies, CSR teams, and institutions sourcing gifts, hampers, bulk craft orders, or corporate event talent (5,000 Year-1 target).
- **Admins**: Platform staff operating across `Reviewer` (UDID verification), `Moderator` (reports/takedowns), and `SuperAdmin` (users/categories/audit) scopes (`FR-ADM-04`, minimum 2 at launch per `AM-04`).
- **Guests**: Unauthenticated visitors who may browse listing cards and seller headlines only (`FR-SRCH-06`).

## 3. Core Capabilities (Six Domain Modules, SRS Section 3.1)

1. **Identity & Consent**: Dual-track onboarding (`Join as Seller (Divyang)` / `Join as Buyer`), mobile+OTP and email+password auth, unbundled DPDP Act 2023 consent ledger, server-side RBAC (`FR-AUTH-*`, `FR-ONB-*`).
2. **Seller Verification**: Private UDID card or disability certificate intake, deterministic hash duplicate check, short-lived signed URL review in a watermarked viewer, Admin Approve/Reject workflow, and expiry tracking (`FR-UDID-*`).
3. **Profile & Catalogue**: LinkedIn-style Seller portfolio, `Product` and `Service` listings across seeded Admin-extensible categories, optional seller-declared FSSAI numbers for `Food Products`, allow-listed video/audio embed links (`FR-PROF-*`, `FR-CAT-*`).
4. **Search & Discovery**: Bilingual English/Hindi discovery with category, location, bulk/MOQ, availability, and public-price filters (`FR-SRCH-*`).
5. **Inquiry & Privacy/Visibility**: Per-listing `price_mode` (`MASKED` default, `PUBLIC_FIXED`, `STARTING_FROM_RANGE`), per-profile `contact_visibility` (`GATED` default, `PUBLIC_TO_LOGGED_IN`), structured inquiries, and atomic two-way contact reveal on Seller acceptance (`FR-PRIV-*`, `FR-INQ-*`).
6. **Moderation & Analytics**: User reporting, SLA-tracked moderation queue, non-same-reviewer appeals, user management, and non-PII analytics (`FR-MOD-*`, `FR-ADM-*`).

## 4. Strict Non-Goals and Platform Boundaries (`FR-BND-01..04`)

- **Non-transactional**: No carts, orders, invoices, payment gateways, escrow, refunds, GST filing, or shipping/logistics tracking. Every price/quote view displays the `FR-BND-03` disclaimer.
- **No in-platform chat**: After contact reveal, Buyers and Sellers coordinate offline (`FR-INQ-13`).
- **No hosted video/audio**: Only images are stored; audio/video items are embed links to allow-listed hosts (`IF-MED-01..02`).
- **No native apps in v1**: Delivered as a single installable English/Hindi PWA (`AM-01`).
- **No automated UDID government API in v1**: Manual Admin review via a pluggable `UdidVerifier` interface (`AM-02`).
