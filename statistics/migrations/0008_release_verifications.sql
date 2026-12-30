-- File verification is separate from the owner's later physical-camera consent.
CREATE TABLE release_verifications (
 id TEXT PRIMARY KEY,
 model TEXT NOT NULL CHECK(model IN ('gr4','gr3','gr3x')),
 head TEXT NOT NULL,
 snapshot TEXT NOT NULL,
 created_at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 report TEXT NOT NULL
);
CREATE INDEX release_verifications_candidate ON release_verifications(model,head,snapshot,expires_at);
ALTER TABLE release_jobs ADD COLUMN verification_id TEXT;
