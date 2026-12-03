# Software Requirements Specification: Divyang Talent & Enterprise Marketplace Platform

IEEE 830 / ISO/IEC/IEEE 29148 · Version 1.0 (Draft) · Dec 2, 2026 · Aniruddha Seth

> Faithful Markdown conversion of `docs/SRS Divyang Talent & Enterprise Marketplace Platform.pdf`. All requirement IDs, priorities, acceptance criteria, and definitions are kept verbatim. Precedence overrides live in `docs/SRS-AMENDMENTS.md`.

---

## 1. Introduction

This SRS specifies a non-transactional web and mobile platform on which verified Divyangjan (persons with disabilities) in India publish portfolios, products and services, and receive structured inquiries from individual and corporate buyers.

### 1.1 Purpose

- Define verifiable, implementation-ready requirements for Admin, Seller and Buyer roles.
- Serve as the baseline for design, development, QA, accessibility audit and legal review.
- Intended readers: product owner, architects, developers, QA, accessibility auditors, legal/compliance counsel, NGO partners.

### 1.2 Scope

| In scope                                               | Out of scope                                                 |
| :----------------------------------------------------- | :----------------------------------------------------------- |
| Dual-track registration (Seller, Buyer); Admin console | Payment gateway, checkout, cart, escrow, refunds             |
| UDID-based seller verification and approval            | Logistics, shipping, delivery tracking                       |
| LinkedIn-style seller profile and portfolio            | Contract management, invoicing, GST filing                   |
| Product and service catalogue with optional pricing    | Dispute arbitration between buyer and seller                 |
| Structured inquiry with gated contact reveal           | In-platform chat or calling (v1)                             |
| Search, filters, reporting, moderation, analytics      | Automated UDID verification via government API (planned, v2) |

### 1.3 Platform Boundaries (Non-Transactional Model)

- **FR-BND-01:** The system SHALL NOT process, record, intermediate or hold any payment, deposit or fund.
- **FR-BND-02:** The system SHALL NOT integrate any payment gateway, checkout flow, order object, escrow or logistics API.
- **FR-BND-03:** Every price is informational. Every page showing a price or a quote SHALL display the disclaimer: "Payments and delivery are agreed directly between buyer and seller. The platform is not a party to the transaction."
- **FR-BND-04:** The data model SHALL contain no `Order`, `Payment` or `Invoice` entity.

### 1.4 Definitions and Acronyms

| Term                       | Definition                                                                                                      |
| :------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| Divyangjan                 | Persons with disabilities, as defined in the RPwD Act 2016                                                      |
| UDID                       | Unique Disability ID issued by the Government of India (Department of Empowerment of Persons with Disabilities) |
| RPwD Act 2016              | Rights of Persons with Disabilities Act, 2016                                                                   |
| DPDP Act 2023              | Digital Personal Data Protection Act, 2023                                                                      |
| FSSAI                      | Food Safety and Standards Authority of India; 14-digit registration/licence number                              |
| WCAG 2.1 AA                | Web Content Accessibility Guidelines 2.1, conformance Level AA                                                  |
| MOQ                        | Minimum Order Quantity                                                                                          |
| RBAC                       | Role-Based Access Control                                                                                       |
| Gated contact              | Seller phone/email/WhatsApp hidden until the seller accepts a buyer's inquiry                                   |
| Guardian / Caregiver / NGO | A third party operating a seller account with the seller's recorded consent                                     |
| PII                        | Personally identifiable information                                                                             |
| p95                        | 95th percentile of a measured latency distribution                                                              |
| RPO / RTO                  | Recovery Point Objective / Recovery Time Objective                                                              |
| SRS                        | Software Requirements Specification                                                                             |

### 1.5 Requirement Conventions

- IDs follow `<TYPE>-<AREA>-<NN>`: `FR` functional, `NFR` non-functional, `DM` data model, `RK` risk (plus `SA` architecture and `IF` external interface).
- `SHALL` = mandatory. `SHOULD` = recommended. `MAY` = optional.
- Each FR carries acceptance criteria (AC) written as testable conditions.
- Priority: `P0` = launch blocker, `P1` = launch target, `P2` = post-launch.

---

## 2. Overall Description

### 2.1 Product Perspective

A standalone, cloud-hosted platform: responsive web application plus mobile apps (Android and iOS) sharing one REST/JSON backend. It combines a professional-portfolio network with a lead-generation marketplace. It integrates only with notification providers (email, SMS), object storage, and embeddable media hosts.

### 2.2 User Classes

| Class              | Description                                                                                   | Technical skill | Access needs                                                         | Volume (Year 1 target) |
| :----------------- | :-------------------------------------------------------------------------------------------- | :-------------- | :------------------------------------------------------------------- | :--------------------- |
| Admin              | Platform staff and compliance reviewers                                                       | Moderate        | Desktop, large data tables                                           | 5–25 accounts          |
| Seller             | Verified Divyangjan creators, artisans, performers; may be assisted by guardian/caregiver/NGO | Low to moderate | Screen reader, switch access, large text, voice input, low bandwidth | 10,000 verified        |
| Buyer (Individual) | Consumers, event hosts                                                                        | Low to moderate | Mobile-first                                                         | 100,000 registered     |
| Buyer (Corporate)  | Companies, CSR teams, institutions needing gifts, hampers or event talent                     | Moderate        | Bulk-inquiry fields                                                  | 5,000 registered       |
| Guest              | Unauthenticated visitor                                                                       | Any             | Browse limited public content only                                   | Unbounded              |

### 2.3 Operating Environment

- Web: latest two major versions of Chrome, Edge, Firefox, Safari; viewports 320–2560 px wide.
- Mobile: Android 9+ and iOS 15+; or responsive PWA if native apps are deferred.
- Assistive technology: NVDA, JAWS, TalkBack, VoiceOver; OS-level voice dictation; switch access.
- Network: functional on 3G-class links (1.6 Mbps down, 300 ms RTT) for browse and inquiry flows.
- Hosting: India-region cloud (data residency in India for UDID documents).

### 2.4 Assumptions and Dependencies

- **A-01:** Admin verifies UDID manually in v1 against the UDID portal and the uploaded card.
- **A-02:** Sellers hold or can obtain a UDID card or a disability certificate from a competent medical authority.
- **A-03:** Buyers and sellers each have a mobile number or email able to receive OTP.
- **A-04:** Third-party providers (SMS, email, object storage) meet 99.9% monthly availability.
- **A-05:** Embedded media hosts (e.g. YouTube, Vimeo, SoundCloud) remain available; the platform stores links, not media files, for video and audio.
- **A-06:** Prices are in INR; GST applicability is the seller's responsibility.

### 2.5 Legal and Compliance Constraints

| Ref      | Law / standard                                          | Constraint on the system                                                                                                                                                        |
| :------- | :------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **C-01** | RPwD Act 2016                                           | Platform SHALL be accessible; disability data used only for eligibility verification.                                                                                           |
| **C-02** | DPDP Act 2023                                           | Consent notice, purpose limitation, data-principal rights (access, correction, erasure, grievance), breach notification, verifiable parental/guardian consent where applicable. |
| **C-03** | IT Act 2000 and IT (Intermediary Guidelines) Rules 2021 | Grievance officer, content takedown within statutory timelines, user-reporting channel.                                                                                         |
| **C-04** | FSSAI regulations                                       | Platform only displays the seller-declared registration number; it does not certify food safety.                                                                                |
| **C-05** | Consumer Protection (E-Commerce) Rules 2020             | Platform declares it is not a transaction party; discloses seller identity and grievance route.                                                                                 |
| **C-06** | WCAG 2.1 AA; GIGW 3.0 guidance                          | Conformance audited before launch and every major release.                                                                                                                      |
| **C-07** | Guardian/caregiver operation                            | Written consent captured; seller remains data principal.                                                                                                                        |

---

## 3. System Architecture and State Machines

### 3.1 High-Level Component Architecture

Three client types (Web app, Mobile apps, Admin console) reach six domain services (**Identity and consent**, **Seller verification**, **Profile and catalogue**, **Search and discovery**, **Inquiry and visibility**, **Moderation and analytics**) and shared cross-cutting services (notifications, audit logger, schedulers for UDID and inquiry expiry) only through one API gateway (TLS, authentication, RBAC on every call, rate limiting, WAF). Data tier comprises Relational DB, Search index, Audit log (append-only), UDID store (AES-256, private), and Media + CDN (public images). UDID documents sit in a separate encrypted store with no public path.

| ID        | Architecture requirement                                                                                                                                                           |
| :-------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SA-01** | Services SHALL be stateless; all authorization decisions SHALL be taken server-side at the gateway and re-checked in the owning service (`FR-AUTH-09`).                            |
| **SA-02** | The UDID store SHALL be physically separate from public media, reachable only by the Seller verification service and only through signed URLs (`NFR-SEC-03`).                      |
| **SA-03** | The search index is derived data. It SHALL be rebuildable from the relational DB and SHALL NOT contain contact fields or prices of `MASKED` listings (`FR-PRIV-03`, `FR-PRIV-11`). |
| **SA-04** | Notification delivery SHALL be asynchronous with retries and in-app fallback (`IF-NOT-04`, `NFR-REL-04`).                                                                          |
| **SA-05** | The audit logger SHALL write inside the same transaction as the audited action (`NFR-AUD-01`).                                                                                     |
| **SA-06** | No component SHALL integrate a payment, checkout, escrow or logistics provider (`FR-BND-02`).                                                                                      |

### 3.2 Seller Verification State Machine

States (6): `Draft`, `Pending Verification`, `Approved` (the only state in which the profile and listings are public), `Rejected`, `Suspended`, `UDID Expired`.  
Only Admin decisions move a seller out of `Pending Verification`; the scheduler alone moves a seller to `UDID Expired`. Any transition not listed is refused with HTTP 409 and an audit entry. Account removal (`FR-ADM-01`) is terminal from any state.

