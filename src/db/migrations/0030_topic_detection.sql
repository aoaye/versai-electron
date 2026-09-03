CREATE TABLE `topic_detection_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`version` integer NOT NULL,
	`feature_id` text NOT NULL,
	`task_id` text NOT NULL,
	`config_version` text NOT NULL,
	`analysis_run_id` text,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`analysis_run_id`) REFERENCES `analysis_runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topic_detection_versions_run_version_unique` ON `topic_detection_versions` (`service_run_id`,`version`);
--> statement-breakpoint
CREATE INDEX `topic_detection_versions_run_status_idx` ON `topic_detection_versions` (`service_run_id`,`status`);
--> statement-breakpoint
CREATE TABLE `topic_occurrences` (
	`id` text PRIMARY KEY NOT NULL,
	`version_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`taxonomy_id` text NOT NULL,
	`start_service_us` integer NOT NULL,
	`end_service_us` integer NOT NULL,
	`confidence` real NOT NULL,
	`evidence_json` text NOT NULL,
	`related_ids_json` text NOT NULL,
	`config_version` text NOT NULL,
	FOREIGN KEY (`version_id`) REFERENCES `topic_detection_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topic_occurrences_version_sequence_unique` ON `topic_occurrences` (`version_id`,`sequence`);
--> statement-breakpoint
CREATE TABLE `topic_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`topic_version_id` text NOT NULL,
	`kind` text NOT NULL,
	`target_occurrence_ids_json` text NOT NULL,
	`relabel_taxonomy_id` text,
	`split_at_service_us` integer,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`topic_version_id`) REFERENCES `topic_detection_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `topic_overrides_run_idx` ON `topic_overrides` (`service_run_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `topic_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`topic_version_id` text NOT NULL,
	`override_id` text NOT NULL,
	`kind` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`topic_version_id`) REFERENCES `topic_detection_versions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`override_id`) REFERENCES `topic_overrides`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `topic_conflicts_version_idx` ON `topic_conflicts` (`topic_version_id`);
