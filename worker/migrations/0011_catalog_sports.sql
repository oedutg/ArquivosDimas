-- All existing matches remain football. New events can use either additional category.
ALTER TABLE owner_catalog_games ADD COLUMN sport TEXT NOT NULL DEFAULT 'football' CHECK(sport IN ('football','multisport','motor'));
CREATE INDEX IF NOT EXISTS owner_catalog_games_sport_date ON owner_catalog_games(sport,date DESC);