| From                   | To                     | Trigger                         | Guard and action                                                                                  | Req                      |
| :--------------------- | :--------------------- | :------------------------------ | :------------------------------------------------------------------------------------------------ | :----------------------- |
| `Draft`                | `Pending Verification` | Seller submits                  | All UDID fields valid, pre-checks pass, consent recorded; Seller notified                         | `FR-UDID-04`             |
| `Pending Verification` | `Approved`             | Admin approves                  | Verified badge shown; listings may be published                                                   | `FR-UDID-09`             |
| `Pending Verification` | `Rejected`             | Admin rejects                   | Reason code and note of at least 20 characters are mandatory                                      | `FR-UDID-07`             |
| `Rejected`             | `Pending Verification` | Seller re-submits               | At most 5 submissions per 30 days; new verification record linked to the prior one                | `FR-UDID-08`             |
| `Approved`             | `Suspended`            | Admin moderation action         | Profile and listings hidden; open inquiries expire; Seller notified with appeal route             | `FR-MOD-03`, `FR-MOD-04` |
| `Suspended`            | `Approved`             | Admin reinstates                | If a Temporary UDID expired during suspension, the target is `UDID Expired` instead               | `FR-MOD-03`              |
| `Approved`             | `UDID Expired`         | Scheduler at `valid_until`      | Profile and listings hidden within 15 min; no data deleted; reminders sent at T-30, T-7, T-1 days | `FR-UDID-10`             |
| `UDID Expired`         | `Pending Verification` | Seller submits renewed document | On Approve, listings restore to their prior state                                                 | `FR-UDID-11`             |

### 3.3 Inquiry and Contact-Reveal State Machine

States (5): `Submitted`, `Accepted` [Contact Revealed], `Declined`, `Expired`, `Reported`.  
The machine governs inquiry status for every profile. When a Seller's contact mode is `PUBLIC_TO_LOGGED_IN`, verified Buyers already see contact details; when it is `GATED`, the reveal happens only on the `Accepted` transition. `Declined`, `Expired` and `Reported` are final; a Buyer re-submission starts a new inquiry at `Submitted`.

| From        | To         | Trigger                            | Guard and action                                                                                                         | Req                                     |
| :---------- | :--------- | :--------------------------------- | :----------------------------------------------------------------------------------------------------------------------- | :-------------------------------------- |
| `Submitted` | `Accepted` | Seller accepts                     | Selected contact channels revealed to this Buyer; Buyer contact revealed to the Seller; both in one transaction, audited | `FR-INQ-06`, `FR-PRIV-06`, `FR-PRIV-07` |
| `Submitted` | `Declined` | Seller declines                    | Optional reason; 10 s undo window; Buyer notified                                                                        | `FR-INQ-05`                             |
| `Submitted` | `Expired`  | 7 days without response            | Reminders at day 2 and day 5; Buyer notified and may re-submit once                                                      | `FR-INQ-07`                             |
| `Submitted` | `Reported` | Seller reports spam or abuse       | No contact revealed; enters the moderation queue                                                                         | `FR-INQ-05`, `FR-MOD-01`                |
| `Accepted`  | `Reported` | Seller reports misuse after reveal | Admin may suspend the Buyer; 3 reports in 30 days suspend inquiry rights                                                 | `FR-INQ-11`                             |

---

## 4. Functional Requirements

### 4.0 RBAC Permission Matrix

Legend: `✔` allowed · `◐` conditional (see note) · `✘` denied. Enforcement is server-side on every API call (`FR-AUTH-09`).

| Capability                                | Guest | Buyer | Seller (Approved) | Seller (other states) | Admin                    |
| :---------------------------------------- | :---- | :---- | :---------------- | :-------------------- | :----------------------- |
| Browse listing cards and seller headlines | ✔     | ✔     | ✔                 | ✔                     | ✔                        |
| View full seller profile and portfolio    | ✘     | ✔     | ✔                 | ✔ own                 | ✔                        |
| View public-visibility contact details    | ✘     | ✔     | ✘ others          | ✘ others              | ✔                        |
| Submit inquiry                            | ✘     | ✔     | ✘                 | ✘                     | ✘                        |
| Accept / decline inquiry                  | ✘     | ✘     | ✔ own             | ✘                     | ✘                        |
| Create / edit / pause / delete listing    | ✘     | ✘     | ✔ own             | ◐ draft only          | ✘                        |
| Publish listing publicly                  | ✘     | ✘     | ✔                 | ✘                     | ✘                        |
| Submit report                             | ✘     | ✔     | ✔                 | ✔                     | ✔                        |
| Approve / reject sellers                  | ✘     | ✘     | ✘                 | ✘                     | ✔                        |
| Suspend / reinstate / remove users        | ✘     | ✘     | ✘                 | ✘                     | ✔                        |
| Moderate reports and listings             | ✘     | ✘     | ✘                 | ✘                     | ✔                        |
| View analytics dashboard                  | ✘     | ✘     | ✘                 | ✘                     | ✔                        |
| View UDID documents                       | ✘     | ✘     | ◐ own, masked     | ◐ own, masked         | ✔ via signed URL, logged |
| Read audit log                            | ✘     | ✘     | ✘                 | ✘                     | ✔ read-only              |

_Note:_ A Guardian-operated Seller account carries the Seller role; the guardian acts through delegated access (`FR-ONB-05`), not a separate role.

### 4.1 Authentication and Dual-Track Onboarding (`FR-AUTH`, `FR-ONB`)

| ID             | Requirement                                                                                                                                                                                                                                                 | Acceptance criteria                                                                                                                                                              | Pri |
| :------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-- |
| **FR-AUTH-01** | The system SHALL support registration and login by mobile number + OTP, and by email + password.                                                                                                                                                            | AC1: OTP is 6 digits, expires in 5 min, max 5 attempts, then 15-min lockout. AC2: password ≥ 10 chars with ≥ 1 letter and ≥ 1 digit; stored with Argon2id or bcrypt (cost ≥ 12). | P0  |
| **FR-AUTH-02** | The system SHALL verify the contact channel before activating an account.                                                                                                                                                                                   | AC: an account with an unverified channel cannot submit inquiries, listings or verification.                                                                                     | P0  |
| **FR-AUTH-03** | The system SHALL provide password reset by emailed or SMS one-time link valid ≤ 30 min, single use.                                                                                                                                                         | AC: reuse of a link returns an error and writes an audit entry.                                                                                                                  | P0  |
| **FR-AUTH-04** | Sessions SHALL use short-lived access tokens (≤ 15 min) and rotating refresh tokens (≤ 30 days).                                                                                                                                                            | AC: revoked or suspended users lose access within 60 s.                                                                                                                          | P0  |
| **FR-AUTH-05** | Admin accounts SHALL require multi-factor authentication (TOTP or hardware key).                                                                                                                                                                            | AC: no Admin session exists without a second factor.                                                                                                                             | P0  |
| **FR-AUTH-06** | Login SHALL be rate-limited: 10 failed attempts per account per hour and 30 per IP per hour.                                                                                                                                                                | AC: further attempts return HTTP 429 with `Retry-After`.                                                                                                                         | P0  |
| **FR-AUTH-07** | Accessible CAPTCHA alternatives SHALL be offered (no image-only or audio-only challenge).                                                                                                                                                                   | AC: challenge completable by keyboard and screen reader; passes WCAG 2.1 SC 1.1.1 and 3.3.8.                                                                                     | P0  |
| **FR-AUTH-08** | One mobile number and one email SHALL map to at most one account.                                                                                                                                                                                           | AC: duplicate registration returns a generic message that does not reveal account existence.                                                                                     | P0  |
| **FR-AUTH-09** | Authorization SHALL be enforced server-side per the RBAC matrix (4.0).                                                                                                                                                                                      | AC: automated test for every matrix cell; a forbidden call returns HTTP 403 and an audit entry.                                                                                  | P0  |
| **FR-ONB-01**  | Registration SHALL offer two separate entry points: "Join as Seller (Divyang)" and "Join as Buyer".                                                                                                                                                         | AC: each track has its own URL, form and consent text; role is immutable after creation.                                                                                         | P0  |
| **FR-ONB-02**  | Buyer onboarding SHALL collect: name, verified mobile/email, buyer type (Individual or Corporate), city/state. Corporate buyers SHALL additionally provide organization name; GSTIN is optional.                                                            | AC: Buyer account is usable within ≤ 3 form steps and ≤ 90 s for a user completing fields without errors.                                                                        | P0  |
| **FR-ONB-03**  | Seller onboarding SHALL collect basic identity (full name, date of birth, gender optional, city/state, mobile, email), then UDID details (see 4.2) before any submission.                                                                                   | AC: the form saves progress as `Draft` after each step.                                                                                                                          | P0  |
| **FR-ONB-04**  | Every registration SHALL capture explicit, unbundled DPDP consent (purpose-specific, withdrawable), recorded with timestamp, notice version and IP.                                                                                                         | AC: consent record exists before account activation; withdrawal available in Settings.                                                                                           | P0  |
| **FR-ONB-05**  | A Seller MAY declare "Managed with Guardian / Caregiver / NGO". If set, the system SHALL capture the manager's name, relationship/organization, mobile, and a consent declaration; the manager authenticates with own OTP and acts on behalf of the Seller. | AC: audit entries record `actor` (manager) and `on_behalf_of` (seller); manager cannot change the seller's UDID number.                                                          | P1  |
| **FR-ONB-06**  | Onboarding SHALL be completable with keyboard only, with a screen reader, and with voice dictation.                                                                                                                                                         | AC: passes the manual accessibility test script `ACC-T1`.                                                                                                                        | P0  |

### 4.2 UDID Verification and Admin Approval Workflow (`FR-UDID`)

