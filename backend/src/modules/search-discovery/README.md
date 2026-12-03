# `backend/src/modules/search-discovery/`

- **Purpose:** `SearchService` interface and PostgreSQL FTS (`tsvector`) + `pg_trgm` query engine for bilingual search, AND filters, stable sorting, and pagination.
- **SRS IDs:** `FR-SRCH-01..08`, `SA-03`, `FR-PRIV-03`, `NFR-PERF-03`, `NFR-REL-04`.
- **Rules:** Index/query only `Active` listings of `Approved` Sellers (`FR-SRCH-04`). Never index or serialize contact fields or stored prices of `MASKED` listings (`SA-03`). Guests receive card summaries only (`FR-SRCH-06`).
