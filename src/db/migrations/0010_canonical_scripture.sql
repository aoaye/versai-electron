CREATE TABLE `canons` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `books` (
	`id` text PRIMARY KEY NOT NULL,
	`testament` text NOT NULL,
	`chapter_count` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `canon_books` (
	`canon_id` text NOT NULL,
	`book_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`canon_id`, `book_id`),
	FOREIGN KEY (`canon_id`) REFERENCES `canons`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `canon_books_canon_position_idx` ON `canon_books` (`canon_id`,`position`);
--> statement-breakpoint
CREATE TABLE `canonical_verses` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`chapter` integer NOT NULL,
	`verse` integer NOT NULL,
	`ordinal` integer NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `canonical_verses_ordinal_idx` ON `canonical_verses` (`ordinal`);
--> statement-breakpoint
CREATE INDEX `canonical_verses_lookup_idx` ON `canonical_verses` (`book_id`,`chapter`,`verse`);