| ID             | Requirement                                                                                                                                                                                                      | Acceptance criteria                                                                                                                                                                                                                            | Pri |
| :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-- |
| **FR-UDID-01** | The Seller track SHALL require: UDID card or disability certificate file (PDF, JPG, PNG; ≤ 5 MB; ≥ 1 page), UDID number, validity type (Permanent / Temporary), and expiry date if Temporary.                    | AC1: submission is blocked if any field is missing. AC2: UDID number is validated as 18 characters (UDID card format) or flagged "certificate-only" with the certificate number captured. AC3: Temporary expiry date must be later than today. | P0  |
| **FR-UDID-02** | The system SHALL run automated pre-checks on upload: file type by magic bytes, malware scan, minimum 150 DPI or ≥ 1000 px on the short side, and blur score above a configured threshold.                        | AC: an image failing a check is rejected with a specific, readable reason; the Seller may retry without losing the form.                                                                                                                       | P0  |
| **FR-UDID-03** | The system SHALL reject a UDID number already linked to another non-removed account.                                                                                                                             | AC: duplicate returns a generic "cannot be used" message; the case is auto-queued to Admin as a potential duplicate/fraud flag.                                                                                                                | P0  |
| **FR-UDID-04** | On submit, status moves `Draft` → `Pending Verification`; the Seller is notified by in-app and email/SMS within 60 s.                                                                                            | AC: the Seller sees status "Pending Verification" and the target turnaround of 3 working days.                                                                                                                                                 | P0  |
| **FR-UDID-05** | Admin SHALL see a verification queue sorted by submission age (oldest first), filterable by state, flag and reviewer.                                                                                            | AC: queue page loads ≤ 2 s for 1,000 pending items (p95).                                                                                                                                                                                      | P0  |
| **FR-UDID-06** | Admin SHALL review documents through signed, expiring URLs (≤ 5 min) rendered in a watermarked viewer showing reviewer ID and timestamp.                                                                         | AC: URL reuse after expiry returns HTTP 403; each view writes an audit entry.                                                                                                                                                                  | P0  |
| **FR-UDID-07** | Admin SHALL record a decision: Approve, or Reject with a mandatory reason code and free-text note (≥ 20 chars).                                                                                                  | AC: Reject without a reason is blocked. Decision, reviewer, timestamp are immutable.                                                                                                                                                           | P0  |
| **FR-UDID-08** | A Rejected Seller SHALL be able to read the reason, correct data or re-upload, and re-submit (max 5 submissions per 30 days).                                                                                    | AC: re-submission creates a new `UDIDVerification` record linked to the prior; the full history is retained.                                                                                                                                   | P0  |
| **FR-UDID-09** | On Approve, the profile gains a "Verified" badge and listings may be published.                                                                                                                                  | AC: badge appears in ≤ 60 s; has a text alternative "Verified by platform staff".                                                                                                                                                              | P0  |
| **FR-UDID-10** | The system SHALL track `Temporary` expiry. At T-30, T-7 and T-1 days it SHALL notify the Seller; at T+0 it SHALL move status to `UDID Expired`, and hide all listings and the profile from search within 15 min. | AC: a scheduled job runs at least every 15 min; the Seller can still log in and re-submit renewal.                                                                                                                                             | P0  |
| **FR-UDID-11** | A Seller in `UDID Expired` SHALL submit a renewed document; on Approve, listings restore to their prior state.                                                                                                   | AC: no data is deleted during expiry.                                                                                                                                                                                                          | P0  |
| **FR-UDID-12** | Admin SHALL see verification SLA: queue items older than 3 working days are marked "Overdue"; older than 5 working days escalate to the Admin lead.                                                              | AC: escalation notification sent once per item.                                                                                                                                                                                                | P1  |
| **FR-UDID-13** | UDID number SHALL be displayed masked (first 4 and last 2 characters only) everywhere except the Admin review screen.                                                                                            | AC: no API response to Buyer or Guest contains any UDID field.                                                                                                                                                                                 | P0  |

### 4.3 LinkedIn-Style Seller Profile and Portfolio (`FR-PROF`)

| ID             | Requirement                                                                                                                                                                                                    | Acceptance criteria                                                                                                     | Pri |
| :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- | :-- |
| **FR-PROF-01** | A profile SHALL contain: cover banner, profile photo, display name, headline (≤ 120 chars), specialization tags (≤ 5), About bio (≤ 2,000 chars), city/state, years of experience (0–70), availability status. | AC: all fields editable; headline, bio and tags are required before publishing.                                         | P0  |
| **FR-PROF-02** | Availability status SHALL be one of: `Available`, `Limited`, `Not Taking Orders`.                                                                                                                              | AC: status shown on card and profile as text, not color alone.                                                          | P0  |
| **FR-PROF-03** | Images (cover, photo, gallery) SHALL accept JPG/PNG/WebP, ≤ 10 MB each; gallery ≤ 30 images. Each image SHALL require alt text (≤ 250 chars).                                                                  | AC: publish is blocked on missing alt text; the editor offers a suggestion the Seller may edit.                         | P0  |
| **FR-PROF-04** | Performers MAY add up to 10 audio/video links from allow-listed hosts (YouTube, Vimeo, SoundCloud, Instagram Reels).                                                                                           | AC1: link validated by oEmbed; non-allow-listed hosts rejected. AC2: embed requires a user click to load (no autoplay). | P0  |
| **FR-PROF-05** | Each video/audio item SHALL have a title and transcript or caption link; a missing transcript SHALL show a warning, not a block.                                                                               | AC: warning text names the accessibility impact.                                                                        | P1  |
| **FR-PROF-06** | The profile SHALL be publicly visible only when `status = Approved` and ≥ 1 listing is published or portfolio has ≥ 3 items.                                                                                   | AC: other states return HTTP 404 to non-owner, non-Admin.                                                               | P0  |
| **FR-PROF-07** | Profile edits to name, photo, cover and bio SHALL pass an automated text/image screen and appear immediately; flagged edits go to the moderation queue and hold the previous version live.                     | AC: no public page ever shows content under moderation hold.                                                            | P1  |
| **FR-PROF-08** | Each profile SHALL have a stable shareable URL slug (`/s/<slug>`), editable once per 30 days.                                                                                                                  | AC: old slug redirects HTTP 301 for 90 days.                                                                            | P2  |
| **FR-PROF-09** | The profile editor SHALL support assisted operation by a Guardian/Caregiver/NGO and show "Managed by" disclosure on the public profile if the Seller chooses.                                                  | AC: disclosure toggle is Seller-controlled; default off.                                                                | P1  |

### 4.4 Product and Service Catalogue Management (`FR-CAT`)

| ID            | Requirement                                                                                                                                                                                                                                                                                                                | Acceptance criteria                                                                                                                                | Pri |
| :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- | :-- |
| **FR-CAT-01** | A Seller SHALL create listings of type `Product` or `Service`. Listing states: `Draft`, `Active`, `Paused`, `Removed`, `Hidden by Admin`.                                                                                                                                                                                  | AC: only `Active` listings are discoverable; a Seller in any state other than `Approved` cannot activate a listing.                                | P0  |
| **FR-CAT-02** | Common fields: title (≤ 100 chars), category, description (≤ 3,000 chars), 1–10 images with alt text, city/state of origin, tags (≤ 10), price-visibility mode (see 4.5).                                                                                                                                                  | AC: required fields enforced client- and server-side.                                                                                              | P0  |
| **FR-CAT-03** | Product categories (seeded, Admin-extensible): Chocolates, Gift Hampers, Paintings, Art & Craft, Decoration Items, Food Products.                                                                                                                                                                                          | AC: Admin adds a category without a code deployment; new category is searchable ≤ 5 min after creation.                                            | P0  |
| **FR-CAT-04** | Product fields: MOQ (integer ≥ 1, optional), lead time in days (0–365, optional), shipping scope (`Local city`, `Within state`, `Pan-India`, `Pickup only`; optional), customization available (yes/no), corporate bulk available (yes/no), bulk capacity per month (integer, optional).                                   | AC: bulk filters in Search use these fields.                                                                                                       | P0  |
| **FR-CAT-05** | For category `Food Products`, an optional FSSAI Registration/Licence Number (14 digits) SHALL be accepted and displayed as "Seller-declared FSSAI no.".                                                                                                                                                                    | AC1: format check = exactly 14 digits. AC2: no "Verified" claim is shown for FSSAI. AC3: if absent, the listing shows "FSSAI number not provided". | P0  |
| **FR-CAT-06** | Service categories (seeded, extensible): Anchoring, Singing, Dancing, plus Admin-added talents (e.g. Instrumental, Mimicry, Stand-up, Photography).                                                                                                                                                                        | AC: category list loads from the database, not code.                                                                                               | P0  |
| **FR-CAT-07** | Service fields: ≥ 1 portfolio sample link (video/audio, allow-listed hosts), travel radius in km (0–5,000, or "Online only"), event types (multi-select: Wedding, Corporate, School/College, Community, Private, Other), availability calendar window (optional), typical group size, optional performance duration range. | AC: sample links follow `FR-PROF-04`.                                                                                                              | P0  |
| **FR-CAT-08** | Seller can edit, pause, resume and delete own listings. Delete is soft-delete with 30-day retention.                                                                                                                                                                                                                       | AC: paused listing disappears from search ≤ 60 s; open inquiries on it remain answerable.                                                          | P0  |
| **FR-CAT-09** | Material edits (title, category, price mode, images) to an `Active` listing SHALL trigger the automated screen (`FR-PROF-07`).                                                                                                                                                                                             | AC: held edits show "Under review" to the Seller only.                                                                                             | P1  |
| **FR-CAT-10** | Each listing page SHALL show the non-transactional disclaimer (`FR-BND-03`).                                                                                                                                                                                                                                               | AC: disclaimer is present in DOM and read by screen readers.                                                                                       | P0  |
| **FR-CAT-11** | Each Seller SHALL be limited to 100 active listings.                                                                                                                                                                                                                                                                       | AC: attempt 101 returns an actionable error.                                                                                                       | P2  |

### 4.5 Privacy and Visibility Engine (`FR-PRIV`)

Two independent settings; any combination is valid:

- **Listing Price Visibility** (per listing): `PUBLIC_FIXED`, `STARTING_FROM_RANGE`, `MASKED`
- **Profile Contact Visibility** (per Seller profile): `PUBLIC_TO_LOGGED_IN`, `GATED`

