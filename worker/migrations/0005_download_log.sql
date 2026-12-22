CREATE TABLE IF NOT EXISTS owner_download_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 at INTEGER NOT NULL,
 actor TEXT NOT NULL CHECK(actor IN ('admin','owner')),
 order_id TEXT NOT NULL,
 user TEXT NOT NULL,
 game_id TEXT NOT NULL,
 game_name TEXT NOT NULL,
 sport TEXT NOT NULL,
 ip_id TEXT NOT NULL DEFAULT '',
 city TEXT NOT NULL DEFAULT '',
 region TEXT NOT NULL DEFAULT '',
 country TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS owner_download_log_at ON owner_download_log(at DESC);
CREATE INDEX IF NOT EXISTS owner_download_log_order ON owner_download_log(order_id,at DESC);
