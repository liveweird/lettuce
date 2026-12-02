-- Ephemeral, cross-instance OIDC protocol state. These rows are bounded by short expiries and
-- opportunistically hard-deleted; they are authentication machinery, not business entities.
CREATE TABLE sso_seen_states (
    state_hash CHAR(64) PRIMARY KEY,
    expires_at BIGINT NOT NULL
);
CREATE INDEX idx_sso_seen_states_expires_at ON sso_seen_states(expires_at);

CREATE TABLE sso_handoffs (
    code_hash CHAR(64) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sso_version BIGINT NOT NULL,
    bind_hash BYTEA NOT NULL,
    outcome VARCHAR(16) NOT NULL,
    id_token TEXT,
    expires_at BIGINT NOT NULL
);
CREATE INDEX idx_sso_handoffs_expires_at ON sso_handoffs(expires_at);
CREATE INDEX idx_sso_handoffs_user_id ON sso_handoffs(user_id);

-- Only SSO-issued JWTs carry this row's id as their sid claim. Password sessions continue to use
-- Lettuce's existing per-token blocklist and gain no server-side session row.
CREATE TABLE sso_sessions (
    id VARCHAR(36) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sso_version BIGINT NOT NULL,
    provider_hash CHAR(64) NOT NULL,
    id_token TEXT,
    expires_at BIGINT NOT NULL
);
CREATE INDEX idx_sso_sessions_expires_at ON sso_sessions(expires_at);
CREATE INDEX idx_sso_sessions_user_id ON sso_sessions(user_id);