| ID             | Requirement                                                                                                                                                                                                     | Acceptance criteria                                                                                                                                   | Pri |
| :------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- | :-- |
| **FR-PRIV-01** | `PUBLIC_FIXED`: show one price (INR, 0.01–99,99,99,999) with unit (per piece, per kg, per hour, per event).                                                                                                     | AC: Buyer and Guest see price on card and detail.                                                                                                     | P0  |
| **FR-PRIV-02** | `STARTING_FROM_RANGE`: show "From ₹X" or "₹X – ₹Y" with `X < Y`.                                                                                                                                                | AC: validation rejects `Y <= X`.                                                                                                                      | P0  |
| **FR-PRIV-03** | `MASKED`: show "Price on Request". The stored price value SHALL NOT be sent to the client.                                                                                                                      | AC: API response and page source contain no numeric price. Price-range search filter excludes masked listings by default and offers "include masked". | P0  |
| **FR-PRIV-04** | Default price mode for a new listing SHALL be `MASKED`; default contact mode SHALL be `GATED`.                                                                                                                  | AC: defaults applied on creation; changes are logged.                                                                                                 | P0  |
| **FR-PRIV-05** | `PUBLIC_TO_LOGGED_IN`: phone, email and WhatsApp number are returned only to authenticated Buyers (verified account) on the profile and inquiry confirmation. Guests never receive them.                        | AC: unauthenticated API call returns no contact field.                                                                                                | P0  |
| **FR-PRIV-06** | `GATED`: contact fields are withheld from every API response to Buyers until the Seller accepts that Buyer's inquiry; thereafter they are revealed to that Buyer only.                                          | AC1: reveal is per Buyer-per-inquiry. AC2: contact data is absent from page source, API, search index, cache and sitemap before acceptance.           | P0  |
| **FR-PRIV-07** | The Seller SHALL be able to select which channels (phone, email, WhatsApp) are included in the reveal.                                                                                                          | AC: unselected channels are never revealed.                                                                                                           | P0  |
| **FR-PRIV-08** | Switching `PUBLIC_TO_LOGGED_IN` → `GATED` SHALL apply to future visitors immediately; previously revealed Buyers retain access for accepted inquiries for 90 days, then access is withdrawn.                    | AC: the policy is shown to the Seller before confirming the switch.                                                                                   | P0  |
| **FR-PRIV-09** | Revealed contact details SHALL be rendered with a per-Buyer rate limit: ≤ 30 contact reveals per Buyer per 24 h; a Buyer exceeding it is blocked from further reveals and flagged to Admin.                     | AC: limit is configurable; HTTP 429 with explanation.                                                                                                 | P0  |
| **FR-PRIV-10** | Every contact reveal SHALL write an audit entry (buyer, seller, inquiry, channels, timestamp).                                                                                                                  | AC: Seller can view "Who has seen my contact" for the last 12 months.                                                                                 | P1  |
| **FR-PRIV-11** | Contact details in public pages SHALL be rendered via authenticated API calls, not embedded in static HTML, and SHALL NOT be indexable by search engines (`noindex`, no structured-data markup of phone/email). | AC: crawler test finds zero contact strings.                                                                                                          | P0  |

### 4.6 Search, Discovery and Filtering (`FR-SRCH`)

| ID             | Requirement                                                                                                                                                                                        | Acceptance criteria                                                                                   | Pri |
| :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- | :-- |
| **FR-SRCH-01** | Full-text search across listing title, description, tags, seller name, headline; English and Hindi (Devanagari) with transliteration matching.                                                     | AC: query "gulab" matches "गुलाब"; typo tolerance of edit distance ≤ 1 for terms ≥ 5 chars.            | P0  |
| **FR-SRCH-02** | Filters: category; city/state; Product vs Service; corporate bulk available; price visibility mode; price range (public prices only); availability status; verified (always true by construction). | AC: filters combine with AND; result count shown; filter state in URL.                                | P0  |
| **FR-SRCH-03** | Sort: Relevance (default), Newest, Nearest city (if location permitted), Recently active.                                                                                                          | AC: sort is stable; ties break by listing ID.                                                         | P0  |
| **FR-SRCH-04** | Results SHALL include only listings with `listing = Active` and `Seller = Approved`.                                                                                                               | AC: expired, suspended, paused, or hidden entries never appear; index reflects a state change ≤ 60 s. | P0  |
| **FR-SRCH-05** | Pagination: 20 results per page, keyboard-reachable page controls; infinite scroll SHALL NOT be the sole mechanism.                                                                                | AC: focus moves to the results heading after page change.                                             | P0  |
| **FR-SRCH-06** | Guest search returns cards (title, category, city, first image, headline) without contact or full portfolio; "Log in to view profile" prompt is shown.                                             | AC: no contact data in Guest responses.                                                               | P0  |
| **FR-SRCH-07** | Zero-result queries SHALL show suggestions (nearby categories, relaxed filters) and a "post a general inquiry" link for Buyers.                                                                    | AC: suggestion block present for 100% of zero-result pages.                                           | P1  |
| **FR-SRCH-08** | Search queries SHALL be rate-limited: 60/min per IP, 120/min per authenticated user.                                                                                                               | AC: HTTP 429 beyond limits.                                                                           | P0  |

### 4.7 Structured Inquiry, Notification and Anti-Spam (`FR-INQ`)

| ID            | Requirement                                                                                                                                                                                                                                                                          | Acceptance criteria                                                                         | Pri |
| :------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------ | :-- |
| **FR-INQ-01** | A verified Buyer SHALL submit an inquiry against a listing or a seller profile.                                                                                                                                                                                                      | AC: unverified Buyer is blocked with a verification prompt.                                 | P0  |
| **FR-INQ-02** | Inquiry fields: need type (Individual / Corporate), listing reference, quantity (products) or event date (services), event/delivery city, budget (optional, INR), message (30–1,000 chars), preferred contact channel, consent to share contact with the Seller (required checkbox). | AC: event date ≥ today + 1; quantity ≥ listing MOQ if set, else a warning (not a block).    | P0  |
| **FR-INQ-03** | Corporate inquiries SHALL also capture organization name, designation, and optional GSTIN.                                                                                                                                                                                           | AC: displayed to the Seller as "Corporate inquiry".                                         | P0  |
| **FR-INQ-04** | On submit, `state = Submitted`; the Seller is notified ≤ 60 s via in-app plus the Seller's chosen channel (email, SMS).                                                                                                                                                              | AC: notification contains the need type, listing and date, but not Buyer contact.           | P0  |
| **FR-INQ-05** | Seller actions: Accept → state `Accepted [Contact Revealed]`; Decline (optional canned reason) → `Declined`; Report → `Reported`.                                                                                                                                                    | AC: each action is one tap/click with a confirmation step; undo window of 10 s for Decline. | P0  |
| **FR-INQ-06** | On Accept, the Buyer receives the Seller's contact (per `FR-PRIV-06/07`) by in-app, email and SMS; the Seller receives the Buyer's contact (name, mobile, email) given in the inquiry.                                                                                               | AC: both reveals are in the same transaction; failure rolls both back.                      | P0  |
| **FR-INQ-07** | An inquiry unanswered for 7 days SHALL move to `Expired`. Reminders go to the Seller at day 2 and day 5. The Buyer is notified on expiry and may re-submit once.                                                                                                                     | AC: job runs ≥ hourly; expiry time is shown on the inquiry.                                 | P0  |
| **FR-INQ-08** | Anti-spam: ≤ 5 new inquiries per Buyer per 24 h; ≤ 2 inquiries to the same Seller per 7 days; a new Buyer account (< 24 h old) ≤ 2 inquiries per 24 h.                                                                                                                               | AC: limits configurable; breach shows time to next allowed attempt.                         | P0  |
| **FR-INQ-09** | Content screening: reject inquiry text with ≥ 2 external URLs, phone numbers or email addresses embedded in the message body, or matching profanity/abuse lexicon (English, Hindi).                                                                                                  | AC: rejected text is not stored publicly; the Buyer sees the rule violated.                 | P0  |
| **FR-INQ-10** | A Seller SHALL block a Buyer; blocked Buyers cannot inquire again.                                                                                                                                                                                                                   | AC: block takes effect immediately; Buyer sees a neutral message.                           | P0  |
| **FR-INQ-11** | Three `Reported` inquiries against one Buyer within 30 days SHALL auto-suspend inquiry rights pending Admin review.                                                                                                                                                                  | AC: Admin notified ≤ 5 min.                                                                 | P0  |
| **FR-INQ-12** | Inquiries SHALL be retained for 24 months, then anonymized.                                                                                                                                                                                                                          | AC: scheduled job produces a deletion report.                                               | P1  |
| **FR-INQ-13** | An inquiry thread SHALL have no in-platform messaging in v1; after reveal, parties communicate offline.                                                                                                                                                                              | AC: no chat UI exists.                                                                      | P0  |

### 4.8 Reporting, Moderation and Admin Analytics Console (`FR-MOD`, `FR-ADM`, `FR-AUD`)

