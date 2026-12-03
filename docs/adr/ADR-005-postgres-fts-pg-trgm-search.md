# ADR-005: PostgreSQL Full-Text Search and `pg_trgm` Behind `SearchService`

- **Status:** Accepted
- **SRS / Amendment IDs:** `AM-05`, `SA-03`, `FR-SRCH-01..04`, `NFR-REL-04`

## Decision

Implement discovery and filtering using PostgreSQL Full-Text Search (`tsvector` + GIN indexes) and trigram similarity (`pg_trgm`) behind a `SearchService` interface in `backend/src/modules/search-discovery/`.

## Reason

1. Avoids operating a separate search cluster (OpenSearch/Meilisearch/Typesense) in v1 while comfortably serving Year-1 scale (10,000 Sellers, 100,000 listings, `NFR-SCL-01`).
2. Reflects listing/verification state changes immediately in the relational transaction (`<= 60 s` SLA per `FR-SRCH-04`, `FR-CAT-08`) with zero out-of-sync external index pipeline.
3. Explicitly enforces `SA-03`: the `search_vector` / index projection NEVER includes contact fields or numeric prices of `MASKED` listings.

## Tradeoffs & Mitigations

- **Hindi Devanagari transliteration (`FR-SRCH-01`, `"gulab"` -> `"गुलाब"`):** Postgres built-in dictionaries do not transliterate Romanized Hindi to Devanagari out of the box.  
  _Mitigation:_ Basic FTS + `pg_trgm` ships in Phase 1d behind `SearchService`; normalized transliteration tokens / dictionary expansion are scheduled for Phase 4 without changing module consumers.
