# Build Plan: Phases, Prompts and Tests

Divyang Talent and Enterprise Marketplace Platform · derived from the SRS v1.0 · Dec 9, 2026 · @Aniruddha Seth

## 1. How to Use This Plan

The project is split into 9 phases (0 to 8). Each phase has one build prompt for Claude Code or Claude, plus a test checklist that you run before moving on. Never start phase N+1 until phase N passes its checklist.

### 1.1 The Loop for Every Phase

1. Open a new session. Paste the master context prompt (section 2).
2. Paste that phase's prompt. Let Claude build, run its own tests and report.
3. Run your test checklist on a running build (not on Claude's report).
4. Log every failure as a bug. Paste the failures back with the phase ID; Claude fixes them.
5. When every P0 test passes, tag the repo (`phase-N-pass`) and move on.

### 1.2 Assumed Technology Stack

The SRS fixes no stack, so these defaults are my assumptions. Tell me if you prefer another and I will adjust every prompt.

| Layer | Choice | Why |
| --- | --- | --- |
| Web + API | Next.js (App Router) + TypeScript | One codebase for responsive web, server rendering and API routes |
| Database | PostgreSQL 16 + Prisma ORM | Relational model in SRS section 7; built-in full-text search for v1 |
| Object storage | S3-compatible, India region, two private buckets plus one public-via-CDN | Separates UDID documents from public media (SA-02) |
| Auth | Own implementation: OTP + password, JWT access + rotating refresh | Needed for dual-track roles and Admin MFA |
| Notifications | Email provider + DLT-registered SMS provider, via a job queue | IF-NOT-03, IF-NOT-04 |
| i18n | next-intl, English + Hindi | NFR-ACC-06 |
| Testing | Vitest, Playwright, axe-core, k6 | Unit, end-to-end, accessibility, load |
| Mobile | Installable PWA in phases 0 to 7; native apps (React Native) only if you decide in phase 8 | Keeps v1 to one codebase |

### 1.3 Phase List

| Phase | Name | SRS scope | Your test effort |
| --- | --- | --- | --- |
| 0 | Foundation | NFR-ACC-06, NFR-MNT-01, IF-UI | 1 hour |
| 1 | Authentication, RBAC, onboarding | FR-AUTH, FR-ONB, NFR-SEC-06 | 3 hours |
| 2 | UDID verification and Admin approval | FR-UDID, state machine 3.2 | 4 hours |
| 3 | Seller profile and portfolio | FR-PROF, IF-MED | 3 hours |
| 4 | Catalogue and privacy engine | FR-CAT, FR-PRIV | 4 hours |
| 5 | Search and discovery | FR-SRCH | 2 hours |
| 6 | Inquiries, notifications, anti-spam | FR-INQ, IF-NOT, state machine 3.3 | 4 hours |
| 7 | Moderation, audit, analytics | FR-MOD, FR-ADM, FR-AUD | 3 hours |
| 8 | Hardening and launch | NFR-ACC, NFR-SEC, NFR-PERF, NFR-REL | 6 hours |

Effort figures are my estimates for a solo tester.

## 2. Master Context Prompt

Export the SRS to Markdown and commit it to the repo as `docs/SRS.md` before phase 0. Paste the block below at the start of every session so Claude never loses the rules that matter.

```text
You are the lead engineer building the Divyang Talent and Enterprise Marketplace Platform, an Indian web and PWA platform where verified differently abled people (Divyangjan) showcase products and services and receive structured inquiries from individual and corporate buyers.

SOURCE OF TRUTH
- docs/SRS.md is the only requirements source. Every task you do must cite the requirement IDs it satisfies (for example FR-UDID-06). If a requirement is ambiguous or conflicts with another, stop and ask me; do not guess.
- Do not add features that are not in the SRS. Suggest them at the end instead.

NON-NEGOTIABLE RULES
1. NON-TRANSACTIONAL: no payment gateway, checkout, cart, order, invoice, escrow or logistics code or tables, ever (FR-BND-01 to FR-BND-04).
2. ACCESSIBILITY FIRST: every screen meets WCAG 2.1 AA: semantic HTML, labelled controls, visible focus, full keyboard use, contrast 4.5:1, no colour-only meaning, alt text, 44px touch targets, reduced motion. Run axe-core in tests; zero serious or critical violations.
3. SECURITY: authorization is checked server-side on every endpoint against the RBAC matrix (SRS 4.0). UDID numbers and documents are encrypted, never returned to Buyers or Guests, never logged. Contact details of gated sellers must not appear in any API response, HTML, cache or search index before acceptance. Validate all input on the server. Use parameterised queries only.
4. PRIVACY (DPDP Act 2023): collect only what the SRS lists; log consent; never put personal data in logs, analytics or error messages.
5. AUDIT: every state change, moderation action, document view and contact reveal writes an append-only audit entry (FR-AUD-01).
6. i18n: no hard-coded UI strings; every string goes through the English and Hindi message files.
7. State machines in SRS 3.2 and 3.3 are enforced in code; an illegal transition returns HTTP 409.

STACK
Next.js (App Router) + TypeScript strict, PostgreSQL 16 + Prisma, S3-compatible storage (India region), next-intl, Vitest, Playwright, axe-core. Use the existing project conventions once they exist.

HOW TO WORK ON EACH TASK
1. Read the relevant SRS sections and the current code. Write a short plan (files to add or change, migrations, endpoints, screens). Wait for my go-ahead only if the plan changes the data model or the stack.
2. Implement in small commits with clear messages that cite requirement IDs.
3. Write automated tests for every acceptance criterion: unit, API and end-to-end. Run the whole suite and fix failures before reporting.
4. Seed realistic test data with a script (npm run seed) so I can test by hand.
5. Finish with a report: (a) a table of requirement ID, status (done, partial, not done), test name; (b) how to run the app and log in as each role with the seeded accounts; (c) known gaps; (d) any assumption you made.

Style: concise, no filler. Plain-language error messages that tell the user what to do next.
```

- Keep this block in `docs/CLAUDE.md` too, so Claude Code loads it automatically each session.

## 3. Roadmap

&#91;embedded content: roadmap · 9 phases in sequence, gated by your tests\]

The phases run strictly in order because each relies on the one before: seller states (2) gate profiles (3), which gate listings (4), search (5) and inquiries (6). Phases 0 to 7 are built, tested and tagged one at a time; phase 8 is split into three prompts.

## Phase 0: Foundation

**Goal:** a running, empty, accessible shell with database, CI, theming and Hindi/English switching, so every later phase builds on one set of conventions. **Depends on:** nothing. **SRS:** NFR-ACC-06, NFR-ACC-03, NFR-MNT-01, IF-UI-01 to IF-UI-10, SA-01.

### Prompt P0

```text
TASK: Phase 0, Foundation. Satisfy NFR-ACC-06, NFR-MNT-01, IF-UI-01..10, SA-01.

Build:
1. Repository: Next.js App Router + TypeScript strict, ESLint, Prettier, Husky pre-commit (lint + typecheck). Folders: app/, components/, lib/, prisma/, messages/, tests/, docs/. Put docs/SRS.md and docs/CLAUDE.md in place.
2. Environment: .env.example with every variable; a typed env loader that fails fast on missing values. Docker Compose for local PostgreSQL and an S3-compatible store (MinIO) with three buckets: udid-private, media-private-originals, media-public.
3. Prisma schema skeleton with the Users table only (SRS 7.1) and a first migration. npm run seed creates one Admin, one Buyer and one Seller with known passwords.
4. Design tokens: colours that pass 4.5:1 body and 3:1 UI contrast in a normal theme AND a high-contrast theme (7:1 body), spacing, type scale (base 16px, user-selectable Normal / Large / Extra Large), 44px minimum targets, focus ring of 3px with 3:1 contrast. Respect prefers-reduced-motion.
5. Layout shell: skip-to-content link, header with language switch (English / Hindi), theme toggle, text-size control, main landmark, footer with Accessibility Statement, Terms, Privacy and Grievance Officer placeholders. Persist preferences per visitor.
6. i18n with next-intl: messages/en.json and messages/hi.json; a lint script that fails if a literal UI string is found in a component. Set lang on the html element and on mixed-language text.
7. A home page and a health endpoint (GET /api/health returns db and storage status).
8. CI (GitHub Actions): install, lint, typecheck, unit tests, build, Playwright smoke test, axe-core scan of the home page. Fail on any serious or critical axe violation.
9. Add the footer disclaimer text from SRS 8.1 and the FR-BND-03 sentence as a reusable component.

Tests to write: language switch persists; theme and text size persist; keyboard-only tour of the shell reaches every control in logical order; axe passes on the home page in both themes and both languages; 320px width has no horizontal scroll at 400% zoom.

Finish with the standard report.
```

### Your Tests: Phase 0

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T0-01 | Run `docker compose up`, `npm run dev`, open `/api/health` | Returns OK for database and storage | P0 |
| T0-02 | Press Tab from page load, without a mouse | First stop is "Skip to content"; every control gets a visible focus ring; order matches reading order | P0 |
| T0-03 | Switch language to Hindi; reload | Whole shell is in Hindi, choice is remembered, no English leftovers | P0 |
| T0-04 | Turn on high-contrast and Extra Large text | Layout stays usable; nothing is cut off or overlaps | P0 |
| T0-05 | Turn on a screen reader (NVDA, TalkBack or VoiceOver); open the home page | Landmarks announced (banner, main, footer); controls have names | P0 |
| T0-06 | Open the site at 320 px width; zoom to 400% | No sideways scrolling | P1 |
| T0-07 | Run `npm test` and check the CI run on GitHub | All green; axe step present | P0 |
| T0-08 | Run `npm run seed`, then check the database | Admin, Buyer, Seller rows exist; no plain-text passwords | P0 |

**Exit gate:** T0-01, 02, 03, 04, 05, 07, 08 pass. Tag `phase-0-pass`.

## Phase 1: Authentication, RBAC and Onboarding

**Goal:** Buyers and Sellers can register on separate tracks, log in, and every endpoint enforces the RBAC matrix. Sellers stop at `Draft` (UDID comes in phase 2). **Depends on:** phase 0. **SRS:** FR-AUTH-01..09, FR-ONB-01..06, NFR-SEC-06, FR-AUD-01 (auth events), RBAC matrix 4.0.

### Prompt P1

```text
TASK: Phase 1, Authentication, RBAC and Onboarding. Satisfy FR-AUTH-01..09, FR-ONB-01..06, NFR-SEC-06 and the auth part of FR-AUD-01.

Data: extend Prisma per SRS 7.1 (Users), 7.2 (SellerProfiles, only fields needed for Draft + managed_by fields), 7.7 (AuditLogs, append-only: the DB role used by the app has INSERT and SELECT only, hash-chained entries), and ConsentRecords from 7.8. Migrations must be reversible.

Auth:
- Mobile + OTP and email + password. OTP: 6 digits, 5 min expiry, 5 attempts then 15 min lockout. Passwords: at least 10 chars, one letter, one digit, Argon2id. Reset link: single use, 30 min.
- Access token 15 min, rotating refresh token 30 days, revocation effective within 60 s (suspended users).
- Admin accounts require TOTP MFA; no Admin session without it.
- Rate limits: 10 failed logins per account per hour, 30 per IP per hour, HTTP 429 with Retry-After.
- Duplicate mobile or email returns a generic message that does not reveal whether an account exists.
- Accessible CAPTCHA alternative (no image-only or audio-only challenge); keep it behind an interface so a provider can be swapped.
- SMS and email sending go through a provider interface. In development, a console/file adapter prints OTPs and links; add a dev-only inbox page at /dev/outbox that is disabled in production.

RBAC: build one authorization module (role, resource, action, ownership) driven by the matrix in SRS 4.0, used by every API route and by server components. Generate a test that iterates every cell of the matrix and asserts allowed or HTTP 403 plus an audit entry. Guests, Buyers, Sellers (all states) and Admin are covered.

Onboarding:
- Two entry points: /join/seller and /join/buyer, each with own copy and consent text. Role is immutable after creation.
- Buyer: name, verified mobile or email, Individual or Corporate (organisation name required for Corporate, GSTIN optional), city and state. Usable in at most 3 steps.
- Seller: identity step only (name, date of birth, optional gender, city, state, mobile, email) saved as Draft after each step; resume later. Optional Managed-with-Guardian/Caregiver/NGO block with manager name, relationship, mobile and consent declaration; the manager signs in with own OTP and acts on behalf of the seller, audit entries record actor and on_behalf_of.
- DPDP consent: purpose-specific, unbundled checkboxes (account, verification processing, notifications), notice version stored; withdrawal page in Settings reachable in 2 clicks.
- Logged-out and wrong-role access redirects with a plain-language message.
- All forms: visible labels, errors linked with aria-describedby, error summary focused on failed submit, session-timeout warning 2 minutes before expiry with an extend button, draft autosave every 30 s.

Audit: write entries for login success and failure, logout, password reset, role or status change, consent change.

Tests: unit tests for OTP and password rules, token rotation and revocation; API tests for the full RBAC matrix; Playwright for both onboarding tracks in English and Hindi, keyboard only; axe on every new page.

Finish with the standard report, including the seeded login for each role and how to read the dev outbox.
```

### Your Tests: Phase 1

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T1-01 | Register a Buyer (Individual) with mobile OTP using `/dev/outbox` | Account created in 3 steps or fewer; lands on a logged-in home | P0 |
| T1-02 | Register a Corporate Buyer without organisation name | Blocked with a clear message linked to the field | P0 |
| T1-03 | Register a Seller; stop after step 2; close the browser; log in again | Resumes at the saved step; status is `Draft` | P0 |
| T1-04 | Enter a wrong OTP 5 times | Locked for 15 minutes with a readable message | P0 |
| T1-05 | Register again with the same mobile | Generic message; does not say "already registered" | P0 |
| T1-06 | Fail login 10 times for one account | HTTP 429 and Retry-After; message shows when to retry | P0 |
| T1-07 | Log in as Admin | MFA is demanded; no way to skip | P0 |
| T1-08 | While logged in as Buyer, open `/admin` and a Seller-only URL | Denied with a friendly page; a 403 entry appears in the audit log table | P0 |
| T1-09 | Reuse a password-reset link | Rejected; audit entry written | P0 |
| T1-10 | Withdraw one consent in Settings | Done within 2 clicks; consent record has a withdrawn timestamp | P0 |
| T1-11 | Enable Managed-by-Guardian for a Seller; log in as the manager | Manager can edit; audit shows actor and on\_behalf\_of; cannot change the UDID number field | P1 |
| T1-12 | Complete both onboarding tracks with only the keyboard, then with a screen reader, in Hindi | Every step operable and announced; errors read out | P0 |
| T1-13 | Idle for the timeout period | Warning appears 2 minutes earlier with an Extend button; draft is not lost | P1 |
| T1-14 | Try to update or delete an audit row directly in the database with the app's DB user | Refused | P0 |

**Exit gate:** all P0 pass, plus the automated RBAC matrix test is green. Tag `phase-1-pass`.

## Phase 2: UDID Verification and Admin Approval

**Goal:** a Seller uploads a UDID or certificate, an Admin reviews it safely, and the seller state machine (SRS 3.2) runs end to end, including expiry. **Depends on:** phase 1. **SRS:** FR-UDID-01..13, FR-ADM-04 (reviewer role), FR-AUD-01 (document views), NFR-SEC-02..04, NFR-SEC-12, NFR-SEC-14, state machine 3.2.

### Prompt P2

```text
TASK: Phase 2, UDID verification and Admin approval. Satisfy FR-UDID-01..13, the Reviewer role of FR-ADM-04, NFR-SEC-02/03/04/12/14 and the seller state machine in SRS 3.2.

Data: add UDIDVerifications (SRS 7.3). UDID number stored encrypted (field-level, envelope encryption with a key interface; local dev key allowed) plus a deterministic hash for duplicate detection. Documents go to the udid-private bucket, per-object encryption, random object keys, never a public URL.

Seller flow:
- After identity (phase 1), a UDID step: file (PDF, JPG, PNG, max 5 MB), UDID number (18 characters, or certificate-only with certificate number), validity Permanent or Temporary with expiry date later than today, document type.
- On upload run pre-checks: magic-byte type check, malware scan (interface + ClamAV adapter, stub in dev), minimum resolution and blur score. A failed check gives a specific, readable reason and keeps the rest of the form.
- Reject a UDID hash already linked to another non-removed account with a generic message and auto-queue a duplicate flag for Admin.
- Submit moves Draft to Pending Verification; notify the Seller in-app and by email/SMS (use the provider interface). Show status and the 3-working-day target.
- Rejected sellers see the reason, fix and re-submit (max 5 per 30 days), each as a new linked verification record with history kept.
- UDID numbers are shown masked (first 4, last 2) everywhere except the Admin review screen. Buyers and Guests never receive any UDID field in any API response (test this).

Admin flow:
- Reviewer role and Super Admin role. Queue sorted oldest first, filters by state, flag and reviewer, Overdue badge after 3 working days and escalation after 5. Page loads in 2 s at p95 with 1,000 items.
- Review screen shows the document via a signed URL valid 5 minutes in a watermarked viewer (reviewer ID, timestamp). Each view and each URL issuance writes an audit entry. An expired URL returns 403.
- Decision: Approve, or Reject with mandatory reason code and a note of at least 20 characters. Decisions are immutable.
- Approve sets the Verified badge (text alternative: Verified by platform staff). Pending state change to Approved takes effect within 60 s.

State machine: implement a single transition function with a table of allowed transitions from SRS 3.2 (Draft, Pending Verification, Approved, Rejected, Suspended, UDID Expired). Any other transition returns HTTP 409 and an audit entry. Unit-test every allowed and every forbidden pair.

Expiry job: a scheduler (every 15 min) moves Temporary UDIDs past valid_until from Approved to UDID Expired, hides the profile and listings from public access within 15 min, sends reminders at T-30, T-7, T-1 days and at expiry. Renewal submits a new verification; on Approve the prior state is restored. Provide a CLI command to fast-forward time for testing: npm run jobs:expiry -- --as-of 2027-01-01.

Security: Admin routes need MFA session. Reviewers cannot download the original; the viewer discourages saving but do not claim it prevents screenshots.

Tests: state machine table tests; duplicate-hash; signed-URL expiry; masked output; API test that scans all Buyer-visible responses for UDID fields; expiry job with fast-forward; Playwright for submit, reject, resubmit, approve in English and Hindi; axe on all new pages.

Seed: one seller per state, one with a Temporary UDID expiring in 6 days.

Finish with the standard report.
```

### Your Tests: Phase 2

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T2-01 | As Seller, submit a valid JPG with a Permanent UDID | Status becomes Pending Verification; notification in outbox | P0 |
| T2-02 | Upload a 6 MB file; upload a renamed .exe as .pdf; upload a blurred photo | Each refused with its own specific message; form data kept | P0 |
| T2-03 | Use a Temporary UDID with yesterday's date | Blocked with message | P0 |
| T2-04 | Register a second Seller with the same UDID number | Generic "cannot be used"; Admin queue shows a duplicate flag | P0 |
| T2-05 | As Reviewer, open the queue with 5+ items | Oldest first; filters work; Overdue badge appears on a seeded old item | P0 |
| T2-06 | Open a document; copy the URL; wait 6 minutes; open the copy | 403; both events appear in the audit table | P0 |
| T2-07 | Reject with an empty reason; then with 10 characters | Blocked both times; accepted at 20 characters | P0 |
| T2-08 | As the rejected Seller, read the reason, fix and re-submit; repeat to 6 times in 30 days | 6th is refused; full history is preserved in the database | P0 |
| T2-09 | Approve a Seller | Verified badge shows within 60 s; screen reader announces "Verified by platform staff" | P0 |
| T2-10 | As Buyer, call every seller-related API you can find; search the JSON for udid | No UDID field anywhere | P0 |
| T2-11 | Try changing a state through the API by hand (Draft to Approved) | HTTP 409 and an audit entry | P0 |
| T2-12 | Run `npm run jobs:expiry` with a date after the seeded Temporary expiry | Seller becomes UDID Expired; profile gone from public view; reminders sent earlier at T-30, T-7, T-1 when simulated | P0 |
| T2-13 | Renew and approve the expired Seller | Prior state restored; no data lost | P0 |
| T2-14 | Check the database and storage console | UDID number is not readable; bucket objects have random keys; no public URL works | P0 |
| T2-15 | Complete the seller UDID step with keyboard only and a screen reader | Operable; upload progress and errors are announced | P0 |

**Exit gate:** all P0 pass. Tag `phase-2-pass`.

## Phase 3: Seller Profile and Portfolio

**Goal:** an approved Seller builds a LinkedIn-style public profile with gallery and audio/video links; Buyers can view it. **Depends on:** phase 2. **SRS:** FR-PROF-01..09, IF-MED-01..07, IF-UI-12, FR-PRIV-05/11 (contact fields only, no listings yet).

### Prompt P3

```text
TASK: Phase 3, Seller profile and portfolio. Satisfy FR-PROF-01..09 and IF-MED-01..07.

Data: complete SellerProfiles (SRS 7.2) and add MediaAssets (7.8). Contact fields (phone, email, WhatsApp) are encrypted; contact_visibility defaults to GATED. Listings do not exist yet.

Seller editor (accessible, autosaves every 30 s):
- Cover banner, profile photo, display name, headline (max 120), up to 5 specialization tags, About (max 2,000), city and state, years of experience (0..70), availability (Available, Limited, Not Taking Orders; always shown as text plus an icon, never colour alone).
- Gallery: up to 30 images (JPG, PNG, WebP, max 10 MB). Alt text is REQUIRED per image; block publishing without it and offer an editable suggestion. Gallery reorder works by drag AND by up/down buttons (SC 2.5.1). Strip EXIF GPS on upload. Re-encode to WebP/AVIF with responsive srcset; derivatives at most 200 KB at 800 px.
- Audio/video links: up to 10, only YouTube, Vimeo, SoundCloud, Instagram. Validate via oEmbed (stub in dev), reject others with a reason. Embeds use privacy-enhanced mode, sandboxed iframe, lazy loading, click to play, never autoplay. Each item needs a title; a missing transcript or caption link shows a warning, not a block. CSP allows only allow-listed frame origins.
- Contact details and the Contact visibility toggle (Public to logged-in Buyers, or Gated). Default Gated. Include the Seller-facing note on what each option does.
- Optional public "Managed by" disclosure, default off (FR-PROF-09).
- Slug (/s/<slug>), editable once per 30 days; old slug 301-redirects for 90 days.

Visibility: the profile is public only when state is Approved and the profile has at least 3 portfolio items (listings will count later). Any other state returns HTTP 404 to non-owners and non-Admins. Guests see a limited card (headline, city, first image) and are prompted to log in; logged-in Buyers see the full profile. Contact fields: never in HTML or API for Guests; for Buyers only when mode is Public to logged-in; for Gated, never until phase 6. Render contact via an authenticated API call, mark pages noindex for contact endpoints, no structured-data markup of phone or email.

Edit screening: an automated screen interface (text rules + image moderation adapter, stub in dev). Flagged edits to name, photo, cover, bio keep the old version live and go to a moderation queue table (UI comes in phase 7).

Broken-embed checker: a weekly job that marks unreachable links as Media unavailable and notifies the Seller.

Tests: alt-text enforcement; allow-list; EXIF removal check on a GPS-tagged sample; profile 404 for each non-Approved state; Guest vs Buyer response diff; crawl test that finds zero phone or email strings in public HTML; slug redirect; keyboard-only editor; axe on all pages; Lighthouse performance on the profile page (LCP 2.5 s on simulated 4G).

Seed: three approved sellers with full profiles in Hindi and English, one performer with video links.

Finish with the standard report.
```

### Your Tests: Phase 3

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T3-01 | Fill all profile fields as an Approved Seller; publish | Profile live at `/s/<slug>` | P0 |
| T3-02 | Upload an image without alt text; try to publish | Blocked; suggestion offered | P0 |
| T3-03 | Upload a phone photo that has GPS data; download the stored image and inspect | No GPS in EXIF | P0 |
| T3-04 | Add a YouTube link, then a random website link | YouTube accepted with click-to-play, no autoplay; other refused with reason | P0 |
| T3-05 | Add a video without transcript | Warning shown; not blocked | P1 |
| T3-06 | Reorder gallery by buttons only (no mouse drag) | Works; screen reader announces new position | P0 |
| T3-07 | Open the profile logged out; then as Buyer | Guest sees limited card plus login prompt; Buyer sees full profile | P0 |
| T3-08 | Set contact to Gated; view source and network tab as Buyer | No phone, email or WhatsApp anywhere | P0 |
| T3-09 | Set contact to Public to logged-in; view as Buyer and as Guest | Buyer sees it; Guest does not; page source of Guest has no contact strings | P0 |
| T3-10 | Open the profile of a Pending, Rejected and Expired Seller by URL | 404 for each (as non-owner) | P0 |
| T3-11 | Change slug; open the old one; try changing again the same day | Old redirects; second change refused | P1 |
| T3-12 | Turn on Managed-by disclosure | Shown publicly; default was off | P1 |
| T3-13 | Use the editor with screen reader and keyboard only, in Hindi | All fields reachable and labelled | P0 |
| T3-14 | Run Lighthouse on a profile page (mobile profile) | LCP 2.5 s or better; no accessibility errors | P1 |

**Exit gate:** all P0 pass. Tag `phase-3-pass`.

## Phase 4: Catalogue and Privacy Engine

**Goal:** Sellers manage product and service listings with correct price masking; the visibility engine decides what each viewer may see. **Depends on:** phase 3. **SRS:** FR-CAT-01..11, FR-PRIV-01..04, FR-PRIV-11, FR-BND-03.

### Prompt P4

```text
TASK: Phase 4, Catalogue and privacy engine. Satisfy FR-CAT-01..11 and FR-PRIV-01..04, FR-PRIV-11. (Gated contact reveal itself is completed in phase 6.)

Data: Categories and Listings (SRS 7.4, 7.8). Seed product categories (Chocolates, Gift Hampers, Paintings, Art and Craft, Decoration Items, Food Products) and service categories (Anchoring, Singing, Dancing) with Hindi names. Admin screen to add or rename categories without a deployment; a new category is searchable within 5 minutes.

Listings:
- Types Product and Service; states Draft, Active, Paused, Removed (soft delete, 30-day retention), Hidden by Admin. Only Approved Sellers can activate; max 100 Active per Seller.
- Common fields per FR-CAT-02: title (100), category, description (3,000), 1..10 images with required alt text, city and state, tags (10).
- Product fields: MOQ (optional, integer at least 1), lead time days (0..365), shipping scope (Local city, Within state, Pan-India, Pickup only), customization yes/no, corporate bulk available yes/no, bulk capacity per month. For Food Products an optional FSSAI number: exactly 14 digits, displayed as "Seller-declared FSSAI no." or "FSSAI number not provided"; NEVER show any verified claim.
- Service fields: at least one sample link (reuse the allow-listed embed component), travel radius km (0..5,000 or Online only), event types multi-select, availability window, group size, duration range.
- Edit, pause, resume, delete. A paused listing disappears from public views within 60 s. Material edits (title, category, price mode, images) go through the screening interface from phase 3.

Privacy engine (one module, one place):
- Price modes: PUBLIC_FIXED (one price in INR with unit), STARTING_FROM_RANGE (From X, or X to Y with X less than Y), MASKED (shows Price on Request). Default for a new listing is MASKED.
- For MASKED, the numeric price must never leave the server: not in API JSON, not in HTML, not in a search document. Build a DTO layer so the price field is physically absent, then test it.
- Every price display shows the FR-BND-03 disclaimer; every listing page shows it too and a screen reader reads it.
- Contact visibility modes from phase 3 plug into the same engine (a single function canSee(viewer, field, context)). Add unit tests that enumerate viewer type by field by mode.

Public pages: listing detail page /l/<id> and listing cards on the seller profile. Guests see a limited card; Buyers see full detail. A listing counts toward the profile visibility rule (FR-PROF-06).

Tests: every field validator; FSSAI format; price mode matrix; a response-scanning test proving no MASKED price anywhere; state transitions of listings; category addition appears in forms without redeploy; Playwright for create, edit, pause, delete in English and Hindi; axe on all new pages.

Seed: 6 products and 3 services across sellers, using all three price modes, one food product with FSSAI and one without.

Finish with the standard report.
```

### Your Tests: Phase 4

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T4-01 | As Seller, create a Product with all fields; publish | Appears on your profile and at `/l/<id>` | P0 |
| T4-02 | Create a Service with no sample link | Blocked with a clear message | P0 |
| T4-03 | Create a listing without choosing a price mode | Saved as Price on Request (masked) | P0 |
| T4-04 | Set Starting-from range with max below min | Rejected | P0 |
| T4-05 | Mask a price; as Buyer open page source and the network responses | The number appears nowhere | P0 |
| T4-06 | Food product: enter 13 digits, then 14 | 13 refused; 14 shown as "Seller-declared"; no "verified" wording anywhere | P0 |
| T4-07 | Pause a listing; refresh it as Guest and Buyer | Gone within 60 s; still editable by Seller | P0 |
| T4-08 | Delete a listing, then try to restore it from the database within 30 days | Soft deleted; restorable by admin script | P1 |
| T4-09 | Try to activate a listing as a Pending or Expired Seller | Refused with explanation | P0 |
| T4-10 | As Admin, add category "Candles" | Appears in Seller form without redeploy | P0 |
| T4-11 | Open any price or listing page | Disclaimer present and read by the screen reader | P0 |
| T4-12 | Create the 101st active listing | Refused with an actionable message | P2 |
| T4-13 | Run the full Hindi flow with keyboard only | All labels and errors in Hindi; operable | P0 |

**Exit gate:** all P0 pass. Tag `phase-4-pass`.

## Phase 5: Search, Discovery and Filtering

**Goal:** Buyers and Guests find sellers and listings quickly, in English and Hindi, and only ever see approved, active content. **Depends on:** phase 4. **SRS:** FR-SRCH-01..08, NFR-PERF-03, NFR-SEC-10 (search part).

### Prompt P5

```text
TASK: Phase 5, Search, discovery and filtering. Satisfy FR-SRCH-01..08, NFR-PERF-03.

Implementation: PostgreSQL full-text search plus trigram similarity (pg_trgm) in a derived search table or materialised view that is rebuilt from Listings and SellerProfiles. Keep it behind a SearchService interface so a dedicated engine can replace it later. The index must contain only public-safe fields: never contact details, never a MASKED price value, never UDID data.

Behaviour:
- Query over title, description, tags, seller name, headline in English and Hindi (Devanagari) with transliteration matching (the query gulab finds Devanagari gulab). Typo tolerance: edit distance 1 for terms of 5 or more characters.
- Filters (AND): category, city, state, Product or Service, corporate bulk available, price visibility mode, public price range, availability status. Price-range filter excludes MASKED listings by default and offers an include-masked checkbox. Filter state lives in the URL.
- Sort: Relevance (default), Newest, Nearest city (only if the visitor grants location; otherwise the option is disabled with an explanation), Recently active. Ties break by listing ID so order is stable.
- 20 results per page with real page links; focus moves to the results heading after a page change. Infinite scroll must not be the only mechanism.
- Only Active listings of Approved sellers appear. State changes (pause, suspend, expiry, hide) reflect in results within 60 s: use event-driven index updates plus a safety re-sync job.
- Guests get cards only (title, category, city, first image, headline) and a Log in to view profile prompt; no contact data. Buyers get full cards.
- Zero results: show suggestions (relaxed filters, nearby categories) and a link for Buyers to the general inquiry path (button disabled until phase 6, with note).
- Rate limits: 60 requests per minute per IP, 120 per authenticated user; HTTP 429 beyond that.
- Results page is server-rendered, works without JavaScript for basic search, and is fully keyboard and screen-reader operable (filters are a labelled form, result count announced in an aria-live region).

Performance: p95 under 400 ms and p99 under 1 s with 10,000 listings and 500 concurrent users; write a k6 script and a seed command that generates 10,000 listings.

Tests: relevance fixtures (English, Hindi, transliteration, typos); filter combinations; only-Active-and-Approved rule across all state changes; response scan for forbidden fields; rate limit; pagination and focus; axe; k6 report committed to docs/perf/.

Finish with the standard report, including k6 numbers.
```

### Your Tests: Phase 5

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T5-01 | Search "chocolate", then the Hindi word for chocolate | Both return the same sellers | P0 |
| T5-02 | Search a misspelt word such as "choclate" | Still finds results | P1 |
| T5-03 | Apply category + city + Product + bulk filters together | Result count matches a manual check on the seed data; URL reproduces the state when pasted | P0 |
| T5-04 | Filter by price range 100 to 500 | Masked listings excluded; ticking include-masked adds them | P0 |
| T5-05 | Pause a listing, suspend a Seller, expire a Seller; search each time | Each disappears within 60 s | P0 |
| T5-06 | Search as Guest; inspect JSON and HTML | Only card fields; no contact; no masked price | P0 |
| T5-07 | Page through results with keyboard only | Page links reachable; focus lands on the results heading | P0 |
| T5-08 | Use a screen reader on the filter form | Controls labelled; result count announced after filtering | P0 |
| T5-09 | Send 61 searches in a minute from one IP (script) | 429 on the 61st | P1 |
| T5-10 | Search with no results | Suggestions shown | P1 |
| T5-11 | Review the k6 report | p95 under 400 ms and p99 under 1 s at 500 users | P1 |
| T5-12 | Disable JavaScript; do a basic search | Works | P2 |

**Exit gate:** all P0 pass; P1 failures logged with a decision. Tag `phase-5-pass`.

## Phase 6: Inquiries, Contact Reveal and Notifications

**Goal:** Buyers send structured inquiries; Sellers accept, decline or report; gated contact is revealed only on accept; notifications and anti-spam work. **Depends on:** phase 5. **SRS:** FR-INQ-01..13, FR-PRIV-05..10, IF-NOT-01..05, state machine 3.3, RK-06, RK-08, RK-10.

### Prompt P6

```text
TASK: Phase 6, Inquiries, contact reveal and notifications. Satisfy FR-INQ-01..13, FR-PRIV-05..10, IF-NOT-01..05 and the state machine in SRS 3.3.

Data: Inquiries (SRS 7.5), SellerBlocks, Notifications (7.8). The Buyer contact snapshot is encrypted.

Buyer flow:
- Inquiry form on listing and profile pages (verified Buyers only): need type Individual or Corporate (Corporate adds organisation, designation, optional GSTIN), quantity for products or event date for services (date at least tomorrow; quantity below MOQ gives a warning, not a block), event or delivery city, optional budget in INR, message 30..1,000 characters, preferred contact channel, mandatory consent to share contact with the Seller.
- Content screening: reject messages with 2 or more external URLs, phone numbers or emails in the body, or abuse terms (English and Hindi lists in config). Tell the Buyer which rule failed.
- Anti-spam: 5 new inquiries per 24 h per Buyer, 2 per Seller per 7 days, 2 per 24 h for accounts under 24 h old. Breach shows when the next attempt is allowed. Limits are configurable.
- My Inquiries page: status, expiry countdown as text, and re-submit once after Expired.

Seller flow:
- Inquiry inbox with filters by state and need type, Corporate badge as text. Actions Accept, Decline (optional canned reason; 10-second undo), Report, Block Buyer. Each action is one confirmation step.
- Accept performs ONE database transaction: state to Accepted, reveal the Seller's selected channels to this Buyer only, give the Buyer's snapshot to the Seller, write audit entries (who saw what). If any part fails everything rolls back.
- Seller chooses which channels (phone, email, WhatsApp) are included in a reveal.
- If the Seller later switches contact mode from Public to Gated, previously accepted Buyers keep access for 90 days, then access is withdrawn by a job; show the Seller this rule before confirming.
- Seller page Who has seen my contact (last 12 months).

State machine from SRS 3.3, enforced in one transition function; illegal moves return 409. A scheduler (hourly) expires inquiries after 7 days, sends reminders at day 2 and day 5, and notifies the Buyer on expiry.
Three Reported inquiries against one Buyer within 30 days automatically suspends that Buyer's inquiry rights and notifies Admin within 5 minutes.
Reveal rate limit: 30 contact reveals per Buyer per 24 h, then HTTP 429 and an Admin flag.
Gated contact must be absent from API, HTML, cache, search index and sitemap before acceptance: add an automated crawler test.
No in-app chat exists.

Notifications: events and channels exactly as the table in SRS 5.3, through a queue with 3 retries and exponential back-off, then fallback to in-app. Per-user preferences except mandatory security and legal notices. In-app target 5 s, email 60 s, SMS 30 s. SMS templates are DLT-style templates in config and never contain revealed contact data or UDID data. Emails are accessible: semantic HTML, text alternatives, plain-text part.

Tests: state machine tables; transaction rollback with fault injection; every rate limit; screening rules; reveal exactly once to the right Buyer and nobody else; 90-day withdrawal job with fast-forward; expiry and reminder jobs with fast-forward; Playwright for the complete journey Buyer submits, Seller accepts, both see contact, in English and Hindi, keyboard only; axe.

Seed: Buyers and inquiries in each state.

Finish with the standard report.
```

### Your Tests: Phase 6

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T6-01 | As Buyer, inquire on a Gated seller's listing | State Submitted; Seller notified; notification has no Buyer phone or email | P0 |
| T6-02 | As that Buyer, inspect the seller profile before acceptance | Contact absent from page, network responses and page source | P0 |
| T6-03 | As Seller, Accept | Buyer sees only the channels the Seller selected; Seller sees Buyer's contact; audit shows the reveal | P0 |
| T6-04 | As a different Buyer, look at the same seller | Still no contact | P0 |
| T6-05 | Decline an inquiry, then use Undo within 10 s | Inquiry returns to Submitted | P1 |
| T6-06 | Submit a message with 2 links or a phone number | Rejected with the rule named | P0 |
| T6-07 | Send 6 inquiries in a day; send 3 to the same Seller in a week | 6th and 3rd are blocked with the next allowed time | P0 |
| T6-08 | Fast-forward 3 days; then 5 days; then 8 days (`npm run jobs:inquiries -- --as-of ...`) | Reminders at day 2 and 5; Expired at 7; Buyer notified; one re-submit allowed | P0 |
| T6-09 | Seller reports 3 inquiries from one Buyer inside 30 days | Buyer's inquiry rights suspended; Admin alerted within 5 min | P0 |
| T6-10 | Break the reveal midway (developer fault flag) | Neither side sees contact; state unchanged | P0 |
| T6-11 | Seller switches Gated to Public, then back; check an earlier accepted Buyer after 91 days (fast-forward) | Rule shown before confirming; access withdrawn after 90 days | P1 |
| T6-12 | Seller blocks a Buyer | Buyer cannot inquire again; sees a neutral message | P0 |
| T6-13 | Script 31 contact reveals in 24 h as one Buyer | 31st blocked with 429; Admin flag created | P1 |
| T6-14 | Check the email in the dev outbox | Has a plain-text part, headings, alt text | P1 |
| T6-15 | Complete the journey in Hindi with keyboard and a screen reader | All steps operable; confirmation dialogs announced | P0 |
| T6-16 | Search the codebase for words like payment, checkout, order | None present | P0 |

**Exit gate:** all P0 pass, especially T6-02, T6-04, T6-10. Tag `phase-6-pass`.

## Phase 7: Moderation, Audit Log and Admin Analytics

**Goal:** Admins can handle reports, manage users, search the audit trail and see the dashboard metrics defined in the SRS. **Depends on:** phase 6. **SRS:** FR-MOD-01..05, FR-ADM-01..04, FR-AUD-01..03, NFR-AUD-01, RK-02, RK-07, RK-13.

### Prompt P7

```text
TASK: Phase 7, Moderation, audit log and Admin analytics. Satisfy FR-MOD-01..05, FR-ADM-01..04, FR-AUD-01..03, NFR-AUD-01.

Data: Reports (SRS 7.6). Complete AuditLogs coverage: confirm every event class in FR-AUD-01 writes an entry (authentication, role and permission changes, verification decisions, document views, moderation actions, contact reveals, consent changes, data exports and deletions, config changes). The audit write happens in the same transaction as the action; if the log write fails the action fails (NFR-AUD-01).

Reporting (all logged-in users): report a user, listing, service or inquiry with a reason (Fraud, Fake disability claim, Abusive, Inappropriate content, Spam, IP violation, Other) and an optional note up to 500 characters. Acknowledge within 5 s with a reference ID. Reports about abuse, fraud or child safety are priority P1 (first response within 24 h), others P2 (72 h).

Moderator console (role Moderator):
- Queue with SLA timers and breach highlighting; filter by priority, reason, status, assignee. Also lists items held by the automated screen from phases 3 and 4.
- Actions: Dismiss, Warn, Hide listing, Remove listing, Suspend user (temporary with end date or indefinite), Remove user, Reinstate. Every action requires a reason. Effects apply within 60 s. The affected user is notified with the reason and an appeal route.
- Suspending a Seller applies the state machine (Approved to Suspended): profile and listings hidden, open inquiries expire (FR-MOD-04).
- Appeals: once within 15 days; a different Admin must decide (the system prevents the original decider).

User management (Super Admin): search, status history, flag, suspend, reinstate, remove (soft delete; hard delete per data request), bulk actions up to 100 with confirmation. Reviewer cannot execute Moderator actions and vice versa (FR-ADM-04).

Analytics dashboard for a selectable range (7, 30, 90 days, custom): Sellers by state; verification turnaround (median and p90 in working hours); listings by category and by city/state; inquiry volume by state; inquiry acceptance rate = Accepted divided by (Accepted plus Declined plus Expired); moderation metrics (opened, closed, median time to resolve, SLA breach percent). Data freshness within 15 minutes; figures must reconcile with source tables within 0.1%. Every chart has a keyboard-reachable data-table view and a CSV export without personal data.

Audit viewer (Super Admin only, read-only): search by actor, target, action, date; 3 s p95 on 10 million entries (create an index plan and a load-test script). Add a verification command that re-computes the hash chain and reports any break.

Tests: moderation action matrix by role; appeal rule; SLA timers; transaction rollback if audit write fails; reconciliation tests comparing dashboard numbers to direct SQL on seed data; CSV has no PII; Playwright across the console; axe, including charts.

Seed: reports in every state and priority; a spread of dates so the dashboard shows meaningful numbers.

Finish with the standard report.
```

### Your Tests: Phase 7

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T7-01 | As Buyer, report a listing (reason Fraud) | Reference ID within 5 s; report appears as P1 in the console | P0 |
| T7-02 | As Moderator, hide that listing | Disappears from search and public pages within 60 s; Seller notified with reason and appeal link | P0 |
| T7-03 | Take an action with an empty reason | Blocked | P0 |
| T7-04 | Suspend a Seller | Profile and listings hidden; open inquiries Expired; state is Suspended | P0 |
| T7-05 | Reinstate that Seller | Returns to Approved; listings restored (or to UDID Expired if the UDID lapsed meanwhile) | P0 |
| T7-06 | Seller appeals; try to decide as the same Admin who suspended | System refuses; a different Admin can decide | P1 |
| T7-07 | As Reviewer, try a Moderator action by API | 403 and an audit entry | P0 |
| T7-08 | Compare dashboard figures with your own count on the seed data (spreadsheet or SQL) | Match within 0.1% | P0 |
| T7-09 | Check inquiry acceptance rate for a known set (e.g. 6 accepted, 2 declined, 2 expired) | 60% | P0 |
| T7-10 | Open each chart in table view with the keyboard; export CSV | Table reachable; CSV has no names, phones or emails | P0 |
| T7-11 | Search the audit viewer by actor and date | Result in under 3 s | P1 |
| T7-12 | Run the hash-chain verifier; then edit one audit row manually in a test copy and re-run | Clean at first; break detected afterwards | P0 |
| T7-13 | Force the audit write to fail (developer flag) during a suspension | The suspension does not happen | P0 |
| T7-14 | Use the console with a screen reader | Queues, filters and action dialogs are operable and announced | P0 |

**Exit gate:** all P0 pass. Tag `phase-7-pass`.

## Phase 8: Hardening and Launch

**Goal:** the product meets the non-functional targets, passes an external accessibility and security review, honours DPDP rights, and is deployable and monitored. **Depends on:** phases 0 to 7 all passed. **SRS:** NFR-ACC-01..11, NFR-SEC-01..16, NFR-PERF, NFR-REL, NFR-SCL, FR-BND, IF-UI-12.

Split this phase into three prompts (P8a, P8b, P8c) and test after each.

### Prompt P8a: Data rights, security and privacy

```text
TASK: Phase 8a, Security and privacy hardening. Satisfy NFR-SEC-01..16, FR-ONB-04, RK-16, RK-17, RK-24.

1. Data-principal rights: pages and Admin tooling for Access summary, Correction, Erasure and Nominee, tracked in DataRequests with due dates (30 days). Erasure: soft delete 30 days, then hard delete of profile, documents, contact data; audit entries are pseudonymised, not deleted. Job plus a deletion report.
2. Retention jobs: inquiries anonymised after 24 months; soft-deleted listings purged after 30 days.
3. Transport and headers: TLS 1.2+, HSTS 1 year, CSP (allow-listed frames only), X-Frame-Options, Referrer-Policy, CSRF protection, cookie flags. Target SSL Labs grade A.
4. Secrets in a vault interface; no secrets in repo (add a secret-scan CI step). Least-privilege DB roles. Production access runbook.
5. Anti-scraping review: confirm gating, rate limits, reveal cap, bot detection hook, honeypot contact fields, robots rules. Write a scraping simulation script and report what fraction of seeded contacts it can extract in 24 simulated hours (target at most 1%).
6. Breach runbook (docs/runbooks/breach.md) with the DPDP notification steps and the 4-hour containment target.
7. Run OWASP ZAP baseline scan and dependency audit in CI; fix all critical and high findings; document accepted lows.
8. Re-verify that no API returns UDID data, MASKED price, or gated contact to unauthorised viewers by running the response-scanner over every route (generate the route list automatically).
9. Publish pages: Privacy Notice, Terms (including the SRS 8.1 disclaimer), Grievance Officer with the 24-hour acknowledgement and 15-day resolution targets, Accessibility Statement with feedback channel.

Finish with the standard report plus a security findings table.
```

### Prompt P8b: Accessibility, performance and reliability

```text
TASK: Phase 8b, Accessibility, performance, reliability. Satisfy NFR-ACC-01..11, NFR-PERF-01..08, NFR-REL-01..05, NFR-SCL-01..05, IF-UI-12.

1. Accessibility: run axe-core across every route in both languages and both themes; fix all issues. Write the manual test scripts docs/a11y/ACC-T1.md (onboarding), ACC-T2 (P0 flows with NVDA+Firefox, JAWS+Chrome, VoiceOver+Safari, TalkBack+Chrome), keyboard-only and voice-control scripts (Windows Voice Access, Android Voice Access, iOS Voice Control). Check WCAG 2.2 AA items that are cheap to meet. Check PDF/UA on exports. Verify respectful wording across both languages and list every user-facing string for the review panel.
2. Performance: LCP 2.5 s at p75 on simulated 4G and 5 s on 3G-class links; initial JS 200 KB gzip or less per route; CLS 0.1 or less; INP 200 ms or less. Set up CDN caching for images (hit ratio 90% or higher target), image byte reduction 60% or more. Add Lighthouse CI budgets that fail the build.
3. Load tests (k6): 50 requests per second sustained, 200 per second burst for 5 minutes with 10% latency degradation at most; search, read and write p95 targets from SRS 6.3; 3x baseline autoscale test.
4. Reliability: structured logs (no personal data), metrics, tracing, health checks, alerts when SLOs break, runbooks. Backups: daily full plus continuous log, RPO 15 min, RTO 4 h; write and run a restore drill script. Chaos tests: SMS provider down, email provider down, search index down (fallback to DB query).
5. Mobile: make the web app an installable PWA (manifest, offline shell, install prompt), check touch targets 44 px, Dynamic Type and platform screen readers. Produce a short decision memo on whether native apps are needed for v1.
6. Quality gates: coverage 80% or more on unit tests, zero critical static-analysis findings, OpenAPI 3 spec generated and committed.

Finish with the standard report plus a table of measured values against SRS targets.
```

### Prompt P8c: Deployment and launch readiness

```text
TASK: Phase 8c, Deployment and launch readiness.

1. Infrastructure as code for an India-region cloud: network, managed PostgreSQL (multi-AZ), object storage with the three buckets and per-object encryption, CDN, container service with autoscaling on CPU above 60%, secrets, scheduler, queue, monitoring.
2. Environments: dev, staging, production, each with own data and keys. Migrations run automatically in staging and by approval in production. Seed only in dev and staging.
3. CI/CD: build, test, scan, deploy to staging, run Playwright smoke and axe, manual approval for production, one-command rollback.
4. Launch checklist document: provider contracts (SMS DLT templates registered, email domain with SPF, DKIM and DMARC), Admin accounts with MFA, grievance contacts, legal text approved, error pages, status page, support mailbox, data-protection impact assessment filed.
5. Smoke-test script that exercises the golden path on production without creating public data.

Finish with the report and a go/no-go table.
```

### Your Tests: Phase 8

| ID | Steps | Expected | Pri |
| --- | --- | --- | --- |
| T8-01 | Request your own data summary; request erasure on a test account | Both tracked with due dates; erased after the grace period; audit pseudonymised | P0 |
| T8-02 | Run SSL Labs and a security-header scan on staging | Grade A; headers present | P0 |
| T8-03 | Run the scraping simulation | 1% or fewer of contacts extracted | P0 |
| T8-04 | Run the response scanner over all routes | Zero UDID, masked price or gated contact leaks | P0 |
| T8-05 | Review ZAP and dependency reports | No open critical or high | P0 |
| T8-06 | Follow docs/a11y scripts with NVDA, JAWS, VoiceOver, TalkBack on the P0 flows | All steps completable | P0 |
| T8-07 | Run axe over every route, both languages and themes | Zero serious or critical | P0 |
| T8-08 | Use dictation or voice control to complete a Buyer inquiry | Completable; labels match visible text | P1 |
| T8-09 | Run Lighthouse on home, search, profile, listing on mobile throttling | Within budgets in 8b | P1 |
| T8-10 | Run k6 load scenarios on staging | Targets met; no errors above 0.1% | P1 |
| T8-11 | Run the restore drill | Data restored within 4 h; at most 15 minutes lost | P0 |
| T8-12 | Switch off the SMS provider (staging flag) | Inquiry notifications still arrive in-app | P1 |
| T8-13 | Recruit 3 to 5 testers with disabilities (the advisory panel) for onboarding and profile editing | Task completion and feedback logged; blocking issues fixed | P0 |
| T8-14 | Walk the launch checklist; run production smoke test | All items ticked; golden path works | P0 |

**Exit gate:** all P0 pass, go/no-go table signed by you. Tag `v1.0`.

## Release Gates and Regression Checklist

Run this 10-minute smoke checklist at the end of every phase, on top of that phase's own tests. A failure here blocks the phase tag.

- [ ] CI is green on the main branch: lint, typecheck, unit, API, end-to-end, axe.
- [ ] `npm run seed` rebuilds a clean database and all seeded logins work.
- [ ] Buyer, Seller, Admin each log in; wrong-role URLs return a friendly 403.
- [ ] Guest and Buyer API responses contain no UDID field, no masked price and no gated contact (response scanner is green).
- [ ] Home page tab-through reaches every control with a visible focus ring; Hindi switch still works.
- [ ] An illegal state change by API (for example Draft to Approved) returns 409.
- [ ] Audit table gains an entry for every action you just performed; no UPDATE or DELETE permission for the app user.
- [ ] No code, table, route or UI text for payment, checkout, cart, order or invoice (search by name; ignore sort-order words).
- [ ] The non-transactional disclaimer is visible on listing and inquiry pages.

### Bug Logging Format

Paste failures back to Claude in this form so each fix is traceable:

| Field | Example |
| --- | --- |
| Test ID | T4-05 |
| What I did | Masked the price, opened the listing as Buyer, viewed the network tab |
| Expected | Price absent everywhere |
| Actual | Price present in the listing JSON as `priceMin` |
| Evidence | Screenshot, URL, response body (remove real personal data) |
| Severity | P0 |
