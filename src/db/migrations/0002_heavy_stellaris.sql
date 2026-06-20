CREATE TABLE `bible_translations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`language` text DEFAULT 'English' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `bible_verses` (
	`id` text PRIMARY KEY NOT NULL,
	`translation_id` text NOT NULL,
	`book_number` integer NOT NULL,
	`book_name` text NOT NULL,
	`book_abbreviation` text NOT NULL,
	`chapter` integer NOT NULL,
	`verse` integer NOT NULL,
	`text` text NOT NULL,
	FOREIGN KEY (`translation_id`) REFERENCES `bible_translations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bible_verses_lookup_idx` ON `bible_verses` (`translation_id`,`book_number`,`chapter`,`verse`);