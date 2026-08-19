CREATE TABLE `embedding_indexes` (
	`id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`pivot_id` text NOT NULL,
	`dimension` integer NOT NULL,
	`quantization` text NOT NULL,
	`chunk_profile_version` text NOT NULL,
	`format_version` integer NOT NULL,
	`artifact_path` text NOT NULL,
	`raw_checksum` text NOT NULL,
	`row_count` integer NOT NULL,
	`dtype` integer NOT NULL,
	`header_byte_count` integer NOT NULL,
	`ready` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `embedding_indexes_key_unique` ON `embedding_indexes` (`model_id`,`pivot_id`,`dimension`,`quantization`,`chunk_profile_version`,`format_version`);
--> statement-breakpoint
CREATE TABLE `embedding_entries` (
	`index_id` text NOT NULL,
	`canonical_text_id` text NOT NULL,
	`row_offset` integer NOT NULL,
	FOREIGN KEY (`index_id`) REFERENCES `embedding_indexes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`canonical_text_id`) REFERENCES `canonical_texts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `embedding_entries_text_unique` ON `embedding_entries` (`index_id`,`canonical_text_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `embedding_entries_offset_unique` ON `embedding_entries` (`index_id`,`row_offset`);
--> statement-breakpoint
CREATE INDEX `embedding_entries_index_offset_idx` ON `embedding_entries` (`index_id`,`row_offset`);
