# `backend/src/common/rbac/`

- **Purpose:** Server-side RBAC middleware and resource-ownership policy helpers implementing the SRS Section 4.0 matrix and Admin sub-role scopes.
- **SRS IDs:** `SA-01`, `FR-AUTH-09`, `FR-ADM-04`, `AM-04`, Section `4.0`.
- **Rules:** Every protected route must execute RBAC checks and re-verify ownership/state inside the owning module (`SA-01`). Forbidden requests return `HTTP 403` and write an audit log entry (`FR-AUTH-09`).
