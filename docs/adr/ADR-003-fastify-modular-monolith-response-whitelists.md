# ADR-003: Fastify Modular Monolith, Per-Audience Response Schemas, and Explicit DTO Projection

- **Status:** Accepted
- **SRS / Amendment IDs:** `AM-05`, `SA-01`, `FR-PRIV-03`, `FR-PRIV-06`, `FR-UDID-13`, `NFR-MNT-01`

## Decision

Implement `@divyang/backend` as a Fastify modular monolith with six domain plugins matching SRS Section 3.1 (`identity-consent`, `seller-verification`, `profile-catalogue`, `search-discovery`, `inquiry-visibility`, `moderation-analytics`). Every route MUST declare:

1. JSON request schemas (auto-rejecting invalid inputs).
2. Per-audience JSON response schemas (`Guest`, `Buyer`, `Seller`, `Admin`) registered with `@fastify/swagger` (OpenAPI 3.x).
3. Explicit DTO projection in handlers/services before serialization.

## Reason

1. Fastify's `fast-json-stringify` response schemas act as a strict whitelist so undeclared fields (`udid_number_enc`, `document_object_key`, `contact_phone`) cannot leak even if a DB query returns extra columns.
2. Separate Fastify plugins enforce domain module boundaries inside one deployable API.

## Tradeoffs & Mitigations

- **Polymorphic endpoints (`PUBLIC_FIXED` vs `MASKED` listings):** A single endpoint returning a list of listings must include price fields in its response schema for `PUBLIC_FIXED` items, meaning schema serialization alone would pass `price_min` on a `MASKED` item if the DB row included it.  
  _Mitigation:_ Require **both** per-audience response schemas **and** explicit DTO projection (`if (price_mode === 'MASKED')` omit price attributes completely; omit contact attributes unless visibility + reveal rules pass). Enforce a Phase 1 contract-test convention verifying `MASKED` and `GATED` payloads contain zero price or contact keys anywhere in JSON.
