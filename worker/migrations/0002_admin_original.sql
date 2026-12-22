CREATE TABLE IF NOT EXISTS owner_login_challenges (nonce_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS owner_challenges_expiry ON owner_login_challenges(expires_at);
CREATE TABLE IF NOT EXISTS owner_banners (id TEXT PRIMARY KEY, data TEXT NOT NULL, image_key TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS owner_banner_images (id TEXT NOT NULL, part INTEGER NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(id,part));
CREATE TABLE IF NOT EXISTS owner_browse (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK(kind IN ('team','commentary')), name TEXT NOT NULL COLLATE NOCASE, label TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, UNIQUE(kind,name));
CREATE TABLE IF NOT EXISTS owner_orders (id TEXT PRIMARY KEY, data TEXT NOT NULL);
