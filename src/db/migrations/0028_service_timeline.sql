CREATE TABLE `service_timeline_versions` (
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
CREATE UNIQUE INDEX `service_timeline_versions_run_version_unique` ON `service_timeline_versions` (`service_run_id`,`version`);
--> statement-breakpoint
CREATE INDEX `service_timeline_versions_run_status_idx` ON `service_timeline_versions` (`service_run_id`,`status`);
--> statement-breakpoint
CREATE TABLE `service_timeline_segments` (
	`id` text PRIMARY KEY NOT NULL,
	`timeline_version_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`kind` text NOT NULL,
	`phase` text,
	`start_service_us` integer NOT NULL,
	`end_service_us` integer,
	`confidence` real,
	`evidence_event_ids_json` text NOT NULL,
	`linked_resources_json` text NOT NULL,
	`config_version` text NOT NULL,
	FOREIGN KEY (`timeline_version_id`) REFERENCES `service_timeline_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_timeline_segments_version_sequence_unique` ON `service_timeline_segments` (`timeline_version_id`,`sequence`);
--> statement-breakpoint
CREATE TABLE `timeline_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`timeline_version_id` text NOT NULL,
	`kind` text NOT NULL,
	`target_segment_ids_json` text NOT NULL,
	`start_service_us` integer,
	`end_service_us` integer,
	`phase` text,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`timeline_version_id`) REFERENCES `service_timeline_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `timeline_overrides_run_idx` ON `timeline_overrides` (`service_run_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `timeline_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`timeline_version_id` text NOT NULL,
	`override_id` text NOT NULL,
	`kind` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`timeline_version_id`) REFERENCES `service_timeline_versions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`override_id`) REFERENCES `timeline_overrides`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `timeline_conflicts_version_idx` ON `timeline_conflicts` (`timeline_version_id`);
