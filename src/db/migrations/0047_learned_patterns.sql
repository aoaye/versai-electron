-- VRS-464: Temporal learned service patterns with operator override, dismissal, and evidence.
CREATE TABLE IF NOT EXISTS `kg_learned_patterns` (
  `id` text PRIMARY KEY NOT NULL,
  `pattern_key` text NOT NULL,
  `kind` text NOT NULL CHECK(`kind` IN ('speaker_translation','spelling_correction','custom_term','opening_passage','theme_cooccurrence')),
  `subject_key` text NOT NULL,
  `subject_label` text NOT NULL,
  `value_key` text NOT NULL,
  `value_label` text NOT NULL,
  `recency_bucket` text NOT NULL CHECK(`recency_bucket` IN ('active','recent_weeks','archive')),
  `recurrence_count` integer NOT NULL DEFAULT 1,
  `seasonal_score` real NOT NULL DEFAULT 1.0,
  `valid_from` integer NOT NULL,
  `valid_until` integer,
  `override_value` text,
  `dismissed_at` integer,
  `evidence_json` text NOT NULL DEFAULT '[]',
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `kg_learned_patterns_key_valid_idx` ON `kg_learned_patterns` (`pattern_key`, `valid_until`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `kg_learned_patterns_subject_idx` ON `kg_learned_patterns` (`kind`, `subject_key`, `valid_until`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `kg_learned_patterns_live_idx` ON `kg_learned_patterns` (`subject_key`, `valid_until`, `dismissed_at`);
