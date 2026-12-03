# ADR-006: No Redis in Prototype (`pg-boss`, DB Sessions, and `RateLimiter` Interface)

- **Status:** Accepted
- **SRS / Amendment IDs:** `AM-05`, `FR-AUTH-04`, `FR-AUTH-06`, `FR-UDID-10`, `FR-INQ-07`

## Decision

Omit Redis in the prototype and single-instance deployments. Use PostgreSQL for:

- Background jobs and schedulers via **`pg-boss`** (isolated in the `pgboss` schema).
- Session revocation checks (`FR-AUTH-04` revocation within `<= 60 s`) against a `sessions` table.
  And place rate limiting (`FR-AUTH-06`, `FR-PRIV-09`, `FR-SRCH-08`) behind an abstract `RateLimiter` interface backed by an in-memory adapter in Phase 1.

## Reason

1. Eliminates an external cache/broker process during local development and prototype rollout while PostgreSQL easily absorbs Year-1 job and session lookup rates.
2. Keeps multi-instance scaling (`NFR-SCL-03`) straightforward later by swapping only the `RateLimiter` adapter to Redis without rewriting route or domain logic.

## Tradeoffs & Mitigations

- **In-memory rate limiter is per-process:** Cannot coordinate counters across horizontally scaled backend pods.  
  _Mitigation:_ Revisit and add a Redis `RateLimiter` implementation before running `> 1` backend replica in production (`Phase 5`).
