CREATE VIRTUAL TABLE IF NOT EXISTS songs_fts USING fts5(
  id UNINDEXED,
  title,
  artist,
  lyrics,
  tokenize = 'porter unicode61'
);
