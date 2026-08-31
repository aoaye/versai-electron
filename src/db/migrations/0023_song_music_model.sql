ALTER TABLE `songs` ADD COLUMN `latest_version_id` text;
--> statement-breakpoint
CREATE TABLE `song_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`song_id` text NOT NULL,
	`label` text,
	`original_key` text,
	`default_key` text,
	`tempo_bpm` integer,
	`time_signature` text,
	`projected_lyrics` text,
	`projected_verse_arrangement` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`song_id`) REFERENCES `songs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `song_versions_song_idx` ON `song_versions` (`song_id`);
--> statement-breakpoint
CREATE TABLE `song_section_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`song_version_id` text NOT NULL,
	`type` text NOT NULL,
	`label` text NOT NULL,
	`content_hash` text NOT NULL,
	`ordinal` integer NOT NULL,
	FOREIGN KEY (`song_version_id`) REFERENCES `song_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `song_section_definitions_version_idx` ON `song_section_definitions` (`song_version_id`);
--> statement-breakpoint
CREATE TABLE `lyric_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`definition_id` text NOT NULL,
	`ordinal` integer NOT NULL,
	`display_text` text NOT NULL,
	`matching_text` text NOT NULL,
	FOREIGN KEY (`definition_id`) REFERENCES `song_section_definitions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `lyric_lines_definition_idx` ON `lyric_lines` (`definition_id`);
--> statement-breakpoint
CREATE TABLE `song_arrangements` (
	`id` text PRIMARY KEY NOT NULL,
	`song_version_id` text NOT NULL,
	`name` text NOT NULL,
	`is_default` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`song_version_id`) REFERENCES `song_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `song_arrangements_version_idx` ON `song_arrangements` (`song_version_id`);
--> statement-breakpoint
CREATE TABLE `song_section_occurrences` (
	`id` text PRIMARY KEY NOT NULL,
	`arrangement_id` text NOT NULL,
	`definition_id` text NOT NULL,
	`position` integer NOT NULL,
	`parse_index` integer NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`arrangement_id`) REFERENCES `song_arrangements`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`definition_id`) REFERENCES `song_section_definitions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `song_section_occurrences_arrangement_idx` ON `song_section_occurrences` (`arrangement_id`);
--> statement-breakpoint
CREATE TABLE `chord_events` (
	`id` text PRIMARY KEY NOT NULL,
	`line_id` text NOT NULL,
	`anchor_kind` text NOT NULL,
	`start_offset` integer,
	`end_offset` integer,
	`boundary_position` text,
	`beat` real,
	`measure` integer,
	`source_token` text NOT NULL,
	`status` text NOT NULL,
	`root_pc` integer,
	`accidental` text,
	`quality` text,
	`extensions_json` text,
	`bass_root_pc` integer,
	`bass_accidental` text,
	`warning` text,
	FOREIGN KEY (`line_id`) REFERENCES `lyric_lines`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chord_events_line_idx` ON `chord_events` (`line_id`);
