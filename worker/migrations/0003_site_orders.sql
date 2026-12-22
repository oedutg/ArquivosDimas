CREATE TABLE IF NOT EXISTS owner_site_sessions (
 token_hash TEXT PRIMARY KEY, google_sub TEXT NOT NULL, profile TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS owner_site_session_expiry ON owner_site_sessions(expires_at);
CREATE TABLE IF NOT EXISTS owner_order_identity (
 order_id TEXT PRIMARY KEY REFERENCES owner_orders(id) ON DELETE CASCADE,
 google_sub TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS owner_order_identity_user ON owner_order_identity(google_sub,created_at DESC);
