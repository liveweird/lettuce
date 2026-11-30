ALTER TABLE users
    ALTER COLUMN password_hash DROP NOT NULL,
    ADD COLUMN sso_issuer VARCHAR(512),
    ADD COLUMN sso_subject VARCHAR(255),
    ADD COLUMN sso_version BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN sso_email_link_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT ck_users_sso_identity_pair CHECK ((sso_issuer IS NULL) = (sso_subject IS NULL));

-- A soft-deleted account retains its identity until an administrator explicitly releases it.
CREATE UNIQUE INDEX uq_users_sso_identity ON users (sso_issuer, sso_subject) WHERE sso_issuer IS NOT NULL;
