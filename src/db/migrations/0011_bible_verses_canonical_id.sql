ALTER TABLE `bible_verses` ADD `canonical_verse_id` text REFERENCES `canonical_verses`(`id`);
--> statement-breakpoint
CREATE INDEX `bible_verses_canonical_verse_id_idx` ON `bible_verses` (`canonical_verse_id`);
--> statement-breakpoint
CREATE TABLE `verse_map_exceptions` (
	`id` text PRIMARY KEY NOT NULL,
	`translation_id` text NOT NULL,
	`bible_verse_id` text NOT NULL,
	`book_number` integer NOT NULL,
	`chapter` integer NOT NULL,
	`verse` integer NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`translation_id`) REFERENCES `bible_translations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`bible_verse_id`) REFERENCES `bible_verses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `verse_map_exceptions_bible_verse_unique` ON `verse_map_exceptions` (`bible_verse_id`);
