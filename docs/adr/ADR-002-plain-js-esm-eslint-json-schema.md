# ADR-002: Plain JavaScript (ESM) with ESLint and JSON Schema Validation

- **Status:** Accepted
- **SRS / Amendment IDs:** `AM-05`, `NFR-MNT-01`

## Decision

Author all packages in plain JavaScript ES Modules (`"type": "module"`), with **no TypeScript** compiler, no build-time transpilation on the backend, and no `tsc --checkJs` tooling.

## Reason

1. Keeps runtime execution direct on Node.js 24 with zero TypeScript toolchain or type-definition maintenance overhead.
2. Fastify JSON Schemas already validate API inputs and generate OpenAPI 3.x documentation at runtime, while Zod validates frontend forms.

## Tradeoffs & Mitigations

- **No static type checking across module boundaries:** Shape mismatches between DB rows, API responses, and UI consumers must be caught without a type checker.  
  _Mitigation:_ Enforce strict ESLint (`no-undef`, `import/no-extraneous-dependencies`, `eslint-plugin-jsx-a11y`), validate environment variables and every HTTP request/response via JSON Schemas (`Ajv`), centralize enums/limits/transitions in `@divyang/shared`, and write Vitest contract tests for privacy and state-machine invariants.
