CREATE TABLE IF NOT EXISTS owner_catalog_games (
 id TEXT PRIMARY KEY, date TEXT NOT NULL, home TEXT NOT NULL, away TEXT NOT NULL,
 competition TEXT NOT NULL DEFAULT '', phase TEXT NOT NULL DEFAULT '',
 home_goals INTEGER, away_goals INTEGER, metadata TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS owner_catalog_sources (
 id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES owner_catalog_games(id),
 station TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT '', commentary TEXT NOT NULL DEFAULT '',
 quality TEXT NOT NULL DEFAULT '', audio TEXT NOT NULL DEFAULT '', duration TEXT NOT NULL DEFAULT '',
 file_size INTEGER, bitrate TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', storage TEXT NOT NULL DEFAULT '',
 active INTEGER NOT NULL DEFAULT 0, private_url TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS owner_catalog_date ON owner_catalog_games(date DESC);
CREATE INDEX IF NOT EXISTS owner_catalog_game_sources ON owner_catalog_sources(game_id,active);