| ID            | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Acceptance criteria                                                                                                            | Pri |
| :------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------- | :-- |
| **FR-MOD-01** | Any logged-in user SHALL report a user, listing, service, or inquiry with a reason code (Fraud, Fake disability claim, Abusive, Inappropriate content, Spam, IP violation, Other) and optional note ≤ 500 chars.                                                                                                                                                                                                                                                                              | AC: report acknowledged ≤ 5 s with a reference ID.                                                                             | P0  |
| **FR-MOD-02** | Reports enter a queue with priority: P1 (abuse/fraud/child-safety) target first response ≤ 24 h; P2 other ≤ 72 h.                                                                                                                                                                                                                                                                                                                                                                             | AC: SLA timers visible; breaches highlighted.                                                                                  | P0  |
| **FR-MOD-03** | Admin actions: Dismiss, Warn, Hide listing, Remove listing, Suspend user (temporary with end date, or indefinite), Remove user, Reinstate. Every action requires a reason.                                                                                                                                                                                                                                                                                                                    | AC: action applies ≤ 60 s; affected user is notified with reason and appeal route.                                             | P0  |
| **FR-MOD-04** | Suspended Sellers: profile and listings hidden; open inquiries moved to `Expired`; login allowed to view notices and appeal.                                                                                                                                                                                                                                                                                                                                                                  | AC: state `Suspended` per 3.2.                                                                                                 | P0  |
| **FR-MOD-05** | Appeal: affected user may appeal once within 15 days; a different Admin reviews.                                                                                                                                                                                                                                                                                                                                                                                                              | AC: system prevents the original reviewer from deciding.                                                                       | P1  |
| **FR-ADM-01** | Admin SHALL manage users: search, view status history, flag, suspend, reinstate, remove (soft delete, then hard delete per DPDP at request).                                                                                                                                                                                                                                                                                                                                                  | AC: bulk action ≤ 100 users with confirmation.                                                                                 | P0  |
| **FR-ADM-02** | Dashboard SHALL show, for a selectable date range (7/30/90 days, custom): total Sellers by state (verified vs pending vs rejected vs suspended vs expired); verification turnaround (median, p90, in working hours); listings by category and by city/state; inquiry volume (submitted, accepted, declined, expired, reported); inquiry acceptance rate = `Accepted ÷ (Accepted + Declined + Expired)`; moderation resolution (reports opened, closed, median time to resolve, SLA breach %). | AC: figures reconcile with source tables within 0.1%; data freshness ≤ 15 min.                                                 | P0  |
| **FR-ADM-03** | Dashboard charts SHALL have a data-table alternative and CSV export (no PII columns).                                                                                                                                                                                                                                                                                                                                                                                                         | AC: every chart has a keyboard-reachable table view.                                                                           | P0  |
| **FR-ADM-04** | Role scope inside Admin: Reviewer (verification), Moderator (reports), SuperAdmin (users, categories, config).                                                                                                                                                                                                                                                                                                                                                                                | AC: a Reviewer cannot execute a Moderator action.                                                                              | P1  |
| **FR-AUD-01** | The system SHALL write an append-only audit log for: authentication events, role/permission changes, verification decisions, document views, moderation actions, contact reveals, consent changes, data exports/deletions, config changes.                                                                                                                                                                                                                                                    | AC: each entry has ID, UTC timestamp, actor, `on_behalf_of`, action, target type/ID, before/after hash, source IP, request ID. | P0  |
| **FR-AUD-02** | Audit entries SHALL be immutable: no update/delete API; storage enforces write-once (hash-chained entries or WORM storage).                                                                                                                                                                                                                                                                                                                                                                   | AC: tamper test detects altered row; retention ≥ 7 years.                                                                      | P0  |
| **FR-AUD-03** | Audit log SHALL be searchable by Admin (SuperAdmin only) by actor, target, action, date range.                                                                                                                                                                                                                                                                                                                                                                                                | AC: search ≤ 3 s (p95) over 10 million entries.                                                                                | P1  |

---

## 5. External Interface Requirements

### 5.1 User Interface and Accessibility Guidelines (`IF-UI`)

| ID           | Requirement                  | Measurable criterion                                                                                                                                                                                          |
| :----------- | :--------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **IF-UI-01** | Responsive layout            | No horizontal scroll at 320 px width at 400% zoom (WCAG 1.4.10).                                                                                                                                              |
| **IF-UI-02** | Touch targets                | ≥ 44 × 44 CSS px with ≥ 8 px spacing.                                                                                                                                                                         |
| **IF-UI-03** | Text scaling                 | Content usable at 200% text size without loss of function; user-selectable font size (Normal, Large, Extra Large).                                                                                            |
| **IF-UI-04** | Colour contrast              | Text ≥ 4.5:1; large text and UI components ≥ 3:1; status never conveyed by colour alone.                                                                                                                      |
| **IF-UI-05** | High-contrast theme          | Toggle persisted per user; contrast ≥ 7:1 for body text.                                                                                                                                                      |
| **IF-UI-06** | Reduced motion               | `prefers-reduced-motion` disables animation and auto-moving content.                                                                                                                                          |
| **IF-UI-07** | Language                     | English and Hindi at launch; language switch reachable in ≤ 1 action from every page; `lang` attribute set on every text run.                                                                                 |
| **IF-UI-08** | Forms                        | Each field has a visible label, programmatic label, inline error text linked via `aria-describedby`; error summary receives focus on failed submit.                                                           |
| **IF-UI-09** | Plain language               | Instructional text at Flesch-Kincaid grade ≤ 8 (English); no more than one task per screen in onboarding.                                                                                                     |
| **IF-UI-10** | Session timeout              | Warning ≥ 2 min before expiry with option to extend (WCAG 2.2.1); drafts auto-saved every 30 s.                                                                                                               |
| **IF-UI-11** | Mobile apps                  | Support platform screen readers, Switch Control / Switch Access, Voice Control, Dynamic Type.                                                                                                                 |
| **IF-UI-12** | Disability-sensitive wording | Content uses person-first or community-preferred respectful terms ("Divyangjan", "person with disability"); no pity framing; reviewed by an advisory panel including persons with disabilities before launch. |

### 5.2 Media and Video Embed Handling (`IF-MED`)

| ID            | Requirement                                                                                                                 | Acceptance criteria                                         |
| :------------ | :-------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------- |
| **IF-MED-01** | Platform stores images only; audio/video are linked, not hosted.                                                            | No video/audio file upload endpoint exists.                 |
| **IF-MED-02** | Allow-listed hosts only: YouTube, Vimeo, SoundCloud, Instagram.                                                             | Others rejected with reason.                                |
| **IF-MED-03** | Embeds use privacy-enhanced mode (e.g. `youtube-nocookie.com`), sandboxed `<iframe>`, `loading="lazy"`, user click to play. | CSP header allows only allow-listed frame origins.          |
| **IF-MED-04** | Each embed has a title and a text alternative (transcript, caption link or description).                                    | Missing alternative shows warning to Seller (`FR-PROF-05`). |
| **IF-MED-05** | Broken embeds (HTTP 4xx/removed) detected by a weekly job; Seller notified, item shows "Media unavailable" text.            | Detection ≤ 7 days.                                         |
| **IF-MED-06** | Images served as WebP/AVIF with responsive `srcset`; originals ≤ 10 MB retained, derivatives ≤ 200 KB at 800 px width.      | Lighthouse image audit passes.                              |
| **IF-MED-07** | EXIF GPS data is stripped from all uploaded images.                                                                         | Automated test on upload.                                   |

### 5.3 Notification Channels (`IF-NOT`)

| Event                                                 | In-app | Email | SMS         | Recipient     |
| :---------------------------------------------------- | :----- | :---- | :---------- | :------------ |
| OTP / password reset                                  | —      | ✔     | ✔           | User          |
| Seller submitted for verification                     | ✔      | ✔     | —           | Seller        |
| Verification Approved / Rejected (with reason)        | ✔      | ✔     | ✔           | Seller        |
| UDID expiry reminder (T-30, T-7, T-1), `UDID Expired` | ✔      | ✔     | ✔           | Seller        |
| New inquiry received                                  | ✔      | ✔     | ✔ (opt-out) | Seller        |
| Inquiry reminder (day 2, day 5)                       | ✔      | ✔     | —           | Seller        |
| Inquiry accepted (contact revealed)                   | ✔      | ✔     | ✔           | Buyer, Seller |
| Inquiry declined / expired                            | ✔      | ✔     | —           | Buyer         |
| Report acknowledged / resolved                        | ✔      | ✔     | —           | Reporter      |
| Suspension / removal / appeal outcome                 | ✔      | ✔     | ✔           | Affected user |
| New verification queue item overdue                   | ✔      | ✔     | —           | Admin         |

- **IF-NOT-01:** Delivery targets: in-app ≤ 5 s, email ≤ 60 s, SMS ≤ 30 s from the triggering event, 95% of the time.
- **IF-NOT-02:** Each user SHALL manage per-event channel preferences, except security and legal notices, which are mandatory.
- **IF-NOT-03:** SMS templates SHALL be registered under DLT (TRAI) rules; messages contain no UDID data and no revealed contact details.
- **IF-NOT-04:** Failed delivery retries 3 times with exponential back-off, then flags the channel as undeliverable and falls back to in-app.
- **IF-NOT-05:** Emails are accessible: semantic HTML, text alternative for every image, plain-text part included.

---

## 6. Non-Functional Requirements

### 6.1 Accessibility (`NFR-ACC`)

| ID             | Requirement                                                                                                                                                                                                              | Verification                                                                                                                     |
| :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| **NFR-ACC-01** | All web and mobile-web pages SHALL conform to WCAG 2.1 Level AA (all 50 A+AA success criteria); target for new pages: WCAG 2.2 AA.                                                                                       | Third-party audit pre-launch; automated axe-core scan in CI with 0 critical/serious violations; manual audit each major release. |
| **NFR-ACC-02** | Screen-reader support: complete every P0 flow with NVDA + Firefox, JAWS + Chrome, VoiceOver + Safari (macOS, iOS), TalkBack + Chrome.                                                                                    | Scripted test `ACC-T2` passes on all four pairings.                                                                              |
| **NFR-ACC-03** | Keyboard: all functions operable without a mouse; visible focus indicator ≥ 2 px with 3:1 contrast; no keyboard traps; logical focus order; skip-to-content link.                                                        | Manual test; 0 failures on SC 2.1.1, 2.1.2, 2.4.3, 2.4.7.                                                                        |
| **NFR-ACC-04** | Landmarks, heading hierarchy and ARIA used per WAI-ARIA 1.2; native elements preferred over ARIA.                                                                                                                        | Automated and manual review.                                                                                                     |
| **NFR-ACC-05** | Voice-to-text readiness: all text inputs accept OS dictation and are not blocked by custom key handling; voice-control labels match visible labels (SC 2.5.3).                                                           | Test with Windows Voice Access, Android Voice Access, iOS Voice Control.                                                         |
| **NFR-ACC-06** | Multilingual readiness: all UI strings externalized (ICU message format); UTF-8 throughout; Hindi at launch; layout supports text expansion of 40% and RTL mirroring for future languages; Devanagari fonts self-hosted. | i18n lint in CI; zero hard-coded strings; pseudo-localization test passes.                                                       |
| **NFR-ACC-07** | Next languages roadmap: Marathi, Bengali, Tamil, Telugu, Gujarati, Kannada, Malayalam, Odia, Punjabi, Urdu.                                                                                                              | No code change required to add a locale.                                                                                         |
| **NFR-ACC-08** | Time limits, auto-refresh and moving content can be paused, extended or disabled by the user.                                                                                                                            | SC 2.2.1, 2.2.2.                                                                                                                 |
| **NFR-ACC-09** | Pointer gestures have single-pointer alternatives; drag-and-drop (e.g. gallery reorder) has button alternative.                                                                                                          | SC 2.5.1.                                                                                                                        |
| **NFR-ACC-10** | An Accessibility Statement page lists conformance level, known issues, and a feedback channel with response ≤ 5 working days.                                                                                            | Page exists; SLA reported monthly.                                                                                               |
| **NFR-ACC-11** | PDFs and exports are tagged PDF/UA.                                                                                                                                                                                      | Automated PDF check.                                                                                                             |

