CREATE TABLE `canonical_texts` (
	`id` text PRIMARY KEY NOT NULL,
	`normalized_text` text NOT NULL,
	`search_text` text NOT NULL,
	`content_hash` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `canonical_texts_content_hash_unique` ON `canonical_texts` (`content_hash`);
--> statement-breakpoint
CREATE TABLE `chunks` (
	`id` text PRIMARY KEY NOT NULL,
	`canonical_text_id` text NOT NULL,
	`chunk_type` text NOT NULL,
	`pivot_id` text NOT NULL,
	`start_verse_id` text NOT NULL,
	`end_verse_id` text NOT NULL,
	`start_segment_index` integer,
	`end_segment_index` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`canonical_text_id`) REFERENCES `canonical_texts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pivot_id`) REFERENCES `bible_translations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`start_verse_id`) REFERENCES `canonical_verses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`end_verse_id`) REFERENCES `canonical_verses`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chunks_occurrence_unique` ON `chunks` (`pivot_id`,`chunk_type`,`start_verse_id`,`end_verse_id`,`start_segment_index`,`end_segment_index`);
--> statement-breakpoint
CREATE INDEX `chunks_pivot_type_idx` ON `chunks` (`pivot_id`,`chunk_type`);
--> statement-breakpoint
CREATE INDEX `chunks_canonical_text_idx` ON `chunks` (`canonical_text_id`);
