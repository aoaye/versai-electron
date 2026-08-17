ALTER TABLE `verse_map_exceptions` ADD `resolved_at` integer;
--> statement-breakpoint
CREATE TABLE `verse_alignments` (
	`id` text PRIMARY KEY NOT NULL,
	`translation_id` text,
	`kind` text NOT NULL,
	`local_book_number` integer,
	`local_chapter` integer,
	`local_verse_start` integer,
	`local_verse_end` integer,
	`canonical_verse_id_start` text,
	`canonical_verse_id_end` text,
	`offset_book_id` text,
	`offset_chapter_start` integer,
	`offset_chapter_end` integer,
	`offset_delta` integer,
	`provenance` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`translation_id`) REFERENCES `bible_translations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`canonical_verse_id_start`) REFERENCES `canonical_verses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`canonical_verse_id_end`) REFERENCES `canonical_verses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`offset_book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `verse_alignments_local_unique` ON `verse_alignments` (`translation_id`,`kind`,`local_book_number`,`local_chapter`,`local_verse_start`,`local_verse_end`);
--> statement-breakpoint
CREATE INDEX `verse_alignments_canonical_idx` ON `verse_alignments` (`translation_id`,`kind`,`canonical_verse_id_start`,`canonical_verse_id_end`);
