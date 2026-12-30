CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  elo INTEGER NOT NULL DEFAULT 1200,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  matches_played INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_players_elo ON players (elo DESC, wins DESC);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  left_player_id TEXT NOT NULL REFERENCES players(id),
  left_player_name TEXT NOT NULL,
  right_player_id TEXT NOT NULL REFERENCES players(id),
  right_player_name TEXT NOT NULL,
  left_score INTEGER NOT NULL,
  right_score INTEGER NOT NULL,
  winner_side TEXT NOT NULL CHECK (winner_side IN ('left', 'right')),
  left_elo_delta INTEGER NOT NULL,
  right_elo_delta INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_matches_played_at ON matches (played_at DESC);
CREATE INDEX IF NOT EXISTS idx_matches_left_player ON matches (left_player_id);
CREATE INDEX IF NOT EXISTS idx_matches_right_player ON matches (right_player_id);
