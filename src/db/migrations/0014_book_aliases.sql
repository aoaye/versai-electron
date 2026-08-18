CREATE TABLE `book_aliases` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`language_tag` text NOT NULL,
	`alias` text NOT NULL,
	`normalised_alias` text NOT NULL,
	`alias_kind` text NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `book_aliases_lang_normalised_unique` ON `book_aliases` (`language_tag`,`normalised_alias`);
--> statement-breakpoint
CREATE INDEX `book_aliases_book_lang_idx` ON `book_aliases` (`book_id`,`language_tag`);