### 6.2 Security and Data Privacy (`NFR-SEC`)

| ID             | Requirement                                                                                                                                                                                                                       | Verification                                              |
| :------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| **NFR-SEC-01** | TLS 1.2+ (prefer 1.3) for all traffic; HSTS with max-age ≥ 1 year; no mixed content.                                                                                                                                              | SSL Labs grade A or higher.                               |
| **NFR-SEC-02** | Encryption at rest: AES-256 for databases, backups and object storage. UDID documents encrypted per-object with envelope encryption (KMS-managed keys, rotated ≤ 12 months).                                                      | Config audit.                                             |
| **NFR-SEC-03** | UDID documents stored in a private bucket in an Indian region, separate from public media; no public URL ever; access only via signed URLs ≤ 5 min, issued only to authorized Admin roles, each issuance logged.                  | Penetration test; URL expiry test.                        |
| **NFR-SEC-04** | UDID number and document metadata encrypted at field level; searchable via a deterministic hash for duplicate detection.                                                                                                          | DB inspection shows no plaintext.                         |
| **NFR-SEC-05** | Disability data is classified as sensitive: collected only for verification, excluded from analytics exports, ad systems and ML training.                                                                                         | Data-flow review.                                         |
| **NFR-SEC-06** | DPDP consent: itemized notice in English and Hindi (and an Eighth Schedule language on request); consent logged; withdrawal as easy as giving it (≤ 2 clicks).                                                                    | Test script; consent-ledger audit.                        |
| **NFR-SEC-07** | Data-principal rights: access/summary of data within 30 days; correction within 30 days; erasure within 30 days of request, except records required by law (audit log, moderation evidence); nominee designation supported.       | Request tracker; monthly SLA report.                      |
| **NFR-SEC-08** | Account deletion: soft-delete for 30 days, then hard-delete of profile, documents and contact data; audit entries are pseudonymized, not deleted.                                                                                 | Deletion job report.                                      |
| **NFR-SEC-09** | Breach response: detect-to-notify the Data Protection Board and affected users per DPDP rules; internal incident runbook; target detection-to-containment ≤ 4 h.                                                                  | Annual tabletop drill.                                    |
| **NFR-SEC-10** | Anti-scraping: authenticated-only contact access; rate limits (`FR-PRIV-09`, `FR-SRCH-08`); bot detection; per-IP and per-device fingerprint throttles; honeypot contact fields; robots rules disallow profile contact endpoints. | Scraping simulation retrieves ≤ 1% of contacts over 24 h. |
| **NFR-SEC-11** | OWASP ASVS Level 2 compliance; OWASP Top 10 mitigations; CSP, X-Frame-Options, Referrer-Policy, CSRF protection, parameterized queries.                                                                                           | Annual penetration test; 0 open critical/high at launch.  |
| **NFR-SEC-12** | Uploads: type validation by content, size limits, antivirus scan, re-encoding of images, randomized storage keys.                                                                                                                 | Upload fuzz test.                                         |
| **NFR-SEC-13** | Secrets in a managed vault; no secrets in code; least-privilege IAM; production access via MFA and just-in-time elevation.                                                                                                        | Config audit.                                             |
| **NFR-SEC-14** | Admin access to UDID documents limited to Reviewer and SuperAdmin roles; reviewers cannot download or screenshot via the viewer (best-effort watermark deterrence).                                                               | Access review quarterly.                                  |
| **NFR-SEC-15** | Data localization: personal data stored in India-region infrastructure; any cross-border transfer only to jurisdictions not restricted by the Central Government.                                                                 | Architecture review.                                      |
| **NFR-SEC-16** | Grievance Officer contact published; complaint acknowledged ≤ 24 h, resolved ≤ 15 days (IT Rules 2021).                                                                                                                           | SLA report.                                               |

### 6.3 Performance, Reliability and Scalability (`NFR-PERF`, `NFR-REL`, `NFR-SCL`, `NFR-AUD`, `NFR-MNT`)

| ID              | Requirement                                | Target                                                                                                                                       | Condition                             |
| :-------------- | :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------ |
| **NFR-PERF-01** | Page load, listing/search/profile          | Largest Contentful Paint ≤ 2.5 s (p75); TTFB ≤ 600 ms (p95)                                                                                  | 4G mobile, mid-range Android          |
| **NFR-PERF-02** | Page load on 3G-class link                 | LCP ≤ 5 s (p75)                                                                                                                              | 1.6 Mbps, 300 ms RTT                  |
| **NFR-PERF-03** | Search API latency                         | ≤ 400 ms (p95), ≤ 1 s (p99)                                                                                                                  | 500 concurrent users, 10,000 listings |
| **NFR-PERF-04** | Read API latency (profile, listing)        | ≤ 300 ms (p95)                                                                                                                               | cache-warm                            |
| **NFR-PERF-05** | Write API latency (inquiry submit, accept) | ≤ 500 ms (p95)                                                                                                                               | Excludes notification delivery        |
| **NFR-PERF-06** | Initial JS payload                         | ≤ 200 KB gzip; Cumulative Layout Shift ≤ 0.1; INP ≤ 200 ms                                                                                   | Per route                             |
| **NFR-PERF-07** | Image upload processing                    | Derivatives ready ≤ 10 s for a 10 MB file                                                                                                    | Async with progress indicator         |
| **NFR-PERF-08** | Mobile app cold start                      | ≤ 3 s                                                                                                                                        | Mid-range device                      |
| **NFR-REL-01**  | Availability                               | ≥ 99.9% monthly (≤ 43.8 min downtime), excluding announced maintenance ≤ 4 h/month                                                           | Measured at load balancer             |
| **NFR-REL-02**  | Backups and recovery                       | RPO ≤ 15 min; RTO ≤ 4 h; daily full + continuous log; restore tested quarterly                                                               | Multi-AZ                              |
| **NFR-REL-03**  | Error rate                                 | HTTP 5xx ≤ 0.1% of requests per day                                                                                                          | Monitoring                            |
| **NFR-REL-04**  | Graceful degradation                       | If SMS or email provider fails, in-app notification still delivered; if search index fails, fall back to database query with reduced filters | Chaos test                            |
| **NFR-REL-05**  | Observability                              | Structured logs, metrics, tracing; alert on-call ≤ 5 min after SLO breach                                                                    | Runbooks                              |
| **NFR-SCL-01**  | Capacity (Year 1)                          | 100,000 registered users; 10,000 Sellers; 100,000 listings; 20,000 inquiries/month                                                           | Meets all targets above               |
| **NFR-SCL-02**  | Peak load                                  | 50 requests/s sustained, 200 requests/s burst for 5 min with ≤ 10% latency degradation                                                       | Load test                             |
| **NFR-SCL-03**  | Horizontal scaling                         | Stateless services; autoscale on CPU > 60%                                                                                                   | Test at 3× baseline                   |
| **NFR-SCL-04**  | Data growth                                | Supports 5 TB media and 50 GB relational data without redesign                                                                               | Capacity plan                         |
| **NFR-SCL-05**  | Media optimization                         | CDN with cache hit ratio ≥ 90% for images; image byte reduction ≥ 60% vs original                                                            | CDN report                            |
| **NFR-AUD-01**  | Audit log write                            | Entry persisted ≤ 1 s from event; availability tied to the transaction (action fails if log write fails)                                     | Fault-injection test                  |
| **NFR-MNT-01**  | Quality gates                              | Unit-test line coverage ≥ 80%; 0 critical static-analysis findings; API contract documented in OpenAPI 3.x                                   | CI                                    |

---

## 7. Logical Data Model

PK = primary key, FK = foreign key, UQ = unique, enc = field-level encrypted. All tables carry `created_at`, `updated_at` (UTC). IDs are UUIDv7. No `Order`, `Payment` or `Invoice` entity exists (`FR-BND-04`).

### 7.1 Users (`DM-USR`)

| Attribute                          | Type              | Constraints / notes                    |
| :--------------------------------- | :---------------- | :------------------------------------- |
| `user_id`                          | UUID              | PK                                     |
| `role`                             | enum              | `ADMIN`, `SELLER`, `BUYER`; immutable  |
| `email`                            | string            | UQ, nullable, verified flag            |
| `mobile`                           | string (E.164)    | UQ, nullable, verified flag            |
| `password_hash`                    | string            | nullable (OTP-only accounts)           |
| `display_name`                     | string            | ≤ 100 chars                            |
| `buyer_type`                       | enum              | `INDIVIDUAL`, `CORPORATE`; Buyers only |
| `org_name`, `gstin`, `designation` | string            | Corporate Buyers; optional             |
| `account_status`                   | enum              | `ACTIVE`, `SUSPENDED`, `REMOVED`       |
| `preferred_language`               | enum              | `en`, `hi`                             |
| `mfa_secret`                       | string, enc       | Admins                                 |
| `consent_version`, `consent_at`    | string, timestamp | Latest accepted notice                 |
| `last_login_at`, `deleted_at`      | timestamp         | Nullable                               |

