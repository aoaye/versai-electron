CREATE VIRTUAL TABLE IF NOT EXISTS `scripture_fts` USING fts5(
	row_id UNINDEXED,
	source UNINDEXED,
	translation_id UNINDEXED,
	canonical_verse_id UNINDEXED,
	chunk_id UNINDEXED,
	search_text,
	tokenize = 'porter unicode61'
);
