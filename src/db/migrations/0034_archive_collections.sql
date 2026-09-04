CREATE TABLE `archive_saved_queries` (
	`id` text PRIMARY KEY NOT NULL,
	`schema_version` integer NOT NULL,
	`name` text NOT NULL,
	`text` text NOT NULL,
	`filters_json` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `archive_saved_queries_updated_at_idx` ON `archive_saved_queries` (`updated_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `archive_saved_queries_name_unique` ON `archive_saved_queries` (`name`);
--> statement-breakpoint
CREATE TABLE `archive_collections` (
	`id` text PRIMARY KEY NOT NULL,
	`schema_version` integer NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`item_count` integer NOT NULL DEFAULT 0,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `archive_collections_updated_at_idx` ON `archive_collections` (`updated_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `archive_collections_name_unique` ON `archive_collections` (`name`);
--> statement-breakpoint
CREATE TABLE `archive_collection_items` (
	`id` text PRIMARY KEY NOT NULL,
	`collection_id` text NOT NULL,
	`ref_kind` text NOT NULL,
	`ref_id` text NOT NULL,
	`ref_json` text NOT NULL,
	`ref_identity` text NOT NULL,
	`manual_note` text,
	`sort_order` integer NOT NULL,
	`added_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`collection_id`) REFERENCES `archive_collections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `archive_collection_items_collection_idx` ON `archive_collection_items` (`collection_id`,`sort_order`);
--> statement-breakpoint
CREATE UNIQUE INDEX `archive_collection_items_dedupe_unique` ON `archive_collection_items` (`collection_id`,`ref_identity`);
