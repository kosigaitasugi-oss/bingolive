-- Cloudflare D1 schema for BingoLive. JSON values are stored as TEXT.
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  hostToken TEXT NOT NULL,
  previousId TEXT,
  endedAt TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  gameId TEXT NOT NULL,
  name TEXT NOT NULL,
  theme TEXT NOT NULL,
  card TEXT NOT NULL,
  marks TEXT NOT NULL,
  lastSeenAt TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  FOREIGN KEY (gameId) REFERENCES games(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS players_game_idx ON players(gameId);

CREATE TABLE IF NOT EXISTS draws (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gameId TEXT NOT NULL,
  number INTEGER NOT NULL,
  createdAt TEXT NOT NULL,
  FOREIGN KEY (gameId) REFERENCES games(id) ON DELETE CASCADE,
  UNIQUE (gameId, number)
);
CREATE INDEX IF NOT EXISTS draws_game_idx ON draws(gameId);
