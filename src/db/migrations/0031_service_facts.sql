CREATE TABLE `service_fact_versions` (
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
CREATE UNIQUE INDEX `service_fact_versions_run_version_unique` ON `service_fact_versions` (`service_run_id`,`version`);
--> statement-breakpoint
CREATE INDEX `service_fact_versions_run_status_idx` ON `service_fact_versions` (`service_run_id`,`status`);
--> statement-breakpoint
CREATE TABLE `service_fact_occurrences` (
	`id` text PRIMARY KEY NOT NULL,
	`version_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`start_service_us` integer NOT NULL,
	`end_service_us` integer NOT NULL,
	`confidence` real NOT NULL,
	`payload_json` text NOT NULL,
	`evidence_json` text NOT NULL,
	`config_version` text NOT NULL,
	FOREIGN KEY (`version_id`) REFERENCES `service_fact_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_fact_occurrences_version_sequence_unique` ON `service_fact_occurrences` (`version_id`,`sequence`);
--> statement-breakpoint
CREATE TABLE `service_fact_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`service_run_id` text NOT NULL,
	`fact_version_id` text NOT NULL,
	`kind` text NOT NULL,
	`target_occurrence_ids_json` text NOT NULL,
	`edit_label` text,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_run_id`) REFERENCES `service_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`fact_version_id`) REFERENCES `service_fact_versions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `service_fact_overrides_run_idx` ON `service_fact_overrides` (`service_run_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `service_fact_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`fact_version_id` text NOT NULL,
	`override_id` text NOT NULL,
	`kind` text NOT NULL,
	`detail` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`fact_version_id`) REFERENCES `service_fact_versions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`override_id`) REFERENCES `service_fact_overrides`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `service_fact_conflicts_version_idx` ON `service_fact_conflicts` (`fact_version_id`);
