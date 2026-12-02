-- Men's basketball data from CollegeBasketballData.com (same key and monthly allowance as CollegeFootballData).

-- Rosters: allow 'cbbd' as a source.
CREATE TABLE roster_players_new (
  id INTEGER PRIMARY KEY,
  sport TEXT NOT NULL,
  season INTEGER NOT NULL,
  name TEXT NOT NULL,
  jersey TEXT,
  position TEXT,
  class_year TEXT,
  height TEXT,
  weight INTEGER,
  hometown TEXT,
  source TEXT NOT NULL CHECK (source IN ('cfbd', 'wikipedia', 'member', 'espn', 'cbbd')),
  source_key TEXT UNIQUE,
  source_url TEXT,
  added_by INTEGER,
  updated_by INTEGER,
  removed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT INTO roster_players_new SELECT * FROM roster_players;
DROP TABLE roster_players;
ALTER TABLE roster_players_new RENAME TO roster_players;
CREATE INDEX idx_roster_season ON roster_players(sport, season, removed);

-- Player season statistics (season = Time Machine season, fall start year). Totals; per-game values are computed for display.
CREATE TABLE player_season_stats (
  sport TEXT NOT NULL,
  season INTEGER NOT NULL,
  name TEXT NOT NULL,
  position TEXT,
  games INTEGER,
  starts INTEGER,
  minutes INTEGER,
  points INTEGER,
  rebounds INTEGER,
  assists INTEGER,
  steals INTEGER,
  blocks INTEGER,
  fg_pct REAL,
  three_pct REAL,
  ft_pct REAL,
  source TEXT NOT NULL,
  PRIMARY KEY (sport, season, name)
);

-- Poll history per season: best (peak) and final ranking and weeks ranked.
CREATE TABLE season_polls (
  sport TEXT NOT NULL,
  season INTEGER NOT NULL,
  poll TEXT NOT NULL,
  peak INTEGER,
  final INTEGER,
  weeks_ranked INTEGER,
  PRIMARY KEY (sport, season, poll)
);

-- NM State players taken in the NBA Draft (year = draft year, i.e. the spring after the season).
CREATE TABLE draft_picks (
  sport TEXT NOT NULL,
  year INTEGER NOT NULL,
  name TEXT NOT NULL,
  round INTEGER,
  pick INTEGER,
  overall INTEGER,
  pro_team TEXT,
  position TEXT,
  PRIMARY KEY (sport, year, name)
);
