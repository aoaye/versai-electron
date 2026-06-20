CREATE TABLE `favorite_scriptures` (
	`id` text PRIMARY KEY NOT NULL,
	`book_number` integer NOT NULL,
	`book_name` text NOT NULL,
	`chapter` integer NOT NULL,
	`verse_start` integer NOT NULL,
	`verse_end` integer NOT NULL,
	`created_at` integer NOT NULL
);