### 7.2 SellerProfiles (`DM-SLP`)

| Attribute                                            | Type                   | Constraints / notes                                                                  |
| :--------------------------------------------------- | :--------------------- | :----------------------------------------------------------------------------------- |
| `seller_id`                                          | UUID                   | PK, FK → `Users.user_id` (1:1)                                                       |
| `verification_state`                                 | enum                   | `DRAFT`, `PENDING_VERIFICATION`, `APPROVED`, `REJECTED`, `SUSPENDED`, `UDID_EXPIRED` |
| `slug`                                               | string                 | UQ                                                                                   |
| `headline`, `bio`, `specialization_tags`             | string, text, string[] | Limits per `FR-PROF-01`                                                              |
| `city`, `state`                                      | string                 | Indexed                                                                              |
| `years_experience`                                   | smallint               | 0–70                                                                                 |
| `availability_status`                                | enum                   | `AVAILABLE`, `LIMITED`, `NOT_TAKING_ORDERS`                                          |
| `cover_image_id`, `photo_id`                         | UUID                   | FK → `MediaAssets`                                                                   |
| `contact_visibility`                                 | enum                   | `PUBLIC_TO_LOGGED_IN`, `GATED`; default `GATED`                                      |
| `contact_phone`, `contact_email`, `contact_whatsapp` | string, enc            | Nullable                                                                             |
| `reveal_channels`                                    | string[]               | Subset of `phone`, `email`, `whatsapp`                                               |
| `managed_by_flag`                                    | boolean                | Guardian/NGO indicator                                                               |
| `manager_name`, `manager_relation`, `manager_mobile` | string                 | When `managed_by_flag = true`                                                        |
| `manager_consent_at`                                 | timestamp              | Consent declaration time                                                             |
| `manager_disclosed_publicly`                         | boolean                | Default false                                                                        |
| `published_at`                                       | timestamp              | Nullable                                                                             |

### 7.3 UDIDVerifications (`DM-UDV`)

| Attribute                               | Type               | Constraints / notes                          |
| :-------------------------------------- | :----------------- | :------------------------------------------- |
| `verification_id`                       | UUID               | PK                                           |
| `seller_id`                             | UUID               | FK → `SellerProfiles`                        |
| `attempt_no`                            | int                | 1.. per seller                               |
| `prior_verification_id`                 | UUID               | FK → self; nullable                          |
| `udid_number_enc` / `udid_number_hash`  | string, enc / hash | Hash is UQ among non-removed sellers         |
| `document_type`                         | enum               | `UDID_CARD`, `DISABILITY_CERTIFICATE`        |
| `document_object_key`                   | string             | Private bucket; never exposed                |
| `validity_type`                         | enum               | `PERMANENT`, `TEMPORARY`                     |
| `valid_until`                           | date               | Required if `TEMPORARY`                      |
| `precheck_result`                       | json               | Blur, resolution, malware, format            |
| `status`                                | enum               | `SUBMITTED`, `APPROVED`, `REJECTED`          |
| `reviewer_id`                           | UUID               | FK → `Users` (Admin); nullable until decided |
| `decision_reason_code`, `decision_note` | enum, text         | Mandatory on reject                          |
| `submitted_at`, `decided_at`            | timestamp          |                                              |

### 7.4 Listings (`DM-LST`)

| Attribute                                             | Type                   | Constraints / notes                                               |
| :---------------------------------------------------- | :--------------------- | :---------------------------------------------------------------- |
| `listing_id`                                          | UUID                   | PK                                                                |
| `seller_id`                                           | UUID                   | FK → `SellerProfiles`                                             |
| `type`                                                | enum                   | `PRODUCT`, `SERVICE`                                              |
| `category_id`                                         | UUID                   | FK → `Categories`                                                 |
| `title`, `description`, `tags`                        | string, text, string[] |                                                                   |
| `status`                                              | enum                   | `DRAFT`, `ACTIVE`, `PAUSED`, `REMOVED`, `HIDDEN_BY_ADMIN`         |
| `price_mode`                                          | enum                   | `PUBLIC_FIXED`, `STARTING_FROM_RANGE`, `MASKED`; default `MASKED` |
| `price_min`, `price_max`, `price_unit`                | decimal, decimal, enum | Nullable; never returned if `MASKED`                              |
| `moq`, `lead_time_days`                               | int                    | Products; nullable                                                |
| `shipping_scope`                                      | enum                   | Products; nullable                                                |
| `corporate_bulk_available`, `customization_available` | boolean                |                                                                   |
| `bulk_capacity_per_month`                             | int                    | Nullable                                                          |
| `fssai_number`                                        | string(14)             | Food Products only; nullable; seller-declared                     |
| `travel_radius_km`, `event_types`, `group_size_range` | int, string[], string  | Services                                                          |
| `sample_links`                                        | json                   | Services; allow-listed hosts                                      |
| `city`, `state`                                       | string                 | Indexed                                                           |
| `search_vector`                                       | tsvector / index doc   |                                                                   |

### 7.5 Inquiries (`DM-INQ`)

| Attribute                                                           | Type       | Constraints / notes                                        |
| :------------------------------------------------------------------ | :--------- | :--------------------------------------------------------- |
| `inquiry_id`                                                        | UUID       | PK                                                         |
| `buyer_id`                                                          | UUID       | FK → `Users`                                               |
| `seller_id`                                                         | UUID       | FK → `SellerProfiles`                                      |
| `listing_id`                                                        | UUID       | FK → `Listings`; nullable (profile-level inquiry)          |
| `need_type`                                                         | enum       | `INDIVIDUAL`, `CORPORATE`                                  |
| `quantity` / `event_date`                                           | int / date | One required by listing type                               |
| `location_city`, `location_state`                                   | string     |                                                            |
| `budget_inr`                                                        | decimal    | Optional                                                   |
| `message`                                                           | text       | 30–1,000 chars                                             |
| `buyer_contact_snapshot`                                            | json, enc  | Name, mobile, email captured at submit                     |
| `state`                                                             | enum       | `SUBMITTED`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `REPORTED` |
| `decline_reason`                                                    | enum       | Nullable                                                   |
| `submitted_at`, `responded_at`, `expires_at`, `contact_revealed_at` | timestamp  | `expires_at = submitted_at + 7 days`                       |
| `reveal_access_until`                                               | timestamp  | Set 90 days after Accept when contact mode later changes   |

### 7.6 Reports (`DM-RPT`)

| Attribute                                       | Type        | Constraints / notes                                      |
| :---------------------------------------------- | :---------- | :------------------------------------------------------- |
| `report_id`                                     | UUID        | PK                                                       |
| `reporter_id`                                   | UUID        | FK → `Users`                                             |
| `target_type` / `target_id`                     | enum / UUID | `USER`, `LISTING`, `INQUIRY`, `PROFILE`                  |
| `reason_code`, `note`                           | enum, text  |                                                          |
| `priority`                                      | enum        | `P1`, `P2`                                               |
| `status`                                        | enum        | `OPEN`, `IN_REVIEW`, `ACTIONED`, `DISMISSED`, `APPEALED` |
| `assigned_admin_id`                             | UUID        | FK → `Users`                                             |
| `action_taken`, `resolution_note`               | enum, text  |                                                          |
| `opened_at`, `first_response_at`, `resolved_at` | timestamp   | For SLA metrics                                          |

### 7.7 AuditLogs (`DM-AUD`)

Storage: append-only; DB role has `INSERT` and `SELECT` only.

| Attribute                                | Type         | Constraints / notes            |
| :--------------------------------------- | :----------- | :----------------------------- |
| `audit_id`                               | bigint       | PK, monotonic                  |
| `occurred_at`                            | timestamp    | UTC                            |
| `actor_id`, `on_behalf_of_id`            | UUID         | FK → `Users`; second nullable  |
| `actor_role`, `action`                   | enum, string |                                |
| `target_type`, `target_id`               | enum, UUID   |                                |
| `before_hash`, `after_hash`              | string       | SHA-256 of state               |
| `prev_entry_hash`, `entry_hash`          | string       | Hash chain for tamper evidence |
| `ip_address`, `request_id`, `user_agent` | string       |                                |

### 7.8 Supporting Entities

| Entity           | Key attributes                                                                     | Purpose                   |
| :--------------- | :--------------------------------------------------------------------------------- | :------------------------ |
| `Categories`     | `category_id`, `type` (`PRODUCT` / `SERVICE`), `name_en`, `name_hi`, `active`      | Admin-extensible taxonomy |
| `MediaAssets`    | `media_id`, `owner_id`, `kind`, `object_key`, `alt_text`, `status`                 | Images; moderation state  |
| `ConsentRecords` | `consent_id`, `user_id`, `purpose`, `notice_version`, `granted_at`, `withdrawn_at` | DPDP evidence             |
| `Notifications`  | `notification_id`, `user_id`, `event`, `channel`, `status`, `sent_at`              | Delivery tracking         |
| `SellerBlocks`   | `seller_id`, `buyer_id`, `created_at`                                              | Seller blocks Buyer       |
| `DataRequests`   | `request_id`, `user_id`, `type` (`ACCESS`, `CORRECT`, `ERASE`), `status`, `due_at` | DPDP rights tracking      |

### 7.9 Relationships

| Relationship                                   | Cardinality           | Rule                               |
| :--------------------------------------------- | :-------------------- | :--------------------------------- |
| `Users` — `SellerProfiles`                     | `1 : 0..1`            | Only role `SELLER` has a profile   |
| `SellerProfiles` — `UDIDVerifications`         | `1 : N`               | Latest by `attempt_no` is current  |
| `SellerProfiles` — `Listings`                  | `1 : N`               | ≤ 100 `ACTIVE`                     |
| `Categories` — `Listings`                      | `1 : N`               | Category type matches listing type |
| `Users (Buyer)` — `Inquiries`                  | `1 : N`               | Rate limits per `FR-INQ-08`        |
| `SellerProfiles` — `Inquiries`                 | `1 : N`               |                                    |
| `Listings` — `Inquiries`                       | `1 : N`               | Optional                           |
| `Users` — `Reports` (as reporter)              | `1 : N`               |                                    |
| `Reports` — `Inquiries` / `Listings` / `Users` | `N : 1` (polymorphic) | By `target_type`                   |
| `Users` — `AuditLogs`                          | `1 : N`               | Actor and on-behalf-of             |
| `Users` — `ConsentRecords`                     | `1 : N`               |                                    |

