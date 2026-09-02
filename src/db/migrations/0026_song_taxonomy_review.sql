CREATE TABLE `song_taxonomy_review_decisions` (
  `id` text PRIMARY KEY NOT NULL,
  `song_id` text NOT NULL,
  `song_version_id` text NOT NULL,
  `finding_key` text NOT NULL,
  `source_hash` text NOT NULL,
  `decision` text NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`song_id`) REFERENCES `songs`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`song_version_id`) REFERENCES `song_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `song_taxonomy_review_decisions_unique_idx` ON `song_taxonomy_review_decisions` (`song_version_id`,`finding_key`);
