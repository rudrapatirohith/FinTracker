-- V9: OAuth handoffs no longer depend on a refresh cookie set by the API host.
--
-- The short-lived, high-entropy, single-use handoff is consumed through the
-- frontend's same-origin API proxy. That transaction creates the persistent
-- refresh session; its token is still stored only as a hash in user_sessions.
--
-- Drop the legacy check constraint first because it references the column
-- being removed. Existing refresh sessions remain in user_sessions and are
-- not deleted by this schema change.
ALTER TABLE oauth_login_handoffs
    DROP CONSTRAINT chk_oauth_handoffs_refresh_hash,
    DROP COLUMN refresh_token_hash;
