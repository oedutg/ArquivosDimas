CREATE TABLE IF NOT EXISTS owner_catalog_changelog (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 created_at TEXT NOT NULL,
 mode TEXT NOT NULL,
 action TEXT NOT NULL,
 game_id TEXT NOT NULL,
 public_id INTEGER,
 description TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS owner_catalog_changelog_created ON owner_catalog_changelog(created_at DESC, id DESC);