---

## 8. Edge Cases and Risk Mitigation Matrix

Severity = Likelihood (1–5) × Impact (1–5): ≥ 15 High, 8–14 Medium, ≤ 7 Low.

| ID        | Scenario                                                                         | L   | I   | Score | Mitigation (requirement)                                                                                                                                                                                                                                     | Residual action                                                                                                                                                            |
| :-------- | :------------------------------------------------------------------------------- | :-- | :-- | :---- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RK-01** | Blurry, cropped or low-resolution UDID upload                                    | 4   | 2   | 8     | Automated pre-check rejects with a specific reason (`FR-UDID-02`); Admin can reject with reason code `ILLEGIBLE` and the Seller re-submits (`FR-UDID-08`).                                                                                                   | Track rejection rate by reason; improve upload guidance monthly.                                                                                                           |
| **RK-02** | Forged, edited or borrowed UDID / certificate                                    | 3   | 5   | 15    | Duplicate-hash check (`FR-UDID-03`); manual cross-check against UDID portal; metadata and tamper-evidence checks on files; second reviewer for flagged cases; Report reason "Fake disability claim" (`FR-MOD-01`); immediate suspend on proof (`FR-MOD-03`). | Quarterly fraud review; plan v2 API integration with UDID portal.                                                                                                          |
| **RK-03** | Same UDID submitted by two accounts                                              | 2   | 4   | 8     | Reject and queue both for review (`FR-UDID-03`).                                                                                                                                                                                                             | Reviewer decides rightful holder.                                                                                                                                          |
| **RK-04** | Temporary UDID expires while a Seller has live listings and open inquiries       | 4   | 3   | 12    | T-30/T-7/T-1 reminders; automatic `UDID Expired` state; listings hidden within 15 min, data retained (`FR-UDID-10`, `-11`); open inquiries expire per `FR-MOD-04` rules with Buyer notice.                                                                   | Alert Seller on every channel; offer renewal checklist.                                                                                                                    |
| **RK-05** | Seller renews late, loses ranking or Buyers                                      | 3   | 2   | 6     | Restore prior listing state on Approve; no data loss.                                                                                                                                                                                                        | None.                                                                                                                                                                      |
| **RK-06** | Buyer spam: bulk, repetitive or promotional inquiries                            | 4   | 3   | 12    | Rate limits and new-account caps (`FR-INQ-08`); content screening (`FR-INQ-09`); Seller block (`FR-INQ-10`); auto-suspend after 3 reports (`FR-INQ-11`).                                                                                                     | Weekly spam-rate metric; target ≤ 2% of inquiries reported.                                                                                                                |
| **RK-07** | Buyer harassment or abusive messages toward Seller                               | 3   | 5   | 15    | Abuse lexicon (English, Hindi); P1 report priority with 24 h SLA; instant Seller block; Admin suspend; contact reveal only on Seller's explicit accept (`FR-PRIV-06`).                                                                                       | Escalation path to law enforcement for threats; legal review of retention.                                                                                                 |
| **RK-08** | Buyer misuses revealed contact (stalking, unsolicited calls)                     | 2   | 5   | 10    | Contact reveal is audited (`FR-PRIV-10`); Seller may report and revoke future reveals; Admin may suspend Buyer and share logs with authorities on lawful request.                                                                                            | Publish acceptable-use policy; Seller guidance on safe communication.                                                                                                      |
| **RK-09** | Scraping of contact data and profiles                                            | 3   | 4   | 12    | Gating, rate limits, reveal cap of 30/day, bot detection, no contacts in HTML (`FR-PRIV-09`, `-11`; `NFR-SEC-10`).                                                                                                                                           | Monitor reveal anomalies; honeypot alerts.                                                                                                                                 |
| **RK-10** | Seller does not respond to a gated inquiry                                       | 4   | 3   | 12    | Reminders on day 2 and 5; `Expired` at day 7 with Buyer notice and one re-submit (`FR-INQ-07`); Admin dashboard shows acceptance rate; Seller "response rate" shown only to the Seller and Admin.                                                            | Seller nudges; for repeated non-response (≥ 5 expiries in 30 days), in-app tip and optional switch to `PUBLIC_TO_LOGGED_IN`.                                               |
| **RK-11** | Seller is unable to operate the app (access barrier, low digital literacy)       | 3   | 4   | 12    | Guardian/Caregiver/NGO assisted mode with consent record (`FR-ONB-05`); accessible UX (`NFR-ACC`); Hindi support; NGO onboarding camps.                                                                                                                      | Train NGO partners; collect accessibility feedback quarterly.                                                                                                              |
| **RK-12** | Guardian acts against Seller's wishes or misuses account                         | 2   | 4   | 8     | `actor` vs `on_behalf_of` audit; UDID number locked from manager edits; Seller may revoke manager at any time with verification; Admin review on complaint.                                                                                                  | Annual consent re-confirmation.                                                                                                                                            |
| **RK-13** | Offline transaction dispute (non-delivery, quality, non-payment, price mismatch) | 4   | 3   | 12    | Disclaimer on every price, listing and inquiry confirmation (`FR-BND-03`, `FR-CAT-10`); acceptance of Terms states platform is not a party to the sale; no escrow or payment handling; "Report a problem" captures Buyer or Seller complaints.               | Platform may warn, suspend or remove users with repeated verified complaints, but SHALL NOT mediate refunds or award damages; provide a plain-language safe-dealing guide. |
| **RK-14** | Seller or Buyer claims the platform guaranteed quality or food safety            | 3   | 3   | 9     | FSSAI shown as "seller-declared", never "verified" (`FR-CAT-05`); "Verified" badge text limited to "Disability status verified".                                                                                                                             | Legal wording review before launch.                                                                                                                                        |
| **RK-15** | Food product safety incident                                                     | 2   | 5   | 10    | Report channel with P1 priority; Admin hides listing immediately (`FR-MOD-03`); cooperate with FSSAI on lawful request.                                                                                                                                      | Maintain FSSAI contact protocol.                                                                                                                                           |
| **RK-16** | UDID document leak or unauthorized Admin access                                  | 2   | 5   | 10    | Encryption, private bucket, signed 5-min URLs, watermarking, role limits, audit of every view (`NFR-SEC-02`, `-03`, `-14`).                                                                                                                                  | Quarterly access review; breach drill.                                                                                                                                     |
| **RK-17** | Privacy harm: disability status inferable from public profile                    | 3   | 4   | 12    | Disability type and UDID never public; only "Verified" badge shown; seller controls profile content.                                                                                                                                                         | Privacy impact assessment before launch.                                                                                                                                   |
| **RK-18** | Admin verification backlog delays Seller onboarding                              | 3   | 3   | 9     | SLA of 3 working days, overdue flags, escalation (`FR-UDID-12`); dashboard turnaround metric.                                                                                                                                                                | Staff-to-queue ratio rule: ≥ 1 reviewer per 150 weekly submissions.                                                                                                        |
| **RK-19** | Inappropriate or infringing portfolio content                                    | 3   | 3   | 9     | Automated screening, Report flow, takedown within IT Rules timelines (`FR-PROF-07`, `FR-MOD`).                                                                                                                                                               | Designated grievance officer.                                                                                                                                              |
| **RK-20** | Embedded media removed or turns malicious                                        | 2   | 3   | 6     | Allow-list, sandboxed iframes, weekly link checker (`IF-MED-02`, `-03`, `-05`).                                                                                                                                                                              | None.                                                                                                                                                                      |
| **RK-21** | Low Seller supply or Buyer demand (cold start)                                   | 4   | 4   | 16    | Outside software scope: NGO and corporate CSR partnerships; seeded categories.                                                                                                                                                                               | Business owner tracks the funnel in Admin analytics.                                                                                                                       |
| **RK-22** | Accessibility regressions in releases                                            | 3   | 4   | 12    | axe-core in CI; manual audit per release; users with disabilities in beta panel (`NFR-ACC-01`, `-10`).                                                                                                                                                       | Release blocked on any WCAG A/AA failure.                                                                                                                                  |
| **RK-23** | Language or transliteration errors in Hindi                                      | 3   | 2   | 6     | Native-speaker review; pseudo-localization tests (`NFR-ACC-06`).                                                                                                                                                                                             | Add reviewer for each new language.                                                                                                                                        |
| **RK-24** | DPDP non-compliance (consent, erasure, minors)                                   | 2   | 5   | 10    | Consent ledger, `DataRequests` SLAs, 30-day erasure (`NFR-SEC-06`, `-07`, `-08`). Sellers under 18 SHALL require verifiable guardian consent and a Guardian-managed account.                                                                                 | Annual DPDP audit by external counsel.                                                                                                                                     |

### 8.1 Platform Disclaimer (to be shown in Terms, listing pages and inquiry confirmations)

> The platform is an introduction and discovery service. It is not a party to any sale or service agreement. It does not process payments, hold funds, guarantee quality, delivery, or food safety, and does not mediate financial disputes. Buyers and Sellers transact entirely offline and at their own risk.

### 8.2 Open Questions for the Product Owner

- Are minor Sellers (under 18) permitted at launch, and with which consent flow? _(Addressed by `AM-03`)_
- Is a government UDID-portal API available for automated verification in v2? _(Addressed by `AM-02`)_
- Is a Buyer GSTIN check mandatory for Corporate Buyers, or optional as specified? _(Tracked in `OQ-03`)_
- Which Admin team size is funded for launch (drives `RK-18` staffing)? _(Tracked in `OQ-04`)_
- Are mobile apps native or a PWA in v1? _(Addressed by `AM-01`)_
