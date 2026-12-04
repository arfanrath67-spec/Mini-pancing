-- Mini Pancing initial schema (ported from server.js)
CREATE TABLE IF NOT EXISTS players (
  telegram_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 0,
  caught INTEGER NOT NULL DEFAULT 0,
  bait INTEGER NOT NULL DEFAULT 5,
  best_fish TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS catches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  fish_name TEXT NOT NULL,
  fish_emoji TEXT NOT NULL,
  reward INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_catches_telegram_id_created_at
  ON catches (telegram_id, created_at);

CREATE TABLE IF NOT EXISTS sessions (
  telegram_id TEXT PRIMARY KEY,
  cast_at INTEGER,
  bite_at INTEGER,
  expires_at INTEGER
);
