-- Keep the existing team and commentator table untouched.
CREATE TABLE IF NOT EXISTS owner_browse_competitions (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL DEFAULT 'competition' CHECK(kind='competition'), name TEXT NOT NULL COLLATE NOCASE, label TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, UNIQUE(kind,name));
INSERT OR IGNORE INTO owner_browse_competitions(kind,name,label,image,sort_order) VALUES
('competition','Copa Libertadores Feminino','Libertadores Feminina','competition_logos/conmebol_libertadores_feminina_2025.png',0),
('competition','Copa Libertadores','Libertadores','competition_logos/conmebol_libertadores_2026.png',1),
('competition','Copa Sul-Americana','Sul-Americana','competition_logos/conmebol_sul-americana_2026.png',2),
('competition','Copa do Brasil','Copa do Brasil','competition_logos/copa_do_brasil_2026.png',3),
('competition','Copa do Brasil Feminina','Copa do Brasil Feminina','competition_logos/copa_do_brasil_feminina_2026.png',4),
('competition','Campeonato Brasileiro','Brasileirão','competition_logos/campeonato_brasileiro_2026.png',5),
('competition','Campeonato Brasileiro Feminino','Brasileirão Feminino','competition_logos/campeonato_brasileiro_feminino_2026.png',6),
('competition','Campeonato Paulista Feminino','Paulistão F','competition_logos/campeonato_paulista_feminino_2026.png',7),
('competition','Campeonato Paulista','Paulistão','competition_logos/campeonato_paulista_2026.png',8);
