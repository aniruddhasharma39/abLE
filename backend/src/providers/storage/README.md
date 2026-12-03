# `backend/src/providers/storage/`

- **Purpose:** `StorageProvider` interface and local disk adapter (S3-compatible India-region adapter later) separating private UDID storage from public image storage.
- **SRS IDs:** `SA-02`, `FR-UDID-06`, `IF-MED-01`, `IF-MED-06`, `NFR-SEC-02`, `NFR-SEC-03`, `NFR-SEC-12`, `NFR-SEC-15`.
- **Rules:** UDID objects MUST live under `UDID_STORAGE_DIR` outside any static/public path and be served exclusively via signed expiring URLs (`<= 5 min`) with `Cache-Control: no-store`. Never store video/audio files (`IF-MED-01`).
